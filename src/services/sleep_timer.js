// 定时关闭（滚筒式小时/分钟选择 + 倒计时格式化，纯函数供 Node 单测与 Falcon 页面共用）。

export const SLEEP_WHEEL_ITEM_H = 32;
export const SLEEP_HOUR_COUNT = 24;
export const SLEEP_MINUTE_COUNT = 60;

export const SLEEP_HOURS = (() => {
  const arr = [];
  for (let i = 0; i < SLEEP_HOUR_COUNT; i++) arr.push(i);
  return arr;
})();

export const SLEEP_MINUTES = (() => {
  const arr = [];
  for (let i = 0; i < SLEEP_MINUTE_COUNT; i++) arr.push(i);
  return arr;
})();

export function clampSleepIndex(val, maxIdx) {
  const n = Math.round(Number(val) || 0);
  if (n < 0) return 0;
  if (n > maxIdx) return maxIdx;
  return n;
}

export function clampSleepHour(h) {
  return clampSleepIndex(h, SLEEP_HOUR_COUNT - 1);
}

export function clampSleepMinute(m) {
  return clampSleepIndex(m, SLEEP_MINUTE_COUNT - 1);
}

export function pad2(n) {
  const v = Math.max(0, Math.floor(Number(n) || 0));
  return v < 10 ? '0' + v : String(v);
}

export function wheelIndexFromScrollY(scrollY, itemH, maxIdx) {
  const h = Number(itemH) > 0 ? Number(itemH) : SLEEP_WHEEL_ITEM_H;
  const y = Math.max(0, Number(scrollY) || 0);
  return clampSleepIndex(Math.round(y / h), maxIdx);
}

export function computeSleepDurationMs(hours, minutes) {
  const h = clampSleepHour(hours);
  const m = clampSleepMinute(minutes);
  return (h * 60 + m) * 60 * 1000;
}

export function formatCountdownClock(remainMs) {
  const ms = Math.max(0, Number(remainMs) || 0);
  const totalSec = Math.ceil(ms / 1000);
  const h = Math.floor(totalSec / 3600);
  const m = Math.floor((totalSec % 3600) / 60);
  const s = totalSec % 60;
  if (h > 0) return pad2(h) + ':' + pad2(m) + ':' + pad2(s);
  return pad2(m) + ':' + pad2(s);
}

export function formatSleepPickLabel(hours, minutes) {
  const h = clampSleepHour(hours);
  const m = clampSleepMinute(minutes);
  if (h <= 0 && m <= 0) return '不启用';
  if (h > 0 && m > 0) return h + '小时' + m + '分';
  if (h > 0) return h + '小时';
  return m + '分钟';
}
