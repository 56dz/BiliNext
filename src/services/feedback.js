// 工单反馈服务（GitCode Issue 推送：dz56dz/BiliNext-Report）
//
// 接口契约（GitCode API v5）：
//   POST https://api.gitcode.com/api/v5/repos/{owner}/issues?access_token={token}
//   Content-Type: application/json
//   Body: { repo, title, body }
//
// Issue 模板严格对齐 dz56dz/BiliNext-Report README.md 的 Bug 反馈模板：
//   基本信息 / 问题描述 / 复现步骤 / 预期结果与实际结果 / 复现频率 / 补充材料（含近30分钟日志）
//
// 隐私与日志卫生：
//   - 仅附带近 30 分钟的运行日志（JS 内存环形缓冲 + native /tmp/pb2.log）
//   - 发送前统一脱敏 SESSDATA / bili_jct / DedeUserID / Cookie / access_token 等敏感字段
//   - 任何错误消息与本地日志绝不打印 token

import { httpPostJson, tryParseJson } from './net.js';
import { getRecentLogs, logWarn } from './storage.js';

export const FEEDBACK_OWNER = 'dz56dz';
export const FEEDBACK_REPO = 'BiliNext-Report';
export const FEEDBACK_ISSUE_API = 'https://api.gitcode.com/api/v5/repos/' + FEEDBACK_OWNER + '/issues';
export const FEEDBACK_LOG_WINDOW_MS = 30 * 60 * 1000;
export const FEEDBACK_LOG_WINDOW_SEC = 30 * 60;

export const DEVICE_MODEL_OPTIONS = ['X6 Pro', 'X7 Pro', 'X7', 'P5'];
export const FREQUENCY_OPTIONS = [
  { id: 'always', label: '必现' },
  { id: 'occasional', label: '偶现' }
];

// 仅具备向 dz56dz/BiliNext-Report 推送 Issue 权限的专用 token
const FEEDBACK_TOKEN = 'qi9CKvbxT8M3viUyVkwtP2xp';

const MAX_JS_LOG_CHARS = 10000;
const MAX_NATIVE_LOG_CHARS = 8000;

function pad2(n) {
  return n < 10 ? '0' + n : String(n);
}

export function formatTimeStamp(tsMs) {
  const d = new Date(typeof tsMs === 'number' && tsMs > 0 ? tsMs : Date.now());
  if (isNaN(d.getTime())) return '00:00:00';
  return (
    d.getFullYear() +
    '-' +
    pad2(d.getMonth() + 1) +
    '-' +
    pad2(d.getDate()) +
    ' ' +
    pad2(d.getHours()) +
    ':' +
    pad2(d.getMinutes()) +
    ':' +
    pad2(d.getSeconds())
  );
}

export function formatShortTime(tsMs) {
  const d = new Date(typeof tsMs === 'number' && tsMs > 0 ? tsMs : Date.now());
  if (isNaN(d.getTime())) return '00:00:00';
  return pad2(d.getHours()) + ':' + pad2(d.getMinutes()) + ':' + pad2(d.getSeconds());
}

export function matchModelTextToLabel(text) {
  const m = typeof text === 'string' ? text.trim() : '';
  if (!m) return '';
  if (/YDPX7\s*Pro|YDPY02|RK3562_Y02|Y02|X7\s*Pro/i.test(m)) return 'X7 Pro';
  if (/Orange|YDPX7(?!\s*Pro|P)|YDPY01|Y01/i.test(m)) return 'X7';
  if (/Melon|YDPX6|X6\s*Pro|\bX6\b/i.test(m)) return 'X6 Pro';
  if (/Almond|YDPP5|\bP5\b/i.test(m)) return 'P5';
  return '';
}

export function mapProfileToDeviceLabel(profileKey, rawModel, hwInfo) {
  const hw = hwInfo && typeof hwInfo === 'object' ? hwInfo : {};
  const nativeHw = matchModelTextToLabel(hw.hardwareModel) || (typeof hw.hardwareModel === 'string' ? hw.hardwareModel.trim() : '');
  if (nativeHw) return nativeHw;
  const fromBoard = matchModelTextToLabel(hw.boardModel) || matchModelTextToLabel(hw.osBuild);
  if (fromBoard) return fromBoard;
  const fromRaw = matchModelTextToLabel(rawModel);
  if (fromRaw) return fromRaw;
  const k = typeof profileKey === 'string' ? profileKey.trim().toLowerCase() : '';
  if (k === 'x6p') return 'X6 Pro';
  if (k === 'x7p') return 'X7 Pro';
  if (k === 'x7') return 'X7';
  if (k === 'p5') return 'P5';
  const m = typeof rawModel === 'string' ? rawModel.trim() : '';
  return m && !/^(?:haas\s*ui|iot\s*miniapp)$/i.test(m) ? m : 'X6 Pro';
}

export function sanitizeLogText(text) {
  if (typeof text !== 'string' || !text) return '';
  let s = text;
  s = s.replace(/(SESSDATA|bili_jct|DedeUserID(?:__ckMd5)?|access_token|private_token)\s*[:=]\s*[^\s;&,"'\r\n]+/gi, '$1=[REDACTED]');
  s = s.replace(/(Cookie|Authorization|PRIVATE-TOKEN)\s*:\s*[^\r\n]+/gi, '$1: [REDACTED]');
  if (FEEDBACK_TOKEN && s.indexOf(FEEDBACK_TOKEN) >= 0) {
    s = s.split(FEEDBACK_TOKEN).join('[REDACTED]');
  }
  return s;
}

function tailTruncate(text, maxChars) {
  if (typeof text !== 'string') return '';
  const limit = typeof maxChars === 'number' && maxChars > 0 ? maxChars : 8000;
  if (text.length <= limit) return text;
  const sliced = text.slice(text.length - limit);
  const nl = sliced.indexOf('\n');
  const body = nl >= 0 && nl < 200 ? sliced.slice(nl + 1) : sliced;
  return '...（较早日志已截断）...\n' + body;
}

export function formatJsLogs(entries, maxChars) {
  const list = Array.isArray(entries) ? entries : [];
  if (!list.length) return '（近30分钟无 JS 运行日志）';
  const lines = [];
  for (let i = 0; i < list.length; i++) {
    const it = list[i];
    if (!it) continue;
    const msg = sanitizeLogText(String(it.msg == null ? '' : it.msg)).replace(/\r?\n/g, ' ');
    if (!msg) continue;
    lines.push('[' + formatShortTime(it.ts) + '] ' + msg);
  }
  if (!lines.length) return '（近30分钟无 JS 运行日志）';
  return tailTruncate(lines.join('\n'), maxChars || MAX_JS_LOG_CHARS);
}

// /tmp/pb2.log 行格式：[seconds.ms] message（单调时钟）
// 以日志里最新时间戳为基准，仅保留近 windowSec（默认 1800s = 30 分钟）内的行。
export function filterNativeLogWindow(rawText, windowSec, maxChars) {
  if (typeof rawText !== 'string' || !rawText.trim()) {
    return '（近30分钟无播放器原生日志）';
  }
  const win = typeof windowSec === 'number' && windowSec > 0 ? windowSec : FEEDBACK_LOG_WINDOW_SEC;
  const rawLines = rawText.replace(/\r\n/g, '\n').split('\n');
  const parsed = [];
  let maxSec = -1;
  const tsRe = /^\[(\d+)\.(\d{1,3})\]\s*/;

  for (let i = 0; i < rawLines.length; i++) {
    const ln = rawLines[i];
    if (!ln) continue;
    const m = ln.match(tsRe);
    if (m) {
      const sec = Number(m[1]) + Number(m[2]) / 1000;
      if (sec > maxSec) maxSec = sec;
      parsed.push({ hasTs: true, sec: sec, line: ln });
    } else {
      parsed.push({ hasTs: false, sec: -1, line: ln });
    }
  }

  const kept = [];
  if (maxSec < 0) {
    for (let i = 0; i < parsed.length; i++) kept.push(parsed[i].line);
  } else {
    const cutoff = maxSec - win;
    let keepUnstamped = false;
    for (let i = 0; i < parsed.length; i++) {
      const p = parsed[i];
      if (p.hasTs) {
        keepUnstamped = p.sec >= cutoff;
        if (keepUnstamped) kept.push(p.line);
      } else if (keepUnstamped) {
        kept.push(p.line);
      }
    }
  }

  if (!kept.length) return '（近30分钟无播放器原生日志）';
  return tailTruncate(sanitizeLogText(kept.join('\n')), maxChars || MAX_NATIVE_LOG_CHARS);
}

export function normalizeFeedbackForm(input, meta) {
  const m = meta && typeof meta === 'object' ? meta : {};
  if (typeof input === 'string') {
    return {
      deviceModel: mapProfileToDeviceLabel(m.profile, m.model),
      appVersion: m.appVersion ? 'v' + String(m.appVersion).replace(/^v/i, '') : 'unknown',
      connectedDevice: '',
      description: input.trim(),
      steps: '',
      expected: '',
      actual: '',
      frequency: 'always'
    };
  }
  const f = input && typeof input === 'object' ? input : {};
  const freqRaw = typeof f.frequency === 'string' ? f.frequency.trim().toLowerCase() : '';
  const freq = freqRaw === 'occasional' || freqRaw === '偶现' ? 'occasional' : 'always';
  const verRaw = f.appVersion || m.appVersion || '';
  return {
    deviceModel: sanitizeLogText(String(f.deviceModel || mapProfileToDeviceLabel(m.profile, m.model)).trim()),
    appVersion: verRaw ? 'v' + String(verRaw).replace(/^v/i, '') : 'unknown',
    connectedDevice: sanitizeLogText(String(f.connectedDevice == null ? '' : f.connectedDevice).trim()),
    description: sanitizeLogText(String(f.description != null ? f.description : (f.content || '')).trim()),
    steps: sanitizeLogText(String(f.steps == null ? '' : f.steps).trim()),
    expected: sanitizeLogText(String(f.expected == null ? '' : f.expected).trim()),
    actual: sanitizeLogText(String(f.actual == null ? '' : f.actual).trim()),
    frequency: freq
  };
}

export function buildIssueTitle(formOrContent, meta) {
  const m = meta && typeof meta === 'object' ? meta : {};
  const f = normalizeFeedbackForm(formOrContent, m);
  const clean = f.description
    .replace(/\r?\n/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  const snippet = clean.length > 36 ? clean.slice(0, 36) + '...' : clean || '用户问题反馈';
  const tags = ['工单反馈'];
  if (f.appVersion && f.appVersion !== 'unknown') tags.push(f.appVersion);
  if (f.deviceModel) tags.push(String(f.deviceModel).slice(0, 20));
  return '[' + tags.join('][') + '] ' + snippet;
}

export function buildIssueBody(opts) {
  const o = opts && typeof opts === 'object' ? opts : {};
  const m = o.meta && typeof o.meta === 'object' ? o.meta : {};
  const f = normalizeFeedbackForm(o.form != null ? o.form : (o.content || ''), m);
  const jsLogText = formatJsLogs(o.jsLogs, MAX_JS_LOG_CHARS);
  const nativeLogText = filterNativeLogWindow(o.nativeLogText, FEEDBACK_LOG_WINDOW_SEC, MAX_NATIVE_LOG_CHARS);

  const rawModel = m.model ? '（系统标识：' + sanitizeLogText(String(m.model)) + '）' : '';
  const freqAlways = f.frequency === 'always' ? 'x' : ' ';
  const freqOccasional = f.frequency === 'occasional' ? 'x' : ' ';

  const envLines = [
    '- 提交时间：' + formatTimeStamp(o.nowMs || Date.now()),
    '- 生效配置：' + (m.profile || 'unknown'),
    '- 播放器内核：' + (m.playerImpl || 'unknown'),
    '- 屏幕尺寸：' + (m.screen || 'unknown')
  ];
  if (m.boardModel) envLines.push('- 硬件主板：' + sanitizeLogText(String(m.boardModel)));
  if (m.osBuild) envLines.push('- 系统内核：' + sanitizeLogText(String(m.osBuild)));

  return [
    '### 基本信息',
    '- **设备型号**：' + (f.deviceModel || 'unknown') + rawModel,
    '- **BiliNext 版本**：' + f.appVersion,
    '- **连接设备**：' + (f.connectedDevice || '无 / 未填写'),
    '',
    '### 问题描述',
    f.description || '（未填写）',
    '',
    '### 复现步骤',
    f.steps || '（未填写）',
    '',
    '### 预期结果与实际结果',
    '- **预期结果**：' + (f.expected || '（未填写）'),
    '- **实际结果**：' + (f.actual || '（未填写）'),
    '',
    '### 复现频率',
    '- [' + freqAlways + '] 必现',
    '- [' + freqOccasional + '] 偶现',
    '',
    '### 补充材料',
    envLines.join('\n'),
    '',
    '#### 近30分钟运行日志（JS）',
    '```text',
    jsLogText,
    '```',
    '',
    '#### 近30分钟播放器日志（/tmp/pb2.log）',
    '```text',
    nativeLogText,
    '```'
  ].join('\n');
}

export async function submitFeedback(opts) {
  const o = opts && typeof opts === 'object' ? opts : {};
  const meta = o.meta || {};
  const form = normalizeFeedbackForm(o.form != null ? o.form : (o.content || ''), meta);
  if (!form.description) {
    throw new Error('请先填写问题描述');
  }

  const nowMs = typeof o.nowMs === 'number' ? o.nowMs : Date.now();
  const jsLogs = Array.isArray(o.jsLogs) ? o.jsLogs : getRecentLogs(FEEDBACK_LOG_WINDOW_MS, nowMs);
  const nativeLogText = typeof o.nativeLogText === 'string' ? o.nativeLogText : '';
  const token = typeof o.token === 'string' && o.token ? o.token : FEEDBACK_TOKEN;
  const postJson = typeof o.postJson === 'function' ? o.postJson : httpPostJson;

  const title = buildIssueTitle(form, meta);
  const body = buildIssueBody({
    form: form,
    jsLogs: jsLogs,
    nativeLogText: nativeLogText,
    meta: meta,
    nowMs: nowMs
  });

  const url = FEEDBACK_ISSUE_API + '?access_token=' + encodeURIComponent(token);
  const payload = {
    repo: FEEDBACK_REPO,
    title: title,
    body: body
  };

  logWarn('[feedback] submit start descLen=' + form.description.length + ' jsLogs=' + jsLogs.length + ' bodyLen=' + body.length);

  let res;
  try {
    res = await postJson(url, payload, {
      headers: {
        'Content-Type': 'application/json',
        Accept: 'application/json',
        'User-Agent': 'BiliNext/' + (meta.appVersion || '1.0')
      },
      timeout: o.timeout || 20000
    });
  } catch (e) {
    const rawMsg = sanitizeLogText(String((e && e.message) || e || '网络请求失败'));
    logWarn('[feedback] submit net fail: ' + rawMsg);
    throw new Error('网络请求失败：' + rawMsg);
  }

  const status = res && typeof res.statusCode === 'number' ? res.statusCode : 0;
  const parsed = tryParseJson(res && res.body);
  if (status >= 200 && status < 300) {
    const num = parsed && typeof parsed === 'object' ? (parsed.number || parsed.iid || parsed.id || '') : '';
    const htmlUrl = parsed && typeof parsed === 'object' && typeof parsed.html_url === 'string' ? parsed.html_url : '';
    logWarn('[feedback] submit ok status=' + status + ' issue=' + num);
    return {
      ok: true,
      statusCode: status,
      number: num ? String(num) : '',
      htmlUrl: htmlUrl
    };
  }

  let errMsg = '';
  if (parsed && typeof parsed === 'object') {
    errMsg = parsed.message || parsed.error_description || parsed.error || '';
  }
  if (!errMsg && res && res.errorMessage) {
    errMsg = res.errorMessage;
  }
  errMsg = sanitizeLogText(String(errMsg || ('HTTP ' + status)));
  logWarn('[feedback] submit fail status=' + status + ' err=' + errMsg);
  throw new Error('提交失败（' + (status || 'ERR') + '）：' + errMsg);
}
