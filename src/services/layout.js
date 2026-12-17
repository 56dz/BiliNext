// 弹性布局（纯函数，Node 可单测）—— 把 3.5.5 的「960x266 死画布」换成
// 「跟着设备视口走」的画布。
//
// 背景（2026-11-07 真机截屏 bugs/主界面左侧，下侧都留有黑边，进行ui的适配.png）：
//   X7 Pro 的视口是 **936x280**，但 app.js 一直 setViewPort(960)，于是
//   ① 整页按 936/960 = 0.975 等比缩小，画布高 266*0.975 = 259.35 < 280
//      → 屏幕底部剩 20.65px 黑边；
//   ② .grid 固定 870 宽，5 列卡 166+8；0.975 缩放后 848.25 恰好等于内容区
//      可用宽度 861.9-7=854.9 的临界值，第 5 列被 flex-wrap 挤到下一行，
//      首页只剩 4 列、右侧空出 184px（用户看到的「右侧黑边」）。
//
// 现在改为：**画布 = 设备视口**（app.js 用 profile.cfg.width 做 setViewPort），
// 1 个设计像素 = 1 个物理像素，不再有 0.975 的缩放与取整误差；下面这套公式
// 在 960x266 上算出来的每个值都与 3.5.5 的硬编码**逐像素相同**（单测守护），
// 在 936x280 上则把多出来的 24 列/14 行按比例分给各栏与卡片，黑边消失。

export const BASE = { width: 960, height: 266 };

// 导航栏宽度（960 设计稿定稿值；两机型都不缩放，保证文字排版不变）
export const NAV_WIDTH = 76;
export const NAV_WIDTH_NEXT = 68;
// 播放/图文态左图标栏宽度
export const ICON_BAR_WIDTH = 64;
// 卡片网格：列间距、左侧缩进、基准卡宽与封面比例（166x93 = 16:8.96，沿用原值）
export const GRID_GAP = 8;
export const GRID_PAD_LEFT = 7;
export const CARD_BASE_W = 166;
export const CARD_BASE_H = 93;
/* 大屏上限：X6/X7 的 166 只是基准，不是天花板。X7 家族里 1024/1280 宽的机型
 * 如果还把卡片卡在 166，右侧会空出 70~200px（真机看上去就是「内容没铺满」）。
 * 220 是 16:9 封面在 280 高的屏上仍然不压过视频区的经验上限。 */
export const CARD_MAX_W = 220;
/* 播放态右下「发送」键宽、左上返回键尺寸（物理像素，两机型相同） */
export const SEND_W = 52;
export const BACK_W = 44;
export const BACK_H = 30;
/* 评论卡片里时间那一栏的宽度（「12-31」「昨天 23:59」都放得下） */
export const REPLY_TIME_W = 64;

function round(v) {
  return Math.round(Number(v) || 0);
}

function clamp(v, lo, hi) {
  return v < lo ? lo : v > hi ? hi : v;
}

/*
 * 网格列数：按「960 上一行 5 列」反推目标列宽 174（166+8），再按实际内容宽取整。
 *   960-76 = 884 → (884-7+8)/174 = 5.086 → 5 列（与旧值一致）
 *   936-76 = 860 → (860-7+8)/174 = 4.948 → 5 列（卡宽缩到 162，刚好填满）
 */
export function gridColumns(contentWidth) {
  const raw = (Number(contentWidth) - GRID_PAD_LEFT + GRID_GAP) / (CARD_BASE_W + GRID_GAP);
  /* 上限从 6 抬到 10：1024/1280 宽的 X7 机型若只给 6 列，右侧会空出一大块。
   * X6/X7 的 960/936 仍算出 5 列（单测守着）。 */
  return clamp(Math.round(raw), 3, 10);
}

/*
 * 卡片宽度：优先用基准 166，放不下就按列数均分（留出左缩进与每列右间距）。
 *   884 内容区：floor((884-7-40-6)/5) = 166 → min(166,166) = 166（与旧值一致）
 *   860 内容区：floor((860-7-40-6)/5) = 161 → 161
 *
 * 末尾那个 6px 是**防换行余量**，不是审美留白。真机证据（bugs 截图）：
 * X7 Pro 上 falcon 的 scroller 会按自己测到的视口宽（视口−导航栏）来决定
 * 内容宽，而不是照抄 CSS 的 884px；一旦 5 张卡的总宽刚好等于容器宽，
 * 第 5 张就会整列换行 —— 表现正是「首页只剩 4 列、右侧空出 180px」。
 * 留 6px 余量后，X6 仍是 166（容器 884，用掉 877，余 7），
 * X7 是 161（容器 860，用掉 852，余 8）：两边都不会踩到临界值。
 */
export function cardWidth(contentWidth, cols) {
  const n = clamp(round(cols) || 1, 1, 12);
  const safe = 6;
  const fit = Math.floor((Number(contentWidth) - GRID_PAD_LEFT - GRID_GAP * n - safe) / n);
  return Math.max(96, Math.min(CARD_MAX_W, fit));
}

/*
 * 主布局。参数是设备视口（cfg.json 的 screen.width/height）。
 * 返回值里所有数字都是「物理像素」，页面用 :style 直接拼 px。
 */
export function buildLayout(width, height) {
  const W = Math.max(320, round(width) || BASE.width);
  const H = Math.max(120, round(height) || BASE.height);

  // ---------- 浏览态 ----------
  const contentW = W - NAV_WIDTH;
  const cols = gridColumns(contentW);
  const card = cardWidth(contentW, cols);
  const thumbH = Math.max(40, round((card * CARD_BASE_H) / CARD_BASE_W));
  const rowH = thumbH + 40; // 封面 + 标题两行 + 元信息（与 3.5.5 的卡片高度一致）

  // ---------- 播放态 ----------
  // 视频播放区右移到全屏居中的水平位置：(W - mid) / 2，给左栏按钮留出更充裕宽度并同步收窄右栏。
  // 960x266: left=244, mid=473, right=243；936x280: left=219, mid=498, right=219。
  const sendW = SEND_W;
  const backW = BACK_W;
  const sideMin = round((200 * W) / BASE.width);
  const midIdeal = round((H * 16) / 9);
  const mid = clamp(midIdeal, 320, Math.max(320, W - sideMin * 2));
  const left = clamp(round((W - mid) / 2), sideMin, Math.max(sideMin, W - mid - sideMin));
  const right = Math.max(0, W - left - mid);
  const videoH = Math.max(80, H);
  const barH = 0;
  const ctrlH = clamp(round((34 * H) / BASE.height), 28, 44);
  const btnsH = clamp(round((74 * H) / BASE.height), 40, Math.max(40, H - ctrlH - barH - 60));
  const infoH = Math.max(60, H - barH - ctrlH - btnsH);
  const leftColH = H;
  const rightInputH = Math.max(18, round((26 * H) / BASE.height));
  const rightColH = H;
  const rightBodyH = Math.max(60, H - rightInputH);

  // ---------- 竖屏播放态（仿 B 站手机竖屏 Story 模式：顶栏 + 9:16 视频 + 底部互动/评论抽屉） ----------
  // pTopH / pVideoH 强制偶数化，保证 pBottomH 也为偶数，避免 rotate(90deg) 围绕 .5px 中心产生亚像素偏移
  const pW = H;
  const pH = W;
  const pTopH = clamp(round((56 * pH) / BASE.width), 48, 64) & ~1;
  const pBottomMin = 260;
  const pVideoIdeal = round((pW * 16) / 9);
  const pVideoH = clamp(pVideoIdeal, 240, Math.max(240, pH - pTopH - pBottomMin)) & ~1;
  const pBottomH = Math.max(180, pH - pTopH - pVideoH);
  const pVideoX = pBottomH;
  const pBottomTabsH = 34;
  const pBottomInputH = 36;
  const pBottomScrollH = Math.max(100, pBottomH - pBottomTabsH - pBottomInputH - 12);
  const pSeekTrackW = Math.max(80, pW - 92);

  // ---------- 图文态 ----------
  const bodyW = W - ICON_BAR_WIDTH;

  const nextContentW = W - NAV_WIDTH_NEXT;
  const nextPad = 12;
  const nextGap = 8;
  const availW = Math.max(200, nextContentW - nextPad * 2);
  const nextCols = clamp(Math.round((availW + nextGap) / (200 + nextGap)), 3, 8);
  const nextCard = Math.max(100, Math.floor((availW - nextGap * nextCols - nextCols * 2 - 4) / nextCols));
  const nextThumbH = Math.max(60, round(nextCard * 0.46));
  const artCardW = Math.max(180, Math.floor((availW - 10) / 2));

  // ---------- 图文详情新布局（68px nx-rail + 居中纸张卡 + 可选 274px 评论侧栏） ----------
  const artCommentW = right;
  const artStageFullW = nextContentW;
  const artStageSideW = Math.max(240, nextContentW - artCommentW);
  const artPaperFullW = Math.min(720, Math.max(260, artStageFullW - 32));
  const artPaperSideW = Math.max(220, artStageSideW - 24);

  const mineAvailW = Math.max(200, nextContentW - 252 - 10 - 24 - 24);
  const mineCols = clamp(Math.round((mineAvailW + nextGap) / (175 + nextGap)), 2, 5);
  const mineCard = Math.max(100, Math.floor((mineAvailW - nextGap * mineCols - mineCols * 2 - 4) / mineCols));
  const mineThumbH = Math.max(54, round(mineCard * 0.44));

  return {
    width: W,
    height: H,
    nav: NAV_WIDTH,
    navNext: NAV_WIDTH_NEXT,
    iconBar: ICON_BAR_WIDTH,
    content: { width: contentW, height: H },
    contentNext: { width: nextContentW, height: H },
    gridNext: {
      cols: nextCols,
      card: nextCard,
      gap: nextGap,
      padLeft: nextPad,
      width: availW,
      thumbH: nextThumbH,
      mineCard: mineCard,
      mineThumbH: mineThumbH,
      artCard: artCardW
    },
    grid: {
      cols: cols,
      card: card,
      gap: GRID_GAP,
      padLeft: GRID_PAD_LEFT,
      width: cols * (card + GRID_GAP),
      thumbW: card,
      thumbH: thumbH,
      rowH: rowH
    },
    play: {
      left: left,
      mid: mid,
      right: right,
      videoW: mid,
      videoH: videoH,
      /* 【3.5.32】barH = 左列信息卡与控制条之间那条进度条的高度（3.5.12 时
       * 它曾住在右列顶部）。seekH 保留为 0：中列从来没有底部条，谁用
       * (videoH + seekH) 算中列总高，拿到的一定是 H。 */
      seekH: 0,
      barH: barH,
      /* 轨道宽：进度条住在左列，按左列内宽算（左右各 8）。 */
      seekTrackW: Math.max(40, left - 16),
      ctrlH: ctrlH,
      infoH: infoH,
      btnsH: btnsH,
      rightBodyH: rightBodyH,
      rightInputH: rightInputH,
      leftColH: leftColH,
      rightColH: rightColH,
      sendW: sendW,
      backW: backW
    },
    portraitPlay: {
      pw: pW,
      ph: pH,
      topH: pTopH,
      videoH: pVideoH,
      bottomH: pBottomH,
      videoX: pVideoX,
      bottomTabsH: pBottomTabsH,
      bottomInputH: pBottomInputH,
      bottomScrollH: pBottomScrollH,
      seekTrackW: pSeekTrackW
    },
    article: {
      bodyW: bodyW,
      // 正文左右 padding 各 8 → 图片/封面可用宽
      coverW: Math.max(120, bodyW - 16),
      stageFullW: artStageFullW,
      stageSideW: artStageSideW,
      commentW: artCommentW,
      paperFullW: artPaperFullW,
      paperSideW: artPaperSideW,
      innerFullW: Math.max(180, artPaperFullW - 40),
      innerSideW: Math.max(180, artPaperSideW - 40)
    }
  };
}

// 缓存：页面每次渲染都调 layoutStyles()，别每次重算对象
let cachedKey = '';
let cachedLayout = null;

export function layoutFor(width, height) {
  const key = (round(width) || 0) + 'x' + (round(height) || 0);
  if (key !== cachedKey) {
    cachedKey = key;
    cachedLayout = buildLayout(width, height);
  }
  return cachedLayout;
}

// 把布局翻译成 falcon 能吃的内联样式（td: 'style'，值是 'Npx' 字符串）
export function layoutStyles(L) {
  const px = (n) => round(n) + 'px';
  const page = { width: px(L.width), height: px(L.height) };
  return {
    // 数值版本（<image :width> 这类属性要数字，不能给 '166px'）
    num: {
      width: L.width,
      height: L.height,
      card: L.grid.card,
      thumbH: L.grid.thumbH,
      cols: L.grid.cols,
      videoW: L.play.videoW,
      videoH: L.play.videoH,
      mid: L.play.mid,
      left: L.play.left,
      right: L.play.right,
      /* 【3.5.32】seekH 恒为 0（中列没有底部条）；barH 是左列那条常驻进度条
       * 的高度（住在左列 .pleft-bar，原来是右列 .pright-bar）。 */
      seekH: L.play.seekH,
      barH: L.play.barH,
      seekTrackW: L.play.seekTrackW,
      /* 左列控制条（播放 / ±10s / 字幕 / 全屏）的段高 */
      ctrlH: L.play.ctrlH,
      /* 【分P / 合集】右栏评论体高度：页面要在它上面扣掉 22px 的切换栏，
       * 内联样式里是 '253px' 字符串，JS 算不了，所以这里出一份数字。 */
      rightBodyH: L.play.rightBodyH,
      cover: L.article.coverW,
      artInnerFull: L.article.innerFullW,
      artInnerSide: L.article.innerSideW,
      pW: L.portraitPlay.pw,
      pH: L.portraitPlay.ph,
      pTopH: L.portraitPlay.topH,
      pVideoH: L.portraitPlay.videoH,
      pBottomH: L.portraitPlay.bottomH,
      pVideoX: L.portraitPlay.videoX,
      pBottomScrollH: L.portraitPlay.bottomScrollH,
      pSeekTrackW: L.portraitPlay.seekTrackW
    },
    page: page,
    body: page,
    // 封面：**必须用内联样式**。.thumb 在 base.less 里写的是 166x93，
    // 而 <image> 的 width/height 属性不一定能压过类样式；X7 Pro 卡宽 161 时
    // 若被 166 覆盖，封面会横向溢出 5px 压到下一列。
    thumb: { width: px(L.grid.card), height: px(L.grid.thumbH) },
    vinfo: { width: px(L.grid.card) },
    nav: { width: px(L.nav), height: px(L.height) },
    navNext: { width: px(L.navNext), height: px(L.height) },
    iconBar: { width: px(L.iconBar), height: px(L.height) },
    content: { width: px(L.content.width), height: px(L.content.height) },
    contentNext: { width: px(L.contentNext.width), height: px(L.contentNext.height) },
    wideNext: { width: px(Math.max(200, L.contentNext.width - 24)) },
    gridNext: { width: px(L.gridNext.width) },
    cardNext: { width: px(L.gridNext.card) },
    thumbNext: { width: px(L.gridNext.card), height: px(L.gridNext.thumbH) },
    vinfoNext: { width: px(L.gridNext.card) },
    mineCardNext: { width: px(L.gridNext.mineCard) },
    mineThumbNext: { width: px(L.gridNext.mineCard), height: px(L.gridNext.mineThumbH) },
    artCardNext: { width: px(L.gridNext.artCard) },
    numNext: {
      card: L.gridNext.card,
      thumbH: L.gridNext.thumbH,
      cols: L.gridNext.cols,
      mineCard: L.gridNext.mineCard,
      mineThumbH: L.gridNext.mineThumbH,
      artCard: L.gridNext.artCard,
      contentW: L.contentNext.width,
      wideW: Math.max(200, L.contentNext.width - 24)
    },
    /* 内容区里的「整行块」（我的页每一行、搜索栏、空态、更多行…）。
     * 它们原来在 less 里写死 864（内容区 884 减左右各 10）；X7 Pro 内容区只有
     * 860，继续用 864 会溢出 4px，scroller 就可能出现横向可拖动。 */
    wide: { width: px(Math.max(200, L.content.width - 20)) },
    grid: { width: px(L.grid.width) },
    card: { width: px(L.grid.card) },
    playRoot: { width: px(L.width), height: px(L.height), flexDirection: 'row' },
    playLeft: { width: px(L.play.left), height: px(L.height) },
    playInfo: { width: px(L.play.left), height: px(L.play.infoH) },
    playCtrl: { width: px(L.play.left), height: px(L.play.ctrlH) },
    playBtns: { width: px(L.play.left), height: px(L.play.btnsH) },
    playMid: { width: px(L.play.mid), height: px(L.height) },
    video: { width: px(L.play.videoW), height: px(L.play.videoH) },
    videoLive: { width: px(L.play.videoW), height: px(L.height) },
    seek: { width: px(L.play.videoW), height: px(L.play.seekH) },
    /* 【3.5.32】左列常驻进度条（时间 / 轨道 / 时间），宽度 = 左列宽 */
    playBar: { width: px(L.play.left), height: px(L.play.barH) },
    seekTrack: { width: px(L.play.seekTrackW) },
    playRight: { width: px(L.play.right), height: px(L.height) },
    rightBody: { width: px(L.play.right), height: px(L.play.rightBodyH) },
    rightInput: { width: px(L.play.right), height: px(L.play.rightInputH) },
    /* 【3.5.36】右列子块一律按真实右列宽下发。
     * base.less 里这些块是按 X6 写死的 vw（≈271px），X7 右列只有 230，
     * 输入框 191 + 发送 57 + 间距 ≈ 271 → 发送键整个落在屏幕外，点不到。 */
    rightInner: { width: px(Math.max(120, L.play.right - 16)) },
    rightScroll: { width: px(L.play.right) },
    pinBox: { width: px(Math.max(80, L.play.right - 16 - (L.play.sendW || SEND_W) - 8)), height: px(Math.max(18, L.play.rightInputH - 4)) },
    pinText: { width: px(Math.max(60, L.play.right - 16 - (L.play.sendW || SEND_W) - 8 - 14)) },
    pinSend: { width: px(L.play.sendW || SEND_W), height: px(Math.max(18, L.play.rightInputH - 4)) },
    /* 左列返回键：放大到 44x30（原 29x25，用户反馈太小） */
    pback: { width: px(L.play.backW || BACK_W), height: px(BACK_H) },
    leftInner: { width: px(Math.max(120, L.play.left - 20)) },
    leftUp: { width: px(Math.max(60, L.play.left - 20 - (L.play.backW || BACK_W) - 8)) },
    /* 【3.6.5】评论卡片行：卡片 = 右列 - 16（左右各 8，与下方输入行同边距，
     * 卡片右缘正好对齐「发送」键右缘）；卡片内左右 padding 各 8。
     * 昵称给定宽，时间贴右 —— falcon 不认 margin-left:auto，以前时间被挤出卡片。 */
    replyHead: { width: px(Math.max(100, L.play.right - 32)) },
    replyUser: { width: px(Math.max(66, L.play.right - 32 - REPLY_TIME_W)) },
    replyName: { width: px(Math.max(40, L.play.right - 32 - 26 - REPLY_TIME_W)) },
    articleBody: { width: px(L.article.bodyW), height: px(L.height) },
    articleStageFull: { width: px(L.article.stageFullW), height: px(L.height) },
    articleStageSide: { width: px(L.article.stageSideW), height: px(L.height) },
    articlePaperFull: { width: px(L.article.paperFullW) },
    articlePaperSide: { width: px(L.article.paperSideW) },
    articleComments: { width: px(L.article.commentW), height: px(L.height) },
    articleCommentsInner: { width: px(Math.max(120, L.article.commentW - 16)) },
    cover: { width: px(L.article.coverW) },
    // 竖屏播放 3 分区（逻辑横屏排布：左=底部互动/评论抽屉，中=视频洞，右=顶栏）
    ptBottomSlot: { width: px(L.portraitPlay.bottomH), height: px(L.height) },
    ptVideoSlot: { width: px(L.portraitPlay.videoH), height: px(L.height) },
    ptTopSlot: { width: px(L.portraitPlay.topH), height: px(L.height) },
    ptBottomInner: {
      width: px(L.portraitPlay.pw),
      height: px(L.portraitPlay.bottomH),
      transform: 'translate(' + round((L.portraitPlay.bottomH - L.portraitPlay.pw) / 2) + 'px, ' + round((L.portraitPlay.pw - L.portraitPlay.bottomH) / 2) + 'px) rotate(90deg)'
    },
    ptTopInner: {
      width: px(L.portraitPlay.pw),
      height: px(L.portraitPlay.topH),
      transform: 'translate(' + round((L.portraitPlay.topH - L.portraitPlay.pw) / 2) + 'px, ' + round((L.portraitPlay.pw - L.portraitPlay.topH) / 2) + 'px) rotate(90deg)'
    },
    ptBottomScroll: { width: px(L.portraitPlay.pw - 16), height: px(L.portraitPlay.bottomScrollH) },
    ptBottomRow: { width: px(L.portraitPlay.pw - 16) },
    ptSeekTrack: { width: px(L.portraitPlay.seekTrackW) }
  };
}
