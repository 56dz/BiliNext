# BiliNext 实现总纲（写给 AI 读）

> 目标读者：下一次接手这个项目的 AI。人类不需要看懂。
> 读这一份就够，不必先读全部历史 `docs/`（那是演进期取证材料）；
> 本文是「怎么跑起来、改哪里、哪里会炸」的实时操作链路。
> 版本基准 **BiliNext 1.0.4**（`appid: 8002026120800001`，由 PenBili 3.6.x 演进而来），源码 `BiliNext/src`，共 10750 行的单页 `index.vue` 是全部 UI 与调度的复杂度所在。
> 文中所有 `文件:行号` 均为当前仓真实行号（v1.0.4 实核）。工作区根 `d:\Users\Daniel\code\antigravity\hassui\x6pro`。

---

## 0. 三分钟速览（先记这 14 条）

1. **不是网页应用**。Falcon 是 QuickJS（20200705）+ Weex 方言的 mini-app 运行时，Vue2 语法但组件集只有 `div/text/image/scroller/seekbar/hole/video`，没有 DOM、没有可靠 `position:absolute`、没有 `z-index`、没有 CSS `@keyframes`。
2. **双视频输出后端（KMS vs Wayland）**：
   - **DRM/KMS 后端（`use_wayland=0`，如 X6 Pro）**：视频走 `kmssink` overlay 平面（plane 76 `Esmart1-win0`，zpos 2），**zpos 高于 UI 的 `Esmart0-win0`** —— 任何 `<div>` 都盖不到画面上，弹幕靠 native `dm_overlay.c` 烧进 NV12 帧。
   - **Wayland 后端（`use_wayland=1`，X7 系列带 Weston 固件）**：`session.c:4086-4099` 拿到 `wl_display`/`wl_surface` 后改走 `waylandsink` subsurface（`rotate=0`），**Falcon UI 层渲染在视频子表面上方** —— 因此可开启 UI 泳道弹幕（`.dm-layer`）、底部叠加字幕条（`.cc-overlay`）、弹出式播放控制条（`.poverlay-bar`）及双指捏合缩放。
3. **多机型自适应**：不再写死 960×266。`app.js:16-26` 以 `buildProfile({ env: readFalconEnv() }).cfg.width` 调 `setViewPort`，`layout.js` 按视口算出物理像素尺寸；`device_profile.js:520` `ensureProfile()` 在 `$falcon.env.deviceModel` 为空或 `"HaaS UI"` 时进一步调 `player.getHardwareInfo()` 识别 **X6 Pro / X7 Pro / X7 / P5**。
4. **单页主路由**：`src/app.json` 仅注册 `pages/index` 与 `pages/diag`。推荐 / 热门 / 私信 / 我的 / 设置 / 搜索 / 作者主页 / 图文 / 播放全靠 `index.vue` 的 `tab` 与 `mode`（`browse` / `play` / `article` / `space`）切换；左导航轨 `.nx-rail` 宽 `68px`（`layout.js:21`），配合 `theme.js` 纯黑 OLED 磨砂玻璃主题。
5. **整页替换弹窗**：无可靠浮层，更新（`upd.visible`）、在线公告（`ann.visible`）、工单反馈（`ticket.visible`）、赞助二维码（`sponsorVisible`）全部采用根节点顶层互斥块整页替换 `.page-body`（`index.vue:12-243`）。
6. **播放状态机**是 `play{state,session,positionMs,frames,note,useWayland}`（`idlePlay()` 在 `index.vue:1941-1943`），`state` 仅允许 `idle / loading / playing / paused / ended / error`。
7. **定时器体系**：核心播放有 `_poll`（1000ms 主 tick）、`_ccClock`（250ms 字幕/弹幕钟）均由 `stopPoll()` 统一清理；Wayland UI 弹幕另用 `_dmTimer`（`startDmTimer`）；直播弹幕用 `liveDm.pollTimer`（250ms）。`startLoadingAnim()` 在 v1.0.3 起已空置（`index.vue:3361`），loading 期中列只渲染纯文字 `.play-idle-text`。
8. **seek 仍是拆管线重建**（`ffmpeg -ss -> matroska FIFO -> mppvideodec`）：前端 250ms debounce（`SEEK_DEBOUNCE_MS=250`）+ native 250ms 覆盖式 debounce（`PB2_SEEK_DEBOUNCE_MS`），端到端体感 800~900ms。
9. **CC 字幕时间轴**：`_ccAnchor{pos,at,frozen}` + `_ccClock` 250ms 外推（上限 `CC_EXTRAP_MAX_MS=1200`）+ `subtitleText` 提前量 `CC_LEAD_MS=260` + `POS_GLITCH_MS=5000` 毛刺防护。
10. **键盘避让（DRM 1×1 vs Wayland 屏外平移）**：系统输入法全屏弹出触发 `onHide`，必须用 `imBusy=true` 压住 `teardown`。隐藏视频时，KMS 用 `setVideoRect(0,0,1,1)`（0×0 会回退全屏），**Wayland 下严禁 `1×1`**（会算成 `wp_viewport_set_destination(1,0)` 触发 Weston 致命 `Protocol error` 卡死整机，`session.c:6106-6135` 改为保持 `>=32×32` 移至屏外 `(2000,2000)`）。
11. **B 站网络与 GitCode 生态**：B 站请求唯一出口 `services/bili/client.js`（WBI 三趟退避、form POST 走 `libjsapi_httpjson.so`）；更新器 `updater.js` 与公告 `announcement.js` 以 **GitCode 为主源**（`dz56dz/BiliNext`、`dz56dz/BiliNext-Announcement`）、GitHub 为备源；工单反馈 `feedback.js` 直推 `dz56dz/BiliNext-Report` Issue 并附带脱敏的近 30 分钟 JS + `/tmp/pb2.log` 日志。
12. **系统播放器兜底**：`player.js:562-599` 支持拉起系统播放器（`8001661999525016`），拉起前通过隐藏 `<video ref="sysAudioBridge">` 预设蓝牙/扬声器路由。
13. **native 四个 `.so`**：`libjsapi_player2.so`（进程内 GStreamer 主播放器）、`libjsapi_player.so`（旧兜底）、`libjsapi_httpjson.so`（form POST / 二进制 GET）、`libjsapi_livedm.so`（直播弹幕 TCP/zlib 长连接，v1.0.x 新增）。打包到 `libs/` 及 5 个 SKU 目录（`arm64` / `arm64-y01` / `arm64-y01_1` / `arm64-y02` / `arm64-y02_1`）。
14. **构建与部署（Windows 坑）**：必须用 **`env\node18\node-v18.20.8-win-x64\node.exe`** 跑 `aiot-vue-cli -q -p`，且构建前先删 `.falcon_`（否则 `EPERM rmdir`）；产物 `8002026120800001.1_0_4.amr` 需同步为 `BiliNext.amr`；单测 `node test/run.js`（377 条）。ALSA `card1 Master`（numid 54）是用户音量权威源，**代码永不写 Master**。

---

## 1. 三层架构与跨层数据流

### 1.1 三层图

```
┌────────────────────────────────────────────────────────────────────────────┐
│ L3 页面层  BiliNext/src/pages/index/index.vue（10750 行）+ diag.vue（804行）│
│   · 模板：Vue2 方言（1-1563 行；顶层整页弹窗 + .page-body 浏览/播放/图文/主页）│
│   · 状态：data() 2054 起，computed 2364 起，created() 3253 起，methods 3335起│
│   · 职责：tab/mode 状态机、交互、轮询看门狗、UI 弹幕调度、主题/工单/公告/赞助 UI│
│   · 禁止：直接碰 Gst / 直接算 native 参数 / 自己拼 B 站或 GitCode HTTP        │
└──────────────────────────┬─────────────────────────────────────────────────┘
                           │ 只 import 纯函数 + 少量有状态单例
                           │ （play_session / play_chrome / layout / device_profile /
                           │  bili/* / updater / announcement / feedback / theme）
┌──────────────────────────▼─────────────────────────────────────────────────┐
│ L2 服务层  BiliNext/src/services/**                                        │
│   play_session.js  (1296行) openVideo/reopenSession/seekTo/readStatus/      │
│                             seekNoteDone/isStreamEnded/waitLanded           │
│   play_chrome.js    (686行) planBands/bandBox/videoHoleLayout/pinch/seek公式 │
│   layout.js         (325行) buildLayout / layoutStyles（按视口算物理像素）   │
│   device_profile.js (557行) 多机型预设(x6p/x7p/x7/p5) + 硬件探测 + 物理矩形  │
│   player.js         (599行) player2/player 适配器、getHardwareInfo、系统播放 │
│   theme.js          (230行) 6 套主题色 + 3 档 OLED 磨砂预设 + storage 读写   │
│   updater.js        (539行) 双源检查更新（GitCode 主 / GitHub 备）+ 下载安装 │
│   announcement.js   (308行) GitCode 在线公告（系统/普通分类、list/detail）   │
│   feedback.js       (345行) 工单填表模型 + 30min 日志脱敏 + GitCode Issue 推送│
│   bili/*                    client(396)/reply(223)/action(197)/subtitle(375)/│
│                             danmaku(723)/live_danmaku(186)/message(344)/     │
│                             space(507)/interactive(487)/playurl(270)/…        │
│   screen.js(889) / input.js(309) / net.js(310) / storage.js(245) /          │
│   video_settings.js(252) / feed.js(322) / history.js(79) / search_history(59)│
│   · 职责：可 Node 单测的纯逻辑、契约封装、日志脱敏、错误归一                │
│   · 禁止：import .vue 页面 / 直接碰 this / 阻塞 QuickJS 主线程               │
└──────────────────────────┬─────────────────────────────────────────────────┘
                           │ import 'player2' / 'httpjson' / 'livedm' 动态加载
                           │ 全部调用返回 JSON/对象：{ok:true,...} | {ok:false,code,error}
┌──────────────────────────▼─────────────────────────────────────────────────┐
│ L1 原生层  BiliNext/native/csrc/** → libs/*.so（zig aarch64-linux-gnu.2.17） │
│   libjsapi_player2.so  主播放器：进程内 GStreamer，worker 线程独占 Gst 对象    │
│                        jsapi_player2.c(1259) + session/session.c(6929) +   │
│                        session/cmd.c(1142) + video/dm_overlay.c(1783) 等   │
│   libjsapi_player.so   旧回退 player.c(4136)                               │
│   libjsapi_httpjson.so form POST / 二进制 GET httpjson.c(698)（libcurl）     │
│   libjsapi_livedm.so   直播弹幕 TCP+zlib 长连接 livedm.c(597)                │
│   · 线程模型：JS 线程投递命令进队列，worker 消费，JS 不触碰 Gst               │
└──────────────────────────┬─────────────────────────────────────────────────┘
                           │ 子进程 + GStreamer 管线
     VOD DASH/durl: ffmpeg -ss T -c copy -copyts -f matroska → FIFO
                    filesrc ! matroskademux ─┬→ queue ! h264parse ! mppvideodec → videorate → [videoscale] → sink
                                             └→ queue ! aacparse ! faad ! audioresample → alsasink
     LIVE FLV:      souphttpsrc ! flvdemux → h264parse ! mppvideodec → sink / aacparse ! faad → alsasink
                           │
             ┌─────────────┴──────────────────────────┐
             ▼                                        ▼
  DRM kmssink (X6P: plane 76, zpos 2)     ALSA card1 Master (numid 54) / A2DP BT
  或 Wayland waylandsink (X7 Weston)       权威音量源，**代码永不写 Master**
```

### 1.2 层间边界（改代码前先确认自己该改哪层）

| 要做的事 | 该改的层 | 不该碰 |
|---|---|---|
| 加按钮 / 改文案 / 改设置页或弹窗 | L3 模板 + L3 methods + `base.less` | 服务层 |
| 改设备型号识别 / 屏幕适配参数 | L2 `device_profile.js` + `layout.js` + `feedback.js` | 模板 |
| 改字幕选轨打分 / seek 判据 | L2 `bili/subtitle.js` / `play_session.js:seekNoteDone` | 原生 |
| 改 ffmpeg 参数 / Wayland 或 KMS sink 行为 | L1 `native/csrc/session/session.c` | JS |
| 改接口字段 / 新增 B 站或 GitCode 接口 | L2 (`bili/*` / `updater.js` / `announcement.js` / `feedback.js`) + `test/run.js` | 模板 |
| 改 UI 像素规则（`px` → `vw`/`vh`） | `src/styles/base.less` + `test/run.js` | 原生 |

**跨层唯一通道**：字符串 JSON（native 返回）、argv 位置参数（JS 传参）、以及 `$falcon.on` 事件（如输入法回调）。没有共享内存或跨线程对象引用。

### 1.3 数据怎么"跨层"

一次「点卡片起播」的标准跨层路径：

```
点击网格卡片 (index.vue:459/534 → onPlayItem)
  → L3 onPlayItem (4330)：++gen、stopPoll、resetExtras、cc.on=false、mode='play'、play.state='loading'
  → L3 this.makeCtx(myGen) (3390-3406)：把 {client,mixinMemo,player,videoSettings,bandPx,cancelled,…}
       打成 ctx 交给服务层（**唯一依赖注入点**）
  → L2 openVideo(ctx, item) (play_session.js:567)
       ① resolveVideoUrl → client.fetchPlayurl / resolveLiveUrl
       ② await ensureProfile() → device_profile.js (env + getHardwareInfo() + storage 覆盖)
       ③ bandBox + playVideoRectsFor → 算出物理矩形 rects.physical
       ④ player.openSession(openArgs) → player.js:327
  → L2 player.js buildOpenArgs(259, 16参) + deviceArgs(298, 6参) + logicalW/H = 24 个位置参数
  → L1 jsapi_player2.c js_open：打包进队列投递 PB2_CMD_OPEN
  → L1 session.c do_open(4050+)：探测 use_wayland（Weston vs KMS），起 ffmpeg + Gst 管线
  → 回到 L3：startPoll(myGen) (6259) 每 1000ms 调 readStatus → parseNativeJson + num() 归一
       → 回写 play.state / play.positionMs / play.frames / play.useWayland
```

**两条铁律**：
1. `makeCtx`（`index.vue:3390-3406`）是 L3 暴露给 L2 的唯一依赖注入点。L2 绝不 import `.vue` 页面，否则 `node test/run.js`（377 条 Node 单测）立刻挂。
2. native 返回的所有数值/状态都有旧版缺字段或哨兵值（如 `videoStallMs = -1`）。L2 `play_session.js:readStatus`（871-989）统一经过 `num()` / `numSigned()` / `numLatency()` / `normalizeState()` 归一，页面只读 `readStatus` 的产出。

### 1.4 物理渲染约束：DRM overlay vs Wayland subsurface

1. **X6 Pro（DRM/KMS `use_wayland=0`）**：`/dev/dri/card0` 上 `Esmart0-win0` 是 Falcon UI，`Esmart1-win0`（plane 76，zpos 2）是视频平面。视频**绝对盖在 UI 之上**。因此：
   - 控件只能在左右两列（`.pleft` / `.pright`）；
   - `<video class="video-hole">` 只是 UI 挖洞占位，点击必须同时绑在 `.pvideo` 与 `.video-hole` 上（`index.vue:1004,1011`）；
   - 没有可靠浮层，所有覆盖面板与弹窗全走互斥 `v-if` 整栏/整页替换；
   - 沉浸占位（`.pside-clear` 279/1099）和直播右列（`.pright-fill` 1356）必须保持实色占位像素，否则 Falcon 不主动清屏会透出上一屏 fb 残留。
2. **X7 / Wayland 固件（`use_wayland=1`）**：`session.c:4086-4099` 获取到 Weston `wl_display` 与 `wl_surface` 后使用 `waylandsink` 子表面（Weston 已旋转面板，故 `g_w.rotate=0`）。UI 层画在视频之上，`index.vue:2702-2770` 据此开放了 `.dm-layer`（`dmUiVisible`）、`.cc-overlay`（`ccOverlayVisible`）和 `.poverlay-bar`（`popupBarVisible`），并通过 `overlayHoleLayout` 扣减下方叠加高度让出 UI 区域；同时支持双指捏合缩放/平移。
3. **关键兼容性差异**：DRM 隐藏平面用 `1×1`（`0×0` 会回退全屏），**Wayland 隐藏平面严禁 `1×1`**（必须保底 `>=32×32` 并移到 `(2000,2000)`，见 §7.4 与 §11.1）。

---

## 2. index.vue 分区地图

> 总行数：10750 行（`<template>` 1-1563，`<script>` 1565-10744，`<style>` 10746-10750）。

### 2.1 模板大块（`<template>` 1-1563 行）

| 行号 | 区块 | 职责 | 备注 |
|---|---|---|---|
| 4 | 根 `div` | `:class="holeVisible && !upd.visible && !ann.visible && !ticket.visible && !sponsorVisible ? 'page page-live' : 'page'"` | 四个整页弹窗任一打开时取消 `.page-live` 透明 |
| 7 | `<video ref="sysAudioBridge">` | 零尺寸系统播放器音频路由桥 | 调 `setAudioDeviceType(type, mac)` |
| 12 | **更新弹窗** `v-if="upd.visible"` | 整页替换 `.upd` | 自动检测 4 按钮（GitCode/GitHub 直连），手动 2 按钮 |
| 77 | **在线公告弹窗** `v-else-if="ann.visible && ..."` | `viewMode==='list'` 全部公告列表 / 详情分页 | 数据源 `dz56dz/BiliNext-Announcement` |
| 158 | **工单反馈弹窗** `v-else-if="ticket.visible"` | 填表卡片 `.tk-card`（机型/频率/问题描述*/步骤/预期/实际/连接设备） | 提交至 `dz56dz/BiliNext-Report` Issue |
| 224 | **赞助开发者弹窗** `v-else-if="sponsorVisible"` | `.sp-card` 展示裁剪后的纯白底微信赞赏二维码 `sponsor_qr.png` | `spQrPx` 动态按视口高算 |
| 243 | **正常页面容器** `.page-body` `v-else` | 包裹全部常态视图 | |
| 245 | **浏览态左导航轨** `.nx-rail` `v-if="mode==='browse'"` | 68px 磨砂轨：logo + `rcmd/hot/msg/mine/setting` + 私信红点 | `layout.js:NAV_WIDTH_NEXT=68` |
| 268 | **播放态左列** `.pleft` `v-if="mode==='play'"` | `.pside-clear` 沉浸占位(279) + 信息卡(283) + 控制条(326) + 三连(343) / 直播简化控制(358) | 含「系统播放」键(288) |
| 376 | **图文态左栏** `.nx-rail` `v-else-if="mode==='article'"` | 返回 + 评论开关 + 统计计数 | |
| 399 | **作者主页左栏** `.nx-rail` `v-if="mode==='space'"` | 返回 + 刷新 + 顶部跳转 | 与「我的」统一 Bento 风格 |
| 412 | **浏览内容区** `.nx-content` `v-if="mode==='browse'"` | 宽度 `contentNext` | 以下按 `tab` 分支： |
| 414 | ├ `tab==='rcmd'` | 顶部磨砂搜索栏 + `.nx-feedback-btn` 工单反馈(423) + 视频/图文/直播三分栏 + 4 列磨砂网格(459) + 搜索历史 | |
| 505 | ├ `tab==='hot'` | 热门头栏 + 工单反馈按钮(514) + 热门 4 列网格(534) | |
| 564 | ├ `tab==='msg'` | 私信双栏：会话列表 + 聊天流 + 输入发送（`message.js`） | |
| 639/750 | ├ `tab==='mine'` | 个人 Bento 页：资料/统计/退出确认(750) + 云端历史/动态/投稿 | 登录弹窗在 `qr` 视图 |
| 767 | ├ `tab==='setting'` | 左分类 `.nx-set-cats` + 右详情 `.nx-set-body`；分类顺序：**`app` 关于与更新(769)** → `theme`(773) → `video`(777) → `danmaku`(781) | **默认选中 `app`**；`app` 首条为赞助入口(790)，含检查更新(797)/公告(804)/自检(811)/登录态(818) |
| 944 | └ 扫码登录 `.qr-wrap` | 二维码矩阵居中 + 倒计时/刷新按钮 | `(tab==='mine' && mineView==='qr') \|\| tab==='qr'` |
| 983 | **播放态中列** `.pmid` `v-if="mode==='play'"` | `.pstage` 1003 → `.pvideo` 1004 → `<video class="video-hole">` 1011 / `.dm-layer` 1015 / `.cc-overlay` 1025 / `.poverlay-bar` 1028 / `.play-idle` 1060 / `.cc-bar` 1076 | |
| 1093 | **播放态右列** `.pright` `v-if="mode==='play' && !isLivePlay"` | `.pside-clear` 1099 / 互动面板 `interact.visible` 1109 / 收藏夹 `favOverlay` 1149 / 评论+分P+合集 1172（三独立 `v-if`） | 含回复点赞、展开简介(1250)、输入框(1285) |
| 1356 | **直播态右列占位** `.pright-fill` `v-else-if="isLivePlay"` | 补足右列底色防残留（沉浸态切换 `.pside-clear` 1355） | |
| 1359 | **图文正文与评论侧栏** | `.astage` 1359（雾灰阅读纸张）+ `.comments-col` 1398（`commentsOpen` 打开时并排 274px 评论栏） | |
| 1472 | **全屏独立弹幕层** `.dm-layer` | `v-if="dmUiVisible && ui.side"` 置于三列之后，铺满视口宽 | 依赖三列 `<video>` 把主 surface 清透 |
| 1484 | **作者主页内容区** `.nx-mine-wrap` `v-if="mode==='space'"` | 左栏资料/粉丝/关注 + 右栏动态/投稿/收藏列表 | |

### 2.2 `data()` 顶层字段（`2054-2363`）与实例字段（`created() 3253-3334`）

| 行号 | 字段 / 组 | 结构与用途 |
|---|---|---|
| 2061-2088 | 导航与列表状态 | `L`(layoutStyles), `tabs`, `searchTypes`, `tab:'rcmd'`, `mode:'browse'`, `rcmdItems`, `hotItems`, `searchType`, `searchResults{video,article,live}`, `keyword`, `searchHistory`, `loading`, `statusText`, `replyCtx`, `article`, `history` |
| 2089 | **`play`** | `idlePlay()` = `{ state, session, positionMs, frames, note, useWayland }` |
| 2094-2097 | 视图与缩放 | `ui:{chrome,frame,side}`, `videoScale:1`, `videoPanX:0`, `videoPanY:0` |
| 2099-2102 | 我的/登录 | `mineView:'info'`, `profile`, `profileStatus`, `qr` |
| 2104-2128 | 评论/简介/收藏 | `replies`, `replyPage`, `replyOpen`, `replyDetail`, `replyLikeBusy`, `replyLikeTip`, `descOpen`, `commentsOpen`, `favOverlay` |
| 2137-2166 | 选集/三连/画质 | `ep{tab,switching,note,pageIndex,pages,season}`, `act`, `favFolders`, `appVersion`, `seekDragMs`, `cinText`, `videoSettings` |
| 2170 | **`cc`** | 字幕全状态（`on,lan,keepOnSegment,tracks,cues,lanDoc,status,loading,posMs,cid,req,dead,chain`） |
| 2201 / 2224 | **`dm` / `liveDm`** | 弹幕模式/字号/分片缓存/`uiLanes`/`uiAreaH`；直播弹幕连接 `roomid/connId/connected/baseAt` |
| 2235 | **`interact`** | 互动视频全状态（`active,visible,bvid,graphVersion,edgeId,cid,choices,history,countdown,dismissed,…`） |
| 2274 / 2287 | **`upd` / `ann`** | 更新弹窗与在线公告弹窗状态（`ann.viewMode: 'list'|'detail'`） |
| 2297-2314 | **`ticket` / `sponsorVisible`** | 工单填表对象（含 `deviceModel,modelPicked,boardModel,osBuild,connectedDevice,description,steps,expected,actual,frequency,sending,status`）+ `sponsorVisible:false` |
| 2316-2356 | 主页 / 主题 / 设置 / 私信 | `mySpace`, `space`, `themeId:'pink'`, `frostId:'standard'`, `colorMode:'dark'`, **`settingsCat:'app'`**, `msgSessions/activeMsgKey/msgItems/msgDraft` |
| **实例字段** | `created()` `3253-3334` | `gen`, `_timers`, `_intervals`, `_poll`, `_ccClock`, `_ccAnchor`, `_tickPos/_tickFrames`, `_lastGoodPos`, `_rectDirty/_rectPendingReason/_rectKey`, `_tapAt/_tapT`, `_pinch*`, `_zoom*`, `_seekDebounceT/_seekNoteAt/_seekFrames0/_seekNoteTarget/_seekSawPending`, `_noFrameAt`, `_livePlayed/_liveReconnectLogged`, `_keepOn/_bgPaused/_bgClosed`, `imBusy` |

### 2.3 `computed` 与 `methods` 快速索引

- **关键 `computed`（`2364-3252`）**：
  - 弹窗/主题：`spQrSrc`(2369) / `spQrPx`(2372) / `themeObj`(2387) / `themeStyles`(2390) / `updHead`(2425) / `annCurrent`(2472)
  - 播放几何：`stateLabel`(2522) / `holeVisible`(2537) / `isLivePlay`(2592) / `ccHasTracks`(2601) / `ccActive`(2611) / `ccOwned`(2618) / `midW`(2637) / `bands`(2663) / `ccBarVisible`(2699) / `ccOverlayVisible`(2702) / `popupBarVisible`(2705) / `dmUiVisible`(2708) / `overlayHoleLayout`(2749) / `videoBoxStyle`(2817) / `videoHoleLayout`(2826) / `subtitleText`(2942) / `seekBarMax..seekHandlePx`(3108-3131)
  - 详情/分P：`hasDesc`(3148) / `epTabsVisible`(3170) / `epSeasonRows`(3217，一维扁平化)
- **`methods` 分组（`3335-10743`）**：
  - ① 基础设施：`stopPoll`(3346) / `startLoadingAnim`(3361空) / `startPlayFadeIn`(3368) / `makeCtx`(3390) / `loadLocal`(3423)
  - ② 浏览/搜索：`selectTab`(3607) / `loadTabOnce`(3683) / `onOpenInput`(3838) / `runSearch`(3864) / `setSearchType`(4006)
  - ③ 主题/私信：`onPickTheme`(4042) / `onPickFrost`(4046) / `ensureMsgLoaded`(4060) / `selectMsgSession`(4093) / `onComposeMsg`(4128) / `onSendMsg`(4148)
  - ④ 图文/分P/起播：`openArticle`(4198) / `switchEp`(4300) / `onPlayItem`(4330) / `resetExtras`(4498)
  - ⑤ CC/弹幕/直播弹幕：`onCcToggle`(4565) / `tickUiDm`(4804) / `startLiveDm`(4882) / `loadDmSegment`(4973) / `tickDm`(5032) / `loadCcCues`(5139) / `pullCcUntilGood`(5368)
  - ⑥ 几何/前后台：`bandPx`(5436) / `setSide`(5463) / `buildVideoRect`(5526) / `applyVideoGeometry`(5572) / `hideForBackground`(5696) / `reopenForForeground`(5723)
  - ⑦ 互动/自愈/主轮询：`initExtras`(5775) / `startInteractive`(5858) / `tryRecover`(6218) / `startPoll`(6259)
  - ⑧ 播放交互/缩放/Seek：`onTogglePlay`(6888) / `onVideoTap`(6935) / `onVideoTS/TM/TE`(7080-7182) / `onOpenInSystemPlayer`(7357) / `onSeekChange`(7698) / `seekTo`(7739) / `reopenAt`(7805)
  - ⑨ 评论/三连：`onComposeReply`(8017) / `onSendReply`(8083) / `toggleReplyLike`(7924) / `openReplyDetail`(7872) / `onToggleLike`(7494) / `onAddCoin`(7528) / `onFavPick`(7597)
  - ⑩ 作者主页/我的/设置：`onBack`(8224) / `openSpace`(8361) / `startQrLogin`(8665) / `onCyclePlayerMode`(9114) / `onCycleVideoQuality`(9121)
  - ⑪ 更新/公告/工单/赞助：`checkUpdate`(9160) / `autoCheckAnnouncement`(9238) / `onOpenAnnList`(9258) / `onOpenTicket`(9344) / `onTicketSend`(9453) / `onOpenSponsor`(9534)
  - ⑫ 生命周期与自检：`teardown`(9783) / `startKeepScreen`(9832) / `stopKeepScreen`(9847) / `onShow`(9854) / `onHide`(9888) / `onUnload`(9939) / `runAutotest`(10533)

---

## 3. 播放状态机与写入边界

### 3.1 对象形状（`index.vue:1941-1943`）

```js
function idlePlay() {
  return { state: 'idle', session: null, positionMs: 0, frames: 0, note: '', useWayland: false };
}
```

- `STATE_LABELS`（1945）：`idle:'' / loading:'取流中…' / playing:'播放中' / paused:'已暂停' / ended:'已播完' / error:'出错'`（`stateLabel` 2522 在 loading 返回 `'…'`）。
- **状态写入点**（唯一允许写 `play.state` 的文件是 `index.vue`，服务层只返回结果对象）：
  - `onPlayItem`(4381-4444)：先置 `loading` + 占位 `session` → 成功置 `playing`，失败置 `error`（`describePlayError(r)`）；
  - `onTogglePlay`(6888-6914)：仅在 `playing`/`paused` 时切换，完成后调 `syncChromeForState()`；
  - `tick` 末尾与结尾判据(6505, 6538, 6806-6846)：末尾判 `ended` 并 `stopPoll()`，否则跟随 native 的 `playing`/`paused`/`ended`；
  - `tryRecover`(6218-6258)：恢复流末尾判 `ended`，绝不在末尾做自愈 seek；
  - `reopenAt`(7805-7846) / `reopenForForeground`(5723-5774)：重开流后恢复 `playing`/`paused`；
  - `teardown`(9783-9826) / `onBack`(8224-8265)：`closeSession` + `idlePlay()`。
- **`holeVisible`（2537-2541）**：`mode==='play' && (playing || paused || ended)`。点播播完仍保留洞以停留在 kmssink/waylandsink 末帧；loading / error 时显示 `.play-idle` 纯文字提示（1060-1062）。

---

## 4. 定时器与主 tick 契约

| 定时器 | 周期 | 创建 | 清除 | 职责 |
|---|---|---|---|---|
| `_poll` | **1000ms** | `startPoll` 6853 | `stopPoll` 3346 | 读 `readStatus`、回写 `positionMs/frames/useWayland`、字幕锚点、全部看门狗、云端历史 15s 上报、状态跟随 |
| `_ccClock` | **250ms** | `startPoll` 6868 | `stopPoll` 3346 | 先调 `tickDm()`，再外推 `cc.posMs` |
| `_dmTimer` | 节拍刷新 | `startDmTimer` 4715 | `stopDmTimer` 4731 | Wayland 模式下调用 `tickUiDm()` 更新泳道位置 |
| `liveDm.pollTimer` | **250ms** | `startLiveDm` 4960 | `stopLiveDm` 4865 | 轮询 `libjsapi_livedm.so` 推送的直播弹幕包 |
| `_loadTimer` | **已停用** | `startLoadingAnim` 3361 (空函数) | `stopLoadingAnim` 3362 | v1.0.3 移除 120ms 跳点动画以消除加载重绘闪烁 |

### 4.1 `_poll` `tick` 内部顺序（契约不可调换，`6276-6847`）

1. 检查 `this.gen !== myGen`（过期立刻 `stopPoll()` 返回）
2. 保证 `stopLoadingAnim()`
3. `const st = await readStatus(this.makeCtx(myGen))` + 再次比 `gen`
4. 提前声明 `let seekWaiting = false`（6404，防止 TDZ 事故复发）
5. 位置毛刺过滤（6455-6466，`POS_GLITCH_MS=5000`）+ `posStalled` 判定 + 同步 `this.play.useWayland = !!st.useWayland` + 刷新 `_ccAnchor`（6484）
6. 互动视频题面窗口判定（6492-6502）
7. **流末尾判据 `isStreamEnded(st, durMs)`（6505，必须在所有看门狗之前！）**
8. **直播终止 `isLiveEnded` / 重连 `isLiveReconnecting`（6537-6552）**
9. 息屏门禁 `isScreenOff(st)` → 无首帧看门狗 `NO_FRAME_FAIL_MS=15000`（6579-6597）
10. A/V 卡死巡检 `STALL_SILENT_MS=8000`（6600-6630）与双链路僵尸看门狗 `HARD_STALL_MS=25000`（6633-6658），冷却 `60s`、每会话最多 `3` 次
11. `seek` 首帧判定 `_seekNoteAt > 0`（6671-6738）与 `NO_FRAME -> 加载中…`（6745-6758）
12. 回写 `play.positionMs`（6764，`!seekWaiting`）、状态跟随、15s 云端历史同步（6826）、`_rectDirty` 补发（6838）

---

## 5. `seek` 全链路（两层削峰 + 首帧判据）

1. **拖动期（`onSeekChanging` 7682）**：只更新 `seekDragMs` 用于时间预览，下发 0 次。
2. **松手排队（`onSeekChange` 7698）**：250ms 页面 debounce（`SEEK_DEBOUNCE_MS=250` 1973），清掉前一个 `_seekDebounceT` 再排 `seekTo(target)`。
3. **页面受理（`seekTo` 7739）**：若 `st === 'ended'` 改调 `reopenAt(targetMs)`（7805，因已 EOS 的管线不可再 seek）；否则钳制 `[0, dur-1000]`，写乐观位置、`note='定位中…'`、`_ccAnchor.frozen=true`、记录 `_seekFrames0 / _seekNoteAt / _seekNoteTarget / _seekSawPending=false`，调用 `play_session.seekTo`（812）→ `player.seek` 立即返回。
4. **原生覆盖式 debounce（`session.c:6590` `do_seek` 4591）**：worker 等最后一次 seek 满 `PB2_SEEK_DEBOUNCE_MS=250` 后重启 ffmpeg + 重建管线。
5. **首帧落地判定（`tick` 6683-6738 + `play_session.js:seekNoteDone` 1048）**：
   - 必须 **`Number(st.frames) > 0` 且 `seekNoteDone(...)`** 才清除 `_seekNoteAt` 并按 `st.positionMs` 解冻 `_ccAnchor` + 同步写 `this.cc.posMs`；
   - 超时预算：`SEEK_NOTE_TIMEOUT_MS=4000`（1974，页面兜底收起提示并按当前 `st.positionMs` 重锚）；
   - seek 窗口内 `subtitleText()`（2962）在读过 `this.cc.posMs` 后判 `_seekNoteAt > 0` 返回 `''`，绝不动 `ccActive`。

---

## 6. CC 字幕与弹幕链路

### 6.1 CC 字幕
- **拉轨**：`initExtras`(5775) → `fetchPlayerV2Tracks`(`player_v2.js`) → `rankSubtitleTracks`(`subtitle.js:47` 按语言硬过滤) → `loadCcCues`(5139) 并发取流 + `subtitleFit` / `subtitleKeywordFit` 双打分 → 连续失败则 `pullCcUntilGood`(5368) 最多试 `CC_ROUND_MAX=3` 轮，且已有当前 `cid` 的合格字幕时（`ccHaveGoodCues()` 5134）禁止后续空轮覆盖；全不合格置 `cc.dead=true` 隐藏字幕键。
- **渲染差异**：`bands()`(2663) 当前传 `cc: false`，常规不扣减底层视频高度；字幕由 `ccOverlayVisible`(2702) 渲染在 `.cc-overlay`（高 `20px`）上（保留 `.cc-bar` `ccBarVisible` 兼容逻辑）。`subtitleText`(2942-2967) 必须在判断 `this._seekNoteAt > 0` **之前** 读取 `this.cc.posMs` 以确保 Vue computed 正确采集依赖，取句时加 `CC_LEAD_MS=260`。

### 6.2 点播弹幕 & 直播实时弹幕
- **点播**：`loadDmSegment`(4973) 按 6 分钟分片拉 protobuf 弹幕 → `dmUiVisible`（2708，`useWayland=true`）走 UI 泳道 `tickUiDm`(4804) 渲染在 `.dm-layer`（普通态 1015 / 全屏态 1472）；KMS 模式（`useWayland=false`）走 `player.dmFeed / dmMode / dmClear` 交由 native `dm_overlay.c` 烧进 NV12 帧。
- **直播**：`startLiveDm`(4882) 调 `fetchDanmuInfo` + `libjsapi_livedm.so`（`connect/poll/state/disconnect`）长连接 2243 端口收包，每 250ms 通过 `parseLiveDanmuPacket` 写入 `dm.list`。

---

## 7. 网络模块：B 站接口、GitCode 更新/公告/工单、赞助与输入法避让

### 7.1 B 站唯一出口（`services/bili/client.js`）
- GET 走 `jsapi.http`，WBI `navRequest` 三趟短退避 + 双栈兜底（`jsapi.http → libcurl → jsapi.http`）。
- **Form POST 必须走 `libjsapi_httpjson.so`**（`client.js` `postForm` 内部统一补 `BILI_API`），因 `jsapi.http` 会二次 JSON 序列化。
- 已接入模块：评论主楼与子楼分页（`reply.js`，**v1.0.x 已接入评论点赞 `toggleReplyLike` 7924**）、点赞/投币/收藏（`action.js`）、作者主页与云端历史（`space.js`，tick 每 15s 自动上报一次 `HISTORY_REPORT_INTERVAL_MS`）、私信会话与发送（`message.js`）。
- **图片域名归一（`services/imgurl.js`）**：设备端 `i0/i1/i2.hdslb.com` 解析异常，须过 `normalizeImageUrl()` 转 `archive.biliimg.com`。

### 7.2 双源更新（`services/updater.js`）
- `APP_VERSION = '1.0.4'`（须与 `package.json` 严格一致，单测断言）。
- 检测顺序 `SOURCES`（49-64）：**GitCode 主源**（`https://api.gitcode.com/api/v5/repos/dz56dz/BiliNext/releases/latest`）→ **GitHub 备源**（`https://api.github.com/repos/56dz/BiliNext/releases/latest`）。
- 仅使用 `/releases/latest` 并过滤 `release_status === 'pre'`，绝不提示 prerelease / draft；资产固定匹配 `BiliNext.amr`，支持自动/手动检测、`extractFilePath`、`downloadFileToDisk` 与 `installAmr`。

### 7.3 在线公告 & 工单反馈 & 赞助二维码
1. **在线公告（`services/announcement.js`）**：拉取 `dz56dz/BiliNext-Announcement` Git Tree（`系统公告/*.md` 全部 + `普通公告/*.md` 最新一条），以 `<path>@<sha>` 为 ID 持久化已忽略列表；设置 → 关于与更新 → 「公告列表」调 `fetchAllAnnouncements()` 展示全部历史公告。
2. **工单反馈（`services/feedback.js` + `index.vue:9344-9532`）**：
   - 入口：首页/热门顶部搜索栏右侧「工单反馈」按钮（`423`/`514`），弹出整页填表弹窗 `.tk-card`（`158`）；
   - 打开 `onOpenTicket()` 时先用 `buildProfile` 猜机型，再异步调 `player.getHardwareInfo()` + `player.getConnectedBluetoothMac()` 自动回填型号/主板/内核与蓝牙状态（用户手动点切换 `modelPicked` 后优先保留用户选择）；
   - 提交 `submitFeedback()`：收集最近 30 分钟 `getRecentLogs(FEEDBACK_LOG_WINDOW_MS)` 与 `player.logTail(8192)`（`filterNativeLogWindow` 仅保留末尾 `1800s`），统一经 `sanitizeLogText()` 脱敏 `SESSDATA/bili_jct/DedeUserID/Cookie/access_token/FEEDBACK_TOKEN`，向 `https://api.gitcode.com/api/v5/repos/dz56dz/issues`（`FEEDBACK_OWNER='dz56dz'`，body 传 `repo='BiliNext-Report'`）POST 创建 Issue。
   - **注意**：`src/services/feedback.js:32` 中的 `FEEDBACK_TOKEN` 是仅含 `BiliNext-Report` Issue 推送权限的专用 token，**不可打印进日志，也不可随意删除**。
3. **赞助开发者（`index.vue:224-240, 790, 9534-9540`）**：
   - 「设置 → 关于与更新」第一项为「赞助开发者，赞赏页能留言提需求」，点击打开 `sponsorVisible` 整页弹窗，展示预裁剪好的纯白底居中微信赞赏码 [sponsor_qr.png](file:///d:/Users/Daniel/code/antigravity/hassui/x6pro/BiliNext/src/assets/sponsor_qr.png)（467×467）；样式 `.sp-qr-box` 内边距已按规范使用 `0.625vw / 2.2556vh`（禁用非 `1px` 的 `px`）。

### 7.4 发表评论与键盘避让（DRM vs Wayland）

- 播放态点输入框走 `onComposeReply`(8017)：设 `this.imBusy = true` 压住系统输入法拉起时的 `onHide` 误触发 `teardown`；调用 `player.setVideoRect(0, 0, 1, 1)` 隐藏视频，结束后在 `finally` 恢复 `phys` 矩形。
- **native 侧分流（`session.c:6106-6135`）**：
  - `use_wayland == 0`（DRM/KMS）：设 `<0,0,1,1>`（绝对不能 `0×0`，kmssink 会回退全屏盖死键盘）；恢复时因 `render-rectangle` 只读且是单向棘轮（只能缩不能放），native 触发原地 seek 重建，暂停态须先设属性再脉冲 `PLAYING` 200ms。
  - `use_wayland == 1`（Wayland）：**严禁 `1×1`**（`gstwaylandsink` 会算出 `res.h=0` 引发 Weston 致命协议错误卡死设备），改为保持合法尺寸（`>=32×32`）并将 subsurface 移至 `(2000, 2000)`，关闭键盘时移回原位，**无需重建管线**。

---

## 8. 播放几何与多机型参数

- **核心纯逻辑**：`device_profile.js` + `layout.js` + `play_chrome.js`。
- **机型预设（`device_profile.js:67-130`）**：

| 机型名 | 分辨率 (`cfg`) | `planeId` | `swScale` | `panelXOffset` | `barOverlay` | 识别正则关键词 |
|---|---|---|---|---|---|---|
| `x6p` (默认兜底) | 960×266 | `76` (固定) | `0` | `107` | `false` | `YDPX6 / X6 Pro / X6 / Melon` |
| `x7p` | 936×280 | `-1` (自动) | `2` | `0` | `true` | `YDPX7 Pro / YDPX7P / X7 Pro / YDPY02 / RK3562_Y02 / Y02` |
| `x7` | 960×266 | `-1` (自动) | `2` | `107` (居中算) | `true` | `YDPX7(?! Pro\|P) / X7 / YDPY01 / Y01 / Orange` |
| `p5` | 960×266 | `-1` (自动) | `0` | `107` (居中算) | `true` | `YDPP5 / P5 / Almond` |

- **env 可信门限**：`$falcon.env` 常误报物理面板尺寸 `480×960`，仅当 `envW >= 600 && envW / envH >= 2.2` 时才采信；当 `env.model` 为空或 `"HaaS UI"` 且无 `bili_device_profile` 手动覆盖时，`ensureProfile()` 异步读取 `player.getHardwareInfo()`（读取 `/proc/device-tree/model` 与 `/etc/os-release`）防止 X7 固件回落成 X6 Pro。
- **几何下发闸门 `applyVideoGeometry(reason)`（`index.vue:5572-5648`）**：
  1. 只允许 `'cc'` / `'side-on'` / `'side-off'` / `'zoom'` 四种 tag；
  2. 仅在 `playing` / `paused` 态直接下发，否则记 `_rectDirty` 等 `tick` 补发；
  3. 比较 `_rectKey` 同值短路；
  4. **前后台切换（`hideForBackground` 5696 / `reopenForForeground` 5723）**：点播退后台直接 `closeSession` + 记录 `_bgPosMs`，回前台用 `reopenSession` 重建，彻底避免运行期改 caps 导致画面压扁（直播与取流中保持不关）。

---

## 9. 构建、原生编译、测试与部署

### 9.1 命令速查（在 `BiliNext/` 目录执行）

| 目的 | 命令 / 注意事项 | 备注 |
|---|---|---|
| **单测** | `node test/run.js`（可用系统 Node 24） | **377 条用例**（含 QR/布局/机型/工单/设置/字幕/状态机/less `px` 合规） |
| **AMR 构建** | 先删 `.falcon_`：`Remove-Item -Recurse -Force .falcon_`<br>再用 **Node 18** 执行：`..\env\node18\node-v18.20.8-win-x64\node.exe ..\env\node_modules\aiot-vue-cli\src\cli.js -q -p` | 系统 Node 22+ 会报 `No such module: http_parser`；Windows 不先删 `.falcon_` 会遇到 `EPERM rmdir`；需同步把 `8002026120800001.<ver>.amr` 复制为 `BiliNext.amr` |
| **交叉编译 native** | `powershell -NoProfile -ExecutionPolicy Bypass -File native/build.ps1` | 依赖 `../env/pyzig/ziglang/zig.exe` 或 `$env:ZIG_EXE`，目标 `aarch64-linux-gnu.2.17`，带 `-DPENBILI_KMS_ONLY=1` |
| **ELF 自检** | `python tools/inspect_elf.py libs/libjsapi_player2.so --target aarch64` | 校验 `ELF64` / `aarch64(183)` / `custom_init_jsapis` / 无 `GLIBC_2.28+` |
| **真机部署** | `powershell -NoProfile -ExecutionPolicy Bypass -File tools/deploy.ps1 [-Autotest]` | adb 默认找 `../env/adb/adb.exe`，`appid='8002026120800001'`，7 步含备份还原 `preferences.json` |
| **日志抓取** | `adb shell "grep -a '\[bili\]' /userdata/applog/DictPen_*.log \| tail -n 200"` | **必须加 `-a`**，日志含二进制；只有 `console.warn` (`logWarn`) 落盘；native 日志在 `/tmp/pb2.log` |
| **视频平面核查** | `adb shell "grep -a 'Esmart1-win0' -A9 /sys/kernel/debug/dri/0/summary"` | X6 Pro 检查 KMS 平面位置与尺寸 |

### 9.2 原生产物与多 SKU 目录（`native/build.ps1:128-139`）

`aarch64` 构建产出 4 个 `.so` 写入 `libs/`，并同步复制到以下 5 个硬件子目录以兼容不同字典笔 SKU 包加载规则：
`arm64`、`arm64-y01`、`arm64-y01_1`、`arm64-y02`、`arm64-y02_1`（共 24 个 `.so` 打包进 AMR）。
1. `libjsapi_player2.so`（主播放器：in-process GStreamer + KMS/Wayland + Cairo/FreeType 弹幕烧帧）
2. `libjsapi_player.so`（旧回退，15 参兼容）
3. `libjsapi_httpjson.so`（libcurl 原始 form POST + 二进制 GET）
4. `libjsapi_livedm.so`（zlib 解压 + TCP 长连接直播弹幕）

### 9.3 触摸坐标换算（无 `input tap`，用 `send_event`）

X6 Pro 物理面板 480×960 竖屏、`panelXOffset = 107` 时：逻辑坐标 `(SX, SY)` → 物理触摸坐标 `ABS_X = 107 + SY`、`ABS_Y = 960 - SX`（注意 `tools/tap.sh` 旧公式未含 107 偏移，仅适用于旧全屏/无偏移估算；真实点按需按 `panelXOffset` 换算）。

### 9.4 双仓发布规范

- **GitHub 主仓库**：`https://github.com/56dz/BiliNext.git`（认证 token 在 `../env/AccessToken/github.txt`，绝不打印或提交）
- **GitCode 镜像仓库**：`https://gitcode.com/dz56dz/BiliNext.git`（认证 token 在 `../env/AccessToken/gitcode.txt`，绝不打印或提交）
- 发布正式版时打轻量/附注 tag `v<ver>`，同步推送 `main` 与 tag 至双端，并在 GitHub 与 GitCode 的 Release 页面上传**同名资产 `BiliNext.amr`**（`updater.js:ASSET_NAME = 'BiliNext.amr'`，GitCode 需先 GET `upload_url` 再带返回的 `headers` PUT 上传）。

---

## 10. Falcon UI 方言坑清单（写代码前必核）

1. **必须有 `<style lang="less" scoped>` 且首行 `@import "base.less"`**：否则整份样式不进 bundle，页面全黑（`base.less:14`）。
2. **`scoped` 实际全局合并**：必须带业务前缀（`nx-` / `tk-` / `sp-` / `ann-` / `upd-` / `p*`）。
3. **只支持单类名选择器**：禁止 `.a .b`、`.a.b`、属性选择器。
4. **单位铁律**：除 `1px` 细边框及明确白名单（KMS 物理对齐、QR 点阵、`0px`）外，`.tk-*`/`.sp-*` 等常规 UI 样式必须用 **`vw` / `vh`**（X6 基准 `1vw = 9.6px`、`1vh = 2.66px`），`test/run.js` 含专项扫描校验。
5. **字体/布局**：`<text>` 内**绝不能含换行符**（否则整块不渲染）；`flex: 1` 无效，必须写 `flex-grow: 1; flex-shrink: 1; flex-basis: 0`；默认主轴 `column`，横向显式写 `flex-direction: row`。
6. **无 `position:absolute` / `z-index`**：弹窗整页替换，侧栏覆层（互动/收藏夹/评论详情）用整栏互斥 `v-if` 替换。
7. **跨标签 `v-else-if`/`v-else` 链不稳**：互斥分支尽量用完整独立 `v-if` 守卫（`index.vue:1104-1172`）。
8. **`this.$set` 不触发重渲染**：修改数组/对象属性必须整体浅拷贝替换（如 `this.ticket = Object.assign({}, this.ticket, patch)`）。
9. **文案与 class 别写进 `methods`**：模板无括号绑定只能放 `data()`/`computed`，否则渲染出 `function bound xxx`。
10. **computed 早退会漏采依赖**：`subtitleText()` 等 computed 在任何条件 return 前必须先读取响应式字段（如 `const ccPos = this.cc.posMs;`），否则非响应式开关变化后 UI 永久卡死为空（§11.2）。
11. **`lines` 是创建期属性**：折叠/展开切换必须用**两个独立 `<text>` 节点 + 不同 `:key`**，只改 `:class` 撤不掉 `lines: 4`（`index.vue:1250`）。
12. **列表嵌套 & scroller**：`template v-for` 内嵌 `v-for` 只渲染第一组，必须扁平化成一维数组（如 `epSeasonRows` 3217）；`scroller` 网格末行须留余量防换行溢出。
13. **图标禁用字体、UI 禁用 emoji**：全仓严禁 emoji / 几何符号，统一使用 `src/assets/icons/*.png` + `<image>`。
14. **生命周期不可靠 & 寄存器清场**：`onHide`/`onUnload` 未必稳定回调，资源登记入 `_timers`/`_intervals` 并由 `BasePage.release()`（`base-page.js:51`）与 `teardown` 兜底；系统输入法期间置 `imBusy=true` 防 `onHide` 误杀。

---

## 11. 已知修复记录、取舍与常见事故

### 11.1 近期重要修复（v1.0.0 → v1.0.4）

1. **v1.0.4 评论输入整机卡死（`dc2cd7c`, `session.c:6106-6135`）**：Wayland 模式下输入评论调 `setVideoRect(0,0,1,1)` 触发 `gstwaylandsink` 将非正方形视频缩放成 `res.h=0` → `wp_viewport_set_destination(1,0)` 导致 Weston 致命协议错误打死宿主进程。改为 Wayland 下保留 `>=32×32` 并移至 `(2000,2000)`。
2. **v1.0.4 原生硬件型号探测与样式修复（`caaca7e`, `device_profile.js:527-535`）**：部分固件 `$falcon.env.deviceModel` 只报 `"HaaS UI"`，在 `ensureProfile()` 接入 `player.getHardwareInfo()` 并修正 bare `X7`/`Orange`/`YDPY01` 正则防误判为 X7 Pro 或回落 X6 Pro；`.sp-qr-box` 内边距改为 `0.625vw / 2.2556vh`。
3. **v1.0.2–1.0.4 产品演进**：双源更新切换 GitCode 为主、新增 `dz56dz/BiliNext-Announcement` 在线公告与全部公告列表、新增 `dz56dz/BiliNext-Report` 表格式工单（自动附带近 30 分钟脱敏日志）、设置页重排「关于与更新」置顶并首行接入微信赞赏码、v1.0.3 移除加载态 120ms 跳点动画。

### 11.2 历史结构性事故（改代码最易踩回的坑）

| 事故 | 根因 | 当前防线 |
|---|---|---|
| **tick TDZ 四症状同源** | `tick` 开头读取函数末尾才 `let` 声明的 `seekWaiting` → 抛 ReferenceError | `let seekWaiting = false` 置于 `tick` 头部 `6404`，外层包 reject 兜底 |
| **computed 漏采依赖** | `subtitleText` 在读 `this.cc.posMs` 前按 `_seekNoteAt` 早退 | 先读 `const ccPos = this.cc.posMs` 再判门 `2961-2962` |
| **seek 首帧伪完成 / 位置毛刺** | `pb2_probe_reset()` 清零 frames 后被 `nearTarget` 提前放行；`teardown` 瞬间 positionMs 报 `0` | 强要求 `Number(st.frames) > 0 && seekNoteDone(...)`；`POS_GLITCH_MS=5000` 滤掉归零毛刺 |
| **矩形 key 残留** | 新会话未清 `_rectKey` 导致字幕开关短路 | `onPlayItem`（4435）与 `teardown`（9797）必清 `_rectKey` |
| **流末尾死循环** | 源退出但未发 EOS 时看门狗判定卡死 → 原地 seek → 循环黑闪 | `isStreamEnded`（6505）与 `isLiveEnded`（6538）必须在看门狗之前 |
| **Wayland 1×1 卡死 / KMS 0×0 全屏** | kmssink 把 0×0 当全屏；waylandsink 把 1×1 算出 h=0 触发 Weston 协议死锁 | `session.c:6102-6135` 分端保护（KMS≥1×1，Wayland 移屏外保≥32×32） |
| **native `-copyts` + `-t` 无输出** | ffmpeg 4.4.1 按原始时间戳截断导致第 3 次 seek 吐 0 包 | `-t` 传入 `durationMs + 5s`；单 FIFO + 单 demuxer |

---

## 12. 改代码前检查表与文件清单

### 12.1 每次改完自检 5 问

1. 新增/修改的 `setInterval` / `setTimeout` 是否全部登记进 `_intervals` / `_timers`（或在 `teardown` 清理）？
2. 所有异步回调回到 `index.vue` 是否第一时间校验 `this.gen !== myGen`？
3. 是否遵守 Falcon 方言（`<text>` 无换行、无 `flex:1`、无 `position:absolute`/`z-index`、无 `px` 宽高字号、无 emoji）？
4. 若修改了 `bands` / `overlayHoleLayout` / `buildVideoRect` / `openVideo` 之一，UI 洞与 native 矩形是否仍然逐像素同源？
5. 若修改了版本、样式或服务层逻辑，`node test/run.js`（377 条单测）及 Windows AMR 打包 / `inspect_elf.py` 是否全通过？

### 12.2 核心文件清单（当前行数，v1.0.4）

| 文件 | 行数 | 说明 |
|---|---|---|
| `src/pages/index/index.vue` | 10750 | 全部主 UI、状态机、轮询调度与探针 |
| `src/pages/diag/diag.vue` | 804 | 独立播放自检与 native `/tmp/pb2.log` 查看页 |
| `src/styles/base.less` | 4581 | 全局合并样式（按 `vw`/`vh` + 磨砂主题） |
| `src/services/play_session.js` | 1296 | 播放会话生命周期、状态归一与 seek 判据 |
| `src/services/play_chrome.js` | 686 | 分带几何、seekbar 与双指缩放纯函数 |
| `src/services/device_profile.js` | 557 | X6P/X7P/X7/P5 预设、`getHardwareInfo` 探测与物理矩形换算 |
| `src/services/layout.js` | 325 | 按设备视口计算全部物理像素布局样式 |
| `src/services/player.js` | 599 | `player2`/`player` 双实现切换、硬件信息、系统播放器桥接 |
| `src/services/updater.js` | 539 | GitCode 主 / GitHub 备版本检查、下载与 AMR 安装 |
| `src/services/feedback.js` | 345 | 工单填表、30 分钟日志窗口裁剪脱敏与 GitCode Issue 推送 |
| `src/services/announcement.js` | 308 | GitCode 在线公告（系统/普通分类）拉取与去重 |
| `src/services/theme.js` | 230 | 6 套配色 + 3 档 OLED 磨砂预设 |
| `src/services/video_settings.js` | 252 | 内置/系统内核开关、点播与直播画质阶梯 |
| `src/services/bili/client.js` | 396 | B 站 HTTP 唯一出口（WBI 签名 + Cookie + 双栈重试） |
| `src/services/bili/danmaku.js` | 723 | 点播弹幕 protobuf 解析、UI 泳道排版与 native 喂入 |
| `src/services/bili/subtitle.js` | 375 | 字幕候选筛选、时长/关键词双打分与二分检索 |
| `src/services/bili/space.js` | 507 | 作者主页、云端历史同步与动态 Feed |
| `src/services/bili/message.js` | 344 | B 站私信会话、未读数与发送 |
| `src/services/bili/interactive.js` | 487 | 互动视频剧情图、变量与选项状态机 |
| `src/services/bili/reply.js` | 223 | 主楼/子楼评论拉取、发表与点赞 |
| `src/services/bili/action.js` | 197 | 点赞/投币/收藏与收藏夹列表 |
| `src/services/bili/live_danmaku.js` | 186 | 直播弹幕配置与 `libjsapi_livedm` 数据解析 |
| `src/services/screen.js` | 889 | 坐标变换与屏幕保活 |
| `native/csrc/session/session.c` | 6929 | GStreamer 管线、DRM/Wayland 后端切换与 seek 核心 |
| `native/csrc/jsapi_player2.c` | 1259 | `player2` QuickJS 导出、`info()` 硬件读取、`btStatus()` 等 |
| `native/csrc/video/dm_overlay.c` | 1783 | DRM 下 Cairo/FreeType NV12 弹幕帧烧录 |
| `native/csrc/livedm.c` | 597 | `libjsapi_livedm.so` 直播弹幕长连接模块 |
| `test/run.js` | 8050 | Node 单元测试总入口（377 条用例） |

---

## 13. 一句话总结

**BiliNext 的工程本质是在受限的 QuickJS/Weex 运行时上同时驾驭 DRM/KMS 与 Wayland 两套视频渲染平面**：
X6 Pro 走 `kmssink`（视频平面在 UI 之上，靠让出 UI 像素、帧内烧录弹幕、1×1 避让键盘）；X7/Wayland 固件走 `waylandsink`（UI 可叠加在视频上方支持 UI 弹幕、顶部控制条与缩放，避让键盘则只能移到屏外绝不可缩到 1×1）。
在此之上叠加 **GitCode 主导的更新/公告/工单生态** 与 **多机型 `device_profile + layout` 运行时自适应**，以及三条工程底线：**任何异步先比 `gen`、任何 native 读数先过 `num()`、任何几何变化必经 `applyVideoGeometry` 与双端一致性核验。**
