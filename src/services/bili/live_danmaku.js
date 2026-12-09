// B 站直播弹幕服务（getDanmuInfo + 原生 TCP 长连接 + msg/send）
// 接口依据：https://github.com/56dz/bilibili-API-collect
//   - docs/live/message_stream.md: getDanmuInfo (WBI + buvid3) + MQ TCP 协议 (op=7/2/5/8/3)
//   - docs/live/danmaku.md: POST https://api.live.bilibili.com/msg/send

import { buildSignedQuery, deriveMixinKey } from './wbi.js';
import { httpGetTextNative } from '../net.js';

export const LIVE_DANMU_INFO_URL =
  'https://api.live.bilibili.com/xlive/web-room/v1/index/getDanmuInfo';
export const DEFAULT_LIVE_DM_HOST = 'broadcastlv.chat.bilibili.com';
export const DEFAULT_LIVE_DM_PORT = 2243;

let _liveDmSeq = 0;

function normalizeDmColorInt(dec) {
  const n = Number(dec);
  if (!isFinite(n) || n <= 0) return 16777215;
  return Math.max(1, Math.min(0xffffff, Math.floor(n)));
}

export function parseDanmuInfo(res) {
  if (!res || res.ok === false) {
    return {
      ok: false,
      stage: (res && res.stage) || 'api',
      code: res && res.code,
      message: (res && res.message) || '获取直播弹幕配置失败'
    };
  }
  const d = res.data || {};
  const token = typeof d.token === 'string' ? d.token : '';
  const rawHosts = Array.isArray(d.host_list) ? d.host_list : [];
  const hostList = [];
  for (let i = 0; i < rawHosts.length; i++) {
    const h = rawHosts[i];
    if (!h || typeof h.host !== 'string' || !h.host) continue;
    const port = Math.floor(Number(h.port) || 0) || DEFAULT_LIVE_DM_PORT;
    hostList.push({
      host: h.host,
      port: port,
      wssPort: Math.floor(Number(h.wss_port) || 0) || 2245,
      wsPort: Math.floor(Number(h.ws_port) || 0) || 2244
    });
  }
  if (!hostList.length) {
    hostList.push({
      host: DEFAULT_LIVE_DM_HOST,
      port: DEFAULT_LIVE_DM_PORT,
      wssPort: 2245,
      wsPort: 2244
    });
  }
  return {
    ok: true,
    token: token,
    hostList: hostList
  };
}

export async function fetchDanmuInfo(client, roomid, wbiKeys) {
  const room = Math.floor(Number(roomid) || 0);
  if (!(room > 0)) return { ok: false, stage: 'param', message: '缺少直播间房间号' };
  if (!client || typeof client.request !== 'function') {
    return { ok: false, stage: 'param', message: '缺少 API 客户端' };
  }
  let mixinKey = (wbiKeys && (wbiKeys.mixinKey || wbiKeys.key)) || '';
  if (!mixinKey && wbiKeys && wbiKeys.imgKey && wbiKeys.subKey) {
    mixinKey = deriveMixinKey(wbiKeys.imgKey, wbiKeys.subKey);
  }
  if (!mixinKey) {
    if (typeof client.fetchWbiKeys !== 'function') {
      return { ok: false, stage: 'param', message: '缺少 WBI 签名能力' };
    }
    const wr = await client.fetchWbiKeys();
    if (!wr || !wr.ok) {
      return {
        ok: false,
        stage: (wr && wr.stage) || 'wbi',
        code: wr && wr.code,
        message: (wr && wr.message) || '获取 WBI 密钥失败'
      };
    }
    mixinKey = wr.mixinKey || deriveMixinKey(wr.imgKey, wr.subKey);
  }
  if (!mixinKey) {
    return { ok: false, stage: 'wbi', message: 'WBI 密钥派生失败' };
  }
  const wts = Math.floor(Date.now() / 1000);
  const query = buildSignedQuery(
    { id: room, type: 0, web_location: '444.8' },
    mixinKey,
    wts
  );
  const base = typeof client.getHeaders === 'function' ? client.getHeaders() : {};
  const headers = Object.assign({}, base, {
    'Accept-Language': 'zh-CN,zh;q=0.9',
    Origin: 'https://live.bilibili.com',
    Referer: 'https://live.bilibili.com/' + room,
    'Sec-Fetch-Dest': 'empty',
    'Sec-Fetch-Mode': 'cors',
    'Sec-Fetch-Site': 'same-site'
  });
  let res = await client.request(LIVE_DANMU_INFO_URL, query, {
    get: function (url, ro) {
      return httpGetTextNative(url, { headers: headers, timeout: ro && ro.timeout });
    }
  });
  if (res && res.ok === false && res.stage === 'transport' &&
      String(res.message || '').indexOf('NET_NATIVE_MISSING') >= 0) {
    res = await client.request(LIVE_DANMU_INFO_URL, query, {});
  }
  return parseDanmuInfo(res);
}

export function buildLiveAuthJson(opts) {
  const o = opts || {};
  const uid = Math.floor(Number(o.uid) || 0);
  const roomid = Math.floor(Number(o.roomid) || 0);
  const token = typeof o.token === 'string' ? o.token : '';
  const payload = {
    uid: uid > 0 ? uid : 0,
    roomid: roomid,
    protover: 2,
    platform: 'web',
    type: 2
  };
  if (token) payload.key = token;
  return JSON.stringify(payload);
}

/* 解析单条直播消息（JSON 字符串或对象），只提取 DANMU_MSG；非弹幕返回 null。
 * 返回结构与 layoutUiDanmaku 兼容：{ idStr, progress, mode, color, content, uid, uname } */
export function parseLiveDanmuPacket(raw, progressMs) {
  if (!raw) return null;
  let obj = raw;
  if (typeof raw === 'string') {
    if (raw.indexOf('"DANMU_MSG"') < 0) return null;
    try {
      obj = JSON.parse(raw);
    } catch (e) {
      return null;
    }
  }
  if (!obj || obj.cmd !== 'DANMU_MSG' || !Array.isArray(obj.info)) return null;
  const info = obj.info;
  const text = String(info[1] == null ? '' : info[1]).replace(/[\r\n\t]+/g, ' ').trim();
  if (!text) return null;
  const meta = Array.isArray(info[0]) ? info[0] : [];
  const rawMode = Math.floor(Number(meta[1]) || 1);
  const mode = (rawMode === 4 || rawMode === 5) ? rawMode : 1;
  const color = normalizeDmColorInt(meta[3]);
  const user = Array.isArray(info[2]) ? info[2] : [];
  const uid = Math.floor(Number(user[0]) || 0);
  const uname = String(user[1] == null ? '' : user[1]);
  const p = Math.max(0, Math.floor(Number(progressMs) || 0));
  _liveDmSeq += 1;
  const rawId = obj.msg_id || (meta[5] != null && meta[5] !== '' ? String(meta[5]) : '');
  const idStr = rawId ? ('ldm_' + rawId + '_' + _liveDmSeq) : ('ldm_' + p + '_' + _liveDmSeq);
  return {
    idStr: idStr,
    progress: p,
    mode: mode,
    color: color,
    content: text,
    uid: uid,
    uname: uname
  };
}

let _livedmModCache = null;

export async function loadLiveDmNative() {
  if (_livedmModCache) return _livedmModCache;
  try {
    const m = await import('livedm');
    const mod = m && (typeof m.connect === 'function' ? m : m.default);
    if (mod && typeof mod.connect === 'function') {
      _livedmModCache = mod;
      return mod;
    }
    return null;
  } catch (e) {
    return null;
  }
}
