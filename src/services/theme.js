// BiliNext 主题色与深色 OLED 磨砂玻璃质感服务
// 纯黑 OLED (#000000) 基底 + 影院纯黑播放页 (#0B0D12)，零 GPU 模糊开销。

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
  dark: { id: 'dark', label: '深色', pageBg: '#000000', text: '#FFFFFF', textDim: '#CBD5E1', textMuted: '#94A3B8' }
};

export const COLOR_MODE_ORDER = ['dark'];
export const DEFAULT_COLOR_MODE = 'dark';

export const FROST_PRESETS = {
  light: {
    id: 'light',
    label: '轻雾',
    card: 'rgba(32, 36, 44, 0.48)',
    strong: 'rgba(24, 27, 34, 0.60)',
    rail: 'rgba(20, 23, 29, 0.54)',
    ctrl: 'rgba(255, 255, 255, 0.08)',
    border: 'rgba(255, 255, 255, 0.14)',
    top: 'rgba(255, 255, 255, 0.24)'
  },
  standard: {
    id: 'standard',
    label: '标准',
    card: 'rgba(24, 27, 34, 0.68)',
    strong: 'rgba(18, 21, 27, 0.78)',
    rail: 'rgba(16, 18, 23, 0.72)',
    ctrl: 'rgba(255, 255, 255, 0.08)',
    border: 'rgba(255, 255, 255, 0.11)',
    top: 'rgba(255, 255, 255, 0.20)'
  },
  deep: {
    id: 'deep',
    label: '深邃',
    card: 'rgba(17, 19, 24, 0.84)',
    strong: 'rgba(13, 15, 19, 0.90)',
    rail: 'rgba(12, 14, 18, 0.86)',
    ctrl: 'rgba(255, 255, 255, 0.07)',
    border: 'rgba(255, 255, 255, 0.09)',
    top: 'rgba(255, 255, 255, 0.15)'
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

export function buildTheme(themeId, frostId) {
  const theme = findThemePreset(themeId);
  const frost = findFrostPreset(frostId);
  const mode = COLOR_MODES.dark;
  const rgb = hexToRgb(theme.hex);
  const soft = 'rgba(' + rgb + ', 0.18)';
  const border = 'rgba(' + rgb + ', 0.42)';
  const cardBg = frost.card;
  const strongBg = frost.strong;
  const railBg = frost.rail;
  const ctrlBg = frost.ctrl;
  const borderCol = frost.border;
  const topCol = frost.top;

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
        borderTopColor: 'rgba(255, 255, 255, 0.24)'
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
      tabActive: {
        backgroundColor: 'rgba(' + rgb + ', 0.14)',
        borderColor: 'rgba(0, 0, 0, 0)'
      },
      playPanel: {
        backgroundColor: '#0B0D12'
      },
      playText: {
        color: '#F3F5F9'
      },
      playTextDim: {
        color: '#8A94A6'
      },
      playUpText: {
        color: theme.hex
      },
      playCard: {
        backgroundColor: 'rgba(255, 255, 255, 0.05)',
        borderWidth: '0px',
        borderColor: 'rgba(255, 255, 255, 0)'
      },
      playCommentRow: {
        backgroundColor: 'rgba(0, 0, 0, 0)',
        borderWidth: '0px',
        borderBottomWidth: '1px',
        borderBottomColor: 'rgba(255, 255, 255, 0.07)',
        borderRadius: '0px'
      },
      playPill: {
        backgroundColor: 'rgba(255, 255, 255, 0.08)',
        borderWidth: '0px',
        borderColor: 'rgba(255, 255, 255, 0)'
      },
      playBorder: {
        borderColor: 'rgba(255, 255, 255, 0.07)',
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
