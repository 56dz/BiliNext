/*
 * livedm —— 有道词典笔 Falcon 原生直播弹幕长连接模块（纯 C）
 *
 * 协议依据：bilibili-API-collect (docs/live/message_stream.md)
 *   - TCP 连接 getDanmuInfo 返回的 host:port（通常 2243）
 *   - 16 字节大端头：total_len(u32) + hdr_len(u16=16) + ver(u16) + op(u32) + seq(u32)
 *   - 上行 op=7 认证包（protover=2, platform="web", type=2, key=token）
 *   - 上行 op=2 心跳包（每 30 秒一次）
 *   - 下行 op=8 认证回复 / op=3 心跳回复(前4字节人气值) / op=5 普通包(ver=0 明文, ver=2 zlib)
 *
 * JS 用法：
 *   import { connect, poll, state, disconnect } from 'livedm'
 *   const id = connect(host, port, authJson)
 *   const msgs = poll(id)       // string[]（原始 JSON 文本列表）
 *   const st = state(id)        // { active, authOk, popularity, error }
 *   disconnect(id)
 */

#include <jquick_config.h>
#include <jsmodules/JSCModuleExtension.h>
#include <quickjs/quickjs.h>

#include <arpa/inet.h>
#include <errno.h>
#include <fcntl.h>
#include <netdb.h>
#include <pthread.h>
#include <stdint.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include <sys/select.h>
#include <sys/socket.h>
#include <sys/time.h>
#include <unistd.h>

/* ---------------- libz 最小声明（避免头文件依赖） ---------------- */
extern int uncompress(unsigned char *dest, unsigned long *destLen,
                      const unsigned char *source, unsigned long sourceLen);
#define Z_OK_VAL 0
#define Z_BUF_ERROR_VAL (-5)

#define MAX_QUEUE_ITEMS 256
#define MAX_PACKET_LEN (2 * 1024 * 1024)
#define HEARTBEAT_INTERVAL_MS 30000

struct msg_node {
    char *text;
    size_t len;
    struct msg_node *next;
};

struct dm_conn {
    int id;
    int active;
    int stop;
    int auth_ok;
    uint32_t popularity;
    int sock;
    char *host;
    int port;
    char *auth_json;
    char error[128];
    pthread_t th;
    int th_started;
    pthread_mutex_t mu;
    struct msg_node *q_head;
    struct msg_node *q_tail;
    int q_count;
};

static pthread_mutex_t g_conn_mu = PTHREAD_MUTEX_INITIALIZER;
static struct dm_conn *g_conn = NULL;
static int g_next_id = 1;

static uint64_t now_ms(void) {
    struct timeval tv;
    gettimeofday(&tv, NULL);
    return (uint64_t)tv.tv_sec * 1000ULL + (uint64_t)(tv.tv_usec / 1000);
}

static uint32_t read_u32_be(const uint8_t *p) {
    return ((uint32_t)p[0] << 24) | ((uint32_t)p[1] << 16) |
           ((uint32_t)p[2] << 8) | (uint32_t)p[3];
}

static uint16_t read_u16_be(const uint8_t *p) {
    return (uint16_t)(((uint16_t)p[0] << 8) | (uint16_t)p[1]);
}

static void write_u32_be(uint8_t *p, uint32_t v) {
    p[0] = (uint8_t)((v >> 24) & 0xff);
    p[1] = (uint8_t)((v >> 16) & 0xff);
    p[2] = (uint8_t)((v >> 8) & 0xff);
    p[3] = (uint8_t)(v & 0xff);
}

static void write_u16_be(uint8_t *p, uint16_t v) {
    p[0] = (uint8_t)((v >> 8) & 0xff);
    p[1] = (uint8_t)(v & 0xff);
}

static void set_error(struct dm_conn *c, const char *msg) {
    pthread_mutex_lock(&c->mu);
    snprintf(c->error, sizeof(c->error), "%s", msg ? msg : "unknown error");
    pthread_mutex_unlock(&c->mu);
}

static void push_msg(struct dm_conn *c, const char *data, size_t len) {
    if (!data || len == 0) return;
    struct msg_node *n = (struct msg_node *)malloc(sizeof(*n));
    if (!n) return;
    n->text = (char *)malloc(len + 1);
    if (!n->text) {
        free(n);
        return;
    }
    memcpy(n->text, data, len);
    n->text[len] = '\0';
    n->len = len;
    n->next = NULL;

    pthread_mutex_lock(&c->mu);
    while (c->q_count >= MAX_QUEUE_ITEMS && c->q_head) {
        struct msg_node *old = c->q_head;
        c->q_head = old->next;
        if (!c->q_head) c->q_tail = NULL;
        c->q_count--;
        free(old->text);
        free(old);
    }
    if (c->q_tail) {
        c->q_tail->next = n;
        c->q_tail = n;
    } else {
        c->q_head = n;
        c->q_tail = n;
    }
    c->q_count++;
    pthread_mutex_unlock(&c->mu);
}

static int send_all(int sock, const uint8_t *buf, size_t len) {
    size_t sent = 0;
    while (sent < len) {
        ssize_t w = send(sock, buf + sent, len - sent, MSG_NOSIGNAL);
        if (w < 0) {
            if (errno == EINTR) continue;
            if (errno == EAGAIN || errno == EWOULDBLOCK) {
                fd_set wfds;
                struct timeval tv;
                FD_ZERO(&wfds);
                FD_SET(sock, &wfds);
                tv.tv_sec = 2;
                tv.tv_usec = 0;
                if (select(sock + 1, NULL, &wfds, NULL, &tv) <= 0) return -1;
                continue;
            }
            return -1;
        }
        if (w == 0) return -1;
        sent += (size_t)w;
    }
    return 0;
}

static int send_packet(int sock, uint16_t ver, uint32_t op, uint32_t seq,
                       const char *body, size_t body_len) {
    size_t total = 16 + body_len;
    uint8_t *pkt = (uint8_t *)malloc(total);
    if (!pkt) return -1;
    write_u32_be(pkt, (uint32_t)total);
    write_u16_be(pkt + 4, 16);
    write_u16_be(pkt + 6, ver);
    write_u32_be(pkt + 8, op);
    write_u32_be(pkt + 12, seq);
    if (body_len > 0 && body) memcpy(pkt + 16, body, body_len);
    int rc = send_all(sock, pkt, total);
    free(pkt);
    return rc;
}

static void handle_plain_frames(struct dm_conn *c, const uint8_t *buf, size_t len) {
    size_t off = 0;
    while (off + 16 <= len) {
        uint32_t flen = read_u32_be(buf + off);
        uint16_t hlen = read_u16_be(buf + off + 4);
        if (flen < 16 || hlen < 16 || hlen > flen || off + flen > len) break;
        if (flen > hlen) {
            push_msg(c, (const char *)(buf + off + hlen), flen - hlen);
        }
        off += flen;
    }
}

static void handle_packet(struct dm_conn *c, uint16_t ver, uint32_t op,
                          const uint8_t *payload, size_t plen) {
    if (op == 8) {
        pthread_mutex_lock(&c->mu);
        c->auth_ok = 1;
        pthread_mutex_unlock(&c->mu);
        return;
    }
    if (op == 3) {
        if (plen >= 4) {
            uint32_t pop = read_u32_be(payload);
            pthread_mutex_lock(&c->mu);
            c->popularity = pop;
            pthread_mutex_unlock(&c->mu);
        }
        return;
    }
    if (op == 5) {
        if (ver == 0) {
            if (plen > 0) push_msg(c, (const char *)payload, plen);
        } else if (ver == 2 && plen > 0) {
            unsigned long out_cap = (unsigned long)(plen * 8 + 4096);
            if (out_cap < 32768) out_cap = 32768;
            while (out_cap <= (unsigned long)MAX_PACKET_LEN) {
                unsigned char *out = (unsigned char *)malloc(out_cap);
                if (!out) break;
                unsigned long out_len = out_cap;
                int zrc = uncompress(out, &out_len, payload, (unsigned long)plen);
                if (zrc == Z_OK_VAL) {
                    handle_plain_frames(c, out, (size_t)out_len);
                    free(out);
                    break;
                }
                free(out);
                if (zrc != Z_BUF_ERROR_VAL) break;
                out_cap *= 2;
            }
        }
    }
}

static int connect_tcp(const char *host, int port, int *stop_flag) {
    struct addrinfo hints;
    struct addrinfo *res = NULL;
    char port_str[16];
    memset(&hints, 0, sizeof(hints));
    hints.ai_family = AF_UNSPEC;
    hints.ai_socktype = SOCK_STREAM;
    snprintf(port_str, sizeof(port_str), "%d", port);
    if (getaddrinfo(host, port_str, &hints, &res) != 0 || !res) {
        return -1;
    }

    int sock = -1;
    for (struct addrinfo *ai = res; ai != NULL; ai = ai->ai_next) {
        if (*stop_flag) break;
        int s = socket(ai->ai_family, ai->ai_socktype, ai->ai_protocol);
        if (s < 0) continue;

        int flags = fcntl(s, F_GETFL, 0);
        if (flags >= 0) fcntl(s, F_SETFL, flags | O_NONBLOCK);

        int rc = connect(s, ai->ai_addr, ai->ai_addrlen);
        if (rc == 0) {
            sock = s;
            break;
        }
        if (errno == EINPROGRESS) {
            int ok = 0;
            for (int step = 0; step < 25 && !*stop_flag; step++) {
                fd_set wfds;
                struct timeval tv;
                FD_ZERO(&wfds);
                FD_SET(s, &wfds);
                tv.tv_sec = 0;
                tv.tv_usec = 200000;
                int sel = select(s + 1, NULL, &wfds, NULL, &tv);
                if (sel > 0) {
                    int so_err = 0;
                    socklen_t slen = sizeof(so_err);
                    if (getsockopt(s, SOL_SOCKET, SO_ERROR, &so_err, &slen) == 0 && so_err == 0) {
                        ok = 1;
                    }
                    break;
                } else if (sel < 0 && errno != EINTR) {
                    break;
                }
            }
            if (ok) {
                sock = s;
                break;
            }
        }
        close(s);
    }
    freeaddrinfo(res);
    return sock;
}

static void *worker_main(void *arg) {
    struct dm_conn *c = (struct dm_conn *)arg;
    int sock = connect_tcp(c->host, c->port, &c->stop);
    if (sock < 0) {
        if (!c->stop) set_error(c, "TCP connect failed");
        pthread_mutex_lock(&c->mu);
        c->active = 0;
        pthread_mutex_unlock(&c->mu);
        return NULL;
    }

    pthread_mutex_lock(&c->mu);
    c->sock = sock;
    pthread_mutex_unlock(&c->mu);

    uint32_t seq = 1;
    if (send_packet(sock, 1, 7, seq++, c->auth_json, strlen(c->auth_json)) != 0) {
        set_error(c, "Auth send failed");
        goto out;
    }

    uint64_t last_hb = now_ms();
    uint8_t *rx = NULL;
    size_t rx_len = 0;
    size_t rx_cap = 0;

    while (!c->stop) {
        uint64_t t = now_ms();
        if (t - last_hb >= HEARTBEAT_INTERVAL_MS) {
            static const char hb_body[] = "[object Object]";
            if (send_packet(sock, 1, 2, seq++, hb_body, sizeof(hb_body) - 1) != 0) {
                set_error(c, "Heartbeat send failed");
                break;
            }
            last_hb = t;
        }

        fd_set rfds;
        struct timeval tv;
        FD_ZERO(&rfds);
        FD_SET(sock, &rfds);
        tv.tv_sec = 0;
        tv.tv_usec = 200000;
        int sel = select(sock + 1, &rfds, NULL, NULL, &tv);
        if (sel < 0) {
            if (errno == EINTR) continue;
            set_error(c, "select failed");
            break;
        }
        if (sel == 0) continue;

        uint8_t tmp[4096];
        ssize_t n = recv(sock, tmp, sizeof(tmp), 0);
        if (n < 0) {
            if (errno == EINTR || errno == EAGAIN || errno == EWOULDBLOCK) continue;
            set_error(c, "recv failed");
            break;
        }
        if (n == 0) {
            if (!c->stop) set_error(c, "connection closed");
            break;
        }

        if (rx_len + (size_t)n > rx_cap) {
            size_t ncap = rx_cap ? rx_cap : 8192;
            while (ncap < rx_len + (size_t)n) ncap *= 2;
            if (ncap > (size_t)MAX_PACKET_LEN + 65536) {
                set_error(c, "rx buffer overflow");
                break;
            }
            uint8_t *np = (uint8_t *)realloc(rx, ncap);
            if (!np) break;
            rx = np;
            rx_cap = ncap;
        }
        memcpy(rx + rx_len, tmp, (size_t)n);
        rx_len += (size_t)n;

        while (rx_len >= 16) {
            uint32_t total_len = read_u32_be(rx);
            uint16_t hdr_len = read_u16_be(rx + 4);
            uint16_t ver = read_u16_be(rx + 6);
            uint32_t op = read_u32_be(rx + 8);
            if (total_len < 16 || hdr_len < 16 || hdr_len > total_len ||
                total_len > (uint32_t)MAX_PACKET_LEN) {
                set_error(c, "invalid packet header");
                rx_len = 0;
                c->stop = 1;
                break;
            }
            if (rx_len < total_len) break;

            handle_packet(c, ver, op, rx + hdr_len, total_len - hdr_len);
            size_t rem = rx_len - total_len;
            if (rem > 0) memmove(rx, rx + total_len, rem);
            rx_len = rem;
        }
    }

    free(rx);
out:
    pthread_mutex_lock(&c->mu);
    if (c->sock >= 0) {
        close(c->sock);
        c->sock = -1;
    }
    c->active = 0;
    pthread_mutex_unlock(&c->mu);
    return NULL;
}

static void destroy_conn(struct dm_conn *c) {
    if (!c) return;
    c->stop = 1;
    pthread_mutex_lock(&c->mu);
    if (c->sock >= 0) shutdown(c->sock, SHUT_RDWR);
    pthread_mutex_unlock(&c->mu);

    if (c->th_started) {
        pthread_join(c->th, NULL);
        c->th_started = 0;
    }
    while (c->q_head) {
        struct msg_node *n = c->q_head;
        c->q_head = n->next;
        free(n->text);
        free(n);
    }
    free(c->host);
    free(c->auth_json);
    pthread_mutex_destroy(&c->mu);
    free(c);
}

/* connect(host, port, authJson) -> connId */
static JSValue js_connect(JSContext *ctx, JSValueConst this_val, int argc, JSValueConst *argv) {
    (void)this_val;
    if (argc < 3) return JS_NewInt32(ctx, -1);
    const char *host = JS_ToCString(ctx, argv[0]);
    int32_t port = 0;
    JS_ToInt32(ctx, &port, argv[1]);
    const char *auth = JS_ToCString(ctx, argv[2]);
    if (!host || !auth || port <= 0) {
        if (host) JS_FreeCString(ctx, host);
        if (auth) JS_FreeCString(ctx, auth);
        return JS_NewInt32(ctx, -1);
    }

    struct dm_conn *c = (struct dm_conn *)calloc(1, sizeof(*c));
    if (!c) {
        JS_FreeCString(ctx, host);
        JS_FreeCString(ctx, auth);
        return JS_NewInt32(ctx, -1);
    }
    pthread_mutex_init(&c->mu, NULL);
    c->sock = -1;
    c->active = 1;
    c->port = port;
    c->host = strdup(host);
    c->auth_json = strdup(auth);
    JS_FreeCString(ctx, host);
    JS_FreeCString(ctx, auth);

    if (!c->host || !c->auth_json) {
        destroy_conn(c);
        return JS_NewInt32(ctx, -1);
    }

    struct dm_conn *old = NULL;
    pthread_mutex_lock(&g_conn_mu);
    old = g_conn;
    c->id = g_next_id++;
    if (g_next_id > 1000000) g_next_id = 1;
    g_conn = c;
    pthread_mutex_unlock(&g_conn_mu);

    if (old) destroy_conn(old);

    if (pthread_create(&c->th, NULL, worker_main, c) != 0) {
        pthread_mutex_lock(&g_conn_mu);
        if (g_conn == c) g_conn = NULL;
        pthread_mutex_unlock(&g_conn_mu);
        destroy_conn(c);
        return JS_NewInt32(ctx, -1);
    }
    c->th_started = 1;
    return JS_NewInt32(ctx, c->id);
}

/* poll(connId) -> string[] */
static JSValue js_poll(JSContext *ctx, JSValueConst this_val, int argc, JSValueConst *argv) {
    (void)this_val;
    int32_t id = 0;
    if (argc >= 1) JS_ToInt32(ctx, &id, argv[0]);

    JSValue arr = JS_NewArray(ctx);
    struct msg_node *head = NULL;

    pthread_mutex_lock(&g_conn_mu);
    struct dm_conn *c = g_conn;
    if (c && (id <= 0 || c->id == id)) {
        pthread_mutex_lock(&c->mu);
        head = c->q_head;
        c->q_head = NULL;
        c->q_tail = NULL;
        c->q_count = 0;
        pthread_mutex_unlock(&c->mu);
    }
    pthread_mutex_unlock(&g_conn_mu);

    uint32_t idx = 0;
    while (head) {
        struct msg_node *n = head;
        head = n->next;
        JS_SetPropertyUint32(ctx, arr, idx++, JS_NewStringLen(ctx, n->text, n->len));
        free(n->text);
        free(n);
    }
    return arr;
}

/* state(connId) -> { active, authOk, popularity, error } */
static JSValue js_state(JSContext *ctx, JSValueConst this_val, int argc, JSValueConst *argv) {
    (void)this_val;
    int32_t id = 0;
    if (argc >= 1) JS_ToInt32(ctx, &id, argv[0]);

    int active = 0;
    int auth_ok = 0;
    uint32_t pop = 0;
    char err[128] = {0};

    pthread_mutex_lock(&g_conn_mu);
    struct dm_conn *c = g_conn;
    if (c && (id <= 0 || c->id == id)) {
        pthread_mutex_lock(&c->mu);
        active = c->active;
        auth_ok = c->auth_ok;
        pop = c->popularity;
        snprintf(err, sizeof(err), "%s", c->error);
        pthread_mutex_unlock(&c->mu);
    }
    pthread_mutex_unlock(&g_conn_mu);

    JSValue obj = JS_NewObject(ctx);
    JS_SetPropertyStr(ctx, obj, "active", JS_NewBool(ctx, active));
    JS_SetPropertyStr(ctx, obj, "authOk", JS_NewBool(ctx, auth_ok));
    JS_SetPropertyStr(ctx, obj, "popularity", JS_NewUint32(ctx, pop));
    JS_SetPropertyStr(ctx, obj, "error", err[0] ? JS_NewString(ctx, err) : JS_NULL);
    return obj;
}

/* disconnect(connId) */
static JSValue js_disconnect(JSContext *ctx, JSValueConst this_val, int argc, JSValueConst *argv) {
    (void)this_val;
    int32_t id = 0;
    if (argc >= 1) JS_ToInt32(ctx, &id, argv[0]);

    struct dm_conn *old = NULL;
    pthread_mutex_lock(&g_conn_mu);
    if (g_conn && (id <= 0 || g_conn->id == id)) {
        old = g_conn;
        g_conn = NULL;
    }
    pthread_mutex_unlock(&g_conn_mu);

    if (old) destroy_conn(old);
    return JS_UNDEFINED;
}

static int livedm_module_init(JSContext *ctx, JSModuleDef *m) {
    JSValue def = JS_NewObject(ctx);
    JS_SetPropertyStr(ctx, def, "connect", JS_NewCFunction(ctx, js_connect, "connect", 3));
    JS_SetPropertyStr(ctx, def, "poll", JS_NewCFunction(ctx, js_poll, "poll", 1));
    JS_SetPropertyStr(ctx, def, "state", JS_NewCFunction(ctx, js_state, "state", 1));
    JS_SetPropertyStr(ctx, def, "disconnect", JS_NewCFunction(ctx, js_disconnect, "disconnect", 1));
    JS_SetModuleExport(ctx, m, "default", def);
    JS_SetModuleExport(ctx, m, "connect", JS_NewCFunction(ctx, js_connect, "connect", 3));
    JS_SetModuleExport(ctx, m, "poll", JS_NewCFunction(ctx, js_poll, "poll", 1));
    JS_SetModuleExport(ctx, m, "state", JS_NewCFunction(ctx, js_state, "state", 1));
    JS_SetModuleExport(ctx, m, "disconnect", JS_NewCFunction(ctx, js_disconnect, "disconnect", 1));
    return 0;
}

static JSModuleDef *livedm_module_load(JSContext *ctx, const char *moduleName) {
    if (strcmp(moduleName, "livedm") == 0) {
        JSModuleDef *m = JS_NewCModule(ctx, moduleName, livedm_module_init);
        if (!m) return NULL;
        JS_AddModuleExport(ctx, m, "default");
        JS_AddModuleExport(ctx, m, "connect");
        JS_AddModuleExport(ctx, m, "poll");
        JS_AddModuleExport(ctx, m, "state");
        JS_AddModuleExport(ctx, m, "disconnect");
        return m;
    }
    return NULL;
}

extern void registerCModuleLoader(const char *moduleName, LoadCModuleFunction loader);

JQUICK_EXPORT void custom_init_jsapis(void) {
    registerCModuleLoader("livedm", &livedm_module_load);
}
