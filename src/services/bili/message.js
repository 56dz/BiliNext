// B 站私信服务（事实来源：github.com/56dz/bilibili-API-collect/docs/message/private_msg.md）
//
// 接口清单：
//   GET  https://api.vc.bilibili.com/session_svr/v1/session_svr/single_unread
//   GET  https://api.vc.bilibili.com/session_svr/v1/session_svr/get_sessions
//   GET  https://api.vc.bilibili.com/svr_sync/v1/svr_sync/fetch_session_msgs
//   POST https://api.vc.bilibili.com/web_im/v1/web_im/send_msg  (form + WBI query)
//   POST https://api.vc.bilibili.com/session_svr/v1/session_svr/update_ack (form)
//   GET  https://api.vc.bilibili.com/account/v1/user/cards?uids=...

import { buildSignedQuery } from './wbi.js';
import { normalizeImageUrl } from '../imgurl.js';

export const SINGLE_UNREAD_URL =
  'https://api.vc.bilibili.com/session_svr/v1/session_svr/single_unread';
export const GET_SESSIONS_URL =
  'https://api.vc.bilibili.com/session_svr/v1/session_svr/get_sessions';
export const FETCH_MSGS_URL =
  'https://api.vc.bilibili.com/svr_sync/v1/svr_sync/fetch_session_msgs';
export const SEND_MSG_URL =
  'https://api.vc.bilibili.com/web_im/v1/web_im/send_msg';
export const UPDATE_ACK_URL =
  'https://api.vc.bilibili.com/session_svr/v1/session_svr/update_ack';
export const USER_CARDS_URL =
  'https://api.vc.bilibili.com/account/v1/user/cards';

export function formatMsgTime(tsInput) {
  let sec = Number(tsInput) || 0;
  if (sec > 1e14) sec = Math.floor(sec / 1000000);
  else if (sec > 1e11) sec = Math.floor(sec / 1000);
  if (!(sec > 0)) return '';
  const d = new Date(sec * 1000);
  const now = new Date();
  const sameDay =
    d.getFullYear() === now.getFullYear() &&
    d.getMonth() === now.getMonth() &&
    d.getDate() === now.getDate();
  const hh = String(d.getHours()).padStart(2, '0');
  const mm = String(d.getMinutes()).padStart(2, '0');
  if (sameDay) return hh + ':' + mm;
  const mon = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return mon + '-' + day;
}

export function parseMsgContent(msgType, rawContent) {
  if (rawContent == null) return '';
  let obj = rawContent;
  if (typeof rawContent === 'string') {
    const s = rawContent.trim();
    if (!s) return '';
    try {
      obj = JSON.parse(s);
    } catch (_) {
      return s;
    }
  }
  const t = Number(msgType) || 1;
  if (t === 1 && obj && typeof obj.content === 'string') {
    return obj.content;
  }
  if (t === 2) return '[图片]';
  if (t === 5) return '[已撤回一条消息]';
  if (t === 6) return '[自定义表情]';
  if (t === 7) return '[分享] ' + String((obj && (obj.title || obj.bvid)) || '内容');
  if (t === 10 || t === 11 || t === 12 || t === 13) {
    const title = obj && (obj.title || obj.text || obj.content);
    return title ? String(title) : '[通知消息]';
  }
  if (obj && typeof obj.content === 'string') return obj.content;
  if (obj && typeof obj.text === 'string') return obj.text;
  if (obj && typeof obj.title === 'string') return obj.title;
  return '[消息]';
}

export function generateDevId() {
  const hex = '0123456789ABCDEF';
  const seg = (len) => {
    let out = '';
    for (let i = 0; i < len; i++) {
      out += hex.charAt(Math.floor(Math.random() * 16));
    }
    return out;
  };
  return (
    seg(8) + '-' + seg(4) + '-4' + seg(3) + '-' +
    hex.charAt(8 + Math.floor(Math.random() * 4)) + seg(3) + '-' + seg(12)
  );
}

export function parseUnreadCount(data) {
  if (!data || typeof data !== 'object') return 0;
  return (
    (Number(data.follow_unread) || 0) +
    (Number(data.unfollow_unread) || 0)
  );
}

export function parseSessions(data, userMap) {
  const list = (data && Array.isArray(data.session_list)) ? data.session_list : [];
  const umap = userMap || {};
  const out = [];
  for (let i = 0; i < list.length; i++) {
    const s = list[i];
    if (!s || !s.talker_id) continue;
    const tid = String(s.talker_id);
    const stype = Number(s.session_type) || 1;
    const acc = s.account_info && typeof s.account_info === 'object' ? s.account_info : null;
    const u = umap[tid] || null;
    let name = '';
    let avatar = '';
    let role = '';
    if (stype === 2 && s.group_name) {
      name = s.group_name;
      avatar = normalizeImageUrl(s.group_cover || '');
      role = '粉丝团';
    } else if (acc && acc.name) {
      name = acc.name;
      avatar = normalizeImageUrl(acc.pic_url || '');
      role = '官方';
    } else if (u && u.name) {
      name = u.name;
      avatar = normalizeImageUrl(u.face || '');
      role = Number(s.is_follow) === 1 ? '已关注' : '私信';
    } else {
      name = 'UID ' + tid;
      role = Number(s.is_follow) === 1 ? '已关注' : '私信';
    }
    const lm = s.last_msg || null;
    const preview = lm ? parseMsgContent(lm.msg_type, lm.content) : '';
    const ts = lm && lm.timestamp ? lm.timestamp : s.session_ts;
    out.push({
      id: tid + '_' + stype,
      talkerId: Number(s.talker_id),
      sessionType: stype,
      name: name,
      avatar: avatar,
      role: role,
      unread: Number(s.unread_count) || 0,
      maxSeqno: s.max_seqno != null ? String(s.max_seqno) : '',
      ackSeqno: s.ack_seqno != null ? String(s.ack_seqno) : '',
      time: formatMsgTime(ts),
      preview: preview,
      isSystem: Boolean(acc || Number(s.system_msg_type) > 0)
    });
  }
  return out;
}

export function parseSessionMsgs(data, myMid) {
  const raw = (data && Array.isArray(data.messages)) ? data.messages : [];
  const me = String(myMid || '');
  const out = [];
  // fetch_session_msgs 按发送时间逆序返回，展示时反转成从旧到新
  for (let i = raw.length - 1; i >= 0; i--) {
    const m = raw[i];
    if (!m) continue;
    const sender = m.sender_uid != null ? String(m.sender_uid) : '';
    const status = Number(m.msg_status) || 0;
    const text = status === 1
      ? '[已撤回一条消息]'
      : parseMsgContent(m.msg_type, m.content);
    out.push({
      key: m.msg_key != null ? String(m.msg_key) : ('m_' + i),
      seqno: m.msg_seqno != null ? String(m.msg_seqno) : '',
      fromMe: Boolean(me && sender === me),
      text: text,
      time: formatMsgTime(m.timestamp)
    });
  }
  return out;
}

function encodeForm(pairs) {
  return pairs
    .map((p) => encodeURIComponent(p[0]) + '=' + encodeURIComponent(String(p[1])))
    .join('&');
}

export async function fetchUnreadCount(client) {
  if (!client) return { ok: false, count: 0 };
  const r = await client.request(SINGLE_UNREAD_URL, {
    unread_type: 0,
    show_unfollow_list: 1,
    build: 0,
    mobi_app: 'web'
  });
  if (!r || !r.ok) return { ok: false, count: 0, code: r && r.code, message: r && r.message };
  return { ok: true, count: parseUnreadCount(r.data) };
}

export async function fetchUserCards(client, uids) {
  const list = Array.isArray(uids) ? uids.filter((x) => Number(x) > 0) : [];
  if (!client || !list.length) return {};
  const map = {};
  // 每次最多取 40 个 uid
  const chunk = list.slice(0, 40).join(',');
  const r = await client.request(USER_CARDS_URL, { uids: chunk });
  if (r && r.ok && Array.isArray(r.data)) {
    for (let i = 0; i < r.data.length; i++) {
      const u = r.data[i];
      if (u && u.mid != null) {
        map[String(u.mid)] = {
          mid: String(u.mid),
          name: u.name || ('UID ' + u.mid),
          face: normalizeImageUrl(u.face || '')
        };
      }
    }
  }
  return map;
}

export async function fetchSessions(client, size) {
  if (!client) return { ok: false, message: '未初始化网络客户端', list: [] };
  const r = await client.request(GET_SESSIONS_URL, {
    session_type: 1,
    group_fold: 1,
    unfollow_fold: 0,
    sort_rule: 2,
    size: size || 20,
    build: 0,
    mobi_app: 'web'
  });
  if (!r || !r.ok) {
    return {
      ok: false,
      code: r && r.code,
      message: (r && r.message) || '获取私信列表失败',
      list: []
    };
  }
  const rawList = (r.data && Array.isArray(r.data.session_list)) ? r.data.session_list : [];
  const needUids = [];
  for (let i = 0; i < rawList.length; i++) {
    const s = rawList[i];
    if (s && Number(s.session_type) === 1 && !(s.account_info && s.account_info.name) && s.talker_id) {
      needUids.push(s.talker_id);
    }
  }
  const userMap = needUids.length ? await fetchUserCards(client, needUids) : {};
  return {
    ok: true,
    list: parseSessions(r.data, userMap),
    hasMore: Boolean(r.data && r.data.has_more)
  };
}

export function prependOlderMsgs(existing, older) {
  const cur = Array.isArray(existing) ? existing : [];
  const add = Array.isArray(older) ? older : [];
  if (!add.length) return { items: cur.slice(), added: 0 };
  const seen = {};
  for (let i = 0; i < cur.length; i++) {
    const it = cur[i];
    if (!it) continue;
    if (it.key) seen['k:' + it.key] = true;
    if (it.seqno) seen['s:' + it.seqno] = true;
  }
  const fresh = [];
  for (let i = 0; i < add.length; i++) {
    const it = add[i];
    if (!it) continue;
    if ((it.key && seen['k:' + it.key]) || (it.seqno && seen['s:' + it.seqno])) continue;
    if (it.key) seen['k:' + it.key] = true;
    if (it.seqno) seen['s:' + it.seqno] = true;
    fresh.push(it);
  }
  return { items: fresh.concat(cur), added: fresh.length };
}

export async function fetchSessionMsgs(client, talkerId, sessionType, myMid, size, opts) {
  if (!client || !talkerId) return { ok: false, message: '参数无效', items: [] };
  const params = {
    talker_id: Number(talkerId),
    session_type: Number(sessionType) || 1,
    size: size || 20,
    sender_device_id: 1,
    build: 0,
    mobi_app: 'web'
  };
  const endSeqno = opts && opts.endSeqno ? String(opts.endSeqno).trim() : '';
  if (endSeqno) {
    params.end_seqno = endSeqno;
  }
  const r = await client.request(FETCH_MSGS_URL, params);
  if (!r || !r.ok) {
    return {
      ok: false,
      code: r && r.code,
      message: (r && r.message) || '获取私信记录失败',
      items: []
    };
  }
  const items = parseSessionMsgs(r.data, myMid);
  let minSeqno = r.data && r.data.min_seqno != null ? String(r.data.min_seqno) : '';
  if (!minSeqno && items.length && items[0].seqno) {
    minSeqno = String(items[0].seqno);
  }
  return {
    ok: true,
    items: items,
    hasMore: Boolean(r.data && Number(r.data.has_more) > 0),
    minSeqno: minSeqno,
    maxSeqno: r.data && r.data.max_seqno != null ? String(r.data.max_seqno) : ''
  };
}

export async function markSessionRead(client, talkerId, sessionType, ackSeqno, csrf) {
  if (!client || !talkerId || !csrf) return { ok: false };
  const pairs = [
    ['talker_id', Number(talkerId)],
    ['session_type', Number(sessionType) || 1],
    ['csrf_token', csrf],
    ['csrf', csrf],
    ['build', 0],
    ['mobi_app', 'web']
  ];
  if (ackSeqno) pairs.splice(2, 0, ['ack_seqno', String(ackSeqno)]);
  return client.postForm(UPDATE_ACK_URL, encodeForm(pairs));
}

export async function sendTextMsg(client, opts) {
  const o = opts || {};
  const senderUid = Number(o.senderUid) || 0;
  const receiverId = Number(o.receiverId) || 0;
  const receiverType = Number(o.receiverType) || 1;
  const text = String(o.text || '').trim();
  const csrf = String(o.csrf || '').trim();
  if (!client || !senderUid || !receiverId || !text || !csrf) {
    return { ok: false, message: '请先登录并输入私信内容' };
  }
  const devId = o.devId || generateDevId();
  const ts = Math.floor(Date.now() / 1000);
  const contentJson = JSON.stringify({ content: text });

  let targetUrl = SEND_MSG_URL;
  if (o.wbiKeys && o.wbiKeys.imgKey && o.wbiKeys.subKey) {
    const qs = buildSignedQuery(
      {
        w_sender_uid: senderUid,
        w_receiver_id: receiverId,
        w_dev_id: devId
      },
      o.wbiKeys.imgKey,
      o.wbiKeys.subKey
    );
    targetUrl = SEND_MSG_URL + '?' + qs;
  }

  const form = encodeForm([
    ['msg[sender_uid]', senderUid],
    ['msg[receiver_id]', receiverId],
    ['msg[receiver_type]', receiverType],
    ['msg[msg_type]', 1],
    ['msg[msg_status]', 0],
    ['msg[dev_id]', devId],
    ['msg[timestamp]', ts],
    ['msg[new_face_version]', 1],
    ['msg[content]', contentJson],
    ['csrf_token', csrf],
    ['csrf', csrf],
    ['build', 0],
    ['mobi_app', 'web']
  ]);

  const r = await client.postForm(targetUrl, form);
  if (!r || !r.ok) {
    return {
      ok: false,
      code: r && r.code,
      message: (r && r.message) || '发送私信失败'
    };
  }
  return {
    ok: true,
    msgKey: r.data && r.data.msg_key != null ? String(r.data.msg_key) : ''
  };
}
