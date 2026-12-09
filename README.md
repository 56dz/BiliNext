# BiliNext

面向网易有道词典笔（**X6 Pro / X7 Pro / X7 / P5**，RK3562，aarch64）的新一代 B 站第三方客户端，运行于有道 **Falcon 小程序框架**（Vue 2 + QuickJS + Native C++ GStreamer/MPP/DRM 播放器）。

![version](https://img.shields.io/badge/version-1.0.2-FB7299)
![platform](https://img.shields.io/badge/platform-Youdao%20X6%20Pro%20%7C%20X7%20Pro%20%7C%20X7%20%7C%20P5-blue)
![license](https://img.shields.io/badge/license-GPL--3.0-green)

仓库地址：[GitHub (56dz/BiliNext)](https://github.com/56dz/BiliNext) · [GitCode (dz56dz/BiliNext)](https://gitcode.com/dz56dz/BiliNext)

---

## 真机截图

> 以下截图均来自 **网易有道词典笔 X6 Pro** 真机实拍（`miniapp_cli capture`）：

| 首页推荐 | 热门榜单 |
| :---: | :---: |
| ![首页推荐](docs/screenshots/home.png) | ![热门榜单](docs/screenshots/hot.png) |

| 影院播放页（中间为硬件视频平面） | 外观与主题设置 |
| :---: | :---: |
| ![影院播放页](docs/screenshots/play.png) | ![外观与主题设置](docs/screenshots/settings.png) |

---

## 项目简介

在 `960×266`（X6 Pro / X7 / P5）或 `936×280`（X7 Pro）这类超宽扁屏幕、1GB 内存、4 核 Cortex-A35 的嵌入式词典笔上，不仅要能稳定硬解 B 站 DASH 音视频分离流，还要让信息密度、触控交互和视觉观感足够舒适。

**BiliNext** 基于 PenBili 的播放器与 B 站协议底座进一步演进，重构了全局 UI 体系与交互细节：
- **纯黑 OLED 磨砂玻璃视觉**：采用 `#000000` 纯黑 OLED 基底与 `#0B0D12` 影院纯黑播放态，搭配 3 档磨砂玻璃质感浓度与 6 套主题强调色，零 GPU 模糊开销，省电且高对比度。
- **多机型自适应弹性栅格**：放弃固定死画布缩放，依据设备实际视口动态计算网格列数与卡片尺寸，消除不同分辨率设备下的黑边与右侧留白。
- **统一 Bento 个人与作者空间**：将「我的」与「UP 主主页」统一为双栏 Bento 卡片布局，左侧展示头像、统计数据、个人简介与关注操作，右侧支持 **动态 / 最新发布 / 最多收藏 / 观看历史** 切换与滑动自动加载。
- **应用内检测更新与一键安装**：支持 **GitCode（主源直连）+ GitHub（备源）** 双平台自动/手动版本检测，下载 `.amr` 安装包后直接调用系统安装器完成应用内更新。

---

## 核心特性

### 1. 外观与主题系统（`src/services/theme.js`）
- **纯黑 OLED + 影院纯黑播放态**：首页与导航采用通透磨砂暗色层级，播放页与图文评论采用纯黑无边框沉浸分割，兼顾护眼与信息可读性。
- **6 套主题强调色**：樱花粉（`#FB7299`，默认）、极光蓝（`#38BDF8`）、星云紫（`#A78BFA`）、薄荷青（`#34D399`）、琥珀金（`#F59E0B`）、月光银（`#CBD5E1`）。
- **3 档质感浓度**：轻雾 / 标准 / 深邃，动态调节卡片、侧边栏与控制栏的背景层次与 1px 高光描边。
- **自适应矢量图标管线（`tools/make_next_icons.py`）**：通过 8x 超采样 SVG 光栅化脚本生成应用图标及应用内导航、点赞、投币、收藏与返回图标。

### 2. 多机型自适应布局（`src/services/layout.js`、`src/services/device_profile.js`）
- 启动时根据设备运行时参数匹配视口尺寸（支持 X6 Pro / X7 Pro / X7 / P5），1:1 物理像素映射，无强制缩放模糊。
- 视频卡片网格按可用内容宽度自动计算列数与卡片宽高（兼容 `960×266`、`936×280` 等横屏机型），图文搜索采用双列杂志卡片与居中纸张阅读体验。

### 3. 完整 B 站浏览与互动体验（`src/services/bili/`）
- **首页与发现**：推荐流、热门榜、顶部集成搜索（视频 / 图文专栏 / 直播）与一键刷新、滑动自动加载更多并记忆滚动位置。
- **播放与直播**：
  - GStreamer + Rockchip MPP 硬解 + DRM/KMS 硬件平面直出，支持 DASH 音视频分离流、多清晰度切换、弹幕、CC/AI 字幕、分 P 与合集、互动视频分支跳转、直播拉流与实时弹幕。
  - 播放页支持全屏手势缩放、自动隐藏底部进度条，以及评论区与楼中楼详情查看、点赞/投币/收藏/关注。
- **个人与作者空间**：
  - B 站扫码登录（自动保留登录态），支持云端观看历史、离线缓存与收藏管理。
  - 作者主页与「我的」页面统一为双栏 Bento 布局，支持动态、最新发布与最多收藏切换。
- **私信与更新**：支持查看和发送 B 站私信会话；支持应用内检查更新与一键下载安装。

---

## 目录结构

```text
BiliNext/
├── src/
│   ├── app.js                 # 小程序入口与设备视口初始化
│   ├── pages/index/           # 主单页应用（浏览 / 搜索 / 播放 / 空间 / 设置）
│   ├── services/
│   │   ├── bili/              # B 站 API 客户端（登录、推荐、搜索、播放、动态、评论、私信等）
│   │   ├── theme.js           # 深色 OLED、主题色与质感配置
│   │   ├── updater.js         # GitCode / GitHub 双源检测与应用内更新
│   │   ├── layout.js          # 视口自适应弹性网格与分栏几何计算
│   │   ├── player.js          # 播放控制与状态管理
│   │   ├── play_session.js    # 播放会话、缓冲门控与起播调度
│   │   ├── play_chrome.js     # 播放页控件显隐与进度条交互
│   │   └── device_profile.js  # X6 Pro / X7 Pro / X7 / P5 运行时设备探测
│   └── styles/                # LESS 样式（var.less / base.less）
├── native/                    # Native C++ JSAPI（GStreamer + MPP + DRM/KMS 渲染）
├── tools/                     # 图标生成（make_next_icons.py）、打包与部署脚本
├── svg/                       # 原始 SVG 矢量图标资源
├── test/                      # Node 单元测试套件（test/run.js）
├── docs/                      # 硬件适配、播放器调试与架构文档
├── package.json
└── README.md
```

---

## 开发、构建与测试

### 运行单元测试

测试套件运行在纯 Node 环境下，覆盖主题切换、动态解析、B 站接口解析、弹性布局公式与页面模板约束：

```bash
npm test
```

### 构建 `.amr` 安装包

Falcon 打包工具链（`aiot-vue-cli`）依赖 **Node 18**：

```bash
npm run build
```

构建完成后会在项目根目录生成 `<appid>.<version>.amr`（可重命名为 `BiliNext.amr` 用于分发或安装）。

### 设备安装与调试

通过 `adb` 连接有道词典笔后，可使用 `tools/deploy.ps1` 或设备端 `miniapp_cli` 进行推送、安装与启动调试；多机型屏幕与行为验证也可配合 `dictpen-vm` 进行测试。

---

## 已知限制

- **硬件平面截图**：视频播放画面走 DRM/KMS 硬件平面直出，常规画布层截图（`miniapp_cli capture`）中视频区域为透明/黑色，属硬件合成机制正常现象。
- **接口与清晰度**：未登录状态下服务端最高仅下发 480P 流且部分字幕/互动进度依赖登录态（`SESSDATA`）。
- **无倍速播放**：受限于当前设备端硬解与音画同步管线，暂未开放倍速播放。

---

## 致谢

- [SocialSisterYi/bilibili-API-collect](https://github.com/SocialSisterYi/bilibili-API-collect) 及其社区文档：提供了详尽的 B 站接口字段参考。
- **PenBili** 与 [@dpdpdpings](https://github.com/dpdpdpings)：完成了词典笔 X6 Pro / X7 Pro 的硬解播放链路、设备探测与早期核心框架适配，详见 [`docs/x7pro-adaptation.md`](docs/x7pro-adaptation.md)。
- 网易有道 Falcon 小程序运行时与 `falcon-ui` 组件库。

---

## 免责声明

- 本项目仅供个人学习与技术研究使用，与哔哩哔哩、网易有道均无任何关联，相关商标与品牌标识归各自权利人所有。
- `native/iot-miniapp-sdk/include` 与 `native/stubs*/` 下的官方 SDK 头文件及系统运行时库副本版权归各自原权利人所有，不适用本仓库 GPL-3.0 协议，详见 [`THIRD-PARTY-NOTICES.md`](THIRD-PARTY-NOTICES.md)。
- 使用本软件时请遵守相关平台用户协议，账号安全与使用风险由使用者自行承担。

## 许可证与衍生项目约定

本项目采用 [GPL-3.0](LICENSE) 开源协议发布：
- 基于本项目进行二次开发、修改或分发时，须遵守 **GPL-3.0** 协议条款：以相同协议开源衍生代码、保留原有版权与许可声明，并明确标明修改内容及项目出处（[GitHub](https://github.com/56dz/BiliNext) / [GitCode](https://gitcode.com/dz56dz/BiliNext)）。
- **作者特别请求（品牌与图标规范）**：恳请所有基于 **BiliNext** 二次开发并上架应用商店或公开发布的衍生项目，**勿继续使用「BiliNext」作为应用名称，亦勿沿用本项目的相同应用图标**，以免与原版产生混淆并便于用户区分不同维护版本。感谢理解与配合。
