// 视频离线缓存服务（L2 纯逻辑 + native libjsapi_httpjson.so 后台下载桥接）
//
// 存储策略：
//   - 视频文件落在 /userdisk/BiliNextCache/<bvid>_<cid>.(mkv|mp4)
//     （X6 Pro 实测 /userdata 仅剩 ~34MB，/userdisk 有 38GB 可用）
//   - 元数据（标题/UP/封面/时长/清晰度/大小/本地路径）持久化在 storage KEYS.videoCache
//   - DASH 分离流由 native 后台线程依次拉取 video + audio 后经 /bin/ffmpeg -c copy
//     无损封装为单文件 .mkv；durl 单流直接落盘为 .mp4；本地播放统一走 player2 filesrc 直读。

import { KEYS, getJson, setJson, logWarn } from './storage.js';

export const CACHE_DIR = '/userdisk/BiliNextCache';
export const CACHE_SCHEMA_VERSION = 1;
export const MAX_CACHE_ITEMS = 120;

let _httpjsonMod = null;
let _httpjsonTried = false;
let _resolvedCacheDir = '';

async function loadHttpJson() {
  if (_httpjsonTried) return _httpjsonMod;
  _httpjsonTried = true;
  try {
    const m = await import('httpjson');
    _httpjsonMod = (m && m.default) || m || null;
  } catch (e) {
    _httpjsonMod = null;
  }
  return _httpjsonMod;
}

export function resetCacheNativeForTest(mockMod) {
  _httpjsonMod = mockMod || null;
  _httpjsonTried = !!mockMod;
  _resolvedCacheDir = '';
}

/** 运行时获取缓存根目录（优先调用 native httpjson.cacheDir()，不可用时回退 CACHE_DIR） */
export async function resolveCacheDir() {
  if (_resolvedCacheDir) return _resolvedCacheDir;
  const mod = await loadHttpJson();
  if (mod && typeof mod.cacheDir === 'function') {
    try {
      const d = mod.cacheDir();
      if (typeof d === 'string' && d.charAt(0) === '/') {
        _resolvedCacheDir = d.replace(/\/+$/, '');
        return _resolvedCacheDir;
      }
    } catch (e) {}
  }
  return CACHE_DIR;
}

/** 构造缓存唯一键（同一稿件不同分 P 各自独立缓存） */
export function cacheKey(bvid, cid) {
  const b = typeof bvid === 'string' ? bvid.trim() : '';
  const c = Math.max(0, Math.floor(Number(cid) || 0));
  if (!b) return '';
  return c > 0 ? b + '_' + c : b;
}

/** 构造安全的本地缓存文件路径（纯字母数字下划线，防止路径注入） */
export function buildCachePath(bvid, cid, isDash, dir) {
  const safeBvid = String(bvid || '').replace(/[^0-9A-Za-z_-]/g, '');
  const safeCid = Math.max(0, Math.floor(Number(cid) || 0));
  if (!safeBvid) return '';
  const root = typeof dir === 'string' && dir ? dir.replace(/\/+$/, '') : CACHE_DIR;
  const ext = isDash ? '.mkv' : '.mp4';
  const name = safeCid > 0 ? safeBvid + '_' + safeCid + ext : safeBvid + ext;
  return root + '/' + name;
}

/** 格式化文件体积（B / KB / MB / GB） */
export function formatCacheSize(bytes) {
  const n = Number(bytes) || 0;
  if (!(n > 0)) return '0MB';
  if (n < 1024 * 1024) return Math.max(1, Math.round(n / 1024)) + 'KB';
  if (n < 1024 * 1024 * 1024) return (n / (1024 * 1024)).toFixed(1) + 'MB';
  return (n / (1024 * 1024 * 1024)).toFixed(2) + 'GB';
}

/** 归一化单条缓存记录 */
export function normalizeCacheEntry(raw) {
  if (!raw || typeof raw !== 'object') return null;
  const bvid = typeof raw.bvid === 'string' ? raw.bvid.trim() : '';
  const cid = Math.max(0, Math.floor(Number(raw.cid) || 0));
  const localPath = typeof raw.localPath === 'string' ? raw.localPath.trim() : '';
  if (!bvid || !localPath || localPath.charAt(0) !== '/') return null;
  const key = cacheKey(bvid, cid);
  const durationMs = Math.max(0, Math.floor(Number(raw.durationMs) || (Number(raw.durationSec) || 0) * 1000));
  return {
    key: key,
    bvid: bvid,
    cid: cid,
    aid: Math.max(0, Math.floor(Number(raw.aid) || 0)),
    title: typeof raw.title === 'string' ? raw.title : bvid,
    part: typeof raw.part === 'string' ? raw.part : '',
    up: typeof raw.up === 'string' ? raw.up : '',
    upMid: Math.max(0, Math.floor(Number(raw.upMid) || 0)),
    upFace: typeof raw.upFace === 'string' ? raw.upFace : '',
    cover: typeof raw.cover === 'string' ? raw.cover : '',
    desc: typeof raw.desc === 'string' ? raw.desc : '',
    pubdate: Math.max(0, Math.floor(Number(raw.pubdate) || 0)),
    durationMs: durationMs,
    durationSec: Math.floor(durationMs / 1000),
    width: Math.max(0, Math.floor(Number(raw.width) || 0)) || 1280,
    height: Math.max(0, Math.floor(Number(raw.height) || 0)) || 720,
    qn: Math.max(0, Math.floor(Number(raw.qn) || 0)),
    size: Math.max(0, Math.floor(Number(raw.size) || 0)),
    localPath: localPath,
    cachedAt: Math.max(0, Math.floor(Number(raw.cachedAt) || 0)),
    source: 'video-cache'
  };
}

/** 归一化整份缓存列表（去重、按最新缓存时间倒序） */
export function normalizeCacheList(raw) {
  const arr = Array.isArray(raw) ? raw : raw && Array.isArray(raw.items) ? raw.items : [];
  const seen = {};
  const out = [];
  for (let i = 0; i < arr.length; i++) {
    const it = normalizeCacheEntry(arr[i]);
    if (!it || seen[it.key]) continue;
    seen[it.key] = true;
    out.push(it);
  }
  out.sort((a, b) => (b.cachedAt || 0) - (a.cachedAt || 0));
  if (out.length > MAX_CACHE_ITEMS) out.length = MAX_CACHE_ITEMS;
  return out;
}

/** 新增或更新一条缓存记录（置顶） */
export function upsertCacheEntry(list, entry) {
  const norm = normalizeCacheEntry(entry);
  const base = Array.isArray(list) ? list : [];
  if (!norm) return normalizeCacheList(base);
  const next = [norm];
  for (let i = 0; i < base.length; i++) {
    const it = normalizeCacheEntry(base[i]);
    if (it && it.key !== norm.key) next.push(it);
  }
  if (next.length > MAX_CACHE_ITEMS) next.length = MAX_CACHE_ITEMS;
  return next;
}

/** 按 key 删除缓存记录 */
export function removeCacheEntry(list, key) {
  const base = Array.isArray(list) ? list : [];
  if (!key) return base.slice();
  return base.filter((it) => it && it.key !== key);
}

/** 查找某个视频（bvid + cid）是否已缓存 */
export function findCacheEntry(list, bvid, cid) {
  const base = Array.isArray(list) ? list : [];
  const k = cacheKey(bvid, cid);
  if (k) {
    for (let i = 0; i < base.length; i++) {
      if (base[i] && base[i].key === k) return base[i];
    }
  }
  if (bvid) {
    for (let i = 0; i < base.length; i++) {
      if (base[i] && base[i].bvid === bvid && !(Number(cid) > 0)) return base[i];
    }
  }
  return null;
}

/**
 * 计算播放页下载按钮的状态、文案与进度百分比（纯函数，单测守护）。
 * @param {object|null} cachedEntry  已缓存的条目（无则 null）
 * @param {object|null} activeJob    当前视频对应的下载任务（无则 null）
 * @returns {{status:'idle'|'downloading'|'cached'|'error', progress:number, text:string}}
 */
export function downloadButtonState(cachedEntry, activeJob) {
  if (activeJob && (activeJob.state === 'downloading' || activeJob.state === 'muxing')) {
    const pct = Math.max(0, Math.min(99, Math.round(Number(activeJob.progress) || 0)));
    return {
      status: 'downloading',
      progress: pct,
      text: '下载中 ' + pct + '%'
    };
  }
  if (cachedEntry && cachedEntry.localPath) {
    return {
      status: 'cached',
      progress: 100,
      text: '已缓存'
    };
  }
  if (activeJob && activeJob.state === 'error') {
    return {
      status: 'error',
      progress: 0,
      text: '下载失败 · 重试'
    };
  }
  return {
    status: 'idle',
    progress: 0,
    text: '点击下载'
  };
}

/** 构造请求头文本（Referer + User-Agent） */
export function buildDownloadHeaders(userAgent, referer) {
  const lines = [];
  const ua = typeof userAgent === 'string' && userAgent ? userAgent : '';
  const ref = typeof referer === 'string' && referer ? referer : 'https://www.bilibili.com/';
  if (ua) lines.push('User-Agent: ' + ua);
  if (ref) lines.push('Referer: ' + ref);
  return lines.join('\r\n');
}

/* ==================== 存储与 native 运行时桥接 ==================== */

export async function loadVideoCache() {
  const raw = await getJson(KEYS.videoCache, null);
  return normalizeCacheList(raw);
}

export function saveVideoCache(items) {
  return setJson(KEYS.videoCache, {
    version: CACHE_SCHEMA_VERSION,
    items: normalizeCacheList(items)
  });
}

/** 检查磁盘文件存在性，剔除已被外部删除的失效条目 */
export async function pruneMissingCache(items) {
  const list = normalizeCacheList(items);
  const mod = await loadHttpJson();
  if (!mod || typeof mod.fileInfo !== 'function') return list;
  const kept = [];
  let changed = false;
  for (let i = 0; i < list.length; i++) {
    const it = list[i];
    try {
      const info = mod.fileInfo(it.localPath);
      if (info && info.exists) {
        if (info.size > 0 && info.size !== it.size) {
          kept.push(Object.assign({}, it, { size: Math.floor(info.size) }));
          changed = true;
        } else {
          kept.push(it);
        }
      } else {
        changed = true;
      }
    } catch (e) {
      kept.push(it);
    }
  }
  if (changed) {
    await saveVideoCache(kept);
  }
  return kept;
}

/** 启动后台下载任务，返回 { ok, id, savePath, error? } */
export async function startVideoDownload(opts) {
  const o = opts || {};
  const videoUrl = typeof o.videoUrl === 'string' ? o.videoUrl : '';
  const audioUrl = typeof o.audioUrl === 'string' ? o.audioUrl : '';
  const bvid = typeof o.bvid === 'string' ? o.bvid : '';
  const cid = Math.max(0, Math.floor(Number(o.cid) || 0));
  if (!videoUrl || !/^https?:\/\//i.test(videoUrl)) {
    return { ok: false, error: '当前视频无可用下载地址' };
  }
  const dir = await resolveCacheDir();
  const savePath = buildCachePath(bvid, cid, !!audioUrl, dir);
  if (!savePath) {
    return { ok: false, error: '无效的视频标识' };
  }
  const mod = await loadHttpJson();
  if (!mod || typeof mod.startDownload !== 'function') {
    return { ok: false, error: '原生下载模块不可用' };
  }
  const headers = buildDownloadHeaders(o.userAgent, o.referer);
  const timeoutMs = Number(o.timeoutMs) > 0 ? Math.floor(Number(o.timeoutMs)) : 1800000;
  try {
    const id = mod.startDownload(videoUrl, audioUrl, headers, savePath, timeoutMs);
    if (!(id > 0)) {
      return { ok: false, error: '启动下载任务失败' };
    }
    logWarn('[cache] startDownload id=' + id + ' bvid=' + bvid + ' cid=' + cid + ' dash=' + (audioUrl ? 1 : 0));
    return { ok: true, id: id, savePath: savePath };
  } catch (e) {
    return { ok: false, error: (e && e.message) || '下载调用异常' };
  }
}

/** 轮询下载任务进度，返回 { id, state, progress, downloaded, total, size, error } | null */
export async function pollDownloadProgress(id) {
  if (!(id > 0)) return null;
  const mod = await loadHttpJson();
  if (!mod || typeof mod.downloadProgress !== 'function') return null;
  try {
    const raw = mod.downloadProgress(id);
    if (!raw || typeof raw !== 'string') return null;
    const obj = JSON.parse(raw);
    if (!obj || typeof obj !== 'object') return null;
    return {
      id: Number(obj.id) || id,
      state: typeof obj.state === 'string' ? obj.state : 'error',
      progress: Math.max(0, Math.min(100, Math.round(Number(obj.progress) || 0))),
      downloaded: Math.max(0, Number(obj.downloaded) || 0),
      total: Math.max(0, Number(obj.total) || 0),
      size: Math.max(0, Number(obj.size) || 0),
      error: obj.error ? String(obj.error) : ''
    };
  } catch (e) {
    return null;
  }
}

/** 取消正在进行的下载任务 */
export async function cancelVideoDownload(id) {
  if (!(id > 0)) return false;
  const mod = await loadHttpJson();
  if (!mod || typeof mod.cancelDownload !== 'function') return false;
  try {
    return !!mod.cancelDownload(id);
  } catch (e) {
    return false;
  }
}

/** 删除已缓存的视频文件 */
export async function deleteCachedFile(localPath) {
  if (!localPath || typeof localPath !== 'string') return false;
  const mod = await loadHttpJson();
  if (!mod || typeof mod.deleteFile !== 'function') return false;
  try {
    const r = mod.deleteFile(localPath);
    return !!(r && r.ok);
  } catch (e) {
    return false;
  }
}
