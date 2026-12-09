// BiliNext 主题色、浅色/深色模式与磨砂玻璃质感服务
// 默认浅色纯白基底 (#FFFFFF)，支持一键切换深色 OLED (#000000) 基底，零 GPU 模糊开销。

import { logWarn } from './storage.js';

export const THEME_PRESETS = [
  { id: 'pink',   name: '樱花粉', hex: '#FB7299' },
  { id: 'cyan',   name: '极光蓝', hex: '#38BDF8' },
  { id: 'violet', name: '星云紫', hex: '#A78BFA' },
  { id: 'mint',   name: '薄荷青', hex: '#34D399' },
  { id: 'amber',  name: '琥珀金', hex: '#F59E0B' },
  { id: 'silver', name: '月光银', hex: '#CBD5E1' }
];

export const COLOR_MODES = {
  light: { id: 'light', label: '浅色', pageBg: '#FFFFFF', text: '#111827', textDim: '#4B5563', textMuted: '#6B7280' },
  dark:  { id: 'dark',  label: '深色', pageBg: '#000000', text: '#FFFFFF', textDim: '#CBD5E1', textMuted: '#94A3B8' }
};

export const COLOR_MODE_ORDER = ['light', 'dark'];
export const DEFAULT_COLOR_MODE = 'light';

export const FROST_PRESETS = {
  light: {
    id: 'light',
    label: '轻雾',
    card: 'rgba(32, 36, 44, 0.48)',
    strong: 'rgba(24, 27, 34, 0.60)',
    rail: 'rgba(20, 23, 29, 0.54)',
    ctrl: 'rgba(255, 255, 255, 0.08)',
    border: 'rgba(255, 255, 255, 0.14)',
    top: 'rgba(255, 255, 255, 0.24)',
    lightCard: 'rgba(246, 248, 252, 0.80)',
    lightStrong: 'rgba(242, 245, 250, 0.92)',
    lightRail: 'rgba(248, 250, 253, 0.90)',
    lightCtrl: 'rgba(15, 23, 42, 0.05)',
    lightBorder: 'rgba(15, 23, 42, 0.08)',
    lightTop: 'rgba(255, 255, 255, 0.95)'
  },
  standard: {
    id: 'standard',
    label: '标准',
    card: 'rgba(24, 27, 34, 0.68)',
    strong: 'rgba(18, 21, 27, 0.78)',
    rail: 'rgba(16, 18, 23, 0.72)',
    ctrl: 'rgba(255, 255, 255, 0.08)',
    border: 'rgba(255, 255, 255, 0.11)',
    top: 'rgba(255, 255, 255, 0.20)',
    lightCard: 'rgba(242, 245, 249, 0.94)',
    lightStrong: 'rgba(238, 242, 247, 0.96)',
    lightRail: 'rgba(246, 248, 251, 0.95)',
    lightCtrl: 'rgba(15, 23, 42, 0.06)',
    lightBorder: 'rgba(15, 23, 42, 0.10)',
    lightTop: 'rgba(255, 255, 255, 1.0)'
  },
  deep: {
    id: 'deep',
    label: '深邃',
    card: 'rgba(17, 19, 24, 0.84)',
    strong: 'rgba(13, 15, 19, 0.90)',
    rail: 'rgba(12, 14, 18, 0.86)',
    ctrl: 'rgba(255, 255, 255, 0.07)',
    border: 'rgba(255, 255, 255, 0.09)',
    top: 'rgba(255, 255, 255, 0.15)',
    lightCard: 'rgba(235, 239, 246, 0.98)',
    lightStrong: 'rgba(230, 235, 243, 0.98)',
    lightRail: 'rgba(240, 244, 249, 0.98)',
    lightCtrl: 'rgba(15, 23, 42, 0.08)',
    lightBorder: 'rgba(15, 23, 42, 0.13)',
    lightTop: 'rgba(255, 255, 255, 1.0)'
  }
};

export const FROST_ORDER = ['light', 'standard', 'deep'];
export const DEFAULT_THEME_ID = 'pink';
export const DEFAULT_FROST_ID = 'standard';

export function hexToRgb(hex) {
  const h = String(hex || '').replace('#', '').trim();
  const full = h.length === 3 ? h.split('').map((c) => c + c).join('') : h;
  if (!/^[0-9a-fA-F]{6}$/.test(full)) return '251, 114, 153';
  const n = parseInt(full, 16);
  return ((n >> 16) & 255) + ', ' + ((n >> 8) & 255) + ', ' + (n & 255);
}

export function findThemePreset(themeId) {
  for (let i = 0; i < THEME_PRESETS.length; i++) {
    if (THEME_PRESETS[i].id === themeId) return THEME_PRESETS[i];
  }
  return THEME_PRESETS[0];
}

export function findFrostPreset(frostId) {
  return FROST_PRESETS[frostId] || FROST_PRESETS[DEFAULT_FROST_ID];
}

export function findColorMode(colorMode) {
  return COLOR_MODES[colorMode] || COLOR_MODES[DEFAULT_COLOR_MODE];
}

export function buildTheme(themeId, frostId, colorMode) {
  const theme = findThemePreset(themeId);
  const frost = findFrostPreset(frostId);
  const mode = findColorMode(colorMode);
  const isLight = mode.id === 'light';
  const rgb = hexToRgb(theme.hex);
  const soft = isLight ? ('rgba(' + rgb + ', 0.12)') : ('rgba(' + rgb + ', 0.18)');
  const border = 'rgba(' + rgb + ', 0.42)';
  const cardBg = isLight ? frost.lightCard : frost.card;
  const strongBg = isLight ? frost.lightStrong : frost.strong;
  const railBg = isLight ? frost.lightRail : frost.rail;
  const ctrlBg = isLight ? frost.lightCtrl : frost.ctrl;
  const borderCol = isLight ? frost.lightBorder : frost.border;
  const topCol = isLight ? frost.lightTop : frost.top;

  return {
    themeId: theme.id,
    themeName: theme.name,
    accent: theme.hex,
    accentSoft: soft,
    accentBorder: border,
    frostId: frost.id,
    frostLabel: frost.label,
    colorMode: mode.id,
    colorModeLabel: mode.label,
    styles: {
      page: {
        backgroundColor: mode.pageBg
      },
      rail: {
        backgroundColor: railBg,
        borderRightColor: borderCol
      },
      card: {
        backgroundColor: cardBg,
        borderColor: borderCol,
        borderTopColor: topCol
      },
      panel: {
        backgroundColor: strongBg,
        borderColor: borderCol
      },
      pill: {
        backgroundColor: ctrlBg,
        borderColor: borderCol,
        borderTopColor: topCol
      },
      accentBox: {
        backgroundColor: soft,
        borderColor: border,
        borderTopColor: isLight ? 'rgba(255, 255, 255, 0.90)' : 'rgba(255, 255, 255, 0.24)'
      },
      accentBg: {
        backgroundColor: theme.hex
      },
      accentText: {
        color: theme.hex
      },
      accentBorderBottom: {
        borderBottomColor: theme.hex
      },
      text: {
        color: mode.text
      },
      textDim: {
        color: mode.textDim
      },
      textMuted: {
        color: mode.textMuted
      },
      playPanel: {
        backgroundColor: isLight ? '#FFFFFF' : '#101319'
      },
      playCard: {
        backgroundColor: isLight ? '#EDF0F5' : '#1E2430',
        borderColor: isLight ? '#C5CDD8' : '#3E485C',
        borderWidth: '1px'
      },
      playPill: {
        backgroundColor: isLight ? '#D6DCE6' : '#3B4454',
        borderColor: isLight ? '#94A3B8' : '#64748B',
        borderWidth: '1px'
      },
      playBorder: {
        borderColor: isLight ? '#94A3B8' : '#64748B',
        borderWidth: '1px'
      }
    }
  };
}

export function normalizeThemePref(raw) {
  const obj = raw && typeof raw === 'object' ? raw : {};
  return {
    themeId: findThemePreset(obj.themeId).id,
    frostId: findFrostPreset(obj.frostId).id,
    colorMode: findColorMode(obj.colorMode).id
  };
}

const THEME_STORAGE_KEY = 'bili_theme';

export async function loadThemePref() {
  try {
    const f = typeof $falcon !== 'undefined' ? $falcon : null;
    const s = f && f.jsapi && f.jsapi.storage;
    if (!s || typeof s.getStorage !== 'function') return normalizeThemePref(null);
    const r = await s.getStorage({ key: THEME_STORAGE_KEY });
    const raw = r && typeof r.data === 'string' ? r.data : '';
    if (!raw) return normalizeThemePref(null);
    return normalizeThemePref(JSON.parse(raw));
  } catch (e) {
    logWarn('[theme] load fail: ' + ((e && e.message) || e));
    return normalizeThemePref(null);
  }
}

export async function saveThemePref(pref) {
  const clean = normalizeThemePref(pref);
  try {
    const f = typeof $falcon !== 'undefined' ? $falcon : null;
    const s = f && f.jsapi && f.jsapi.storage;
    if (s && typeof s.setStorage === 'function') {
      await s.setStorage({ key: THEME_STORAGE_KEY, data: JSON.stringify(clean) });
    }
  } catch (e) {
    logWarn('[theme] save fail: ' + ((e && e.message) || e));
  }
  return clean;
}
