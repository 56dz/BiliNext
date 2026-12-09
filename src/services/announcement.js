// 在线公告服务（数据源：GitCode 仓库 dz56dz/BiliNext-Announcement）
//
// 仓库结构：
//   - 系统公告/*.md ：进入软件时分页展示全部未忽略的系统公告
//   - 普通公告/*.md ：进入软件时展示最新一条未忽略的普通公告（按文件名降序）
//
// 去重与「不再提示」：
//   每条公告以 `<path>@<sha>` 作为唯一 ID。点击「不再提示」后将该 ID 持久化到本地；
//   只要仓库新增了不同文件，或修改了已有公告内容（导致 sha 变化），都会生成新 ID 并重新展示。

import { httpGet } from './net.js';
import { logWarn } from './storage.js';
import { bodyLines } from './updater.js';

export const ANN_REPO = 'dz56dz/BiliNext-Announcement';
export const ANN_BRANCH = 'main';
export const ANN_TREE_API =
  'https://api.gitcode.com/api/v5/repos/' + ANN_REPO + '/git/trees/' + ANN_BRANCH + '?recursive=1';
export const ANN_BLOB_API_PREFIX =
  'https://api.gitcode.com/api/v5/repos/' + ANN_REPO + '/git/blobs/';

export const ANN_SYSTEM_DIR = '系统公告';
export const ANN_NORMAL_DIR = '普通公告';

const B64_CHARS = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';

/**
 * 纯 JS Base64 + UTF-8 解码（兼容 QuickJS / Node，不依赖 atob / Buffer）。
 * @param {string} b64
 * @returns {string}
 */
export function decodeBase64Utf8(b64) {
  if (typeof b64 !== 'string' || !b64) return '';
  const clean = b64.replace(/[^A-Za-z0-9+/=]/g, '');
  if (!clean) return '';
  const bytes = [];
  for (let i = 0; i < clean.length; i += 4) {
    const c1 = B64_CHARS.indexOf(clean[i]);
    const c2 = i + 1 < clean.length ? B64_CHARS.indexOf(clean[i + 1]) : -1;
    const c3 = i + 2 < clean.length && clean[i + 2] !== '=' ? B64_CHARS.indexOf(clean[i + 2]) : -1;
    const c4 = i + 3 < clean.length && clean[i + 3] !== '=' ? B64_CHARS.indexOf(clean[i + 3]) : -1;
    if (c1 < 0 || c2 < 0) break;
    bytes.push((c1 << 2) | (c2 >> 4));
    if (c3 >= 0) {
      bytes.push(((c2 & 15) << 4) | (c3 >> 2));
      if (c4 >= 0) {
        bytes.push(((c3 & 3) << 6) | c4);
      }
    }
  }
  let out = '';
  let i = 0;
  while (i < bytes.length) {
    const b0 = bytes[i];
    if (b0 < 0x80) {
      out += String.fromCharCode(b0);
      i += 1;
    } else if ((b0 & 0xe0) === 0xc0 && i + 1 < bytes.length) {
      const cp = ((b0 & 0x1f) << 6) | (bytes[i + 1] & 0x3f);
      out += String.fromCharCode(cp);
      i += 2;
    } else if ((b0 & 0xf0) === 0xe0 && i + 2 < bytes.length) {
      const cp = ((b0 & 0x0f) << 12) | ((bytes[i + 1] & 0x3f) << 6) | (bytes[i + 2] & 0x3f);
      out += String.fromCharCode(cp);
      i += 3;
    } else if ((b0 & 0xf8) === 0xf0 && i + 3 < bytes.length) {
      let cp =
        ((b0 & 0x07) << 18) |
        ((bytes[i + 1] & 0x3f) << 12) |
        ((bytes[i + 2] & 0x3f) << 6) |
        (bytes[i + 3] & 0x3f);
      cp -= 0x10000;
      out += String.fromCharCode(0xd800 + (cp >> 10), 0xdc00 + (cp & 0x3ff));
      i += 4;
    } else {
      i += 1;
    }
  }
  return out;
}

/**
 * 归一化本地已忽略公告状态。
 * @param {*} raw
 * @returns {{dismissedIds:string[]}}
 */
export function normalizeAnnouncementState(raw) {
  const o = raw && typeof raw === 'object' ? raw : {};
  const list = Array.isArray(o.dismissedIds) ? o.dismissedIds : [];
  const seen = {};
  const out = [];
  for (let i = 0; i < list.length; i++) {
    const s = typeof list[i] === 'string' ? list[i].trim() : '';
    if (!s || seen[s]) continue;
    seen[s] = true;
    out.push(s);
    if (out.length >= 200) break;
  }
  return { dismissedIds: out };
}

/**
 * 记录「不再提示」的公告 ID。
 * @param {*} rawState
 * @param {string} id
 * @returns {{dismissedIds:string[]}}
 */
export function dismissAnnouncement(rawState, id) {
  const st = normalizeAnnouncementState(rawState);
  const cleanId = typeof id === 'string' ? id.trim() : '';
  if (!cleanId) return st;
  if (st.dismissedIds.indexOf(cleanId) >= 0) return st;
  const next = [cleanId].concat(st.dismissedIds);
  if (next.length > 200) next.length = 200;
  return { dismissedIds: next };
}

/**
 * 从 Git tree 条目里提取公告条目；includeAllNormal 为 false 时仅取最新一条普通公告。
 * @param {Array} treeList
 * @param {boolean} [includeAllNormal]
 * @returns {Array<{id:string, kind:string, kindLabel:string, path:string, fileName:string, sha:string}>}
 */
function collectAnnouncementEntries(treeList, includeAllNormal) {
  const list = Array.isArray(treeList) ? treeList : [];
  const sysPrefix = ANN_SYSTEM_DIR + '/';
  const normPrefix = ANN_NORMAL_DIR + '/';
  const sys = [];
  const norm = [];

  for (let i = 0; i < list.length; i++) {
    const it = list[i];
    if (!it || it.type !== 'blob' || typeof it.path !== 'string') continue;
    const p = it.path;
    if (!/\.md$/i.test(p)) continue;
    const slash = p.lastIndexOf('/');
    const fileName = slash >= 0 ? p.slice(slash + 1) : p;
    if (!fileName || /^readme\.md$/i.test(fileName)) continue;
    const sha = typeof it.sha === 'string' ? it.sha.trim() : '';
    if (!sha) continue;
    const entry = {
      id: p + '@' + sha,
      path: p,
      fileName: fileName,
      sha: sha
    };
    if (p.indexOf(sysPrefix) === 0) {
      sys.push(Object.assign({ kind: 'system', kindLabel: '系统公告' }, entry));
    } else if (p.indexOf(normPrefix) === 0) {
      norm.push(Object.assign({ kind: 'normal', kindLabel: '普通公告' }, entry));
    }
  }

  const byNameDesc = (a, b) => (a.fileName < b.fileName ? 1 : a.fileName > b.fileName ? -1 : 0);
  sys.sort(byNameDesc);
  norm.sort(byNameDesc);

  if (includeAllNormal) return sys.concat(norm);
  const out = sys.slice();
  if (norm.length > 0) out.push(norm[0]);
  return out;
}

/**
 * 启动弹窗筛选：
 * - 「系统公告/」下全部 .md（按文件名降序）
 * - 「普通公告/」下最新一条 .md（按文件名降序取第一条）
 * @param {Array} treeList
 */
export function selectAnnouncementEntries(treeList) {
  return collectAnnouncementEntries(treeList, false);
}

/**
 * 「设置 → 公告列表」筛选：返回全部系统公告 + 全部普通公告。
 * @param {Array} treeList
 */
export function selectAllAnnouncementEntries(treeList) {
  return collectAnnouncementEntries(treeList, true);
}

/**
 * 过滤掉已点击「不再提示」的公告。
 * @param {Array} entries
 * @param {*} rawState
 * @returns {Array}
 */
export function filterUnreadAnnouncements(entries, rawState) {
  const list = Array.isArray(entries) ? entries : [];
  const st = normalizeAnnouncementState(rawState);
  const dismissed = {};
  for (let i = 0; i < st.dismissedIds.length; i++) {
    dismissed[st.dismissedIds[i]] = true;
  }
  const out = [];
  for (let i = 0; i < list.length; i++) {
    const it = list[i];
    if (!it || !it.id || dismissed[it.id]) continue;
    out.push(it);
  }
  return out;
}

/**
 * 从 Markdown 原文提取标题与单行正文数组（Falcon <text> 内不能包含换行符）。
 * @param {string} mdText
 * @param {string} fallbackFileName
 * @returns {{title:string, lines:string[]}}
 */
export function parseAnnouncementMarkdown(mdText, fallbackFileName) {
  const raw = typeof mdText === 'string' ? mdText : '';
  const rows = raw.replace(/\r\n/g, '\n').replace(/\r/g, '\n').split('\n');
  let title = '';
  let bodyStart = 0;
  for (let i = 0; i < rows.length; i++) {
    const t = rows[i].trim();
    if (!t) continue;
    const m = t.match(/^#+\s+(.+)$/);
    if (m) {
      title = m[1].trim();
      bodyStart = i + 1;
    }
    break;
  }
  if (!title) {
    const fn = typeof fallbackFileName === 'string' ? fallbackFileName : '公告';
    title = fn.replace(/\.md$/i, '').replace(/^\d{4}-\d{2}-\d{2}[-_]?/, '') || fn;
  }
  const bodyRaw = rows.slice(bodyStart).join('\n');
  return {
    title: title,
    lines: bodyLines(bodyRaw, 300)
  };
}

async function fetchEntries(entries, headers) {
  const items = [];
  for (let i = 0; i < entries.length; i++) {
    const ent = entries[i];
    try {
      const br = await httpGet(ANN_BLOB_API_PREFIX + ent.sha, { timeout: 10000, headers: headers });
      const bcode = br && typeof br.statusCode === 'number' ? br.statusCode : 0;
      if ((bcode && bcode !== 200) || !br || !br.body) continue;
      const bjson = typeof br.body === 'string' ? JSON.parse(br.body) : br.body;
      const content = bjson && typeof bjson.content === 'string' ? bjson.content : '';
      const md = bjson && bjson.encoding === 'base64' ? decodeBase64Utf8(content) : content;
      const doc = parseAnnouncementMarkdown(md, ent.fileName);
      items.push({
        id: ent.id,
        kind: ent.kind,
        kindLabel: ent.kindLabel,
        path: ent.path,
        fileName: ent.fileName,
        title: doc.title,
        lines: doc.lines
      });
    } catch (e2) {
      logWarn('[bili] ann blob fail ' + ent.path + ': ' + ((e2 && e2.message) || e2));
    }
  }
  return items;
}

async function fetchTreeAndResolve(selectFn) {
  const headers = { 'User-Agent': 'BiliNext-Announcement', Accept: 'application/json' };
  const r = await httpGet(ANN_TREE_API, { timeout: 10000, headers: headers });
  const code = r && typeof r.statusCode === 'number' ? r.statusCode : 0;
  if ((code && code !== 200) || !r || !r.body) {
    return { ok: false, items: [], message: 'HTTP ' + (code || 0) };
  }
  let parsed = null;
  try {
    parsed = typeof r.body === 'string' ? JSON.parse(r.body) : r.body;
  } catch (e) {
    return { ok: false, items: [], message: 'tree JSON parse failed' };
  }
  const picked = selectFn(parsed && parsed.tree);
  if (!picked.length) return { ok: true, items: [] };
  const items = await fetchEntries(picked, headers);
  return { ok: true, items: items };
}

/**
 * 拉取全部未读系统公告与最新一条未读普通公告（永不 reject）。
 * @param {*} rawState
 * @returns {Promise<{ok:boolean, items:Array, message?:string}>}
 */
export async function fetchAnnouncements(rawState) {
  try {
    return await fetchTreeAndResolve((tree) =>
      filterUnreadAnnouncements(selectAnnouncementEntries(tree), rawState)
    );
  } catch (e) {
    return { ok: false, items: [], message: (e && e.message) || String(e) };
  }
}

/**
 * 拉取全部系统公告与普通公告（供「设置 → 关于与更新 → 公告列表」展示，永不 reject）。
 * @returns {Promise<{ok:boolean, items:Array, message?:string}>}
 */
export async function fetchAllAnnouncements() {
  try {
    return await fetchTreeAndResolve((tree) => selectAllAnnouncementEntries(tree));
  } catch (e) {
    return { ok: false, items: [], message: (e && e.message) || String(e) };
  }
}
