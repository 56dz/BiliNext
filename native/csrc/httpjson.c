/*
 * httpjson —— 有道词典笔 Falcon 原生 JSAPI（纯 C）
 *
 * 存在原因：运行时的 $falcon.jsapi.http.request 会对 data 字符串做二次 JSON 序列化
 * （httpbin 实测：Content-Length 明显大于原始 JSON，服务端 json 字段收到的是字符串），
 * 也无法通过任何开关发送原始请求体，导致 DeepSeek/GLM 等 OpenAI 兼容 API 返回 422。
 *
 * 本模块直接调用设备自带的 libcurl，把 JS 传入的字符串原样作为 POST body 发送。
 *
 * JS 用法：
 *   import { postSync } from 'httpjson'
 *   const r = postSync(url, "Key: value\r\nKey2: v2", bodyString, timeoutMs)
 *   // r = { status:number, body:string, error:string|null, curlCode:number }
 *
 * 异步接口（页面不卡死的关键）：
 *   const id = startPost(url, headers, body, timeoutMs)   // 立即返回，后台线程发请求
 *   const raw = takeResult(id)                            // 轮询：null=未完成，字符串=JSON 结果
 *   cancelAll()                                           // 页面销毁时丢弃所有在途请求
 * 同步接口 postSync 保留给诊断使用。
 *
 * 纯 C 实现（不使用 C++ 标准库），避免与设备上的 libstdc++ ABI 耦合。
 */

#include <jquick_config.h>
#include <jsmodules/JSCModuleExtension.h>
#include <quickjs/quickjs.h>

#include <errno.h>
#include <fcntl.h>
#include <pthread.h>
#include <signal.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include <sys/stat.h>
#include <sys/statvfs.h>
#include <sys/types.h>
#include <sys/wait.h>
#include <unistd.h>

/* ---------------- libcurl 最小声明（无需 curl 头文件） ---------------- */
typedef void CURL;
struct curl_slist;
typedef struct curl_slist CURL_slist;

extern CURL *curl_easy_init(void);
extern void curl_easy_cleanup(CURL *handle);
extern int curl_easy_setopt(CURL *handle, int option, ...);
extern int curl_easy_perform(CURL *handle);
extern int curl_easy_getinfo(CURL *handle, int info, ...);
extern CURL_slist *curl_slist_append(CURL_slist *list, const char *s);
extern void curl_slist_free_all(CURL_slist *list);
extern const char *curl_easy_strerror(int code);

#define CURLOPT_WRITEDATA 10001
#define CURLOPT_URL 10002
#define CURLOPT_POSTFIELDS 10015
#define CURLOPT_HTTPHEADER 10023
#define CURLOPT_WRITEFUNCTION 20011
#define CURLOPT_TIMEOUT_MS 155
#define CURLOPT_CONNECTTIMEOUT_MS 156
#define CURLOPT_FOLLOWLOCATION 52
#define CURLOPT_SSLVERSION 32
#define CURL_SSLVERSION_TLSv1_2 6L
#define CURL_SSLVERSION_MAX_TLSv1_2 (6L << 16)
#define CURLOPT_SSL_VERIFYPEER 64
#define CURLOPT_SSL_VERIFYHOST 81
#define CURLOPT_NOSIGNAL 99
#define CURLOPT_NOPROGRESS 43
#define CURLOPT_FAILONERROR 45
#define CURLOPT_POST 47
#define CURLOPT_POSTFIELDSIZE 60
#define CURLOPT_LOW_SPEED_LIMIT 19
#define CURLOPT_LOW_SPEED_TIME 20
#define CURLOPT_PROGRESSDATA 10057
#define CURLOPT_PROGRESSFUNCTION 20056
#define CURLOPT_ACCEPT_ENCODING 10102
#define CURLINFO_RESPONSE_CODE 0x200002

struct resp_buf {
    char *data;
    size_t len;
    size_t cap;
};

static size_t write_cb(char *ptr, size_t size, size_t nmemb, void *userdata) {
    struct resp_buf *b = (struct resp_buf *)userdata;
    size_t n = size * nmemb;
    if (b->len + n + 1 > b->cap) {
        size_t cap = b->cap ? b->cap : 4096;
        while (cap < b->len + n + 1) cap *= 2;
        char *p = (char *)realloc(b->data, cap);
        if (!p) return 0;
        b->data = p;
        b->cap = cap;
    }
    memcpy(b->data + b->len, ptr, n);
    b->len += n;
    b->data[b->len] = '\0';
    return n;
}

static char *dup_str(const char *s) {
    size_t n;
    char *p;
    if (!s) return NULL;
    n = strlen(s) + 1;
    p = (char *)malloc(n);
    if (p) memcpy(p, s, n);
    return p;
}

/* headersText: "Key: value\nKey2: value2"（JS 侧用 \r\n 或 \n 拼接均可）
 * insecure: 1 = 跳过 TLS 校验（设备无 CA 库时的回退路径，结果中会标记） */
static int do_post(const char *url, const char *headersText, const char *body, long bodyLen,
                   long timeoutMs, int insecure, struct resp_buf *out, long *status,
                   int *curlCode, char **errMsg) {
    CURL *h;
    CURL_slist *list = NULL;
    int code;

    *status = 0;
    *curlCode = 0;
    *errMsg = NULL;

    h = curl_easy_init();
    if (!h) {
        *errMsg = dup_str("curl_easy_init failed");
        return -1;
    }
    if (headersText && headersText[0]) {
        char *copy = dup_str(headersText);
        if (copy) {
            char *save = NULL;
            char *line = strtok_r(copy, "\n", &save);
            while (line) {
                size_t l = strlen(line);
                while (l && (line[l - 1] == '\r' || line[l - 1] == ' ')) line[--l] = '\0';
                if (l) list = curl_slist_append(list, line);
                line = strtok_r(NULL, "\n", &save);
            }
            free(copy);
        }
    }

    curl_easy_setopt(h, CURLOPT_URL, url);
    if (list) curl_easy_setopt(h, CURLOPT_HTTPHEADER, list);
    curl_easy_setopt(h, CURLOPT_POST, 1L);
    curl_easy_setopt(h, CURLOPT_POSTFIELDS, body);
    curl_easy_setopt(h, CURLOPT_POSTFIELDSIZE, bodyLen);
    curl_easy_setopt(h, CURLOPT_WRITEFUNCTION, write_cb);
    curl_easy_setopt(h, CURLOPT_WRITEDATA, out);
    curl_easy_setopt(h, CURLOPT_TIMEOUT_MS, timeoutMs);
    curl_easy_setopt(h, CURLOPT_CONNECTTIMEOUT_MS, 15000L);
    curl_easy_setopt(h, CURLOPT_FOLLOWLOCATION, 1L);
    curl_easy_setopt(h, CURLOPT_NOSIGNAL, 1L);
    /* X6 Pro OpenSSL 1.1.1l 的 TLS 1.3 JA3 指纹会被 B 站空间等接口 WAF 判 HTTP 412；
     * 实机 curl --tlsv1.2 --tls-max 1.2 验证锁定 TLS 1.2 后返回 200 Bili-Status-Code: 0。 */
    curl_easy_setopt(h, CURLOPT_SSLVERSION, CURL_SSLVERSION_TLSv1_2 | CURL_SSLVERSION_MAX_TLSv1_2);
    /* Accept-Encoding 不再协商：A-E 头会命中 article/view 等接口的风控连接拒绝（2026-10-04 实测），JSON 无压缩需求 */
    /* curl_easy_setopt(h, CURLOPT_ACCEPT_ENCODING, ""); */
    if (insecure) {
        curl_easy_setopt(h, CURLOPT_SSL_VERIFYPEER, 0L);
        curl_easy_setopt(h, CURLOPT_SSL_VERIFYHOST, 0L);
    } else {
        curl_easy_setopt(h, CURLOPT_SSL_VERIFYPEER, 1L);
        curl_easy_setopt(h, CURLOPT_SSL_VERIFYHOST, 2L);
    }

    code = curl_easy_perform(h);
    *curlCode = code;
    if (code == 0) {
        curl_easy_getinfo(h, CURLINFO_RESPONSE_CODE, status);
    } else {
        char tmp[128];
        const char *msg = curl_easy_strerror(code);
        snprintf(tmp, sizeof(tmp), "curl#%d: %s", code, msg ? msg : "unknown");
        *errMsg = dup_str(tmp);
    }

    if (list) curl_slist_free_all(list);
    curl_easy_cleanup(h);
    return code == 0 ? 0 : -1;
}

/* GET（弹幕 protobuf 等二进制下载）：结构同 do_post 但**不设 CURLOPT_POST**（默认 GET），
 * write_cb 无损累积任意字节；JS_NewArrayBufferCopy 承载（无 \0 截断风险）。 */
static int do_get(const char *url, const char *headersText, long timeoutMs, int insecure,
                  struct resp_buf *out, long *status, int *curlCode, char **errMsg) {
    CURL *h;
    CURL_slist *list = NULL;
    int code;

    *status = 0;
    *curlCode = 0;
    *errMsg = NULL;

    h = curl_easy_init();
    if (!h) {
        *errMsg = dup_str("curl_easy_init failed");
        return -1;
    }
    if (headersText && headersText[0]) {
        char *copy = dup_str(headersText);
        if (copy) {
            char *save = NULL;
            char *line = strtok_r(copy, "\n", &save);
            while (line) {
                size_t l = strlen(line);
                while (l && (line[l - 1] == '\r' || line[l - 1] == ' ')) line[--l] = '\0';
                if (l) list = curl_slist_append(list, line);
                line = strtok_r(NULL, "\n", &save);
            }
            free(copy);
        }
    }

    curl_easy_setopt(h, CURLOPT_URL, url);
    if (list) curl_easy_setopt(h, CURLOPT_HTTPHEADER, list);
    curl_easy_setopt(h, CURLOPT_WRITEFUNCTION, write_cb);
    curl_easy_setopt(h, CURLOPT_WRITEDATA, out);
    curl_easy_setopt(h, CURLOPT_TIMEOUT_MS, timeoutMs);
    curl_easy_setopt(h, CURLOPT_CONNECTTIMEOUT_MS, 15000L);
    curl_easy_setopt(h, CURLOPT_FOLLOWLOCATION, 1L);
    curl_easy_setopt(h, CURLOPT_NOSIGNAL, 1L);
    /* X6 Pro OpenSSL 1.1.1l 的 TLS 1.3 JA3 指纹会被 B 站空间等接口 WAF 判 HTTP 412；
     * 实机 curl --tlsv1.2 --tls-max 1.2 验证锁定 TLS 1.2 后返回 200 Bili-Status-Code: 0。 */
    curl_easy_setopt(h, CURLOPT_SSLVERSION, CURL_SSLVERSION_TLSv1_2 | CURL_SSLVERSION_MAX_TLSv1_2);
    /* Accept-Encoding 不再协商：A-E 头会命中 article/view 等接口的风控连接拒绝（2026-10-04 实测），JSON 无压缩需求 */
    /* curl_easy_setopt(h, CURLOPT_ACCEPT_ENCODING, ""); */
    if (insecure) {
        curl_easy_setopt(h, CURLOPT_SSL_VERIFYPEER, 0L);
        curl_easy_setopt(h, CURLOPT_SSL_VERIFYHOST, 0L);
    } else {
        curl_easy_setopt(h, CURLOPT_SSL_VERIFYPEER, 1L);
        curl_easy_setopt(h, CURLOPT_SSL_VERIFYHOST, 2L);
    }

    code = curl_easy_perform(h);
    *curlCode = code;
    if (code == 0) {
        curl_easy_getinfo(h, CURLINFO_RESPONSE_CODE, status);
    } else {
        char tmp[128];
        const char *msg = curl_easy_strerror(code);
        snprintf(tmp, sizeof(tmp), "curl#%d: %s", code, msg ? msg : "unknown");
        *errMsg = dup_str(tmp);
    }

    if (list) curl_slist_free_all(list);
    curl_easy_cleanup(h);
    return code == 0 ? 0 : -1;
}

/* 证书类错误（设备无 CA 库时命中） */
static int is_cert_error(int code) {
    switch (code) {
        case 35: /* SSL connect error */
        case 51: /* peer certificate cannot be authenticated */
        case 58: /* problem with local certificate */
        case 59: /* could not use specified SSL cipher */
        case 60: /* peer certificate cannot be authenticated with known CA */
        case 66: /* SSL engine init failed */
        case 77: /* problem with the SSL CA cert (path? access rights?) */
        case 83: /* issuer check failed */
        case 90: /* OCSP response invalid */
        case 91: /* OCSP response error */
            return 1;
        default:
            return 0;
    }
}

/* ---------------- JS 绑定 ---------------- */

static JSValue build_result(JSContext *ctx, struct resp_buf *b, long status, int curlCode,
                            const char *errMsg, int insecure) {
    JSValue obj = JS_NewObject(ctx);
    JS_SetPropertyStr(ctx, obj, "status", JS_NewInt32(ctx, (int)status));
    JS_SetPropertyStr(ctx, obj, "body", JS_NewStringLen(ctx, b->data ? b->data : "", b->len));
    JS_SetPropertyStr(ctx, obj, "curlCode", JS_NewInt32(ctx, curlCode));
    JS_SetPropertyStr(ctx, obj, "insecure", JS_NewBool(ctx, insecure ? 1 : 0));
    if (errMsg) JS_SetPropertyStr(ctx, obj, "error", JS_NewString(ctx, errMsg));
    else JS_SetPropertyStr(ctx, obj, "error", JS_NULL);
    return obj;
}

/* postSync(url, headers, body, timeoutMs[, mode])
 *   mode: 0/缺省 = 先校验证书，遇证书错误自动回退（结果 insecure=true）
 *         1       = 直接跳过证书校验（诊断用）
 *         2       = 严格校验，不回退
 * 返回 { status, body, error, curlCode, insecure }
 */
static JSValue js_post_sync(JSContext *ctx, JSValueConst this_val, int argc, JSValueConst *argv) {
    const char *url = NULL;
    const char *headers = NULL;
    const char *body = NULL;
    size_t bodyLen = 0;
    int timeoutMs = 60000;
    int mode = 0;
    int insecure = 0;
    struct resp_buf b;
    long status = 0;
    int curlCode = 0;
    char *errMsg = NULL;
    JSValue res;

    (void)this_val;
    if (argc < 3) {
        return JS_ThrowTypeError(ctx, "httpjson.postSync(url, headers, body, timeoutMs[, mode])");
    }
    url = JS_ToCString(ctx, argv[0]);
    if (!url) return JS_EXCEPTION;
    if (!JS_IsUndefined(argv[1]) && !JS_IsNull(argv[1])) headers = JS_ToCString(ctx, argv[1]);
    body = JS_ToCStringLen(ctx, &bodyLen, argv[2]);
    if (!body) {
        JS_FreeCString(ctx, url);
        if (headers) JS_FreeCString(ctx, headers);
        return JS_EXCEPTION;
    }
    if (argc > 3) JS_ToInt32(ctx, &timeoutMs, argv[3]);
    if (timeoutMs <= 0) timeoutMs = 60000;
    if (argc > 4) JS_ToInt32(ctx, &mode, argv[4]);

    memset(&b, 0, sizeof(b));
    if (mode == 1) insecure = 1;
    do_post(url, headers ? headers : "", body, (long)bodyLen, (long)timeoutMs, insecure,
            &b, &status, &curlCode, &errMsg);

    if (errMsg && mode == 0 && is_cert_error(curlCode)) {
        /* 设备无 CA 库：按运行时同样不校验的方式重试一次，并在结果中标记 */
        if (b.data) {
            free(b.data);
            memset(&b, 0, sizeof(b));
        }
        free(errMsg);
        errMsg = NULL;
        do_post(url, headers ? headers : "", body, (long)bodyLen, (long)timeoutMs, 1,
                &b, &status, &curlCode, &errMsg);
        insecure = 1;
    }

    res = build_result(ctx, &b, status, curlCode, errMsg, insecure);

    if (b.data) free(b.data);
    if (errMsg) free(errMsg);
    JS_FreeCString(ctx, url);
    if (headers) JS_FreeCString(ctx, headers);
    JS_FreeCString(ctx, body);
    return res;
}

/* ---------------- 异步任务：后台线程发请求，JS 轮询取结果 ---------------- */

/* getBinary(url, headers, timeoutMs) -> {ok, status, len, insecure, error, buf:ArrayBuffer}
 * 二进制安全出口：弹幕 seg.so(1.2MB protobuf) 等——jsapi http 实测把 body 截成 2 字节，不可用。
 * 证书错误按 postSync 同策略回退一次（结果 insecure=true）。 */
static JSValue js_get_binary(JSContext *ctx, JSValueConst this_val, int argc, JSValueConst *argv) {
    const char *url = NULL;
    const char *headers = NULL;
    int timeoutMs = 30000;
    int insecure = 0;
    struct resp_buf b;
    long status = 0;
    int curlCode = 0;
    char *errMsg = NULL;
    JSValue obj;

    (void)this_val;
    if (argc < 1) return JS_ThrowTypeError(ctx, "httpjson.getBinary(url, headers, timeoutMs)");
    url = JS_ToCString(ctx, argv[0]);
    if (!url) return JS_EXCEPTION;
    if (argc > 1 && !JS_IsUndefined(argv[1]) && !JS_IsNull(argv[1])) headers = JS_ToCString(ctx, argv[1]);
    if (argc > 2) JS_ToInt32(ctx, &timeoutMs, argv[2]);
    if (timeoutMs <= 0) timeoutMs = 30000;

    memset(&b, 0, sizeof(b));
    do_get(url, headers ? headers : "", (long)timeoutMs, 0, &b, &status, &curlCode, &errMsg);
    if (errMsg && is_cert_error(curlCode)) {
        if (b.data) {
            free(b.data);
            memset(&b, 0, sizeof(b));
        }
        free(errMsg);
        errMsg = NULL;
        do_get(url, headers ? headers : "", (long)timeoutMs, 1, &b, &status, &curlCode, &errMsg);
        insecure = 1;
    }

    obj = JS_NewObject(ctx);
    JS_SetPropertyStr(ctx, obj, "status", JS_NewInt32(ctx, (int)status));
    JS_SetPropertyStr(ctx, obj, "len", JS_NewInt32(ctx, (int)b.len));
    JS_SetPropertyStr(ctx, obj, "insecure", JS_NewBool(ctx, insecure));
    if (errMsg) {
        JS_SetPropertyStr(ctx, obj, "error", JS_NewString(ctx, errMsg));
        JS_SetPropertyStr(ctx, obj, "ok", JS_NewBool(ctx, 0));
    } else {
        JS_SetPropertyStr(ctx, obj, "error", JS_NULL);
        JS_SetPropertyStr(ctx, obj, "ok", JS_NewBool(ctx, status >= 200 && status < 300));
    }
    if (b.data && b.len > 0) {
        JS_SetPropertyStr(ctx, obj, "buf", JS_NewArrayBufferCopy(ctx, (const uint8_t *)b.data, b.len));
    } else {
        JS_SetPropertyStr(ctx, obj, "buf", JS_UNDEFINED);
    }
    if (b.data) free(b.data);
    if (errMsg) free(errMsg);
    JS_FreeCString(ctx, url);
    if (headers) JS_FreeCString(ctx, headers);
    return obj;
}

struct job {
    int id;
    int state;      /* 0=进行中 1=完成 */
    int cancelled;  /* 页面已销毁/丢弃 */
    char *url;
    char *headers;
    char *body;
    long bodyLen;
    long timeoutMs;
    int mode;
    char *result;   /* 完成后的 JSON 字符串 */
    struct job *next;
};

static struct job *g_jobs = NULL;
static pthread_mutex_t g_mu = PTHREAD_MUTEX_INITIALIZER;
static int g_next_id = 1;

static void buf_put(struct resp_buf *b, const char *s, size_t n) {
    if (b->len + n + 1 > b->cap) {
        size_t cap = b->cap ? b->cap : 256;
        while (cap < b->len + n + 1) cap *= 2;
        char *p = (char *)realloc(b->data, cap);
        if (!p) return;
        b->data = p;
        b->cap = cap;
    }
    memcpy(b->data + b->len, s, n);
    b->len += n;
    b->data[b->len] = '\0';
}

static void buf_putc2(struct resp_buf *b, char ch) {
    buf_put(b, &ch, 1);
}

static void buf_put_int(struct resp_buf *b, long v) {
    char tmp[32];
    snprintf(tmp, sizeof(tmp), "%ld", v);
    buf_put(b, tmp, strlen(tmp));
}

/* 追加一个 JSON 字符串字面量（含转义） */
static void buf_put_json_string(struct resp_buf *b, const char *s, size_t n) {
    size_t i;
    buf_putc2(b, '"');
    for (i = 0; i < n; i++) {
        unsigned char ch = (unsigned char)s[i];
        switch (ch) {
            case '"': buf_put(b, "\\\"", 2); break;
            case '\\': buf_put(b, "\\\\", 2); break;
            case '\n': buf_put(b, "\\n", 2); break;
            case '\r': buf_put(b, "\\r", 2); break;
            case '\t': buf_put(b, "\\t", 2); break;
            default:
                if (ch < 0x20) {
                    char tmp[8];
                    snprintf(tmp, sizeof(tmp), "\\u%04x", ch);
                    buf_put(b, tmp, strlen(tmp));
                } else {
                    buf_putc2(b, (char)ch);
                }
        }
    }
    buf_putc2(b, '"');
}

static char *marshal_result(long status, int curlCode, const char *errMsg, struct resp_buf *b, int insecure) {
    struct resp_buf out;
    memset(&out, 0, sizeof(out));
    buf_put(&out, "{\"status\":", 10);
    buf_put_int(&out, status);
    buf_put(&out, ",\"curlCode\":", 12);
    buf_put_int(&out, curlCode);
    buf_put(&out, ",\"insecure\":", 12);
    buf_put_int(&out, insecure ? 1 : 0);
    buf_put(&out, ",\"error\":", 9);
    if (errMsg) buf_put_json_string(&out, errMsg, strlen(errMsg));
    else buf_put(&out, "null", 4);
    buf_put(&out, ",\"body\":", 8);
    buf_put_json_string(&out, b->data ? b->data : "", b->len);
    buf_putc2(&out, '}');
    return out.data;
}

static void *job_thread(void *arg) {
    struct job *j = (struct job *)arg;
    struct resp_buf b;
    long status = 0;
    int code = 0;
    char *err = NULL;
    int insecure = (j->mode == 1);
    char *res = NULL;

    memset(&b, 0, sizeof(b));
    do_post(j->url, j->headers, j->body, j->bodyLen, j->timeoutMs, insecure, &b, &status, &code, &err);
    if (err && j->mode == 0 && is_cert_error(code)) {
        /* 设备无 CA 库：按运行时同样方式重试一次（结果标记 insecure） */
        if (b.data) {
            free(b.data);
            memset(&b, 0, sizeof(b));
        }
        free(err);
        err = NULL;
        do_post(j->url, j->headers, j->body, j->bodyLen, j->timeoutMs, 1, &b, &status, &code, &err);
        insecure = 1;
    }
    res = marshal_result(status, code, err, &b, insecure);
    if (b.data) free(b.data);
    if (err) free(err);

    pthread_mutex_lock(&g_mu);
    j->result = res;
    j->state = 1;
    if (j->cancelled) {
        /* 已被取消：直接回收，不留在队列里 */
        struct job **pp = &g_jobs;
        while (*pp && *pp != j) pp = &(*pp)->next;
        if (*pp == j) *pp = j->next;
        free(j->url);
        free(j->headers);
        free(j->body);
        free(j->result);
        free(j);
    }
    pthread_mutex_unlock(&g_mu);
    return NULL;
}

/* startPost(url, headers, body, timeoutMs) -> 任务 id（0 表示失败） */
static JSValue js_start_post(JSContext *ctx, JSValueConst this_val, int argc, JSValueConst *argv) {
    const char *url = NULL;
    const char *headers = NULL;
    const char *body = NULL;
    size_t bodyLen = 0;
    int timeoutMs = 60000;
    struct job *j = NULL;
    pthread_t th;

    (void)this_val;
    if (argc < 3) return JS_ThrowTypeError(ctx, "startPost(url, headers, body, timeoutMs)");
    url = JS_ToCString(ctx, argv[0]);
    if (!url) return JS_EXCEPTION;
    if (!JS_IsUndefined(argv[1]) && !JS_IsNull(argv[1])) headers = JS_ToCString(ctx, argv[1]);
    body = JS_ToCStringLen(ctx, &bodyLen, argv[2]);
    if (!body) {
        JS_FreeCString(ctx, url);
        if (headers) JS_FreeCString(ctx, headers);
        return JS_EXCEPTION;
    }
    if (argc > 3) JS_ToInt32(ctx, &timeoutMs, argv[3]);
    if (timeoutMs <= 0) timeoutMs = 60000;

    j = (struct job *)calloc(1, sizeof(struct job));
    if (!j) {
        JS_FreeCString(ctx, url);
        if (headers) JS_FreeCString(ctx, headers);
        JS_FreeCString(ctx, body);
        return JS_ThrowInternalError(ctx, "httpjson: out of memory");
    }
    j->url = dup_str(url);
    j->headers = dup_str(headers ? headers : "");
    j->body = (char *)malloc(bodyLen + 1);
    if (j->body) {
        memcpy(j->body, body, bodyLen);
        j->body[bodyLen] = '\0';
    }
    j->bodyLen = (long)bodyLen;
    j->timeoutMs = (long)timeoutMs;
    j->mode = 0;
    j->state = 0;
    JS_FreeCString(ctx, url);
    if (headers) JS_FreeCString(ctx, headers);
    JS_FreeCString(ctx, body);
    if (!j->url || !j->headers || !j->body) {
        free(j->url);
        free(j->headers);
        free(j->body);
        free(j);
        return JS_ThrowInternalError(ctx, "httpjson: out of memory");
    }

    pthread_mutex_lock(&g_mu);
    j->id = g_next_id++;
    j->next = g_jobs;
    g_jobs = j;
    pthread_mutex_unlock(&g_mu);

    if (pthread_create(&th, NULL, job_thread, j) != 0) {
        struct job **pp;
        pthread_mutex_lock(&g_mu);
        pp = &g_jobs;
        while (*pp && *pp != j) pp = &(*pp)->next;
        if (*pp == j) *pp = j->next;
        pthread_mutex_unlock(&g_mu);
        free(j->url);
        free(j->headers);
        free(j->body);
        free(j);
        return JS_ThrowInternalError(ctx, "httpjson: pthread_create failed");
    }
    pthread_detach(th);
    return JS_NewInt32(ctx, j->id);
}

/* takeResult(id) -> 结果 JSON 字符串；未完成返回 null */
static JSValue js_take_result(JSContext *ctx, JSValueConst this_val, int argc, JSValueConst *argv) {
    int id = 0;
    struct job *j = NULL;
    struct job **pp = NULL;
    JSValue res;

    (void)this_val;
    if (argc < 1) return JS_NULL;
    JS_ToInt32(ctx, &id, argv[0]);
    if (id <= 0) return JS_NULL;

    pthread_mutex_lock(&g_mu);
    pp = &g_jobs;
    while (*pp && (*pp)->id != id) pp = &(*pp)->next;
    j = *pp;
    if (!j || j->state != 1) {
        pthread_mutex_unlock(&g_mu);
        return JS_NULL;
    }
    *pp = j->next;
    pthread_mutex_unlock(&g_mu);

    res = JS_NewString(ctx, j->result ? j->result : "{}");
    free(j->url);
    free(j->headers);
    free(j->body);
    free(j->result);
    free(j);
    return res;
}

/* cancelAll()：页面销毁时调用；进行中的任务标记取消，完成后自行回收 */
static JSValue js_cancel_all(JSContext *ctx, JSValueConst this_val, int argc, JSValueConst *argv) {
    struct job **pp = NULL;
    (void)this_val;
    (void)argc;
    (void)argv;
    pthread_mutex_lock(&g_mu);
    pp = &g_jobs;
    while (*pp) {
        struct job *j = *pp;
        if (j->state == 1) {
            *pp = j->next;
            free(j->url);
            free(j->headers);
            free(j->body);
            free(j->result);
            free(j);
        } else {
            j->cancelled = 1;
            pp = &j->next;
        }
    }
    pthread_mutex_unlock(&g_mu);
    return JS_UNDEFINED;
}

/* ---------------- 视频缓存：后台线程流式下载 + 进度轮询 + ffmpeg 无损封装 ---------------- */

struct dl_job {
    int id;
    int state;      /* 0=downloading, 1=muxing, 2=done, 3=error, 4=cancelled */
    int cancelled;
    int progress;   /* 0..100 */
    long long downloaded;
    long long total;
    long long finalSize;
    char *videoUrl;
    char *audioUrl;
    char *headers;
    char *savePath;
    long timeoutMs;
    char errMsg[256];
    struct dl_job *next;
};

static struct dl_job *g_dl_jobs = NULL;
static pthread_mutex_t g_dl_mu = PTHREAD_MUTEX_INITIALIZER;
static int g_dl_next_id = 1;

static int is_safe_cache_path(const char *p) {
    size_t i, n;
    if (!p || !p[0]) return 0;
    n = strlen(p);
    if (n > 512) return 0;
    if (strncmp(p, "/userdisk/BiliNextCache/", 24) != 0 &&
        strncmp(p, "/userdata/BiliNextCache/", 24) != 0) {
        return 0;
    }
    if (strstr(p, "..") != NULL) return 0;
    for (i = 0; i < n; i++) {
        unsigned char c = (unsigned char)p[i];
        if (c <= 0x20 || c >= 0x7f) return 0;
    }
    return 1;
}

/* 运行时择优选择缓存根目录：依次检查 /userdisk 与 /userdata，均可用时取剩余空间更大者。 */
static void pick_cache_dir(char *out, size_t cap) {
    static const char *const roots[2] = { "/userdisk", "/userdata" };
    const char *best = NULL;
    unsigned long long bestAvail = 0;
    int i;
    for (i = 0; i < 2; i++) {
        struct stat st;
        struct statvfs sv;
        unsigned long long avail = 0;
        if (stat(roots[i], &st) != 0 || !S_ISDIR(st.st_mode)) continue;
        if (access(roots[i], W_OK | X_OK) != 0) continue;
        if (statvfs(roots[i], &sv) == 0) {
            avail = (unsigned long long)sv.f_bavail * (unsigned long long)sv.f_frsize;
        }
        if (!best || avail > bestAvail) {
            best = roots[i];
            bestAvail = avail;
        }
    }
    if (!best) best = "/userdata";
    snprintf(out, cap, "%s/BiliNextCache", best);
}

static int ensure_cache_dir(const char *savePath) {
    char dir[512];
    const char *slash = strrchr(savePath, '/');
    size_t len;
    if (!slash) return -1;
    len = (size_t)(slash - savePath);
    if (len == 0 || len >= sizeof(dir)) return -1;
    memcpy(dir, savePath, len);
    dir[len] = '\0';
    if (mkdir(dir, 0755) == 0 || errno == EEXIST) return 0;
    return -1;
}

static void dl_set_error(struct dl_job *j, const char *msg) {
    pthread_mutex_lock(&g_dl_mu);
    if (j->cancelled) {
        j->state = 4;
    } else {
        j->state = 3;
        snprintf(j->errMsg, sizeof(j->errMsg), "%s", msg ? msg : "download failed");
    }
    pthread_mutex_unlock(&g_dl_mu);
}

struct dl_prog_ctx {
    struct dl_job *job;
    CURL *curl;
    int basePct;
    int spanPct;
    long long written;
    FILE *fp;
};

static size_t dl_write_cb(char *ptr, size_t size, size_t nmemb, void *userdata) {
    struct dl_prog_ctx *pc = (struct dl_prog_ctx *)userdata;
    size_t n = size * nmemb;
    long respCode = 0;
    size_t w;
    if (!pc || !pc->fp) return 0;
    if (pc->curl) {
        curl_easy_getinfo(pc->curl, CURLINFO_RESPONSE_CODE, &respCode);
        if (respCode >= 300 && respCode < 400) {
            return n;
        }
    }
    w = fwrite(ptr, 1, n, pc->fp);
    pc->written += (long long)w;
    return w;
}

static int dl_progress_cb(void *clientp, double dltotal, double dlnow, double ultotal, double ulnow) {
    struct dl_prog_ctx *pc = (struct dl_prog_ctx *)clientp;
    struct dl_job *j;
    long respCode = 0;
    int pct;
    (void)ultotal;
    (void)ulnow;
    (void)dlnow;
    if (!pc || !pc->job) return 0;
    j = pc->job;

    if (pc->curl) {
        curl_easy_getinfo(pc->curl, CURLINFO_RESPONSE_CODE, &respCode);
    }

    pthread_mutex_lock(&g_dl_mu);
    if (j->cancelled) {
        pthread_mutex_unlock(&g_dl_mu);
        return 1; /* 非 0 立即中止 curl_easy_perform */
    }
    /* Ignore 3xx redirect bodies and header-only phases before real file bytes are written,
     * otherwise a small 302 Content-Length (~140B) latches progress to 98%/82% immediately. */
    if ((respCode != 200 && respCode != 206) || pc->written <= 0) {
        pthread_mutex_unlock(&g_dl_mu);
        return 0;
    }
    j->downloaded = pc->written;
    if (dltotal > 0 && dltotal >= (double)pc->written) {
        double ratio = (double)pc->written / dltotal;
        if (ratio < 0.0) ratio = 0.0;
        if (ratio > 1.0) ratio = 1.0;
        j->total = (long long)dltotal;
        pct = pc->basePct + (int)(ratio * (double)pc->spanPct);
        if (pct > pc->basePct + pc->spanPct) pct = pc->basePct + pc->spanPct;
        if (pct > j->progress) j->progress = pct;
    }
    pthread_mutex_unlock(&g_dl_mu);
    return 0;
}

static int dl_fetch_one(struct dl_job *j, const char *url, const char *headersText,
                        const char *dstPath, int basePct, int spanPct, long timeoutMs,
                        int insecure, long *statusOut, int *curlCodeOut, char *errOut, size_t errCap) {
    CURL *h;
    CURL_slist *list = NULL;
    struct dl_prog_ctx pc;
    int code;
    long status = 0;

    *statusOut = 0;
    *curlCodeOut = 0;
    errOut[0] = '\0';

    memset(&pc, 0, sizeof(pc));
    pc.job = j;
    pc.basePct = basePct;
    pc.spanPct = spanPct;
    pc.fp = fopen(dstPath, "wb");
    if (!pc.fp) {
        snprintf(errOut, errCap, "fopen failed: errno=%d", errno);
        return -1;
    }

    h = curl_easy_init();
    if (!h) {
        fclose(pc.fp);
        unlink(dstPath);
        snprintf(errOut, errCap, "curl_easy_init failed");
        return -1;
    }

    if (headersText && headersText[0]) {
        char *copy = dup_str(headersText);
        if (copy) {
            char *save = NULL;
            char *line = strtok_r(copy, "\n", &save);
            while (line) {
                size_t l = strlen(line);
                while (l && (line[l - 1] == '\r' || line[l - 1] == ' ')) line[--l] = '\0';
                if (l) list = curl_slist_append(list, line);
                line = strtok_r(NULL, "\n", &save);
            }
            free(copy);
        }
    }

    curl_easy_setopt(h, CURLOPT_URL, url);
    pc.curl = h;
    if (list) curl_easy_setopt(h, CURLOPT_HTTPHEADER, list);
    curl_easy_setopt(h, CURLOPT_WRITEFUNCTION, dl_write_cb);
    curl_easy_setopt(h, CURLOPT_WRITEDATA, &pc);
    curl_easy_setopt(h, CURLOPT_NOPROGRESS, 0L);
    curl_easy_setopt(h, CURLOPT_PROGRESSFUNCTION, dl_progress_cb);
    curl_easy_setopt(h, CURLOPT_PROGRESSDATA, &pc);
    curl_easy_setopt(h, CURLOPT_FOLLOWLOCATION, 1L);
    curl_easy_setopt(h, CURLOPT_NOSIGNAL, 1L);
    curl_easy_setopt(h, CURLOPT_FAILONERROR, 1L);
    curl_easy_setopt(h, CURLOPT_CONNECTTIMEOUT_MS, 15000L);
    curl_easy_setopt(h, CURLOPT_LOW_SPEED_LIMIT, 1024L);
    curl_easy_setopt(h, CURLOPT_LOW_SPEED_TIME, 30L);
    if (timeoutMs > 0) curl_easy_setopt(h, CURLOPT_TIMEOUT_MS, timeoutMs);
    curl_easy_setopt(h, CURLOPT_SSLVERSION, CURL_SSLVERSION_TLSv1_2 | CURL_SSLVERSION_MAX_TLSv1_2);
    if (insecure) {
        curl_easy_setopt(h, CURLOPT_SSL_VERIFYPEER, 0L);
        curl_easy_setopt(h, CURLOPT_SSL_VERIFYHOST, 0L);
    } else {
        curl_easy_setopt(h, CURLOPT_SSL_VERIFYPEER, 1L);
        curl_easy_setopt(h, CURLOPT_SSL_VERIFYHOST, 2L);
    }

    code = curl_easy_perform(h);
    *curlCodeOut = code;
    curl_easy_getinfo(h, CURLINFO_RESPONSE_CODE, &status);
    *statusOut = status;

    if (list) curl_slist_free_all(list);
    curl_easy_cleanup(h);
    fclose(pc.fp);

    if (code != 0) {
        const char *msg = curl_easy_strerror(code);
        unlink(dstPath);
        snprintf(errOut, errCap, "curl#%d(HTTP %ld): %s", code, status, msg ? msg : "error");
        return -1;
    }
    if (pc.written <= 0) {
        unlink(dstPath);
        snprintf(errOut, errCap, "empty response (HTTP %ld)", status);
        return -1;
    }
    return 0;
}

static int dl_fetch_with_retry(struct dl_job *j, const char *url, const char *headersText,
                               const char *dstPath, int basePct, int spanPct, long timeoutMs,
                               char *errOut, size_t errCap) {
    long status = 0;
    int code = 0;
    if (dl_fetch_one(j, url, headersText, dstPath, basePct, spanPct, timeoutMs, 0,
                     &status, &code, errOut, errCap) == 0) {
        return 0;
    }
    if (!j->cancelled && is_cert_error(code)) {
        return dl_fetch_one(j, url, headersText, dstPath, basePct, spanPct, timeoutMs, 1,
                            &status, &code, errOut, errCap);
    }
    return -1;
}

static void dl_drain_fd(int fd, char *buf, size_t cap, size_t *len) {
    char tmp[128];
    if (fd < 0 || !buf || cap < 2 || !len) return;
    for (;;) {
        ssize_t n = read(fd, tmp, sizeof(tmp));
        if (n > 0) {
            size_t avail = (cap - 1 > *len) ? (cap - 1 - *len) : 0;
            size_t copy = ((size_t)n < avail) ? (size_t)n : avail;
            if (copy > 0) {
                memcpy(buf + *len, tmp, copy);
                *len += copy;
                buf[*len] = '\0';
            }
        } else {
            break;
        }
    }
}

static int dl_pid_alive(pid_t pid) {
    char path[64];
    if (pid <= 0) return 0;
    snprintf(path, sizeof(path), "/proc/%d", (int)pid);
    return access(path, F_OK) == 0;
}

/* 固定 argv 调用 ffmpeg 无损合并音视频轨为 matroska，不经 shell。
 * 宿主 miniapp 常置 SIGCHLD=SIG_IGN（内核自动回收子进程，waitpid 会返 ECHILD），
 * 因此用子进程恢复 SIG_DFL 再 Wait grandchild，通过匿名管道回传真实退出码与 stderr。 */
static int dl_mux_mkv(struct dl_job *j, const char *vpath, const char *apath,
                      const char *outpath, char *errOut, size_t errCap) {
    int stPipe[2] = { -1, -1 };
    int errPipe[2] = { -1, -1 };
    pid_t pid;
    int code = -1;
    size_t got = 0;
    char codeBuf[sizeof(int)];
    char errBuf[192];
    size_t errLen = 0;
    struct stat outSt;

    if (errOut && errCap > 0) errOut[0] = '\0';
    errBuf[0] = '\0';

    if (pipe(stPipe) != 0) {
        if (errOut) snprintf(errOut, errCap, "ffmpeg mux pipe failed: errno=%d", errno);
        return -1;
    }
    if (pipe(errPipe) != 0) {
        close(stPipe[0]);
        close(stPipe[1]);
        if (errOut) snprintf(errOut, errCap, "ffmpeg mux errpipe failed: errno=%d", errno);
        return -1;
    }
    fcntl(stPipe[0], F_SETFD, FD_CLOEXEC);
    fcntl(stPipe[1], F_SETFD, FD_CLOEXEC);
    fcntl(errPipe[0], F_SETFD, FD_CLOEXEC);
    fcntl(errPipe[1], F_SETFD, FD_CLOEXEC);

    pid = fork();
    if (pid < 0) {
        close(stPipe[0]); close(stPipe[1]);
        close(errPipe[0]); close(errPipe[1]);
        if (errOut) snprintf(errOut, errCap, "ffmpeg fork failed: errno=%d", errno);
        return -1;
    }
    if (pid == 0) {
        pid_t gc;
        int gst = 0;
        int rc = 1;
        setpgid(0, 0);
        signal(SIGCHLD, SIG_DFL);
        signal(SIGPIPE, SIG_DFL);
        close(stPipe[0]);
        close(errPipe[0]);

        gc = fork();
        if (gc < 0) {
            rc = 126;
            (void)!write(stPipe[1], &rc, sizeof(rc));
            _exit(126);
        }
        if (gc == 0) {
            int nullFd = open("/dev/null", O_RDWR);
            close(stPipe[1]);
            if (nullFd >= 0) {
                dup2(nullFd, STDIN_FILENO);
                dup2(nullFd, STDOUT_FILENO);
                if (nullFd > STDERR_FILENO) close(nullFd);
            }
            dup2(errPipe[1], STDERR_FILENO);
            if (errPipe[1] > STDERR_FILENO) close(errPipe[1]);

            execl("/bin/ffmpeg", "ffmpeg", "-nostdin", "-loglevel", "error", "-y",
                  "-i", vpath, "-i", apath, "-c", "copy", "-f", "matroska", outpath, (char *)NULL);
            execl("/usr/bin/ffmpeg", "ffmpeg", "-nostdin", "-loglevel", "error", "-y",
                  "-i", vpath, "-i", apath, "-c", "copy", "-f", "matroska", outpath, (char *)NULL);
            (void)!write(STDERR_FILENO, "exec ffmpeg failed", 18);
            _exit(127);
        }

        close(errPipe[1]);
        while (waitpid(gc, &gst, 0) < 0 && errno == EINTR) {}
        if (WIFEXITED(gst)) rc = WEXITSTATUS(gst);
        else if (WIFSIGNALED(gst)) rc = 128 + WTERMSIG(gst);
        else rc = 1;
        (void)!write(stPipe[1], &rc, sizeof(rc));
        close(stPipe[1]);
        _exit(0);
    }

    (void)setpgid(pid, pid);
    close(stPipe[1]);
    close(errPipe[1]);
    fcntl(stPipe[0], F_SETFL, O_NONBLOCK);
    fcntl(errPipe[0], F_SETFL, O_NONBLOCK);

    for (;;) {
        int cancel;
        int st = 0;
        pid_t w;
        ssize_t n;

        dl_drain_fd(errPipe[0], errBuf, sizeof(errBuf), &errLen);

        n = read(stPipe[0], codeBuf + got, sizeof(codeBuf) - got);
        if (n > 0) {
            got += (size_t)n;
            if (got == sizeof(codeBuf)) {
                memcpy(&code, codeBuf, sizeof(code));
                break;
            }
        } else if (n == 0) {
            /* 写端关闭且没读满退出码：wrapper 异常退出 */
            break;
        } else if (errno != EAGAIN && errno != EWOULDBLOCK && errno != EINTR) {
            break;
        }

        w = waitpid(pid, &st, WNOHANG);
        if (w == pid || (w < 0 && errno == ECHILD && !dl_pid_alive(pid))) {
            /* wrapper 已结束，再读一次管子把余下字节与退出码收净 */
            dl_drain_fd(errPipe[0], errBuf, sizeof(errBuf), &errLen);
            n = read(stPipe[0], codeBuf + got, sizeof(codeBuf) - got);
            if (n > 0) got += (size_t)n;
            if (got == sizeof(codeBuf)) memcpy(&code, codeBuf, sizeof(code));
            break;
        }

        pthread_mutex_lock(&g_dl_mu);
        cancel = j->cancelled;
        pthread_mutex_unlock(&g_dl_mu);
        if (cancel) {
            kill(-pid, SIGKILL);
            kill(pid, SIGKILL);
            for (int k = 0; k < 10; k++) {
                if (waitpid(pid, &st, WNOHANG) == pid || !dl_pid_alive(pid)) break;
                usleep(20000);
            }
            close(stPipe[0]);
            close(errPipe[0]);
            if (errOut) snprintf(errOut, errCap, "cancelled");
            return -1;
        }
        usleep(50000);
    }

    dl_drain_fd(errPipe[0], errBuf, sizeof(errBuf), &errLen);
    close(stPipe[0]);
    close(errPipe[0]);
    {
        int st = 0;
        (void)waitpid(pid, &st, WNOHANG);
    }

    while (errLen > 0 && (errBuf[errLen - 1] == '\n' || errBuf[errLen - 1] == '\r' || errBuf[errLen - 1] == ' ')) {
        errBuf[--errLen] = '\0';
    }
    if (code == 0 && stat(outpath, &outSt) == 0 && outSt.st_size > 0) {
        return 0;
    }
    if (errOut && errCap > 0) {
        if (errBuf[0]) {
            snprintf(errOut, errCap, "ffmpeg mux failed(rc=%d): %s", code, errBuf);
        } else {
            snprintf(errOut, errCap, "ffmpeg mux failed(rc=%d)", code);
        }
    }
    return -1;
}

static void *dl_worker_thread(void *arg) {
    struct dl_job *j = (struct dl_job *)arg;
    char vpart[560];
    char apart[560];
    char tmpout[560];
    char err[256];
    int hasAudio = (j->audioUrl && j->audioUrl[0] != '\0');
    struct stat st;

    if (ensure_cache_dir(j->savePath) != 0) {
        dl_set_error(j, "create cache dir failed");
        return NULL;
    }

    if (!hasAudio) {
        snprintf(vpart, sizeof(vpart), "%s.part", j->savePath);
        if (dl_fetch_with_retry(j, j->videoUrl, j->headers, vpart, 0, 98, j->timeoutMs,
                                err, sizeof(err)) != 0) {
            unlink(vpart);
            dl_set_error(j, err);
            return NULL;
        }
        if (rename(vpart, j->savePath) != 0) {
            unlink(vpart);
            dl_set_error(j, "rename failed");
            return NULL;
        }
    } else {
        snprintf(vpart, sizeof(vpart), "%s.v.part", j->savePath);
        snprintf(apart, sizeof(apart), "%s.a.part", j->savePath);
        snprintf(tmpout, sizeof(tmpout), "%s.mux.part", j->savePath);

        if (dl_fetch_with_retry(j, j->videoUrl, j->headers, vpart, 0, 82, j->timeoutMs,
                                err, sizeof(err)) != 0) {
            unlink(vpart);
            dl_set_error(j, err);
            return NULL;
        }
        if (dl_fetch_with_retry(j, j->audioUrl, j->headers, apart, 82, 13, j->timeoutMs,
                                err, sizeof(err)) != 0) {
            unlink(vpart);
            unlink(apart);
            dl_set_error(j, err);
            return NULL;
        }
        pthread_mutex_lock(&g_dl_mu);
        if (!j->cancelled) {
            j->state = 1; /* muxing */
            if (j->progress < 96) j->progress = 96;
        }
        pthread_mutex_unlock(&g_dl_mu);

        if (dl_mux_mkv(j, vpart, apart, tmpout, err, sizeof(err)) != 0) {
            unlink(vpart);
            unlink(apart);
            unlink(tmpout);
            dl_set_error(j, err[0] ? err : "ffmpeg mux failed");
            return NULL;
        }
        unlink(vpart);
        unlink(apart);
        if (rename(tmpout, j->savePath) != 0) {
            unlink(tmpout);
            dl_set_error(j, "rename muxed file failed");
            return NULL;
        }
    }

    pthread_mutex_lock(&g_dl_mu);
    if (j->cancelled) {
        unlink(j->savePath);
        j->state = 4;
    } else {
        j->finalSize = (stat(j->savePath, &st) == 0) ? (long long)st.st_size : 0;
        j->progress = 100;
        j->state = 2; /* done */
    }
    pthread_mutex_unlock(&g_dl_mu);
    return NULL;
}

/* startDownload(videoUrl, audioUrl, headers, savePath, timeoutMs) -> id */
static JSValue js_start_download(JSContext *ctx, JSValueConst this_val, int argc, JSValueConst *argv) {
    const char *vurl = NULL;
    const char *aurl = NULL;
    const char *headers = NULL;
    const char *savePath = NULL;
    int timeoutMs = 1800000;
    struct dl_job *j = NULL;
    pthread_t th;

    (void)this_val;
    if (argc < 4) return JS_NewInt32(ctx, 0);
    vurl = JS_ToCString(ctx, argv[0]);
    if (!vurl || !vurl[0]) {
        if (vurl) JS_FreeCString(ctx, vurl);
        return JS_NewInt32(ctx, 0);
    }
    if (!JS_IsUndefined(argv[1]) && !JS_IsNull(argv[1])) aurl = JS_ToCString(ctx, argv[1]);
    if (!JS_IsUndefined(argv[2]) && !JS_IsNull(argv[2])) headers = JS_ToCString(ctx, argv[2]);
    savePath = JS_ToCString(ctx, argv[3]);
    if (argc > 4) JS_ToInt32(ctx, &timeoutMs, argv[4]);
    if (timeoutMs < 0) timeoutMs = 1800000;

    if (!savePath || !is_safe_cache_path(savePath)) {
        JS_FreeCString(ctx, vurl);
        if (aurl) JS_FreeCString(ctx, aurl);
        if (headers) JS_FreeCString(ctx, headers);
        if (savePath) JS_FreeCString(ctx, savePath);
        return JS_NewInt32(ctx, 0);
    }

    j = (struct dl_job *)calloc(1, sizeof(struct dl_job));
    if (!j) {
        JS_FreeCString(ctx, vurl);
        if (aurl) JS_FreeCString(ctx, aurl);
        if (headers) JS_FreeCString(ctx, headers);
        JS_FreeCString(ctx, savePath);
        return JS_NewInt32(ctx, 0);
    }
    j->videoUrl = dup_str(vurl);
    j->audioUrl = dup_str(aurl ? aurl : "");
    j->headers = dup_str(headers ? headers : "");
    j->savePath = dup_str(savePath);
    j->timeoutMs = (long)timeoutMs;
    j->state = 0;
    j->progress = 0;

    JS_FreeCString(ctx, vurl);
    if (aurl) JS_FreeCString(ctx, aurl);
    if (headers) JS_FreeCString(ctx, headers);
    JS_FreeCString(ctx, savePath);

    if (!j->videoUrl || !j->audioUrl || !j->headers || !j->savePath) {
        free(j->videoUrl);
        free(j->audioUrl);
        free(j->headers);
        free(j->savePath);
        free(j);
        return JS_NewInt32(ctx, 0);
    }

    pthread_mutex_lock(&g_dl_mu);
    j->id = g_dl_next_id++;
    j->next = g_dl_jobs;
    g_dl_jobs = j;
    pthread_mutex_unlock(&g_dl_mu);

    if (pthread_create(&th, NULL, dl_worker_thread, j) != 0) {
        struct dl_job **pp;
        pthread_mutex_lock(&g_dl_mu);
        pp = &g_dl_jobs;
        while (*pp && *pp != j) pp = &(*pp)->next;
        if (*pp == j) *pp = j->next;
        pthread_mutex_unlock(&g_dl_mu);
        free(j->videoUrl);
        free(j->audioUrl);
        free(j->headers);
        free(j->savePath);
        free(j);
        return JS_NewInt32(ctx, 0);
    }
    pthread_detach(th);
    return JS_NewInt32(ctx, j->id);
}

/* downloadProgress(id) -> JSON string or null */
static JSValue js_download_progress(JSContext *ctx, JSValueConst this_val, int argc, JSValueConst *argv) {
    int id = 0;
    struct dl_job *j;
    struct resp_buf out;
    const char *stStr = "downloading";
    JSValue res;

    (void)this_val;
    if (argc < 1) return JS_NULL;
    JS_ToInt32(ctx, &id, argv[0]);
    if (id <= 0) return JS_NULL;

    pthread_mutex_lock(&g_dl_mu);
    j = g_dl_jobs;
    while (j && j->id != id) j = j->next;
    if (!j) {
        pthread_mutex_unlock(&g_dl_mu);
        return JS_NULL;
    }
    switch (j->state) {
        case 0: stStr = "downloading"; break;
        case 1: stStr = "muxing"; break;
        case 2: stStr = "done"; break;
        case 3: stStr = "error"; break;
        case 4: stStr = "cancelled"; break;
        default: stStr = "error"; break;
    }
    memset(&out, 0, sizeof(out));
    buf_put(&out, "{\"id\":", 6);
    buf_put_int(&out, j->id);
    buf_put(&out, ",\"state\":", 9);
    buf_put_json_string(&out, stStr, strlen(stStr));
    buf_put(&out, ",\"progress\":", 12);
    buf_put_int(&out, j->progress);
    buf_put(&out, ",\"downloaded\":", 14);
    {
        char tmp[32];
        snprintf(tmp, sizeof(tmp), "%lld", j->downloaded);
        buf_put(&out, tmp, strlen(tmp));
    }
    buf_put(&out, ",\"total\":", 9);
    {
        char tmp[32];
        snprintf(tmp, sizeof(tmp), "%lld", j->total);
        buf_put(&out, tmp, strlen(tmp));
    }
    buf_put(&out, ",\"size\":", 8);
    {
        char tmp[32];
        snprintf(tmp, sizeof(tmp), "%lld", j->finalSize);
        buf_put(&out, tmp, strlen(tmp));
    }
    buf_put(&out, ",\"error\":", 9);
    if (j->errMsg[0]) buf_put_json_string(&out, j->errMsg, strlen(j->errMsg));
    else buf_put(&out, "null", 4);
    buf_putc2(&out, '}');
    pthread_mutex_unlock(&g_dl_mu);

    res = JS_NewString(ctx, out.data ? out.data : "{}");
    if (out.data) free(out.data);
    return res;
}

/* cancelDownload(id) -> bool */
static JSValue js_cancel_download(JSContext *ctx, JSValueConst this_val, int argc, JSValueConst *argv) {
    int id = 0;
    struct dl_job *j;
    int found = 0;

    (void)this_val;
    if (argc < 1) return JS_NewBool(ctx, 0);
    JS_ToInt32(ctx, &id, argv[0]);
    if (id <= 0) return JS_NewBool(ctx, 0);

    pthread_mutex_lock(&g_dl_mu);
    j = g_dl_jobs;
    while (j && j->id != id) j = j->next;
    if (j) {
        j->cancelled = 1;
        found = 1;
    }
    pthread_mutex_unlock(&g_dl_mu);
    return JS_NewBool(ctx, found);
}

/* fileInfo(path) -> { exists:bool, size:number } */
static JSValue js_file_info(JSContext *ctx, JSValueConst this_val, int argc, JSValueConst *argv) {
    const char *p = NULL;
    struct stat st;
    JSValue obj = JS_NewObject(ctx);
    int ok = 0;
    long long sz = 0;

    (void)this_val;
    if (argc >= 1 && !JS_IsUndefined(argv[0]) && !JS_IsNull(argv[0])) {
        p = JS_ToCString(ctx, argv[0]);
        if (p) {
            if (is_safe_cache_path(p) && stat(p, &st) == 0 && S_ISREG(st.st_mode)) {
                ok = 1;
                sz = (long long)st.st_size;
            }
            JS_FreeCString(ctx, p);
        }
    }
    JS_SetPropertyStr(ctx, obj, "exists", JS_NewBool(ctx, ok));
    JS_SetPropertyStr(ctx, obj, "size", JS_NewFloat64(ctx, (double)sz));
    return obj;
}

/* deleteFile(path) -> { ok:bool } */
static JSValue js_delete_file(JSContext *ctx, JSValueConst this_val, int argc, JSValueConst *argv) {
    const char *p = NULL;
    JSValue obj = JS_NewObject(ctx);
    int ok = 0;

    (void)this_val;
    if (argc >= 1 && !JS_IsUndefined(argv[0]) && !JS_IsNull(argv[0])) {
        p = JS_ToCString(ctx, argv[0]);
        if (p) {
            if (is_safe_cache_path(p)) {
                ok = (unlink(p) == 0 || errno == ENOENT) ? 1 : 0;
            }
            JS_FreeCString(ctx, p);
        }
    }
    JS_SetPropertyStr(ctx, obj, "ok", JS_NewBool(ctx, ok));
    return obj;
}

/* cacheDir() -> string ("/userdisk/BiliNextCache" 或 "/userdata/BiliNextCache") */
static JSValue js_cache_dir(JSContext *ctx, JSValueConst this_val, int argc, JSValueConst *argv) {
    char dir[64];
    (void)this_val;
    (void)argc;
    (void)argv;
    pick_cache_dir(dir, sizeof(dir));
    return JS_NewString(ctx, dir);
}

static int httpjson_module_init(JSContext *ctx, JSModuleDef *m) {
    JSValue def = JS_NewObject(ctx);
    JS_SetPropertyStr(ctx, def, "postSync", JS_NewCFunction(ctx, js_post_sync, "postSync", 5));
    JS_SetPropertyStr(ctx, def, "startPost", JS_NewCFunction(ctx, js_start_post, "startPost", 4));
    JS_SetPropertyStr(ctx, def, "takeResult", JS_NewCFunction(ctx, js_take_result, "takeResult", 1));
    JS_SetPropertyStr(ctx, def, "cancelAll", JS_NewCFunction(ctx, js_cancel_all, "cancelAll", 0));
    JS_SetPropertyStr(ctx, def, "getBinary", JS_NewCFunction(ctx, js_get_binary, "getBinary", 3));
    JS_SetPropertyStr(ctx, def, "startDownload", JS_NewCFunction(ctx, js_start_download, "startDownload", 5));
    JS_SetPropertyStr(ctx, def, "downloadProgress", JS_NewCFunction(ctx, js_download_progress, "downloadProgress", 1));
    JS_SetPropertyStr(ctx, def, "cancelDownload", JS_NewCFunction(ctx, js_cancel_download, "cancelDownload", 1));
    JS_SetPropertyStr(ctx, def, "fileInfo", JS_NewCFunction(ctx, js_file_info, "fileInfo", 1));
    JS_SetPropertyStr(ctx, def, "deleteFile", JS_NewCFunction(ctx, js_delete_file, "deleteFile", 1));
    JS_SetPropertyStr(ctx, def, "cacheDir", JS_NewCFunction(ctx, js_cache_dir, "cacheDir", 0));
    JS_SetModuleExport(ctx, m, "default", def);
    JS_SetModuleExport(ctx, m, "postSync", JS_NewCFunction(ctx, js_post_sync, "postSync", 5));
    JS_SetModuleExport(ctx, m, "startPost", JS_NewCFunction(ctx, js_start_post, "startPost", 4));
    JS_SetModuleExport(ctx, m, "takeResult", JS_NewCFunction(ctx, js_take_result, "takeResult", 1));
    JS_SetModuleExport(ctx, m, "cancelAll", JS_NewCFunction(ctx, js_cancel_all, "cancelAll", 0));
    JS_SetModuleExport(ctx, m, "getBinary", JS_NewCFunction(ctx, js_get_binary, "getBinary", 3));
    JS_SetModuleExport(ctx, m, "startDownload", JS_NewCFunction(ctx, js_start_download, "startDownload", 5));
    JS_SetModuleExport(ctx, m, "downloadProgress", JS_NewCFunction(ctx, js_download_progress, "downloadProgress", 1));
    JS_SetModuleExport(ctx, m, "cancelDownload", JS_NewCFunction(ctx, js_cancel_download, "cancelDownload", 1));
    JS_SetModuleExport(ctx, m, "fileInfo", JS_NewCFunction(ctx, js_file_info, "fileInfo", 1));
    JS_SetModuleExport(ctx, m, "deleteFile", JS_NewCFunction(ctx, js_delete_file, "deleteFile", 1));
    JS_SetModuleExport(ctx, m, "cacheDir", JS_NewCFunction(ctx, js_cache_dir, "cacheDir", 0));
    return 0;
}

static JSModuleDef *httpjson_module_load(JSContext *ctx, const char *moduleName) {
    if (strcmp(moduleName, "httpjson") == 0) {
        JSModuleDef *m = JS_NewCModule(ctx, moduleName, httpjson_module_init);
        if (!m) return NULL;
        JS_AddModuleExport(ctx, m, "default");
        JS_AddModuleExport(ctx, m, "postSync");
        JS_AddModuleExport(ctx, m, "startPost");
        JS_AddModuleExport(ctx, m, "takeResult");
        JS_AddModuleExport(ctx, m, "cancelAll");
        JS_AddModuleExport(ctx, m, "getBinary");
        JS_AddModuleExport(ctx, m, "startDownload");
        JS_AddModuleExport(ctx, m, "downloadProgress");
        JS_AddModuleExport(ctx, m, "cancelDownload");
        JS_AddModuleExport(ctx, m, "fileInfo");
        JS_AddModuleExport(ctx, m, "deleteFile");
        JS_AddModuleExport(ctx, m, "cacheDir");
        return m;
    }
    return NULL;
}


extern void registerCModuleLoader(const char *moduleName, LoadCModuleFunction loader);

JQUICK_EXPORT void custom_init_jsapis(void) {
    registerCModuleLoader("httpjson", &httpjson_module_load);
}
