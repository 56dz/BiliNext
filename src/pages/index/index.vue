<template>
  <!-- page-live 只在「视频像素真的在 fb 上」时启用透明背景（见 base.less 注释）；
       未起播/起播失败/已播完时必须用不透明底色，否则会把上一屏的 fb 残留像素透出来。 -->
  <div :class="holeVisible && !upd.visible && !ann.visible && !ticket.visible && !sponsorVisible ? 'page page-live' : 'page'" :style="holeVisible && !upd.visible && !ann.visible && !ticket.visible && !sponsorVisible ? (mode === 'play' ? L.playRoot : L.page) : s2(mode === 'play' ? L.playRoot : L.page, mode === 'play' ? themeStyles.playPanel : themeStyles.page)">
    <!-- 零尺寸隐藏桥接组件：不设 src、不调 play()，仅在拉起系统播放器前调用 setAudioDeviceType()
         预设 libfalcon 进程级静态音频路由（VideoPlayer::_audioDeviceType / _blueMac）。 -->
    <video ref="sysAudioBridge" class="sys-audio-bridge"></video>
    <!-- 检查更新（v3.5.6 起双源）：弹窗不是浮层而是**整页替换**。
         falcon 运行时 position:absolute 不可靠、全仓没有一个 z-index 能用（base.less
         文件头铁律），所以靠 upd.visible 把正常视图整体不渲染 —— 零定位依赖，
         也就不会出现「弹窗和列表叠在一起」。 -->
    <div v-if="upd.visible" class="upd">
      <div class="upd-card">
      <div class="upd-left">
        <div class="upd-head">
          <text class="upd-title">{{ updHead }}</text>
          <!-- 版本徽标与包大小只在「真的有一个待装的包」时才有意义：
               已是最新 / 检查失败这两种状态下标题里已经有版本号，再挂一枚
               同样的 v3.5.5 徽标就是自己跟自己重复，右上也挤。 -->
          <text v-if="updShowMeta && upd.release" class="upd-ver" :style="themeStyles.accentText">{{ upd.release.tag }}</text>
          <text v-if="updShowMeta && updSizeText" class="upd-size">{{ updSizeText }}</text>
        </div>
        <text class="upd-sub">{{ upd.message }}</text>
        <!-- 更新说明可上下滑动：发布说明经常上千字，266px 屏只放得下十来行。
             scroller 内每行必须是独立 <text> —— falcon 的 <text> 内容里出现换行就
             整块不渲染，所以 bodyLines() 先把 Markdown 切成行数组。 -->
        <scroller class="upd-scroll">
          <template v-for="(ln, i) in upd.lines">
            <text v-if="ln" :key="'ul' + i" class="upd-line">{{ ln }}</text>
            <div v-else :key="'ug' + i" class="upd-gap"></div>
          </template>
          <text v-if="!upd.lines.length" class="upd-line">（本版本没有填写更新说明）</text>
        </scroller>
      </div>
      <div class="upd-right">
        <!-- 进入软件时自动检测：4 个按钮，两个下载按钮**都是直连**（v3.5.6 起不再有镜像）。
             第一个按钮的括号里必须是**当前命中的源名**（GitCode / GitHub）——
             写死「直连 GitHub」在 GitCode 主通道下就是错的，用户会以为点了也白点。
             第二个按钮是换源：两个平台的网络可达性互补，GitCode 挂了还能直连 GitHub。 -->
        <template v-if="upd.mode === 'auto' && upd.stage === 'ready'">
          <div class="upd-btn upd-btn-main" :style="themeStyles.accentBg" @click="onUpdInstall()">
            <text class="upd-btn-t-main">立即更新（直连 {{ updSourceLabel }}）</text>
          </div>
          <div class="upd-btn upd-btn-main" :style="themeStyles.accentBg" @click="onUpdInstallFrom(updAltSource)">
            <text class="upd-btn-t-main">立即更新（直连 {{ updAltLabel }}）</text>
          </div>
          <div class="upd-btn" @click="onUpdSkip">
            <text class="upd-btn-t">跳过此版本</text>
          </div>
          <div class="upd-btn" @click="onUpdQuiet">
            <text class="upd-btn-t">今天内不提示</text>
          </div>
        </template>
        <!-- 「我的」页手动检测：2 个按钮（下载源由 onUpdInstall 自动换源，不给用户选） -->
        <template v-else-if="upd.mode === 'manual' && upd.stage === 'ready'">
          <div class="upd-btn upd-btn-main" :style="themeStyles.accentBg" @click="onUpdInstall(updAltSource)">
            <text class="upd-btn-t-main">立即更新</text>
          </div>
          <div class="upd-btn" @click="onUpdClose">
            <text class="upd-btn-t">暂不更新</text>
          </div>
        </template>
        <!-- 其它阶段（检查中 / 已最新 / 下载中 / 安装中 / 已完成 / 失败）只有一个关闭 -->
        <template v-else>
          <div class="upd-btn" @click="onUpdClose">
            <text class="upd-btn-t">{{ updBusy ? '请稍候…' : '关闭' }}</text>
          </div>
          <div v-if="upd.release && upd.release.htmlUrl" class="upd-btn" @click="onUpdShowUrl">
            <text class="upd-btn-t">查看发布页</text>
          </div>
        </template>
        <text class="upd-tip">{{ updTip }}</text>
      </div>
      </div>
    </div>
    <!-- 在线公告弹窗（支持列表浏览全部公告 + 分页详情展示） -->
    <div v-else-if="ann.visible && (ann.viewMode === 'list' || annCurrent)" class="upd">
      <div class="upd-card">
      <!-- 全部公告列表视图 -->
      <template v-if="ann.viewMode === 'list'">
        <div class="upd-left">
          <div class="upd-head">
            <text class="upd-title">全部公告</text>
            <text v-if="!ann.loading && !ann.error" class="upd-ver" :style="themeStyles.accentText">{{ ann.items.length }} 条</text>
          </div>
          <text class="upd-sub">{{ ann.loading ? '正在从 GitCode 拉取全部公告…' : (ann.error || '点击任意公告查看详细内容') }}</text>
          <scroller class="upd-scroll">
            <text v-if="ann.loading" class="upd-line">正在加载公告列表…</text>
            <text v-else-if="ann.error" class="upd-line">{{ ann.error }}</text>
            <text v-else-if="!ann.items.length" class="upd-line">暂无公告</text>
            <template v-else>
              <div
                v-for="(it, idx) in ann.items"
                :key="'ar_' + it.id"
                class="ann-row"
                @click="onSelectAnnItem(idx)"
              >
                <div class="ann-row-top">
                  <text class="ann-row-title">{{ it.title }}</text>
                  <text class="ann-row-badge" :style="themeStyles.accentText">{{ it.kindLabel }}</text>
                </div>
                <text class="ann-row-sub">{{ it.fileName }}</text>
              </div>
            </template>
          </scroller>
        </div>
        <div class="upd-right">
          <div class="upd-btn upd-btn-main" :style="themeStyles.accentBg" @click="onOpenAnnList">
            <text class="upd-btn-t-main">{{ ann.loading ? '刷新中…' : '刷新列表' }}</text>
          </div>
          <div class="upd-btn" @click="onAnnClose">
            <text class="upd-btn-t">关闭</text>
          </div>
          <text class="upd-tip">包含全部系统公告与普通公告（来源：dz56dz/BiliNext-Announcement）</text>
        </div>
      </template>
      <!-- 公告详情视图 -->
      <template v-else>
        <div class="upd-left">
          <div class="upd-head">
            <text class="upd-title">{{ annCurrent.title }}</text>
            <text class="upd-ver" :style="themeStyles.accentText">{{ annCurrent.kindLabel }}</text>
            <text v-if="ann.items.length > 1" class="upd-size">{{ (ann.index + 1) + ' / ' + ann.items.length }}</text>
          </div>
          <text class="upd-sub">{{ annCurrent.kind === 'system' ? '系统公告 · 重要通知' : '普通公告 · ' + annCurrent.fileName }}</text>
          <scroller class="upd-scroll">
            <template v-for="(ln, i) in annCurrent.lines">
              <text v-if="ln" :key="'al' + annCurrent.id + '_' + i" class="upd-line">{{ ln }}</text>
              <div v-else :key="'ag' + annCurrent.id + '_' + i" class="upd-gap"></div>
            </template>
            <text v-if="!annCurrent.lines.length" class="upd-line">（暂无公告正文）</text>
          </scroller>
        </div>
        <div class="upd-right">
          <template v-if="ann.items.length > 1">
            <div class="upd-btn" @click="onAnnPrev">
              <text class="upd-btn-t">{{ ann.index > 0 ? '上一页' : '已是第一页' }}</text>
            </div>
            <div class="upd-btn" @click="onAnnNext">
              <text class="upd-btn-t">{{ ann.index < ann.items.length - 1 ? '下一页' : '已是最后一页' }}</text>
            </div>
          </template>
          <div v-if="ann.fromList" class="upd-btn upd-btn-main" :style="themeStyles.accentBg" @click="onBackAnnList">
            <text class="upd-btn-t-main">返回公告列表</text>
          </div>
          <div v-else class="upd-btn upd-btn-main" :style="themeStyles.accentBg" @click="onAnnDismiss">
            <text class="upd-btn-t-main">不再提示</text>
          </div>
          <div class="upd-btn" @click="onAnnClose">
            <text class="upd-btn-t">关闭</text>
          </div>
          <text class="upd-tip">{{ ann.fromList ? '返回列表可继续查看其它历史公告' : '点击「不再提示」后不再展示本条公告，出现新公告时将再次提醒' }}</text>
        </div>
      </template>
      </div>
    </div>
    <!-- 工单反馈弹窗（整页替换填表卡片，对齐 BiliNext-Report README 模板） -->
    <div v-else-if="ticket.visible" class="upd" :style="themeStyles.page">
      <div class="tk-card" :style="themeStyles.card">
        <div class="tk-head">
          <text class="tk-title" :style="themeStyles.text">工单反馈</text>
          <text class="tk-hint" :style="themeStyles.textDim">提示：发送工单时会附带近30分钟的日志</text>
        </div>
        <scroller class="tk-scroll">
          <div class="tk-meta-row">
            <div class="tk-chip" :style="themeStyles.pill" @click="onTicketCycleModel">
              <text class="tk-chip-k" :style="themeStyles.textDim">设备型号</text>
              <text class="tk-chip-v" :style="themeStyles.accentText">{{ ticket.deviceModel }} · 切换</text>
            </div>
            <div class="tk-chip" :style="themeStyles.pill">
              <text class="tk-chip-k" :style="themeStyles.textDim">版本</text>
              <text class="tk-chip-v" :style="themeStyles.text">v{{ appVersion }}</text>
            </div>
            <div class="tk-freq-wrap" :style="themeStyles.pill">
              <text class="tk-chip-k" :style="themeStyles.textDim">复现频率</text>
              <div
                v-for="fr in ticketFreqOptions"
                :key="'tfr' + fr.id"
                class="tk-freq-btn"
                :style="ticket.frequency === fr.id ? themeStyles.accentBox : {}"
                @click="onTicketFreq(fr.id)"
              >
                <text class="tk-freq-t" :style="ticket.frequency === fr.id ? s2(themeStyles.accentText, { fontWeight: '600' }) : themeStyles.textDim">{{ fr.label }}</text>
              </div>
            </div>
          </div>
          <div class="tk-field" :style="themeStyles.pill" @click="onTicketFieldInput('description')">
            <text class="tk-field-label" :style="themeStyles.text">问题描述 *</text>
            <text class="tk-field-val" :style="ticket.description ? themeStyles.text : themeStyles.textDim">{{ ticketFieldPreview(ticket.description, '点击填写问题描述（如：黑屏、音画不同步、闪退等）') }}</text>
          </div>
          <div class="tk-field" :style="themeStyles.pill" @click="onTicketFieldInput('steps')">
            <text class="tk-field-label" :style="themeStyles.text">复现步骤</text>
            <text class="tk-field-val" :style="ticket.steps ? themeStyles.text : themeStyles.textDim">{{ ticketFieldPreview(ticket.steps, '选填（1. 打开… 2. 点击… 3. 出现…）') }}</text>
          </div>
          <div class="tk-half-row">
            <div class="tk-half-field" :style="themeStyles.pill" @click="onTicketFieldInput('expected')">
              <text class="tk-half-label" :style="themeStyles.text">预期结果</text>
              <text class="tk-field-val" :style="ticket.expected ? themeStyles.text : themeStyles.textDim">{{ ticketFieldPreview(ticket.expected, '选填') }}</text>
            </div>
            <div class="tk-half-field" :style="themeStyles.pill" @click="onTicketFieldInput('actual')">
              <text class="tk-half-label" :style="themeStyles.text">实际结果</text>
              <text class="tk-field-val" :style="ticket.actual ? themeStyles.text : themeStyles.textDim">{{ ticketFieldPreview(ticket.actual, '选填') }}</text>
            </div>
          </div>
          <div class="tk-field" :style="themeStyles.pill" @click="onTicketFieldInput('connectedDevice')">
            <text class="tk-field-label" :style="themeStyles.text">连接设备</text>
            <text class="tk-field-val" :style="ticket.connectedDevice ? themeStyles.text : themeStyles.textDim">{{ ticketFieldPreview(ticket.connectedDevice, '选填（如：蓝牙耳机/音箱，未连接可留空）') }}</text>
          </div>
        </scroller>
        <div class="tk-foot">
          <text class="tk-status" :style="ticket.statusIsErr ? themeStyles.accentText : themeStyles.textDim">{{ ticket.status || '点击各栏填写工单（带 * 为必填），底部可提交' }}</text>
          <div class="tk-foot-btns">
            <div class="tk-btn" :style="themeStyles.pill" @click="onTicketCancel">
              <text class="tk-btn-t" :style="themeStyles.text">{{ ticket.sending ? '请稍候…' : '取消' }}</text>
            </div>
            <div class="tk-btn tk-btn-main" :style="themeStyles.accentBg" @click="onTicketSend">
              <text class="tk-btn-t-main">{{ ticket.sending ? '发送中…' : '发送' }}</text>
            </div>
          </div>
        </div>
      </div>
    </div>
    <!-- 赞助开发者二维码弹窗（整页替换，避免 position:absolute / z-index） -->
    <div v-else-if="sponsorVisible" class="upd" :style="themeStyles.page">
      <div class="sp-card" :style="themeStyles.card">
        <div class="sp-qr-box" :style="spQrBoxStyle">
          <image :src="spQrSrc" :width="spQrPx" :height="spQrPx" :style="spQrImgStyle"></image>
        </div>
        <div class="sp-info">
          <div class="sp-info-top">
            <text class="sp-title" :style="themeStyles.text">赞助开发者</text>
            <text class="sp-sub" :style="themeStyles.accentText">赞赏页能留言提需求</text>
            <text class="sp-desc" :style="themeStyles.textDim">打开微信扫一扫赞赏，感谢你的支持与鼓励</text>
          </div>
          <div class="sp-close-btn" :style="themeStyles.accentBg" @click="onCloseSponsor">
            <text class="upd-btn-t-main">关闭</text>
          </div>
        </div>
      </div>
    </div>
    <!-- 正常视图整体包一层：让「整页替换」只改这一处 v-else，
         不必给下面 10 个顶层子节点各加一个 !upd.visible（漏一个就会和弹窗叠加）。 -->
    <div v-else class="page-body" :style="L.body">
    <!-- BiliNext 68px 磨砂左导航轨 -->
    <div v-if="mode === 'browse'" class="nx-rail" :style="s2(L.navNext, themeStyles.rail)">
      <image class="nx-rail-logo" :src="ic.logo" :width="28" :height="28"></image>
      <div class="nx-rail-tabs">
        <div
          v-for="t in tabs"
          :key="t.id"
          class="nx-tab"
          :style="tab === t.id ? themeStyles.tabActive : {}"
          @click="selectTab(t.id)"
        >
          <div class="nx-tab-ico-row">
            <image class="nx-tab-ico" :src="tabIcon(t.id, tab === t.id)" :width="15" :height="15"></image>
            <div v-if="t.id === 'msg' && msgUnreadTotal > 0" class="nx-tab-badge" :style="themeStyles.accentBg"></div>
          </div>
          <text class="nx-tab-label" :style="tab === t.id ? s2(themeStyles.accentText, { fontWeight: '600' }) : themeStyles.textDim">{{ t.label }}</text>
        </div>
      </div>
    </div>

    <!-- 播放态左列（用户手绘稿 m11950）：上=视频标题/简介(192)，下=点赞/投币/收藏(74)。
         【3.5.6 第二十一轮】全屏时**整列保留原宽度**，只把内容换成纯黑占位。
         不能 v-if 掉这一列：它一旦消失，中列会左移，视频洞的位置就变了 ——
         而 KMS 平面按固定矩形出画，洞和画面对不上就是"画面跑到左边"。 -->
    <div v-if="mode === 'play' && !isPortraitPlay" class="pleft" :style="s2(L.playLeft, s2(themeStyles.playPanel, { opacity: playSideOpacity }))">
      <!-- 【3.5.13】沉浸占位：单击画面隐藏左右侧栏时，这一列换成同宽同高的
           纯黑。**必须继续占着像素**，不能 v-if 掉：它一旦消失，中列会左移，
           而 KMS 平面按固定矩形出画，洞和画面对不上就是"画面跑到左边"。

           为什么必须是**不透明黑**而不是透明：falcon 不主动清屏，透明容器
           只表示"这次不画"，上一屏的信息栏像素会原封不动留在 framebuffer 上
           （第二十六轮真机事故就是这么来的，见 base.less .pmid 一带注释）。

           两条走独立互斥的 v-if，不用 v-else —— falcon 对**跨标签名**的
           v-else 链接不住（项目第 746 行注释早已记录）。 -->
      <div v-if="ui.side" class="pside-clear" :style="L.playLeft" @click="onVideoTap" @touchstart="onVideoTS" @touchmove="onVideoTM" @touchend="onVideoTE" @touchcancel="onVideoTC">
        <video class="pside-clear-v" :style="L.playLeft"></video>
      </div>
      <template v-if="!ui.side">
      <div class="pleft-info" :style="s2(L.playInfo, themeStyles.playPanel)">
        <div class="phead-row">
          <div class="pback" :style="s2(L.pback, themeStyles.playPill)" @click="onIbarBack">
            <image class="pback-icon" :src="ic.back" :width="24" :height="24"></image>
          </div>
          <div v-if="!isLivePlay" class="psys-btn" :style="themeStyles.playPill" @click="onOpenInSystemPlayer">
            <image class="psys-ic" :src="ic.sysPlay" :width="18" :height="18" @click="onOpenInSystemPlayer"></image>
          </div>
          <div v-if="!isLivePlay" class="psys-btn" :style="dlBtnBoxStyle" @click="onTapDownload">
            <image class="psys-ic" :src="dlState.status === 'cached' ? ic.downloadOn : ic.download" :width="18" :height="18" @click="onTapDownload"></image>
          </div>
          <div v-if="!isLivePlay" class="psys-btn" :style="themeStyles.playPill" @click="onTogglePortraitMode">
            <image class="psys-ic" :src="ic.rotateScreen" :width="18" :height="18" @click="onTogglePortraitMode"></image>
          </div>
          <div
            :key="listenUiOn ? 'listen-on' : 'listen-off'"
            class="listen-sw"
            :style="listenSwitchTrackStyle"
            @click="onToggleListenMode"
          >
            <div class="listen-sw-thumb" :style="listenSwitchThumbStyle" @click="onToggleListenMode">
              <text class="listen-sw-t" :style="listenSwitchTextStyle" @click="onToggleListenMode">听</text>
            </div>
          </div>
        </div>
        <text class="ptitle" :style="s2(L.leftInner, themeStyles.playText)">{{ infoTitle }}</text>
        <!-- 【3.5.32】作者行：头像 + 昵称 + 发布时间（用户 m02401-3 / m02342-3）。
             pubdate 来自 view 接口（client.fetchView 已透出），时间格式复用
             history 那套「同天 HH:MM / 昨天 / MM-DD」，和播放历史一个口径。
             点击头像或昵称进入作者主页（falcon 点击不一定冒泡，父子均绑 @click）。 -->
        <div class="pup-row" @click="openSpaceFromPlay">
          <image v-if="infoFace" class="pup-face" :src="infoFace" :width="26" :height="26" @click="openSpaceFromPlay"></image>
          <text class="pup" :style="themeStyles.playUpText" @click="openSpaceFromPlay">{{ infoUpLine }}</text>
        </div>
        <div v-if="!isLivePlay && dlProgressVisible" class="pdl-btn" :style="s2(L.leftInner, dlBtnBoxStyle)" @click="onTapDownload">
          <div class="pdl-track" :style="s2(L.leftInner, dlTrackStyle)" @click="onTapDownload">
            <div class="pdl-fill" :style="dlFillStyle" @click="onTapDownload"></div>
          </div>
          <div class="pdl-label" :style="s2(L.leftInner, dlLabelStyle)" @click="onTapDownload">
            <text class="pdl-t" :style="dlBtnTextStyle" @click="onTapDownload">{{ dlBtnText }}</text>
          </div>
        </div>
        <!-- 【3.5.32】简介搬到右列评论区上方（用户 m02342-2），左列不再渲染。
             这里只剩「返回 / 标题 / 作者+时间 / 提示」，infoH 因此从 158 降到 128
             （见 layout.js），让出来的 30px 给上面那条进度条。 -->
        <!-- 播放提示（「定位中…」「加载中…」「音画不同步，正在恢复…」等）。
             为什么要单独一行：这些 note 以前只赋值给 this.play.note，**模板里从来没有渲染过**，
             用户完全看不到（P0-2 要求 2 的真实缺口）。而 .pvideo 里是 <hole>（透明挖孔，让 KMS
             视频平面透出来），不能把文字塞进 hole 里 —— hole 的职责就是"这里什么都没有"。
             所以提示落在左列信息卡最下面一行：播放态（holeVisible）同样看得见。
             这一行**恒定渲染**（无提示时是空串），不改几何尺寸，避免提示出现/消失时布局抖动；
             代价是简介从 7 行缩到 5 行（192px 高度是固定预算，见 base.less .pleft-info）。 -->
        <text class="pnote" :style="s2(L.leftInner, themeStyles.playTextDim)">{{ pnoteText }}</text>
      </div>
      <!-- 【3.5.11】左列控制条：播放 / -10s / +10s / 字幕。
           用户要求「暂停、+-10、字幕、全屏移动到点赞投币收藏上方，简介下方」，
           同时「视频下方只保留进度条本体」—— 底部那条带子就从 5 个槽降到只剩
           时间+轨道，高度 30 → 24，省下来的像素直接给画面。
           直播态不渲染（直播没有 seek/字幕，播放键在中列点画面即可暂停）。
           沉浸态（ui.side）也不渲染：那时整列被 .pside-fill 占掉。

           【3.5.13】全屏键移除 —— 用户 m20514：「我测试完了，认为可以把
           '全屏'移除了，因为主播放界面已经填充满了」。主界面中列已经按
           16:9 反算成 473×266 吃满全高，全屏那套「左列让位 + 右列控制面板」
           既不会让画面变大（16:9 在这块 3.61:1 的屏上永远高度受限），
           又白搭一整套面板。剩下的 4 颗键靠 .pctrl-btn 的 flex-grow:1
           自动等分补位，不需要改任何数值。 -->
      <div v-if="!isLivePlay" class="pleft-ctrl" :style="s2(L.playCtrl, themeStyles.playPanel)">
        <div :class="play.state === 'paused' ? 'pctrl-btn pctrl-play pctrl-on' : 'pctrl-btn pctrl-play'" :style="themeStyles.accentBg" @click="onTogglePlay">
          <image class="pctrl-ic" :src="play.state === 'playing' ? ic.pause : ic.play" :width="16" :height="16"></image>
        </div>
        <div class="pctrl-btn" :style="themeStyles.playPill" @click="onSeekStep(-10000)">
          <text class="pctrl-t" :style="themeStyles.playText">-10s</text>
        </div>
        <div class="pctrl-btn" :style="themeStyles.playPill" @click="onSeekStep(10000)">
          <text class="pctrl-t" :style="themeStyles.playText">+10s</text>
        </div>
        <div v-if="ccHasTracks" class="pctrl-btn" :style="cc.on ? themeStyles.accentBox : themeStyles.playPill" @click="onCcToggle">
          <text :class="cc.on ? 'pctrl-t pctrl-t-on' : 'pctrl-t'" :style="cc.on ? themeStyles.accentText : themeStyles.playText">字幕</text>
        </div>
        <div class="pctrl-btn" :style="dm.mode !== 'off' ? themeStyles.accentBox : themeStyles.playPill" @click="onDmToggle">
          <text :class="dm.mode === 'off' ? 'pctrl-t' : 'pctrl-t pctrl-t-on'" :style="dm.mode !== 'off' ? themeStyles.accentText : themeStyles.playText">{{ dmBtnText }}</text>
        </div>
      </div>
      <div v-if="!isLivePlay" class="pleft-btns" :style="s2(L.playBtns, themeStyles.playPanel)">
        <div class="pbtn" :style="act.like ? themeStyles.accentBox : themeStyles.playPill" @click="onToggleLike">
          <image class="pbtn-icon" :src="act.like ? ic.likeOn : ic.like" :width="26" :height="26"></image>
          <text :class="act.like ? 'pbtn-count-on' : 'pbtn-count'" :style="act.like ? themeStyles.accentText : themeStyles.playTextDim">{{ formatCount(act.likeCount) }}</text>
        </div>
        <div class="pbtn" :style="act.coin ? themeStyles.accentBox : themeStyles.playPill" @click="onAddCoin">
          <image class="pbtn-icon" :src="act.coin ? ic.coinOn : ic.coin" :width="26" :height="26"></image>
          <text :class="act.coin ? 'pbtn-count-on' : 'pbtn-count'" :style="act.coin ? themeStyles.accentText : themeStyles.playTextDim">{{ formatCount(act.coinCount) }}</text>
        </div>
        <div class="pbtn" :style="act.fav ? themeStyles.accentBox : themeStyles.playPill" @click="openFavOverlay">
          <image class="pbtn-icon" :src="act.fav ? ic.starOn : ic.star" :width="26" :height="26"></image>
          <text :class="act.fav ? 'pbtn-count-on' : 'pbtn-count'" :style="act.fav ? themeStyles.accentText : themeStyles.playTextDim">{{ formatCount(act.favCount) }}</text>
        </div>
      </div>
      <div v-if="isLivePlay" class="pleft-live-spacer"></div>
      <div v-if="isLivePlay" class="pleft-ctrl pleft-ctrl-live" :style="s2(L.playCtrl, themeStyles.playPanel)">
        <div :class="play.state === 'paused' ? 'pctrl-btn pctrl-play pctrl-on' : 'pctrl-btn pctrl-play'" :style="themeStyles.accentBg" @click="onTogglePlay">
          <image class="pctrl-ic" :src="play.state === 'playing' ? ic.pause : ic.play" :width="16" :height="16"></image>
        </div>
        <div class="pctrl-btn" :style="dm.mode !== 'off' ? themeStyles.accentBox : themeStyles.playPill" @click="onDmToggle">
          <text :class="dm.mode === 'off' ? 'pctrl-t' : 'pctrl-t pctrl-t-on'" :style="dm.mode !== 'off' ? themeStyles.accentText : themeStyles.playText">{{ dmBtnText }}</text>
        </div>
        <div class="pctrl-btn" :style="themeStyles.playPill" @click="onToggleFullscreen">
          <text class="pctrl-t" :style="themeStyles.playText">全屏</text>
        </div>
      </div>
      </template>
    </div>

    <!-- 图文态左栏：纯图标工具条（评论开关）。
         注意这里必须写 v-else-if="mode === 'article'"，**不能写 v-else**：
         上面的兄弟节点条件是 v-if="mode === 'play'"，v-else 会接住所有非 play 的
         情况（包括 mode === 'browse'），于是首页也会渲染出返回箭头和评论图标。 -->
    <div v-else-if="mode === 'article'" class="nx-rail" :style="s2(L.navNext, themeStyles.rail)">
      <image class="nx-rail-logo" :src="ic.logo" :width="28" :height="28"></image>
      <div class="nx-rail-tabs">
        <div class="nx-tab" :style="themeStyles.pill" @click="onIbarBack">
          <div class="nx-tab-ico-row">
            <image class="nx-tab-ico" :src="ic.back" :width="15" :height="15"></image>
          </div>
          <text class="nx-tab-label" :style="themeStyles.text">返回</text>
        </div>
        <div class="nx-tab" :style="commentsOpen ? themeStyles.tabActive : themeStyles.pill" @click="toggleArticleComments">
          <div class="nx-tab-ico-row">
            <image class="nx-tab-ico" :src="commentsOpen ? ic.commentOn : ic.comment" :width="15" :height="15"></image>
          </div>
          <text class="nx-tab-label" :style="commentsOpen ? s2(themeStyles.accentText, { fontWeight: '600' }) : themeStyles.textDim">评论</text>
          <text v-if="replyCount" class="nx-tab-sub" :style="commentsOpen ? themeStyles.accentText : themeStyles.textMuted">{{ replyCount }}</text>
        </div>
      </div>
      <div class="nx-rail-badge" :style="themeStyles.accentBox">
        <text class="nx-rail-badge-t" :style="themeStyles.accentText">专栏</text>
      </div>
    </div>

    <!-- 作者主页左栏（与「我的」统一 Bento 风格） -->
    <div v-if="mode === 'space'" class="nx-rail" :style="s2(L.navNext, themeStyles.rail)">
      <image class="nx-rail-logo" :src="ic.logo" :width="28" :height="28"></image>
      <div class="nx-rail-tabs">
        <div class="nx-tab" :style="themeStyles.tabActive" @click="onBackSpace">
          <div class="nx-tab-ico-row">
            <image class="nx-tab-ico" :src="ic.back" :width="15" :height="15"></image>
          </div>
          <text class="nx-tab-label" :style="s2(themeStyles.accentText, { fontWeight: '600' })">返回</text>
        </div>
      </div>
    </div>

    <!-- BiliNext 浏览内容（92.9167vw） -->
    <div v-if="mode === 'browse'" class="nx-content" :style="s2(L.contentNext, themeStyles.page)">
      <!-- 推荐流：顶部磨砂搜索栏 + 视频/图文/直播三分栏 + 4列磨砂网格 -->
      <div v-if="tab === 'rcmd'" class="nx-home-wrap" :style="L.contentNext">
        <div class="nx-home-bar" :style="L.wideNext">
          <div class="nx-search-pill" :style="themeStyles.card" @click="onOpenInput">
            <text class="nx-search-ico" :style="themeStyles.accentText">●</text>
            <text class="nx-search-kw" :style="keyword ? themeStyles.text : themeStyles.textDim">{{ keyword || '搜索视频、UP主或图文（点击输入）' }}</text>
          </div>
          <div v-if="keyword || searchType" class="nx-search-clear" :style="themeStyles.card" @click="clearSearch">
            <text class="nx-search-clear-t" :style="themeStyles.text">{{ keyword ? '清空' : '取消' }}</text>
          </div>
          <div class="nx-feedback-btn" :style="themeStyles.card" @click="onOpenTicket">
            <text class="nx-feedback-t" :style="themeStyles.text">工单反馈</text>
          </div>
          <div class="nx-seg-wrap" :style="themeStyles.card">
            <div
              v-for="st in searchTypes"
              :key="'st' + st.id"
              class="nx-seg-btn"
              :style="searchType === st.id ? themeStyles.accentBox : {}"
              @click="setSearchType(st.id)"
            >
              <text class="nx-seg-t" :style="searchType === st.id ? s2(themeStyles.accentText, { fontWeight: '600' }) : themeStyles.textDim">{{ st.label }}</text>
            </div>
          </div>
          <div class="nx-refresh-btn" :style="themeStyles.card" @click="keyword ? runSearch(keyword) : onRefreshTab()">
            <text class="nx-refresh-t" :style="themeStyles.accentText">{{ loading ? '刷新中' : '刷新' }}</text>
          </div>
        </div>

        <scroller ref="homeScroller" class="nx-scroll" :style="L.wideNext" loadmoreoffset="60" @scroll="onHomeScroll" @loadmore="onHomeLoadMore" @scrolltolower="onHomeLoadMore">
          <div v-if="searchHistory.length && !!searchType && !homeDisplayItems.length && !loading && !keyword" class="nx-set-card" :style="s2(L.wideNext, themeStyles.card)">
            <div class="shist-head">
              <text class="shist-title" :style="themeStyles.text">搜索历史</text>
              <div class="shist-clear" :style="themeStyles.pill" @click="onSearchHistoryClear">
                <text class="shist-clear-t" :style="themeStyles.textDim">清空</text>
              </div>
            </div>
            <div class="shist-wrap">
              <div v-for="kw in searchHistory" :key="'sh' + kw" class="shist-chip" :style="themeStyles.pill">
                <text class="shist-kw" :style="themeStyles.text" @click="onSearchHistoryTap(kw)">{{ kw }}</text>
                <div class="shist-del" @click="onSearchHistoryDel(kw)">
                  <text class="shist-del-t" :style="themeStyles.textDim">×</text>
                </div>
              </div>
            </div>
          </div>
          <div v-if="searchType === 'article'" class="nx-art-list" :style="L.wideNext">
            <div v-for="it in homeDisplayItems" :key="it.key || it.id" class="nx-art-card" :style="s2(L.artCardNext, themeStyles.card)" @click="openArticle(it)">
              <image v-if="it.cover" class="nx-art-cover" :src="it.cover" :width="108" :height="68" resize="cover"></image>
              <div class="nx-art-info">
                <text class="nx-art-title" :style="themeStyles.text">{{ it.title }}</text>
                <text v-if="it.summary" class="nx-art-summary" :style="themeStyles.textDim">{{ it.summary }}</text>
                <div class="nx-art-foot">
                  <text class="nx-art-meta" :style="themeStyles.textDim">{{ it.up }}{{ it.view ? ' · 阅读 ' + formatCount(it.view) : '' }}{{ it.reply ? ' · 评论 ' + it.reply : '' }}</text>
                  <div class="nx-art-badge" :style="themeStyles.accentBox">
                    <text class="nx-art-badge-t" :style="themeStyles.accentText">专栏</text>
                  </div>
                </div>
              </div>
            </div>
          </div>
          <div v-if="searchType === 'bili_user'" class="nx-user-list" :style="L.wideNext">
            <div v-for="it in homeDisplayItems" :key="it.key || ('u:' + it.mid)" class="nx-user-card" :style="s2(L.artCardNext, themeStyles.card)" @click="openUserFromSearch(it)">
              <div class="nx-user-ava" :style="themeStyles.accentBox">
                <image v-if="it.face" class="nx-user-ava-img" :src="it.face" :width="44" :height="44"></image>
                <text v-else class="nx-user-ava-t" :style="themeStyles.accentText">{{ (it.name || 'U').slice(0, 1) }}</text>
              </div>
              <div class="nx-user-info">
                <div class="nx-user-head">
                  <text class="nx-user-name" :style="themeStyles.text">{{ it.name }}</text>
                  <div v-if="it.level > 0" class="nx-user-lv" :style="themeStyles.pill">
                    <text class="nx-user-lv-t" :style="themeStyles.textDim">Lv.{{ it.level }}</text>
                  </div>
                  <div v-if="it.isLive" class="nx-user-badge" :style="themeStyles.accentBox">
                    <text class="nx-user-badge-t" :style="themeStyles.accentText">直播中</text>
                  </div>
                </div>
                <text class="nx-user-stats" :style="themeStyles.textDim">{{ userMetaText(it) }}</text>
                <text v-if="it.sign || it.verifyDesc" class="nx-user-sign" :style="themeStyles.textDim">{{ it.sign || it.verifyDesc }}</text>
              </div>
            </div>
          </div>
          <div v-if="searchType !== 'article' && searchType !== 'bili_user'" class="nx-grid4" :style="L.gridNext">
            <div v-for="it in homeDisplayItems" :key="it.key || it.bvid" class="nx-card4" :style="s2(L.cardNext, themeStyles.card)" @click="onPlayItem(it)">
              <image class="nx-thumb4" :src="it.cover" :width="L.numNext.card" :height="L.numNext.thumbH" :style="L.thumbNext"></image>
              <div class="nx-card4-body" :style="L.vinfoNext">
                <text class="nx-card4-title" :style="themeStyles.text">{{ it.title }}</text>
                <div class="nx-card4-row">
                  <text class="nx-card4-meta" :style="themeStyles.textDim">{{ it.kind === 'live' ? (it.up + (it.online ? ' · 人气 ' + formatCount(it.online) : '')) : vmeta(it) }}</text>
                  <div v-if="it.duration" class="nx-dur-pill" :style="themeStyles.pill">
                    <text class="nx-dur-t" :style="themeStyles.textDim">{{ it.duration }}</text>
                  </div>
                </div>
              </div>
            </div>
          </div>

          <div v-if="homeDisplayItems.length" class="more-row" :style="L.wideNext">
            <div class="more-half" :style="themeStyles.card" @click="keyword ? runSearch(keyword) : onRefreshTab()">
              <text class="more-text" :style="themeStyles.accentText">{{ loading ? '加载中…' : '刷新' }}</text>
            </div>
          </div>
          <div v-if="!homeDisplayItems.length && !loading && !!searchType && !keyword" class="nx-art-empty" :style="s2(L.wideNext, themeStyles.card)" @click="onOpenInput">
            <text class="nx-art-empty-title" :style="themeStyles.text">{{ searchEmptyTitle }}</text>
            <text class="nx-art-empty-desc" :style="themeStyles.textDim">{{ searchEmptyDesc }}</text>
          </div>
          <div v-else-if="!homeDisplayItems.length && !loading" class="empty" :style="L.wideNext">
            <text class="empty-text" :style="themeStyles.textDim">{{ statusText || (keyword ? '未找到相关内容' : (!searchType ? '暂无内容 · 点击刷新重试' : '点击顶部搜索栏输入关键词')) }}</text>
          </div>
        </scroller>
      </div>

      <!-- 热门榜：顶部搜索栏 + 4列磨砂网格 + 排名徽标 -->
      <div v-else-if="tab === 'hot'" class="nx-home-wrap" :style="L.contentNext">
        <div class="nx-home-bar" :style="L.wideNext">
          <div class="nx-search-pill" :style="themeStyles.card" @click="onOpenInput">
            <text class="nx-search-ico" :style="themeStyles.accentText">●</text>
            <text class="nx-search-kw" :style="keyword ? themeStyles.text : themeStyles.textDim">{{ keyword || '搜索视频、UP主或图文（点击输入）' }}</text>
          </div>
          <div v-if="keyword || searchType" class="nx-search-clear" :style="themeStyles.card" @click="clearSearch">
            <text class="nx-search-clear-t" :style="themeStyles.text">{{ keyword ? '清空' : '取消' }}</text>
          </div>
          <div class="nx-feedback-btn" :style="themeStyles.card" @click="onOpenTicket">
            <text class="nx-feedback-t" :style="themeStyles.text">工单反馈</text>
          </div>
          <div class="nx-seg-wrap" :style="themeStyles.card">
            <div
              v-for="st in searchTypes"
              :key="'hotst' + st.id"
              class="nx-seg-btn"
              :style="searchType === st.id ? themeStyles.accentBox : {}"
              @click="setSearchType(st.id)"
            >
              <text class="nx-seg-t" :style="searchType === st.id ? s2(themeStyles.accentText, { fontWeight: '600' }) : themeStyles.textDim">{{ st.label }}</text>
            </div>
          </div>
          <div class="nx-refresh-btn" :style="themeStyles.card" @click="onRefreshTab">
            <text class="nx-refresh-t" :style="themeStyles.accentText">{{ loading ? '刷新中' : '刷新' }}</text>
          </div>
        </div>
        <scroller ref="hotScroller" class="nx-scroll" :style="L.wideNext" loadmoreoffset="60" @scroll="onHotScroll" @loadmore="onHotLoadMore" @scrolltolower="onHotLoadMore">
          <div class="nx-grid4" :style="L.gridNext">
            <div v-for="(it, idx) in hotDisplayItems" :key="it.bvid" class="nx-card4" :style="s2(L.cardNext, themeStyles.card)" @click="onPlayItem(it)">
              <image class="nx-thumb4" :src="it.cover" :width="L.numNext.card" :height="L.numNext.thumbH" :style="L.thumbNext"></image>
              <div class="nx-card4-body" :style="L.vinfoNext">
                <text class="nx-card4-title" :style="themeStyles.text">{{ it.title }}</text>
                <div class="nx-card4-row">
                  <div class="nx-card4-left">
                    <div class="nx-rank-pill" :style="idx === 0 ? themeStyles.accentBox : themeStyles.pill">
                      <text class="nx-rank-t" :style="idx === 0 ? themeStyles.accentText : (idx === 1 ? { color: '#F59E0B' } : (idx === 2 ? { color: '#38BDF8' } : themeStyles.textDim))">{{ idx < 9 ? '0' + (idx + 1) : String(idx + 1) }}</text>
                    </div>
                    <text class="nx-card4-meta" :style="themeStyles.textDim">{{ it.up || '' }}</text>
                  </div>
                  <div v-if="it.duration" class="nx-dur-pill" :style="themeStyles.pill">
                    <text class="nx-dur-t" :style="themeStyles.textDim">{{ it.duration }}</text>
                  </div>
                </div>
              </div>
            </div>
          </div>
          <div v-if="hotDisplayItems.length" class="more-row" :style="L.wideNext">
            <div class="more-half" :style="themeStyles.card" @click="onRefreshTab">
              <text class="more-text" :style="themeStyles.accentText">{{ loading ? '加载中…' : '刷新' }}</text>
            </div>
          </div>
          <div v-if="!hotDisplayItems.length && !loading" class="empty" :style="L.wideNext">
            <text class="empty-text" :style="themeStyles.textDim">{{ statusText || '暂无热门内容' }}</text>
          </div>
        </scroller>
      </div>

      <!-- 私信：双栏磨砂会话列表 + 聊天记录 + 快捷回复 -->
      <div v-else-if="tab === 'msg'" class="nx-msg-wrap" :style="L.contentNext">
        <div class="nx-msg-list" :style="themeStyles.card">
          <div class="nx-msg-head">
            <div class="nx-msg-head-l">
              <text class="nx-msg-title" :style="themeStyles.text">私信消息</text>
              <div v-if="msgUnreadTotal > 0" class="nx-msg-badge" :style="themeStyles.accentBox">
                <text class="nx-msg-badge-t" :style="themeStyles.accentText">{{ msgUnreadTotal }}</text>
              </div>
            </div>
            <text class="nx-msg-action" :style="themeStyles.accentText" @click="onMarkAllMsgRead">全部已读</text>
          </div>
          <scroller class="nx-msg-scroll">
            <div
              v-for="m in msgSessions"
              :key="m.id"
              class="nx-msg-item"
              :style="activeMsgSession && activeMsgSession.id === m.id ? themeStyles.accentBox : {}"
              @click="selectMsgSession(m)"
            >
              <div class="nx-msg-ava" :style="activeMsgSession && activeMsgSession.id === m.id ? themeStyles.accentBox : themeStyles.pill">
                <image v-if="m.avatar" class="nx-msg-ava-img" :src="m.avatar" :width="28" :height="28"></image>
                <text v-else class="nx-msg-ava-t" :style="activeMsgSession && activeMsgSession.id === m.id ? themeStyles.accentText : themeStyles.text">{{ m.name.slice(0, 1) }}</text>
                <div v-if="m.unread > 0" class="nx-msg-dot" :style="themeStyles.accentBg"></div>
              </div>
              <div class="nx-msg-info">
                <div class="nx-msg-top">
                  <text class="nx-msg-name" :style="themeStyles.text">{{ m.name }}</text>
                  <text class="nx-msg-time" :style="themeStyles.textMuted">{{ m.time }}</text>
                </div>
                <text class="nx-msg-prev" :style="themeStyles.textDim">{{ m.preview || '暂无消息' }}</text>
              </div>
            </div>
            <div v-if="!msgSessions.length" class="empty">
              <text class="empty-text" :style="themeStyles.textDim">{{ msgStatus || (profile ? '暂无私信会话' : '请先扫码登录') }}</text>
            </div>
          </scroller>
        </div>

        <div class="nx-msg-chat" :style="themeStyles.card">
          <div class="nx-msg-head">
            <div class="nx-msg-head-l">
              <text class="nx-msg-title" :style="themeStyles.text">{{ activeMsgSession ? activeMsgSession.name : '未选择会话' }}</text>
              <div v-if="activeMsgSession && activeMsgSession.role" class="nx-msg-role" :style="themeStyles.pill">
                <text class="nx-msg-role-t" :style="themeStyles.textDim">{{ activeMsgSession.role }}</text>
              </div>
            </div>
            <text class="nx-msg-action" :style="themeStyles.accentText" @click="loadMsgSessions()">{{ msgLoading ? '刷新中…' : '刷新' }}</text>
          </div>
          <scroller
            ref="msgBubblesScroller"
            class="nx-msg-bubbles"
            @scroll="onMsgScroll"
            @scrolltoupper="onMsgScrollTop"
          >
            <div v-if="msgItems.length && (msgHasMore || msgLoadingMore)" class="nx-msg-more" @click="loadOlderMsgs">
              <text class="nx-msg-more-t" :style="themeStyles.textMuted" @click="loadOlderMsgs">{{ msgLoadingMore ? '加载更早消息…' : '下滑或点击加载更早消息' }}</text>
            </div>
            <div v-else-if="msgItems.length && !msgHasMore" class="nx-msg-more">
              <text class="nx-msg-more-t" :style="themeStyles.textMuted">已显示全部消息</text>
            </div>
            <div
              v-for="it in msgItems"
              :key="it.key"
              :class="it.fromMe ? 'nx-msg-bwrap-r' : 'nx-msg-bwrap-l'"
            >
              <div class="nx-msg-bubble" :style="it.fromMe ? themeStyles.accentBox : themeStyles.pill">
                <text class="nx-msg-bubble-t" :style="themeStyles.text">{{ it.text }}</text>
              </div>
              <text class="nx-msg-btime" :style="themeStyles.textMuted">{{ it.time }}</text>
            </div>
            <div v-if="!msgItems.length" class="empty">
              <text class="empty-text" :style="themeStyles.textDim">{{ msgStatus || '暂无聊天记录' }}</text>
            </div>
            <div ref="msgBottomAnchor" class="nx-msg-bottom"></div>
          </scroller>
          <div class="nx-msg-input-bar">
            <div class="nx-msg-input" :style="themeStyles.pill" @click="onComposeMsg">
              <text class="nx-msg-input-t" :style="msgDraft ? themeStyles.text : themeStyles.textDim">{{ msgDraft || (activeMsgSession ? ('发送私信给 ' + activeMsgSession.name + '…') : '选择左侧会话后发私信') }}</text>
            </div>
            <div class="nx-msg-send" :style="themeStyles.accentBg" @click="onSendMsg">
              <text class="nx-msg-send-t">{{ msgSending ? '发送中' : '发送' }}</text>
            </div>
          </div>
        </div>
      </div>

      <!-- 我的：Bento 磨砂双栏布局 -->
      <div v-else-if="tab === 'mine' && mineView === 'info'" class="nx-mine-wrap" :style="L.contentNext">
        <template v-if="!profile">
          <div class="nx-mine-left" :style="themeStyles.card">
            <div class="nx-mine-idrow">
              <div class="nx-mine-ava" :style="themeStyles.accentBox">
                <text class="nx-mine-ava-t" :style="themeStyles.accentText">B</text>
              </div>
              <div>
                <text class="nx-mine-name" :style="themeStyles.text">{{ profileStatus === '验证中…' ? '正在验证登录态…' : '未登录 B 站账号' }}</text>
                <text class="nx-mine-uid" :style="themeStyles.textDim">扫码登录后解锁个人主页与私信</text>
              </div>
            </div>
            <div class="nx-mine-btns">
              <div class="nx-msg-send" :style="s2(themeStyles.accentBg, { flexGrow: 1 })" @click="onGoLogin">
                <text class="nx-msg-send-t">扫码登录 B 站账号</text>
              </div>
            </div>
          </div>
          <div class="nx-mine-right">
            <div class="nx-mine-bento-row">
              <div class="nx-mine-bento" :style="guestCacheOpen ? themeStyles.accentBox : themeStyles.card" @click="onToggleGuestCache">
                <text class="nx-mine-bento-t" :style="guestCacheOpen ? themeStyles.accentText : themeStyles.text">视频缓存</text>
                <text class="nx-mine-bento-d" :style="themeStyles.textDim">{{ videoCache.length ? '已缓存 ' + videoCache.length + ' 个 →' : '查看缓存视频 →' }}</text>
              </div>
            </div>
            <div v-if="guestCacheOpen" class="nx-mine-recent" :style="themeStyles.card">
              <div class="nx-mine-rec-head">
                <text class="nx-set-title" :style="themeStyles.text">视频缓存（{{ videoCache.length }}）</text>
                <div class="nx-mine-rec-actions">
                  <div v-if="videoCache.length" class="nx-rec-btn" :style="cacheManage ? themeStyles.accentBox : themeStyles.pill" @click="onToggleCacheManage">
                    <text class="nx-rec-btn-t" :style="cacheManage ? themeStyles.accentText : themeStyles.text" @click="onToggleCacheManage">{{ cacheManage ? '完成' : '管理' }}</text>
                  </div>
                  <div class="nx-rec-btn" :style="themeStyles.pill" @click="refreshVideoCacheList">
                    <text class="nx-rec-btn-t" :style="themeStyles.accentText" @click="refreshVideoCacheList">刷新</text>
                  </div>
                </div>
              </div>
              <scroller class="nx-scroll">
                <div v-if="videoCache.length" class="nx-grid4">
                  <div v-for="(it, idx) in videoCache" :key="'gc-' + it.key + '-' + idx" class="nx-card4" :style="mineCardStyle" @click="onTapCachedItem(it)">
                    <image class="nx-thumb4" :src="it.cover" :width="L.numNext.mineCard" :height="L.numNext.mineThumbH" :style="L.mineThumbNext"></image>
                    <div class="nx-card4-body" :style="L.mineCardNext">
                      <text class="nx-card4-title" :style="themeStyles.text">{{ it.title }}</text>
                      <text class="nx-card4-meta" :style="themeStyles.textDim">{{ mySpaceItemMeta(it) }}</text>
                    </div>
                  </div>
                </div>
                <div v-if="!videoCache.length" class="empty">
                  <text class="empty-text" :style="themeStyles.textDim">暂无缓存视频，可在播放页点击下载</text>
                </div>
              </scroller>
            </div>
            <div v-if="!guestCacheOpen" class="nx-set-card" :style="themeStyles.card">
              <text class="nx-set-title" :style="themeStyles.text">登录后可用功能</text>
              <text class="nx-set-sub" :style="themeStyles.textDim">· 云端观看历史同步与续播 · 个人主页投稿与收藏夹 · B 站私信消息收发 · 高画质 1080P60 视频流</text>
            </div>
          </div>
        </template>
        <template v-else>
          <div class="nx-mine-left" :style="themeStyles.card">
            <div>
              <div class="nx-mine-idrow">
                <div class="nx-mine-ava" :style="themeStyles.accentBox">
                  <image v-if="mySpaceFace" class="nx-mine-ava-img" :src="mySpaceFace" :width="42" :height="42"></image>
                  <text v-else class="nx-mine-ava-t" :style="themeStyles.accentText">{{ mySpaceName.slice(0, 1) }}</text>
                </div>
                <div style="flex-grow:1;flex-shrink:1;flex-basis:0%;">
                  <text class="nx-mine-name" :style="themeStyles.text">{{ mySpaceName }}</text>
                  <text class="nx-mine-uid" :style="themeStyles.textDim">Lv.{{ mySpaceLevel }} · UID {{ profile.mid }}</text>
                </div>
              </div>
              <div class="nx-mine-stats">
                <div class="nx-mine-stat" :style="themeStyles.pill">
                  <text class="nx-mine-stat-num" :style="themeStyles.text">{{ mySpace.follower || 0 }}</text>
                  <text class="nx-mine-stat-lbl" :style="themeStyles.textDim">粉丝</text>
                </div>
                <div class="nx-mine-stat" :style="themeStyles.pill">
                  <text class="nx-mine-stat-num" :style="themeStyles.text">{{ mySpace.archiveCount || 0 }}</text>
                  <text class="nx-mine-stat-lbl" :style="themeStyles.textDim">投稿</text>
                </div>
                <div class="nx-mine-stat" :style="themeStyles.pill">
                  <text class="nx-mine-stat-num" :style="themeStyles.text">{{ mySpace.likeNum || 0 }}</text>
                  <text class="nx-mine-stat-lbl" :style="themeStyles.textDim">获赞</text>
                </div>
              </div>
            </div>
            <div class="nx-mine-btns">
              <div class="nx-mine-btn" :style="themeStyles.pill" @click="onRefreshProfile">
                <text class="nx-mine-btn-t" :style="themeStyles.text">{{ profileStatus || '刷新登录态' }}</text>
              </div>
              <div class="nx-mine-logout" @click="onTapMineLogout">
                <text class="nx-mine-logout-t">退出</text>
              </div>
            </div>
          </div>

          <div class="nx-mine-right">
            <div class="nx-mine-bento-row">
              <div class="nx-mine-bento" :style="mySpace.order === 'history' ? themeStyles.accentBox : themeStyles.card" @click="setMySpaceOrder('history')">
                <text class="nx-mine-bento-t" :style="mySpace.order === 'history' ? themeStyles.accentText : themeStyles.text">观看历史</text>
                <text class="nx-mine-bento-d" :style="themeStyles.textDim">云端进度续播 →</text>
              </div>
              <div class="nx-mine-bento" :style="mySpace.order === 'dynamic' ? themeStyles.accentBox : themeStyles.card" @click="setMySpaceOrder('dynamic')">
                <text class="nx-mine-bento-t" :style="mySpace.order === 'dynamic' ? themeStyles.accentText : themeStyles.text">动态</text>
                <text class="nx-mine-bento-d" :style="themeStyles.textDim">关注最新动态 →</text>
              </div>
              <div class="nx-mine-bento" :style="mySpace.order === 'pubdate' ? themeStyles.accentBox : themeStyles.card" @click="setMySpaceOrder('pubdate')">
                <text class="nx-mine-bento-t" :style="mySpace.order === 'pubdate' ? themeStyles.accentText : themeStyles.text">我的投稿</text>
                <text class="nx-mine-bento-d" :style="themeStyles.textDim">最新发布列表 →</text>
              </div>
              <div class="nx-mine-bento" :style="mySpace.order === 'stow' ? themeStyles.accentBox : themeStyles.card" @click="setMySpaceOrder('stow')">
                <text class="nx-mine-bento-t" :style="mySpace.order === 'stow' ? themeStyles.accentText : themeStyles.text">最多收藏</text>
                <text class="nx-mine-bento-d" :style="themeStyles.textDim">高收藏投稿 →</text>
              </div>
              <div class="nx-mine-bento" :style="mySpace.order === 'cache' ? themeStyles.accentBox : themeStyles.card" @click="setMySpaceOrder('cache')">
                <text class="nx-mine-bento-t" :style="mySpace.order === 'cache' ? themeStyles.accentText : themeStyles.text">视频缓存</text>
                <text class="nx-mine-bento-d" :style="themeStyles.textDim">{{ videoCache.length ? '已缓存 ' + videoCache.length + ' 个 →' : '离线观看 →' }}</text>
              </div>
            </div>

            <div class="nx-mine-recent" :style="themeStyles.card">
              <div class="nx-mine-rec-head">
                <text class="nx-set-title" :style="themeStyles.text">{{ mineRecTitle }}</text>
                <div class="nx-mine-rec-actions">
                  <div v-if="mySpace.order === 'cache' && mySpace.items.length" class="nx-rec-btn" :style="cacheManage ? themeStyles.accentBox : themeStyles.pill" @click="onToggleCacheManage">
                    <text class="nx-rec-btn-t" :style="cacheManage ? themeStyles.accentText : themeStyles.text" @click="onToggleCacheManage">{{ cacheManage ? '完成' : '管理' }}</text>
                  </div>
                  <div class="nx-rec-btn" :style="themeStyles.pill" @click="refreshMySpace">
                    <text class="nx-rec-btn-t" :style="themeStyles.accentText" @click="refreshMySpace">{{ mySpace.loading ? '加载中…' : '刷新' }}</text>
                  </div>
                </div>
              </div>
              <scroller ref="mySpaceScroller" class="nx-scroll" loadmoreoffset="60" @scroll="onMySpaceScroll" @loadmore="onMySpaceLoadMore" @scrolltolower="onMySpaceLoadMore">
                <div v-if="mySpace.items.length" class="nx-grid4">
                  <div v-for="(it, idx) in mySpace.items" :key="'my-' + idx" class="nx-card4" :style="mineCardStyle" @click="mySpace.order === 'cache' ? onTapCachedItem(it) : onPlayItem(it)">
                    <image class="nx-thumb4" :src="it.cover" :width="L.numNext.mineCard" :height="L.numNext.mineThumbH" :style="L.mineThumbNext"></image>
                    <div class="nx-card4-body" :style="L.mineCardNext">
                      <text class="nx-card4-title" :style="themeStyles.text">{{ it.title }}</text>
                      <text class="nx-card4-meta" :style="themeStyles.textDim">{{ mySpaceItemMeta(it) }}</text>
                    </div>
                  </div>
                </div>
                <div v-if="mySpace.items.length && mySpace.loading" class="empty">
                  <text class="empty-text" :style="themeStyles.textDim">{{ mySpace.status || '加载中…' }}</text>
                </div>
                <div v-else-if="mySpace.items.length && (mySpace.items.length < mySpaceAllCount || !mySpace.noMore)" class="empty" @click="onMySpaceLoadMore">
                  <text class="empty-text" :style="themeStyles.accentText">{{ mySpace.status ? (mySpace.status + ' · 点击重试') : '点击加载更多' }}</text>
                </div>
                <div v-else-if="mySpace.items.length && mySpace.noMore" class="empty">
                  <text class="empty-text" :style="themeStyles.textDim">没有更多了</text>
                </div>
                <div v-if="!mySpace.items.length" class="empty">
                  <text class="empty-text" :style="themeStyles.textDim">{{ mySpaceEmptyText }}</text>
                </div>
              </scroller>
            </div>
          </div>
        </template>
      </div>

      <!-- 退出登录二次确认弹窗 -->
      <div v-else-if="tab === 'mine' && mineView === 'logout'" class="mine-logout-wrap" :style="L.contentNext">
        <div class="mine-confirm-card" :style="themeStyles.card">
          <text class="mine-confirm-title" :style="themeStyles.text">确认退出登录？</text>
          <text class="mine-confirm-sub" :style="themeStyles.textDim">当前账号：{{ profile ? profile.uname : '' }}{{ profile && profile.mid ? '（mid ' + profile.mid + '）' : '' }}</text>
          <text class="mine-confirm-desc" :style="themeStyles.textDim">退出后将清除本地登录凭证，个人主页、私信与云端观看历史将需重新扫码登录。</text>
          <div class="mine-confirm-btns">
            <div class="mine-confirm-btn" :style="themeStyles.pill" @click="onCancelLogout">
              <text class="mine-confirm-btn-t" :style="themeStyles.text" @click="onCancelLogout">取消</text>
            </div>
            <div class="mine-confirm-btn mine-confirm-btn-danger" :style="themeStyles.accentBg" @click="onConfirmLogout">
              <text class="mine-confirm-btn-t mine-confirm-btn-t-danger" @click="onConfirmLogout">确认退出</text>
            </div>
          </div>
        </div>
      </div>

      <!-- 设置页：左栏分类 + 右栏磨砂设置卡 -->
      <div v-else-if="tab === 'setting'" class="nx-set-wrap" :style="L.contentNext">
        <div class="nx-set-cats">
          <div class="nx-set-cat" :style="settingsCat === 'app' ? themeStyles.accentBox : themeStyles.card" @click="setSettingsCat('app')">
            <text class="nx-set-cat-t" :style="settingsCat === 'app' ? themeStyles.accentText : themeStyles.text">关于与更新</text>
            <text class="nx-set-cat-d" :style="themeStyles.textDim">v{{ appVersion }} · BiliNext</text>
          </div>
          <div class="nx-set-cat" :style="settingsCat === 'theme' ? themeStyles.accentBox : themeStyles.card" @click="setSettingsCat('theme')">
            <text class="nx-set-cat-t" :style="settingsCat === 'theme' ? themeStyles.accentText : themeStyles.text">外观与主题</text>
            <text class="nx-set-cat-d" :style="themeStyles.textDim">{{ themeObj.themeName }} · {{ themeObj.frostLabel }}</text>
          </div>
          <div class="nx-set-cat" :style="settingsCat === 'video' ? themeStyles.accentBox : themeStyles.card" @click="setSettingsCat('video')">
            <text class="nx-set-cat-t" :style="settingsCat === 'video' ? themeStyles.accentText : themeStyles.text">视频与解码</text>
            <text class="nx-set-cat-d" :style="themeStyles.textDim">{{ vqText() }}</text>
          </div>
          <div class="nx-set-cat" :style="settingsCat === 'danmaku' ? themeStyles.accentBox : themeStyles.card" @click="setSettingsCat('danmaku')">
            <text class="nx-set-cat-t" :style="settingsCat === 'danmaku' ? themeStyles.accentText : themeStyles.text">弹幕与字幕</text>
            <text class="nx-set-cat-d" :style="themeStyles.textDim">{{ dmSettingText }} · {{ cc.on ? '字幕开' : '字幕关' }}</text>
          </div>
        </div>

        <scroller class="nx-set-body">
          <!-- 关于与更新 -->
          <template v-if="settingsCat === 'app'">
            <div class="nx-set-card-row" :style="themeStyles.card" @click="onOpenSponsor">
              <div>
                <text class="nx-set-title" :style="themeStyles.text">赞助开发者，赞赏页能留言提需求</text>
                <text class="nx-set-sub" :style="themeStyles.textDim">点击弹窗展示微信赞赏二维码 · 感谢支持</text>
              </div>
              <text class="mine-value" :style="themeStyles.accentText">查看 ›</text>
            </div>
            <div class="nx-set-card-row" :style="themeStyles.card" @click="onCheckUpdateTap">
              <div>
                <text class="nx-set-title" :style="themeStyles.text">BiliNext · v{{ appVersion }}</text>
                <text class="nx-set-sub" :style="themeStyles.textDim">RK3562 aarch64 · Falcon QuickJS · MPP 硬解</text>
              </div>
              <text class="mine-value" :style="themeStyles.accentText">检查更新 ›</text>
            </div>
            <div class="nx-set-card-row" :style="themeStyles.card" @click="onOpenAnnList">
              <div>
                <text class="nx-set-title" :style="themeStyles.text">公告列表</text>
                <text class="nx-set-sub" :style="themeStyles.textDim">查看全部系统公告与普通公告</text>
              </div>
              <text class="mine-value" :style="themeStyles.accentText">查看 ›</text>
            </div>
            <div class="nx-set-card-row" :style="themeStyles.card" @click="onOpenDiag">
              <div>
                <text class="nx-set-title" :style="themeStyles.text">播放自检与日志</text>
                <text class="nx-set-sub" :style="themeStyles.textDim">检测原生播放器模块、画质取流与设备日志</text>
              </div>
              <text class="mine-value" :style="themeStyles.accentText">进入 ›</text>
            </div>
            <div class="nx-set-card-row" :style="themeStyles.card" @click="onRefreshProfile">
              <div>
                <text class="nx-set-title" :style="themeStyles.text">账号登录态</text>
                <text class="nx-set-sub" :style="themeStyles.textDim">{{ profile ? ('已登录 ' + profile.uname) : '当前为匿名态' }}</text>
              </div>
              <text class="mine-value" :style="themeStyles.accentText">{{ profileStatus || '刷新' }} ›</text>
            </div>
            <div class="nx-set-card" :style="themeStyles.card">
              <text class="nx-set-title" :style="themeStyles.text">关于 BiliNext</text>
              <text class="nx-set-sub" :style="themeStyles.textDim">基于 PenBili 架构演进 · 作者 56dz · GPL-3.0 · 第三方客户端与哔哩哔哩无隶属关系</text>
            </div>
          </template>

          <!-- 外观与主题 -->
          <template v-else-if="settingsCat === 'theme'">
            <div class="nx-set-card" :style="themeStyles.card">
              <text class="nx-set-title" :style="themeStyles.text">主题颜色</text>
              <text class="nx-set-sub" :style="themeStyles.textDim">实时联动导航高亮、私信气泡、进度条与设置选中态</text>
              <div class="nx-swatch-row">
                <div
                  v-for="tp in themePresets"
                  :key="tp.id"
                  class="nx-swatch"
                  :style="themeId === tp.id ? themeStyles.accentBox : themeStyles.pill"
                  @click="onPickTheme(tp.id)"
                >
                  <div class="nx-swatch-dot" :style="{ backgroundColor: tp.hex }"></div>
                  <text class="nx-swatch-name" :style="themeId === tp.id ? s2(themeStyles.accentText, { fontWeight: '600' }) : themeStyles.text">{{ tp.name }}</text>
                </div>
              </div>
            </div>
            <div class="nx-set-card-row" :style="themeStyles.card">
              <div>
                <text class="nx-set-title" :style="themeStyles.text">磨砂玻璃通透度</text>
                <text class="nx-set-sub" :style="themeStyles.textDim">调节卡片透明度与顶边 1px 高光对比</text>
              </div>
              <div class="nx-frost-row" :style="themeStyles.pill">
                <div
                  v-for="fp in frostList"
                  :key="fp.id"
                  class="nx-frost-btn"
                  :style="frostId === fp.id ? themeStyles.accentBox : {}"
                  @click="onPickFrost(fp.id)"
                >
                  <text class="nx-frost-t" :style="frostId === fp.id ? s2(themeStyles.accentText, { fontWeight: '600' }) : themeStyles.textDim">{{ fp.label }}</text>
                </div>
              </div>
            </div>
          </template>

          <!-- 视频与解码 -->
          <template v-else-if="settingsCat === 'video'">
            <div class="nx-set-card-row" :style="themeStyles.card" @click="onCyclePlayerMode">
              <div>
                <text class="nx-set-title" :style="themeStyles.text">播放器内核</text>
                <text class="nx-set-sub" :style="themeStyles.textDim">首选内置播放器（支持防盗链头、弹幕与高画质）；系统播放器仅作兼容备选，部分视频或机型可能不可用</text>
              </div>
              <text class="mine-value" :style="themeStyles.accentText">{{ playerModeText() }} ›</text>
            </div>
            <div class="nx-set-card-row" :style="themeStyles.card" @click="onCycleVideoQuality">
              <div>
                <text class="nx-set-title" :style="themeStyles.text">首选点播画质</text>
                <text class="nx-set-sub" :style="themeStyles.textDim">DASH 分离流自动匹配最高可用档（优先 AVC）</text>
              </div>
              <text class="mine-value" :style="themeStyles.accentText">{{ vqText() }} ›</text>
            </div>
            <div class="nx-set-card-row" :style="themeStyles.card" @click="onCycleLiveQuality">
              <div>
                <text class="nx-set-title" :style="themeStyles.text">直播画质</text>
                <text class="nx-set-sub" :style="themeStyles.textDim">本机 MPP 硬解直连 FLV 流</text>
              </div>
              <text class="mine-value" :style="themeStyles.accentText">{{ lqText() }} ›</text>
            </div>
            <div class="nx-set-card-row" :style="themeStyles.card" @click="onToggleAutoRotatePortrait">
              <div>
                <text class="nx-set-title" :style="themeStyles.text">竖屏视频自动旋转</text>
                <text class="nx-set-sub" :style="themeStyles.textDim">识别到竖屏视频（高大于宽）时自动旋转画面并切换竖屏布局</text>
              </div>
              <text class="mine-value" :style="themeStyles.accentText">{{ autoRotatePortraitText() }} ›</text>
            </div>
            <div class="nx-set-card-row" :style="themeStyles.card" @click="onToggleScreenOffPlay">
              <div>
                <text class="nx-set-title" :style="themeStyles.text">息屏播放</text>
                <text class="nx-set-sub" :style="themeStyles.textDim">息屏或切后台时保持音频继续播放，亮屏后自动恢复视频画面</text>
              </div>
              <text class="mine-value" :style="themeStyles.accentText">{{ screenOffPlayText() }} ›</text>
            </div>
          </template>

          <!-- 弹幕与字幕 -->
          <template v-else-if="settingsCat === 'danmaku'">
            <div class="nx-set-card-row" :style="themeStyles.card" @click="onDmToggle">
              <div>
                <text class="nx-set-title" :style="themeStyles.text">弹幕显示</text>
                <text class="nx-set-sub" :style="themeStyles.textDim">切换弹幕区域与开关</text>
              </div>
              <text class="mine-value" :style="themeStyles.accentText">{{ dmSettingText }} ›</text>
            </div>
            <div class="nx-set-card-row" :style="themeStyles.card" @click="onDmSizeToggle">
              <div>
                <text class="nx-set-title" :style="themeStyles.text">弹幕字号</text>
                <text class="nx-set-sub" :style="themeStyles.textDim">小 / 中 / 大三档轮转</text>
              </div>
              <text class="mine-value" :style="themeStyles.accentText">{{ dmSizeText }} ›</text>
            </div>
            <div class="nx-set-card-row" :style="themeStyles.card" @click="onCcToggle">
              <div>
                <text class="nx-set-title" :style="themeStyles.text">CC 字幕开关</text>
                <text class="nx-set-sub" :style="themeStyles.textDim">{{ ccSettingHint }}</text>
              </div>
              <text class="mine-value" :style="themeStyles.accentText">{{ cc.on ? '开' : '关' }} ›</text>
            </div>
            <template v-if="ccLangOptions.length > 1">
              <div class="nx-set-card-row" :style="themeStyles.card" @click="onCcPickLang('')">
                <text class="nx-set-title" :style="themeStyles.text">字幕语言 · 自动</text>
                <text class="mine-value" :style="themeStyles.accentText">{{ cc.lan ? '' : '已选' }}</text>
              </div>
              <div
                v-for="o in ccLangOptions"
                :key="'cl-' + o.lan"
                class="nx-set-card-row"
                :style="themeStyles.card"
                @click="onCcPickLang(o.lan)"
              >
                <text class="nx-set-title" :style="themeStyles.text">{{ o.label }}</text>
                <text class="mine-value" :style="themeStyles.accentText">{{ cc.lan === o.lan ? '已选' : (o.count > 1 ? o.count + ' 条' : '') }}</text>
              </div>
            </template>
            <div v-else class="nx-set-card-row" :style="themeStyles.card" @click="onCcLanTap">
              <div>
                <text class="nx-set-title" :style="themeStyles.text">字幕语言</text>
                <text class="nx-set-sub" :style="themeStyles.textDim">多语种轨道自动切换</text>
              </div>
              <text class="mine-value" :style="themeStyles.accentText">{{ ccLanText }} ›</text>
            </div>
          </template>
        </scroller>
      </div>

      <!-- 扫码视图：二维码真正水平居中（左右等宽弹力列夹持），状态/按钮在左列 -->
      <div v-else-if="(tab === 'mine' && mineView === 'qr') || tab === 'qr'" class="qr-wrap" :style="L.contentNext">
        <div class="qr-left">
          <text class="qr-state" :style="themeStyles.text">{{ qr.message }}</text>
          <text class="qr-hint" :style="themeStyles.textDim">打开手机B站 App 扫码</text>
          <text class="qr-hint" :style="themeStyles.textDim">{{ qr.state === 'waiting' ? '剩余 ' + qr.seconds + ' 秒' : '' }}</text>
          <div class="info-spacer"></div>
          <!-- 单一主按钮：等待中=取消（回列表）；过期/出错=重新生成（真语义，此前两个按钮行为重复） -->
          <div class="ctrl qr-btn" :style="themeStyles.card" @click="onQrPrimary">
            <text class="ctrl-text" :style="themeStyles.text">{{ qrPrimaryLabel }}</text>
          </div>
        </div>
        <div class="qr-box">
          <div v-for="(row, ri) in qr.rows" :key="'r' + ri" class="qr-row">
            <div
              v-for="(seg, si) in row"
              :key="'s' + si"
              :class="seg.dark ? 'qr-seg qr-dark ' + seg.cls : 'qr-seg ' + seg.cls"
            ></div>
          </div>
        </div>
        <div class="qr-right"></div>
      </div>
    </div>

    <!-- 播放态中列：视频洞 / (字幕带) / 底部控制条。
         【3.5.6 第十四轮】
         · 顶栏删掉了 —— 那 18px 直接还给画面（用户要「视频占满，进度条别占地方」）；
         · 视频段与字幕带的高度**不跟控件显隐走**：控制条恒占 seekH，收起时只是
           把内容换成纯黑（DOM 高度与 native 矩形严格同源）；
         · 只有两种操作会真的改矩形：进/出全屏（只改 x，不改尺寸）和开关字幕
           （18px 让进让出）。X7 的 videoscale caps 在起播时按矩形定死，
           运行期改尺寸必然要重建管线，所以这两条都刻意做成低频、且全屏不改尺寸。 -->
    <!-- 【3.5.6 第二十一轮：全屏不再改任何几何】
         用户明确要求：「点全屏后不对视频位置做任何改动，只把控件挪到右手边」。
         所以这里没有黑边占位、没有第二套视频列 —— .pleft / .pmid / .pright
         三列的位置和宽度在任何状态下都相同，视频洞一个像素都不动。
         全屏只是把左列内容换成纯黑、右列内容换成控制面板。 -->
    <div
      v-if="mode === 'play' && !isPortraitPlay"
      class="pmid"
      :style="midStyle"
    >
      <!-- 【3.5.6 第十四轮：顶栏删除】
           用户原话：「把视频放大，占满视频区，本身就没有多大的地方，进度条还占些」。
           这块 3.34:1 的屏上，16:9 永远高度受限，省下的每一像素都直接变成画面宽度
           （以 X7 936x280、中列 457、控制条 32 为例）：
             顶栏 18 + 视频 230 + 控制条 32  → 画面 409x230   （第十轮）
             顶栏  0 + 视频 248 + 控制条 32  → 画面 441x248   （本轮，面积 +16%）
           顶栏原来的四件事都有了新去处：
             · 标题      → 左列顶部本来就有；
             · 暂停标记  → 控制条的播放键（暂停态实心品牌粉）；
             · ±10s      → 移进控制条（-1m/+1m 去掉，拖进度条比点两次快）；
             · 返回      → 只在全屏态出现，放控制条最左（普通态左列有返回）。
           代价：暂停时画面正中不会再有「已暂停」胶囊 —— 那本来也压不到画面上
           （KMS 平面在 UI 之上），只是少了画面上方一行提示。 -->
      <!-- 直播态没有控件：视频区吃掉整个中列（见 base.less .pvideo-live）。
           注意 KMS 平面是硬件 overlay，尺寸由 native 的 render-rectangle 决定，
           这里的 class 只管 falcon 侧「挖孔」占位（hole）的几何 —— 两者必须一致，
           否则点击热区与画面对不上。 -->
      <div class="pstage" :style="stageStyle">
      <div :class="isLivePlay ? 'pvideo pvideo-live' : 'pvideo'" :style="videoBoxStyle" @click="onVideoTap" @touchstart="onVideoTS" @touchmove="onVideoTM" @touchend="onVideoTE" @touchcancel="onVideoTC">
        <!-- hole 是视频平面上的透明占位，必须**自己**也绑 click —— falcon 的点击
             不一定从子节点冒泡到父容器，真机实测只绑父级会有一半面积点不动。 -->
        <template v-if="holeVisible">
          <div v-if="overlayHoleLayout.top > 0" class="pvideo-pad" :style="overlayHoleLayout.topStyle" @click="onVideoTap"></div>
          <div v-if="overlayHoleLayout.holeH > 0" class="pvideo-mid" :style="overlayHoleLayout.midRowStyle">
            <div class="pvideo-pad" :style="overlayHoleLayout.leftStyle" @click="onVideoTap"></div>
            <video :class="isLivePlay ? 'video-hole video-hole-live' : 'video-hole'" :style="overlayHoleLayout.holeStyle" @click="onVideoTap" @touchstart="onVideoTS" @touchmove="onVideoTM" @touchend="onVideoTE" @touchcancel="onVideoTC"></video>
            <div class="pvideo-pad" :style="overlayHoleLayout.rightStyle" @click="onVideoTap"></div>
          </div>
          <div v-if="overlayHoleLayout.bot > 0" class="pvideo-pad" :style="overlayHoleLayout.botStyle" @click="onVideoTap"></div>
          <div v-if="dmUiVisible && !ui.side" class="dm-layer" :style="dmLayerStyle" @click="onVideoTap">
            <div v-for="lane in dm.uiLanes" :key="lane.idx" class="dm-lane" :style="lane.style">
              <text
                v-for="it in lane.items"
                :key="it.idStr"
                :class="dmItemClass"
                :style="it.style"
              >{{ it.content }}</text>
            </div>
          </div>
          <div v-if="ccOverlayVisible" class="cc-overlay" :style="ccOverlayStyle" @click="onVideoTap">
            <text class="cc-text">{{ subtitleText }}</text>
          </div>
          <div v-if="popupBarVisible" class="poverlay-bar" :style="overlayBarStyle">
            <div class="pob-btn" :style="themeStyles.accentBg" @click="onTogglePlay">
              <image class="pob-ic" :src="play.state === 'playing' ? ic.pause : ic.play" :width="18" :height="18" @click="onTogglePlay"></image>
            </div>
            <text v-if="!isLivePlay" class="cb-time cb-time-lead" :style="themeStyles.accentText">{{ playCurText }}</text>
            <seekbar
              v-if="!isLivePlay"
              class="cb-seek"
              :style="overlayTrackStyle"
              :min="0"
              :max="seekBarMax"
              :step="1"
              :value="seekBarValue"
              :activeColor="seekActiveColor"
              :backgroundColor="seekTrackColor"
              :handleColor="seekHandleColor"
              :handleInnerColor="seekActiveColor"
              :trackSize="seekTrackPx"
              :handleSize="seekHandlePx"
              @changing="onSeekChanging"
              @change="onSeekChange"
            ></seekbar>
            <text v-if="!isLivePlay" class="cb-time">{{ playDurText }}</text>
            <div v-if="isLivePlay" class="cb-live-spacer">
              <text class="cb-live-tag">直播中</text>
            </div>
            <div class="pob-fs" @click="onToggleFullscreen">
              <text class="pob-fs-t" @click="onToggleFullscreen">{{ ui.side ? '退出' : '全屏' }}</text>
            </div>
          </div>
        </template>
        <!-- 音频播放界面（后台/听视频模式，复用视频播放进度条 + 中间字幕 + 定时关闭入口） -->
        <div v-if="!holeVisible && listenUiOn" class="audio-stage" :style="videoBoxStyle">
          <div class="audio-cc-wrap" @click="onAudioStageTap">
            <template v-if="audioSubtitleLines.length > 0">
              <text
                v-for="ln in audioSubtitleLines"
                :key="'acc' + ln.index"
                :class="ln.active ? 'audio-cc-line audio-cc-line-on' : 'audio-cc-line audio-cc-line-dim'"
                :style="ln.active ? themeStyles.playText : themeStyles.playTextDim"
                @click="onAudioStageTap"
              >{{ ln.text }}</text>
            </template>
            <template v-if="audioSubtitleLines.length === 0">
              <text class="audio-cc-empty" :style="themeStyles.playTextDim" @click="onAudioStageTap">{{ audioSubtitleHint }}</text>
            </template>
          </div>
          <div class="audio-ctrl-bar" :style="overlayBarStyle">
            <text class="audio-ctrl-status" :style="themeStyles.playTextDim">{{ audioStatusBadge }}</text>
            <div
              class="audio-timer-btn"
              :style="(sleepTimer.active || sleepTimer.pickerOpen) ? themeStyles.accentBox : themeStyles.playPill"
              @click="onTapSleepTimerBtn"
            >
              <text
                class="audio-timer-t"
                :style="(sleepTimer.active || sleepTimer.pickerOpen) ? themeStyles.accentText : themeStyles.playText"
                @click="onTapSleepTimerBtn"
              >{{ sleepBtnLabel }}</text>
            </div>
          </div>
          <div class="poverlay-bar" :style="overlayBarStyle">
            <div class="pob-btn" :style="themeStyles.accentBg" @click="onTogglePlay">
              <image class="pob-ic" :src="play.state === 'playing' ? ic.pause : ic.play" :width="18" :height="18" @click="onTogglePlay"></image>
            </div>
            <text v-if="!isLivePlay" class="cb-time cb-time-lead" :style="themeStyles.accentText">{{ playCurText }}</text>
            <seekbar
              v-if="!isLivePlay"
              class="cb-seek"
              :style="overlayTrackStyle"
              :min="0"
              :max="seekBarMax"
              :step="1"
              :value="seekBarValue"
              :activeColor="seekActiveColor"
              :backgroundColor="seekTrackColor"
              :handleColor="seekHandleColor"
              :handleInnerColor="seekActiveColor"
              :trackSize="seekTrackPx"
              :handleSize="seekHandlePx"
              @changing="onSeekChanging"
              @change="onSeekChange"
            ></seekbar>
            <text v-if="!isLivePlay" class="cb-time">{{ playDurText }}</text>
            <div v-if="isLivePlay" class="cb-live-spacer">
              <text class="cb-live-tag">直播中</text>
            </div>
            <div class="pob-fs" @click="onToggleFullscreen">
              <text class="pob-fs-t" @click="onToggleFullscreen">{{ ui.side ? '退出' : '全屏' }}</text>
            </div>
          </div>
        </div>
        <!-- 取流中：整块视频区是 UI 像素（holeVisible=false），仅显示居中文字提示。 -->
        <div v-if="!holeVisible && !listenUiOn" :class="isLivePlay ? 'play-idle play-idle-live' : 'play-idle'" :style="videoBoxStyle" @click="onVideoTap" @touchstart="onVideoTS" @touchmove="onVideoTM" @touchend="onVideoTE" @touchcancel="onVideoTC">
          <text class="play-idle-text">{{ play.state === 'loading' ? (play.note || '正在加载视频…') : (play.note || idleText) }}</text>
        </div>
      </div>
      <!-- 【CC 字幕带：18px 单行】
           KMS 视频平面 zpos 高于 Falcon UI，文字压不到画面上（见 play_chrome.js
           文件头），所以字幕必须占一段真实的 UI 像素。
           它在「字幕开着且有 cue」时占 18px（ccActive → bands.cc），
           渲染条件只看几何（ccBarVisible === bands.cc > 0）：
             · 默认（未登录 / 无 CC）→ 高度 0，视频洞 280，画面 498x280（最大）；
             · 开字幕         → 占 18px，视频洞 262，画面 466x262。
           **没有台词时也要渲染这条黑带**（内容为空）：带子已经从画面里让出来了，
           不画就是一块透明洞，上一屏的像素会从这里透出来（第十九轮真机
           「全屏多出一条进度条」就是这条缝）。
           这一次重建只在开/关字幕时发生（低频操作），换来的是默认状态下画面
           比"恒定留一条字幕带"大 18px —— 这笔账在 docs/player-chrome.md §12 里。 -->
      <div v-if="ccBarVisible" class="cc-bar" :style="ccBarStyle">
        <text class="cc-text">{{ subtitleText }}</text>
      </div>
      </div>
      <!-- 【3.5.12】中列不再有底部条：进度条搬去右列评论区顶部（.pright-bar）。
           用户 m19885：「把进度条移至评论区的最上方，固定在上方，不随评论区滑动」
           + 「视频画面尽量覆盖整个播放区」。两件事是同一件事 —— 那 24px 一离开
           中列，中列整条高度都还给画面，16:9 画面正好铺满，左右黑边自己消失。
           中列现在只有「视频洞 + 字幕带」两段，bands.bar 恒为 0。 -->
    </div>

    <!-- 播放态右列（用户手绘稿 m11950）：上=评论区(240)，下=输入框+发送按钮(26)。
         点收藏按钮时整栏被收藏夹选择覆盖，上方有退出按钮，退出恢复评论区。
         直播态整列隐藏（用户反馈 m07570-3「直播界面不应该出现评论区」）：
         直播的评论流与点播不同族（弹幕式、实时滚动），复用点播评论区语义不对；
         而且三个按钮（含收藏）在直播态已隐藏，favOverlay 永远不会被打开，
         整列一起隐藏是安全的。隐藏后中列视频区靠 .pvideo-live 撑满 266px。 -->
    <div v-if="mode === 'play' && !isLivePlay && !isPortraitPlay" class="pright" :style="s2(L.playRight, s2(themeStyles.playPanel, { opacity: playSideOpacity }))">
      <!-- 【3.5.6 第二十一轮：全屏 = 只换右列内容，不动视频】
           用户要求：点全屏后不对视频位置做任何改动，把进度条 / 播放 / 退出全屏 /
           互动选项挪到右手边。所以这一列在任何状态下都占着同样的像素，
           全屏时内容换成控制面板，中列和视频洞完全不受影响。 -->
      <!-- 【3.5.13】沉浸占位：同宽同高纯黑，理由同左列 .pside-fill。 -->
      <div v-if="ui.side" class="pside-clear" :style="L.playRight" @click="onVideoTap" @touchstart="onVideoTS" @touchmove="onVideoTM" @touchend="onVideoTE" @touchcancel="onVideoTC">
        <video class="pside-clear-v" :style="L.playRight"></video>
      </div>
      <!-- 【互动视频】每段选项面板。falcon 没有可靠 z-index，所以与收藏夹一样
           采用「整栏替换」而不是浮层：选项可见时评论区让位，点「收起」再换回。 -->
      <!-- 【第二十八轮】四条分支改成显式互斥的独立 v-if。
           falcon 对跨 <template>/<div> 的 v-else-if / v-else 链支持不稳：
           真机上「沉浸态 = true」时评论区这个 v-else 分支**照样渲染**，
           于是评论列表/输入框和另一块面板叠成一团（用户截图）。
           条件写全、互不依赖，反正它们本来就互斥。 -->
      <template v-if="!ui.side && interact.visible">
        <div class="ip-head" :style="s2(ipHeadStyle, themeStyles.playPanel)">
          <text class="ip-title" :style="themeStyles.playText">{{ interactTitle }}</text>
          <text class="ip-count" :style="themeStyles.accentText">{{ interact.leaf ? '结局' : (interact.countdown > 0 ? interact.countdown + 's' : '选择') }}</text>
        </div>
        <div class="side-body" :style="ipBodyStyle">
          <scroller class="side-scroll" :style="L.rightScroll">
            <div
              v-for="(ch, ci) in interactChoices"
              :key="'ic' + ch.id + '_' + ci"
              :class="ch.isDefault ? 'ip-choice ip-choice-def' : 'ip-choice'"
              :style="s2(L.rightInner, ch.isDefault ? themeStyles.accentBox : themeStyles.playCard)"
              @click="onChoiceTap(ch)"
            >
              <text class="ip-choice-idx" :style="themeStyles.accentText">{{ ci + 1 }}</text>
              <text class="ip-choice-text" :style="themeStyles.playText">{{ ch.option }}</text>
              <text v-if="ch.isDefault" class="ip-choice-tag" :style="themeStyles.accentText">默认</text>
            </div>
            <text v-if="!interactChoices.length && !interact.leaf" class="ip-status" :style="s2(L.rightInner, themeStyles.playTextDim)">{{ interact.autoJump ? '自动连播片段，本段结束自动进入下一段' : '本段没有可点选项，等待自动连播…' }}</text>
            <text class="ip-status" :style="s2(L.rightInner, themeStyles.playTextDim)">{{ interact.status }}</text>
          </scroller>
        </div>
        <div class="ip-foot" :style="s2(ipFootStyle, themeStyles.playPanel)">
          <div v-if="interact.history.length && !interact.noBacktracking" class="ip-btn" :style="themeStyles.playPill" @click="onInteractBack">
            <text class="ip-btn-t" :style="themeStyles.playText">‹ 回退</text>
          </div>
          <div class="ip-btn" :style="themeStyles.playPill" @click="onInteractReplay">
            <text class="ip-btn-t" :style="themeStyles.playText">重播本段</text>
          </div>
          <!-- 同左列那颗键：本稿没有 CC 轨道时连这颗一起收掉，
               否则互动片段里会留一颗点了必然没反应的按钮。 -->
          <div v-if="ccHasTracks" class="ip-btn" :style="themeStyles.playPill" @click="onCcToggle">
            <text class="ip-btn-t" :style="themeStyles.playText">{{ cc.on ? '字幕关' : '字幕开' }}</text>
          </div>
          <div class="ip-btn" :style="themeStyles.playPill" @click="onInteractClose">
            <text class="ip-btn-t" :style="themeStyles.playText">收起</text>
          </div>
        </div>
      </template>
      <!-- 收藏夹覆盖层 -->
      <template v-if="!ui.side && !interact.visible && favOverlay">
        <div class="fav-head" :style="L.rightInner">
          <div class="fav-exit" :style="themeStyles.playPill" @click="closeFavOverlay">
            <text class="fav-exit-text" :style="themeStyles.accentText">‹ 退出</text>
          </div>
          <text class="fav-title" :style="themeStyles.playText">选择收藏夹</text>
        </div>
        <div class="side-body" :style="L.rightScroll">
          <scroller class="side-scroll" :style="L.rightScroll">
            <div
              v-for="f in favFolders"
              :key="'f' + f.id"
              :class="f.has ? 'favrow-sel' : 'favrow'" :style="s2(L.rightInner, f.has ? themeStyles.accentBox : themeStyles.playCard)"
              @click="onFavPick(f)"
            >
              <text :class="f.has ? 'favrow-name-sel' : 'favrow-name'" :style="f.has ? themeStyles.accentText : themeStyles.playText">{{ f.title }}</text>
              <text :class="f.has ? 'favrow-count-sel' : 'favrow-count'" :style="f.has ? themeStyles.accentText : themeStyles.playTextDim">{{ f.count }}</text>
            </div>
            <text v-if="favStatus" class="side-status" :style="s2(L.rightInner, themeStyles.playTextDim)">{{ favStatus }}</text>
          </scroller>
        </div>
      </template>
      <template v-if="!ui.side && !interact.visible && !favOverlay">
      <!-- 定时关闭滚筒时间选择器（右栏整栏替换，返回恢复评论区） -->
      <template v-if="sleepTimer.pickerOpen">
        <div class="sleep-head" :style="s2(sleepHeadStyle, themeStyles.playPanel)">
          <div class="sleep-head-l">
            <text class="sleep-title" :style="themeStyles.playText">定时关闭</text>
            <text v-if="sleepTimer.active" class="sleep-cd" :style="themeStyles.accentText">剩余 {{ sleepRemainText }}</text>
          </div>
          <div class="sleep-close" :style="themeStyles.playPill" @click="closeSleepPicker">
            <text class="sleep-close-t" :style="themeStyles.playText" @click="closeSleepPicker">评论</text>
          </div>
        </div>
        <div class="sleep-col-labels" :style="sleepColLabelsStyle">
          <text class="sleep-col-t" :style="themeStyles.playTextDim">小时</text>
          <text class="sleep-col-t" :style="themeStyles.playTextDim">分钟</text>
        </div>
        <div class="sleep-wheels-row" :style="sleepWheelsRowStyle">
          <scroller
            ref="sleepHourWheel"
            class="sleep-wheel"
            :style="sleepWheelStyle"
            @scroll="onSleepHourScroll"
          >
            <div :style="sleepWheelPadStyle"></div>
            <div
              v-for="h in sleepHours"
              :key="'sh' + h"
              class="sleep-wheel-item"
              :style="h === sleepTimer.wheelHour ? s2(sleepWheelItemStyle, themeStyles.accentBox) : sleepWheelItemStyle"
              @click="onPickSleepHour(h)"
            >
              <text
                :class="sleepWheelTextClass(h, sleepTimer.wheelHour)"
                :style="sleepWheelTextStyle(h, sleepTimer.wheelHour)"
                @click="onPickSleepHour(h)"
              >{{ sleepPad2(h) }}</text>
            </div>
            <div :style="sleepWheelPadStyle"></div>
          </scroller>
          <text class="sleep-colon" :style="themeStyles.playTextDim">:</text>
          <scroller
            ref="sleepMinWheel"
            class="sleep-wheel"
            :style="sleepWheelStyle"
            @scroll="onSleepMinScroll"
          >
            <div :style="sleepWheelPadStyle"></div>
            <div
              v-for="m in sleepMinutes"
              :key="'sm' + m"
              class="sleep-wheel-item"
              :style="m === sleepTimer.wheelMin ? s2(sleepWheelItemStyle, themeStyles.accentBox) : sleepWheelItemStyle"
              @click="onPickSleepMin(m)"
            >
              <text
                :class="sleepWheelTextClass(m, sleepTimer.wheelMin)"
                :style="sleepWheelTextStyle(m, sleepTimer.wheelMin)"
                @click="onPickSleepMin(m)"
              >{{ sleepPad2(m) }}</text>
            </div>
            <div :style="sleepWheelPadStyle"></div>
          </scroller>
        </div>
        <div class="sleep-foot" :style="s2(sleepFootStyle, themeStyles.playPanel)">
          <div class="sleep-btn-sec" :style="themeStyles.playPill" @click="onCancelSleepTimer">
            <text class="sleep-btn-sec-t" :style="themeStyles.playText" @click="onCancelSleepTimer">{{ sleepTimer.active ? '关闭定时' : '取消' }}</text>
          </div>
          <div class="sleep-btn-pri" :style="themeStyles.accentBg" @click="onConfirmSleepTimer">
            <text class="sleep-btn-pri-t" @click="onConfirmSleepTimer">{{ sleepConfirmLabel }}</text>
          </div>
        </div>
      </template>
      <!-- 评论区（默认） -->
      <template v-if="!sleepTimer.pickerOpen">
        <!-- 【3.5.32】进度条已搬到左列（用户 m02342-1），右列不再有第二条。
             右列从「进度条 + 页签 + 评论体 + 输入框」变成「页签 + 简介 + 评论体
             + 输入框」，进度条那 30px 全部还给评论体（见 layout.js 的 rightBodyH）。
             页签 / 评论体 / 输入框三者高度仍严格加满一屏，见 replyBodyStyle。 -->
        <!-- 【分P / 合集】切换栏。只在"真的有得选"时出现（单 P 且无合集 → 不渲染，
             右栏一个像素都不变）。三格等宽：评论 / 分P n / 合集 n。
             高度 22 从评论体里扣（replyBodyStyle），再加上面那条进度条，
             总高仍然 = 视口高。 -->
        <div v-if="epTabsVisible" class="ep-tabs" :style="s2(epTabsStyle, themeStyles.playPanel)">
          <div :class="epTabNow === 'reply' ? 'ep-tab-on' : 'ep-tab'" :style="epTabNow === 'reply' ? themeStyles.accentBox : themeStyles.playPill" @click="onEpTab('reply')">
            <text :class="epTabNow === 'reply' ? 'ep-tab-t ep-tab-t-on' : 'ep-tab-t'" :style="epTabNow === 'reply' ? themeStyles.accentText : themeStyles.playTextDim">评论{{ replyCount ? ' ' + replyCount : '' }}</text>
          </div>
          <div v-if="epHasPages" :class="epTabNow === 'pages' ? 'ep-tab-on' : 'ep-tab'" :style="epTabNow === 'pages' ? themeStyles.accentBox : themeStyles.playPill" @click="onEpTab('pages')">
            <text :class="epTabNow === 'pages' ? 'ep-tab-t ep-tab-t-on' : 'ep-tab-t'" :style="epTabNow === 'pages' ? themeStyles.accentText : themeStyles.playTextDim">{{ epPageLabel }}</text>
          </div>
          <div v-if="epHasSeason" :class="epTabNow === 'season' ? 'ep-tab-on' : 'ep-tab'" :style="epTabNow === 'season' ? themeStyles.accentBox : themeStyles.playPill" @click="onEpTab('season')">
            <text :class="epTabNow === 'season' ? 'ep-tab-t ep-tab-t-on' : 'ep-tab-t'" :style="epTabNow === 'season' ? themeStyles.accentText : themeStyles.playTextDim">{{ epSeasonLabel }}</text>
          </div>
        </div>

        <!-- 评论 -->
        <template v-if="epTabNow === 'reply'">
        <div class="pright-body" :style="replyBodyStyle">
          <scroller class="side-scroll" :style="L.rightScroll">
            <!-- 【3.5.32】评论详情（用户 m02401-2）：点任意一条评论，整个评论区换成
                 那条评论的详情 —— 左上「返回」，下面是作者头像 + 昵称 + 时间，再下面
                 是评论全文，继续往下滑就是这条评论的全部回复。
                 为什么是「整栏替换」而不是弹层：falcon 的 position:absolute / z-index
                 不可靠（见 .ep-tabs 那段注释），右列只有 274 宽，浮层一定盖住输入框。
                 返回是瞬时的 —— 列表数据一直躺在 replies 里，没有重新请求。 -->
            <template v-if="replyDetail">
              <div class="rv-back" :style="themeStyles.playPill" @click="closeReplyDetail">
                <text class="rv-back-t" :style="s2(themeStyles.playText, { fontWeight: '600' })">‹ 返回</text>
              </div>
              <div class="rv-head" :style="L.rightInner" @click="openSpaceFromReply(replyDetail)">
                <image v-if="replyDetail.avatar" class="rv-face" :src="replyDetail.avatar" :width="34" :height="34" @click="openSpaceFromReply(replyDetail)"></image>
                <div class="rv-idcol" @click="openSpaceFromReply(replyDetail)">
                  <text class="rv-name" :style="themeStyles.playText" @click="openSpaceFromReply(replyDetail)">{{ replyDetail.name }}</text>
                  <text class="rv-time" :style="themeStyles.playTextDim">{{ replyTime(replyDetail) }}</text>
                </div>
              </div>
              <text class="rv-msg" :style="s2(L.rightInner, themeStyles.playText)">{{ replyDetail.message }}</text>
              <div class="rv-like" @click="toggleReplyLike(replyDetail)">
                <image class="rv-like-icon" :src="replyDetail.liked ? ic.likeOn : ic.like" :width="15" :height="15"></image>
                <text :class="replyDetail.liked ? 'rv-like-num-on' : 'rv-like-num'" :style="replyDetail.liked ? themeStyles.accentText : themeStyles.playTextDim">{{ formatCount(replyDetail.likes) }}</text>
              </div>
              <text v-if="replyLikeTip" class="rv-like-tip" :style="themeStyles.playTextDim">{{ replyLikeTip }}</text>
              <text v-if="replyOpen.loading && !replyOpen.items.length" class="reply-sub-status" :style="themeStyles.playTextDim">回复加载中…</text>
              <div v-for="ch in replyOpen.items.slice(0, replyOpen.shown)" :key="'rd' + ch.rpid" class="reply-child" :style="themeStyles.playCommentRow">
                <div class="reply-child-user" @click="openSpaceFromReply(ch)">
                  <text class="reply-name" :style="themeStyles.playTextDim" @click="openSpaceFromReply(ch)">{{ ch.name }}</text>
                </div>
                <text class="reply-msg" :style="themeStyles.playText">{{ ch.message }}</text>
                <div class="rv-like-child" @click="toggleReplyLike(ch)">
                  <image class="rv-like-child-icon" :src="ch.liked ? ic.likeOn : ic.like" :width="13" :height="13"></image>
                  <text :class="ch.liked ? 'rv-like-child-num-on' : 'rv-like-child-num'" :style="ch.liked ? themeStyles.accentText : themeStyles.playTextDim">{{ formatCount(ch.likes) }}</text>
                </div>
              </div>
              <div v-if="!replyOpen.loading && (replyOpen.shown < replyOpen.items.length || !replyOpen.noMore)" class="reply-more" :style="themeStyles.playPill" @click="moreChildren">
                <text class="reply-more-text" :style="themeStyles.accentText">更多回复</text>
              </div>
              <text v-if="!replyOpen.items.length && !replyOpen.loading" class="reply-sub-status" :style="themeStyles.playTextDim">暂无回复</text>
            </template>
            <template v-else>
            <!-- 【3.5.32】简介搬到右列评论区最上方（用户 m02342-2）：默认 4 行，点一下
                 展开全文，再点收起；它**在 scroller 里**，所以随评论一起上下滚动
                 （用户原话「简介随评论区滑动」，做成固定块就违背了这条）。
                 【3.6.4 修「点展开简介没反应、仍只 4 行」】折叠靠 lines:4
                 （.desc-text-fold）；展开态**不能靠换类**：falcon 的 lines 是
                 创建期节点属性，同一个 text 节点换 class 撤不掉 lines:4，所以两个
                 态是下面两个独立 text 节点（各带不同 key 强制重建），展开态不带
                 lines，有多长就多高，滚轮自然看得到全文 —— 同 .pdesc-text 的老教训：
                 带 lines 的 text 放进 scroller 会先截断再滚，等于白滚。 -->
            <!-- 【3.6.0】没有简介就整块不渲染（用户反馈：占着一块空框的
                 「（暂无简介）展开简介 ▼」既没有信息、又把下面第一条评论挤下去）。
                 判据是去空白后非空 —— 只填空格/换行的稿子和真没填的一样处理。 -->
            <div v-if="hasDesc" class="desc-box" :style="s2(L.rightInner, themeStyles.playCard)" @click="onDescTap">
              <!-- 两个态必须是两个独立节点 + 不同 key：同 tag 的 v-if/v-else 在
                   Vue2 里是原地 patch 同一个元素，只换 class 撤不掉 lines:4。 -->
              <text v-if="descOpen" :key="'desc-open'" class="desc-text" :style="themeStyles.playText">{{ playDesc }}</text>
              <text v-else :key="'desc-fold'" class="desc-text desc-text-fold" :style="themeStyles.playText">{{ playDesc }}</text>
              <text class="desc-tap" :style="themeStyles.accentText">{{ descOpen ? '收起简介 ▲' : '展开简介 ▼' }}</text>
            </div>
            <text v-if="replyStatus" class="reply-status" :style="themeStyles.playTextDim">{{ replyStatus }}</text>
            <div v-for="rp in replies" :key="'rp' + rp.rpid" class="reply-block reply-block-n" :style="s2(L.rightInner, themeStyles.playCommentRow)">
              <!-- 点头像或昵称 → 进用户主页；点时间或正文 → 进评论详情（均由独立 div 承载 @click，兼容 falcon 事件机制）。 -->
              <div class="reply-item">
                <div class="reply-head" :style="L.replyHead">
                  <div class="reply-user" :style="L.replyUser" @click="openSpaceFromReply(rp)">
                    <image v-if="rp.avatar" class="reply-face" :src="rp.avatar" :width="22" :height="22" @click="openSpaceFromReply(rp)"></image>
                    <text class="reply-name" :style="s2(L.replyName, themeStyles.playTextDim)" @click="openSpaceFromReply(rp)">{{ rp.name }}</text>
                  </div>
                  <!-- 【3.5.32】评论时间（用户 m02342-4）。原来这里只有「▲ 赞数 · n 条回复」，
                       按 m02401-1 全部删掉：三角点赞符号与「查看 N 回复」都不要了，
                       位置让给时间。 -->
                  <div class="reply-time-hit" @click="openReplyDetail(rp)">
                    <text class="reply-time" :style="themeStyles.playTextDim" @click="openReplyDetail(rp)">{{ replyTime(rp) }}</text>
                  </div>
                </div>
                <div class="reply-msg-hit" @click="openReplyDetail(rp)">
                  <text class="reply-msg" :style="themeStyles.playText">{{ rp.message }}</text>
                </div>
              </div>
            </div>
            <div v-if="replies.length && !replyNoMore" class="reply-more" :style="s2(L.rightInner, themeStyles.playPill)" @click="loadMoreReplies">
              <text class="reply-more-text" :style="themeStyles.accentText">{{ replyLoading ? '加载中…' : '加载更多评论' }}</text>
            </div>
            <text v-if="!replies.length && !replyLoading && !replyStatus" class="reply-status" :style="themeStyles.playTextDim">暂无评论</text>
            <text v-if="!replies.length && replyLoading" class="reply-status" :style="themeStyles.playTextDim">评论加载中…</text>
            </template>
          </scroller>
        </div>
        <!-- 输入框 + 发送（用户要求 m11950：右下是输入框，点输入框输入文字，点右侧按钮发送）。
             笔端没有内嵌软键盘，所以点输入框唤起系统输入法，文本回填到框里，再点发送才真正提交。 -->
        <!-- 收起选项后仍要能一键回选项面板：用整行替换输入框，不改任何几何。 -->
        <div v-if="interact.active && !interact.visible && interact.pending" class="pinput" :style="s2(L.rightInput, themeStyles.playPanel)">
          <div class="pinput-box" :style="s2(L.pinBox, themeStyles.playPill)" @click="onInteractOpen">
            <text class="pinput-text" :style="s2(L.pinText, themeStyles.playText)">‹ 显示本段互动选项</text>
          </div>
          <div class="pinput-send" :style="s2(L.pinSend, themeStyles.accentBg)" @click="onComposeReply">
            <text class="pinput-send-text" style="color:#FFFFFF;font-weight:700;">评论</text>
          </div>
        </div>
        <div v-else class="pinput" :style="s2(L.rightInput, themeStyles.playPanel)">
          <div class="pinput-box" :style="s2(L.pinBox, themeStyles.playPill)" @click="onComposeReply">
            <text :class="cinText ? 'pinput-text' : 'pinput-ph'" :style="s2(L.pinText, cinText ? themeStyles.playText : themeStyles.playTextDim)">{{ cinText || (hasLogin ? '发一条友善的评论…' : '未登录 · 不能评论') }}</text>
          </div>
          <div :class="cinText ? 'pinput-send-on' : 'pinput-send'" :style="s2(L.pinSend, themeStyles.accentBg)" @click="onSendReply">
            <text class="pinput-send-text" style="color:#FFFFFF;font-weight:700;">发送</text>
          </div>
        </div>
        </template>

        <!-- 分P列表：同一 bvid 的不同段。行尾是单段时长（不是稿件总时长）。
             点击 → switchEp('page')，复用完整起播流程。
             三个页签用**三个独立 v-if**（不是 v-else-if 链）：falcon 对跨标签
             标签名不同的 v-else 链支持不稳，独立判断最保险，反正三者互斥。 -->
        <scroller v-if="epTabNow === 'pages'" class="ep-list" :style="s2(epListStyle, themeStyles.playPanel)">
          <div
            v-for="(p, i) in ep.pages"
            :key="'pg' + p.cid"
            :class="i === ep.pageIndex ? 'ep-row-on' : 'ep-row'"
            :style="i === ep.pageIndex ? themeStyles.accentBox : themeStyles.playCard"
            @click="switchEp('page', p)"
          >
            <text :class="i === ep.pageIndex ? 'ep-idx ep-idx-on' : 'ep-idx'" :style="i === ep.pageIndex ? themeStyles.accentText : themeStyles.playTextDim">P{{ p.page }}</text>
            <text :class="i === ep.pageIndex ? 'ep-name ep-name-on' : 'ep-name'" :style="i === ep.pageIndex ? themeStyles.accentText : themeStyles.playText">{{ p.title }}</text>
            <text class="ep-dur" :style="themeStyles.playTextDim">{{ epDur(p.durationSec) }}</text>
          </div>
          <text class="ep-note" :style="themeStyles.playTextDim">{{ epSwitchText || ('共 ' + ep.pages.length + ' P · 点任意一段切换') }}</text>
        </scroller>

        <!-- 合集列表：按 section 分组（多节时显示节标题），当前集高亮。
             合集里每一集是**独立的 bvid**，切换会重新取 view + 取流。 -->
        <scroller v-if="epTabNow === 'season'" class="ep-list" :style="s2(epListStyle, themeStyles.playPanel)">
          <text v-if="ep.season" class="ep-head" :style="themeStyles.playText">{{ ep.season.title }} · 共 {{ ep.season.count }} 集</text>
          <template v-for="r in epSeasonRows">
            <text v-if="r.kind === 'sec'" :key="'sc' + r.key" class="ep-sec" :style="themeStyles.playTextDim">{{ r.title }}</text>
            <div
              v-if="r.kind === 'ep'"
              :key="r.key"
              :class="r.on ? 'ep-row-on' : 'ep-row'"
              :style="r.on ? themeStyles.accentBox : themeStyles.playCard"
              @click="switchEp('season', r.row)"
            >
              <text :class="r.on ? 'ep-idx ep-idx-on' : 'ep-idx'" :style="r.on ? themeStyles.accentText : themeStyles.playTextDim">{{ r.on ? '▶' : r.no }}</text>
              <text :class="r.on ? 'ep-name ep-name-on' : 'ep-name'" :style="r.on ? themeStyles.accentText : themeStyles.playText">{{ r.row.title }}</text>
              <text class="ep-dur" :style="themeStyles.playTextDim">{{ r.dur }}</text>
            </div>
          </template>
          <text class="ep-note" :style="themeStyles.playTextDim">{{ epSwitchText || ('第 ' + (epSeasonPos.flat || 1) + ' / ' + (ep.season ? ep.season.count : 0) + ' 集') }}</text>
        </scroller>
      </template>
      </template>
    </div>

    <!-- 直播态右列占位（用户反馈 m07570-3 隐藏评论区后的副作用，必须补）。
         为什么不能只删：holeVisible 为真时根节点套 .page-live（背景透明，让 KMS 视频
         平面透出来 —— 见 base.less 顶部关于 2026-09-24 闪烁的注释）。.pleft 和 .pvideo
         都有自己的不透明底色，但右列 274px 原本靠 .pright 的 @nav-background 遮住。
         一旦 .pright 不渲染，这 274px 就没有任何不透明元素兜底，会把上一屏的 fb 残留
         像素透出来（浏览态列表的封面、图文正文等），看起来像"右侧半屏花了"。
         所以直播态放一个同宽同高、同底色的空占位，几何与 .pright 完全一致。 -->
    <div v-if="isLivePlay && ui.side" class="pside-clear" :style="L.playRight" @click="onVideoTap" @touchstart="onVideoTS" @touchmove="onVideoTM" @touchend="onVideoTE" @touchcancel="onVideoTC"></div>
    <div v-else-if="isLivePlay" class="pright-fill" :style="s2(L.playRight, s2(themeStyles.playPanel, { opacity: playSideOpacity }))"></div>

    <!-- ==================== 竖屏播放页（仿 B 站手机竖屏 Story 布局，3 逻辑列 = 底栏431 + 视频473 + 顶栏56） ==================== -->
    <template v-if="isPortraitPlay">
      <!-- 逻辑左列 → 物理底部（266×431）：磨砂玻璃互动/播控区 或 评论/分P 抽屉 -->
      <div class="pt-slot" :style="s2(L.ptBottomSlot, themeStyles.page)">
        <div v-if="ui.side" class="pside-clear" :style="L.ptBottomSlot" @click="onVideoTap" @touchstart="onVideoTS" @touchmove="onVideoTM" @touchend="onVideoTE" @touchcancel="onVideoTC">
          <video class="pside-clear-v" :style="L.ptBottomSlot" @click="onVideoTap" @touchstart="onVideoTS" @touchmove="onVideoTM" @touchend="onVideoTE" @touchcancel="onVideoTC"></video>
        </div>
        <div v-if="!ui.side" class="pt-inner" :style="s2(L.ptBottomInner, themeStyles.page)">
          <!-- 互动视频选项 -->
          <template v-if="interact.visible">
            <div class="pt-drawer-head">
              <text class="pt-drawer-title" :style="themeStyles.text">{{ interactTitle }}</text>
              <div class="pt-pill" :style="themeStyles.pill" @click="onInteractClose">
                <text class="pt-pill-t" :style="themeStyles.text" @click="onInteractClose">收起</text>
              </div>
            </div>
            <scroller class="pt-scroll" :style="L.ptBottomScroll">
              <div
                v-for="(ch, ci) in interactChoices"
                :key="'ptic' + ch.id + '_' + ci"
                class="pt-choice"
                :style="ch.isDefault ? themeStyles.accentBox : themeStyles.card"
                @click="onChoiceTap(ch)"
              >
                <text class="pt-choice-t" :style="themeStyles.text">{{ (ci + 1) + '. ' + ch.option }}</text>
              </div>
            </scroller>
          </template>

          <!-- 收藏夹选择 -->
          <template v-if="!interact.visible && favOverlay">
            <div class="pt-drawer-head">
              <text class="pt-drawer-title" :style="themeStyles.text">选择收藏夹</text>
              <div class="pt-pill" :style="themeStyles.pill" @click="closeFavOverlay">
                <text class="pt-pill-t" :style="themeStyles.accentText" @click="closeFavOverlay">关闭</text>
              </div>
            </div>
            <scroller class="pt-scroll" :style="L.ptBottomScroll">
              <div
                v-for="f in favFolders"
                :key="'ptf' + f.id"
                class="pt-fav-row"
                :style="s2(L.ptBottomRow, f.has ? themeStyles.accentBox : themeStyles.card)"
                @click="onFavPick(f)"
              >
                <text class="pt-fav-name" :style="f.has ? themeStyles.accentText : themeStyles.text">{{ f.title }}</text>
                <text class="pt-fav-cnt" :style="f.has ? themeStyles.accentText : themeStyles.textDim">{{ f.count }}</text>
              </div>
              <text v-if="favStatus" class="pt-status" :style="themeStyles.textDim">{{ favStatus }}</text>
            </scroller>
          </template>

          <!-- 定时关闭滚筒时间选择器（竖屏底栏） -->
          <template v-if="!interact.visible && !favOverlay && sleepTimer.pickerOpen">
            <div class="sleep-head" :style="sleepHeadStyle">
              <div class="sleep-head-l">
                <text class="sleep-title" :style="themeStyles.text">定时关闭</text>
                <text v-if="sleepTimer.active" class="sleep-cd" :style="themeStyles.accentText">剩余 {{ sleepRemainText }}</text>
              </div>
              <div class="sleep-close" :style="themeStyles.pill" @click="closeSleepPicker">
                <text class="sleep-close-t" :style="themeStyles.text" @click="closeSleepPicker">关闭</text>
              </div>
            </div>
            <div class="sleep-col-labels" :style="sleepColLabelsStyle">
              <text class="sleep-col-t" :style="themeStyles.textDim">小时</text>
              <text class="sleep-col-t" :style="themeStyles.textDim">分钟</text>
            </div>
            <div class="sleep-wheels-row" :style="sleepWheelsRowStyle">
              <scroller
                ref="sleepHourWheel"
                class="sleep-wheel"
                :style="sleepWheelStyle"
                @scroll="onSleepHourScroll"
              >
                <div :style="sleepWheelPadStyle"></div>
                <div
                  v-for="h in sleepHours"
                  :key="'ptsh' + h"
                  class="sleep-wheel-item"
                  :style="h === sleepTimer.wheelHour ? s2(sleepWheelItemStyle, themeStyles.accentBox) : sleepWheelItemStyle"
                  @click="onPickSleepHour(h)"
                >
                  <text
                    :class="sleepWheelTextClass(h, sleepTimer.wheelHour)"
                    :style="sleepWheelTextStyle(h, sleepTimer.wheelHour)"
                    @click="onPickSleepHour(h)"
                  >{{ sleepPad2(h) }}</text>
                </div>
                <div :style="sleepWheelPadStyle"></div>
              </scroller>
              <text class="sleep-colon" :style="themeStyles.textDim">:</text>
              <scroller
                ref="sleepMinWheel"
                class="sleep-wheel"
                :style="sleepWheelStyle"
                @scroll="onSleepMinScroll"
              >
                <div :style="sleepWheelPadStyle"></div>
                <div
                  v-for="m in sleepMinutes"
                  :key="'ptsm' + m"
                  class="sleep-wheel-item"
                  :style="m === sleepTimer.wheelMin ? s2(sleepWheelItemStyle, themeStyles.accentBox) : sleepWheelItemStyle"
                  @click="onPickSleepMin(m)"
                >
                  <text
                    :class="sleepWheelTextClass(m, sleepTimer.wheelMin)"
                    :style="sleepWheelTextStyle(m, sleepTimer.wheelMin)"
                    @click="onPickSleepMin(m)"
                  >{{ sleepPad2(m) }}</text>
                </div>
                <div :style="sleepWheelPadStyle"></div>
              </scroller>
            </div>
            <div class="sleep-foot" :style="sleepFootStyle">
              <div class="sleep-btn-sec" :style="themeStyles.pill" @click="onCancelSleepTimer">
                <text class="sleep-btn-sec-t" :style="themeStyles.text" @click="onCancelSleepTimer">{{ sleepTimer.active ? '关闭定时' : '取消' }}</text>
              </div>
              <div class="sleep-btn-pri" :style="themeStyles.accentBg" @click="onConfirmSleepTimer">
                <text class="sleep-btn-pri-t" @click="onConfirmSleepTimer">{{ sleepConfirmLabel }}</text>
              </div>
            </div>
          </template>

          <!-- Story 主态（未展开评论抽屉）：BiliNext 磨砂玻璃卡片风格 -->
          <template v-if="!interact.visible && !favOverlay && !sleepTimer.pickerOpen && !ptCommentOpen">
            <div class="pt-story-wrap">
              <div class="pt-info-card" :style="themeStyles.card">
                <div class="pt-up-row" @click="openSpaceFromPlay">
                  <image v-if="infoFace" class="pt-up-face" :src="infoFace" :width="28" :height="28" @click="openSpaceFromPlay"></image>
                  <div class="pt-up-meta" @click="openSpaceFromPlay">
                    <text class="pt-up-name" :style="themeStyles.accentText" @click="openSpaceFromPlay">{{ infoUpLine }}</text>
                    <text class="pt-up-note" :style="themeStyles.textMuted">{{ pnoteText || stateLabel }}</text>
                  </div>
                </div>
                <text class="pt-title" :style="themeStyles.text">{{ infoTitle }}</text>
              </div>

              <scroller class="pt-story-desc-scroll">
                <div v-if="hasDesc" class="pt-desc-card" :style="s2(L.ptBottomRow, themeStyles.card)">
                  <text class="pt-story-desc" :style="themeStyles.textDim">{{ playDesc }}</text>
                </div>
                <div class="pt-prev-head">
                  <div class="pt-prev-dot" :style="themeStyles.accentBg"></div>
                  <text class="pt-prev-title" :style="themeStyles.text">热门评论{{ replyCount ? ' · ' + formatCount(replyCount) : '' }}</text>
                </div>
                <div
                  v-for="rp in ptPreviewReplies"
                  :key="'ptprev' + rp.rpid"
                  class="pt-prev-rp"
                  :style="s2(L.ptBottomRow, themeStyles.card)"
                >
                  <div class="pt-rp-head">
                    <text class="pt-rp-name" :style="themeStyles.textDim">{{ rp.name }}</text>
                    <text class="pt-rp-time" :style="themeStyles.textMuted">{{ replyTime(rp) }}</text>
                  </div>
                  <text class="pt-prev-msg" :style="themeStyles.text">{{ rp.message }}</text>
                </div>
                <text v-if="!ptPreviewReplies.length && replyLoading" class="pt-prev-hint" :style="themeStyles.textMuted">评论加载中…</text>
                <text v-if="!ptPreviewReplies.length && !replyLoading" class="pt-prev-hint" :style="themeStyles.textMuted">{{ replyStatus || '暂无评论' }}</text>
                <div v-if="ptPreviewReplies.length" class="pt-prev-hint-box" :style="s2(L.ptBottomRow, themeStyles.pill)">
                  <text class="pt-prev-hint-t" :style="themeStyles.textDim">更多评论请点击评论区按钮查看</text>
                </div>
              </scroller>

              <div class="pt-story-bottom">
                <!-- 4 键互动排：点赞 / 评论(唯一打开评论入口) / 投币 / 收藏 -->
                <div class="pt-act-row">
                  <div class="pt-act-btn" :style="act.like ? themeStyles.accentBox : themeStyles.pill" @click="onToggleLike">
                    <image class="pt-act-ic" :src="act.like ? ic.likeOn : ic.like" :width="22" :height="22" @click="onToggleLike"></image>
                    <text class="pt-act-cnt" :style="act.like ? themeStyles.accentText : themeStyles.textDim" @click="onToggleLike">{{ formatCount(act.likeCount) }}</text>
                  </div>
                  <div class="pt-act-btn" :style="themeStyles.pill" @click="openPtComments('reply')">
                    <image class="pt-act-ic" :src="ic.comment" :width="22" :height="22" @click="openPtComments('reply')"></image>
                    <text class="pt-act-cnt" :style="themeStyles.textDim" @click="openPtComments('reply')">{{ replyCount ? formatCount(replyCount) : '评论' }}</text>
                  </div>
                  <div class="pt-act-btn" :style="act.coin ? themeStyles.accentBox : themeStyles.pill" @click="onAddCoin">
                    <image class="pt-act-ic" :src="act.coin ? ic.coinOn : ic.coin" :width="22" :height="22" @click="onAddCoin"></image>
                    <text class="pt-act-cnt" :style="act.coin ? themeStyles.accentText : themeStyles.textDim" @click="onAddCoin">{{ formatCount(act.coinCount) }}</text>
                  </div>
                  <div class="pt-act-btn" :style="act.fav ? themeStyles.accentBox : themeStyles.pill" @click="openFavOverlay">
                    <image class="pt-act-ic" :src="act.fav ? ic.starOn : ic.star" :width="22" :height="22" @click="openFavOverlay"></image>
                    <text class="pt-act-cnt" :style="act.fav ? themeStyles.accentText : themeStyles.textDim" @click="openFavOverlay">{{ formatCount(act.favCount) }}</text>
                  </div>
                </div>

                <!-- 播控 5 键 -->
                <div class="pt-ctrl-row">
                  <div class="pt-ctrl-btn" :style="themeStyles.accentBg" @click="onTogglePlay">
                    <image class="pt-ctrl-ic" :src="play.state === 'playing' ? ic.pause : ic.play" :width="16" :height="16" @click="onTogglePlay"></image>
                  </div>
                  <div class="pt-ctrl-btn" :style="themeStyles.pill" @click="onSeekStep(-10000)">
                    <text class="pt-ctrl-t" :style="themeStyles.text" @click="onSeekStep(-10000)">-10s</text>
                  </div>
                  <div class="pt-ctrl-btn" :style="themeStyles.pill" @click="onSeekStep(10000)">
                    <text class="pt-ctrl-t" :style="themeStyles.text" @click="onSeekStep(10000)">+10s</text>
                  </div>
                  <div class="pt-ctrl-btn" :style="dm.mode !== 'off' ? themeStyles.accentBox : themeStyles.pill" @click="onDmToggle">
                    <text class="pt-ctrl-t" :style="dm.mode !== 'off' ? themeStyles.accentText : themeStyles.text" @click="onDmToggle">{{ dmBtnText }}</text>
                  </div>
                  <div v-if="ccHasTracks" class="pt-ctrl-btn" :style="cc.on ? themeStyles.accentBox : themeStyles.pill" @click="onCcToggle">
                    <text class="pt-ctrl-t" :style="cc.on ? themeStyles.accentText : themeStyles.text" @click="onCcToggle">字幕</text>
                  </div>
                </div>
              </div>
            </div>
          </template>

          <!-- 评论 / 分P / 合集抽屉（只能通过点赞旁边的评论按钮打开，磨砂玻璃卡片） -->
          <template v-if="!interact.visible && !favOverlay && !sleepTimer.pickerOpen && ptCommentOpen">
            <div class="pt-drawer-head">
              <div class="pt-tabs">
                <div class="pt-tab" :style="ptTab === 'reply' ? themeStyles.accentBox : themeStyles.pill" @click="ptTab = 'reply'">
                  <text class="pt-tab-t" :style="ptTab === 'reply' ? themeStyles.accentText : themeStyles.textDim" @click="ptTab = 'reply'">评论{{ replyCount ? ' ' + replyCount : '' }}</text>
                </div>
                <div v-if="epHasPages" class="pt-tab" :style="ptTab === 'pages' ? themeStyles.accentBox : themeStyles.pill" @click="ptTab = 'pages'">
                  <text class="pt-tab-t" :style="ptTab === 'pages' ? themeStyles.accentText : themeStyles.textDim" @click="ptTab = 'pages'">{{ epPageLabel }}</text>
                </div>
                <div v-if="epHasSeason" class="pt-tab" :style="ptTab === 'season' ? themeStyles.accentBox : themeStyles.pill" @click="ptTab = 'season'">
                  <text class="pt-tab-t" :style="ptTab === 'season' ? themeStyles.accentText : themeStyles.textDim" @click="ptTab = 'season'">{{ epSeasonLabel }}</text>
                </div>
              </div>
              <div class="pt-close-btn" :style="themeStyles.pill" @click="closePtComments">
                <text class="pt-pill-t" :style="themeStyles.text" @click="closePtComments">收起</text>
              </div>
            </div>

            <scroller class="pt-scroll" :style="L.ptBottomScroll">
              <!-- 评论列表 / 评论详情 -->
              <template v-if="ptTab === 'reply'">
                <template v-if="replyDetail">
                  <div class="pt-rv-back" :style="themeStyles.pill" @click="closeReplyDetail">
                    <text class="pt-pill-t" :style="themeStyles.text" @click="closeReplyDetail">‹ 返回评论</text>
                  </div>
                  <div class="pt-rv-card" :style="s2(L.ptBottomRow, themeStyles.card)">
                    <text class="pt-rv-name" :style="themeStyles.accentText">{{ replyDetail.name }} · {{ replyTime(replyDetail) }}</text>
                    <text class="pt-rv-msg" :style="themeStyles.text">{{ replyDetail.message }}</text>
                  </div>
                  <div v-for="ch in replyOpen.items.slice(0, replyOpen.shown)" :key="'ptrd' + ch.rpid" class="pt-rp-row" :style="s2(L.ptBottomRow, themeStyles.card)">
                    <text class="pt-rp-name" :style="themeStyles.textDim">{{ ch.name }}</text>
                    <text class="pt-rp-msg" :style="themeStyles.text">{{ ch.message }}</text>
                  </div>
                  <div v-if="!replyOpen.loading && (replyOpen.shown < replyOpen.items.length || !replyOpen.noMore)" class="pt-more-btn" :style="themeStyles.pill" @click="moreChildren">
                    <text class="pt-pill-t" :style="themeStyles.accentText" @click="moreChildren">更多回复</text>
                  </div>
                </template>
                <template v-else>
                  <text v-if="replyStatus" class="pt-status" :style="themeStyles.textDim">{{ replyStatus }}</text>
                  <div v-for="rp in replies" :key="'ptrp' + rp.rpid" class="pt-rp-row" :style="s2(L.ptBottomRow, themeStyles.card)" @click="openReplyDetail(rp)">
                    <div class="pt-rp-head">
                      <text class="pt-rp-name" :style="themeStyles.textDim" @click="openSpaceFromReply(rp)">{{ rp.name }}</text>
                      <text class="pt-rp-time" :style="themeStyles.textMuted">{{ replyTime(rp) }}</text>
                    </div>
                    <text class="pt-rp-msg" :style="themeStyles.text" @click="openReplyDetail(rp)">{{ rp.message }}</text>
                  </div>
                  <div v-if="replies.length && !replyNoMore" class="pt-more-btn" :style="themeStyles.pill" @click="loadMoreReplies">
                    <text class="pt-pill-t" :style="themeStyles.accentText" @click="loadMoreReplies">{{ replyLoading ? '加载中…' : '加载更多评论' }}</text>
                  </div>
                  <text v-if="!replies.length && !replyLoading && !replyStatus" class="pt-status" :style="themeStyles.textDim">暂无评论</text>
                  <text v-if="!replies.length && replyLoading" class="pt-status" :style="themeStyles.textDim">评论加载中…</text>
                </template>
              </template>

              <!-- 分P -->
              <template v-if="ptTab === 'pages'">
                <div
                  v-for="(pg, pi) in ep.pages"
                  :key="'ptpg' + pg.cid"
                  class="pt-ep-row"
                  :style="s2(L.ptBottomRow, pi === ep.pageIndex ? themeStyles.accentBox : themeStyles.card)"
                  @click="onPickPage(pg, pi)"
                >
                  <text class="pt-ep-t" :style="pi === ep.pageIndex ? themeStyles.accentText : themeStyles.text">{{ 'P' + pg.page + ' · ' + (pg.title || '') }}</text>
                </div>
              </template>

              <!-- 合集 -->
              <template v-if="ptTab === 'season'">
                <div
                  v-for="row in epSeasonRows"
                  :key="'ptse' + row.key"
                  class="pt-ep-row"
                  :style="s2(L.ptBottomRow, row.on ? themeStyles.accentBox : themeStyles.card)"
                  @click="row.kind === 'ep' && onPickSeasonEp(row.row)"
                >
                  <text class="pt-ep-t" :style="row.on ? themeStyles.accentText : themeStyles.text">{{ row.kind === 'sec' ? row.title : (row.no + '. ' + row.row.title) }}</text>
                </div>
              </template>
            </scroller>

            <!-- 底部输入行 -->
            <div class="pt-input-row">
              <div class="pt-input-box" :style="themeStyles.pill" @click="onComposeReply">
                <text class="pt-input-t" :style="themeStyles.textDim" @click="onComposeReply">{{ cinText || '发一条友善的评论…' }}</text>
              </div>
              <div class="pt-send-btn" :style="themeStyles.accentBg" @click="onSendReply">
                <text class="pt-send-t" @click="onSendReply">发送</text>
              </div>
            </div>
          </template>
        </div>
      </div>

      <!-- 逻辑中列 → 物理视频主画幅（266×473，不旋转，与 KMS/Wayland 平面严格 1:1 对齐） -->
      <div
        class="pt-video-slot"
        :style="L.ptVideoSlot"
        @click="onVideoTap"
        @touchstart="onVideoTS"
        @touchmove="onVideoTM"
        @touchend="onVideoTE"
        @touchcancel="onVideoTC"
      >
        <template v-if="holeVisible">
          <div v-if="ptHoleLayout.top > 0" class="pvideo-pad" :style="ptHoleLayout.topStyle" @click="onVideoTap" @touchstart="onVideoTS" @touchmove="onVideoTM" @touchend="onVideoTE" @touchcancel="onVideoTC"></div>
          <div v-if="ptHoleLayout.holeH > 0" class="pvideo-mid" :style="ptHoleLayout.midRowStyle">
            <div class="pvideo-pad" :style="ptHoleLayout.leftStyle" @click="onVideoTap" @touchstart="onVideoTS" @touchmove="onVideoTM" @touchend="onVideoTE" @touchcancel="onVideoTC"></div>
            <video
              class="video-hole"
              :style="ptHoleLayout.holeStyle"
              @click="onVideoTap"
              @touchstart="onVideoTS"
              @touchmove="onVideoTM"
              @touchend="onVideoTE"
              @touchcancel="onVideoTC"
            ></video>
            <div class="pvideo-pad" :style="ptHoleLayout.rightStyle" @click="onVideoTap" @touchstart="onVideoTS" @touchmove="onVideoTM" @touchend="onVideoTE" @touchcancel="onVideoTC"></div>
          </div>
          <div v-if="ptHoleLayout.bot > 0" class="pvideo-pad" :style="ptHoleLayout.botStyle" @click="onVideoTap" @touchstart="onVideoTS" @touchmove="onVideoTM" @touchend="onVideoTE" @touchcancel="onVideoTC"></div>
          <div
            v-if="!ui.side && (dmUiVisible || ccOverlayVisible || popupBarVisible)"
            class="pt-video-ov"
            :style="ptVideoOvStyle"
            @click="onVideoTap"
            @touchstart="onVideoTS"
            @touchmove="onVideoTM"
            @touchend="onVideoTE"
            @touchcancel="onVideoTC"
          >
            <div v-if="dmUiVisible" class="pt-dm-layer" :style="ptDmLayerStyle" @click="onVideoTap" @touchstart="onVideoTS" @touchmove="onVideoTM" @touchend="onVideoTE" @touchcancel="onVideoTC">
              <div v-for="lane in dm.uiLanes" :key="'ptdm' + lane.idx" class="dm-lane" :style="lane.style">
                <text
                  v-for="it in lane.items"
                  :key="'ptdmi' + it.idStr"
                  :class="dmItemClass"
                  :style="it.style"
                >{{ it.content }}</text>
              </div>
            </div>
            <div class="pt-ov-spacer" @click="onVideoTap" @touchstart="onVideoTS" @touchmove="onVideoTM" @touchend="onVideoTE" @touchcancel="onVideoTC"></div>
            <div v-if="ccOverlayVisible" class="pt-cc-overlay" :style="ptCcOverlayStyle" @click="onVideoTap">
              <text class="cc-text">{{ subtitleText }}</text>
            </div>
            <div v-if="popupBarVisible" class="pt-poverlay-bar" :style="ptOverlayBarStyle">
              <div class="pt-pob-btn" :style="themeStyles.accentBg" @click="onTogglePlay">
                <image class="pt-pob-ic" :src="play.state === 'playing' ? ic.pause : ic.play" :width="16" :height="16" @click="onTogglePlay"></image>
              </div>
              <text class="pt-cb-time" :style="themeStyles.accentText">{{ playCurText }}</text>
              <seekbar
                class="cb-seek"
                :style="ptOverlayTrackStyle"
                :min="0"
                :max="seekBarMax"
                :step="1"
                :value="seekBarValue"
                :activeColor="seekActiveColor"
                :backgroundColor="seekTrackColor"
                :handleColor="seekHandleColor"
                :handleInnerColor="seekActiveColor"
                :trackSize="seekTrackPx"
                :handleSize="seekHandlePx"
                @changing="onSeekChanging"
                @change="onSeekChange"
              ></seekbar>
              <text class="pt-cb-time">{{ playDurText }}</text>
              <div class="pt-pob-fs" @click="onToggleFullscreen">
                <text class="pt-pob-fs-t" @click="onToggleFullscreen">{{ ui.side ? '退出' : '全屏' }}</text>
              </div>
            </div>
          </div>
        </template>
        <div v-if="!holeVisible && listenUiOn" class="audio-stage" :style="ptAudioStageStyle">
          <div class="audio-cc-wrap" @click="onAudioStageTap">
            <template v-if="audioSubtitleLines.length > 0">
              <text
                v-for="ln in audioSubtitleLines"
                :key="'ptacc' + ln.index"
                :class="ln.active ? 'audio-cc-line audio-cc-line-on' : 'audio-cc-line audio-cc-line-dim'"
                :style="ln.active ? themeStyles.playText : themeStyles.playTextDim"
                @click="onAudioStageTap"
              >{{ ln.text }}</text>
            </template>
            <template v-if="audioSubtitleLines.length === 0">
              <text class="audio-cc-empty" :style="themeStyles.playTextDim" @click="onAudioStageTap">{{ audioSubtitleHint }}</text>
            </template>
          </div>
          <div class="audio-ctrl-bar" :style="ptOverlayBarStyle">
            <text class="audio-ctrl-status" :style="themeStyles.playTextDim">{{ audioStatusBadge }}</text>
            <div
              class="audio-timer-btn"
              :style="(sleepTimer.active || sleepTimer.pickerOpen) ? themeStyles.accentBox : themeStyles.playPill"
              @click="onTapSleepTimerBtn"
            >
              <text
                class="audio-timer-t"
                :style="(sleepTimer.active || sleepTimer.pickerOpen) ? themeStyles.accentText : themeStyles.playText"
                @click="onTapSleepTimerBtn"
              >{{ sleepBtnLabel }}</text>
            </div>
          </div>
          <div class="pt-poverlay-bar" :style="ptOverlayBarStyle">
            <div class="pt-pob-btn" :style="themeStyles.accentBg" @click="onTogglePlay">
              <image class="pt-pob-ic" :src="play.state === 'playing' ? ic.pause : ic.play" :width="16" :height="16" @click="onTogglePlay"></image>
            </div>
            <text class="pt-cb-time" :style="themeStyles.accentText">{{ playCurText }}</text>
            <seekbar
              class="cb-seek"
              :style="ptOverlayTrackStyle"
              :min="0"
              :max="seekBarMax"
              :step="1"
              :value="seekBarValue"
              :activeColor="seekActiveColor"
              :backgroundColor="seekTrackColor"
              :handleColor="seekHandleColor"
              :handleInnerColor="seekActiveColor"
              :trackSize="seekTrackPx"
              :handleSize="seekHandlePx"
              @changing="onSeekChanging"
              @change="onSeekChange"
            ></seekbar>
            <text class="pt-cb-time">{{ playDurText }}</text>
            <div class="pt-pob-fs" @click="onToggleFullscreen">
              <text class="pt-pob-fs-t" @click="onToggleFullscreen">{{ ui.side ? '退出' : '全屏' }}</text>
            </div>
          </div>
        </div>
        <div v-if="!holeVisible && !listenUiOn" class="pt-idle-wrap" :style="L.ptVideoSlot" @click="onVideoTap" @touchstart="onVideoTS" @touchmove="onVideoTM" @touchend="onVideoTE" @touchcancel="onVideoTC">
          <text class="play-idle-text" :style="themeStyles.playTextDim">{{ playIdleText }}</text>
        </div>
      </div>

      <!-- 逻辑右列 → 物理顶栏（266×56）：返回 + 横屏 / 缓存 / 系统（磨砂玻璃胶囊） -->
      <div class="pt-slot" :style="s2(L.ptTopSlot, themeStyles.page)">
        <div v-if="ui.side" class="pside-clear" :style="L.ptTopSlot" @click="onVideoTap" @touchstart="onVideoTS" @touchmove="onVideoTM" @touchend="onVideoTE" @touchcancel="onVideoTC">
          <video class="pside-clear-v" :style="L.ptTopSlot" @click="onVideoTap" @touchstart="onVideoTS" @touchmove="onVideoTM" @touchend="onVideoTE" @touchcancel="onVideoTC"></video>
        </div>
        <div v-if="!ui.side" class="pt-inner pt-top-inner" :style="s2(L.ptTopInner, themeStyles.page)">
          <div class="pt-top-row">
            <div class="pt-back" :style="themeStyles.pill" @click="onIbarBack">
              <image class="pt-back-ic" :src="ic.back" :width="18" :height="18" @click="onIbarBack"></image>
              <text class="pt-pill-t" :style="themeStyles.text" @click="onIbarBack">返回</text>
            </div>
            <div class="pt-top-actions">
              <div class="pt-icon-btn" :style="themeStyles.pill" @click="onTogglePortraitMode">
                <image class="pt-top-ic" :src="ic.rotateScreen" :width="18" :height="18" @click="onTogglePortraitMode"></image>
              </div>
              <div class="pt-icon-btn" :style="dlState.status === 'cached' ? themeStyles.accentBox : themeStyles.pill" @click="onTapDownload">
                <image class="pt-top-ic" :src="dlState.status === 'cached' ? ic.downloadOn : ic.download" :width="18" :height="18" @click="onTapDownload"></image>
              </div>
              <div class="pt-icon-btn" :style="themeStyles.pill" @click="onOpenInSystemPlayer">
                <image class="pt-top-ic" :src="ic.sysPlay" :width="18" :height="18" @click="onOpenInSystemPlayer"></image>
              </div>
              <div
                :key="listenUiOn ? 'pt-listen-on' : 'pt-listen-off'"
                class="listen-sw"
                :style="listenSwitchTrackStyle"
                @click="onToggleListenMode"
              >
                <div class="listen-sw-thumb" :style="listenSwitchThumbStyle" @click="onToggleListenMode">
                  <text class="listen-sw-t" :style="listenSwitchTextStyle" @click="onToggleListenMode">听</text>
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>

      <!-- 竖屏全屏态独立叠加层（弹幕置顶 + 字幕 + 悬浮进度条/退出全屏置底，必须在三列之后） -->
      <div
        v-if="ui.side && holeVisible && (dmUiVisible || ccOverlayVisible || popupBarVisible)"
        class="pt-video-ov"
        :style="ptFullOvStyle"
        @click="onVideoTap"
        @touchstart="onVideoTS"
        @touchmove="onVideoTM"
        @touchend="onVideoTE"
        @touchcancel="onVideoTC"
      >
        <div v-if="dmUiVisible" class="pt-dm-layer" :style="ptDmLayerStyle" @click="onVideoTap" @touchstart="onVideoTS" @touchmove="onVideoTM" @touchend="onVideoTE" @touchcancel="onVideoTC">
          <div v-for="lane in dm.uiLanes" :key="'ptfdm' + lane.idx" class="dm-lane" :style="lane.style">
            <text
              v-for="it in lane.items"
              :key="'ptfdmi' + it.idStr"
              :class="dmItemClass"
              :style="it.style"
            >{{ it.content }}</text>
          </div>
        </div>
        <div class="pt-ov-spacer" @click="onVideoTap" @touchstart="onVideoTS" @touchmove="onVideoTM" @touchend="onVideoTE" @touchcancel="onVideoTC"></div>
        <div v-if="ccOverlayVisible" class="pt-cc-overlay" :style="ptCcOverlayStyle" @click="onVideoTap">
          <text class="cc-text">{{ subtitleText }}</text>
        </div>
        <div v-if="popupBarVisible" class="pt-poverlay-bar" :style="ptOverlayBarStyle">
          <div class="pt-pob-btn" :style="themeStyles.accentBg" @click="onTogglePlay">
            <image class="pt-pob-ic" :src="play.state === 'playing' ? ic.pause : ic.play" :width="16" :height="16" @click="onTogglePlay"></image>
          </div>
          <text class="pt-cb-time" :style="themeStyles.accentText">{{ playCurText }}</text>
          <seekbar
            class="cb-seek"
            :style="ptOverlayTrackStyle"
            :min="0"
            :max="seekBarMax"
            :step="1"
            :value="seekBarValue"
            :activeColor="seekActiveColor"
            :backgroundColor="seekTrackColor"
            :handleColor="seekHandleColor"
            :handleInnerColor="seekActiveColor"
            :trackSize="seekTrackPx"
            :handleSize="seekHandlePx"
            @changing="onSeekChanging"
            @change="onSeekChange"
          ></seekbar>
          <text class="pt-cb-time">{{ playDurText }}</text>
          <div class="pt-pob-fs" @click="onToggleFullscreen">
            <text class="pt-pob-fs-t" @click="onToggleFullscreen">{{ ui.side ? '退出' : '全屏' }}</text>
          </div>
        </div>
      </div>
    </template>

    <!-- 图文详情：中列正文（雾灰画布 + 居中阅读纸张卡；评论打开时平滑收窄与右侧 274px 评论侧栏并排） -->
    <div v-if="mode === 'article'" class="astage" :style="s2(articleStageStyle, themeStyles.page)">
      <scroller class="art-scroll" :style="articleStageStyle">
        <div v-if="article.state === 'loading'" class="art-loading" :style="articleStageStyle">
          <text class="play-idle-text" :style="themeStyles.textDim">图文加载中…</text>
        </div>
        <div v-else-if="article.state === 'error'" class="art-loading" :style="articleStageStyle">
          <text class="play-idle-text" :style="themeStyles.textDim">{{ article.note || '图文加载失败 · 返回列表' }}</text>
        </div>
        <div v-else class="art-paper-wrap" :style="articleStageWrapStyle">
          <div class="art-paper" :style="s2(articlePaperStyle, themeStyles.card)">
            <image
              v-if="article.cover"
              class="art-cover"
              :src="article.cover"
              :width="articleInnerNum"
              :height="articleCoverH"
              :style="{ width: articleInnerNum + 'px', height: articleCoverH + 'px' }"
            ></image>
            <text class="art-title" :style="themeStyles.text">{{ article.title }}</text>
            <text class="art-author" :style="themeStyles.textDim">{{ article.author }}{{ article.read ? ' · 阅读 ' + formatCount(article.read) : '' }}{{ article.like ? ' · 点赞 ' + formatCount(article.like) : '' }}</text>
            <template v-for="(b, bi) in article.blocks">
              <image
                v-if="b.t === 'img'"
                :key="'ab' + bi"
                class="art-img"
                :src="b.src"
                :width="articleImgWNum(b.dw)"
                :height="articleImgHNum(b.dw, b.dh)"
                :style="{ width: articleImgW(b.dw), height: articleImgH(b.dw, b.dh) }"
              ></image>
              <text v-else :key="'ab' + bi" class="art-p" :style="themeStyles.text">{{ b.text }}</text>
            </template>
            <text class="art-end" :style="themeStyles.textDim">— 全文完 —</text>
          </div>
        </div>
      </scroller>
    </div>

    <!-- 图文评论侧栏（右侧 274px 可收起侧栏，与视频播放页评论区完全一致的样式与交互） -->
    <div v-if="mode === 'article' && commentsOpen" class="comments-col" :style="s2(L.articleComments, articleCommentsRailStyle)">
      <div class="pright-body" :style="L.rightBody">
        <scroller class="side-scroll" :style="L.rightScroll">
          <template v-if="replyDetail">
            <div class="rv-back" :style="themeStyles.playPill" @click="closeReplyDetail">
              <text class="rv-back-t" :style="s2(themeStyles.playText, { fontWeight: '600' })">‹ 返回</text>
            </div>
            <div class="rv-head" :style="L.rightInner" @click="openSpaceFromReply(replyDetail)">
              <image v-if="replyDetail.avatar" class="rv-face" :src="replyDetail.avatar" :width="34" :height="34" @click="openSpaceFromReply(replyDetail)"></image>
              <div class="rv-idcol" @click="openSpaceFromReply(replyDetail)">
                <text class="rv-name" :style="themeStyles.playText" @click="openSpaceFromReply(replyDetail)">{{ replyDetail.name }}</text>
                <text class="rv-time" :style="themeStyles.playTextDim">{{ replyTime(replyDetail) }}</text>
              </div>
            </div>
            <text class="rv-msg" :style="s2(L.rightInner, themeStyles.playText)">{{ replyDetail.message }}</text>
            <div class="rv-like" @click="toggleReplyLike(replyDetail)">
              <image class="rv-like-icon" :src="replyDetail.liked ? ic.likeOn : ic.like" :width="15" :height="15"></image>
              <text :class="replyDetail.liked ? 'rv-like-num-on' : 'rv-like-num'" :style="replyDetail.liked ? themeStyles.accentText : themeStyles.playTextDim">{{ formatCount(replyDetail.likes) }}</text>
            </div>
            <text v-if="replyLikeTip" class="rv-like-tip" :style="themeStyles.playTextDim">{{ replyLikeTip }}</text>
            <text v-if="replyOpen.loading && !replyOpen.items.length" class="reply-sub-status" :style="themeStyles.playTextDim">回复加载中…</text>
            <div v-for="ch in replyOpen.items.slice(0, replyOpen.shown)" :key="'ad' + ch.rpid" class="reply-child" :style="themeStyles.playCommentRow">
              <div class="reply-child-user" @click="openSpaceFromReply(ch)">
                <text class="reply-name" :style="themeStyles.playTextDim" @click="openSpaceFromReply(ch)">{{ ch.name }}</text>
              </div>
              <text class="reply-msg" :style="themeStyles.playText">{{ ch.message }}</text>
              <div class="rv-like-child" @click="toggleReplyLike(ch)">
                <image class="rv-like-child-icon" :src="ch.liked ? ic.likeOn : ic.like" :width="13" :height="13"></image>
                <text :class="ch.liked ? 'rv-like-child-num-on' : 'rv-like-child-num'" :style="ch.liked ? themeStyles.accentText : themeStyles.playTextDim">{{ formatCount(ch.likes) }}</text>
              </div>
            </div>
            <div v-if="!replyOpen.loading && (replyOpen.shown < replyOpen.items.length || !replyOpen.noMore)" class="reply-more" :style="themeStyles.playPill" @click="moreChildren">
              <text class="reply-more-text" :style="themeStyles.accentText">更多回复</text>
            </div>
            <text v-if="!replyOpen.items.length && !replyOpen.loading" class="reply-sub-status" :style="themeStyles.playTextDim">暂无回复</text>
          </template>
          <template v-else>
          <text v-if="replyStatus" class="reply-status" :style="themeStyles.playTextDim">{{ replyStatus }}</text>
          <div v-for="rp in replies" :key="'rp' + rp.rpid" class="reply-block reply-block-n" :style="s2(L.rightInner, themeStyles.playCommentRow)">
            <div class="reply-item">
              <div class="reply-head" :style="L.replyHead">
                <div class="reply-user" :style="L.replyUser" @click="openSpaceFromReply(rp)">
                  <image v-if="rp.avatar" class="reply-face" :src="rp.avatar" :width="22" :height="22" @click="openSpaceFromReply(rp)"></image>
                  <text class="reply-name" :style="s2(L.replyName, themeStyles.playTextDim)" @click="openSpaceFromReply(rp)">{{ rp.name }}</text>
                </div>
                <div class="reply-time-hit" @click="openReplyDetail(rp)">
                  <text class="reply-time" :style="themeStyles.playTextDim" @click="openReplyDetail(rp)">{{ replyTime(rp) }}</text>
                </div>
              </div>
              <div class="reply-msg-hit" @click="openReplyDetail(rp)">
                <text class="reply-msg" :style="themeStyles.playText">{{ rp.message }}</text>
              </div>
            </div>
          </div>
          <div v-if="replies.length && !replyNoMore" class="reply-more" :style="s2(L.rightInner, themeStyles.playPill)" @click="loadMoreReplies">
            <text class="reply-more-text" :style="themeStyles.accentText">{{ replyLoading ? '加载中…' : '加载更多评论' }}</text>
          </div>
          <text v-if="!replies.length && !replyLoading && !replyStatus" class="reply-status" :style="themeStyles.playTextDim">暂无评论</text>
          <text v-if="!replies.length && replyLoading" class="reply-status" :style="themeStyles.playTextDim">评论加载中…</text>
          </template>
        </scroller>
      </div>
      <div class="pinput" :style="s2(L.rightInput, themeStyles.playPanel)">
        <div class="pinput-box" :style="s2(L.pinBox, themeStyles.playPill)" @click="onComposeReply">
          <text :class="cinText ? 'pinput-text' : 'pinput-ph'" :style="s2(L.pinText, cinText ? themeStyles.playText : themeStyles.playTextDim)">{{ cinText || (hasLogin ? '发一条友善的评论…' : '未登录 · 不能评论') }}</text>
        </div>
        <div :class="cinText ? 'pinput-send-on' : 'pinput-send'" :style="s2(L.pinSend, themeStyles.accentBg)" @click="onSendReply">
          <text class="pinput-send-text" style="color:#FFFFFF;font-weight:700;">发送</text>
        </div>
      </div>
    </div>

    <!-- 全屏态独立弹幕层：必须在 .pleft / .pmid / .pright 之后，让三列的 <video> 先把 main_surface 清成 alpha=0，
         再在其上绘制全屏宽度的滚动弹幕（避免被 .pright 的 pside-clear-v 擦除）。 -->
    <div v-if="dmUiVisible && ui.side && !isPortraitPlay" class="dm-layer" :style="dmFullLayerStyle" @click="onVideoTap" @touchstart="onVideoTS" @touchmove="onVideoTM" @touchend="onVideoTE" @touchcancel="onVideoTC">
      <div v-for="lane in dm.uiLanes" :key="'f-' + lane.idx" class="dm-lane" :style="lane.style">
        <text
          v-for="it in lane.items"
          :key="it.idStr"
          :class="dmItemClass"
          :style="it.style"
        >{{ it.content }}</text>
      </div>
    </div>

    <!-- 作者主页内容区（统一为「我的」Bento 双栏 UI：左=资料+简介+关注，右=动态/投稿/收藏） -->
    <div v-if="mode === 'space'" class="nx-mine-wrap" :style="s2(L.contentNext, themeStyles.page)">
      <div class="nx-mine-left" :style="themeStyles.card">
        <div>
          <div class="nx-mine-idrow">
            <div class="nx-mine-ava" :style="themeStyles.accentBox">
              <image v-if="space.face" class="nx-mine-ava-img" :src="space.face" :width="42" :height="42"></image>
              <text v-else class="nx-mine-ava-t" :style="themeStyles.accentText">{{ (space.name || 'U').slice(0, 1) }}</text>
            </div>
            <div style="flex-grow:1;flex-shrink:1;flex-basis:0%;">
              <text class="nx-mine-name" :style="themeStyles.text">{{ space.name }}</text>
              <text class="nx-mine-uid" :style="themeStyles.textDim">{{ space.level > 0 ? ('Lv.' + space.level + ' · ') : '' }}UID {{ space.mid }}</text>
            </div>
          </div>
          <div class="nx-mine-stats">
            <div class="nx-mine-stat" :style="themeStyles.pill">
              <text class="nx-mine-stat-num" :style="themeStyles.text">{{ formatCount(space.follower || 0) }}</text>
              <text class="nx-mine-stat-lbl" :style="themeStyles.textDim">粉丝</text>
            </div>
            <div class="nx-mine-stat" :style="themeStyles.pill">
              <text class="nx-mine-stat-num" :style="themeStyles.text">{{ space.archiveCount || 0 }}</text>
              <text class="nx-mine-stat-lbl" :style="themeStyles.textDim">投稿</text>
            </div>
            <div class="nx-mine-stat" :style="themeStyles.pill">
              <text class="nx-mine-stat-num" :style="themeStyles.text">{{ formatCount(space.likeNum || 0) }}</text>
              <text class="nx-mine-stat-lbl" :style="themeStyles.textDim">获赞</text>
            </div>
          </div>
          <text v-if="space.sign" class="nx-mine-sign" :style="themeStyles.textDim">{{ space.sign }}</text>
        </div>
        <div class="nx-mine-btns">
          <div class="nx-mine-btn" :style="space.following ? themeStyles.accentBox : themeStyles.accentBg" @click="onToggleFollow">
            <text class="nx-mine-btn-t" :style="space.following ? themeStyles.accentText : { color: '#FFFFFF', fontWeight: '600' }">{{ spaceFollowText }}</text>
          </div>
        </div>
      </div>

      <div class="nx-mine-right">
        <div class="nx-mine-bento-row">
          <div class="nx-mine-bento" :style="space.order === 'dynamic' ? themeStyles.accentBox : themeStyles.card" @click="setSpaceOrder('dynamic')">
            <text class="nx-mine-bento-t" :style="space.order === 'dynamic' ? themeStyles.accentText : themeStyles.text">动态</text>
            <text class="nx-mine-bento-d" :style="themeStyles.textDim">Ta 的最新动态 →</text>
          </div>
          <div class="nx-mine-bento" :style="space.order === 'pubdate' ? themeStyles.accentBox : themeStyles.card" @click="setSpaceOrder('pubdate')">
            <text class="nx-mine-bento-t" :style="space.order === 'pubdate' ? themeStyles.accentText : themeStyles.text">最新发布</text>
            <text class="nx-mine-bento-d" :style="themeStyles.textDim">投稿视频列表 →</text>
          </div>
          <div class="nx-mine-bento" :style="space.order === 'stow' ? themeStyles.accentBox : themeStyles.card" @click="setSpaceOrder('stow')">
            <text class="nx-mine-bento-t" :style="space.order === 'stow' ? themeStyles.accentText : themeStyles.text">最多收藏</text>
            <text class="nx-mine-bento-d" :style="themeStyles.textDim">高收藏投稿 →</text>
          </div>
        </div>

        <div class="nx-mine-recent" :style="themeStyles.card">
          <div class="nx-mine-rec-head">
            <text class="nx-set-title" :style="themeStyles.text">{{ space.order === 'dynamic' ? 'Ta 的动态' : (space.order === 'stow' ? '最多收藏' : '个人投稿') }}</text>
            <text class="nx-msg-action" :style="themeStyles.accentText" @click="refreshSpace">{{ space.loading ? '刷新中…' : '刷新' }}</text>
          </div>
          <scroller ref="spaceScroller" class="nx-scroll" loadmoreoffset="60" @scroll="onSpaceScroll" @loadmore="onSpaceLoadMore" @scrolltolower="onSpaceLoadMore">
            <div v-if="space.items.length" class="nx-grid4">
              <div v-for="(it, idx) in space.items" :key="'sp-' + idx" class="nx-card4" :style="mineCardStyle" @click="onPlayFromSpace(it)">
                <image class="nx-thumb4" :src="it.cover" :width="L.numNext.mineCard" :height="L.numNext.mineThumbH" :style="L.mineThumbNext"></image>
                <div class="nx-card4-body" :style="L.mineCardNext">
                  <text class="nx-card4-title" :style="themeStyles.text">{{ it.title }}</text>
                  <text class="nx-card4-meta" :style="themeStyles.textDim">{{ mySpaceItemMeta(it) }}</text>
                </div>
              </div>
            </div>
            <div v-if="space.items.length && space.loading" class="empty">
              <text class="empty-text" :style="themeStyles.textDim">{{ space.status || '加载中…' }}</text>
            </div>
            <div v-else-if="space.items.length && (space.items.length < spaceAllCount || !space.noMore)" class="empty" @click="onSpaceLoadMore">
              <text class="empty-text" :style="themeStyles.accentText">{{ space.status ? (space.status + ' · 点击重试') : '点击加载更多' }}</text>
            </div>
            <div v-else-if="space.items.length && space.noMore" class="empty">
              <text class="empty-text" :style="themeStyles.textDim">没有更多了</text>
            </div>
            <div v-if="!space.items.length" class="empty">
              <text class="empty-text" :style="themeStyles.textDim">{{ spaceEmptyText }}</text>
            </div>
          </scroller>
        </div>
      </div>
    </div>
  </div>
  </div>
</template>

<script>
/* 【X7 Pro 适配】设备显示 profile 的预热入口（幂等，内部缓存 Promise）。 */
import { ensureProfile } from '../../services/device_profile.js';
import {
  fetchRecommended,
  fetchPopular,
  searchVideos,
  searchBili,
  appendDeduped,
  describeListError,
  formatDuration,
  formatCount
} from '../../services/feed.js';
import { fetchViewState, fetchFavFolders, setLike, addCoin, dealFav } from '../../services/bili/action.js';
import {
  SPACE_ORDERS,
  MY_SPACE_ORDERS,
  SPACE_MIN_INTERVAL_MS,
  SPACE_RETRY_DELAYS,
  HISTORY_REPORT_INTERVAL_MS,
  isSpaceRateLimited,
  fetchSpaceCard,
  fetchSpaceVideos,
  fetchSpaceDynamics,
  fetchAllDynamics,
  fetchCloudHistory,
  reportHistory,
  modifyRelation
} from '../../services/bili/space.js';
// 自检种子守卫：判断是否真该自动播（双开关），纯函数可单测 —— 详见该文件头注释
import { isAutotestSeedEnabled, readAutotestSeed } from '../../services/autotest_seed.js';
/* 直播「下播」判据的引擎级自证（probeLiveEnd）：纯计算，不取流不播放不亮屏。
 * 单独成模块是为了让「假 status → 判据结论」这张用例表能被 Node 单测直接跑。 */
import { runLiveEndCases } from '../../services/live_end_probe.js';
/* 检查更新（双源 Release：GitCode 主 / GitHub 备）：版本比较 / 资产挑选 / 下载 URL /
 * 提示决策 / 正文切行全部是纯函数（可 Node 单测），运行时只有 fetch/download/install
 * 三个薄封装。两个下载按钮都是直连，不再提供镜像入口（v3.5.6）。
 * 为什么是双源：部分国内网络完全打不开 github.com（用户明确要求改用 GitCode）；
 * GitHub 留着当兜底，也是原始发布地。
 * 为什么不用 $falcon.jsapi.updater：它是有道自家服务端升级通道（service_upgrade_push），
 * 需要自家服务器下发 payload，与公开 Release 无关 —— strings libfalcon.so 已确认。 */
import {
  APP_VERSION,
  REPO_URL,
  SAVE_DIR,
  SOURCES,
  sourceById,
  sourceLabel,
  downloadUrl,
  fetchLatestRelease,
  downloadFileToDisk,
  installAmr,
  normalizeUpdateState,
  isNewer,
  shouldAutoPrompt,
  bodyLines,
  dayKey,
  progressText
} from '../../services/updater.js';
import {
  fetchAnnouncements,
  fetchAllAnnouncements,
  normalizeAnnouncementState,
  dismissAnnouncement
} from '../../services/announcement.js';
import {
  cacheKey,
  formatCacheSize,
  upsertCacheEntry,
  removeCacheEntry,
  findCacheEntry,
  downloadButtonState,
  loadVideoCache,
  saveVideoCache,
  pruneMissingCache,
  startVideoDownload,
  pollDownloadProgress,
  deleteCachedFile
} from '../../services/video_cache.js';
// 主页网格列数 + 尾部裁剪（用户要求 m11950-3：加载更多后条目数必须能被列数整除）
import {
  GRID_COLS,
  trimToGridRows,
  KEEP_INTERVAL_MS,
  keepScreenOn,
  keepScreenOff,
  keepScreenBackend,
  keepScreenTicks,
  isKeepingScreen,
  getScreenState,
  screenStateName,
  getBrightness,
  fitLogicalRect,
  logicalRectToPhysicalRect
} from '../../services/screen.js';
// 图标：本地 PNG 走 aiot-vue-cli 的 image 插件 → 产物 images/<md5>.png（见 rollup-plugins/image.js）。
// 不用 falcon-ui 的 icon 组件：它依赖 font-family: falcon-icons，但包内没有该字体文件（渲染为空）。
import icHome from '../../assets/icons/home.png';
import icLikeLight from '../../assets/icons/like_light.png';
import icLikeDark from '../../assets/icons/like_dark.png';
import icLikeOn from '../../assets/icons/like_on.png';
import icLikeOnCyan from '../../assets/icons/like_on_cyan.png';
import icLikeOnViolet from '../../assets/icons/like_on_violet.png';
import icLikeOnMint from '../../assets/icons/like_on_mint.png';
import icLikeOnAmber from '../../assets/icons/like_on_amber.png';
import icLikeOnSilver from '../../assets/icons/like_on_silver.png';
import icCoinLight from '../../assets/icons/coin_light.png';
import icCoinDark from '../../assets/icons/coin_dark.png';
import icCoinOn from '../../assets/icons/coin_on.png';
import icCoinOnCyan from '../../assets/icons/coin_on_cyan.png';
import icCoinOnViolet from '../../assets/icons/coin_on_violet.png';
import icCoinOnMint from '../../assets/icons/coin_on_mint.png';
import icCoinOnAmber from '../../assets/icons/coin_on_amber.png';
import icCoinOnSilver from '../../assets/icons/coin_on_silver.png';
import icStarLight from '../../assets/icons/star_light.png';
import icStarDark from '../../assets/icons/star_dark.png';
import icStarOn from '../../assets/icons/star_on.png';
import icStarOnCyan from '../../assets/icons/star_on_cyan.png';
import icStarOnViolet from '../../assets/icons/star_on_violet.png';
import icStarOnMint from '../../assets/icons/star_on_mint.png';
import icStarOnAmber from '../../assets/icons/star_on_amber.png';
import icStarOnSilver from '../../assets/icons/star_on_silver.png';
import icComment from '../../assets/icons/comment.png';
import icCommentOn from '../../assets/icons/comment_on.png';
import icCommentOnCyan from '../../assets/icons/comment_on_cyan.png';
import icCommentOnViolet from '../../assets/icons/comment_on_violet.png';
import icCommentOnMint from '../../assets/icons/comment_on_mint.png';
import icCommentOnAmber from '../../assets/icons/comment_on_amber.png';
import icCommentOnSilver from '../../assets/icons/comment_on_silver.png';
import icPlay from '../../assets/icons/play.png';
import icPause from '../../assets/icons/pause.png';
import icBackLight from '../../assets/icons/back_light.png';
import icBackDark from '../../assets/icons/back_dark.png';
import icSysPlay from '../../assets/icons/sys_play.png';
import icDownload from '../../assets/icons/download.png';
import icDownloadOnPink from '../../assets/icons/download_on_pink.png';
import icDownloadOnCyan from '../../assets/icons/download_on_cyan.png';
import icDownloadOnViolet from '../../assets/icons/download_on_violet.png';
import icDownloadOnMint from '../../assets/icons/download_on_mint.png';
import icDownloadOnAmber from '../../assets/icons/download_on_amber.png';
import icDownloadOnSilver from '../../assets/icons/download_on_silver.png';
import icRotateScreen from '../../assets/icons/rotate_screen.png';

const LIKE_ON_ICONS = {
  pink: icLikeOn,
  cyan: icLikeOnCyan,
  violet: icLikeOnViolet,
  mint: icLikeOnMint,
  amber: icLikeOnAmber,
  silver: icLikeOnSilver
};
const COIN_ON_ICONS = {
  pink: icCoinOn,
  cyan: icCoinOnCyan,
  violet: icCoinOnViolet,
  mint: icCoinOnMint,
  amber: icCoinOnAmber,
  silver: icCoinOnSilver
};
const STAR_ON_ICONS = {
  pink: icStarOn,
  cyan: icStarOnCyan,
  violet: icStarOnViolet,
  mint: icStarOnMint,
  amber: icStarOnAmber,
  silver: icStarOnSilver
};
const COMMENT_ON_ICONS = {
  pink: icCommentOn,
  cyan: icCommentOnCyan,
  violet: icCommentOnViolet,
  mint: icCommentOnMint,
  amber: icCommentOnAmber,
  silver: icCommentOnSilver
};
const DOWNLOAD_ON_ICONS = {
  pink: icDownloadOnPink,
  cyan: icDownloadOnCyan,
  violet: icDownloadOnViolet,
  mint: icDownloadOnMint,
  amber: icDownloadOnAmber,
  silver: icDownloadOnSilver
};
import icLogoLight from '../../assets/icons/logo_light.png';
import icLogoDark from '../../assets/icons/logo_dark.png';
import icTabHome from '../../assets/icons/tab_home_light.png';
import icTabHomeOn from '../../assets/icons/tab_home_light_on.png';
import icTabHomeDark from '../../assets/icons/tab_home_dark.png';
import icTabHomeDarkOn from '../../assets/icons/tab_home_dark_on.png';
import icTabHot from '../../assets/icons/tab_hot_light.png';
import icTabHotOn from '../../assets/icons/tab_hot_light_on.png';
import icTabHotDark from '../../assets/icons/tab_hot_dark.png';
import icTabHotDarkOn from '../../assets/icons/tab_hot_dark_on.png';
import icTabMsg from '../../assets/icons/tab_msg_light.png';
import icTabMsgOn from '../../assets/icons/tab_msg_light_on.png';
import icTabMsgDark from '../../assets/icons/tab_msg_dark.png';
import icTabMsgDarkOn from '../../assets/icons/tab_msg_dark_on.png';
import icTabMine from '../../assets/icons/tab_mine_light.png';
import icTabMineOn from '../../assets/icons/tab_mine_light_on.png';
import icTabMineDark from '../../assets/icons/tab_mine_dark.png';
import icTabMineDarkOn from '../../assets/icons/tab_mine_dark_on.png';
import icTabSet from '../../assets/icons/tab_set_light.png';
import icTabSetOn from '../../assets/icons/tab_set_light_on.png';
import icTabSetDark from '../../assets/icons/tab_set_dark.png';
import icTabSetDarkOn from '../../assets/icons/tab_set_dark_on.png';
import sponsorQrPng from '../../assets/sponsor_qr.png';
import { fetchArticle } from '../../services/bili/article.js';
/* 头像归一：设备上 i0/i1/i2.hdslb.com 解析不了，必须换 archive.biliimg.com */
import { normalizeImageUrl } from '../../services/imgurl.js';
import { createClient, cookieFromSession, DEFAULT_UA, REFERER } from '../../services/bili/client.js';
import { KEYS, getJson, setJson, loadSession, loadSessionWithStatus, normalizeSession, logWarn, getRecentLogs } from '../../services/storage.js';
import {
  submitFeedback,
  FEEDBACK_LOG_WINDOW_MS,
  DEVICE_MODEL_OPTIONS,
  FREQUENCY_OPTIONS,
  mapProfileToDeviceLabel
} from '../../services/feedback.js';
import { loadHistory, saveHistory, pushHistory, formatHistoryTime } from '../../services/history.js';
import { loadSearchHistory, saveSearchHistory, pushSearchHistory, removeSearchHistory } from '../../services/search_history.js';
import {
  parseGenerate,
  parsePoll,
  parseNavProfile,
  QR_STATE,
  POLL_INTERVAL_MS,
  POLL_MAX_ROUNDS,
  POLL_ACCEPT_CODES,
  TV_GEN_URL,
  TV_POLL_URL,
  tvForm
} from '../../services/bili/qrlogin.js';
import { cancelNativePosts } from '../../services/net.js';
import { fetchReplies, addReply, fetchSubReplies, setReplyLike } from '../../services/bili/reply.js';
import { encodeQr, rowRuns } from '../../services/bili/qrcode.js';
import { saveSession } from '../../services/storage.js';
// 【X7 Pro 适配 3.6.1】容器宽高不再写死在 less 里，统一由 layout.js 按视口算
// （960x266 与旧值逐像素相同；936x280 会把右侧/底部黑边吃掉）。
import { layoutFor, layoutStyles } from '../../services/layout.js';
import { buildProfile, readFalconEnv, playVideoRectsFor } from '../../services/device_profile.js';
/* 【分P / 合集】列表定位与时长格式化（纯函数）：
 *   pageIndexOf  当前 cid 在第几 P（高亮）
 *   episodeIndexOf 当前 bvid 在合集的第几节第几集
 *   fmtDur       列表行尾的 mm:ss
 * 解析本身在 client.fetchView 里做完（parsePages / parseSeason）。 */
import { pageIndexOf, episodeIndexOf, fmtDur } from '../../services/bili/video_meta.js';
import {
  DM_MODES,
  DM_MODE_LABELS,
  DM_SIZE_LABELS,
  DM_SIZE_PX,
  DM_SIZE_DEFAULT,
  DM_MODE_DEFAULT,
  DM_SETTINGS_KEY,
  nextDmSize,
  dmSizePx,
  normalizeDmSettings,
  nextDmMode,
  segmentIndexAt,
  dedupeByKey,
  buildFeedText,
  fetchSegment,
  createSegCache,
  createDmLaneState,
  resetDmLaneState,
  layoutUiDanmaku
} from '../../services/bili/danmaku.js';
import {
  fetchDanmuInfo,
  buildLiveAuthJson,
  parseLiveDanmuPacket,
  loadLiveDmNative
} from '../../services/bili/live_danmaku.js';
import { input } from '../../services/input.js';
import {
  openVideo,
  resolveSystemVideoUrl,
  togglePlay,
  seekBy,
  // 与页面方法 seekTo 同名，取别名避免词法歧义（页面方法是入口，这个是服务层实现）
  seekTo as seekToAbsolute,
  recoverSession,
  readStatus,
  waitLanded,
  waitFirstFrame,
  closeSession,
  describePlayError,
  ensureMixinResult,
  isStreamEnded,
  isLiveEnded,
  isLiveReconnecting,
  num,
  SEEK_STEP_MS,
  SEEK_FRAME_RETRY_DEADLINE_MS,
  SEEK_LAND_NEAR_MS,
  seekNoteDone,
  /* 【第二十三轮】退后台 / 回前台用「关掉再重开」而不是 setVideoRect：
   * 后者会重建管线，真机上表现为画面被压扁（详见 hideForBackground 注释）。 */
  reopenSession,
  isPortraitVideo,
} from '../../services/play_session.js';
import * as player from '../../services/player.js';
import {
  DEFAULT_VIDEO_SETTINGS,
  PLAYER_MODE_OPTIONS,
  VIDEO_QUALITY_OPTIONS,
  LIVE_QUALITY_OPTIONS,
  loadVideoSettings,
  saveVideoSettings,
  nextOptionId,
  playerModeLabel,
  isSystemPlayer,
  isAutoRotatePortrait,
  autoRotatePortraitLabel,
  isScreenOffPlay,
  screenOffPlayLabel,
  videoQualityLabel,
  liveQualityLabel
} from '../../services/video_settings.js';
/* 【CC 字幕 / 互动视频】上游 x/player/v2 与 x/stein/edgeinfo_v2。
 * 纯逻辑全部放在 services/bili/ 下，页面只负责状态机与渲染（可 Node 单测）。 */
import { fetchPlayerV2, fetchPlayerV2Tracks } from '../../services/bili/player_v2.js';
import {
  SUBTITLE_SETTINGS_KEY, normalizeSubtitleSettings, pickSubtitleTrack,
  rankSubtitleTracks, subtitleFit, subtitleKeywordFit, SUBTITLE_KW_KEYS, SUBTITLE_KW_WEAK,
  SUBTITLE_FIT_GOOD, SUBTITLE_FIT_MAX, SUBTITLE_DEV_TIE, subtitleLangOptions,
  subtitleUrlMatchesVideo, fetchSubtitleCues, cueAt, subtitleLinesAt
} from '../../services/bili/subtitle.js';
import {
  SLEEP_WHEEL_ITEM_H, SLEEP_HOURS, SLEEP_MINUTES,
  clampSleepHour, clampSleepMinute, pad2 as sleepPad2Val,
  wheelIndexFromScrollY, computeSleepDurationMs,
  formatCountdownClock, formatSleepPickLabel
} from '../../services/sleep_timer.js';
/* 【播放控件】中列被切成「顶部悬浮条 / 视频洞 / 字幕带 / 控制条」四段，
 * 四段之和恒等于视口高；native 的 render-rectangle 用同一份数字收缩。
 * 单击画面收起控件、隐藏后字幕贴底，全靠这套分段（见 play_chrome.js 的注释）。 */
import {
  planBands, bandBox, barMetrics, seekMetrics, seekGoal, videoReserve,
  loadingFrame, chromeForState, canAutoHide, formatClock,
  seekValueFromMs, seekRatioFromValue, SEEK_BAR_MAX, SEEK_TRACK_PX, SEEK_HANDLE_PX,
  SEEK_ACTIVE_COLOR, SEEK_TRACK_COLOR, SEEK_HANDLE_COLOR,
  CC_BAND_H, CHROME_LOAD_MS, AUTO_HIDE_MS,
  snapVideoScale, scaleVideoBox, videoHoleLayout, clampVideoPan, panToPhysical,
  extractTouchPoint, touchPointerId, pinchDistance, pinchCenter,
  pinchScaleFromPoints, pinchPanFromPoints
} from '../../services/play_chrome.js';
import {
  fetchEdgeInfo, visibleChoices, defaultChoice, mergeHiddenVars,
  applyNativeAction, buildSegmentItem, shouldShowChoices, segmentEndPlan,
  CHOICE_LEAD_MS, AUTO_CHAIN_DELAY_MS
} from '../../services/bili/interactive.js';
import {
  THEME_PRESETS, FROST_PRESETS, FROST_ORDER,
  COLOR_MODES, COLOR_MODE_ORDER,
  buildTheme, loadThemePref, saveThemePref
} from '../../services/theme.js';
import {
  fetchUnreadCount, fetchSessions, fetchSessionMsgs,
  prependOlderMsgs, sendTextMsg, markSessionRead
} from '../../services/bili/message.js';

const TABS = [
  { id: 'rcmd', label: '推荐' },
  { id: 'hot', label: '热门' },
  { id: 'msg', label: '私信' },
  { id: 'mine', label: '我的' },
  { id: 'setting', label: '设置' }
];

// 搜索四分栏（与 feed.js searchBili 的 search_type 对应）：
//   video/article/live/bili_user 四栏本版全部可用。live 直连 B 站 FLV 源、本机 MPP 硬解
//   （见 services/bili/live.js）；未开播时播放页会给出「主播未开播」提示。
const SEARCH_TYPES_UI = [
  { id: 'video', label: '视频' },
  { id: 'article', label: '图文' },
  { id: 'live', label: '直播' },
  { id: 'bili_user', label: '用户' }
];

// 二维码内容 = TV 变体 url（cookie 在 poll 响应 body 的 cookie_info；取证注释见 qrlogin.js）
const QR_CELL = 4;
const QR_QUIET = 4;

/* 【分P / 合集】右栏顶部切换栏的高度（像素）。
 * 右列总高 253（body）+ 27（输入框），这条 22 从 body 里扣 —— 评论少看一行，
 * 换来「分P / 合集」永远在视线里。不加高整列：那 22px 会从视频区抢。 */
const EP_TAB_H = 22;
/* 【3.6.0】「伪简介」判定：整段只有标点符号。真机实测大量稿件的简介就是一个
 * 「-」或「——」（甚至「。。」），这类内容和没写一样 —— 渲染出来是一块只有
 * 一条短横加「展开简介 ▼」的空卡，占的还是右列最贵的几十像素。
 * 只匹配「全是标点/空白」，任何含文字或数字的简介都不受影响。 */
const DESC_PLACEHOLDER_RE = /^[-—_·.。,，、…~～*#\s]+$/;
/* 【3.5.22】字幕候选最多试几条。实测同一 cid 的 AI 产物池 >=6（并发 8 次拿到
 * 6 个互不相同 url，只有 2 条 ratio=1.00），取 4 经常整池捞不到对的那条，
 * 用户看到的就是「字幕和视频对不上」。放大到 8 覆盖整池；每条几十~几百 KB，
 * 并发下载实测 1~1.6s，比挑错字幕可接受得多。 */
const CC_TRY_MAX = 8;
/* 【3.5.24】起播拉字幕最多试几轮，以及轮与轮之间的退避。
 *
 * 症状（用户）：上一支视频开着字幕，打开下一支时字幕键仍显示「开」，
 * 画面上却没有字幕；把开关关掉再打开就出来了。
 *
 * 根因不是判据太松太紧，而是**只试了一轮**：字幕键显示的是用户偏好 cc.on，
 * 而画面有没有字幕取决于这一轮有没有真的捞到合格产物。上游 player/v2 的
 * 字幕列表是灰度分桶的随机结果（实测同一 cid 连发 30 次能拿到 20 份互不
 * 相同、且多数与本片无关的产物），起播那一轮没捞到就是「开着却没有」；
 * 用户关开一次恰好等于「再来一轮」，于是又能出了。
 * 所以把「再来一轮」做进起播流程：一轮不合格就隔一会儿换个池子重试。 */
const CC_ROUND_MAX = 3;
const CC_ROUND_GAP_MS = 800;
/* 后续轮次压低单轮请求数（首轮 9 发），避免三轮 27 发全部打出去撞风控。 */
const CC_RETRY_TRIES = 5;
/* 字幕位置最多外推多久：1s 主轮询间隔 + 200ms 余量。超过就说明 tick 被拖住了，
 * 宁可让字幕停一下，也不要它跑到画面前面去。 */
const CC_EXTRAP_MAX_MS = 1200;
/* 单击/双击仲裁窗口：第一击挂起，到期才切沉浸态；期间来第二击则改为暂停/播放。
 * 太短（<150ms）会把耐心的用户误伤成双击，太长（>350ms）每次单击都要等、手感粘滞；
 * 260 是经典取值。 */
const TAP_DELAY_MS = 260;

// grid → 交替段行（白/暗首尾 quiet 补齐；宽度全部映射 qr-l-N 静态 class，零 inline style，
// 相邻同类段自动合并；每行总宽恒 = size + 2*quiet）
// prefix 允许复用同一套逻辑渲染第二种尺寸（关于区的小二维码用 aq-l-N，单元 2px）。
function gridToRows(grid, size, prefix) {
  const p = prefix || 'qr-l-';
  const quiet = QR_QUIET;
  const rows = [];
  const blankLen = size + quiet * 2;
  const blank = () => [{ dark: false, cls: p + blankLen }];
  const push = (segs, dark, len) => {
    const prev = segs[segs.length - 1];
    if (prev && prev.dark === dark) {
      segs[segs.length - 1] = { dark: dark, cls: p + (lenOf(prev.cls, p) + len) };
    } else {
      segs.push({ dark: dark, cls: p + len });
    }
  };
  for (let i = 0; i < quiet; i++) rows.push(blank());
  for (let y = 0; y < size; y++) {
    const segs = [];
    push(segs, false, quiet); // leading quiet
    let x = 0;
    while (x < size) {
      const dark = !!grid[y][x];
      let len = 1;
      while (x + len < size && !!grid[y][x + len] === dark) len++;
      push(segs, dark, len);
      x += len;
    }
    push(segs, false, quiet); // trailing quiet
    rows.push(segs);
  }
  for (let i = 0; i < quiet; i++) rows.push(blank());
  return rows;
}

function lenOf(cls, prefix) {
  const p = prefix || 'qr-l-';
  return parseInt(cls.slice(p.length), 10) || 0;
}

// 关于区的 GitHub 二维码：URL 是常量，模块加载时算一次即可（不必放进 computed
// 每次重算——编码要走完整的 Reed-Solomon，在 A35 上是实打实的开销）。
const ABOUT_URL = 'https://github.com/56dz/PenBili';
const ABOUT_QR_ROWS = (() => {
  const enc = encodeQr(ABOUT_URL, {});
  if (!enc.ok) return [];
  return gridToRows(enc.grid, enc.size, 'aq-l-');
})();

function idlePlay() {
  return { state: 'idle', session: null, positionMs: 0, frames: 0, note: '', useWayland: false, audioOnly: false, listenMode: false };
}

const STATE_LABELS = {
  idle: '',
  loading: '取流中…',
  playing: '播放中',
  paused: '已暂停',
  ended: '已播完',
  error: '出错'
};

/* 自愈看门狗参数（任务 D）。
 *
 * WATCHDOG_COOLDOWN_MS=60000：旧值 45s/25s。两次自愈之间至少隔 1 分钟 —— 弱网下
 *   视频停帧是常态，短冷却会让看门狗连环触发，每次都往管线里塞一次 seek，反而
 *   把它拖死。1 分钟也足够长，真正的假死用户早就察觉到了。
 * WATCHDOG_MAX_RECOVER=3：每个播放会话最多自愈 3 次。旧实现无上限（靠冷却限流），
 *   长时间弱网下能无限重启。用尽后停止动手、给一行提示让用户自己返回重进 ——
 *   比"永远在重启中"的体验好得多。 */
const WATCHDOG_COOLDOWN_MS = 60000;
const WATCHDOG_MAX_RECOVER = 3;

/* seek 交互参数（缺陷 B 的 JS 侧体验）。
 *
 * SEEK_DEBOUNCE_MS=250：touchend 后等 250ms 再下发。真机上手指离开屏幕到系统把
 *   touchend 送进 QuickJS 有几十毫秒抖动，用户"拖一下就松"时也可能收到两次 touchend
 *   （falcon 的 touch 事件在快速滑动下会重发）。250ms 内再来的 release 直接顶掉前一次，
 *   保证一次拖动最多一次 seek —— 每次 seek 都要重建管线，代价 500ms+，绝不能连发。
 * SEEK_NOTE_TIMEOUT_MS=4000：seek 受理后「定位中…」要撑到首帧落屏（实测 500~600ms）。
 *   这里给 4s 上限：弱网下 seek 后首帧可能很久，超时就收起提示，不把用户困在提示里。 */
const SEEK_DEBOUNCE_MS = 250;
const SEEK_NOTE_TIMEOUT_MS = 4000;
/* 【3.6.4】位置毛刺阈值。native 拆管线时会把 positionMs patch 成 0
 * （session.c 的 teardown_pipeline_ex），tick 撞上就会把字幕锚点钉到片头。
 * 大于这个量级的「向后跳」在没有 seek 的情况下只可能是毛刺，不是用户操作。 */
const POS_GLITCH_MS = 5000;
/* 【3.6.5】字幕提前量（毫秒）。cctrace 探针实测（稳态播放、无 seek）cc.posMs - native
 * positionMs 稳定落在 -170~-290ms：一半来自 250ms 字幕钟的采样台阶，另一半来自
 * Falcon 文字层比 KMS 视频平面晚一帧上屏。用户体感就是「起播后字幕比画面慢半拍」
 * （m01791 症状①）。只加在「取哪一句」上（subtitleText），不动 cc.posMs 本身，
 * 这样探针量到的偏差口径不变，以后还能按它调这个常数。
 * 上限不超过 400：再大就会在上一句还没说完时抢下一句。 */
const CC_LEAD_MS = 260;

/* 「无首帧」判失败阈值（review2 审计 P0-1 的 JS 侧防线）。
 *
 * 背景：native 旧实现在"从未出过一帧"时把 videoStallMs 返回成哨兵 -1，
 * 页面看门狗判的是 `videoStallMs > 8000` → 恒 false → **永不触发**，界面就一直
 * 停在「加载中…」，用户只能杀进程。B 站 m4s 直链带 deadline（约 2 小时过期），
 * 这是现实中最常见的一条失败路径（缓存里的老 URL 直接 403/超时，一帧都出不来）。
 * play_session.readStatus() 已把 -1 归一化成 0（防线一），但 0 同样不满足 > 8000，
 * 所以这里必须有独立判据（防线二）：只要**还没有任何视频帧且已等超过 15s**，
 * 就直接判失败，不再等"帧间隔"这类只对"出过帧之后"才有意义的指标。
 *
 * 15s 的取值依据：真机弱网起播门最坏情况实测 8~12s 才出首帧（audio 先放行），
 * 15s 既留了余量，又不会让用户盯着"加载中"超过十五秒还不知道发生了什么。 */
const NO_FRAME_FAIL_MS = 15000;

/* 停滞看门狗的三档阈值（抽成常量：同一个数字原来在两个看门狗里各写一遍，
 * 改一处忘另一处就会留下「A/V 档比 hard 档还激进」这种自相矛盾的配置）。
 *
 * STALL_SILENT_MS=8000：视频 8s 没有新帧才认「画面停了」。真机网络抖动 + 缓冲
 *   最坏让帧间隔到 3~4s，8s 已明显越过噪声区；更短会在弱网里误伤正常播放。
 * RESYNC_GIVEUP_MS=15000：native 自己在重启流时 JS 让位，但只让 15s —— 真机实测
 *   过一次 native 侧重启卡死 66s 的画面冻结，无限让位等于没有兜底。
 * HARD_STALL_MS=25000：视频没帧**且**音频字节也不再增长 = 双链路假死（TCP 涓流
 *   让 rw_timeout 永不触发，实测能冻结 60s+），只有这一档才判死。 */
const STALL_SILENT_MS = 8000;
const RESYNC_GIVEUP_MS = 15000;
const HARD_STALL_MS = 25000;

/* 直播重连提示文案（P1-4 配套）：抽成常量，因为 tick 里有两处要跟它比对
 * （「该挂了吗」「该撤了吗」），写两遍字符串迟早拼错。 */
const LIVE_RECONNECT_NOTE = '直播重连中…';

function emptyMySpace() {
  return {
    mid: 0,
    name: '',
    face: '',
    sign: '',
    level: 0,
    follower: 0,
    archiveCount: 0,
    likeNum: 0,
    order: 'pubdate',
    items: [],
    pn: 1,
    total: 0,
    noMore: false,
    loading: false,
    cardLoading: false,
    cardLoaded: false,
    historyCursor: null,
    dynamicOffset: '',
    status: ''
  };
}

function formatSpaceStats(sp) {
  if (!sp) return '';
  const parts = [];
  if (sp.follower > 0) parts.push('粉丝 ' + formatCount(sp.follower));
  if (sp.likeNum > 0) parts.push('获赞 ' + formatCount(sp.likeNum));
  const arc = sp.archiveCount > 0 ? sp.archiveCount : sp.total;
  if (arc > 0) parts.push('投稿 ' + arc);
  return parts.join(' · ');
}

export default {
  name: 'PageBili',
  data() {
    /* 画布 = 写死的机型视口（与 app.js 的 setViewPort 同源）。
     * 【第二十四轮】不再读 $falcon.env / storage 覆盖：机型参数只有
     * device_profile.js 的 X7P / X6P 两张表，画布与布局都从同一个 buildProfile 出。 */
    const _p = buildProfile({ env: readFalconEnv() });
    const L = layoutStyles(layoutFor(_p.cfg.width, _p.cfg.height));
    return {
      L: L,
      tabs: TABS,
      searchTypes: SEARCH_TYPES_UI,
      tab: 'rcmd',
      mode: 'browse', // browse=列表 | play=视频 | article=图文详情
      rcmdItems: [],
      hotItems: [],
      // 搜索四分栏（视频/图文/直播/用户）：默认未选中('')；按类型独立缓存结果与分页
      searchType: '',
      searchResults: { video: [], article: [], live: [], bili_user: [] },
      searchPages: { video: 1, article: 1, live: 1, bili_user: 1 },
      searchNoMoreMap: { video: false, article: false, live: false, bili_user: false },
      hotPn: 1,
      hotNoMore: false,
      hotMorePn: 0, // 推荐耗尽后用热门续底的页码（与 hot tab 独立）
      moreNoMore: false,
      keyword: '',
      /* 本地搜索历史（关键词，newest-first，最多 20 条；loadLocal 时从 storage 读入） */
      searchHistory: [],
      loading: false,
      statusText: '',
      // 评论上下文：视频=type 1（oid=aid）、图文=type 12（oid=专栏 aid）——回复/加载共用
      replyCtx: { oid: 0, type: 1 },
      // 图文详情（mode=article）：blocks = 文本/图片混排块（{t:'text',text} | {t:'img',src,dw,dh}）
      article: { aid: 0, title: '', author: '', cover: '', coverDh: 140, blocks: [], read: 0, like: 0, state: 'idle', note: '' },
      history: [],
      buvidShort: '',
      seekStepSec: SEEK_STEP_MS / 1000,
      play: idlePlay(),
      /* 播放控件（顶部悬浮条 / 底部控制条）显隐 + 加载动画帧号。
       * chrome=true → 中列让出 top/bar 两段给控件；单击画面取反（用户要求）。
       * frame 由 120ms 的定时器推进，驱动 B 站那套「小电视 + 跳动圆点」加载动画
       * （falcon 上没有可靠的 @keyframes，动画只能靠 JS 改样式）。 */
      ui: { chrome: true, frame: 0, side: false },
      videoScale: 1,
      videoPanX: 0,
      videoPanY: 0,
      // 登录 / 扫码
      mineView: 'info',
      profile: null,
      profileStatus: '',
      qr: { state: 'idle', rows: [], size: 0, seconds: 180, message: '准备中…', key: '' },
      // 评论（评论覆盖面板：scroller 滑动 + 行内子楼）
      replies: [],
      replyPage: 1,
      replyNoMore: false,
      replyLoading: false,
      replyStatus: '',
      replyCount: 0,
      // 展开中的子楼（单实例：root=0 收起）
      replyOpen: { root: 0, items: [], shown: 0, page: 1, noMore: false, loading: false },
      /* 【3.5.32】评论详情（用户 m02401-2）：null = 列表态；非 null = 整块评论区
       * 换成这一条的详情（返回 + 头像/昵称/时间 + 全文 + 回复列表）。
       * 存的是列表里那条对象本身（不是 rpid），返回时不用回表再查。 */
      replyDetail: null,
      /* 评论点赞（3.6.3）：在途 rpid 列表 + 详情态提示文案。
       * 为什么不复用 replyStatus：那个字段只在**列表态**有渲染点（模板里三处
       * reply-status 都在 <template v-else> 里），详情态整块被替换后根本看不到。
       * 用数组而不是 $set 挂新键：falcon 的 $set 不触发重渲染（见 onLoadMoreReply 注释）。 */
      replyLikeBusy: [],
      replyLikeTip: '',
      /* 右列简介是否展开（用户 m02342-2：默认 4 行，点一下展开全文）。
       * 换片时被 resetExtras() 复位成 false，避免上一支的展开态漏到下一支。 */
      descOpen: false,
      // 评论面板（弹幕功能已于 v2.7.0 移除：drawtext 烧帧拖垮弱稿软解）
      commentsOpen: false,
      // 播放页右栏：默认只显示评论区；点收藏时整栏被收藏夹选择覆盖（favOverlay=true）
      favOverlay: false,
      /* 【分P / 合集】右栏顶部那条切换栏与两个列表。
       *
       * tab 只有三种值：reply / pages / season。实际渲染用 epTabNow ——
       * 切到一个没有分P的稿件后，tab 可能还停在 'pages'，那时必须回落到评论，
       * 否则右栏会变成一片空白。
       *
       * pages / season 由 view 接口带回来（openVideo 的 session），**不额外请求**：
       * 每次起播本来就要 view，这两份数据是白拿的。 */
      ep: {
        tab: 'reply',
        switching: false,
        note: '',
        pageIndex: -1,
        pages: [],
        season: null
      },
      // 互动（点赞/投币/收藏）状态与结果反馈
      act: { like: 0, coin: 0, fav: false, status: '', busy: false, likeCount: 0, coinCount: 0, favCount: 0 },
      favFolders: [],
      favStatus: '',
      // 竖屏播放态：评论/简介抽屉开关与当前页签
      ptCommentOpen: false,
      ptTab: 'reply',
      // 可拖动进度条：拖动中的临时位置（null=未拖动，跟随播放）
      /* 版本号只有一个来源：services/updater.js 的 APP_VERSION（单测断言它等于
       * package.json 的 version）。模板里不再写死版本号 —— 以前写死过一次，
       * 发版时漏改就会在「我的」页显示旧版本号。
       *
       * 必须是 data 而不是 methods：falcon 的模板遇到 {{ appVersion }} 不会自动调用
       * 方法，只会把函数本身渲染成 "function bound appVersion(){...}"（真机实测），
       * 想吃方法就得写 {{ appVersion() }}。版本号是常量，放 data 最省事也最不容易错。 */
      appVersion: APP_VERSION,
      seekDragMs: null,
      // 播放页右下输入框里的待发送评论（用户手绘稿 m11950：
      // 点输入框唤起系统输入法回填文本，点右侧「发送」按钮才真正提交）
      cinText: '',
      /* 「我的 → 视频调节 / 直播」设置（services/video_settings.js）。
       * 注意 falcon 没有原生 <select>，用「点击轮转下一个选项」交互（nextOptionId）。
       * v3.3.0 起分辨率与帧率合并为单一画质档（如 '1080p 60fps'），
       * 因为 B 站的 qn 编码本身就把两者绑在一起，360p/480p 根本没有 60fps 档。 */
      videoSettings: DEFAULT_VIDEO_SETTINGS,
      /* CC 字幕：on/lan 持久化在 bili_cc_settings；cues 是下载解析后的时轴。
       * ccActive = 开 + 真的有字幕句 → 顶栏那 18px 才画字幕（第十轮起
       * 不再收缩视频矩形：X7 的 videoscale caps 起播时定死，改矩形会毁画面）。 */
      cc: {
        on: false,
        lan: '',
        keepOnSegment: true,
        tracks: [],
        cues: [],
        lanDoc: '',
        status: '',
        loading: false,
        posMs: 0,
        /* 【3.5.21】cues 归属的 cid。cues 脱离了「属于哪个视频」就必然串片：
         * 只要上一支视频的 cues 还在、新视频已经在播，渲染出来的就是
         * 「新画面 + 旧字幕」。subtitleText() 用 ccOwned 校验这个字段。 */
        cid: 0,
        /* 每次拉取的字幕请求序号：同一 gen 内两次调用（initExtras 与
         * onCcToggle→reloadCc）靠它分先后，晚到的旧请求不能覆盖新结果。 */
        req: 0,
        /* 【3.6.5】拉字幕的链令牌：同一 gen 内可能并发两条链，只有最后一条能落库。 */
        chain: 0,
        /* 【3.6.2】本稿已被上游判死（用户 m05228：「这个视频就是没有字幕的，
         * 为什么还有字幕按钮」）。tracks 非空只说明「有轨道条目」，实测同一 cid
         * 会挂 4~6 条属于别的片子的 AI 产物，全部被覆盖率/关键词判据拒掉。
         * 那种情况下键留着只是个点了永远不出字幕的死键，ccHasTracks 读它收起。 */
        dead: false
      },
      /* 【3.5.14】弹幕：模式持久化在 bili_dm_settings，列表按 6 分钟分片拉取。
       * 为什么必须烧进视频帧：KMS 平面里视频层（Esmart1-win0, zpos=2）
       * 永远压在 Falcon UI（Esmart0-win0, zpos=0）之上，UI 层的 DOM 盖不住
       * 画面 —— 想「弹幕浮在视频上」只有两条路：再占一个空闲 Esmart 平面
       * （zpos 不可控、跨机型风险大），或者把字画进帧里（选这条）。
       * seg 缓存用 Map 存已解析的分片，切集/teardown 全清。 */
      dm: {
        mode: DM_MODE_DEFAULT,
        size: DM_SIZE_DEFAULT,
        segIdx: 0,
        list: [],
        cache: null,
        seen: null,
        status: '',
        loading: false,
        ready: false,
        /* 【3.5.27】这批数据有没有喂进**当前**那个 native 会话。
         * native 的 OPEN/RELEASE 都会 dm_clear()（换视频、退后台重开都会走），
         * 而 JS 的 list 还在 —— 少了这个标志就分不清「表是空的」和「还没喂」。 */
        fed: false,
        /* 【3.5.27】JS 认为 native 侧此刻生效的模式号，-1 = 不确定（会话刚重建）。
         * 会话重建时 native 的 dm_mode 会被 PB2_CMD_RELEASE 归零，这里跟着标脏，
         * 250ms 钟的心跳发现不一致就补推一次 —— 稳态下两者相等，不发命令。 */
        native: -1,
        failIdx: 0,
        failCount: 0,
        uiLanes: [],
        uiAreaH: 0
      },
      liveDm: {
        connId: 0,
        roomid: 0,
        connected: false,
        connecting: false,
        status: '',
        baseAt: 0,
        pollTimer: 0
      },
      /* 互动视频：一个 node 对应一个片段；choices 是该片段条件过滤后的选项。
       * history 保存每个片段的 (node, vars) 快照，「回退」不用再请求网络。 */
      interact: {
        active: false,
        visible: false,
        busy: false,
        bvid: '',
        graphVersion: 0,
        edgeId: 0,
        cid: 0,
        node: null,
        vars: {},
        choices: [],
        history: [],
        step: 0,
        status: '',
        countdown: 0,
        leaf: false,
        noBacktracking: false,
        baseItem: null,
        segment: 0,
        /* 题型与题面窗口（来自 node.question）：
         *   autoJump   type=0，空选项自动跳转，不渲染选项面板
         *   pauseVideo 片尾停住等选择（真实稿恒为 1）
         *   leadMs     题面提前量（start_time_r=300 → 3000ms）
         *   questionMs duration>0 时的倒计时，到点走默认项
         *   pending    题面已到/用户收起后，右列输入框位置显示「显示本段互动选项」 */
        pending: false,
        autoJump: false,
        pauseVideo: false,
        leadMs: 0,
        questionMs: 0,
        waiting: false,
        dismissed: false
      },
      sleepTimer: {
        pickerOpen: false,
        wheelHour: 0,
        wheelMin: 15,
        active: false,
        endAtMs: 0,
        remainMs: 0
      },
      /* 检查更新弹窗状态（v3.5.5）。stage 是单向推进的状态机：
       *   idle → checking → (ready | latest | error)
       *   ready → downloading → installing → done | error
       * mode 只影响按钮组：auto（进入软件时自动检测，4 个按钮）
       *                   manual（「我的」页手动检测，2 个按钮）。
       * 弹窗本身是「整页替换」（v-if="upd.visible"），不是浮层 —— 见模板注释。 */
      upd: {
        visible: false,
        mode: 'auto',
        // 命中的检测源 id（'gitcode' / 'github'），决定按钮文案与镜像是否有意义
        source: 'gitcode',
        stage: 'idle',
        message: '',
        release: null,
        lines: [],
        tip: '',
        busy: false
      },
      /* 在线公告弹窗状态（GitCode 公告仓库，分页展示全部系统公告 + 最新普通公告） */
      ann: {
        visible: false,
        viewMode: 'detail',
        fromList: false,
        loading: false,
        error: '',
        index: 0,
        items: []
      },
      /* 工单反馈弹窗状态（GitCode Issue：dz56dz/BiliNext-Report 填表） */
      ticketFreqOptions: FREQUENCY_OPTIONS,
      ticket: {
        visible: false,
        deviceModel: 'X6 Pro',
        modelPicked: false,
        boardModel: '',
        osBuild: '',
        connectedDevice: '',
        description: '',
        steps: '',
        expected: '',
        actual: '',
        frequency: 'always',
        sending: false,
        status: '',
        statusIsErr: false
      },
      sponsorVisible: false,
      /* 作者主页状态（mode === 'space'） */
      spaceOrders: SPACE_ORDERS,
      mySpaceOrders: MY_SPACE_ORDERS,
      mySpace: emptyMySpace(),
      space: {
        mid: 0,
        name: '',
        face: '',
        sign: '',
        level: 0,
        follower: 0,
        following: false,
        archiveCount: 0,
        likeNum: 0,
        official: '',
        order: 'pubdate',
        items: [],
        pn: 1,
        total: 0,
        dynamicOffset: '',
        noMore: false,
        loading: false,
        cardLoading: false,
        followBusy: false,
        status: ''
      },
      /* BiliNext 外观与主题 */
      themeId: 'pink',
      frostId: 'standard',
      colorMode: 'dark',
      themePresets: THEME_PRESETS,
      frostList: FROST_ORDER.map((k) => FROST_PRESETS[k]),
      settingsCat: 'app',
      /* BiliNext 私信状态 */
      msgSessions: [],
      activeMsgKey: '',
      msgItems: [],
      msgHasMore: false,
      msgMinSeqno: '',
      msgLoadingMore: false,
      msgLoading: false,
      msgSending: false,
      msgStatus: '',
      msgUnreadTotal: 0,
      msgDraft: '',
      playSideOpacity: 1,
      homeVisibleLimit: 0,
      hotVisibleLimit: 0,
      spaceAllCount: 0,
      mySpaceAllCount: 0,
      /* 视频离线缓存 */
      videoCache: [],
      dlJob: null,
      cacheManage: false,
      guestCacheOpen: false
    };
  },
  computed: {
    // 关于区的小二维码（模块加载时已编码好，这里只做取值，避免每次重算 RS 编码）
    aboutQrRows() {
      return ABOUT_QR_ROWS;
    },
    spQrSrc() {
      return sponsorQrPng;
    },
    spQrPx() {
      const h = (this.L && this.L.num && this.L.num.height) || 266;
      return Math.max(132, Math.round(h * 0.68));
    },
    spQrBoxStyle() {
      const s = (this.spQrPx + 12) + 'px';
      return { width: s, height: s };
    },
    spQrImgStyle() {
      const s = this.spQrPx + 'px';
      return { width: s, height: s };
    },
    currentItems() {
      return this.tab === 'hot' ? this.hotItems : this.rcmdItems;
    },
    themeObj() {
      return buildTheme(this.themeId, this.frostId, this.colorMode);
    },
    themeStyles() {
      return this.themeObj.styles;
    },
    activeMsgSession() {
      const list = this.msgSessions || [];
      for (let i = 0; i < list.length; i++) {
        if (list[i].id === this.activeMsgKey) return list[i];
      }
      return list.length ? list[0] : null;
    },
    homeRawItems() {
      if (this.keyword) return this.searchResults[this.searchType || 'video'] || [];
      if (!this.searchType) return this.rcmdItems;
      return this.searchResults[this.searchType] || [];
    },
    homeDisplayItems() {
      const raw = this.homeRawItems;
      if (this.homeVisibleLimit > 0 && raw.length > this.homeVisibleLimit) {
        return raw.slice(0, this.homeVisibleLimit);
      }
      return raw;
    },
    hotDisplayItems() {
      if (this.hotVisibleLimit > 0 && this.hotItems.length > this.hotVisibleLimit) {
        return this.hotItems.slice(0, this.hotVisibleLimit);
      }
      return this.hotItems;
    },
    spaceHasMore() {
      return !this.space.noMore || this.space.items.length < this.spaceAllCount;
    },
    mySpaceHasMore() {
      return !this.mySpace.noMore || this.mySpace.items.length < this.mySpaceAllCount;
    },
    // ---- 检查更新弹窗的展示文案（全部由 upd.stage 推导，模板里不写分支逻辑）----
    updHead() {
      if (this.upd.stage === 'checking') return '正在检查更新…';
      if (this.upd.stage === 'latest') return '已是最新版本 · v' + APP_VERSION;
      if (this.upd.stage === 'downloading') return '正在下载新版本…';
      if (this.upd.stage === 'installing') return '正在安装…';
      if (this.upd.stage === 'done') return '安装完成';
      if (this.upd.stage === 'error') return '检查更新失败';
      return this.upd.release ? '发现新版本 ' + this.upd.release.tag : '检查更新';
    },
    // 包大小（下载前告诉用户要下多少，266px 屏没有进度条，这是唯一的量级提示）
    // 版本徽标 / 包大小只在「有包可装」的阶段显示（见模板注释）
    updShowMeta() {
      const st = this.upd.stage;
      return st === 'ready' || st === 'downloading' || st === 'installing' || st === 'done';
    },
    updSizeText() {
      const r = this.upd.release;
      if (!r || !(r.assetSize > 0)) return '';
      return (r.assetSize / 1024).toFixed(0) + ' KB';
    },
    updBusy() {
      return this.upd.stage === 'checking' || this.upd.stage === 'downloading' ||
             this.upd.stage === 'installing';
    },
    // 命中的检测源名（没命中时显示主源，避免出现空的「直连 」）
    updSourceLabel() {
      return sourceLabel(this.upd.source);
    },
    // 第二个按钮换哪个源：两个平台互为备用（GitCode 国内通、GitHub 海外通）
    updAltSource() {
      return this.upd.source === 'github' ? 'gitcode' : 'github';
    },
    updAltLabel() {
      return sourceLabel(this.updAltSource);
    },
    // 右下角小字：把「为什么不能点」讲清楚（资产缺失、来源是哪个平台、缓存在哪）
    updTip() {
      if (this.upd.tip) return this.upd.tip;
      const r = this.upd.release;
      if (this.upd.stage === 'ready' && r && !r.assetUrl) return '该版本没有可用安装包';
      if (this.upd.stage === 'ready') {
        return '当前 v' + APP_VERSION + ' · 直连 ' +
               this.updSourceLabel + ' / ' + this.updAltLabel;
      }
      if (this.upd.stage === 'done') return '重新打开软件即可使用新版本';
      return '';
    },
    annCurrent() {
      if (!this.ann || !Array.isArray(this.ann.items) || !this.ann.items.length) return null;
      const idx = this.ann.index >= 0 && this.ann.index < this.ann.items.length ? this.ann.index : 0;
      return this.ann.items[idx] || null;
    },
    // 搜索活跃类型的条目视图（四分栏：视频/图文/直播/用户各自缓存，切换零请求）
    searchItems() {
      return this.searchResults[this.searchType || 'video'] || [];
    },
    searchEmptyTitle() {
      if (this.searchType === 'article') return '搜索 B 站专栏与图文';
      if (this.searchType === 'live') return '搜索 B 站直播间';
      if (this.searchType === 'bili_user') return '搜索 B 站用户';
      if (this.searchType === 'video') return '搜索 B 站视频';
      return '搜索 B 站内容';
    },
    searchEmptyDesc() {
      if (this.searchType === 'article') return '点击上方搜索框输入关键词，即可以杂志双列卡片浏览专栏文章';
      if (this.searchType === 'live') return '点击上方搜索框输入关键词，即可查找正在开播的直播间';
      if (this.searchType === 'bili_user') return '点击上方搜索框输入关键词，即可查找 UP 主并进入个人主页';
      if (this.searchType === 'video') return '点击上方搜索框输入关键词，即可浏览与播放相关视频投稿';
      return '点击上方搜索框输入关键词进行搜索';
    },
    // 评论面板返回按钮文案（跟随所在模式）
    commentsBackLabel() {
      return this.mode === 'article' ? '收起' : '返回播放';
    },
    articleStageStyle() {
      return this.commentsOpen ? this.L.articleStageSide : this.L.articleStageFull;
    },
    articleStageWrapStyle() {
      return { width: this.articleStageStyle.width };
    },
    articlePaperStyle() {
      return this.commentsOpen ? this.L.articlePaperSide : this.L.articlePaperFull;
    },
    articleInnerNum() {
      return this.commentsOpen ? this.L.num.artInnerSide : this.L.num.artInnerFull;
    },
    articleCoverH() {
      const baseH = Number(this.article && this.article.coverDh) || 160;
      const ratio = Math.min(1, this.articleInnerNum / 880);
      return Math.max(80, Math.round(baseH * ratio));
    },
    articleCommentsRailStyle() {
      const panel = this.themeStyles.playPanel || {};
      const rail = this.themeStyles.rail || {};
      return {
        backgroundColor: panel.backgroundColor || '#0B0D12',
        borderLeftWidth: '1px',
        borderLeftColor: rail.borderRightColor || 'rgba(255, 255, 255, 0.09)',
        borderRightWidth: '0px'
      };
    },
    articleCommentRowStyle() {
      const rail = this.themeStyles.rail || {};
      return {
        backgroundColor: 'rgba(0, 0, 0, 0)',
        borderWidth: '0px',
        borderBottomWidth: '1px',
        borderBottomColor: rail.borderRightColor || 'rgba(255, 255, 255, 0.09)',
        borderRadius: '0px'
      };
    },
    stateLabel() {
      return STATE_LABELS[this.play.state] || '';
    },
    btnText() {
      if (this.play.state === 'loading') return '…';
      return this.play.state === 'paused' ? '开始' : '暂停';
    },
    /* 【第三十轮】播完也保留视频洞。
     * 用户真机截图：「视频播完之后删除这个已播完的遮挡页」。旧逻辑里
     * holeVisible 只管 playing/paused，一进 ended 就把整块视频区换成
     * .play-idle（不透明底色 + 居中「已播完」），画面被它整块盖掉。
     * 现在播完继续挖洞，KMS 平面的末帧留在屏上（参考系统播放器的做法：
     * 播完停在最后一帧，只在控制条上显示 02:32 / 02:32 与「已播完」）。
     * 末帧由 kmssink 的 last-sample 保留；万一 native 已经 teardown，
     * 洞下面是纯黑，同样不会出现遮挡页。 */
    holeVisible() {
      const st = this.play.state;
      return this.mode === 'play' &&
        !this.play.listenMode &&
        !this.play.audioOnly &&
        (st === 'playing' || st === 'paused' || st === 'ended');
    },
    screenOffPlayOn() {
      return isScreenOffPlay(this.videoSettings);
    },
    shouldKeepAudioInBg() {
      return !!(this.screenOffPlayOn || (this.play && this.play.listenMode));
    },
    listenUiOn() {
      return this.mode === 'play' && !!(this.play && this.play.listenMode);
    },
    listenSwitchTrackStyle() {
      const accent = (this.themeObj && this.themeObj.accent) || '#FB7299';
      if (this.listenUiOn) {
        return {
          backgroundColor: accent,
          borderColor: accent,
          justifyContent: 'flex-end'
        };
      }
      return {
        backgroundColor: 'rgba(255, 255, 255, 0.08)',
        borderColor: '#FFFFFF',
        justifyContent: 'flex-start'
      };
    },
    listenSwitchThumbStyle() {
      return { backgroundColor: '#FFFFFF' };
    },
    listenSwitchTextStyle() {
      const accent = (this.themeObj && this.themeObj.accent) || '#FB7299';
      return { color: this.listenUiOn ? accent : '#7A8290' };
    },
    ptAudioStageStyle() {
      const pw = (this.L && this.L.num && this.L.num.pW) ? this.L.num.pW : 266;
      const vh = (this.L && this.L.num && this.L.num.pVideoH) ? this.L.num.pVideoH : 473;
      const dx = Math.round((vh - pw) / 2);
      const dy = Math.round((pw - vh) / 2);
      return {
        width: pw + 'px',
        height: vh + 'px',
        transform: 'translate(' + dx + 'px, ' + dy + 'px) rotate(90deg)'
      };
    },
    audioCcActive() {
      return this.mode === 'play' && !this.isLivePlay && (this.cc.on || this.listenUiOn) && this.cc.cues.length > 0;
    },
    audioSubtitleLines() {
      /* 必须先读 cc.posMs 进依赖表（同 subtitleText 3.6.6 修复），再做后续门控 */
      const ccPos = this.cc.posMs;
      if (!this.listenUiOn || !this.ccOwned || !this.cc.cues.length) return [];
      const targetPos = this._seekNoteAt > 0
        ? Math.max(0, Math.floor(this.play.positionMs || 0))
        : (ccPos + CC_LEAD_MS);
      return subtitleLinesAt(this.cc.cues, targetPos, 0, 3).lines;
    },
    audioSubtitleHint() {
      if (this.isLivePlay) return '直播音频播放中';
      if (this.cc.loading) return '正在加载字幕…';
      if (!this.hasLogin) return '登录后可加载视频字幕';
      if (this.cc.status) return this.cc.status;
      return '当前视频暂无可用字幕';
    },
    audioStatusBadge() {
      const note = this.play && this.play.note;
      if (note && note !== '息屏音频播放中') return note;
      if (this.play && this.play.state === 'paused') return '已暂停 · 音频播放';
      if (this.cc && this.cc.lanDoc && this.ccOwned) return '听视频 · ' + this.cc.lanDoc;
      return '音频播放中';
    },
    sleepHours() {
      return SLEEP_HOURS;
    },
    sleepMinutes() {
      return SLEEP_MINUTES;
    },
    sleepRemainText() {
      return formatCountdownClock(this.sleepTimer ? this.sleepTimer.remainMs : 0);
    },
    sleepBtnLabel() {
      if (this.sleepTimer && this.sleepTimer.active) return '定时 ' + this.sleepRemainText;
      return '定时关闭';
    },
    sleepConfirmLabel() {
      const h = this.sleepTimer ? this.sleepTimer.wheelHour : 0;
      const m = this.sleepTimer ? this.sleepTimer.wheelMin : 0;
      const ms = computeSleepDurationMs(h, m);
      if (ms <= 0) return '请选择时长';
      return '开始 (' + formatSleepPickLabel(h, m) + ')';
    },
    sleepPanelW() {
      if (this.isPortraitPlay) {
        const pw = (this.L && this.L.num && this.L.num.pW) ? this.L.num.pW : 266;
        return Math.max(180, pw - 16);
      }
      return (this.L && this.L.num && this.L.num.right) ? this.L.num.right : 243;
    },
    sleepPanelH() {
      if (this.isPortraitPlay) {
        const bh = (this.L && this.L.num && this.L.num.pBottomH) ? this.L.num.pBottomH : 431;
        return Math.max(220, bh - 12);
      }
      return (this.L && this.L.num && this.L.num.height) ? this.L.num.height : 266;
    },
    sleepHeadStyle() {
      return { width: this.sleepPanelW + 'px', height: '32px' };
    },
    sleepColLabelsStyle() {
      return { width: this.sleepPanelW + 'px', height: '20px' };
    },
    sleepWheelsRowStyle() {
      return { width: this.sleepPanelW + 'px', height: (SLEEP_WHEEL_ITEM_H * 5) + 'px' };
    },
    sleepWheelStyle() {
      const w = Math.max(72, Math.floor((this.sleepPanelW - 36) / 2));
      return { width: w + 'px', height: (SLEEP_WHEEL_ITEM_H * 5) + 'px' };
    },
    sleepWheelItemStyle() {
      return { height: SLEEP_WHEEL_ITEM_H + 'px' };
    },
    sleepWheelPadStyle() {
      return { height: (SLEEP_WHEEL_ITEM_H * 2) + 'px' };
    },
    sleepFootStyle() {
      const h = Math.max(40, this.sleepPanelH - 32 - 20 - SLEEP_WHEEL_ITEM_H * 5);
      return { width: this.sleepPanelW + 'px', height: h + 'px' };
    },
    idleText() {
      if (this.play.listenMode || this.play.audioOnly) return '音频播放中';
      if (this.play.state === 'loading') return '取流中…';
      if (this.play.state === 'error') return '起播失败 · 返回列表';
      /* 直播下播与点播播完是两种语义：点播说「已播完」，直播说「直播已结束」
       * （用户反馈里「主播下播」≠「我看完了」）。P1-4。 */
      if (this.play.state === 'ended') return this.isLivePlay ? '直播已结束' : '已播完';
      return '';
    },
    infoTitle() {
      const s = this.play.session;
      if (!s) return '';
      const t = s.title || '';
      /* 多 P 稿件：标题后附当前 P 的名字（"【某某】… · P2 第二段"）。
       * part 等于 title 时不重复 —— 很多稿件 P1 的 part 就是稿件名本身。 */
      const p = s.part || '';
      return p && p !== t ? t + ' · ' + p : t;
    },
    infoUp() {
      return this.play.session ? this.play.session.up : '';
    },
    /* 【3.5.32】UP 主头像（用户 m02401-3：「视频播放界面左侧添加作者头像」）。
     * upFace 由 play_session 从 view.owner.face 原样透出，这里过一遍
     * normalizeImageUrl（设备上 i0/i1/i2.hdslb.com 解析不了，必须换成
     * archive.biliimg.com，见 services/imgurl.js 头注释）。
     * 归一失败返回空串，模板那边 v-if 直接不画 <image>，不会留黑框。 */
    infoFace() {
      const s = this.play.session;
      if (!s || !s.upFace) return '';
      return normalizeImageUrl(s.upFace);
    },
    /* 【3.5.32】作者行文案：昵称 + 发布时间（用户 m02342-3：「左侧作者名称旁边
     * 添加显示视频发布时间」）。pubdate 是 view 接口的秒级时间戳，乘 1000 交给
     * formatHistoryTime —— 与播放历史、评论时间共用同一套「同天 HH:MM / 昨天 /
     * MM-DD」口径，用户看到的时间风格在全 App 内一致。
     * 老 native / 本地文件没有 pubdate（0），此时只显示昵称，不留一个孤零零的分隔点。 */
    infoUpLine() {
      const s = this.play.session;
      if (!s) return '';
      const up = s.up || '';
      const t = s.pubdate > 0 ? formatHistoryTime(s.pubdate * 1000, Date.now()) : '';
      if (!t) return up;
      return up ? up + ' · ' + t : t;
    },
    /* 当前播放会话是不是直播（用户反馈 m07570-3：「直播界面不应该出现评论区、
       三个按钮、和进度条」）。
     *
     * 判据只能看 session.live：play_session.js 的 openVideo 会把 resolveLiveUrl()
     * 的 live:true 原样带进 session（:404 `live: !!rs.live`），而 session 是
     * 播放页唯一的真相源（idlePlay() 的 session 是 null）。不能看 durationMs===0，
     * 因为 durationMs 未知的点播（如 durl 回退）也是 0，会误判。 */
    isLivePlay() {
      return this.mode === 'play' && !!(this.play.session && this.play.session.live === true);
    },
    isPortraitPlay() {
      return this.mode === 'play' && !this.isLivePlay && !!(this.play.session && this.play.session.portrait === true);
    },
    /* 【第二十二轮】本地文件：没有 aid/cid，评论 / 点赞 / 字幕 / 互动全都无从谈起。
     * 页面据此隐藏点赞三连、把右栏换成静态信息 —— 否则会留下能点但必然失败的入口。 */
    /* ---------- CC 字幕 / 互动视频 ---------- */
    /* 【3.5.31】本稿是否有 CC 轨道 —— 左列那颗「字幕」键与互动面板那颗的显示条件。
     * 加载中也算「有」：否则起播后那一秒里键时有时无，左列宽度肉眼可见地抖两下
     * （.pctrl-btn 是 flex-basis:0 等分，少一颗其余立刻变宽）。 */
    ccHasTracks() {
      if (this.isLivePlay) return false;
      /* 3.6.2：上游判死的稿件不挂键（见 cc.dead 注释）。 */
      if (this.cc.dead) return false;
      return this.cc.tracks.length > 0 || this.cc.loading;
    },
    /* 「我的 → 字幕语言」的可选列表（按语言去重，中文系在前）。 */
    ccLangOptions() {
      return subtitleLangOptions(this.cc.tracks);
    },
    ccActive() {
      return this.cc.on && this.cc.cues.length > 0 && !this.isLivePlay && this.mode === 'play';
    },
    /* 【3.5.21】cues 是否属于**当前这支视频**。
     * 这个判据只挡「显示哪一句」，不进 ccActive —— 后者同时决定底部字幕带的
     * 高度（bands.cc），换片瞬间翻成 false 会让视频矩形变高并触发 setVideoRect，
     * native 侧那是走 seek 重建整条管线（黑屏 0.4~0.6s），代价远大于收益。 */
    ccOwned() {
      const cur = (this.play.session && this.play.session.cid) || 0;
      return cur > 0 && this.cc.cid === cur;
    },
    /* 【已下线】全屏态。用户 m20514：主播放界面已经填充满了，全屏按钮与
     * 整块面板都拆了。现在的沉浸态是 ui.side（点画面藏/显左右两列），
     * 它不改中列宽高，只把字幕盒子按整个视口居中（见 bandPx / buildVideoRect）。
     */
    /* 视频区/控件带的宽度。**【3.5.6 第二十一轮：恒等于中列宽】**
     *
     * 用户明确要求：点全屏后**不对视频位置做任何改动**，只把控件挪到右手边。
     * 所以"全屏"从"改几何"彻底变成"换 UI"：
     *   · 中列宽高、视频洞位置、底部条占位、字幕带，全屏与普通态逐像素相同；
     *   · 一次 setVideoRect 都不下发（更不重开），KMS 平面自始至终没被碰过；
     *   · 左边那列留在原地、内容换成纯黑，右列换成控制面板。
     *
     * 这样做是因为前几轮所有"画面被压成扁方形"的路都出在"运行期改矩形 / 用新
     * 矩形重开"上：videoscale 的 caps 在起播时按矩形定死，任何事后调整都可能
     * 让 buffer 尺寸与平面窗口不一致。不碰它，就没有变形的可能。 */
    midW() {
      return this.L.num.videoW;
    },
    /* 中列分段（顶部悬浮条 / 视频洞 / 控制条）—— 唯一几何来源。
     *
     * 【3.5.6 第十轮：几何必须恒定，绝不能跟着控件显隐变】
     * X7 Pro 的 sw_scale=1 会在起播时往管线里插一级 videoscale，输出 caps
     * 是 `video/x-raw,width=<g_w.rect.w>,height=<g_w.rect.h>` —— **按起播时的
     * 矩形定死**。播放中改 render-rectangle，kmssink 只能拿旧尺寸的 buffer
     * 去贴新矩形：真机照片里「点一下隐藏进度条，画面变宽却被推到下半屏、
     * 底部被裁」就是这个。`session.c` 里那句 "改 render-rectangle 对它的
     * 显示尺寸毫无作用" 是同一件事的另一半。
     *
     * 所以：
     *   · `chrome` 恒传 true —— 顶栏/控制条的那两段像素**永远让出来**，
     *     控件隐藏时只是把内容换成纯黑，尺寸一像素都不动；
     *   · `cc` 恒传 false —— 不再有独立的底部字幕带，字幕改由上面那条
     *     18px 顶栏承载（参考系统播放器里字幕也在画面上方）；
     *   · 全屏态也保留控制条（barH 不归零）—— 用户真机反馈「全屏后点下方
     *     不出进度条」。控制条那 32px 一旦让给画面，就没有任何 UI 像素能画
     *     进度条了（KMS 平面盖在 UI 之上，画不上去）。
     *   · 全屏与普通态的视频段**高度相同**（都是 H-18-32），16:9 的矩形尺寸
     *     因此完全一样（409x230），只有 x 变成居中 —— caps 不用变，也就不会
     *     再出现「全屏后被压扁」。代价是全屏不会把画面放大，这是 X7 上
     *     videoscale caps 起播定死带来的硬限制（换尺寸必然重建，重建就会变形）。
     * 只有进/出全屏才换矩形，而且只换位置、不换尺寸。 */
    bands() {
      return planBands({
        totalH: this.L.num.height,
        chrome: true,
        /* 字幕与进度条通过 waylandsink 叠加渲染在画面上方，不再扣减画面高度 */
        cc: false,
        live: this.isLivePlay,
        full: false,
        ccFull: true,
        topH: 0,
        ccH: CC_BAND_H,
        barH: 0
      });
    },
    /* 视频 + 字幕那一列：宽度恒等于中列宽（全屏也不变，见 midW 的注释）。 */
    stageStyle() {
      /* 【3.5.12】中列只剩「视频段 + 字幕带」两段（底部条已搬去右列）。
       * 视频段不再随控件显隐变化：它恒等于 bands.video = H − 字幕带。 */
      return { width: this.midW + 'px', height: (this.bands.video + this.bands.cc) + 'px' };
    },
    /* **当前生效**的轨道宽度：普通态 = 右列顶部那条进度条，全屏态 = 右列面板。
     * 原生 seekbar 的盒子宽、以及右侧总时长那一格的排布都从这里出，
     * 换布局时自动跟着走，不会出现"拖在这儿、控件在那儿"。 */
    seekTrackW() {
      return this.barSlots.track;
    },
    /* 字幕带是否要占像素：**由几何决定，不由"当前有没有句子"决定**。
     *
     * 【3.5.6 第十九轮：这一条曾漏出上一屏的控制条】
     * 旧实现是 `bands.cc > 0 && !!subtitleText`：两句字幕之间（以及刚开字幕、
     * 当前时间还没落到任何 cue 上时）subtitleText 是空串，整条 18px 的带子
     * 就不渲染 —— 但 bands.cc 仍然是 18，那 18px 的 UI 像素**没人画**。
     * falcon 不主动清屏，上一屏底部控制条的像素就从这条缝里透出来，
     * 真机看着就是「全屏时多出一条进度条」。
     * 现在只要几何上有这条带子就渲染它（没有台词时是一块纯黑），
     * 画的像素和让出的像素严格一对一。 */
    ccBarVisible() {
      return this.bands.cc > 0;
    },
    ccOverlayVisible() {
      return this.holeVisible && this.ccActive && this.ccOwned && !!this.subtitleText;
    },
    popupBarVisible() {
      return this.holeVisible && this.ui.chrome === true;
    },
    dmUiVisible() {
      return this.holeVisible && !!this.play.useWayland &&
        this.dm.mode !== 'off' && this.dm.uiLanes.length > 0 && (this.dm.uiAreaH || 0) > 0;
    },
    dmItemClass() {
      if (this.dm.size === 'large') return 'dm-item-l';
      if (this.dm.size === 'mid') return 'dm-item-m';
      return 'dm-item-s';
    },
    dmLayerStyle() {
      const ovH = (this.ccOverlayVisible ? 20 : 0) + (this.popupBarVisible ? 34 : 0);
      const holeTotalH = Math.max(0, this.bands.video - ovH);
      const areaH = Math.min(holeTotalH, this.dm.uiAreaH || 0);
      return {
        width: this.midW + 'px',
        height: areaH + 'px',
        marginTop: '-' + holeTotalH + 'px',
        marginBottom: Math.max(0, holeTotalH - areaH) + 'px'
      };
    },
    dmFullLayerStyle() {
      const ovH = (this.ccOverlayVisible ? 20 : 0) + (this.popupBarVisible ? 34 : 0);
      const holeTotalH = Math.max(0, this.bands.video - ovH);
      const areaH = Math.min(holeTotalH, this.dm.uiAreaH || 0);
      const fullW = this.L.num.width;
      return {
        width: fullW + 'px',
        height: areaH + 'px',
        marginLeft: '-' + fullW + 'px'
      };
    },
    ccOverlayStyle() {
      return { width: this.midW + 'px', height: '20px' };
    },
    ptVideoOvStyle() {
      const pw = (this.L && this.L.num && this.L.num.pW) ? this.L.num.pW : 266;
      const vh = (this.L && this.L.num && this.L.num.pVideoH) ? this.L.num.pVideoH : 473;
      const dx = Math.round((vh - pw) / 2);
      const dy = Math.round((pw - vh) / 2);
      return {
        width: pw + 'px',
        height: vh + 'px',
        marginTop: '-' + pw + 'px',
        transform: 'translate(' + dx + 'px, ' + dy + 'px) rotate(90deg)'
      };
    },
    ptFullOvStyle() {
      const pw = (this.L && this.L.num && this.L.num.pW) ? this.L.num.pW : 266;
      const ph = (this.L && this.L.num && this.L.num.pH) ? this.L.num.pH : 960;
      const dx = Math.round((ph - pw) / 2);
      const dy = Math.round((pw - ph) / 2);
      return {
        width: pw + 'px',
        height: ph + 'px',
        marginLeft: '-' + ph + 'px',
        transform: 'translate(' + dx + 'px, ' + dy + 'px) rotate(90deg)'
      };
    },
    ptDmLayerStyle() {
      const pw = (this.L && this.L.num && this.L.num.pW) ? this.L.num.pW : 266;
      const vh = this.ui.side
        ? ((this.L && this.L.num && this.L.num.pH) ? this.L.num.pH : 960)
        : ((this.L && this.L.num && this.L.num.pVideoH) ? this.L.num.pVideoH : 473);
      const reserve = (this.ccOverlayVisible ? 28 : 0) + (this.popupBarVisible ? 34 : 0);
      const maxH = Math.max(40, vh - reserve);
      const areaH = Math.min(maxH, this.dm.uiAreaH || 0);
      return {
        width: pw + 'px',
        height: areaH + 'px'
      };
    },
    ptCcOverlayStyle() {
      const pw = (this.L && this.L.num && this.L.num.pW) ? this.L.num.pW : 266;
      return { width: pw + 'px' };
    },
    ptOverlayBarStyle() {
      const pw = (this.L && this.L.num && this.L.num.pW) ? this.L.num.pW : 266;
      return { width: pw + 'px', height: '34px' };
    },
    ptOverlayTrackStyle() {
      const pw = (this.L && this.L.num && this.L.num.pW) ? this.L.num.pW : 266;
      const w = Math.max(60, pw - 8 - 27 - 34 - 34 - 39);
      return { width: w + 'px' };
    },
    ptHoleLayout() {
      const vh = (this.L && this.L.num && this.L.num.pVideoH) ? this.L.num.pVideoH : 473;
      const pw = (this.L && this.L.num && this.L.num.pW) ? this.L.num.pW : 266;
      const vx = (this.L && this.L.num && this.L.num.pVideoX) ? this.L.num.pVideoX : 431;
      return videoHoleLayout(vh, pw, this.videoScale, {
        uiSide: this.ui.side === true,
        panX: this.videoPanX,
        panY: this.videoPanY,
        midX: vx,
        viewportW: this.L.num.width
      });
    },
    ptPreviewReplies() {
      return (this.replies || []).slice(0, 6);
    },
    overlayBarStyle() {
      return { width: this.midW + 'px', height: '34px' };
    },
    overlayTrackStyle() {
      const w = Math.max(80, this.midW - 28 - 42 - 42 - 42 - 28);
      return { width: w + 'px' };
    },
    overlayHoleLayout() {
      const base = this.videoHoleLayout;
      const ovH = (this.ccOverlayVisible ? 20 : 0) + (this.popupBarVisible ? 34 : 0);
      if (ovH <= 0) return base;
      const botCut = Math.min(base.bot, ovH);
      const holeCut = Math.max(0, ovH - botCut);
      const newHoleH = Math.max(0, base.holeH - holeCut);
      const newBot = Math.max(0, base.bot - botCut);
      return {
        holeW: base.holeW,
        holeH: newHoleH,
        top: base.top,
        bot: newBot,
        left: base.left,
        right: base.right,
        topStyle: base.topStyle,
        botStyle: { width: this.midW + 'px', height: newBot + 'px' },
        midRowStyle: { width: this.midW + 'px', height: newHoleH + 'px' },
        leftStyle: { width: base.left + 'px', height: newHoleH + 'px' },
        rightStyle: { width: base.right + 'px', height: newHoleH + 'px' },
        holeStyle: { width: base.holeW + 'px', height: newHoleH + 'px' }
      };
    },
    /* 字幕状态的唯一说明处：「我的 → CC 字幕」下面那行。播放器里不再解释
     * （用户要求：播放器内只保留「字幕」二字）。
     * 为什么需要解释：字幕轨道来自 x/player/v2，**匿名返回 subtitle.subtitles=[]**
     * （实测同一稿件 view 能看到 12 条轨道，但每条 subtitle_url 都是空串），
     * 没有登录态就没有任何一条字幕 URL —— 不是渲染坏了。 */
    ccSettingHint() {
      if (!this.hasLogin) {
        return '未登录：B 站匿名接口不返回字幕地址，登录后才能显示字幕。点上方「扫码登录 B 站账号」即可。';
      }
      if (this.cc.loading) return '字幕加载中…';
      /* 判死的稿件把原因放在最前面，否则下面「已找到 N 条轨道」会盖掉它。 */
      if (this.cc.dead && this.cc.status) {
        return this.cc.status + '。换一个带 CC 字幕的视频试试。';
      }
      if (this.cc.cues.length > 0) {
        return '已加载 ' + this.cc.cues.length + ' 句字幕' +
          (this.cc.lanDoc ? '（' + this.cc.lanDoc + '）' : '') + '。';
      }
      if (this.cc.tracks.length > 0) {
        return '已找到 ' + this.cc.tracks.length + ' 条字幕轨，但内容没取到：' +
          (this.cc.status || '重新打开视频会再试一次') + '。';
      }
      if (this.cc.status) return this.cc.status + '。换一个带 CC 字幕的视频试试。';
      /* 【3.5.26】字幕每支视频默认关闭（用户 m25913 要求），所以「没有字幕」
       * 最常见的原因就是还没点开关 —— 提示必须先把这句说出来，
       * 否则用户又会以为坏了。 */
      if (!this.cc.on && this.mode !== 'play') {
        return '字幕每支视频默认关闭，播放后点左列「字幕」键才会加载本稿的 CC 字幕。';
      }
      if (!this.cc.on) return '字幕当前关闭。点左列「字幕」键即可加载本稿的 CC 字幕。';
      return '播放视频后，这里会显示该稿件的字幕状态（无 CC 字幕 / 下载失败原因）。';
    },
    /* 左列最后那一行提示。优先显示播放提示（定位中/加载中/音画不同步恢复中…）；
     * 没有播放提示时退回互动状态（点赞/投币/收藏的结果）。
     *
     * 【3.5.10】`act.status` 以前**模板里根本没有渲染点** —— 投币失败时
     * `onAddCoin` 认认真真写了「已投满 2 枚」「需要登录后才能投币」「投币失败：…」，
     * 用户一个都看不到，观感就是「点一下没反应、投币用不了」。这一行就是它的显示位。 */
    pnoteText() {
      const n = this.play.note;
      if (n) return n;
      return this.act.status || '';
    },
    /* 视频盒与字幕带的宽度：恒等于中列宽，必须与 buildVideoRect 下发的盒子
     * 逐像素相同，否则点击热区与画面错开。 */
    videoBoxStyle() {
      /* 【3.5.12】视频洞吃掉中列全高（进度条不在这一列了）：
       * 266 高、473 宽，16:9 片源出来正好 473x266，没有信箱黑边。
       * native 矩形按 bandBox 算，扣的是 top + 字幕带，与这里同源。 */
      return { width: this.midW + 'px', height: this.bands.video + 'px' };
    },
    ccBarStyle() {
      return { width: this.midW + 'px', height: this.bands.cc + 'px' };
    },
    videoHoleLayout() {
      return videoHoleLayout(this.midW, this.bands.video, this.videoScale, {
        uiSide: this.ui.side === true,
        viewportW: this.L.num.width,
        midX: this.L.num.left,
        panX: this.videoPanX,
        panY: this.videoPanY
      });
    },
    /* 右列顶部常驻进度条的样式（宽 = 右列宽，高 = layout.play.barH）。
     * 它不参与 bands（中列几何），也不跟 ui.chrome 联动：用户要求
     * 「固定在上方，不随评论区滑动」，所以它常驻、评论列表在它下面滚。 */
    rightBarStyle() {
      return this.L.playBar;
    },
    /* 中列容器：任何状态都用普通态那份几何。全屏只换左右两列的内容，
     * 中列（含视频洞位置、字幕带）一个像素都不动。 */
    midStyle() {
      return this.L.playMid;
    },
    /* 进度条槽位：轨道宽度只从这里出，DOM 与命中测试共用。
     * 【3.5.32】进度条搬回左列（用户 m02342-1），所以按**左列**宽算。
     * 3.5.12~3.5.31 它在右列，那段时间这里读的是 L.num.right；layout.js 的
     * seekTrackW 也已同步改成 left - 16，两处必须一致（单测锁了这条）。 */
    barSlots() {
      /* 只剩「当前时间 / 轨道 / 总时长」三格。
       * 播放 / ±10s / 字幕早就搬到左列 .pleft-ctrl 了。 */
      return seekMetrics(this.L.num.left);
    },
    trackStyle() {
      return { width: this.seekTrackW + 'px' };
    },
    /* 【3.5.6 第十轮】字幕开关在点播态**恒可见**。
     * 原来是 `tracks.length > 0 || cc.on || cues.length > 0`：这个稿件没有 CC
     * 轨道时，用户点一下「字幕」（开）、再点一下（关），三个条件同时落空 →
     * 整个按钮从控制条里消失，用户再也没有入口打开 —— 真机反馈
     * 「在有字幕的视频中点击关闭字幕后就无法重新打开」。
     * 恒可见还有个副作用是好事：槽位数固定，轨道宽度不会随开关抖动。 */
    ccBtnVisible() {
      return this.mode === 'play' && !this.isLivePlay;
    },
    playCurText() {
      /* 必须用 formatClock 而不是 formatDuration：后者对 0 返回空串（列表卡片上
       * "时长为 0 不显示"是对的），控制条这格一旦空白，用户看到的就是
       * 「进度条卡在开头 + 时间没了」——3.5.6 第八轮真机反馈的原始症状之一。 */
      return formatClock(this.play.positionMs);
    },
    playDurText() {
      const s = this.play.session;
      if (!s || !(s.durationMs > 0)) return '--:--';
      return formatClock(s.durationMs);
    },
    loadAnim() {
      return loadingFrame(this.ui.frame);
    },
    loadBarStyle() {
      return { marginLeft: this.loadAnim.dx + 'px' };
    },
    /* 加载动画的三个点：当前帧高亮哪一个（其余是暗点）。
     * 必须放在 computed 里：模板写 :class="loadDot0"（无括号），放 methods 会传出函数对象。 */
    loadDot0() {
      return this.loadAnim.dot === 0 ? 'pl-dot pl-dot-on' : 'pl-dot';
    },
    loadDot1() {
      return this.loadAnim.dot === 1 ? 'pl-dot pl-dot-on' : 'pl-dot';
    },
    loadDot2() {
      return this.loadAnim.dot === 2 ? 'pl-dot pl-dot-on' : 'pl-dot';
    },
    spaceStatsText() {
      return formatSpaceStats(this.space);
    },
    spaceFollowText() {
      if (this.space.followBusy) return '…';
      return this.space.following ? '已关注' : '+ 关注';
    },
    spaceEmptyText() {
      if (this.space.loading) {
        return this.space.order === 'dynamic' ? '正在加载动态…' : '正在加载投稿…';
      }
      if (this.space.status) return this.space.status;
      return this.space.order === 'dynamic' ? '暂无动态' : '暂无视频投稿';
    },
    mySpaceName() {
      return (this.mySpace && this.mySpace.name) || (this.profile && this.profile.uname) || '我的主页';
    },
    mySpaceFace() {
      return (this.mySpace && this.mySpace.face) || normalizeImageUrl((this.profile && this.profile.face) || '');
    },
    mySpaceLevel() {
      if (this.mySpace && this.mySpace.level > 0) return this.mySpace.level;
      return this.profile ? (this.profile.level || 0) : 0;
    },
    mySpaceStatsText() {
      const s = formatSpaceStats(this.mySpace);
      if (s) return s;
      if (!this.profile) return '';
      const parts = [];
      if (this.profile.mid > 0) parts.push('mid ' + this.profile.mid);
      if (this.profile.vipType) parts.push('大会员');
      return parts.join(' · ');
    },
    mySpaceEmptyText() {
      if (this.mySpace.loading) {
        if (this.mySpace.order === 'history') return '正在加载观看历史…';
        if (this.mySpace.order === 'dynamic') return '正在加载动态…';
        if (this.mySpace.order === 'cache') return '正在读取视频缓存…';
        return '正在加载投稿…';
      }
      if (this.mySpace.status) return this.mySpace.status;
      if (this.mySpace.order === 'history') return '暂无云端观看历史';
      if (this.mySpace.order === 'dynamic') return '暂无动态';
      if (this.mySpace.order === 'cache') return '暂无缓存视频，可在播放页点击下载';
      return '暂无视频投稿';
    },
    mineRecTitle() {
      if (this.mySpace.order === 'history') return '云端观看历史';
      if (this.mySpace.order === 'dynamic') return '关注动态';
      if (this.mySpace.order === 'stow') return '最多收藏';
      if (this.mySpace.order === 'cache') return '视频缓存（' + this.videoCache.length + '）';
      return '个人投稿';
    },
    currentPlayCacheEntry() {
      const s = this.play && this.play.session;
      if (!s || this.isLivePlay) return null;
      if (s.localCache && s.localPath) {
        return { localPath: s.localPath, bvid: s.bvid, cid: s.cid };
      }
      return findCacheEntry(this.videoCache, s.bvid, s.cid);
    },
    currentPlayDlJob() {
      const s = this.play && this.play.session;
      const j = this.dlJob;
      if (!s || !j || this.isLivePlay) return null;
      const k = cacheKey(s.bvid, s.cid);
      return k && j.key === k ? j : null;
    },
    dlState() {
      return downloadButtonState(this.currentPlayCacheEntry, this.currentPlayDlJob);
    },
    dlBtnText() {
      return this.dlState.text;
    },
    dlHeadBtnText() {
      if (this.dlState.status === 'cached') return '已缓存';
      return '缓存';
    },
    dlProgressVisible() {
      return this.dlState.status === 'downloading' || this.dlState.status === 'error';
    },
    dlBtnBoxStyle() {
      if (this.dlState.status === 'cached') return this.themeStyles.accentBox;
      return this.themeStyles.playPill;
    },
    dlBtnTextStyle() {
      if (this.dlState.status === 'cached') return this.themeStyles.accentText;
      return this.themeStyles.playText;
    },
    dlTrackStyle() {
      const h = (this.L && this.L.num && this.L.num.height) ? this.L.num.height : 266;
      const innerH = Math.max(18, Math.round((22 * h) / 266));
      return { height: innerH + 'px' };
    },
    dlLabelStyle() {
      const h = (this.L && this.L.num && this.L.num.height) ? this.L.num.height : 266;
      const innerH = Math.max(18, Math.round((22 * h) / 266));
      return { height: innerH + 'px', marginTop: '-' + innerH + 'px' };
    },
    dlFillStyle() {
      const st = this.dlState;
      const leftW = (this.L && this.L.num && this.L.num.left) ? this.L.num.left : 244;
      const h = (this.L && this.L.num && this.L.num.height) ? this.L.num.height : 266;
      const innerW = Math.max(80, leftW - 22);
      const innerH = Math.max(18, Math.round((22 * h) / 266));
      if (st.status === 'downloading') {
        const pct = Math.max(4, Math.min(100, Number(st.progress) || 0));
        return {
          width: Math.round((innerW * pct) / 100) + 'px',
          height: innerH + 'px',
          backgroundColor: 'rgba(168, 176, 188, 0.45)'
        };
      }
      if (st.status === 'cached') {
        return {
          width: innerW + 'px',
          height: innerH + 'px',
          backgroundColor: 'rgba(168, 176, 188, 0.22)'
        };
      }
      return { width: '0px', height: innerH + 'px' };
    },
    mineCardStyle() {
      return this.s2(this.L.mineCardNext, this.themeStyles.pill);
    },
    subtitleText() {
      if (!this.ccActive || !this.ccOwned) return '';
      /* 【3.6.1 修「拖完进度条字幕比画面先出现」】seek 等首帧的窗口里**不显示字幕**。
       * 上一版（3.5.32）把 _ccAnchor 钉在落点上，本意是让字幕跟画面同时到；但字幕钟
       * 只认 anchor.pos，frozen 只禁"外推"、不禁"显示 anchor.pos 那一句"——于是画面
       * 还在重建（实测 frames=0、耗时 1.7~2.9s）时字幕已经是落点那一句了，用户看到
       * 的就是「画面卡黑顿一下才出现，字幕直接出现」。
       * 这里用「定位中…」的同一个开关 _seekNoteAt 当门：它一归零（tick 里首帧到达或
       * 4s 超时）字幕立刻恢复，与画面同帧。注意不能动 ccActive —— 它同时决定顶部那
       * 18px 字幕带的高度，跟着闪会让视频矩形反复变（native 侧等于重建管线）。 */
      /* 【3.6.6 修「拖完进度条后字幕再也不出现，必须关再开才回来」】
       * 这是 Vue computed，依赖是**求值那一刻**采集的。3.6.1 把 seek 门放在取句之前，
       * 于是 seek 窗口里它提前 return ''，根本没读到 cc.posMs —— cc.posMs 没进依赖表。
       * tick 把 _seekNoteAt 归零不会触发任何响应式失效（它是普通实例属性），之后
       * cc.posMs 每 250ms 变化也不在依赖里，computed 就一直返回缓存的那个空串：
       * 画面早就恢复了，字幕却永远不出来，直到用户把字幕关掉再打开（cc.on 变了，
       * ccActive 命中依赖）才重新求值。真机 cctrace 硬证据：seek 之后 ccA=1 ccO=1
       * cues=99、cc 一直贴着 pos，而 text 恒为空串，exp 却非空，连续 6 秒不恢复。
       * 修法：先把位置读出来，让 cc.posMs 无论如何都进依赖表，再判 seek 门。 */
      const ccPos = this.cc.posMs;
      if (this._seekNoteAt > 0) return '';
      /* 【3.6.5】取句位置加提前量，抵消「字幕钟采样台阶 + UI 文字层晚一帧」这段固定
       * 延迟（实测 170~290ms，见 CC_LEAD_MS 的注释）。这里只决定「显示哪一句」，
       * cc.posMs 仍是原始插值位置，日志/探针的 dcc 口径不受影响。 */
      return cueAt(this.cc.cues, ccPos + CC_LEAD_MS);
    },
    ccStatusLine() {
      if (!this.cc.on) return 'CC 字幕：关';
      if (this.cc.loading) return 'CC 字幕：加载中…';
      if (!this.cc.cues.length) return this.cc.status || 'CC 字幕：无字幕';
      return 'CC 字幕：' + (this.cc.lanDoc || '开') + ' · ' + this.cc.cues.length + ' 句';
    },
    interactChoices() {
      const list = this.interact.choices || [];
      /* type=0 的自动跳转片段只有一个 option="A " 的空选项：它不是给人点的。
       * 其他题型里若混进空文本项（上游偶发），也一并藏掉，避免出现一行「A」。 */
      if (this.interact.autoJump) return [];
      return list.filter((c) => !c.auto);
    },
    interactDefault() {
      return defaultChoice(this.interactChoices);
    },
    ipWidth() {
      return { width: this.L.num.right + 'px' };
    },
    /* 【3.5.12】互动面板占满整个右列（进度条只在评论区出现，见 .pright-bar
       的渲染条件），所以这三段仍是 28 + 体 + 26 = 页高。 */
    ipHeadStyle() {
      return { width: this.L.num.right + 'px', height: '28px' };
    },
    ipBodyStyle() {
      /* 右列预算 = 页高 - 头 28 - 底 26，与评论区 L.rightBody 同高不同拆分 */
      return {
        width: this.L.num.right + 'px',
        height: Math.max(80, this.L.num.height - 28 - 26) + 'px'
      };
    },
    ipFootStyle() {
      return { width: this.L.num.right + 'px', height: '26px' };
    },
    ccLanText() {
      if (!this.cc.tracks.length) return this.cc.status || '自动（暂无轨道）';
      const t = pickSubtitleTrack(this.cc.tracks, this.cc.lan);
      return t ? t.lanDoc : '自动';
    },
    /* 左列那颗弹幕键的字。键宽只有 ~40px，放不下「弹幕 1/2」这种 6 个字，
     * 所以用固定的 2~3 字短标：关 / 全屏 / 1-2 / 1-4。
     * 完整档位名在 dmStatusText 与「我的」设置行里给。 */
    dmBtnText() {
      switch (this.dm.mode) {
        case 'full': return '全屏';
        case 'half': return '1-2';
        case 'quarter': return '1-4';
        default: return '弹幕';
      }
    },
    dmSettingText() {
      return DM_MODE_LABELS[this.dm.mode] || '弹幕关';
    },
    dmSizeText() {
      return DM_SIZE_LABELS[this.dm.size] || DM_SIZE_LABELS[DM_SIZE_DEFAULT];
    },
    dmSettingHint() {
      /* 状态优先：失败原因比任何说明都重要 */
      if (this.dm.status) return this.dm.status;
      if (this.dm.mode === 'off') return '视频帧里不画任何东西，零开销；字号 ' + this.dmSizeText;
      if (this.isLivePlay) return '直播间暂无弹幕';
      if (this.play.useWayland) {
        return (this.dm.ready ? '弹幕独立渲染在 UI 层' : '起播后自动加载') +
          ' · 字号 ' + this.dmSizeText;
      }
      return (this.dm.ready ? '弹幕已烧进视频帧（UI 层盖不住画面）' : '起播后自动加载') +
        ' · 字号 ' + this.dmSizeText;
    },
    interactTitle() {
      const n = this.interact.node;
      const t = n && n.title ? n.title : '互动片段';
      return '第 ' + (this.interact.segment || 1) + ' 段 · ' + t;
    },
    timeText() {
      const s = this.play.session;
      if (!s) return '';
      const cur = formatDuration(Math.floor(this.play.positionMs / 1000));
      const dur = formatDuration(Math.floor((s.durationMs || 0) / 1000));
      return dur ? cur + ' / ' + dur : cur;
    },
    // 头像已按用户决定移除（笔端 ImageLoader 对 face 路径不显示、dev机200 无法复现差异；
    // 昵称/等级仍由 profile 展示）
    moreBtnText() {
      const st = this.searchType || 'video';
      if (this.tab === 'rcmd') {
        if (this.homeDisplayItems.length < this.homeRawItems.length) return '加载更多';
        return (this.keyword ? this.searchNoMoreMap[st] : this.moreNoMore) ? '没有更多了' : '加载更多';
      }
      if (this.tab === 'search') {
        if (this.homeDisplayItems.length < this.homeRawItems.length) return '加载更多';
        return this.searchNoMoreMap[st] ? '没有更多了' : '加载更多';
      }
      if (this.hotDisplayItems.length < this.hotItems.length) return '加载更多';
      return this.hotNoMore ? '没有更多了' : '加载更多';
    },
    // 已登录判定（以 nav 验证过的档案为准：过期 cookie 等同未登录，提示文案一致）
    hasLogin() {
      return !!this.profile;
    },
    qrPrimaryLabel() {
      if (this.qr.state === 'expired' || this.qr.state === 'error') return '重新生成';
      if (this.qr.state === 'generate') return '生成中…';
      return '取消';
    },
    // 图标表（深色 OLED 与影院纯黑统一使用亮色线框图标，激活态保持品牌色）
    ic() {
      const tid = this.themeId;
      return {
        home: icHome,
        like: icLikeDark,
        likeOn: LIKE_ON_ICONS[tid] || icLikeOn,
        coin: icCoinDark,
        coinOn: COIN_ON_ICONS[tid] || icCoinOn,
        star: icStarDark,
        starOn: STAR_ON_ICONS[tid] || icStarOn,
        comment: icComment,
        commentOn: COMMENT_ON_ICONS[tid] || icCommentOn,
        play: icPlay,
        pause: icPause,
        back: icBackDark,
        logo: icLogoDark,
        sysPlay: icSysPlay,
        download: icDownload,
        downloadOn: DOWNLOAD_ON_ICONS[tid] || icDownloadOnPink,
        rotateScreen: icRotateScreen
      };
    },
    // 图标栏底部小屏显：图文态显示「图文」，播放态显示进度。
    // 必须拆成两行——64px 宽 10px 字号装不下 "00:08 / 08:54" 13 个字符，会折成
    // "00:08 / 08:5" + "4"（真机实测）。
    ibarTimeCur() {
      if (this.mode === 'article') return '图文';
      const s = this.play.session;
      if (!s) return '';
      /* 同 playCurText：0 也要显示 00:00，否则左栏小屏显在起播瞬间是空白。 */
      return formatClock(this.play.positionMs || 0);
    },
    ibarTimeDur() {
      if (this.mode === 'article') return '';
      const s = this.play.session;
      return s && s.durationMs > 0 ? formatClock(s.durationMs) : '--:--';
    },
    /* ---------------- 原生 seekbar 的入参 ----------------
     * 控件只要 min/max/step/value 四个整数 + 三个颜色 + 两个尺寸，全部由
     * play_chrome 的常量供，页面不写字面量（0/1000 这套刻度改一次就够）。
     * value 用 0..1000 的千分位：与片段时长解耦，直播/时长未知时也不会溢出。 */
    seekBarMax() {
      return SEEK_BAR_MAX;
    },
    seekBarValue() {
      const s = this.play.session;
      const dur = s ? s.durationMs || 0 : 0;
      /* 拖动中用本地落点（seekDragMs），松手前不跟每秒一次的轮询打架 ——
       * 否则滑块会在手指下面被旧位置拽回去。 */
      const ms = this.seekDragMs == null ? this.play.positionMs : this.seekDragMs;
      return seekValueFromMs(ms, dur);
    },
    seekActiveColor() {
      return this.themeObj ? this.themeObj.accent : SEEK_ACTIVE_COLOR;
    },
    seekTrackColor() {
      return SEEK_TRACK_COLOR;
    },
    seekHandleColor() {
      return SEEK_HANDLE_COLOR;
    },
    seekTrackPx() {
      return SEEK_TRACK_PX;
    },
    seekHandlePx() {
      return SEEK_HANDLE_PX;
    },
    // 简介正文（3.5.32 起在右列评论区上方，用户 m02342-2）
    playDesc() {
      const s = this.play.session;
      if (!s) return '';
      return s.desc || '';
    },
    /* 【3.6.0】简介框是否出现（用户要求：没有简介就不显示框）。
     * 以前没简介时给一句「（暂无简介）」占位，结果真机上就是一块只有四个字
     * 加一个「展开简介 ▼」的空卡，还白占掉右列里最贵的那几十像素
     * —— 右列只有 274 宽、评论要往下挤。
     *
     * 判据分两层：先 trim（只填空格/换行与没填等价），再滤掉「只有标点」的
     * 伪简介 —— 真机实测大量稿件简介就是一个「-」或「——」，渲染出来是一块
     * 只有一条短横加「展开简介 ▼」的框，用户看到的就是「还是没有简介框」。 */
    hasDesc() {
      const d = this.playDesc;
      if (typeof d !== 'string') return false;
      const t = d.trim();
      if (!t) return false;
      return !DESC_PLACEHOLDER_RE.test(t);
    },
    /* ==================== 分P / 合集 ====================
     * 数据来自 view（session.pages / session.season），不额外发请求。
     * 页签只在"真的有得选"时出现：单 P 且无合集的稿件，右栏和以前完全一样，
     * 一个像素都不占。
     *
     * 列表点击 → switchEp() → onPlayItem()：复用完整的起播流程（重取流、重建
     * 矩形、刷新评论/字幕/互动），不另写一套"轻量切换"，避免两条路径状态不同步。
     * ============================================================== */
    epHasPages() {
      return this.mode === 'play' && !this.isLivePlay && this.ep.pages.length > 1;
    },
    epHasSeason() {
      return this.mode === 'play' && !this.isLivePlay &&
        !!(this.ep.season && this.ep.season.count > 0);
    },
    epTabsVisible() {
      return this.epHasPages || this.epHasSeason;
    },
    /* 实际渲染的页签：state 里那个可能已经失效（切到了没有分P的稿件），
     * 失效就回落到评论 —— 否则右栏会空一片，用户找不到评论。 */
    epTabNow() {
      if (this.ep.tab === 'pages' && this.epHasPages) return 'pages';
      if (this.ep.tab === 'season' && this.epHasSeason) return 'season';
      return 'reply';
    },
    epTabsStyle() {
      return { width: this.L.num.right + 'px', height: EP_TAB_H + 'px' };
    },
    /* 评论体：有页签时扣掉 22px。评论区高度必须严格 === 右列预算 - 页签高，
     * 否则输入框会被挤出视口（真机上就是"发送键点不到"）。 */
    replyBodyStyle() {
      const h = this.L.num.rightBodyH - (this.epTabsVisible ? EP_TAB_H : 0);
      return { width: this.L.num.right + 'px', height: Math.max(80, h) + 'px' };
    },
    /* 分P/合集列表：页签之下的全部高度（这个页签下没有输入框，
     * 但顶部那条常驻进度条仍然占着 barH）。 */
    epListStyle() {
      return {
        width: this.L.num.right + 'px',
        height: Math.max(80, this.L.num.height - this.L.num.barH - EP_TAB_H) + 'px'
      };
    },
    epPageLabel() {
      const n = this.ep.pages.length;
      return '分P ' + n;
    },
    epSeasonLabel() {
      const s = this.ep.season;
      return '合集 ' + (s ? s.count : 0);
    },
    /* 合集按 section 分组渲染；每节前面一行小标题。
     * 单节合集不显示那行标题（多一行等于少一集可见）。 */
    epSeasonBlocks() {
      const s = this.ep.season;
      if (!s || !Array.isArray(s.sections)) return [];
      const multi = s.sections.length > 1;
      return s.sections.map((sec, si) => ({ si: si, title: sec.title, show: multi, items: sec.items }));
    },
    /* 合集列表的**扁平行**：节标题行 + 集行混在一个数组里。
     * 为什么不在模板里嵌套 v-for：falcon 的 template v-for + 内层 v-for
     * 在真机上出现过只渲染第一组的问题（`.side-body` 里踩过），
     * 扁平化之后模板只有一个 v-for，行为可预期。 */
    epSeasonRows() {
      const out = [];
      const pos = this.epSeasonPos;
      const blocks = this.epSeasonBlocks;
      for (let bi = 0; bi < blocks.length; bi++) {
        const blk = blocks[bi];
        if (blk.show) out.push({ kind: 'sec', key: 'si' + blk.si, title: blk.title });
        for (let ii = 0; ii < blk.items.length; ii++) {
          const e = blk.items[ii];
          out.push({
            kind: 'ep',
            key: 'e' + e.bvid,
            row: e,
            on: blk.si === pos.si && ii === pos.ii,
            no: ii + 1,
            dur: fmtDur(e.durationSec)
          });
        }
      }
      return out;
    },
    /* 当前集在合集里的位置：用来高亮 + 显示"第 n / N 集" */
    epSeasonPos() {
      const s = this.ep.season;
      if (!s) return { si: -1, ii: -1, flat: 0 };
      const idx = episodeIndexOf(s, this.play.session ? this.play.session.bvid : '');
      if (idx.si < 0) return { si: -1, ii: -1, flat: 0 };
      let flat = 0;
      for (let i = 0; i < idx.si; i++) flat += s.sections[i].items.length;
      return { si: idx.si, ii: idx.ii, flat: flat + idx.ii + 1 };
    },
    epSwitchText() {
      if (this.ep.switching) return '切换中…';
      return this.ep.note || '';
    }
  },
  async created() {
    this.gen = 0;
    this._scrollY = { rcmd: 0, hot: 0, mine: 0, space: 0 };
    this._playBackMode = 'browse';
    this._spaceBackMode = 'browse';
    this._searchReturnTab = 'rcmd';
    this._spaceOpeningAt = 0;
    this._spaceLastReqAt = 0;
    this._spaceCache = {};
    this._timers = new Set();
    this._intervals = new Set();
    this._poll = 0;
    this._ccClock = 0;
    this._ccAnchor = null;
    /* 上一 tick 的 native 位置/帧数：两者都不动 = 位置冻结（缓冲/卡顿），
     * 此时字幕钟必须停止外推（见 tick 里 _ccAnchor 的注释）。 */
    this._tickPos = -1;
    this._tickFrames = -1;
    /* 【3.6.4】最近一次可信的播放位置 + 毛刺告警去重（见 tick 里的位置毛刺防护）。 */
    this._lastGoodPos = 0;
    this._posGlitchLogged = false;
    this._autoChainT = 0;
    this._choiceT = 0; // 互动题面倒计时（duration>0 时才跑）
    this._hideT = 0;   // 全屏态控件自动收起句柄（0=没有计时，见 AUTO_HIDE_MS）
    this._rectDirty = false; // 取流中切过全屏 → 起播后补一次 setVideoRect
    this._rectPendingReason = ''; // 补发时要用回 full-on/full-off 的原因
    this._rectKey = '';      // 上一次**成功下发**的物理矩形（去重/防连点抖动用）
    this._tapAt = 0;         // 上一次被接受的点击时刻（60ms 内的重复事件丢弃）
    this._tapT = 0;          // 单击延时句柄（两击之内被取消 = 双击）
    this._pinchPointers = {};
    this._pinch = null;
    this._pinchSuppressUntil = 0;
    this._pinchNoteT = 0;
    this._zoomThrottleT = 0;
    this._zoomBusy = false;
    this._zoomPending = false;
    this._zoomNoteText = '';
    this._zoomViewKey = '';
    this._zoomViewUnsupported = false;
    this._loadTimer = 0; // 加载动画定时器（120ms 一帧，只在 loading 期间跑）
    this.mixinMemo = {}; // WBI 密钥会话级缓存（播放与搜索共享）
    this.client = createClient({});
    /* CC 字幕开关是用户设置，读盘不阻塞首屏渲染。 */
    this.loadCcSettings().then(() => {}, () => {});
    /* 弹幕模式也是用户设置，同样不阻塞首屏。 */
    this.loadDmSettings().then(() => {}, () => {});
    /* 播放器实现选择（v1=旧 player.c，v2=新 player2 模块）在这里一次性读盘：
     * 之后每次 open/status 都走内存值，热路径不碰 storage（storage 是同步 FS 调用，
     * 每秒一次轮询里读盘会拖慢 QuickJS 主线程）。 */
    this._playerImpl = await player.loadPlayerImpl();
    /* 【X7 Pro 适配】预热设备显示参数（视口尺寸 / 面板列偏移 / DRM plane-id）。
     * 不 await：首屏渲染不能被 storage 读盘挡住；openVideo 里会 await 同一个
     * Promise，保证播放前一定拿到 profile。 */
    ensureProfile();
    /* 屏幕保活状态（任务 A）：_keepOn=当前是否在保活；_bgPaused=这次暂停是退后台
     * 触发的（回前台要自动恢复），用户手动暂停的不动。 */
    this._keepOn = false;
    this._bgPaused = false;
    this._noKeep = false; // 诊断种子可置 true 关闭保活（保持息屏前提）
    /* seek 交互状态（缺陷 B 的 JS 侧体验）：
     *   _seekDebounceT = 排队中的 seek 定时器句柄（0=没有排队）
     *   _seekNoteAt    = 最近一次下发 seek 的时刻（0=没有在等首帧）→ 「定位中…」靠它撑着
     *   _seekFrames0   = 下发 seek 前的累计帧数（用来判断首帧有没有到）
     *   _seekNoteTarget= 这次 seek 的落点（毫秒），用于「位置已靠近落点」的补充判据
     *   _seekSawPending= 是否亲眼见过 native 的 seekPending=true（判完成必须先见到它） */
    this._seekDebounceT = 0;
    this._seekNoteAt = 0;
    this._seekFrames0 = 0;
    this._seekNoteTarget = 0;
    this._seekSawPending = false;
    /* _noFrameAt = 「连续无视频帧」这个状态是从什么时候开始的（0=当前有帧）。
     * 用途：看门狗的「无首帧」判据（NO_FRAME_FAIL_MS）—— frames 恒为 0 时没有
     * "上次出帧时刻"可比，只能靠"零帧已经持续多久"来判断起播是不是真死了。
     * 用滚动计时而不是"起播时刻"：这样 seek 后、recover 后重新零帧也能被兜住。 */
    this._noFrameAt = 0;
    /* 直播会话状态（P1-4）：
     *   _livePlayed          = 本会话是否**曾经**出现过 playing（判「下播」时用来
     *                          排除「刚进页面还没起播」—— 那时 state 同样是 idle）
     *   _liveReconnectLogged = 「直播重连中…」是否已打过日志（避免每秒刷屏） */
    this._livePlayed = false;
    this._liveReconnectLogged = false;
    // 关键顺序：先恢复登录 Cookie（loadLocal），其末尾才发起首屏加载 ——
    // 否则首屏 rcmd 会以匿名身份发出，拿到的是默认推荐而非账号个性化推荐
    await this.loadLocal();
  },
  methods: {
    /* ---------- 基础设施 ---------- */
    sleep(ms) {
      return new Promise((resolve) => {
        const t = setTimeout(() => {
          this._timers.delete(t);
          resolve();
        }, ms);
        this._timers.add(t);
      });
    },
    stopPoll() {
      if (this._poll) {
        clearInterval(this._poll);
        this._intervals.delete(this._poll);
        this._poll = 0;
      }
      /* 字幕时钟与轮询同生命周期：轮询停了就别再推进字幕位置。 */
      if (this._ccClock) {
        clearInterval(this._ccClock);
        this._intervals.delete(this._ccClock);
        this._ccClock = 0;
      }
      this.stopDmTimer();
    },
    /* 加载动画已精简为纯文字提示，不再启动 120ms 定时器以免无谓重绘 */
    startLoadingAnim() {},
    stopLoadingAnim() {
      if (!this._loadTimer) return;
      clearInterval(this._loadTimer);
      this._intervals.delete(this._loadTimer);
      this._loadTimer = 0;
    },
    startPlayFadeIn() {
      this.stopPlayFadeIn();
      this.playSideOpacity = 0.05;
      let step = 0;
      const steps = [0.28, 0.55, 0.80, 1];
      this._fadeTimer = setInterval(() => {
        if (this.mode !== 'play' || step >= steps.length) {
          if (this.mode === 'play') this.playSideOpacity = 1;
          this.stopPlayFadeIn();
          return;
        }
        this.playSideOpacity = steps[step++];
      }, 45);
      this._intervals.add(this._fadeTimer);
    },
    stopPlayFadeIn() {
      if (!this._fadeTimer) return;
      clearInterval(this._fadeTimer);
      this._intervals.delete(this._fadeTimer);
      this._fadeTimer = 0;
    },
    // 每次操作独立 ctx：generation 变化即视为过期（过期回调不得更新页面）
    makeCtx(myGen) {
      return {
        client: this.client,
        mixinMemo: this.mixinMemo,
        player: player,
        mediaUa: DEFAULT_UA,
        mediaReferer: REFERER,
        /* 「我的 → 视频调节 / 直播」的选择，play_session 用它算 qn 阶梯、像素预算、帧率上限 */
        videoSettings: this.videoSettings,
        nowSec: () => Math.floor(Date.now() / 1000),
        log: logWarn,
        /* 【播放控件 / CC 字幕】openVideo 用它决定 render-rectangle 的让位量：
         * top = 顶部悬浮条，bottom = 字幕带 + 控制条。与页面 DOM 同一份数字。 */
        bandPx: () => this.bandPx(),
        cancelled: () => this.gen !== myGen
      };
    },
    vmeta(it) {
      const parts = [];
      if (it.up) parts.push(it.up);
      const c = formatCount(it.view);
      if (c) parts.push(c + '播放');
      const d = formatDuration(it.durationSec);
      if (d) parts.push(d);
      return parts.join(' · ');
    },
    // 模板不能直接用模块导入 → 方法转发（图文/直播卡片计数展示）
    formatCount(n) {
      return formatCount(n);
    },
    historyTime(at) {
      return formatHistoryTime(at, Date.now());
    },
    async loadLocal() {
      const th = await loadThemePref();
      this.themeId = th.themeId;
      this.frostId = th.frostId;
      this.colorMode = th.colorMode;
      const h = await loadHistory();
      this.history = h.items;
      this.searchHistory = await loadSearchHistory();
      this.videoSettings = await loadVideoSettings();
      this.videoCache = await loadVideoCache();
      pruneMissingCache(this.videoCache).then((kept) => {
        if (Array.isArray(kept)) this.videoCache = kept;
      }).catch(() => {});
      const sessRes = await loadSessionWithStatus();
      let sess = sessRes.session;
      const canPersistSession = sessRes.ok;
      this.session = sess;
      if (sess.buvid3) {
        // 仅供诊断页/日志使用；「我的」页不展示这种短码，未登录时给用户看得懂的引导文案
        this.buvidShort = sess.buvid3;
      }
      /*
       * 【3.5.10】buvid3/buvid4 必须补齐，否则投币必挂。
       *
       * 真机实测（2026-11-18，同一个登录态、同一个 aid）：
       *   POST /x/web-interface/archive/like  → {"code":0}            ← 点赞不受影响
       *   POST /x/web-interface/coin/add      → {"code":-401,"message":"非法访问"}
       * 两者唯一的差别就是投币带了风控决策（`origin_scene: video_coin`，
       * `decisions: ["verify_captcha_level3"]`），而它依赖 Cookie 里的 buvid。
       * 给同一个 Cookie 补上 buvid3/buvid4 后，投币立刻返回 {"code":0}。
       *
       * 以前只有自检探针会调 fetchFinger()，正常使用路径从没补过 ——
       * 老用户存储里 buvid3 是空串，就表现为「点赞能用、投币永远失败」。
       * 这里开机补一次并落盘，后续 cookieFromSession() 自然带上。
       */
      if (!sess.buvid3) {
        try {
          const fp = await this.client.fetchFinger();
          if (fp.ok) {
            sess = Object.assign({}, sess, {
              version: 2, buvid3: fp.buvid3, buvid4: fp.buvid4 || ''
            });
            if (canPersistSession) {
              await saveSession(sess);
            } else {
              logWarn('[bili] 会话读取异常(' + (sessRes.reason || 'unknown') + ')，跳过写入避免覆盖登录态');
            }
            this.session = sess;
            this.buvidShort = fp.buvid3;
            logWarn('[bili] buvid 已补齐（' + fp.buvid3.length + ' 字符）');
          } else {
            logWarn('[bili] buvid 补齐失败 ' + fp.stage + ' ' + fp.message);
          }
        } catch (e) {
          logWarn('[bili] buvid 补齐异常 ' + ((e && e.message) || e));
        }
      }
      if (!(sess.login && sess.login.SESSDATA) && sess.buvid3) {
        /* 未登录也要把匿名触点带上：风控只认 Cookie，匿名请求不带 buvid 一样会被
         * 判成「非法访问」（投币/部分接口）。这里只补 cookie，不做 nav 验证。 */
        this.client.setCookie(cookieFromSession(sess));
      }
      if (sess.login && sess.login.SESSDATA) {
        // 登录态恢复：Cookie 立即生效（首屏请求依赖它）；若缓存有 DedeUserID 先行填充 mid，
        // 避免首屏未等 /nav 返回就点「我的」时 mid=0 导致个人主页空转；nav 验证放后台不阻塞首屏
        this.client.setCookie(cookieFromSession(sess));
        const cachedMid = Math.floor(Number(sess.login.DedeUserID || sess.login.mid) || 0);
        if (cachedMid > 0 && !(this.profile && this.profile.mid > 0)) {
          this.profile = {
            ok: true,
            mid: cachedMid,
            uname: sess.login.uname || ('UID ' + cachedMid),
            face: sess.login.face || '',
            level: Number(sess.login.level) || 0
          };
        }
        this.profileStatus = '验证中…';
        (async () => {
          const prof = parseNavProfile(await this.client.request('/x/web-interface/nav'));
          if (prof.ok) {
            this.profile = prof;
            this.profileStatus = '已验证';
            if (this.mode === 'browse' && this.tab === 'mine' && this.mineView === 'info') {
              this.ensureMySpaceLoaded(this.gen);
            }
            logWarn('[bili] session restored mid=' + prof.mid + ' uname=' + prof.uname);
          } else {
            this.profileStatus = prof.stage === 'unauthorized' ? '已过期，请重新扫码' : ('验证失败：' + prof.message);
            logWarn('[bili] session restore verify fail: ' + prof.stage + ' ' + prof.message);
          }
        })();
      }
      const at = await getJson(KEYS.autotest, null);
      /* 【防误触】自动探针/自检只认「双开关」：enabled 且 autotest 显式为 true。
       * 背景：测试期靠 bili_autotest={playProbe:N} 让 App 启动即自动播放，
       * 但正式包若用户存储里残留这份种子，普通用户一进软件就自动播视频（用户实测反馈）。
       * 现在改为：只有 enabled===true 且 autotest===true 才进自动流程；
       * 只有 playProbe 数值、没有 autotest:true 的种子一律视为残留，走正常首屏。
       * 判断本身抽到 services/autotest_seed.js —— 它是纯函数，单测能钉住
       * 「布尔 true / 字符串 'true' / 缺 autotest 的种子都不许自动播」。
       * 这里不再接受旧的布尔 `bili_autotest=true` 写法（历史遗留，等于给残留开后门）。 */
      const atOn = isAutotestSeedEnabled(at);
      if (atOn) {
        const seed = readAutotestSeed(at);
        const soakSec = seed.soak;
        // soakBv：把 soak 固定到指定稿件（跨轮可复现同一稿件 → 才能做换网/换版本的 A/B 对比）
        const soakBv = seed.soakBv;
        // liveOnly：只跑直播专项（跳过视频全流程），用于直播链路真机验证
        const liveOnly = seed.liveOnly;
        const liveRoom = seed.liveRoom;
        // wbiStress：连打 N 次 nav 取 WBI 密钥，统计失败率与走的传输（诊断 nav 间歇失败用）
        const wbiStress = seed.wbiStress;
        // liveHold：直播自检的取证窗口（ms，默认 15000）——诊断时拉长便于外部干预
        const liveHold = seed.liveHold;
        // pollEvery：巡检打点间隔秒数（默认 5）——诊断时设 1 便于看时序
        this._pollEvery = seed.pollEvery;
        /* playProbe：只做「起播 + 按秒采样」，不跑全链路自检（缺陷 C / 屏幕保活取证用）。
         * 种子 {enabled:true, playProbe:90} → 起播推荐首个稿件，持续 90s 每秒打一行
         * [bili] probe，包含 frames/positionMs/videoStallMs/保活后端/屏幕电源态。
         * 这样就能在**关屏**状态下验证：息屏期间看门狗有没有误杀管线（缺陷 C 根因）。 */
        const playProbe = seed.playProbe;
        // ccSeek：字幕 seek 探针（3.6.4 调试用，见 runCcSeekProbe）
        const ccSeek = seed.ccSeek;
        // replyProbe：评论点赞探针（3.6.3 调试用，见 runReplyProbe）
        const replyProbe = seed.replyProbe;
        // ccTrace：字幕时序探针（3.6.4 调试用，见 runCcTraceProbe）
        const ccTrace = seed.ccTrace;
        /* noKeep：诊断用，强制关掉屏幕保活。
         * 为什么需要：验证「息屏期间看门狗有没有误杀管线」必须让屏幕**保持关闭**，
         * 而保活生效后每 20s 会把屏幕点亮（实测 hal-screen keep 能把 bp 4→0、br 5→113），
         * 既烧屏又让"息屏"这个前提不成立。只在种子显式给出时生效，正常路径不受影响。 */
        this._noKeep = seed.noKeep;
        if (this._noKeep) logWarn('[bili] noKeep=1 → 本次运行关闭屏幕保活（仅诊断用）');
        // probeSeek：探针收尾时连打 N 次绝对定位，量 JS 侧往返耗时（验证 seek 不阻塞主线程）
        this._probeSeek = seed.probeSeek;
        /* probePause：探针收尾时做 N 轮「暂停 1.2s → 恢复」，量缺陷 A（暂停后恢复卡顿）。
         * 判据不是"能不能恢复"，而是**恢复后帧率立刻回到满速、没有大空档**：
         * 旧实现恢复后 fps 掉到 10、出现 1127/540/293ms 的空档、要 10 秒才收敛。 */
        this._probePause = seed.probePause;
        /* probeRect：探针收尾时验证键盘避让（SET_RECT）全链路真的通了。
         * 判据不在 JS 侧——JS 拿到 ok:1 只证明命令入队成功。真正的证据是
         * native 日志里出现 `SET_RECT <x,y,w,h>`（= process_cmd 真的执行了
         * gst_util_set_object_arg），以及恢复时出现原矩形。 */
        this._probeRect = seed.probeRect;
        /* probePauseRect：验证「暂停态」键盘避让。
         * 为什么必须单独测：render-rectangle 是 write-only 属性，kmssink 只在
         * 重新 configure（分配 plane）时才读它，PAUSED 下没有新帧流过、不会
         * reconfigure —— 真机实测暂停态 set 1x1 后平面仍是 240x427 完全无效，
         * 而播放态同一条命令立刻生效。用户报的正是「暂停后点评论框，画面盖住
         * 键盘」，所以这个探针必须在暂停态下跑。 */
        this._probePauseRect = seed.probePauseRect;
        /* probeLiveEnd：直播「下播」判据的引擎级自证（纯计算，不取流/不播放/不亮屏）。
         * 为什么需要：真实下播要等主播关播，或断网等 souphttpsrc 重试耗尽才能复现；
         * 而判据跑在真机 QuickJS 上（typeof/Number 行为可能与 Node 有差异）。
         * 这个开关用假 status 喂真函数，几毫秒跑完，结论可直接 grep。 */
        const probeLiveEnd = seed.probeLiveEnd;
        /* probeUpdate：检查更新全链路自证（检测 → 下载 → 安装）。
         * 与 probeLiveEnd 同类：有副作用（会真的下载 221KB 并装包），
         * 所以只在显式种子下跑，且不进 hasAutoBody 的优先级链。 */
        const probeUpdate = seed.probeUpdate;
        /* 只开了 probeLiveEnd 的种子不能顺带跑全链路自检 —— 那会起播/切 tab，
         * 把「纯计算自证」变成有副作用的播放流程。其余种子组合保持原有优先级不变。 */
        const hasAutoBody = liveOnly || wbiStress > 0 || playProbe > 0 || soakSec > 0;
        logWarn('[bili] autotest seeded → ' + (liveOnly
          ? 'liveOnly room=' + (liveRoom || '-')
          : wbiStress > 0 ? 'wbiStress n=' + wbiStress
          : playProbe > 0 ? 'playProbe ' + playProbe + 's'
          : (probeLiveEnd && !hasAutoBody) ? 'probeLiveEnd only'
          : 'run' + (soakSec > 0 ? ' soak=' + soakSec + 's' : '') + (soakBv ? ' bv=' + soakBv : '')));
        // 自证先跑（无副作用、不打乱播放），再按原优先级分发
        if (probeLiveEnd) this.runLiveEndProbe();
        // 更新探针自带副作用（下载+装包），单独一条路径，不与播放自检混跑
        if (probeUpdate) {
          this.runUpdateProbe();
          await this.selectTab('rcmd');
          return;
        }
        if (liveOnly) this.runLiveAutotest(liveRoom, liveHold);
        else if (wbiStress > 0) this.runWbiStress(wbiStress);
        else if (playProbe > 0) this.runPlayProbe(playProbe, soakBv);
        else if (ccSeek > 0) this.runCcSeekProbe(ccSeek, seed.ccSeekBv);
        else if (replyProbe > 0) this.runReplyProbe(replyProbe, seed.ccSeekBv);
        else if (ccTrace > 0) this.runCcTraceProbe(ccTrace, seed.ccSeekBv);
        else if (probeLiveEnd && !hasAutoBody) await this.selectTab('rcmd'); // 只跑自证：停在正常首屏
        else this.runAutotest(soakSec, soakBv); // 自检内部自带首屏加载（避免与这里并发双 load 竞态）
      } else {
        await this.selectTab('rcmd'); // 首屏加载：此刻登录 Cookie 已就位 → 个性化推荐
        this.refreshMsgUnread();
        this.autoCheckUpdate();
        this.autoCheckAnnouncement();
      }
    },

    /* ---------- 列表 ---------- */
    async selectTab(id) {
      const myGen = ++this.gen;
      this.stopPoll();
      this.stopQr();
      this.tab = id;
      this.statusText = '';
      if ((id === 'rcmd' || id === 'hot') && !this.keyword) {
        this.searchType = '';
        this._searchReturnTab = id;
      }
      /* 设置页纯本地；「我的」页按需加载当前登录用户的 B 站个人主页；「私信」按需拉取会话。 */
      if (id === 'setting') return;
      if (id === 'mine') {
        await this.ensureMySpaceLoaded(myGen);
        this.restoreBrowseScroll();
        return;
      }
      if (id === 'msg') {
        await this.ensureMsgLoaded(myGen);
        return;
      }
      if (id === 'search' && !this.keyword) return; // 空态显示"输入关键词"，不发请求
      const list =
        id === 'rcmd' ? this.homeDisplayItems : id === 'hot' ? this.hotItems : id === 'search' ? this.searchItems : [];
      if (!list.length) await this.loadTab(id, myGen);
      else this.restoreBrowseScroll();
    },
    readScrollY(e) {
      if (!e) return 0;
      const off = e.contentOffset || e;
      const y = Number(off.y !== undefined ? off.y : off.contentOffsetY);
      if (!isFinite(y)) return 0;
      return Math.max(0, Math.round(Math.abs(y)));
    },
    onHomeScroll(e) {
      if (!this._scrollY) this._scrollY = { rcmd: 0, hot: 0, mine: 0, space: 0 };
      this._scrollY.rcmd = this.readScrollY(e);
    },
    onHotScroll(e) {
      if (!this._scrollY) this._scrollY = { rcmd: 0, hot: 0, mine: 0, space: 0 };
      this._scrollY.hot = this.readScrollY(e);
    },
    onMySpaceScroll(e) {
      if (!this._scrollY) this._scrollY = { rcmd: 0, hot: 0, mine: 0, space: 0 };
      this._scrollY.mine = this.readScrollY(e);
    },
    onSpaceScroll(e) {
      if (!this._scrollY) this._scrollY = { rcmd: 0, hot: 0, mine: 0, space: 0 };
      this._scrollY.space = this.readScrollY(e);
    },
    restoreScrollFor(key, refName) {
      const y = this._scrollY && this._scrollY[key] ? this._scrollY[key] : 0;
      if (!(y > 0)) return;
      const apply = () => {
        const el = this.$refs && this.$refs[refName];
        if (!el) return;
        if (typeof el.scrollTop === 'function') {
          try {
            el.scrollTop(y);
          } catch (e) {}
        }
      };
      this.$nextTick(() => {
        apply();
        setTimeout(apply, 60);
      });
    },
    restoreBrowseScroll() {
      if (this.tab === 'rcmd') this.restoreScrollFor('rcmd', 'homeScroller');
      else if (this.tab === 'hot') this.restoreScrollFor('hot', 'hotScroller');
      else if (this.tab === 'mine') this.restoreScrollFor('mine', 'mySpaceScroller');
      else if (this.tab === 'msg') this.scrollMsgToBottom();
    },
    // 终止二维码轮询并回到 info 态（tab 切换/取消/返回共用）
    stopQr() {
      this.mineView = 'info';
      if (this.qr.state !== 'ok') {
        this.qr.state = 'idle';
      }
    },
    // 单次列表拉取（供 loadTab 重试调用）
    async loadTabOnce(id, searchTypeOverride) {
      try {
        if (id === 'search') {
          if (!this.keyword) return { ok: false, stage: 'param', message: '未输入关键词' };
          const st = searchTypeOverride || this.searchType || 'video';
          const mx = await ensureMixinResult(this.makeCtx(this.gen));
          if (!mx.ok) {
            logWarn('[bili] wbi fail stage=' + mx.stage + ' code=' + (mx.code != null ? mx.code : '-') + ' ' + mx.message);
            return { ok: false, stage: mx.stage, code: mx.code, message: mx.message, wbiRetried: mx.wbiRetried };
          }
          const r = await searchBili(this.client, mx.key, this.keyword, 1, st);
          if (r.ok) {
            this.searchPages[st] = 1;
            this.searchNoMoreMap[st] = r.noMore;
          }
          return r;
        }
        // 注意：此处不能无条件 `return await fetchRecommended()` —— 会把下面 hot 分支变成死代码，
        // 导致热门首屏写入推荐流数据（而翻页 loadMore 又用 fetchPopular，首屏与翻页内容不一致）。
        if (id === 'hot') {
          const r = await fetchPopular(this.client, 1);
          if (r.ok) {
            this.hotPn = 1;
            this.hotNoMore = r.noMore;
          }
          return r;
        }
        if (id === 'rcmd') return await fetchRecommended(this.client);
        return { ok: false, stage: 'param', message: '未知列表 id: ' + id };
      } catch (e) {
        return { ok: false, stage: 'transport', message: (e && e.message) || String(e) };
      }
    },
    homeBatchSize() {
      if (this.tab === 'rcmd' && this.searchType === 'article') return 6;
      if (this.tab === 'rcmd' && this.searchType === 'bili_user') return 6;
      const cols = (this.L && this.L.gridNext && this.L.gridNext.cols) ||
        (this.L && this.L.num && this.L.num.cols) || 4;
      return cols * 3;
    },
    spaceBatchSize() {
      const cols = (this.L && this.L.numNext && this.L.numNext.mineCols) || 3;
      return cols * 3;
    },
    resetScrollerLoadmore(refName) {
      this.$nextTick(() => {
        const el = this.$refs && this.$refs[refName];
        if (el && typeof el.resetLoadmore === 'function') {
          el.resetLoadmore();
        }
      });
    },
    async onHomeLoadMore() {
      if (this.tab !== 'rcmd' || this.loading) return;
      const now = Date.now();
      if (now - (this._homeLoadMoreAt || 0) < 300) return;
      this._homeLoadMoreAt = now;
      const raw = this.homeRawItems;
      if (!raw.length) return;
      const step = this.homeBatchSize();
      const cur = this.homeVisibleLimit > 0 ? this.homeVisibleLimit : step;
      if (cur < raw.length) {
        this.homeVisibleLimit = Math.min(raw.length, cur + step);
        this.resetScrollerLoadmore('homeScroller');
        return;
      }
      if (this.keyword) await this.loadMoreSearch();
      else if (!this.searchType) await this.loadMoreFromHot();
      this.resetScrollerLoadmore('homeScroller');
    },
    async onHotLoadMore() {
      if (this.tab !== 'hot' || this.loading || !this.hotItems.length) return;
      const now = Date.now();
      if (now - (this._hotLoadMoreAt || 0) < 300) return;
      this._hotLoadMoreAt = now;
      const step = this.homeBatchSize();
      const cur = this.hotVisibleLimit > 0 ? this.hotVisibleLimit : step;
      if (cur < this.hotItems.length) {
        this.hotVisibleLimit = Math.min(this.hotItems.length, cur + step);
        this.resetScrollerLoadmore('hotScroller');
        return;
      }
      await this.loadMoreHot();
      this.resetScrollerLoadmore('hotScroller');
    },
    async loadTab(id, myGen) {
      const st = this.searchType || 'video';
      if (id === 'search' && !this.searchType) this.searchType = st;
      this.loading = true;
      if (this.gen === myGen) this.statusText = '加载中…';
      let r = await this.loadTabOnce(id, st);
      // 网络/解析类失败自动重试一次（真机实测直播接口偶发返回非 JSON）
      // wbiRetried：nav 取密钥失败时 client 内部已完成多趟退避重试 → 这里不再整体重跑
      if (r && r.ok === false && this.gen === myGen && r.stage !== 'param' && !r.wbiRetried) {
        logWarn('[bili] load ' + id + ' 首次失败(' + r.stage + ')，1s 后重试: ' + r.message);
        await this.sleep(1000);
        if (this.gen !== myGen) return;
        this.statusText = '重试中…';
        r = await this.loadTabOnce(id, st);
      }
      if (this.gen !== myGen) return; // 过期：不得动新请求的 loading 与页面状态
      this.loading = false;
      if (!r.ok) {
        this.statusText = describeListError(r);
        logWarn('[bili] load ' + id + ' fail: ' + this.statusText);
        return;
      }
      // 首屏也裁到列数整数倍，保证第一屏就是整行（4列网格）
      const cols = (id === 'search' && (st === 'article' || st === 'bili_user'))
        ? 1
        : (this.L && this.L.gridNext ? this.L.gridNext.cols : this.L.num.cols);
      const first = trimToGridRows(r.items, cols);
      if (id === 'rcmd') {
        this.rcmdItems = first.items;
        this.homeVisibleLimit = this.homeBatchSize();
      } else if (id === 'hot') {
        this.hotItems = first.items;
        this.hotVisibleLimit = this.homeBatchSize();
      } else if (id === 'search') {
        this.searchResults[st] = first.items;
        this.homeVisibleLimit = this.homeBatchSize();
      }
      this.statusText = '';
      logWarn('[bili] load ' + id + ' ok n=' + first.items.length +
        (first.trimmed ? ' trim=' + first.trimmed : ''));
    },
    async loadMoreHot() {
      const step = this.homeBatchSize();
      const cur = this.hotVisibleLimit > 0 ? this.hotVisibleLimit : step;
      if (cur < this.hotItems.length) {
        this.hotVisibleLimit = Math.min(this.hotItems.length, cur + step);
        return;
      }
      if (this.hotNoMore) return;
      const myGen = ++this.gen;
      this.loading = true;
      this.statusText = '加载更多…';
      const r = await fetchPopular(this.client, this.hotPn + 1);
      if (this.gen !== myGen) return;
      this.loading = false;
      if (!r.ok) {
        this.statusText = describeListError(r);
        logWarn('[bili] load more fail: ' + this.statusText);
        return;
      }
      const merged = appendDeduped(this.hotItems, r.items);
      const cut = trimToGridRows(merged.items, this.L.num.cols);
      this.hotItems = cut.items;
      this.hotVisibleLimit = Math.min(cut.items.length, cur + step);
      this.hotPn = this.hotPn + 1;
      this.hotNoMore = r.noMore || merged.added === 0;
      this.statusText = merged.added === 0 ? '没有更多了' : '';
      logWarn('[bili] hot page ' + this.hotPn + ' +' + merged.added + ' total=' + this.hotItems.length +
        (cut.trimmed ? ' trim=' + cut.trimmed : ''));
    },

    /* ---------- 搜索 / 刷新 / 更多 ---------- */
    async onOpenInput() {
      const myGen = this.gen;
      // 系统输入法是独立系统 miniapp，拉起会触发宿主 onHide —— 用会话守卫跳过清理
      //（skill 指引：输入法触发的 onHide 不得执行 teardown，否则 gen++ 会让确认结果被丢弃）
      this.imBusy = true;
      try {
        const r = await input.open({ value: this.keyword, placeholder: '输入搜索关键词', maxlength: 30 });
        if (this.gen !== myGen) return;
        if (r && r.error) {
          this.statusText = '输入法不可用(' + r.error + ')';
          logWarn('[bili] input open fail: ' + r.error);
          return;
        }
        const kw = (r && r.confirmed && r.text ? r.text : '').trim();
        // 日志卫生：只记长度不记内容
        logWarn('[bili] input confirmed=' + !!(r && r.confirmed) + ' kwLen=' + kw.length);
        if (!kw) {
          this.statusText = r && r.confirmed ? '输入为空' : '未输入关键词';
          return;
        }
        await this.runSearch(kw);
      } finally {
        this.imBusy = false;
      }
    },
    /* 发起一次新关键词搜索（输入法确认 / 点搜索历史共用），并记进本地搜索历史。 */
    async runSearch(kw) {
      if (!this.searchType) {
        if (!this._searchReturnTab) this._searchReturnTab = this.tab === 'hot' ? 'hot' : 'rcmd';
        this.searchType = 'video';
      } else if (!this._searchReturnTab) {
        this._searchReturnTab = this.tab === 'hot' ? 'hot' : 'rcmd';
      }
      this.keyword = kw;
      this.searchHistory = pushSearchHistory(this.searchHistory, kw);
      saveSearchHistory(this.searchHistory);
      // 新关键词：四分栏全部重置（切到 search tab 由 loadTab 拉当前类型首屏）
      this.searchResults = { video: [], article: [], live: [], bili_user: [] };
      this.searchPages = { video: 1, article: 1, live: 1, bili_user: 1 };
      this.searchNoMoreMap = { video: false, article: false, live: false, bili_user: false };
      this.homeVisibleLimit = this.homeBatchSize();
      this.statusText = '搜索「' + kw + '」…';
      if (this.tab !== 'rcmd') {
        if (this.tab === 'hot') this._searchReturnTab = 'hot';
        this.tab = 'rcmd';
      }
      const myGen = ++this.gen;
      await this.loadTab('search', myGen);
    },
    clearSearch() {
      const myGen = ++this.gen;
      const backTab = this.tab === 'hot' ? 'hot' : (this._searchReturnTab === 'hot' ? 'hot' : 'rcmd');
      this._searchReturnTab = backTab;
      if (this._scrollY && backTab === 'rcmd') this._scrollY.rcmd = 0;
      this.keyword = '';
      this.searchType = '';
      this.tab = backTab;
      this.loading = false;
      this.statusText = '';
      this.searchResults = { video: [], article: [], live: [], bili_user: [] };
      this.searchPages = { video: 1, article: 1, live: 1, bili_user: 1 };
      this.searchNoMoreMap = { video: false, article: false, live: false, bili_user: false };
      this.homeVisibleLimit = this.homeBatchSize();
      if (backTab === 'hot') {
        if (!this.hotItems.length) this.loadTab('hot', myGen);
        else this.restoreBrowseScroll();
      } else {
        if (!this.rcmdItems.length) this.loadTab('rcmd', myGen);
        else this.restoreBrowseScroll();
      }
    },
    async onSearchHistoryTap(kw) {
      if (!kw) return;
      await this.runSearch(kw);
    },
    onSearchHistoryDel(kw) {
      this.searchHistory = removeSearchHistory(this.searchHistory, kw);
      saveSearchHistory(this.searchHistory);
    },
    onSearchHistoryClear() {
      this.searchHistory = [];
      saveSearchHistory([]);
    },
    // 刷新：清缓存重拉（登录态下推荐可能轮换；匿名同参固定——见 feed.js 实测）
    async onRefreshTab() {
      const id = this.tab;
      if (id !== 'rcmd' && id !== 'hot' && id !== 'search') return;
      const myGen = ++this.gen;
      this.stopPoll();
      if (id === 'rcmd') {
        if (!this.keyword && this.searchType) return;
        if (this._scrollY) this._scrollY.rcmd = 0;
        this.rcmdItems = [];
        this.homeVisibleLimit = this.homeBatchSize();
      } else if (id === 'hot') {
        if (this._scrollY) this._scrollY.hot = 0;
        this.hotItems = [];
        this.hotVisibleLimit = this.homeBatchSize();
      } else {
        // 搜索刷新：保留关键词，当前类型重置分页重拉第一页（其它类型缓存保留）
        this.searchResults[this.searchType] = [];
        this.searchPages[this.searchType] = 1;
        this.searchNoMoreMap[this.searchType] = false;
        this.homeVisibleLimit = this.homeBatchSize();
      }
      logWarn('[bili] refresh ' + id);
      await this.loadTab(id, myGen);
    },
    // 推荐列表耗尽（rcmd 匿名不可翻页，实测）→ 用热门后续底
    async loadMoreFromHot() {
      const step = this.homeBatchSize();
      const cur = this.homeVisibleLimit > 0 ? this.homeVisibleLimit : step;
      if (cur < this.rcmdItems.length) {
        this.homeVisibleLimit = Math.min(this.rcmdItems.length, cur + step);
        return;
      }
      if (this.moreNoMore) return;
      const myGen = ++this.gen;
      this.loading = true;
      this.statusText = '加载更多…';
      const r = await fetchPopular(this.client, this.hotMorePn + 1);
      if (this.gen !== myGen) return;
      this.loading = false;
      if (!r.ok) {
        this.statusText = describeListError(r);
        logWarn('[bili] more(hot) fail: ' + this.statusText);
        return;
      }
      this.hotMorePn = this.hotMorePn + 1;
      const merged = appendDeduped(this.rcmdItems, r.items);
      // 同上：尾部裁到列数整数倍（用户要求 m11950-3）
      const cut = trimToGridRows(merged.items, this.L.num.cols);
      this.rcmdItems = cut.items;
      this.homeVisibleLimit = Math.min(cut.items.length, cur + step);
      this.moreNoMore = r.noMore || merged.added === 0;
      this.statusText = merged.added === 0 ? '没有更多了' : '';
      logWarn('[bili] rcmd+hot 续底 +' + merged.added + ' total=' + this.rcmdItems.length + ' pn=' + this.hotMorePn +
        (cut.trimmed ? ' trim=' + cut.trimmed : ''));
    },
    // 搜索翻页（search/type 支持 page；四分栏各自独立分页）
    async loadMoreSearch() {
      const st = this.searchType || 'video';
      const list = this.searchResults[st] || [];
      const step = this.homeBatchSize();
      const cur = this.homeVisibleLimit > 0 ? this.homeVisibleLimit : step;
      if (cur < list.length) {
        this.homeVisibleLimit = Math.min(list.length, cur + step);
        return;
      }
      if (this.searchNoMoreMap[st] || !this.keyword) return;
      const myGen = ++this.gen;
      this.loading = true;
      this.statusText = '加载更多…';
      const mx = await ensureMixinResult(this.makeCtx(myGen));
      if (this.gen !== myGen) return;
      if (!mx.ok) {
        this.loading = false;
        this.statusText = describeListError({ ok: false, stage: mx.stage, code: mx.code, message: mx.message });
        return;
      }
      const r = await searchBili(this.client, mx.key, this.keyword, this.searchPages[st] + 1, st);
      if (this.gen !== myGen) return;
      this.loading = false;
      if (!r.ok) {
        this.statusText = describeListError(r);
        logWarn('[bili] search more fail: ' + this.statusText);
        return;
      }
      this.searchPages[st] = r.page;
      this.searchNoMoreMap[st] = r.noMore;
      const merged = appendDeduped(this.searchResults[st], r.items);
      const cols = (st === 'article' || st === 'bili_user') ? 1 : (this.L && this.L.gridNext ? this.L.gridNext.cols : this.L.num.cols);
      const cut = trimToGridRows(merged.items, cols);
      this.searchResults[st] = cut.items;
      this.homeVisibleLimit = Math.min(cut.items.length, cur + step);
      this.statusText = merged.added === 0 ? '没有更多了' : '';
      logWarn('[bili] search(' + st + ') page ' + r.page + ' +' + merged.added + ' total=' + cut.items.length +
        (cut.trimmed ? ' trim=' + cut.trimmed : ''));
    },

    /* ---------- 搜索四分栏切换 / 图文 / 直播 / 用户 ---------- */
    // 切换类型：有缓存零请求；有关键词且该类型为空 → 自动补拉首屏
    setSearchType(id) {
      if (this.searchType === id && this.tab === 'rcmd') return;
      const myGen = ++this.gen;
      if ((!this.searchType && !this.keyword) || this.tab === 'hot') {
        this._searchReturnTab = this.tab === 'hot' ? 'hot' : 'rcmd';
      }
      if (this._scrollY) this._scrollY.rcmd = 0;
      this.loading = false;
      this.searchType = id;
      this.homeVisibleLimit = this.homeBatchSize();
      this.statusText = '';
      if (this.tab === 'hot') this.tab = 'rcmd';
      if (this.tab === 'rcmd') {
        if (this.keyword && !(this.searchResults[id] && this.searchResults[id].length)) {
          this.loadTab('search', myGen);
        }
        return;
      }
      if (this.tab !== 'search') return;
      if (this.keyword && !(this.searchResults[id] && this.searchResults[id].length)) {
        this.loadTab('search', myGen);
      }
    },
    userMetaText(it) {
      if (!it) return '';
      const fansStr = it.fans > 0 ? formatCount(it.fans) : '0';
      return '粉丝 ' + fansStr + ' · 投稿 ' + (it.videos || 0);
    },
    async openUserFromSearch(it) {
      if (!it || !(it.mid > 0)) return;
      this._spaceBackMode = 'browse';
      await this.openSpace({ mid: it.mid, name: it.name || '', face: it.face || '' });
    },
    /* ---------- 外观与主题 ---------- */
    setSettingsCat(cat) {
      this.settingsCat = cat;
    },
    s2(a, b) {
      return Object.assign({}, a || {}, b || {});
    },
    tabIcon(id, on) {
      if (id === 'rcmd') return on ? icTabHomeDarkOn : icTabHomeDark;
      if (id === 'hot') return on ? icTabHotDarkOn : icTabHotDark;
      if (id === 'msg') return on ? icTabMsgDarkOn : icTabMsgDark;
      if (id === 'mine') return on ? icTabMineDarkOn : icTabMineDark;
      return on ? icTabSetDarkOn : icTabSetDark;
    },
    async onPickTheme(id) {
      this.themeId = id;
      await saveThemePref({ themeId: this.themeId, frostId: this.frostId, colorMode: this.colorMode });
    },
    async onPickFrost(id) {
      this.frostId = id;
      await saveThemePref({ themeId: this.themeId, frostId: this.frostId, colorMode: this.colorMode });
    },
    async onPickColorMode(id) {
      this.colorMode = id;
      await saveThemePref({ themeId: this.themeId, frostId: this.frostId, colorMode: this.colorMode });
    },
    /* ---------- 私信 ---------- */
    clearMsgScrollTimers() {
      if (Array.isArray(this._msgScrollTimers)) {
        for (let i = 0; i < this._msgScrollTimers.length; i++) {
          clearTimeout(this._msgScrollTimers[i]);
          if (this._timers) this._timers.delete(this._msgScrollTimers[i]);
        }
      }
      this._msgScrollTimers = [];
    },
    getFalconDom() {
      if (this.$dom) return this.$dom;
      if (this.$vue && typeof this.$vue.getModule === 'function') {
        try {
          const m = this.$vue.getModule('$dom');
          if (m) return m;
        } catch (_) {}
      }
      if (typeof globalThis !== 'undefined' && globalThis.$dom) return globalThis.$dom;
      return null;
    },
    scrollMsgToBottom() {
      this.clearMsgScrollTimers();
      if (this.tab !== 'msg' || this.mode !== 'browse') return;
      const items = this.msgItems || [];
      if (!items.length) return;
      const expectedKey = this.activeMsgKey;
      this._msgSuppressTopUntil = Date.now() + 600;
      this._msgLastScrollY = -1;
      const apply = () => {
        if (this.tab !== 'msg' || this.mode !== 'browse' || this.activeMsgKey !== expectedKey) return;
        const scroller = this.$refs && this.$refs.msgBubblesScroller;
        const anchor = this.$refs && this.$refs.msgBottomAnchor;
        const domMod = this.getFalconDom();
        if (domMod && typeof domMod.scrollToElement === 'function' && anchor) {
          try {
            domMod.scrollToElement(anchor, { offset: 0, animated: false });
            return;
          } catch (_) {}
        }
        if (scroller && typeof scroller.scrollTop === 'function') {
          try {
            scroller.scrollTop(999999);
          } catch (_) {}
        }
      };
      this.$nextTick(() => {
        apply();
        const delays = [60, 180];
        for (let i = 0; i < delays.length; i++) {
          const t = setTimeout(() => {
            if (this._timers) this._timers.delete(t);
            apply();
          }, delays[i]);
          if (this._timers) this._timers.add(t);
          this._msgScrollTimers.push(t);
        }
      });
    },
    onMsgScroll(e) {
      const y = this.readScrollY(e);
      const prev = typeof this._msgLastScrollY === 'number' ? this._msgLastScrollY : -1;
      this._msgLastScrollY = y;
      if (Date.now() < (this._msgSuppressTopUntil || 0)) return;
      if (this.msgHasMore && !this.msgLoadingMore && prev > 20 && y <= 10) {
        this.loadOlderMsgs();
      }
    },
    onMsgScrollTop() {
      if (Date.now() < (this._msgSuppressTopUntil || 0)) return;
      if (this.msgHasMore && !this.msgLoadingMore) {
        this.loadOlderMsgs();
      }
    },
    async loadOlderMsgs() {
      const sess = this.activeMsgSession;
      if (!sess || this.msgLoadingMore || !this.msgHasMore || !this.msgMinSeqno) return;
      const myMid = this.profile ? this.profile.mid : 0;
      const expectedKey = sess.id;
      this.msgLoadingMore = true;
      const r = await fetchSessionMsgs(
        this.client,
        sess.talkerId,
        sess.sessionType,
        myMid,
        20,
        { endSeqno: this.msgMinSeqno }
      );
      if (this.activeMsgKey !== expectedKey) {
        this.msgLoadingMore = false;
        return;
      }
      this.msgLoadingMore = false;
      if (!r || !r.ok) {
        this.msgStatus = (r && r.message) || '加载更早消息失败';
        return;
      }
      const merged = prependOlderMsgs(this.msgItems, r.items || []);
      this.msgItems = merged.items;
      this.msgHasMore = Boolean(r.hasMore && merged.added > 0);
      if (r.minSeqno) this.msgMinSeqno = r.minSeqno;
      this._msgSuppressTopUntil = Date.now() + 500;
      if (merged.added > 0) {
        const keepY = Math.max(40, merged.added * 46);
        const applyKeep = () => {
          if (this.tab !== 'msg' || this.activeMsgKey !== expectedKey) return;
          const scroller = this.$refs && this.$refs.msgBubblesScroller;
          if (scroller && typeof scroller.scrollTop === 'function') {
            try {
              scroller.scrollTop(keepY);
            } catch (_) {}
          }
        };
        this.$nextTick(() => {
          applyKeep();
          const t = setTimeout(() => {
            if (this._timers) this._timers.delete(t);
            applyKeep();
          }, 60);
          if (this._timers) this._timers.add(t);
          this._msgScrollTimers.push(t);
        });
      }
    },
    async refreshMsgUnread() {
      if (!this.profile) return;
      const r = await fetchUnreadCount(this.client);
      if (r && r.ok) this.msgUnreadTotal = r.count;
    },
    async ensureMsgLoaded(myGen) {
      if (!this.profile) {
        this.msgStatus = '请先扫码登录后查看私信';
        return;
      }
      if (!this.msgSessions.length) {
        await this.loadMsgSessions(myGen);
      } else if (this.msgItems && this.msgItems.length) {
        this.scrollMsgToBottom();
      }
    },
    async loadMsgSessions(myGen) {
      if (!this.profile) return;
      const g = myGen || ++this.gen;
      this.msgLoading = true;
      this.msgStatus = '加载会话…';
      const r = await fetchSessions(this.client, 20);
      if (this.gen !== g && myGen) return;
      this.msgLoading = false;
      if (!r || !r.ok) {
        this.msgStatus = (r && r.message) || '加载私信失败';
        return;
      }
      this.msgSessions = r.list || [];
      let total = 0;
      for (let i = 0; i < this.msgSessions.length; i++) {
        total += Number(this.msgSessions[i].unread) || 0;
      }
      this.msgUnreadTotal = total;
      this.msgStatus = this.msgSessions.length ? '' : '暂无私信会话';
      if (this.msgSessions.length) {
        const cur = this.activeMsgSession || this.msgSessions[0];
        await this.selectMsgSession(cur);
      }
    },
    async selectMsgSession(sess) {
      if (!sess) return;
      this.clearMsgScrollTimers();
      if (this.activeMsgKey !== sess.id) this.msgDraft = '';
      this.activeMsgKey = sess.id;
      this.msgHasMore = false;
      this.msgMinSeqno = '';
      this.msgLoadingMore = false;
      const myMid = this.profile ? this.profile.mid : 0;
      this.msgStatus = '加载消息…';
      const r = await fetchSessionMsgs(this.client, sess.talkerId, sess.sessionType, myMid, 20);
      if (this.activeMsgKey !== sess.id) return;
      if (!r || !r.ok) {
        this.msgStatus = (r && r.message) || '加载消息失败';
        this.msgItems = [];
        return;
      }
      this.msgItems = r.items || [];
      this.msgHasMore = Boolean(r.hasMore);
      this.msgMinSeqno = r.minSeqno || '';
      this.msgStatus = '';
      this.scrollMsgToBottom();
      if (sess.unread > 0 && this.session && this.session.login && this.session.login.bili_jct) {
        const ack = sess.maxSeqno || r.maxSeqno;
        markSessionRead(this.client, sess.talkerId, sess.sessionType, ack, this.session.login.bili_jct);
        this.msgUnreadTotal = Math.max(0, this.msgUnreadTotal - sess.unread);
        sess.unread = 0;
      }
    },
    async onMarkAllMsgRead() {
      const list = this.msgSessions || [];
      const csrf = this.session && this.session.login ? this.session.login.bili_jct : '';
      if (!csrf) return;
      for (let i = 0; i < list.length; i++) {
        if (list[i].unread > 0) {
          await markSessionRead(this.client, list[i].talkerId, list[i].sessionType, list[i].maxSeqno, csrf);
          list[i].unread = 0;
        }
      }
      this.msgUnreadTotal = 0;
      this.msgStatus = '已全部标为已读';
    },
    async onComposeMsg() {
      const sess = this.activeMsgSession;
      if (!sess || this.msgSending) return;
      const csrf = this.session && this.session.login ? this.session.login.bili_jct : '';
      const myMid = this.profile ? this.profile.mid : 0;
      if (!csrf || !myMid) {
        this.msgStatus = '请先登录';
        return;
      }
      this.imBusy = true;
      try {
        const r = await input.open({ value: this.msgDraft || '', placeholder: '发送私信给 ' + sess.name, maxlength: 200 });
        if (r && r.confirmed) {
          this.msgDraft = (r.text || '').trim();
          this.msgStatus = '';
        }
      } finally {
        this.imBusy = false;
      }
    },
    async onSendMsg() {
      const sess = this.activeMsgSession;
      if (!sess || this.msgSending) return;
      const csrf = this.session && this.session.login ? this.session.login.bili_jct : '';
      const myMid = this.profile ? this.profile.mid : 0;
      if (!csrf || !myMid) {
        this.msgStatus = '请先登录';
        return;
      }
      const text = (this.msgDraft || '').trim();
      if (!text) {
        this.msgStatus = '请先输入私信内容';
        return;
      }
      this.msgSending = true;
      this.msgStatus = '发送中…';
      try {
        let wbiKeys = null;
        try {
          const w = await this.client.fetchWbiKeys();
          if (w && w.ok) wbiKeys = w;
        } catch (_) {}
        const res = await sendTextMsg(this.client, {
          senderUid: myMid,
          receiverId: sess.talkerId,
          receiverType: sess.sessionType,
          text: text,
          csrf: csrf,
          wbiKeys: wbiKeys
        });
        if (!res || !res.ok) {
          this.msgStatus = (res && res.message) || '发送失败';
          return;
        }
        this.msgDraft = '';
        this.msgItems = this.msgItems.concat([{
          key: res.msgKey || ('local_' + Date.now()),
          seqno: '',
          fromMe: true,
          text: text,
          time: '刚刚'
        }]);
        sess.preview = text;
        sess.time = '刚刚';
        this.msgStatus = '';
        this.scrollMsgToBottom();
      } finally {
        this.msgSending = false;
      }
    },
    // 图文详情：正文 + 评论区（type=12，与视频评论同族）
    async openArticle(it) {
      if (!it || !(it.id > 0)) return;
      const myGen = ++this.gen;
      this.mode = 'article';
      this.article = {
        aid: it.id,
        title: it.title,
        author: it.up || '',
        cover: it.cover || '',
        coverDh: 140,
        blocks: [],
        read: it.view || 0,
        like: 0,
        state: 'loading',
        note: ''
      };
      // 换稿件即清空上一条的评论上下文（专栏评论实测 type=12，17 为旧文档值已 -404）
      this.replies = [];
      this.replyStatus = '';
      this.replyCount = 0;
      this.commentsOpen = false;
      this.replyDetail = null;
      this.replyOpen = { root: 0, items: [], shown: 0, page: 1, noMore: false, loading: false };
      this.replyCtx = { oid: it.id, type: 12 };
      // article/view 有限流/风控（-509/-352 实测）→ 退避重试两次（1.5s / 6s，同 loadTab 策略的加强版）
      const mx = await ensureMixinResult(this.makeCtx(myGen));
      if (this.gen !== myGen) return;
      if (!mx.ok) {
        this.article.state = 'error';
        this.article.note = (mx.message || 'WBI 密钥失败') + (mx.code != null ? '（code ' + mx.code + '）' : '');
        return;
      }
      const mixin = mx.key;
      const backoffs = [0, 1500, 6000];
      let r = { ok: false, stage: 'init' };
      for (let i = 0; i < backoffs.length; i++) {
        if (backoffs[i] > 0) {
          this.article.note = '限流/风控，' + Math.round(backoffs[i] / 1000) + 's 后重试…';
          await this.sleep(backoffs[i]);
        }
        if (this.gen !== myGen) return;
        r = await fetchArticle(this.client, mixin, it.id);
        if (this.gen !== myGen) return;
        if (r.ok) break;
        if (r.stage === 'param' || r.stage === 'wbi') break; // 非瞬态错误不重试
      }
      if (!r.ok) {
        this.article.state = 'error';
        this.article.note = describeListError(r);
        logWarn('[bili] article fail stage=' + r.stage + ': ' + r.message);
        return;
      }
      this.article = {
        aid: r.article.aid,
        title: r.article.title,
        author: r.article.author,
        cover: r.article.cover || '',
        coverDh: r.article.coverDh || 140,
        blocks: r.article.blocks,
        read: r.article.read,
        like: r.article.like,
        state: 'ok',
        note: ''
      };
      this.loadReplies(r.article.aid, 12); // 评论首屏（专栏 type=12；不阻塞正文展示）
      logWarn('[bili] article open aid=' + r.article.aid + ' blocks=' + r.article.blocks.length);
    },
    // 返回图文列表（无播放会话，仅取消图文/评论在途请求；BiliNext 搜索与图文都在 rcmd 页内）
    onBackArticle() {
      const myGen = ++this.gen;
      this.commentsOpen = false;
      this.mode = 'browse';
      if (!this.tab || this.tab === 'search' || this.tab === 'qr') {
        this.tab = 'rcmd';
      }
      this.restoreBrowseScroll();
    },

    /* ---------- 播放 ---------- */
    /* 模板里不能直接调模块函数（falcon 只看 data/computed/methods），
     * 时长格式化包一层方法。 */
    epDur(sec) {
      return fmtDur(sec);
    },
    /* 【分P / 合集】右栏页签切换。失效的 tab 点了不响应（按钮本来也不渲染，
     * 这里再挡一次——模板 v-if 在某些 falcon 版本上对动态条件不敏感）。 */
    onEpTab(tab) {
      if (tab === 'pages' && !this.epHasPages) return;
      if (tab === 'season' && !this.epHasSeason) return;
      if (this.ep.tab === tab) return;
      this.ep.tab = tab;
      this.ep.note = '';
    },
    /* 切一段 / 切一集。
     *
     * 为什么不写"轻量 seek"：换 cid 等于换一条流（时长、宽高、音轨都可能不同），
     * 必须重新 openVideo —— 它会把 hole 矩形、render-rectangle、字幕轨道、互动
     * graph_version、评论 oid 全部按新稿件重算。复用 onPlayItem 是唯一不会漏项的路。
     *
     * kind: 'page'（同一 bvid 的另一 P）| 'season'（合集里的另一集）
     * row : pages[] 或 season.sections[].items[] 的一项
     */
    async switchEp(kind, row) {
      if (this.ep.switching || !row) return;
      const s = this.play.session || {};
      if (kind === 'page' && row.cid === s.cid) return;
      if (kind === 'season' && row.bvid === s.bvid) return;
      const tab = this.ep.tab;
      this.ep.switching = true;
      this.ep.note = '';
      try {
        await this.onPlayItem({
          bvid: row.bvid || s.bvid,
          cid: row.cid || 0,
          useCid: true,
          /* title 留空：让 openVideo 用 view 里的**稿件标题**。
           * 分P 的 part 由 session.part 单独带回来，标题不会变成 "P2 第二段"。 */
          title: '',
          up: s.up || '',
          desc: s.desc || '',
          cover: row.cover || s.cover || '',
          durationSec: row.durationSec || 0,
          /* 别清空右栏列表：切换失败时用户还要在原列表里再点一次 */
          keepEp: true,
          audioOnly: !!(this.play && this.play.listenMode)
        });
        this.ep.tab = tab;
      } catch (e) {
        this.ep.note = '切换失败：' + ((e && e.message) || e);
      } finally {
        this.ep.switching = false;
      }
    },
    async onPlayItem(item) {
      if (!item) return;
      const keepListen = !!item.keepEp && !!(this.play && this.play.listenMode);
      if (!item.keepEp) this.clearSleepTimer();
      this.syncCurrentPlaybackHistory();
      /* 【分P / 合集】换稿件（不是切P/切集）时清空旧结构：
       * 否则上一个视频的分P列表会在新视频取流期间继续挂在右栏上，点一下
       * 就会用旧的 cid 去请求新 bvid —— 必然 404。
       * keepEp=true 是 switchEp 传的：切换期间列表必须留着。 */
      if (!item.keepEp) {
        this._playBackMode = item.fromSpace ? 'space' : 'browse';
        this.ep.tab = 'reply';
        this.ep.pages = [];
        this.ep.season = null;
        this.ep.pageIndex = -1;
        this.ep.note = '';
      }
      const myGen = ++this.gen;
      this.stopPoll();
      /* 换片即清空上一条的字幕与互动会话。 */
      this.resetExtras();
      /* 【3.5.26】字幕一律**每支视频默认关闭**，想要就手动点「字幕」。
       *
       * 用户 m25913：「还是不行啊，你要不直接改为每个视频进入默认关闭字幕，
       * 需要手动打开」。在这之前 cc.on 是跨视频持久化的偏好，于是「上一支
       * 开着 → 开下一支时开关显示开」始终成立；而字幕内容来自上游
       * player/v2 的随机分桶候选池（同一 cid 每次返回的产物都不同），
       * 开关亮着却挑不到合格产物时，用户看到的就是「显示打开但实际没有」。
       * 与其继续和上游池子较劲，不如让开关的语义回归它本来的意思：
       * 它只描述**这一支视频现在有没有字幕**，不再跨视频继承。
       *
       * lan 仍保留（用户选过语言就沿用到下一支），keepOnSegment 也保留
       * （互动视频同稿换片段不算「新视频」）。 */
      this.cc.on = false;
      this.mode = 'play';
      this.startPlayFadeIn();
      // 换视频即清空上一条的评论上下文
      this.replies = [];
      this.replyStatus = '';
      this.replyLoading = false;
      this.replyNoMore = false;
      this.replyPage = 1;
      this.replyCount = 0;
      this.commentsOpen = false;
      this.replyCtx = { oid: 0, type: 1 };
      this.replyOpen = { root: 0, items: [], shown: 0, page: 1, noMore: false, loading: false };
      // 换片即重置右栏与互动态（避免上一条的点赞数/收藏夹残留）
      this.favOverlay = false;
      this.ptCommentOpen = false;
      this.ptTab = 'reply';
      this.act = { like: 0, coin: 0, fav: false, status: '', busy: false, likeCount: 0, coinCount: 0, favCount: 0 };
      this.favFolders = [];
      this.favStatus = '';
      this.seekDragMs = null;
      this.cinText = '';
      this._bgAudioHidden = false;
      this._audioSwitchBusy = false;
      this._lastScreenOff = false;
      this.play = {
        state: 'loading',
        session: {
          kind: item.kind === 'live' ? 'live' : 'video',
          live: item.kind === 'live',
          roomid: item.roomid || 0,
          bvid: item.kind === 'live' ? 'live:' + (item.roomid || 0) : item.bvid,
          cid: item.cid || 0,
          title: item.title,
          up: item.up || '',
          upMid: Number(item.upMid) || 0,
          upFace: item.upFace || '',
          cover: item.cover || '',
          durationMs: (item.durationSec || 0) * 1000,
          qn: 0
        },
        positionMs: 0,
        frames: 0,
        note: '',
        useWayland: false,
        audioOnly: keepListen,
        listenMode: keepListen
      };
      /* 新片默认展开控件；取流期间整块视频区都是 UI 像素（holeVisible=false），
       * 正好用来播 B 站那套加载动画。 */
      this.ui.chrome = true;
      this.startLoadingAnim();
      const ctx = this.makeCtx(myGen);
      await closeSession(ctx); // 幂等：防止 PLAYER_ALREADY_RUNNING
      if (this.gen !== myGen) return;
      if (item.kind !== 'live' && isSystemPlayer(this.videoSettings)) {
        await this.playViaSystemPlayer(myGen, item);
        return;
      }
      const r = await openVideo(ctx, item);
      if (this.gen !== myGen) {
        // 被更新的操作顶掉：回收已拉起的会话，不留孤儿进程
        if (r && r.ok) await closeSession(this.makeCtx(this.gen));
        return;
      }
      if (!r.ok) {
        if (r.stage === 'cancel') return;
        this.play.state = 'error';
        this.play.note = describePlayError(r);
        this.stopLoadingAnim();
        logWarn('[bili] open fail stage=' + r.stage + ': ' + r.message);
        return;
      }
      this.play.session = r.session;
      /* 【3.5.28】新会话**必须**清掉矩形记忆。
       * openVideo 之后 native 的平面是按「起播那一刻的 bands」配置的
       * （换视频时字幕默认关 → 不扣字幕带的整列高），而 this._rectKey 里
       * 还留着上一支视频扣过字幕带的矮矩形。用户随后点字幕键，
       * applyVideoGeometry('cc') 算出的矩形正好等于那个残留值就被短路跳过，
       * 平面永远停在整列高 —— 字幕 DOM 画在下面被 KMS 平面盖住，
       * 用户看到的就是「字幕键开着却没有字幕，关一下再开才正常」。 */
      this._rectKey = '';
      this._zoomViewKey = '';
      this._rectDirty = false;
      this._rectPendingReason = '';
      /* 【分P / 合集】起播成功才更新结构：失败时保留旧列表，
       * 用户可以直接再点一次（不至于"点错一次整栏就空了"）。 */
      this.ep.pages = Array.isArray(r.session.pages) ? r.session.pages : [];
      this.ep.season = r.session.season || null;
      this.ep.pageIndex = pageIndexOf(this.ep.pages, r.session.cid);
      this.ep.note = '';
      this.play.state = 'playing';
      this.play.note = '';
      this.stopLoadingAnim();
      this.syncChromeForState();
      /* 起播成功 → 立刻开始屏幕保活（缺陷 C）。
       * 必须在这里而不是"第一帧之后"：起播本身就可能要几秒，且暂停态同样要保活
       * （用户按暂停思考时屏幕变黑同样会触发 600s 背光断电）。 */
      this.startKeepScreen();
      this._avRecoverCount = 0; // 每次播放会话重置自愈配额（任务 D）
      this.history = pushHistory(
        this.history,
        {
          bvid: r.session.bvid,
          cid: r.session.cid,
          title: r.session.title,
          up: r.session.up,
          cover: r.session.cover,
          durationSec: Math.floor((r.session.durationMs || 0) / 1000),
          at: Date.now()
        },
        Date.now()
      ).items;
      saveHistory({ version: 1, items: this.history });
      this._histReportKey = '';
      this._histReportSec = -999;
      this._histReportAt = 0;
      this.syncCloudHistory(0, { session: r.session, force: true });
      this.replyCtx = { oid: r.session.aid || 0, type: 1 };
      this.loadReplies(r.session.aid || 0, 1); // 评论首屏（不阻塞播放；无 aid 内部直接返回）
      this.refreshAct();  // 点赞/投币/收藏当前态 + 计数徽标
      if (r.session.live && !r.session.upFace && r.session.upMid > 0) {
        this.loadLiveAnchorFace(r.session.upMid, myGen);
      }
      this.startPoll(myGen);
      /* 不阻塞播放：x/player/v2 一次请求同时拿 CC 字幕轨道与互动视频 graph_version，
       * 失败只影响附加功能，画面与声音不受牵连。 */
      this.initExtras(myGen, item);
      logWarn('[bili] play start ' + r.session.bvid + ' qn=' + r.session.qn + ' dur=' + r.session.durationMs + 'ms');
    },
    /* ==================== CC 字幕 / 互动视频 ====================
     *
     * 上游链路（bilibili-API-collect）：
     *   x/player/v2 (bvid,cid)
     *     ├─ data.subtitle.subtitles[]  → subtitle_url → {body:[{from,to,content}]}
     *     └─ data.interaction.graph_version → x/stein/edgeinfo_v2 (edge_id)
     *          → data.edges.questions[].choices[]（每个片段的选项）
     *
     * 关键取舍：
     *   - 视频是 KMS overlay 平面，UI 文字盖不上去 → 字幕带与控制条占视频矩形
     *     之外的 UI 区域，native render-rectangle 与挖洞区同源收缩（见 bandPx）。
     *   - 互动片段换 cid **不回列表、不重建页面**，只重建播放会话并保留
     *     隐藏变量 / 历史，这就是「连播」。
     *   - 附加功能全部异步、全部按 gen 校验，失败不拖累起播。
     * ============================================================= */
    resetExtras() {
      this.clearAutoChain();
      this.clearChoiceCountdown();
      this.clearPinchState();
      this.videoScale = 1;
      this.videoPanX = 0;
      this.videoPanY = 0;
      this._ccAnchor = null;
      this._tickPos = -1;
      this._tickFrames = -1;
      this._zoomViewKey = '';
      /* 【3.6.4】换片必须清掉可信位置，否则新视频开头位置比上一支的末位置小
       * 个几十万毫秒，会被毛刺防护误判成「向后跳」而拒绝更新。 */
      this._lastGoodPos = 0;
      this._posGlitchLogged = false;
      /* 【3.5.32】换片要复位两个新 UI 态：简介折叠（用户 m02342-2 的 4 行限制）
       * 与评论详情（m02401-2 的整块替换）。前者不复位会出现「上一支展开着，
       * 这一支一进来就是全文」；后者不复位会让上一支的某条评论留在右栏里。 */
      this.descOpen = false;
      this.replyDetail = null;
      this.cc.tracks = [];
      this.cc.cues = [];
      this.cc.lanDoc = '';
      this.cc.status = '';
      this.cc.loading = false;
      this.cc.posMs = 0;
      this.cc.cid = 0;
      this.cc.req = 0;
      this.cc.chain = 0;
      this.cc.dead = false;
      this._ccFinalRound = true;
      /* 弹幕：模式持久化、数据不持久化 —— 换一集还该按原模式显示，
       * 但上一个稿子的弹幕必须清干净（否则会看到别人视频的弹幕）。 */
      this.resetDm();
      this.interact = {
        active: false, visible: false, busy: false,
        bvid: '', graphVersion: 0, edgeId: 0, cid: 0,
        node: null, vars: {}, choices: [], history: [],
        step: 0, status: '', countdown: 0, leaf: false,
        noBacktracking: false, baseItem: null, segment: 0,
        pending: false, autoJump: false, pauseVideo: false,
        leadMs: 0, questionMs: 0, waiting: false, dismissed: false
      };
    },
    /* 【3.5.26】字幕开关**不再落盘**。
     * 它现在的语义是「这一支视频现在开不开字幕」（用户 m25913 要求每支视频
     * 默认关闭），跨会话没有意义。只存语言偏好与「互动视频换片段是否保持」。
     * 存了反而有害：下次启动 loadCcSettings 会把 on 读回来，「我的」页就
     * 显示成「开」而实际没在播任何东西 —— 正是用户抱怨的那种不一致。 */
    saveCcSettings() {
      setJson(SUBTITLE_SETTINGS_KEY, {
        version: 2, lan: this.cc.lan,
        keepOnSegment: this.cc.keepOnSegment
      });
    },
    async loadCcSettings() {
      const raw = await getJson(SUBTITLE_SETTINGS_KEY, null);
      const s = normalizeSubtitleSettings(raw);
      /* 【3.5.26】**不读 on**：即便老版本存盘里留着 on:true（3.5.25 及以前
       * 是跨视频持久化的），这里也一律按关处理 —— 否则升级上来的老用户
       * 「我的」页会一直显示「开」，而每支视频进来又都被重置成关。 */
      this.cc.on = false;
      this.cc.lan = s.lan;
      this.cc.keepOnSegment = s.keepOnSegment;
    },
    /* 【3.5.26】字幕开关的语义已经收窄成「**这一支视频**现在开不开字幕」：
     * 每进一支新稿件 onPlayItem 都会把它置回 false（用户 m25913 要求默认关闭）。
     * 所以这里不再需要考虑「跨视频继承」—— 点一下就是这支视频开，再点就关。 */
    async onCcToggle() {
      this.cc.on = !this.cc.on;
      this.saveCcSettings();
      if (this.mode !== 'play' || this.isLivePlay) return;
      /* 【3.6.3 修「关一次再开，字幕和画面不同步」】字幕关着的时候 250ms 字幕钟
       * 会把 cc.posMs 归零并早退（ccActive 为假），而 _ccAnchor 只在 1s 的 tick
       * 里重建。重新打开的一瞬间 ccActive 立刻为真，cc.posMs 却还是关闭前的旧值
       * 或 0 → 在下一次刷新之前字幕按旧位置张嘴，看起来就是「关再开就对不上」。
       * 打开时立刻按当前播放位置重建锚点、同步一次 cc.posMs；若此刻正有 seek
       * 在等首帧（_seekNoteAt>0），保持 frozen 并由 subtitleText 的门挡住显示，
       * 等 tick 真正出帧后再解冻 —— 与拖进度条走同一套门禁。 */
      if (this.cc.on) {
        const seekBusy = this._seekNoteAt > 0;
        /* 【3.6.4】play.positionMs 现在已经被 tick 的毛刺过滤过（见 POS_GLITCH_MS），
         * 但 tick 每秒才跑一次：若「刚拆完管线 → 用户在下一个 tick 之前点开字幕」，
         * play.positionMs 还是上一个 tick 的值（可信），这里再补一层兜底 ——
         * 位置读到 0 而手上还有可信位置时，用可信位置，绝不把锚点钉在片头。 */
        let nowPos = Math.max(0, Math.floor(this.play.positionMs || 0));
        if (nowPos <= 0 && this._lastGoodPos > 0) nowPos = this._lastGoodPos;
        /* 【3.6.5】play.positionMs 是最近一次 1s tick 的值，最旧能差整整一秒；重开字幕
         * 这一下必须对准（m01791 症状③「关再开之后字幕快 0.5~1 秒」），所以直接问一次
         * native 要新鲜位置。取不到就退回 tick 的值，绝不让开关失败。 */
        const myGen2 = this.gen;
        try {
          const st2 = await readStatus(this.makeCtx(myGen2));
          if (this.gen !== myGen2) return;
          if (st2 && st2.ok && st2.positionMs > 0) nowPos = Math.floor(st2.positionMs);
        } catch (e) { /* 拿不到就用 tick 的值 */ }
        this._ccAnchor = {
          pos: nowPos,
          at: Date.now(),
          frozen: this.play.state !== 'playing' || seekBusy
        };
        this.cc.posMs = nowPos;
      }
      if (this.cc.on && !this.cc.cues.length) {
        await this.reloadCc(this.gen);
        return; // reloadCc 内部已按需重算矩形
      }
      await this.applyVideoGeometry('cc');
    },
    /* ---------------- 弹幕（3.5.14） ---------------- */
    saveDmSettings() {
      setJson(DM_SETTINGS_KEY, { version: 2, mode: this.dm.mode, size: this.dm.size });
    },
    async loadDmSettings() {
      const raw = await getJson(DM_SETTINGS_KEY, null);
      const s = normalizeDmSettings(raw);
      this.dm.mode = s.mode;
      this.dm.size = s.size;
    },
    /*
     * 字号取用户档位（小/中/大 → 16/20/24 屏幕逻辑像素），不再按视频区高度
     * 自动算 —— 之前的 0.09*videoH 在 266 上正好 24，但 native 还要按平面
     * 缓冲区宽度再放大一次，用户看到的是"大字"，而且没有地方能调。
     * 现在档位是唯一来源，native 那个比例换算保持不变（它只是把逻辑像素
     * 映射到缓冲区像素，不是风格选择）。
     */
    dmFontPx() {
      return dmSizePx(this.dm.size);
    },
    dmModeIndex() {
      const i = DM_MODES.indexOf(this.dm.mode);
      return i < 0 ? 0 : i;
    },
    /* 【3.5.27】「弹幕时钟」：与 250ms 字幕钟同源（暂停/缓冲时冻结）。
     * 拨开关时要按**当前位置**挑分片，不能再用 dm.segIdx（那是上一次拉到的
     * 片号，跳到第 2 片之后开弹幕时会去拉第 1 片，当前时刻一条都命中不了）。 */
    dmClockPos() {
      const a = this._ccAnchor;
      if (a && !a.frozen) return a.pos + Math.max(0, Date.now() - a.at);
      return Math.max(0, Math.floor(this.play.positionMs || 0));
    },
    /* 把当前模式推给 native。mode=0（关闭）时 native 在渲染函数第一行
     * 就 return，一个像素都不碰 —— 关弹幕是真零开销，不是画成透明。 */
    async applyDmMode() {
      const idx = this.dmModeIndex();
      const r = await player.dmMode(idx, this.dmFontPx());
      if (r && r.ok === false && r.code !== 'PLAYER_UNSUPPORTED') {
        logWarn('[dm] dmMode 失败 ' + (r.error || r.code));
        this.dm.status = '弹幕渲染不可用';
        this.dm.mode = 'off';
        this.dm.native = -1;
        this.saveDmSettings();
        return r;
      }
      if (!(r && r.ok === false)) this.dm.native = idx;
      return r;
    },
    /* 切换式开关：off → full → half → quarter → off。
     * 「1/2」「1/4」指弹幕只在画面上方那一块出现，裁切在 native 里做，
     * JS 只负责把模式号传下去。 */
    async onDmToggle() {
      this.dm.mode = nextDmMode(this.dm.mode);
      this.saveDmSettings();
      this.dm.status = DM_MODE_LABELS[this.dm.mode] || '';
      /* 用户主动拨开关 = 明确的"再试一次"，把拉片失败计数清零 */
      this.dm.failIdx = 0;
      this.dm.failCount = 0;
      logWarn('[dm] mode=' + this.dm.mode);
      if (this.mode !== 'play') return;
      if (this._dmLaneState) resetDmLaneState(this._dmLaneState);
      if (this.isLivePlay) {
        if (this.dm.mode === 'off') {
          this.dm.uiLanes = [];
          this.dm.uiAreaH = 0;
          this.stopDmTimer();
          this.stopLiveDm();
          this.liveDm.status = '弹幕已关闭';
        } else {
          this.startLiveDm(this.gen);
          if (this.play.useWayland) {
            this.startDmTimer();
            this.tickUiDm();
          }
        }
        return;
      }
      if (this.dm.mode === 'off') {
        this.dm.uiLanes = [];
        this.dm.uiAreaH = 0;
        this.stopDmTimer();
      } else if (this.play.useWayland) {
        this.startDmTimer();
        this.tickUiDm();
      }
      await this.applyDmMode();
      /* 【3.5.27】用户拨开开关 = 明确的「现在就要看到弹幕」，所以**无条件**
       * 按当前播放位置重喂一次。旧代码只在 list 为空时才拉，有两个坑：
       * ① native 的弹幕表可能已经被 RELEASE/STOP 清过（退后台再回来、上一支
       *    视频拆管线都会有），表里没数据时把模式拨到 quarter 是画不出东西的；
       * ② 用 `dm.segIdx || 1` 挑分片，在「播到第 2 片之后才开弹幕」时去拉
       *    0~360s 那一片，当前时刻一条都命中不了 —— 表现同样是「开了却没有」。
       * dmFeed 是整表替换语义，重复喂同一片是幂等的。 */
      if (this.dm.mode !== 'off') {
        await this.loadDmSegment(this.gen, segmentIndexAt(this.dmClockPos()));
      }
    },
    /* 字号轮转：小 → 中 → 大 → 小。「我的」页那一行用它。
     * 只改字号、不碰数据与模式 —— native 侧 dm_set_mode 收到新字号会清字形
     * 缓存重排，所以切换是立即生效的，不需要重新拉弹幕。 */
    async onDmSizeToggle() {
      this.dm.size = nextDmSize(this.dm.size);
      this.saveDmSettings();
      logWarn('[dm] size=' + this.dm.size + ' px=' + this.dmFontPx());
      if (this._dmLaneState) resetDmLaneState(this._dmLaneState);
      if (this.mode !== 'play' || this.dm.mode === 'off') return;
      if (this.play.useWayland) this.tickUiDm();
      if (!this.isLivePlay) await this.applyDmMode();
    },
    startDmTimer() {
      if (this._dmTimer) return;
      if (!this._dmLaneState) this._dmLaneState = createDmLaneState();
      const loop = () => {
        if (!this._dmTimer) return;
        const t0 = Date.now();
        this.tickUiDm();
        if (!this._dmTimer) return;
        const elapsed = Date.now() - t0;
        const delay = this.play.state === 'playing'
          ? Math.max(12, 33 - elapsed)
          : 120;
        this._dmTimer = setTimeout(loop, delay);
      };
      this._dmTimer = setTimeout(loop, 33);
    },
    stopDmTimer() {
      if (this._dmTimer) {
        clearTimeout(this._dmTimer);
        this._dmTimer = 0;
      }
      this._dmLastTickKey = '';
    },
    dmSmoothPos() {
      if (this.isLivePlay) return this.liveClockMs();
      const target = this.dmClockPos();
      const now = Date.now();
      const frozen = !this._ccAnchor || this._ccAnchor.frozen || this.play.state !== 'playing';
      if (this._dmSmoothPos === undefined || this._dmSmoothPos < 0 || !this._dmSmoothAt) {
        this._dmSmoothPos = target;
        this._dmSmoothAt = now;
        return target;
      }
      if (frozen) {
        this._dmSmoothPos = target;
        this._dmSmoothAt = now;
        return target;
      }
      const dt = Math.max(0, Math.min(200, now - this._dmSmoothAt));
      this._dmSmoothAt = now;
      let cur = this._dmSmoothPos + dt;
      const diff = target - cur;
      if (diff > 800 || diff < -800) {
        cur = target;
      } else if (diff > 60) {
        cur += Math.min(diff, 15);
      } else if (diff < -120) {
        cur += Math.max(diff, -8);
      }
      this._dmSmoothPos = cur;
      return cur;
    },
    syncUiDmLanes(nextLanes) {
      const curLanes = this.dm.uiLanes;
      if (!nextLanes || !nextLanes.length) {
        if (curLanes.length) this.dm.uiLanes = [];
        return;
      }
      if (curLanes.length !== nextLanes.length) {
        this.dm.uiLanes = nextLanes;
        return;
      }
      for (let l = 0; l < nextLanes.length; l++) {
        const cur = curLanes[l];
        const nxt = nextLanes[l];
        if (cur.style.width !== nxt.style.width) cur.style.width = nxt.style.width;
        if (cur.style.height !== nxt.style.height) cur.style.height = nxt.style.height;
        const cItems = cur.items;
        const nItems = nxt.items;
        let same = cItems.length === nItems.length;
        if (same) {
          for (let j = 0; j < nItems.length; j++) {
            if (cItems[j].idStr !== nItems[j].idStr) {
              same = false;
              break;
            }
          }
        }
        if (same) {
          for (let j = 0; j < nItems.length; j++) {
            const cs = cItems[j].style;
            const ns = nItems[j].style;
            if (cs.marginLeft !== ns.marginLeft) cs.marginLeft = ns.marginLeft;
          }
        } else {
          cur.items = nItems;
        }
      }
    },
    tickUiDm() {
      if (this.mode !== 'play' || !this.holeVisible ||
          !this.play.useWayland || this.dm.mode === 'off' || !this.dm.list.length) {
        if (this.dm.uiLanes.length) {
          this.dm.uiLanes = [];
          this.dm.uiAreaH = 0;
        }
        this._dmLastTickKey = '';
        return;
      }
      const isPt = this.isPortraitPlay === true;
      const isFull = this.ui.side === true;
      const dmMode = this.dm.mode;
      const dmWidth = isPt
        ? ((this.L && this.L.num && this.L.num.pW) ? this.L.num.pW : 266)
        : (isFull ? this.L.num.width : this.midW);
      const dmHeight = isPt
        ? (isFull
          ? ((this.L && this.L.num && this.L.num.pH) ? this.L.num.pH : 960)
          : ((this.L && this.L.num && this.L.num.pVideoH) ? this.L.num.pVideoH : 473))
        : this.bands.video;
      const pos = Math.round(this.dmSmoothPos());
      const tickKey = pos + '|' + dmMode + '|' + this.dm.size + '|' +
        this.dm.list.length + '|' + dmWidth + '|' + dmHeight + '|' + (isFull ? 1 : 0) + '|' + (isPt ? 1 : 0);
      if (this._dmLastTickKey === tickKey) return;
      this._dmLastTickKey = tickKey;

      if (!this._dmLaneState) this._dmLaneState = createDmLaneState();
      const res = layoutUiDanmaku(
        this.dm.list,
        pos,
        {
          dmMode: dmMode,
          fontPx: this.dmFontPx(),
          width: dmWidth,
          height: dmHeight,
          screenW: isPt ? dmWidth : (this.screenW || 960)
        },
        this._dmLaneState
      );
      const nextAreaH = res.areaH || 0;
      if (this.dm.uiAreaH !== nextAreaH) this.dm.uiAreaH = nextAreaH;
      this.syncUiDmLanes(res.lanes || []);
    },
    resetDm() {
      this.dm.size = this.dm.size || DM_SIZE_DEFAULT;
      this.dm.segIdx = 0;
      this.dm.list = [];
      this.dm.seen = null;
      this.dm.status = '';
      this.dm.loading = false;
      this.dm.ready = false;
      this.dm.fed = false;
      this.dm.native = -1;
      this.dm.failIdx = 0;
      this.dm.failCount = 0;
      this.dm.uiLanes = [];
      this.dm.uiAreaH = 0;
      this._dmSmoothPos = -1;
      this._dmSmoothAt = 0;
      if (this._dmLaneState) resetDmLaneState(this._dmLaneState);
      this.stopDmTimer();
      this.stopLiveDm();
      if (this.dm.cache && typeof this.dm.cache.clear === 'function') this.dm.cache.clear();
    },
    liveClockMs() {
      if (!(this.liveDm.baseAt > 0)) return 0;
      return Math.max(0, Date.now() - this.liveDm.baseAt);
    },
    stopLiveDm() {
      if (this.liveDm.pollTimer) {
        clearTimeout(this.liveDm.pollTimer);
        this.liveDm.pollTimer = 0;
      }
      const cid = this.liveDm.connId;
      this.liveDm.connId = 0;
      this.liveDm.connected = false;
      this.liveDm.connecting = false;
      if (cid > 0) {
        loadLiveDmNative().then((mod) => {
          if (mod && typeof mod.disconnect === 'function') {
            try { mod.disconnect(cid); } catch (e) {}
          }
        }, () => {});
      }
    },
    async startLiveDm(myGen) {
      const s = this.play.session;
      if (!s || !s.live || !(s.roomid > 0) || this.dm.mode === 'off') return;
      this.stopLiveDm();
      this.liveDm.roomid = s.roomid;
      this.liveDm.connecting = true;
      this.liveDm.status = '连接弹幕…';
      this.liveDm.baseAt = Date.now();
      const info = await fetchDanmuInfo(this.client, s.roomid);
      if (this.gen !== myGen || this.mode !== 'play' || !this.isLivePlay || this.dm.mode === 'off') {
        this.liveDm.connecting = false;
        return;
      }
      if (!info.ok || !info.hostList.length) {
        this.liveDm.connecting = false;
        this.liveDm.status = info.message || '弹幕配置获取失败';
        logWarn('[livedm] getDanmuInfo fail: ' + this.liveDm.status);
        return;
      }
      const mod = await loadLiveDmNative();
      if (this.gen !== myGen || this.mode !== 'play' || !this.isLivePlay || this.dm.mode === 'off') {
        this.liveDm.connecting = false;
        return;
      }
      if (!mod) {
        this.liveDm.connecting = false;
        this.liveDm.status = '弹幕模块不可用';
        return;
      }
      const target = info.hostList[0];
      const uid = (this.profile && Number(this.profile.mid)) || 0;
      const authJson = buildLiveAuthJson({ uid: uid, roomid: s.roomid, token: info.token });
      let connId = -1;
      try {
        connId = mod.connect(target.host, target.port, authJson);
      } catch (e) {
        connId = -1;
      }
      if (!(connId > 0)) {
        this.liveDm.connecting = false;
        this.liveDm.status = '弹幕连接失败';
        return;
      }
      this.liveDm.connId = connId;
      this.liveDm.connected = true;
      this.liveDm.connecting = false;
      this.liveDm.status = '实时弹幕已连接';
      if (this.play.useWayland) this.startDmTimer();
      const pollLoop = () => {
        if (this.gen !== myGen || this.liveDm.connId !== connId || this.dm.mode === 'off') return;
        let msgs = [];
        try {
          msgs = mod.poll(connId) || [];
        } catch (e) { msgs = []; }
        const nowPos = this.liveClockMs();
        if (msgs.length) {
          let added = 0;
          for (let i = 0; i < msgs.length; i++) {
            const item = parseLiveDanmuPacket(msgs[i], nowPos);
            if (item) {
              this.dm.list.push(item);
              added += 1;
            }
          }
          if (this.dm.list.length > 120) {
            const cutoff = nowPos - 15000;
            this.dm.list = this.dm.list.filter((it) => it && it.progress >= cutoff);
          }
          if (added > 0 && this.play.useWayland && !this._dmTimer) this.startDmTimer();
        }
        try {
          const st = mod.state(connId);
          if (st && st.error && !st.active) {
            this.liveDm.connected = false;
            this.liveDm.status = '弹幕已断开';
            return;
          }
        } catch (e) {}
        this.liveDm.pollTimer = setTimeout(pollLoop, 250);
      };
      this.liveDm.pollTimer = setTimeout(pollLoop, 250);
    },
    async clearDmNative() {
      try { await player.dmClear(); } catch (e) { /* 老播放器没有这个导出，忽略 */ }
    },
    /* 拉一个 6 分钟分片，**整片**喂给 native。
     * 为什么整片喂而不是每帧喂可见的那几条：native 用 pos_ms 自己筛可见集合，
     * JS 只在跨分片时过一次网，QuickJS 主线程不被弹幕拖累（v2.7.0 的教训是
     * 每帧重算文字，占掉 ~20% 解码预算）。
     * 去重键是 idStr，**不是 content** —— 同一句话被不同人刷是真实弹幕，
     * 按内容去重会把它们吃掉。 */
    async loadDmSegment(myGen, idx) {
      const s = this.play.session;
      if (!s || s.live || !s.aid || !s.cid) return;
      if (this.dm.mode === 'off' || this.dm.loading) return;
      /* 同一片连续失败两次就别再试了：tickDm 是 250ms 一拍，不设闸门
       * 会把一个 412/风控的片子打成每秒 4 次请求。用户拨一次开关才会重置。 */
      if (idx === this.dm.failIdx && this.dm.failCount >= 2) return;
      this.dm.loading = true;
      this.dm.status = '弹幕加载中…';
      try {
        if (!this.dm.cache) this.dm.cache = createSegCache(6);
        let list = typeof this.dm.cache.get === 'function' ? this.dm.cache.get(idx) : null;
        if (!list) {
          const r = await fetchSegment(this.client, { aid: s.aid, cid: s.cid, index: idx });
          if (this.gen !== myGen) return;
          if (!r.ok) {
            this.dm.failIdx = idx;
            this.dm.failCount += 1;
            this.dm.status = '弹幕获取失败（' + (r.message || r.stage || '') + '）';
            logWarn('[dm] seg ' + idx + ' fail(' + this.dm.failCount + '): ' +
              (r.stage || '') + ' ' + (r.message || ''));
            return;
          }
          if (!this.dm.seen) this.dm.seen = Object.create(null);
          list = dedupeByKey(r.list, this.dm.seen);
          if (typeof this.dm.cache.put === 'function') this.dm.cache.put(idx, list);
          logWarn('[dm] seg ' + idx + ' 新 ' + list.length + ' 条（原始 ' + r.count + '）');
        }
        if (this.gen !== myGen) return;
        this.dm.segIdx = idx;
        this.dm.failIdx = 0;
        this.dm.failCount = 0;
        this.dm.list = list || [];
        if (this.play.useWayland) {
          this.dm.ready = true;
          this.dm.fed = true;
          this.startDmTimer();
          this.tickUiDm();
        } else {
          const f = await player.dmFeed(buildFeedText(this.dm.list));
          if (f && f.ok === false && f.code === 'PLAYER_UNSUPPORTED') {
            this.dm.status = '当前播放器不支持弹幕';
            return;
          }
          this.dm.ready = true;
          this.dm.fed = true;
        }
        this.dm.status = (DM_MODE_LABELS[this.dm.mode] || '') + ' · ' + this.dm.list.length + ' 条';
      } catch (e) {
        this.dm.failIdx = idx;
        this.dm.failCount += 1;
        this.dm.status = '弹幕异常';
        logWarn('[dm] load 异常: ' + ((e && e.message) || e));
      } finally {
        this.dm.loading = false;
      }
    },
    /* 250ms 字幕钟里顺带调一次。同分片内只是整数比较，开销可忽略；
     * 只有跨 6 分钟边界（含 seek 跳片）才真的发网络请求。 */
    tickDm(posMs) {
      if (this.mode !== 'play' || this.isLivePlay || this.dm.mode === 'off') return;
      const idx = segmentIndexAt(posMs);
      if (idx !== this.dm.segIdx) {
        this.clearDmNative();
        this.loadDmSegment(this.gen, idx).then(() => {}, () => {});
        return;
      }
      /* 【3.5.27】两个自愈心跳，都是为了让状态自己收敛、不劳用户重拨开关：
       *
       * ① 模式心跳（2s）：native 的 dm_mode 会被 PB2_CMD_RELEASE 归零（退后台
       *    回来重开会话、上一支视频拆管线都走这条），而 JS 的 dm.mode 是用户
       *    偏好、不会跟着变 —— 于是「开关显示 1/4，画面一条弹幕都没有，关开
       *    一次就好了」。补推一次模式即可，native 侧同模式同字号不会清字形缓存。
       * ② 空表自愈（同节拍）：首次拉片失败或被 gen 变化打断时，表里一直是空的。
       *    failIdx/failCount 那两道闸门仍在，不会把 412 的片子打成每秒数发。 */
      const now = Date.now();
      if (now - (this._dmArmAt || 0) < 2000) return;
      this._dmArmAt = now;
      /* ② 模式：native 的 dm_mode 被 RELEASE 归零后 JS 不知情，补推一次。
       * 只在「JS 记的模式号 ≠ 当前想要」时发，稳态零开销（否则每 2 秒
       * 往 /tmp/pb2.log 多一行 DM_MODE，长跑没法看）。 */
      if (this.dm.native !== this.dmModeIndex()) {
        this.applyDmMode().then(() => {}, () => {});
      }
      /* ③ 数据：native 的弹幕表被 OPEN/RELEASE 清过，但 JS 手里还有整片，
       * 直接从本地重喂，不走网络。 */
      if (!this.dm.fed && this.dm.list.length) {
        this.dm.fed = true;
        if (!this.play.useWayland) {
          player.dmFeed(buildFeedText(this.dm.list)).then(() => {}, () => {});
        }
        return;
      }
      /* ④ 空表：首次拉片失败或被 gen 变化打断。failIdx/failCount 那两道闸门
       * 仍在，不会把 412 的片子打成每秒数发。 */
      if (!this.dm.list.length && !this.dm.loading) {
        this.loadDmSegment(this.gen, idx).then(() => {}, () => {});
      }
    },
    /* 【3.5.31】选定一种字幕语言（'' = 自动）。
     * 与 cc.lan 的语义严格对齐：非空就是**硬过滤**（见 rankSubtitleTracks），
     * 只要这个语言的轨道还在，别的语言一概不进候选 —— 用户选中文就不会再看到英文。
     * 语言偏好是跨视频的（落盘在 bili_cc_settings），所以换一支没有该语言的稿件时
     * rankSubtitleTracks 会退回完整候选表，不会把用户卡成没字幕。 */
    async onCcPickLang(lan) {
      const next = typeof lan === 'string' ? lan : '';
      if (next === this.cc.lan) return;
      this.cc.lan = next;
      this.saveCcSettings();
      if (this.mode === 'play' && this.cc.on) await this.reloadCc(this.gen);
    },
    /* 老的轮转入口，只在候选不足两种语言时用（模板 v-else 那一行）。
     * 改成走 subtitleLangOptions：按**语言**轮转，不再被同语言的多条产物卡住。 */
    async onCcLanTap() {
      if (!this.cc.tracks.length) {
        this.cc.status = this.hasLogin ? '该稿件暂无 CC 字幕轨道' : '无字幕轨道 · 登录后可看 AI 字幕';
        return;
      }
      const opts = subtitleLangOptions(this.cc.tracks);
      if (!opts.length) return;
      const i = opts.findIndex((o) => o.lan === this.cc.lan);
      await this.onCcPickLang(opts[(i + 1) % opts.length].lan);
    },
    /* 播放中切换字幕开关/语言：重新拉轨道 + 字幕文件 */
    async reloadCc(myGen) {
      const s = this.play.session;
      if (!s || s.live) return;
      /* 用户手动重试要给它一次机会：先撤销上一次的判死，失败了会重新置回。 */
      this.cc.dead = false;
      this.cc.loading = true;
      const m = await ensureMixinResult(this.makeCtx(myGen));
      if (this.gen !== myGen) return;
      /* 3.5.16：player/v2 的字幕列表是灰度分桶的动态结果（实测同一 cid 连续 6 次
       * 出现 0 条 / A / 0 条 / B / C / 0 条四种互不相同的 AI 产物），单次请求
       * 既可能空、也可能只拿到「属于别的剪辑」的那版。所以这里取候选池。 */
      const info = await fetchPlayerV2Tracks(this.client, s.bvid, s.cid, {
        mixinKey: m.ok ? m.key : '',
        nowSec: () => Math.floor(Date.now() / 1000)
      });
      if (this.gen !== myGen) return;
      if (!info.ok) {
        this.cc.loading = false;
        this.cc.status = '字幕信息获取失败';
        logWarn('[cc] player/v2 fail: ' + info.message);
        return;
      }
      if (info.subtitles.length > 0 || !this.cc.tracks.length) {
        this.cc.tracks = info.subtitles;
      }
      /* 用户手动关开/切语言时同样走重试流程 —— 一次没捞到不该让用户再点一次。 */
      await this.pullCcUntilGood(myGen, info);
    },
    /* 3.5.16：候选池逐条试。
     * 上游对同一 cid 会同时挂几条互不对应的 AI 字幕产物（灰度分桶），
     * 只取首条时用户会看到「字幕和视频完全对不上」。判定不需要理解语义：
     * 用 subtitleFit() 比对「最后一条 cue / 视频时长」与首句起点，
     * 挑第一条对得上的；全都对不上时退回首条（不能让用户没字幕）。 */
    /* 【3.6.5】手上是否已经有**本稿**可用的字幕。所有「清理字幕」的分支都要先问它：
     * 上游 player/v2 的分桶是随机的（同一 cid 连续几次会 5 条 → 0 条 → 5 条），多轮
     * 重试里只要有一轮空手回来，无条件清空就会把已经正常的字幕抹掉 —— 这正是
     * 「拖完进度条字幕就不出现、必须关再开」的根因。 */
    ccHaveGoodCues() {
      const s = this.play.session;
      const cur = (s && s.cid) || 0;
      return this.cc.cues.length > 0 && cur > 0 && this.cc.cid === cur;
    },
    async loadCcCues(myGen, tracks) {
      const cands = rankSubtitleTracks(tracks, this.cc.lan);
      if (!cands.length) {
        /* 【3.6.5】已经有**本稿**可用字幕时，这一批「0 条轨道」只是上游分桶抖动
         * （真机日志：同一 cid 连续请求会 5 条 / 0 条 / 5 条地跳）。以前无条件清空，
         * 于是播到一半字幕突然消失、只能关再开触发重拉（m01791 症状②）。 */
        if (this.ccHaveGoodCues()) {
          logWarn('[cc] 本轮拿到 0 条轨道，保留已加载的 ' + this.cc.cues.length +
            ' cues（上游分桶抖动，不清空）');
          return true;
        }
        this.cc.cues = [];
        this.cc.cid = 0;
        if (this._ccFinalRound !== false) {
          this.cc.loading = false;
          this.cc.dead = true;
        }
        this.cc.status = this.hasLogin ? '该稿件暂无 CC 字幕' : '无字幕 · 登录后可看 AI 字幕';
        logWarn('[cc] 无轨道可用 tracks=' + ((tracks && tracks.length) || 0) +
          ' login=' + (this.hasLogin ? 1 : 0));
        await this.applyVideoGeometry('cc');
        return false;
      }
      const s0 = this.play.session;
      const durMs = s0 && s0.durationMs > 0 ? s0.durationMs : 0;
      /* 本支视频的 aid / cid：整条链都只认同一个，最后写进 cc.cid 作为归属凭证。 */
      const aidNum = (s0 && s0.aid) || 0;
      const myCid = (s0 && s0.cid) || 0;
      /* 请求序号：同一 gen 内可能有两路并发（initExtras 自动拉 +
       * 用户点字幕键触发的 reloadCc）。只有最后一发的落库。 */
      const myReq = ++this.cc.req;
      const limit = Math.min(cands.length, CC_TRY_MAX);
      this.cc.loading = true;
      let best = null;
      let bestFit = null;
      /* 【3.5.23】best 是否「判据合格」。只在同合格档内比 dev，
       * 避免为了一条覆盖率极好但内容无关的产物放弃合格的那条。 */
      let bestGood = false;
      let bestMatch = false;
      let lastErr = '';
      /* 候选**并发**下载再统一打分，取「末条结束时间/视频时长」离 1.0 最近的那条。
       * 依据：
       *   ① 必须打分而不是先到先得 —— 实测同一 cid 的三个候选 ratio 是
       *      0.78 / 1.56 / 4.19，先到的不一定是 0.78 那条；真机还见过
       *      2.42 / 3.22 / 1.00 三条并列，正确那条排在第三位。
       *   ② 必须并发 —— 串行 4 条要 3~4s，起播后字幕迟迟不出；
       *      并发实测 1s 出头就能全部拿到。
       * 只有「某条已经是完美匹配」时才可能省掉剩下的下载（见 GOOD 早退）。 */
      const tasks = [];
      for (let i = 0; i < limit; i++) tasks.push(fetchSubtitleCues(this.client, cands[i].url));
      const rs = await Promise.all(tasks);
      if (this.gen !== myGen || myReq !== this.cc.req) {
        /* 代次已变（用户又切了一集），或同一代次里已经有了更新的一发请求：
         * 直接走人，但 loading 只能在「自己仍是最新一发」时复位，否则会把
         * 后来者刚置的 true 打回 false（表现为「字幕加载中」闪一下就没了）。 */
        if (myReq === this.cc.req) this.cc.loading = false;
        return false;
      }
      for (let i = 0; i < rs.length; i++) {
        const t = cands[i];
        const r = rs[i];
        if (!r || !r.ok) {
          lastErr = (r && r.message) || '未知错误';
          logWarn('[cc] 候选 ' + (i + 1) + '/' + limit + ' 下载失败：' + lastErr);
          continue;
        }
        const urlMatch = subtitleUrlMatchesVideo(t.url, aidNum, myCid);
        const fit = subtitleFit(r.cues, durMs);
        /* 【3.5.23】第二判据：标题关键词命中率。
         * 覆盖率只能挡「长度不对」的产物，挡不住「长度刚好却完全无关」的
         * 上游错挂（真机见过 ratio 1.11 的美食视频挂在 AI 稿件上）。
         * 实测（title-only，7 支稿件）：正确产物 kw 0.25~0.857，
         * 错挂产物 <=0.143 —— 取 0.18 正好分开。 */
        const kwFit = subtitleKeywordFit(r.cues, (s0 && s0.title) || '');
        logWarn('[cc] 候选 ' + (i + 1) + '/' + limit + ' ' + t.lan + ' ' + r.count +
          ' cues 覆盖=' + fit.ratio.toFixed(2) + ' 偏差=' + fit.dev.toFixed(2) +
          ' kw=' + kwFit.kw.toFixed(3) + '(' + kwFit.hit + '/' + kwFit.keys + ')' +
          ' id=' + urlMatch + ' ' + fit.reason);
        /* kwFit.keys 太少时判据不可用（ok=false 但并非「不合格」），
         * 这种稿件一律放行，不能因为标题太短就把正确字幕丢掉。 */
        /* 【3.5.25】关键词判据分三档，而不是一刀切的硬否决。
         *
         * 起因是真机上一支 83 秒的鬼畜稿（BV1mUnm6qEbu《领域展开！谁是最强
         * 狙击手？》）：**正确字幕是 16 条、覆盖 0.97、偏差 0.02**，长度证据
         * 几乎完美；但标题是玩梗的（「领域展开」出自咒术回战，正文根本不会
         * 出现），9 个标题关键词只命中 1 个（「狙击」），kw=0.111。
         * 旧写法一刀切判它不合格，三轮重试全被拦下 —— 用户看到的就是
         * 「字幕键开着却没有字幕」。同一支稿子里真正错挂的产物覆盖是
         * 2.67 / 35.39 / 19.36，长度判据本来就挡得住。
         *
         * 但也不能只看长度：BV1tVnb6UEmv《耗时三年！打造最好用的远程串流
         * 软件》（661s）的候选池里**一份本片的都没有**，其中 267 条那条
         * 覆盖 0.92、偏差 0.08、kw=0.000 —— 偏差极小却完全是别人的字幕
         * （开头「这位尊敬的委员」）。所以「偏差小就放行」同样是错的。
         *
         * 三档规则：
         *   ① kw >= SUBTITLE_KW_MIN（0.18）           → 强证据，放行；
         *   ② 命中 >= 1 个关键词 **且** 偏差 <= GOOD    → 长度+弱关键词，放行；
         *   ③ 其余（一个关键词都不沾，或偏差偏大）      → 判不合格。
         * 关键词少于 SUBTITLE_KW_KEYS 时判据不可用，一律放行（标题太短不能
         * 拿来当证据）。
         *
         * 回放四支真实候选池：玩梗稿的正确字幕从「全部被拦」变成放行；
         * 全错挂的 BV1tVnb6UEmv 仍然一条都不放；污染稿 BV1VQsv6QEhV 漏网的
         * 214 条（偏差 0.14、仅命中 1 个）被拦下；Sora / Google 送中那两支
         * 的正确产物照常放行。 */
        const kwUsable = kwFit.keys >= SUBTITLE_KW_KEYS;
        /* 【3.6.1】规则②加一道**密度**门槛，修「字幕和视频完全不一样」。
         * 旧写法只看命中个数：命中 1 个 + 偏差小就放行。真机上被它放进来的正是
         * 长度几乎完美、只沾一个泛词的别人的字幕（kw=0.056(1/18) / 0.059(1/17)，
         * 开头是「魔镜魔镜」「哈喽各位小可爱」，与本片毫无关系）。
         * 现在改成「命中 >= 1 且 偏差 <= GOOD 且 命中率 >= SUBTITLE_KW_WEAK(0.09)」：
         * 该救的玩梗稿 1/9=0.111 仍然过，1/17、1/18 这种被拦下。
         * kwFit.ok（>= 0.18）本来就强于这道门，所以它只影响规则②。 */
        const kwBad = kwUsable && !kwFit.ok &&
          !(kwFit.hit > 0 && fit.dev <= SUBTITLE_FIT_GOOD && kwFit.kw >= SUBTITLE_KW_WEAK);
        /* 若 aisubtitle 路径本身携带当前视频 aid+cid 前缀（urlMatch === 'match'），
         * 或非 AI 的 UP 主人工字幕（t.ai === false 且未串片），归属已确定，
         * 不因日常对话/玩梗标题关键词没命中而被误杀；反之 urlMatch === 'mismatch'
         * 说明是上游分桶混进来的其他视频字幕，直接拦下。 */
        const urlOwned = urlMatch === 'match' || (urlMatch !== 'mismatch' && t.ai === false);
        const fitOk = fit.ok || (urlMatch === 'match' && fit.reason !== 'too-long' && fit.ratio <= SUBTITLE_FIT_MAX);
        const good = fitOk && (urlOwned || (urlMatch !== 'mismatch' && !kwBad));
        const isMatch = urlMatch === 'match';
        /* 【3.5.31】并列带宽：偏差差不到 SUBTITLE_DEV_TIE 就当两条一样准，
         * 此时保留**先到的**那条 —— 候选表已按用户偏好语言排过序。
         * 起因：同一 cid 的中文与英文产物 dev 常是 0.00 / 0.01，严格比大小
         * 会让「设置里选着中文」的用户看到英文（m02085 报的就是这个）。
         * 真正的错挂产物 dev 差 0.35~0.9，0.05 的带宽不会把它们放进来。 */
        if (!best || (good && !bestGood) ||
            (good === bestGood && isMatch && !bestMatch) ||
            (good === bestGood && isMatch === bestMatch && fit.dev < best.fit.dev - SUBTITLE_DEV_TIE)) {
          best = { t: t, r: r, fit: fit, kw: kwFit, good: good, urlMatch: urlMatch };
          bestGood = good;
          bestMatch = isMatch;
        }
      }
      if (this._ccFinalRound !== false) this.cc.loading = false;
      if (!best) {
        /* 【3.6.5】下载全失败（弱网常见）不该连累已经好用的那份字幕。 */
        if (this.ccHaveGoodCues()) {
          this.cc.loading = false;
          logWarn('[cc] 本轮一条都没下下来（' + (lastErr || '未知错误') + '），保留已加载的 ' +
            this.cc.cues.length + ' cues');
          return true;
        }
        this.cc.cues = [];
        this.cc.cid = 0;
        this.cc.status = '字幕下载失败：' + (lastErr || '未知错误');
        logWarn('[cc] ' + this.cc.status);
        await this.applyVideoGeometry('cc');
        return false;
      }
      /* 【3.5.22】候选全都不合格时不要硬塞。
       * 实测 BV1VQsv6QEhV：上游给同一 cid 挂了 20 份互不相关的 AI 产物
       * （蚂蝗/唐僧/刘三少…），最好的那条 dev 也 > SUBTITLE_FIT_TOL。
       * 与其显示一句完全无关的话，不如明确告诉用户「这首没字幕」。 */
      if (!best.good) {
        /* 【3.6.5】候选池是随机的：这一轮全是「属于别的片子」的产物，不代表上一轮
         * 已经落库的那份也不合格。真机 13:44:06 就是这样在第 2 轮 loaded 43 cues、
         * 2 秒后被第 3 轮的空手结果覆盖成 0，字幕整段消失。 */
        if (this.ccHaveGoodCues()) {
          this.cc.loading = false;
          logWarn('[cc] 本轮候选全部不合格 best=' + best.t.lan + ' ' + best.r.count +
            ' cues 偏差=' + best.fit.dev.toFixed(2) + '，保留已加载的 ' +
            this.cc.cues.length + ' cues');
          return true;
        }
        this.cc.lanDoc = '';
        this.cc.cid = myCid;
        this.cc.cues = [];
        /* 3.6.2：候选池全部不合格 = 本稿没有能用的字幕，收键（仅在最后一轮置 dead，避免重试途中闪烁消失）。 */
        if (this._ccFinalRound !== false) this.cc.dead = true;
        this.cc.status = '该稿件暂无可用 CC 字幕（上游字幕与视频不符）';
        logWarn('[cc] 候选全部不合格 best=' + best.t.lan + ' ' + best.r.count +
          ' cues 覆盖=' + best.fit.ratio.toFixed(2) + ' 偏差=' + best.fit.dev.toFixed(2) +
          ' kw=' + best.kw.kw.toFixed(3) + '(' + best.kw.hit + '/' + best.kw.keys + ')' +
          ' id=' + best.urlMatch + ' -> 不出字幕');
        await this.applyVideoGeometry('cc');
        return false;
      }
      this.cc.loading = false;
      this.cc.dead = false;
      this._ccFinalRound = true;
      this.cc.lanDoc = best.t.lanDoc;
      this.cc.cid = myCid;
      this.cc.cues = best.r.cues;
      bestFit = best.fit;
      /* 【3.6.5】cues 是并发下载完才落库的（实测 1s 出头，弱网更久）。落库这一刻把
       * 字幕钟重新对到当前播放位置：否则它还在按「下载开始前」那个锚点外推，
       * 首句一出来就是错位的。 */
      {
        const ccpNow = Math.max(0, Math.floor(this.play.positionMs || 0));
        this._ccAnchor = {
          pos: ccpNow,
          at: Date.now(),
          frozen: this.play.state !== 'playing' || this._seekNoteAt > 0
        };
        this.cc.posMs = ccpNow;
      }
      /* 走到这里 best.good 已为 true（覆盖率与关键词双合格），但覆盖度仍可能
       * 只是「勉强落在容差内」（dev 到 0.30）。这种仍要给可见提示，
       * 别让用户以为字幕一定对得上。 */
      this.cc.status = bestFit && bestFit.dev > SUBTITLE_FIT_GOOD
        ? '字幕可能与本视频不完全对应' : '';
      /* SUBTITLE_FIT_GOOD 只用来区分「几乎完美」与「勉强对得上」，两者都不再重试；
       * 留这个判据是为了让日志能一眼看出这次是不是真的找准了。 */
      const perfect = bestFit && bestFit.ok && bestFit.dev <= SUBTITLE_FIT_GOOD;
      const c0 = best.r.cues[0] || null;
      logWarn('[cc] loaded ' + best.r.count + ' cues lang=' + best.t.lan +
        ' host=' + (best.r.host || '?') + ' fit=' + (bestFit ? bestFit.reason : '?') +
        ' kw=' + best.kw.kw.toFixed(3) + '(' + best.kw.hit + '/' + best.kw.keys + ')' +
        (perfect ? ' (perfect)' : '') +
        ' first=' + (c0 ? (c0.fromMs + '-' + c0.toMs + 'ms ' + c0.text.slice(0, 12)) : 'none'));
      await this.applyVideoGeometry('cc');
      /* 【3.5.24】返回「这一轮到底有没有真的拿到字幕」：
       * 调用方（pullCcUntilGood）靠它决定要不要换池子重试。
       * 注意不能只看 cues.length —— 上面几处失败分支也会写 cues=[]，
       * 只有走到这里才代表选中的这条已通过覆盖率 + 关键词双判据。 */
      return true;
    },
    /* 【3.5.24】「拉字幕」这件事的整体流程：最多 CC_ROUND_MAX 轮，
     * 每轮 = 抓一批候选池 → 逐条下载打分 → 双判据筛。
     * 首轮直接复用调用方已经拿到的 player/v2 结果（省一次往返）；
     * 后续轮次重新抓池子 —— 池子是随机的，换一个池子往往就有了。
     *
     * 返回 true 表示字幕已落库；false 表示所有轮次都没捞到合格产物，
     * 此时 this.cc.status 里有一句给用户看的原因。
     */
    async pullCcUntilGood(myGen, firstInfo) {
      const s = this.play.session;
      /* 【3.6.2】不再要求 cc.on —— 起播时就要判一次「这支片子有没有能用的字幕」，
       * 否则键一直画着，用户点下去才发现全是别片子的 AI 产物（用户 m05228）。 */
      if (!s || s.live) return false;
      /* 【3.6.5】同一支视频上可能同时跑着两条链（initExtras 起播自动拉 +
       * onCcToggle→reloadCc 手动重拉）。旧实现各自独立跑满 3 轮，真机日志里能看到
       * 「第 1/3 轮」与「第 2/3 轮」并发穿插，最后回来的那条把已好的 cues 清掉。
       * 现在用递增令牌：只有最后发起的那条链有权落库，旧的立刻退出。 */
      const myChain = ++this.cc.chain;
      this.cc.loading = true;
      let info = firstInfo;
      for (let round = 1; round <= CC_ROUND_MAX; round++) {
        if (this.gen !== myGen || myChain !== this.cc.chain) {
          this._ccFinalRound = true;
          return false;
        }
        this._ccFinalRound = round >= CC_ROUND_MAX;
        if (info && info.ok) {
          if (info.subtitles.length > 0 || !this.cc.tracks.length) {
            this.cc.tracks = info.subtitles;
          }
          if (await this.loadCcCues(myGen, info.subtitles)) return true;
        } else {
          logWarn('[cc] 第 ' + round + ' 轮 player/v2 失败: ' +
            ((info && info.message) || '未知'));
        }
        if (round >= CC_ROUND_MAX) break;
        if (this.gen !== myGen || myChain !== this.cc.chain) {
          this._ccFinalRound = true;
          return false;
        }
        logWarn('[cc] 第 ' + round + '/' + CC_ROUND_MAX + ' 轮没捞到合格字幕，换池子重试');
        await this.sleep(CC_ROUND_GAP_MS * round);
        if (this.gen !== myGen || myChain !== this.cc.chain) {
          this._ccFinalRound = true;
          return false;
        }
        let mixinKey = '';
        try {
          const m = await ensureMixinResult(this.makeCtx(myGen));
          if (m.ok) mixinKey = m.key;
        } catch (e) { /* WBI 只用于回退，拿不到就直连 */ }
        if (this.gen !== myGen || myChain !== this.cc.chain) {
          this._ccFinalRound = true;
          return false;
        }
        try {
          info = await fetchPlayerV2Tracks(this.client, s.bvid, s.cid, {
            mixinKey: mixinKey,
            nowSec: () => Math.floor(Date.now() / 1000),
            tries: CC_RETRY_TRIES
          });
        } catch (e) {
          logWarn('[cc] 重试 player/v2 异常: ' + ((e && e.message) || e));
          info = { ok: false, message: (e && e.message) || '请求异常' };
        }
      }
      this._ccFinalRound = true;
      if (this.gen === myGen && myChain === this.cc.chain) {
        this.cc.loading = false;
        if (!this.ccHaveGoodCues()) this.cc.dead = true;
      }
      return false;
    },
    /* 上下让位量（逻辑像素）+ 全屏标记。native 的 render-rectangle 与 falcon
     * 挖洞同源；全屏标记让 play_session 把信箱盒子的 x/width 也换成整个视口
     * （页面是唯一知道左右列是否让位的地方）。 */
    bandPx() {
      const b = this.bands;
      /* 【第二十八轮】full 恒 false：全屏退回纯 UI 换装，不动视频几何。
       * 第二十六轮的整屏 cover 在真机上并没有生效（截图里画面仍在中列），
       * 却引入了重开流的黑屏与失败风险；左右黑区域用户也明确说不用管。
       * cc 与 bar 分开报：控制条浮在画面上、不占矩形，组合逻辑在 play_session。 */
      return { top: b.top, bottom: b.cc, bar: b.bar, full: this.ui.side === true };
    },
    /* 控件显隐：只改状态 + 热更新矩形，不重取流。暂停/播完由 chromeForState 强制显示。 */
    setChrome(v) {
      const next = !!v;
      if (this.mode !== 'play') return;
      if (this.ui.chrome === next) return;
      this.ui.chrome = next;
      /* 控件被点出来后静默 5s 自动收起；点画面任意位置切换（onVideoTap）。 */
      if (next) this.scheduleAutoHide();
      else this.clearAutoHide();
    },
    /* 沉浸态（用户 m20514 第 2 条）：点画面把左右两列换成纯黑占位，再点一次变回来。
     *
     * 为什么要改矩形而不是只删 DOM：16:9 在 960x266 上永远是「高度受限」，
     * 画面尺寸一个像素都不会变，只会因为字幕盒子从中列变成整屏而平移 30 物理像素。
     * 这种「尺寸不变、只平移」的 SET_RECT 在 native 走 overlay 快路径
     * （session.c 的 size_same 分支），毫秒级、不重建管线、不黑屏。
     *
     * 不能只把左右列 v-if 关掉：falcon 不主动清屏，透明空旧像素会残留（第二十六轮事故），
     * 所以模板里的占位是不透明黑的 .pside-fill。 */
    setSide(next) {
      if (this.mode !== 'play') return;
      const on = !!next;
      if (this.ui.side === on) return;
      this.ui.side = on;
      if (!on) {
        /* 退出全屏恢复正常播放：清除放大与平移偏移，中列恢复默认居中 */
        this.videoScale = 1;
        this.videoPanX = 0;
        this.videoPanY = 0;
        this.clearPinchState();
      }
      /* 全屏切换：进入全屏时收起弹出进度条，点击画面再弹出 */
      this.ui.chrome = false;
      this.applyVideoGeometry(on ? 'side-on' : 'side-off');
      this.clearAutoHide();
      if (this._dmLaneState) resetDmLaneState(this._dmLaneState);
      this._dmLastTickKey = '';
      if (this.play.useWayland && this.dm.mode !== 'off') this.tickUiDm();
      logWarn('[chrome] side=' + on);
    },
    /* 顶栏左侧按钮：全屏态 = 退出全屏（这时候没有左列返回键，别让用户一点就
     * 连视频一起关掉）；普通态 = 离开播放页。 */
    onTopBack() {
      /* 沉浸态没有左列返回键（整列是黑的），所以顶栏这颗先退沉浸，
       * 免得用户一点就把视频一起关掉。 */
      if (this.ui.side) {
        this.setSide(false);
        return;
      }
      this.onIbarBack();
    },
    /* "静默 5s 自动收起控件"的计时。计不计时由 canAutoHide 判（纯函数、可单测）：
     * 控件展开 + 真的在播 + 没有拖动/互动题面时才跑。
     *
     * 【3.5.10】普通态也收起（用户要求「5 秒没操作就隐藏，点击播放区重新显示」）。
     * 收起不改变视频几何（applyVideoGeometry 对 chrome-show/hide 一律跳过），
     * 不会有「画面自己变大」的观感突变。点画面 → onVideoTap → setChrome(true)。 */
    scheduleAutoHide() {
      this.clearAutoHide();
      if (!canAutoHide(this.play.state, {
        full: false,
        chrome: this.ui.chrome,
        busy: this.seekDragMs != null || this.interact.visible === true
      })) return;
      const t = setTimeout(() => {
        this._hideT = 0;
        this._timers.delete(t);
        if (this.play.state === 'playing' && this.ui.chrome) this.setChrome(false);
      }, AUTO_HIDE_MS);
      this._hideT = t;
      this._timers.add(t);
    },
    clearAutoHide() {
      if (!this._hideT) return;
      clearTimeout(this._hideT);
      this._timers.delete(this._hideT);
      this._hideT = 0;
    },
    /* 当前布局下应该下发给 native 的**物理矩形**（唯一出口）。
     *
     * 两处必须逐像素同源：页面 DOM（bands）与这里。任何一处自己算，
     * 切 P / 开关字幕就会各走各的，画面和挖洞区错开。 */
    async buildVideoRect(sessionOverride) {
      const s = sessionOverride || this.play.session;
      if (!s || this.mode !== 'play') return null;
      const p = await ensureProfile();
      if (s.portrait === true) {
        const areaPt = this.ui.side === true
          ? { x: 0, y: 0, width: p.logical.width, height: p.logical.height }
          : {
            x: p.portraitVideoArea.x,
            y: p.portraitVideoArea.y,
            width: p.portraitVideoArea.width,
            height: p.portraitVideoArea.height
          };
        const fitPt = playVideoRectsFor(s.width || 720, s.height || 1280, p, false, areaPt, true);
        const panPt = panToPhysical(this.videoPanX, this.videoPanY, p.transpose);
        const boxPt = scaleVideoBox(fitPt.physical, this.videoScale, {
          full: this.ui.side === true,
          panX: panPt.x,
          panY: panPt.y
        });
        return { physical: boxPt, cropX: 0, cropY: 0, view: this.buildZoomViewRect(areaPt, p) };
      }
      const b = this.bands;
      /* 【第二十八轮】普通态只有一种盒子：中列宽 × 中列总高。
       * 沉浸态（ui.side）只把这张盒子换成整屏，尺寸不变 —— 几何恒定
       * 是这台机器不出「变扁 / 绿幕 / 错位」的唯一可靠办法。 */
      const colH = (p.layout.play.videoH || 0) + (p.layout.play.seekH || 0);
      /* 沉浸态（ui.side）：字幕盒子从「中列」换成「整个视口」。
       * 16:9 在 960x266 上永远高度受限，所以尺寸不变，只是居中位置随之平移
       * （native 走 overlay 快路径，不重建、不黑屏）。这一段必须与
       * play_session.openVideo 里的 areaBox 逐像素同源。 */
      const area = this.ui.side === true
        ? { x: 0, y: 0, width: p.logical.width, height: colH }
        : {
          x: p.videoArea.x,
          y: p.videoArea.y,
          width: p.videoArea.width,
          height: colH
        };
      /* 【第二十五轮：绿幕修复】矩形必须 fit 到画面本身，不能是外框。
       *
       * 上一轮用「矩形=外框 + videoscale add-borders=true」做覆盖，真机上
       * 竖屏视频左右出现大片绿幕：add-borders 补的边是 YUV 全 0（= 绿），
       * 不是黑。横屏 16:9 只补 11px，看不出来；竖屏要补 150px，整片绿。
       *
       * 现在改成：矩形 = 画面（fit 到 中列全高 的框），信箱黑由 **UI 层** 提供
       * （hole 之外的 fb 黑 / 两侧 UI 像素）。plane 只覆盖画面，没有边可补，
       * 也就不会有绿幕。控制条那 32px 仍然浮在画面上（bandBox 不扣 bar）：
       * 画面底部落在控制条区域内，被半透明条盖住。 */
      /* 【3.5.10】底部让位量与起播路径（play_session 的 reserveBottom）**同源**：
       * 都调 play_chrome.videoReserve()。以前这里写死 bar:0，X6 上算出的矩形比
       * 起播高 48 物理像素 —— 起播时画面在控制条上方，一旦字幕开关触发这次重算，
       * 画面就掉到控制条底下去，用户看到「有时覆盖、有时不覆盖」。 */
      const box0 = bandBox(area, { top: b.top, cc: videoReserve(b, p.barOverlay), bar: 0 });
      const fit = playVideoRectsFor(s.width || 640, s.height || 360, p, s.live === true, box0);
      const isFull = this.ui.side === true;
      const pan = panToPhysical(this.videoPanX, this.videoPanY, p.transpose);
      const box = scaleVideoBox(fit.physical, this.videoScale, {
        full: isFull,
        panX: pan.x,
        panY: pan.y
      });
      return { physical: box, cropX: 0, cropY: 0, view: this.buildZoomViewRect(area, p) };
    },
    buildZoomViewRect(area, p) {
      const r = logicalRectToPhysicalRect(area, p.logical, p.physical, p.direction);
      const y = Math.round(r.y) + Math.round(p.rowOffset || 0);
      return {
        x: Math.round(r.x) & ~1,
        y: y & ~1,
        width: Math.max(2, Math.round(r.width) & ~1),
        height: Math.max(2, Math.round(r.height) & ~1)
      };
    },
    async syncZoomView(view) {
      if (!view || this._zoomViewUnsupported) return;
      const key = view.x + ',' + view.y + ',' + view.width + ',' + view.height;
      if (key === this._zoomViewKey) return;
      try {
        const res = await player.setVideoZoomView(view.x, view.y, view.width, view.height);
        if (res && res.ok === false) {
          if (res.code === 'PLAYER_UNSUPPORTED') this._zoomViewUnsupported = true;
          return;
        }
        this._zoomViewKey = key;
      } catch (e) {
        logWarn('[zoom] setZoomView 异常: ' + ((e && e.message) || e));
      }
    },
    /* 字幕带出现/消失时把新的物理矩形热更新给 kmssink（不再用于全屏）。
     * → true = 样式已下发（或本来就不该下发）；false = native 明确拒绝。 */
    async applyVideoGeometry(reason) {
      const s = this.play.session;
      if (!s || this.mode !== 'play') return true;
      /* 【3.5.6 第十轮】只有「真的换了盒子」才允许换矩形（现在是字幕开关 +
       * 沉浸态进/出两个原因）。
       *
       * 其它所有原因（chrome-show / chrome-hide / cc / interact / deferred）
       * 一律 **不下发 setVideoRect**。原因不是效率，是正确性：X7 Pro 起播时
       * 插了 `videoscale ! video/x-raw,width=<rect.w>,height=<rect.h>`，输出 caps
       * 按起播矩形定死；播放中改 render-rectangle，kmssink 只会拿旧尺寸 buffer
       * 去贴新矩形 —— 真机照片里「点一下隐藏进度条，画面变宽却被推到下半屏、
       * 底部被裁」就是这么来的。控件显隐/字幕开关现在都由 DOM 纯黑占位完成，
       * 几何恒定，一行 native 调用都不需要。
       *
       * 例外只给「改尺寸」的动作（字幕带 18px、以及将来的其它分段变化）：
       * native 收到 SET_RECT 后不走即时改平面，而是更新 g_w.rect 并投递一次
       * 原地 seek —— build_pipeline 会用新矩形重算 caps 并重建平面
       * （见 session.c 的 PB2_CMD_SET_RECT）。
       *
       * 沉浸态是**另一类**例外：盒子从中列换成整屏，但 16:9 在这块屏上永远
       * 高度受限，尺寸一个像素不变，只有 y 平移 30。native 会认成 size_same，
       * 直接走 GstVideoOverlay 快路径，不重建、不黑屏。 */
      const tag = reason || '';
      /* 【3.5.13】允许改几何的只有两个原因：
       *   · cc        —— 字幕带占/让 18px，是真的动视频洞；
       *   · side-on/off —— 沉浸态，只平移不改尺寸（见上）。
       * 其它 reason（chrome-show / chrome-hide / interact / deferred）一律跳过，
       * 连日志都省了，避免每次点画面刷一行。 */
      const isCc = tag === 'cc';
      /* 沉浸态的进/出是唯一另一个允许改矩形的动作：只平移不改尺寸，
       * native 会走 size_same 分支直接 overlay，不重建管线。 */
      const isSide = tag === 'side-on' || tag === 'side-off';
      const isZoom = tag === 'zoom';
      if (isCc || isSide) {
        if (this.videoScale !== 1 || this.videoPanX !== 0 || this.videoPanY !== 0) {
          this.videoScale = 1;
          this.videoPanX = 0;
          this.videoPanY = 0;
        }
        this.clearPinchState();
      }
      if (!isCc && !isSide && !isZoom) {
        logWarn('[chrome] 几何恒定，跳过 setVideoRect (' + tag + ')');
        return true;
      }
      /* 只有真的在出画面时才改矩形：取流中（session 还是占位对象）下发 setRect
       * 没有意义，只会在日志里刷一行"不支持"。这时候记一个脏标记，
       * 起播后由轮询的 playing 分支补一次（见 _rectDirty）。 */
      if (this.play.state !== 'playing' && this.play.state !== 'paused') {
        this._rectDirty = true;
        this._rectPendingReason = tag;
        return true;
      }
      const r = await this.buildVideoRect();
      if (!r) return true;
      await this.syncZoomView(r.view);
      s.rectPhysical = r.physical;
      /* 【同一个矩形不重复下发】kmssink 的 render-rectangle 是 write-only 属性，
       * 只在 reconfigure（分配 plane）那一刻被读；暂停态每次下发还要额外把管线
       * 脉冲 200ms PLAYING。所以：
       *   · 重复写同一个值纯属浪费（暂停态还掉帧）；
       *   · 更要命的是**连点**：收起→展开的最终几何和原来一模一样，但两次
       *     setRect 背靠背到达时，第二次可能写在一个"正在 configure"的属性上，
       *     平面就停在中间态 —— 真机反馈「点两下屏幕后视频跑到下方 / 只露半截」
       *     正是这么来的。这里用上一次**成功下发**的物理矩形做短路，点两下等于
       *     一次都不碰 native。 */
      const key = r.physical.x + ',' + r.physical.y + ',' + r.physical.width + ',' + r.physical.height;
      if (!isZoom && key === this._rectKey) {
        logWarn('[chrome] rect 未变，跳过下发 (' + key + ') ' + (reason || ''));
        return true;
      }
      try {
        const prof = await ensureProfile();
        const activeSwScale = (prof && prof.swScale) || (s && s.openArgs && s.openArgs.swScale) || 0;
        const zoomCmd = isZoom && !!(activeSwScale || this.play.useWayland);
        const send = zoomCmd ? player.setVideoZoom : player.setVideoRect;
        let res = await send(r.physical.x, r.physical.y, r.physical.width, r.physical.height);
        if (zoomCmd && res && res.ok === false && res.code === 'PLAYER_UNSUPPORTED') {
          res = await player.setVideoRect(
            r.physical.x, r.physical.y, r.physical.width, r.physical.height);
        }
        if (res && res.ok === false) {
          logWarn('[chrome] ' + (zoomCmd ? 'setVideoZoom' : 'setVideoRect') +
            ' 不支持: ' + (res.code || '') + ' (' + (reason || '') + ')');
          return false;
        }
        if (isZoom) {
          this._rectKey = '';
        } else {
          this._rectKey = key; // 只有成功才记账，失败还能重试
        }
        logWarn('[chrome] rect ' + key + ' (' + (reason || '') + ')');
        return true;
      } catch (e) {
        logWarn('[chrome] 几何下发异常: ' + ((e && e.message) || e));
        return false;
      }
    },
    /* ==================== 退后台 / 回前台（第二十三轮重做） ====================
     *
     * 【为什么不再"藏成 1x1 再恢复"】
     * 上一版 onHide 时 setVideoRect(0,0,1,1)、onShow 时再 setVideoRect 回正常
     * 矩形。两次都是**运行期改矩形**：X7 的管线里有
     * `videoscale ! video/x-raw,width=<rect>,height=<rect>`，改矩形只能靠 native
     * 投递一次原地 seek 重建管线去追新 caps；追不上就出现真机照片里的
     * 「下拉状态栏 → 随便开个界面 → 退回视频，画面变扁」。
     *
     * 【现在】退后台就直接把会话关掉 —— 这本来就是用户最初的要求
     * （「检测到下滑状态栏时关闭视频」）。回前台用 openArgs + 当前矩形重新起
     * 一路，caps 与矩形从第一帧就一致，不存在"追不上"的中间态，也就不可能变形。
     *
     * 代价：回前台有一次 ~0.5~1s 的起播（黑屏）。换来的是**任何一次前后台
     * 切换都不会改变画面比例**。
     *
     * 不关闭会话的情况：直播（没有"停在某一帧"的语义，且 live rebuild 要 1s+
     * 还会换 CDN），以及还没有 openArgs 的取流中会话。
     */
    async syncCloudHistory(progressSec, opts) {
      const o = opts || {};
      const s = o.session || this.play.session;
      if (!s || s.live || !(s.aid > 0) || !(s.cid > 0) || !this.hasLogin) return;
      const csrf = await this.csrfToken();
      if (!csrf) return;
      const key = s.aid + ':' + s.cid;
      const sec = o.finished === true ? -1 : Math.max(0, Math.floor(Number(progressSec) || 0));
      if (!o.force && key === this._histReportKey && sec === this._histReportSec) return;
      this._histReportAt = Date.now();
      this._histReportKey = key;
      this._histReportSec = sec;
      const r = await reportHistory(this.client, { aid: s.aid, cid: s.cid, progress: sec, csrf: csrf });
      if (r && r.ok) {
        this._histNeedRefresh = true;
        if (this._mySpaceCache) delete this._mySpaceCache.history;
        logWarn('[bili] cloud history synced aid=' + s.aid + ' cid=' + s.cid + ' sec=' + sec);
      } else {
        logWarn('[bili] cloud history sync fail aid=' + s.aid + ' msg=' + (r && r.message));
      }
    },
    syncCurrentPlaybackHistory(opts) {
      const s = this.play && this.play.session;
      if (!s || s.live || !(s.aid > 0) || !(s.cid > 0)) return;
      const finished = this.play.state === 'ended';
      const sec = Math.max(0, Math.floor((this.play.positionMs || 0) / 1000));
      return this.syncCloudHistory(sec, Object.assign({ session: s, finished: finished }, opts || {}));
    },
    async enterScreenOffAudioMode(where, opts) {
      const s = this.play.session;
      if (!s || this.mode !== 'play' || !s.openArgs) return false;
      const force = !!(opts && opts.force);
      const myGen = this.gen;
      const run = async () => {
        if (this.gen !== myGen || this.mode !== 'play') return false;
        if (!force && !this.shouldKeepAudioInBg) return false;
        if (this.play.audioOnly) return true;
        if (!force && !this._bgAudioHidden && !this._lastScreenOff && !(this.play && this.play.listenMode)) return false;
        if (this.play.state !== 'playing' && this.play.state !== 'loading' && this.play.state !== 'paused') return false;
        const pos = Math.max(0, Math.floor(this.play.positionMs || 0));
        const wasPaused = this.play.state === 'paused';
        const rectPhys = s.rectPhysical || { x: 0, y: 0, width: 16, height: 16 };
        this._bgClosed = false;
        this._seekNoteAt = 0;
        this._noFrameAt = 0;
        this.play.audioOnly = true;
        this.play.note = this.play.listenMode ? '' : '息屏音频播放中';
        this.stopKeepScreen('screenOffAudio:' + where);
        this.stopPoll();
        logWarn('[bili] 切为纯音频重开（' + where + '）@' + pos + 'ms');
        const r = await reopenSession(this.makeCtx(myGen), s, pos, rectPhys, { audioOnly: true });
        if (this.gen !== myGen) return false;
        if (!r.ok) {
          this.play.audioOnly = false;
          this.play.note = '切音频失败：' + (r.message || '未知');
          logWarn('[bili] enterScreenOffAudioMode fail: ' + (r.message || ''));
          return false;
        }
        this.play.state = wasPaused ? 'paused' : 'playing';
        this.play.positionMs = pos;
        this.play.frames = 0;
        this.play.note = this.play.listenMode ? '' : '息屏音频播放中';
        if (wasPaused) {
          try { await togglePlay(this.makeCtx(myGen), true); } catch (e) {}
        }
        if (this.gen !== myGen) return false;
        this.startPoll(myGen);
        return true;
      };
      const prev = this._audioSwitchTask || Promise.resolve();
      const task = prev.then(run, run);
      this._audioSwitchTask = task;
      this._audioSwitchBusy = true;
      try {
        return await task;
      } finally {
        if (this._audioSwitchTask === task) this._audioSwitchBusy = false;
      }
    },
    async exitScreenOffAudioMode(where) {
      const s = this.play.session;
      const myGen = this.gen;
      const run = async () => {
        if (this.gen !== myGen || this.mode !== 'play') return false;
        if (!this.play.audioOnly) return true;
        if (!s || !s.openArgs) {
          this.play.audioOnly = false;
          return false;
        }
        const pos = Math.max(0, Math.floor(this.play.positionMs || 0));
        const wasPaused = this.play.state === 'paused';
        this.stopPoll();
        const rect = await this.buildVideoRect();
        if (this.gen !== myGen) return false;
        const phys = (rect && rect.physical) || s.rectPhysical;
        if (!phys) {
          this.play.audioOnly = false;
          this.play.note = '亮屏后无法恢复画面，请重新打开视频';
          return false;
        }
        logWarn('[bili] 亮屏回前台 → 恢复音视频重开（' + where + '）@' + pos + 'ms');
        const r = await reopenSession(this.makeCtx(myGen), s, pos, phys);
        if (this.gen !== myGen) return false;
        this.play.audioOnly = false;
        if (!r.ok) {
          this.play.note = '恢复视频失败：' + (r.message || '未知');
          logWarn('[bili] exitScreenOffAudioMode fail: ' + (r.message || ''));
          return false;
        }
        this.play.state = wasPaused ? 'paused' : 'playing';
        this.play.positionMs = pos;
        this.play.frames = 0;
        this.play.note = '';
        this._rectDirty = false;
        this._lastGoodPos = pos;
        this._ccAnchor = { pos: pos, at: Date.now(), frozen: true };
        this.cc.posMs = pos;
        if (wasPaused) {
          try { await togglePlay(this.makeCtx(myGen), true); } catch (e) {}
        }
        if (this.gen !== myGen) return false;
        if (this.dm.on) this.dm.native = -1;
        this.startKeepScreen();
        this.startPoll(myGen);
        return true;
      };
      const prev = this._audioSwitchTask || Promise.resolve();
      const task = prev.then(run, run);
      this._audioSwitchTask = task;
      this._audioSwitchBusy = true;
      try {
        return await task;
      } finally {
        if (this._audioSwitchTask === task) this._audioSwitchBusy = false;
      }
    },
    hideForBackground(where) {
      const s = this.play.session;
      if (!s || this.mode !== 'play' || s.live) return null;
      if (!s.openArgs) return null; /* 取流中：会话还不完整，常规 closeSession 会处理 */
      if (this._bgClosed) return this._bgTask;
      this._bgPosMs = Math.max(0, Math.floor(this.play.positionMs || 0));
      this._bgWasPaused = this.play.state === 'paused';
      /* **同步**置位：onShow 可能在 closeSession 还没跑完时就到来，
       * 只看"关闭已完成"会让它掉进 resume 分支（那时会话正在拆，必然失败）。 */
      this._bgClosed = true;
      this.dm.native = -1; /* 会话要拆了，native 侧的 dm_mode 会归零 */
      /* 停轮询：后台读 status 只会刷日志，还会让看门狗误判"画面卡死"去自愈 seek。 */
      this.stopPoll();
      const myGen = this.gen;
      logWarn('[chrome] 退后台 → 关闭会话（' + where + '）pos=' + this._bgPosMs +
        (this._bgWasPaused ? ' paused' : ''));
      /* 不 await：onHide 是同步生命周期，await 会拖住系统 */
      this._bgTask = Promise.resolve()
        .then(() => closeSession(this.makeCtx(myGen)))
        .then(
          (r) => r,
          (e) => logWarn('[chrome] 退后台关闭会话异常: ' + ((e && e.message) || e))
        );
      this.syncCloudHistory(Math.floor(this._bgPosMs / 1000), { session: s });
      return this._bgTask;
    },
    /* 回前台：用当前矩形重开一路（与全屏切换共用 reopenSession，单一入口）。 */
    async reopenForForeground(where) {
      if (!this._bgClosed) return;
      const s = this.play.session;
      if (!s || this.mode !== 'play' || !s.openArgs) {
        this._bgClosed = false;
        return;
      }
      const myGen = this.gen;
      /* 等关闭任务真正落地：native 的 OPEN 是先 teardown 再建，
       * 上一个会话没拆完就 OPEN 会撞 PLAYER_ALREADY_RUNNING。 */
      if (this._bgTask) {
        try { await this._bgTask; } catch (e) { /* 已在 hideForBackground 里记过 */ }
        this._bgTask = null;
      }
      if (this.gen !== myGen || !this._bgClosed) return;
      this._bgClosed = false;
      const rect = await this.buildVideoRect();
      if (this.gen !== myGen) return;
      if (!rect || !rect.physical) {
        this.play.note = '回到前台后无法恢复画面，请重新打开视频';
        return;
      }
      const pos = this._bgPosMs || 0;
      const label = rect.physical.x + ',' + rect.physical.y + ',' +
        rect.physical.width + ',' + rect.physical.height;
      logWarn('[chrome] 回前台 → 重开（' + where + '）@' + pos + 'ms rect=' + label);
      const r = await reopenSession(this.makeCtx(myGen), s, pos, rect.physical);
      if (this.gen !== myGen) return;
      if (!r.ok) {
        logWarn('[chrome] 回前台重开失败: ' + (r.message || '') + ' → 等用户重开');
        this.play.state = 'error';
        this.play.note = '回到前台后恢复失败：' + (r.message || '未知原因');
        return;
      }
      this._rectKey = label;
      s.rectPhysical = rect.physical;
      this.play.state = this._bgWasPaused ? 'paused' : 'playing';
      this.play.note = '';
      if (this._bgWasPaused) {
        const p = await togglePlay(this.makeCtx(myGen), true);
        if (this.gen !== myGen) return;
        if (p && p.ok) this.play.state = 'paused';
      }
      this.startPoll(myGen);
      /* 【3.5.27】会话是新建的，native 的弹幕表与 dm_mode 都在 teardown 时
       * 被清空了；标脏让 250ms 钟的心跳补推模式、并把本地这批重新喂进去
       * （不重新下载）。 */
      this.dm.fed = false;
      this.dm.native = -1;
      logWarn('[chrome] 回前台重开完成 out=' + r.outWidth + 'x' + r.outHeight +
        ' state=' + this.play.state);
    },
    async initExtras(myGen, item) {
      const s = this.play.session;
      if (!s) return;
      if (s.live) {
        if (this.dm.mode !== 'off') this.startLiveDm(myGen);
        return;
      }
      /* 弹幕与 player/v2 无关（seg.so 是独立接口、不查登录态），所以放在
       * 最早的位置起步：即使字幕/互动信息拿不到，弹幕也该照常工作。
       * 先把模式推给 native（可能还是 off → native 一个像素都不碰），
       * 再按当前播放位置拉第一片。 */
      await this.applyDmMode();
      if (this.gen !== myGen) return;
      if (this.dm.mode !== 'off') {
        this.loadDmSegment(myGen, segmentIndexAt(this.play.positionMs || 0)).then(
          () => {},
          () => {}
        );
      }
      let mixinKey = '';
      try {
        const m = await ensureMixinResult(this.makeCtx(myGen));
        if (m.ok) mixinKey = m.key;
      } catch (e) { /* WBI 只用于回退，拿不到就直连 */ }
      if (this.gen !== myGen) return;
      const info = await fetchPlayerV2Tracks(this.client, s.bvid, s.cid, {
        mixinKey: mixinKey,
        nowSec: () => Math.floor(Date.now() / 1000)
      });
      if (this.gen !== myGen) return;
      /* 【3.5.24】首轮 player/v2 就失败（风控 / 网络抖）时，
       * 旧代码直接 return，字幕一律没机会 —— 而字幕键显示的是用户偏好 cc.on，
       * 于是又出现「开着却没有」。先让重试流程把池子再抓几轮，再决定要不要报错。 */
      if (this.cc.on && !info.ok) {
        try {
          await this.pullCcUntilGood(myGen, info);
        } catch (e) {
          logWarn('[cc] 起播拉字幕异常: ' + ((e && e.message) || e));
        }
        if (this.gen !== myGen) return;
      }
      if (!info.ok) {
        /* 重试也没救回来、且一句字幕都没有时才报这句；
         * 如果重试期间已经拿到字幕（info 只是这一发失败），不能覆盖掉状态。 */
        if (!this.cc.cues.length && !this.cc.status) {
          this.cc.status = '字幕/互动信息获取失败';
        }
        logWarn('[extras] player/v2 fail: ' + info.message);
        return;
      }
      this.cc.tracks = info.subtitles;
      /* 一行判案日志：匿名（未登录）时 B 站把 subtitle.subtitles 直接返回成空数组，
       * 同一稿件在 view 接口里能看到轨道但 subtitle_url 全是空串（实测）。
       * 「字幕无法显示」绝大多数时候断在这一行，而不是渲染。 */
      logWarn('[cc] player/v2 tracks=' + info.subtitles.length +
        ' login=' + (this.hasLogin ? 1 : 0) + ' ccOn=' + (this.cc.on ? 1 : 0));
      /* 【3.5.26】字幕**每支视频默认关闭**（用户 m25913）。
       * 只有 this.cc.on 为真 —— 也就是用户在这支视频里自己点了左列的「字幕」键
       * —— 才去拉字幕文件。on 既不跨视频继承、也不落盘（见 saveCcSettings），
       * 所以这里不需要再判断「用户有没有显式选过」。拉不到也不回退开关：
       * 让 ccSettingHint 把原因写出来。 */
      /* 【3.5.24】这里不再直接 loadCcCues 一次算数：一轮没捞到就换池子重试。
       * 用户看到的「字幕键开着却没有字幕、关开一次才出」就是一轮不够导致的。 */
      /* 【3.6.2】不论 cc.on 开没开，只要上游给了轨道就先把候选判一遍（用户 m05228：
       * 「这个视频就是没有字幕的，为什么还有字幕按钮」）。判完两种结局：
       *   合格 → cues 落库（没开也存着，点「字幕」键立刻出），键保留；
       *   全不合格 → cc.dead=true，ccHasTracks 把键收掉，不再挂死键。
       * 代价是每支片子多几次字幕文件下载（并发，实测 1s 出头），换来的是
       * 键的存在与否＝真实可看性。用户点键时 onCcToggle 看到 cues 已有，
       * 不会再走一遍 reloadCc，所以不会重复付这份代价。 */
      if (info.subtitles.length > 0 || this.cc.on) {
        try {
          await this.pullCcUntilGood(myGen, info);
        } catch (e) {
          logWarn('[cc] 起播拉字幕异常: ' + ((e && e.message) || e));
        }
      }
      if (info.interactive) {
        logWarn('[interact] graph_version=' + info.graphVersion + ' bvid=' + s.bvid);
        await this.startInteractive(myGen, info.graphVersion, item);
      }
    },
    /* ---------- 互动视频 ---------- */
    async startInteractive(myGen, graphVersion, item) {
      const s = this.play.session;
      const it = this.interact;
      it.active = true;
      it.bvid = s.bvid;
      it.graphVersion = graphVersion;
      it.cid = s.cid;
      it.vars = {};
      it.history = [];
      it.segment = 1;
      it.step = 0;
      it.visible = false;
      it.pending = false;
      it.autoJump = false;
      it.pauseVideo = false;
      it.leadMs = 0;
      it.questionMs = 0;
      it.waiting = false;
      it.dismissed = false;
      it.countdown = 0;
      it.leaf = false;
      it.baseItem = {
        bvid: s.bvid, title: s.title || (item && item.title) || '',
        up: s.up || '', cover: s.cover || ''
      };
      await this.gotoEdge(myGen, 0, s.cid);
    },
    async gotoEdge(myGen, edgeId, cid) {
      const it = this.interact;
      it.busy = true;
      const r = await fetchEdgeInfo(this.client, it.bvid, it.graphVersion, edgeId);
      if (this.gen !== myGen) return;
      it.busy = false;
      if (!r.ok) {
        it.visible = true;
        it.status = '选项加载失败：' + r.message;
        logWarn('[interact] edgeinfo fail: ' + r.message);
        return;
      }
      const node = r.node;
      /* cid 以「正在播的那一段」为准：parseEdgeInfo 已经按 fallback 优先返回，
       * 这里再兜一次，保证 replay/回退不会拿到 story_list 里的上一段。 */
      if (!(node.cid > 0)) node.cid = cid;
      it.node = node;
      it.edgeId = node.edgeId || edgeId;
      it.cid = node.cid;
      it.leaf = node.isLeaf;
      it.noBacktracking = node.noBacktracking;
      it.autoJump = !!(node.question && node.question.autoJump);
      it.pauseVideo = !!(node.question && node.question.pauseVideo);
      it.leadMs = node.question ? node.question.leadMs : 0;
      it.questionMs = node.question ? node.question.durationMs : 0;
      it.vars = mergeHiddenVars(it.vars, node.hiddenVars);
      it.choices = visibleChoices(node, it.vars);
      /* 新片段默认不抢评论区：真实互动稿的题面在片尾前 3 秒才出现，
       * 一进来就把整栏换成选项会让用户整段都看不到评论。
       * 到 shouldShowChoices 或片尾时再由 tick / handleSegmentEnd 打开。 */
      it.visible = false;
      it.pending = false;
      it.dismissed = false;
      it.waiting = false;
      it.countdown = 0;
      it.step += 1;
      const d = defaultChoice(it.choices);
      it.status = node.isLeaf
        ? '本片段是结局 · 可回退或重播'
        : (it.autoJump
            ? '自动连播片段 · 本段结束进入下一段'
            : (it.pauseVideo
                ? '片尾会停住，选一个选项继续'
                : (d ? '倒计时结束自动走默认选项' : '请在片段结束前选择')));
      logWarn('[interact] node edge=' + it.edgeId + ' cid=' + it.cid +
        ' type=' + (node.question ? node.question.type : '-') +
        ' choices=' + it.choices.length + ' leaf=' + (it.leaf ? 1 : 0) +
        ' pause=' + (it.pauseVideo ? 1 : 0) +
        ' lead=' + it.leadMs + ' vars=' + Object.keys(it.vars).length);
    },
    /* 重新起播一个片段：复用 openVideo，但 cid 来自选项，不回列表。 */
    async playSegment(segItem, edgeId, cid, auto) {
      const myGen = ++this.gen;
      this.stopPoll();
      this.clearAutoChain();
      this.clearChoiceCountdown();
      const it = this.interact;
      it.busy = true;
      /* 换段时先把旧题面收起来：加载期间右列应该回到评论/输入框，
       * 否则用户会对着上一段的选项发呆，还可能误点。 */
      it.visible = false;
      it.pending = false;
      it.choices = [];
      it.waiting = false;
      it.countdown = 0;
      it.dismissed = false;
      const ctx = this.makeCtx(myGen);
      this.play.state = 'loading';
      this.play.note = auto ? '连播下一段…' : '切换片段…';
      this.startLoadingAnim();
      await closeSession(ctx);
      if (this.gen !== myGen) return;
      const r = await openVideo(ctx, segItem);
      if (this.gen !== myGen) {
        if (r && r.ok) await closeSession(this.makeCtx(this.gen));
        return;
      }
      if (!r.ok) {
        it.busy = false;
        this.play.state = 'error';
        this.play.note = describePlayError(r);
        it.status = '片段起播失败：' + r.message;
        this.stopLoadingAnim();
        return;
      }
      this.play.session = r.session;
      /* 【3.5.28】同 onPlayItem：换片段也是新会话，平面按新 bands 重配过，
       * 上一段的矩形记忆必须失效，否则字幕带的矩形变更会被误判成「没变」。 */
      this._rectKey = '';
      this._zoomViewKey = '';
      this._rectDirty = false;
      this._rectPendingReason = '';
      this.play.state = 'playing';
      this.play.note = '';
      this.stopLoadingAnim();
      this.syncChromeForState();
      this.play.positionMs = 0;
      this.play.frames = 0;
      this._avRecoverCount = 0;
      /* 【3.6.6 修「互动视频换段后进度条不归零」】位置毛刺防护（tick 里的
       * _lastGoodPos）是按会话记的：不清掉的话，新片段从 0 起播会被当成
       * 「向后跳 > POS_GLITCH_MS 的毛刺」，进度条一直停在上一段的位置。
       * 与 onPlayItem 换片时复位的是同一组字段。 */
      this._tickPos = -1;
      this._tickFrames = -1;
      this._lastGoodPos = 0;
      this._posGlitchLogged = false;
      this.seekDragMs = null;
      it.busy = false;
      it.cid = r.session.cid;
      this.startKeepScreen();
      this.startPoll(myGen);
      this.syncCloudHistory(0, { session: r.session, force: true });
      /* 换片段后字幕按新 cid 重拉；旧 cues 先留着撑住字幕带的几何，
       * 新数据到达后整体替换（避免出现/消失导致画面跳动）。 */
      if (this.cc.on && this.cc.keepOnSegment) this.reloadCc(myGen);
      /* 用**实际起播的** cid 去问下一节点；服务端可能把 cid 归一（选项 cid 与
       * story_list 不一致时以实际 session 为准），否则重播/回退会串段。 */
      await this.gotoEdge(myGen, edgeId, r.session.cid);
      logWarn('[interact] segment ' + it.segment + ' playing cid=' + r.session.cid +
        ' dur=' + r.session.durationMs + 'ms');
    },
    clearAutoChain() {
      if (this._autoChainT) {
        clearTimeout(this._autoChainT);
        this._timers.delete(this._autoChainT);
        this._autoChainT = 0;
      }
    },
    scheduleAutoChain(choice, delayMs) {
      this.clearAutoChain();
      const wait = Math.max(120, Math.floor(Number(delayMs) || AUTO_CHAIN_DELAY_MS));
      const t = setTimeout(() => {
        this._timers.delete(t);
        this._autoChainT = 0;
        if (this.interact.active && this.play.state === 'ended' && !this.interact.busy && !this.interact.waiting) {
          this.goToChoice(choice, true);
        }
      }, wait);
      this._timers.add(t);
      this._autoChainT = t;
    },
    async goToChoice(choice, auto) {
      const it = this.interact;
      if (!it.active || !choice || it.busy) return;
      this.clearAutoChain();
      this.clearChoiceCountdown();
      it.waiting = false;
      it.dismissed = false;
      /* 先把当前片段快照压栈，「回退」时直接还原节点与变量，不再请求网络。 */
      it.history.push({
        node: it.node, vars: it.vars, cid: it.cid,
        edgeId: it.edgeId, segment: it.segment
      });
      if (it.history.length > 32) it.history.shift();
      it.vars = applyNativeAction(choice.nativeAction, it.vars);
      it.segment += 1;
      const item = buildSegmentItem(it.baseItem, it.node, choice);
      item.nodeTitle = choice.option;
      logWarn('[interact] ' + (auto ? 'auto-chain' : 'choice') +
        ' -> edge=' + choice.id + ' cid=' + choice.cid + ' text=' + choice.option.slice(0, 24));
      await this.playSegment(item, choice.id, choice.cid, auto);
    },
    async onChoiceTap(choice) {
      if (!choice || this.interact.busy) return;
      await this.goToChoice(choice, false);
    },
    onInteractClose() {
      this.interact.visible = false;
      /* 用户主动收起：本轮不再自动弹回，但保留 pending，输入框位置可以一键再打开。
       * 换段（gotoEdge）会清掉 dismissed。 */
      this.interact.pending = true;
      this.interact.dismissed = true;
    },
    onInteractOpen() {
      this.exitFullForInteract();
      this.interact.visible = true;
      this.interact.pending = true;
      this.interact.dismissed = false;
    },
    /* 【第二十一轮】互动题面现在全屏时也画在右列面板里（面板下方的选项区），
     * 所以**不需要再退全屏** —— 以前退全屏是因为全屏态右列被让位了，题面出现
     * 时屏幕上没有任何可点的东西（pause_video=1 的题就是停住语义）。现在
     * 面板常驻，题目一出现就能在同一列里点到，用户不会被打断。
     * 这个函数保留成"确保控件可见"的入口，调用点不用改。 */
    exitFullForInteract() {
      /* 沉浸态右列是黑的，题面没地方画 → 先把侧栏叫回来。
       * 普通态只需保证控件展开，几何不动。 */
      if (this.ui.side) this.setSide(false);
      this.ui.chrome = true;
      this.clearAutoHide();
    },
    async onInteractBack() {
      const it = this.interact;
      if (!it.active || it.busy || !it.history.length || it.noBacktracking) return;
      const snap = it.history.pop();
      it.vars = snap.vars || {};
      it.segment = snap.segment || 1;
      const item = {
        kind: 'video', bvid: it.bvid, cid: snap.cid, useCid: true,
        title: it.baseItem.title, up: it.baseItem.up, cover: it.baseItem.cover,
        nodeTitle: snap.node ? snap.node.title : ''
      };
      await this.playSegment(item, snap.edgeId, snap.cid, false);
    },
    async onInteractReplay() {
      const it = this.interact;
      if (!it.active || it.busy || !(it.cid > 0)) return;
      const item = {
        kind: 'video', bvid: it.bvid, cid: it.cid, useCid: true,
        title: it.baseItem.title, up: it.baseItem.up, cover: it.baseItem.cover,
        nodeTitle: it.node ? it.node.title : ''
      };
      await this.playSegment(item, it.edgeId, it.cid, false);
    },
    /* 片段末尾：按 edgeinfo_v2 的题型决定下一步（判定逻辑在 segmentEndPlan）：
     *   type=0（自动跳转）      → 空选项直接连播，不弹面板
     *   pause_video=1（真实稿） → 片尾停住等用户点；duration>0 才倒计时走默认项
     *   pause_video=0 + 默认项  → 短延迟后自动连播
     * 结局片段不自动跳，留「回退 / 重播」。
     * 只有**真的要把面板摆出来**时才退全屏（exitFullForInteract）：type=0 的自动
     * 连播不弹面板，不该因为"过了一个片段"就把用户从全屏里踢出来。 */
    handleSegmentEnd() {
      const it = this.interact;
      if (!it.active) return false;
      it.visible = true;
      it.countdown = 0;
      const plan = segmentEndPlan(it.node, it.choices);
      const willShow = !(plan.kind === 'auto' && plan.choice);
      if (willShow) this.exitFullForInteract();
      if (plan.kind === 'leaf') {
        it.leaf = true;
        it.status = '本片段是结局 · 可回退或重播';
        it.pending = true;
        return true;
      }
      if (plan.kind === 'auto') {
        if (!plan.choice) {
          it.status = '本段没有可点选项，已停住';
          it.pending = true;
          return true;
        }
        it.visible = false;
        it.pending = true;
        it.status = (it.autoJump ? '自动进入下一段：' : '即将自动连播：') + plan.choice.option;
        this.scheduleAutoChain(plan.choice, plan.delayMs || AUTO_CHAIN_DELAY_MS);
        return true;
      }
      /* wait：片尾停住，无限期等用户点。这是 B 站互动稿的默认语义，
       * 也是「用户还没来得及读选项就被自动跳走」的根因修复。 */
      it.waiting = true;
      it.pending = true;
      if (plan.countdownMs > 0) {
        it.status = plan.choice
          ? '请选择（倒计时结束走默认项：' + plan.choice.option + '）'
          : '请选择下一步';
        this.startChoiceCountdown(plan.countdownMs, plan.choice);
      } else {
        it.status = plan.choice
          ? '请选择下一步（默认项不会自动跳）'
          : '请选择下一步';
      }
      return true;
    },
    clearChoiceCountdown() {
      if (this._choiceT) {
        clearTimeout(this._choiceT);
        this._timers.delete(this._choiceT);
        this._choiceT = 0;
      }
      this.interact.waiting = false;
    },
    /* duration>0：片尾停住后按秒倒计时，到点走默认项（没有默认项就继续等）。 */
    startChoiceCountdown(totalMs, def) {
      this.clearChoiceCountdown();
      const it = this.interact;
      let left = Math.max(1000, Math.floor(Number(totalMs) || 0));
      it.countdown = Math.ceil(left / 1000);
      it.waiting = true;
      const step = () => {
        this._choiceT = 0;
        left -= 1000;
        if (left <= 0) {
          it.countdown = 0;
          it.waiting = false;
          if (def) this.goToChoice(def, true);
          return;
        }
        it.countdown = Math.ceil(left / 1000);
        const t = setTimeout(step, 1000);
        this._timers.add(t);
        this._choiceT = t;
      };
      const t = setTimeout(step, 1000);
      this._timers.add(t);
      this._choiceT = t;
    },
    // 等待帧恢复：起播/seek 后解码重启延迟实测 1.5~2.5s+（网络敏感）→ 轮询至多 maxMs
    async waitForFrames(maxMs) {
      const t0 = Date.now();
      let st = await readStatus(this.makeCtx(this.gen));
      while (!(st.ok && st.frames > 0) && Date.now() - t0 < maxMs && this.play.state === 'playing') {
        await this.sleep(500);
        if (this.play.state !== 'playing') break;
        st = await readStatus(this.makeCtx(this.gen));
      }
      return { st: st, ms: Date.now() - t0 };
    },
    /* 当前是否"真的黑了"（看门狗门禁用）——只有背光断电才算，两级优先：
     *  1) native `status().screenOff`（player2 直接读 /sys/class/backlight/*\/bl_power，
     *     true=背光断电、false=背光上电）；
     *  2) 回退 brightness JSAPI 的 getScreenState()：0=亮屏、3=调暗、1=熄屏断电、null=拿不到。
     * 注意两者语义不同（真机实测）：JSAPI 把"调暗 DIM=3"也算非亮屏，但调暗时用户**看得见**
     * 画面，看门狗不该让位 —— 那会把"画面冻死"这种真故障拖成不可恢复。native 的 bl_power
     * 判据只认断电，正好对应"用户看不见"这一真实条件，所以优先用它。
     * 都拿不到时**当作亮屏**（false）：宁可让看门狗按老逻辑工作，也不能因为探测失败
     * 就永久禁用自愈。 */
    isScreenOff(st) {
      if (st && typeof st.screenOff === 'boolean') return st.screenOff;
      const s = getScreenState();
      if (s == null) return false;
      /* JSAPI 回退路径：只有"断电熄屏(1)"算黑屏，调暗(3)仍然可见 → 不让位。
       * 早期版本把 3 也算非亮屏，真机验证后发现会导致调暗期间看门狗全程让位。 */
      const n = Number(s);
      return n === 1;
    },
    /* 原地自愈（任务 D 核心）：优先 native recover()，退化到"原地 seek 一次"。
     *
     * 两个动作都**不跳位置**：
     *   - recover()：native 侧自己重挂平面/重连，不动播放位置（最理想）；
     *   - seek(st.positionMs)：把当前位置再下发一次，等于"重新解一次这一帧"。
     *     注意旧实现是 onSeek(0.001) = seek(pos+1)，会**跳过 1ms 并重建整条管线**；
     *     这里明确用当前 positionMs，不再 +1、不再重开进程。
     * 两者都失败时只打日志，不动 play.state —— 让轮询继续，下一轮冷却后还能再试。 */
    async tryRecover(myGen, st, tag) {
      const ctx = this.makeCtx(myGen);
      const pos = Math.max(0, Number(st && st.positionMs) || 0);
      /* n9 前置判据：已经播完就别救。旧实现无条件原地 seek(pos)，而末尾时
       * pos 已越过时长（真机 pos=118776 / dur=114900），seek 会被 native clamp 到
       * 113900，重开 ffmpeg 读 1 秒又死 → 每 60s 一次的无限自愈循环。
       * 这里直接收尾：置 ended、清提示、停轮询，与 tick 里的末尾判据同一出口。 */
      const durMs = num(st && st.durationMs, this.play.session && this.play.session.durationMs);
      if (isStreamEnded(st, durMs)) {
        this.play.state = 'ended';
        this.play.note = '';
        this.play.positionMs = durMs > 0 ? Math.min(pos, durMs) : pos;
        /* 互动片段不能在自愈路径上丢掉连播入口：tick 的末尾判据会先命中，
         * 但看门狗先跑到的这一趟也必须走同一出口。 */
        this.handleSegmentEnd();
        this.stopPoll();
        logWarn(
          '[bili] ' + tag + ' 判定为正常播完（pos=' + pos + ' dur=' + durMs +
          ' alive=' + (st && st.pipelineAlive ? 1 : 0) + '）→ 不做自愈 seek'
        );
        return;
      }
      const r = await recoverSession(ctx);
      if (this.gen !== myGen) return;
      if (r.ok) {
        logWarn('[bili] ' + tag + ' 自愈: recover() ok state=' + r.state);
        return;
      }
      if (r.code === 'PLAYER_UNSUPPORTED') {
        // v2 契约里没有 recover() → 退化到原地 seek（不重启管线，只重新解当前帧）
        const rr = await seekBy(ctx, pos, durMs, 0);
        if (this.gen !== myGen) return;
        if (rr.ok) {
          logWarn('[bili] ' + tag + ' 自愈: 原地 seek(' + pos + 'ms) ok（无 recover()）');
        } else {
          logWarn('[bili] ' + tag + ' 自愈失败（原地 seek）: ' + rr.message);
        }
        return;
      }
      logWarn('[bili] ' + tag + ' 自愈失败（recover）: ' + (r.code || '') + ' ' + (r.message || ''));
    },
    startPoll(myGen) {
      this.stopPoll();
      this._pollLogged = false;
      this._audioDeadWarned = false; // 每次新播放重置音频中断提示状态。
      this._audioOffWarned = false;  // 音频设备被占用的提示也按会话重置
      this._resyncNoteOn = false;
      /* 自愈状态按会话重置（任务 D）：换一个视频就是新会话，配额重新给满。 */
      this._avRecoverAt = 0;
      this._avRecoverCount = 0;
      this._avQuotaWarned = false;
      this._hardQuotaWarned = false;
      this._screenOffStallLogged = false;
      this._seekNoteAt = 0; // 新会话没有在等的 seek
      this._noFrameAt = 0;  // 新会话的"连续零帧"计时也归零
      /* 直播会话状态按会话重置（P1-4）：换一场直播要重新判定「有没有播起来过」。 */
      this._livePlayed = false;
      this._liveReconnectLogged = false;
      const tick = async () => {
        if (this.gen !== myGen) {
          this.stopPoll();
          return;
        }
        /* 加载动画只跟 state 走：任何路径（含看门狗判错）把状态推进到非 loading，
         * 这里都会把 120ms 定时器停掉，不会出现"已经播起来了还在跳点"。 */
        if (this.play.state === 'loading') this.startLoadingAnim();
        else this.stopLoadingAnim();
        const st = await readStatus(this.makeCtx(myGen));
        if (this.gen !== myGen) {
          this.stopPoll();
          return;
        }
        if (!st.ok) {
          this.play.state = 'error';
          this.play.note = st.message;
          this.stopPoll();
          logWarn('[bili] poll error: ' + st.message);
          return;
        }
        // 每秒采样（v1.3.0 音频重写证据链）：ab/ad/u(欠载)w(写失败)rd(环满丢弃)
        // v1.8.0 追加 skip(滞后帧)/drift(可闻音频−画面,正=声音超前)：修复后 drift 应稳在 ±100ms
        // v1.9.0 追加 buf(可闻锚修正量=管道+ALSA缓冲,恒定即正常)
        // v1.9.3 追加 rst(视频断流重启次数)
        // v2.1.0 追加 rs(强制重同步次数)/RESYNC(正在强制重同步)
        // 巡检仍每秒执行；常规详细状态每 5 秒输出一次，异常事件（resync/audioDead/gate）即时单独打点。
        this._pollN = (this._pollN || 0) + 1;
        if (this._pollN % (this._pollEvery || 5) === 0) {
          logWarn(
            '[bili] poll tick frames=' + st.frames + ' pos=' + st.positionMs +
            ' ab=' + st.audioBytes + ' ad=' + st.audioDropped +
            ' u=' + st.audioUnderruns + ' w=' + st.audioWrErrors + ' rd=' + st.audioRingDrops +
            ' stall=' + (st.videoStallMs || 0) + (st.gateActive ? 'G' : '') +
            ' skip=' + (st.videoSkips || 0) + ' drift=' + (st.resyncing ? '?' : (st.avDriftMs || 0)) + 'ms' +
            ' buf=' + (st.audioBufMs || 0) + 'ms' +
            ' vpk=' + (st.videoPipeKb || 0) + ' pal=' + (st.paceAlignMs || 0) +
            ' rst=' + (st.videoRestarts || 0) + ' rs=' + (st.resyncCount || 0) +
            ' lead=' + (st.resyncLeadMs || 0) +
            (st.resyncing ? ' RESYNC(' + (st.resyncingMs || 0) + 'ms)' : '') +
            (st.audioDead ? ' DEAD' : '')
          );
        }
        // 音画同步分层提示（v2.1.0）：轻微滞后由 native 平滑快进自愈（不打扰用户）；
        // 过大滞后由 native 强制重同步（视频流重启到音频位置，声音不断）→ 显示"加载中…"，
        // 首帧落屏后 native 清 resyncing，提示自动消失。
        // v2.2.5：只有"恢复确实慢"才弹「加载中」。视频流重启通常 1~2s（缓冲还顶着），这种快速自愈
        // 不打扰用户（只表现为一次极短画面停顿）；真正慢（>2.5s）才给提示，避免提示刷屏。
        // seek 等首帧期间（_seekNoteAt>0）不走这里：seek 本身也可能让 native 触发重同步，
        // 但此时提示必须是「定位中…」，不能被改写成「加载中…」。
        if (st.state === 'playing' && st.resyncing && (st.resyncingMs || 0) > 2500 && !(this._seekNoteAt > 0)) {
          if (!this._resyncNoteOn) {
            this._resyncNoteOn = true;
            this.play.note = '加载中…';
            // 注意：重同步窗口内 avDriftMs 是伪值（video_base 已前移到 apos+lead、frames=0
            // → 算出来恒等于 -lead），所以这里打 native 的触发漂移 avDriftNowMs。
            // 注意：重启也可能来自 native 的"首帧超时重试"（resyncCount 不增），故文案不写"强制重同步"
            logWarn(
              '[bili] 视频流重启中（强制重同步累计=' + (st.resyncCount || 0) + ' 触发漂移=' +
              (st.avDriftNowMs || 0) + 'ms）已耗时=' + (st.resyncingMs || 0) + 'ms → 加载中…'
            );
          }
        } else if (this._resyncNoteOn) {
          this._resyncNoteOn = false;
          if (this.play.note === '加载中…') this.play.note = '';
        }
        // 音频链已断时只在播放中提示：视频播完后音频进程正常结束也会置 audioDead，
        // 不能在"已播完"后再追加无声提示。
        if (st.audioDead && st.state === 'playing' && !this._audioDeadWarned) {
          this._audioDeadWarned = true;
          this.play.note = '无声：音轨未加载，已自动重试';
          logWarn(
            '[bili] audio dead（播放中，已自愈 ' + (st.audioHeals || 0) +
            ' 次）→ 音轨仍然没有数据，可能是音频 URL 失效或音频输出被占用'
          );
        }
        /*
         * audioOff：native 因为「音频设备被别的进程占着」主动降级为无声
         * （先等 400ms 重试过一次，仍然打不开）。这种时候画面是好的，
         * 提示必须写清「画面正常、只是没声音」，否则用户会以为播放失败。
         */
        if (st.audioOff && st.state === 'playing' && !this._audioOffWarned) {
          this._audioOffWarned = true;
          this.play.note = '无声：音频设备被占用，已静音播放';
          logWarn('[bili] audioOff（设备被占，已降级为无声播放，画面不受影响）');
        }
        // 起播门诊断（v1.7.1）：音频等待视频首帧的时长（正常=首帧耗时；15000=超时放行）
        if (st.gateWaitMs > 400 && st.gateWaitMs !== this._lastGateMs) {
          this._lastGateMs = st.gateWaitMs;
          logWarn('[bili] A/V gate wait=' + st.gateWaitMs + 'ms（音频等视频首帧后同步开播）');
        }
        /* v3.5.1 起播时序（验证定格门）：audioLateMs = 声音比画面首帧晚多久开写。
         * 定格门生效时应接近 0；若仍是几百毫秒，说明门没起作用。 */
        if (st.audioLateVisibleMs >= 0 && st.audioLateVisibleMs !== this._lastAudioLateMs) {
          this._lastAudioLateMs = st.audioLateVisibleMs;
          logWarn('[bili] A/V 音画起播差=' + st.audioLateVisibleMs + 'ms（声音比画面可见晚多少，定格门应压到 ~0；总启动 ' + st.audioLateMs + 'ms）');
        }
        /* ---------- 自愈看门狗（任务 D 重写） ----------
         *
         * 旧实现的两个致命问题（defect-inventory P1-13）：
         *  1) 动作是 `onSeek(0.001)` —— v1 的 seek 会停掉双进程、重开、重过 15s 起播门，
         *     为了"对齐一下"把整条管线杀掉重建。真机实测这一次 seek 阻塞 QuickJS 主线程
         *     4961ms，用户看到的是画面卡住好几秒再回来。
         *  2) **没有息屏门禁**。息屏后视频 vsink 不再消费帧 → native 的 videoStallMs 持续
         *     增长，而音频进程独立于平面仍在写 → "视频 8s 无新帧但音频在播"成立，看门狗
         *     判定管线卡死并重启。可息屏期间画面停滞是**完全正常**的。真机表现：熄屏一会儿
         *     再点一下，只亮屏不出画（管线正被自己杀掉重建），要再点一次才好 —— 这就是
         *     用户说的"要点两次"。所以下面每个看门狗都必须带 !screenOff。
         *
         * 新动作分级（从轻到重，绝不无条件杀管线）：
         *  1. native 提供 recover() → 调它（原地重挂平面/重连，不动进程）；
         *  2. 不支持 recover → 最多补一次 seek(currentPos)（原地重试，不跳位置）；
         *  3. 冷却 ≥60s（旧的是 45s/25s，弱网下会连环重启）；
         *  4. 每个播放会话最多 3 次（旧的无上限，弱网下能无限重启）。
         */
        const screenOff = this.isScreenOff(st);
        const audioOnlyMode = !!(this.play && (this.play.audioOnly || this.play.listenMode));
        this._lastScreenOff = screenOff;
        if (this.shouldKeepAudioInBg && !this._audioSwitchBusy) {
          if (screenOff && !(this.play && this.play.audioOnly) && st.state === 'playing' && this.play.session && this.play.session.openArgs) {
            this.enterScreenOffAudioMode('screenOff');
            return;
          }
          if (!screenOff && !this._bgAudioHidden && this.play && this.play.audioOnly && !this.play.listenMode) {
            this.exitScreenOffAudioMode('screenOn');
            return;
          }
        }
        const now = Date.now();
        const cooldownOk = !this._avRecoverAt || now - this._avRecoverAt > WATCHDOG_COOLDOWN_MS;
        const quotaOk = (this._avRecoverCount || 0) < WATCHDOG_MAX_RECOVER;
        /* seek 进行中让位（P0-2 要求 2）：seek 会重建管线，期间 videoStallMs 必然增长、
         * frames 停涨，这在看门狗看来和"卡死"一模一样。若不放行，用户每拖一次进度条就
         * 可能被自愈逻辑再补一次 seek（雪上加霜，且耗尽 3 次配额）。 */
        const seekBusy = this._seekNoteAt > 0;
        /* 【唯一声明点】seek 是否仍在等首帧。tick 里有两处要读它：
         *   ① 上面字幕锚点段（决定要不要更新 _ccAnchor）；
         *   ② 下面「seek 的『定位中…』」段（算出真值，并决定要不要让「加载中…」让位）。
         * 必须声明在①之前 —— let/const 在同一函数作用域里有 TDZ，晚声明会在①抛
         * ReferenceError，整段 tick 从那里断掉（进度条不动 / 字幕不出 / 互动不连播）。 */
        let seekWaiting = false;
        /* 直播标志：本 tick 内反复用（终止判据 + 重连提示），取一次避免多次走 computed。 */
        const isLivePlay = this.isLivePlay;
        /* ---------- 流末尾判据（n9，必须在所有自愈看门狗之前） ----------
         * 播到结尾时源 ffmpeg 正常退出但 EOS 可能一直不到，native 的 state 会永远
         * 停在 playing、只把 pipelineAlive 置 0。若先跑看门狗，就会被判成"假死"而
         * 原地 seek 回末尾 → 重开 ffmpeg 读 1 秒又死 → 无限循环（真机 08:22 实锤）。
         * 所以这里先确认"其实已经播完了"，直接收尾并停轮询。 */
        let durMs = num(st.durationMs, this.play.session && this.play.session.durationMs);
        /* 互动片段的时长来自 playurl.timelength；老 native 或 durl 回退偶尔报 0，
         * 这时用起播时记下的 session.durationMs 兜底，否则末尾判据永远不触发、
         * 下一段不会连播。 */
        if (!(durMs > 0) && this.play.session && this.play.session.durationMs > 0) {
          durMs = this.play.session.durationMs;
        }
        /* 【互动视频】以本段 playurl 的 timelength 为准。互动稿的 view.duration 是
         * 整张剧情图的总时长（示例 1669s），某些 native/容器会把它报上来；一旦
         * 用错，题面要等到 1669s 的最后一刻才出现，表现为「互动完全不工作」。
         * session.cid 与当前互动片段一致时才覆盖，普通视频不受影响。 */
        if (this.interact.active && this.play.session &&
            this.play.session.cid === this.interact.cid &&
            this.play.session.durationMs > 0) {
          durMs = this.play.session.durationMs;
        }
        /* 【CC 字幕】按墙钟在两次 1s 轮询之间插值，字幕切换精度 250ms 而不是 1s。
         * seek 期间不更新锚点（此时 positionMs 是乐观值，会让字幕跳到别处）。
         *
         * ⚠️ seekWaiting 必须在这里就**已声明**。3.5.6 第八轮的真机事故：本行原先
         * 读的是函数末尾（下面「seek 的『定位中…』」段）才 let 声明的同名变量，
         * 同一函数作用域里 const/let 有 TDZ → 每个 tick 都在这一行抛
         * ReferenceError：Cannot access 'seekWaiting' before initialization。
         * 结果是 tick 从第 2870 行起整段不执行 —— 位置不回写（进度条卡在开头）、
         * 字幕锚点不更新（字幕永远取 pos=0 那句）、末尾判据不触发（互动播完没选项）、
         * state 不跟随 native。一个 TDZ 让四个功能一起哑火，症状看着像四个 bug。 */
        /* 【3.5.16 修「字幕和视频完全对不上」的主因】旧实现只判 state !== 'playing'，
         * 但**缓冲/卡顿/取流暂停时 state 仍然是 playing，positionMs 却不动**：
         * 于是 250ms 的字幕钟继续按墙钟往前插值，字幕一路跑到前面去（真机实测
         * 卡 12 秒 = 字幕提前 12 秒，恢复后才被拉回）。
         * 现在多加一条硬判据：这一 tick 的 positionMs 与 frames 都没变 ⇒ 位置冻结，
         * 锚点按 frozen 处理（只显示 st.positionMs 那一句，不再外推）。
         * 注意 seekBusy 用的是本 tick 早已算好的值（旧代码读的 seekWaiting 在下文
         * 才被赋值，同一个 tick 内恒为 false，那是个死守卫）。 */
        /* 【3.6.4 修「关一次再开，字幕跳回片头」】位置毛刺防护。
         * native 的 teardown_pipeline_ex() 收尾会把 positionMs patch 成 0
         * （session.c 的 patch_position(&g_w.stats, 0, 0)），stats 读撕裂时的
         * memset 兜底（queue.c 的 stats_begin）也会打出 0。tick 每秒才读一次，
         * 撞上概率不高，但一旦撞上，下面 anchorPos = st.positionMs 就把字幕锚点
         * 钉到 0 → 250ms 字幕钟从片头外推，用户看到「字幕突然变成开头那一句」
         * （真机 12:13:16 实测 cc 从 43023 掉到 115）。
         * 判据：位置**向后**跳超过 POS_GLITCH_MS 且当前没有在 seek —— 用户真正的
         * 后退跳转一定伴随 seek（seekBusy/_seekNoteAt），所以这条不会误伤。 */
        let posNow = st.positionMs;
        if (!seekBusy && this._lastGoodPos > 0 && this._lastGoodPos - st.positionMs > POS_GLITCH_MS) {
          posNow = this._lastGoodPos;
          if (!this._posGlitchLogged) {
            this._posGlitchLogged = true;
            logWarn('[bili] 位置毛刺：native 报 ' + st.positionMs + 'ms，沿用 ' + posNow +
              'ms（frames=' + st.frames + '，posStalled 判定同步使用该值）');
          }
        } else if (st.positionMs > 0) {
          this._lastGoodPos = st.positionMs;
          this._posGlitchLogged = false;
        }
        const posStalled = this._tickPos === posNow && this._tickFrames === st.frames;
        this._tickPos = posNow;
        this._tickFrames = st.frames;
        this.play.useWayland = !!st.useWayland;
        if (this.play.useWayland && this.dm.mode !== 'off' && this.dm.list.length && !this._dmTimer) {
          this.startDmTimer();
          this.tickUiDm();
        }
        /* 【3.5.32 修「拖完进度条字幕对不上」】seek 窗口里 st.positionMs 还是**旧**位置
         * （native 要 500~600ms 才换管线，期间它一直报老位置），而 play.positionMs
         * 已经被 seekTo 写成落点。旧代码拿 st.positionMs 建锚点 = 把字幕摁在旧位置，
         * frozen 又让字幕钟不外推 → 用户看到的就是「画面音频都对了，字幕还差一段」，
         * 而且每 tick 都被重新摁回旧值（这就是它**不自己恢复**的原因）。
         * 现在 seek 窗口内锚点跟落点走：字幕直接对上即将出现的画面。 */
        /* 【3.6.4】非 seek 窗口一律用过滤后的 posNow：st.positionMs 可能是
         * teardown 打出的 0 毛刺（见上面 posStalled 上方的注释）。 */
        const anchorPos = seekBusy ? Math.max(0, Math.floor(this.play.positionMs || 0)) : posNow;
        this._ccAnchor = {
          pos: anchorPos,
          at: Date.now(),
          frozen: st.state !== 'playing' || posStalled || seekBusy || seekWaiting
        };
        /* 【互动视频】只在题面窗口打开选项：真实 edgeinfo_v2 的 start_time_r=300
         * （= 3.00s）表示片尾前 3 秒才出题；type=0 的自动跳转片段根本不出面板。
         * 用户主动收起（dismissed）后本轮不再自动弹回，可用右列入口手动打开。 */
        if (this.interact.active && !this.interact.leaf && durMs > 0) {
          const remain = Math.max(0, durMs - st.positionMs);
          this.interact.countdown = Math.ceil(remain / 1000);
          const lead = this.interact.leadMs > 0 ? this.interact.leadMs : CHOICE_LEAD_MS;
          if (!this.interact.autoJump && !this.interact.dismissed &&
              shouldShowChoices(st.positionMs, durMs, lead)) {
            this.exitFullForInteract();
            this.interact.visible = true;
            this.interact.pending = true;
          }
        }
        /* 只在 playing 态判末尾：暂停在最后一秒（用户拖到末尾后按了暂停）不该被判成
         * "已播完" —— 那会清提示、停轮询，用户再点播放就没轮询跟进了。 */
        if (!seekBusy && st.state === 'playing' && isStreamEnded(st, durMs)) {
          this.play.state = 'ended';
          this.play.note = ''; // 播完不保留"网络不稳定/加载中"之类残留提示
          this.play.frames = st.frames;
          this.play.positionMs = durMs > 0 ? Math.min(st.positionMs, durMs) : st.positionMs;
          this.syncCloudHistory(0, { session: this.play.session, finished: true, force: true });
          /* 互动视频：末尾不是终点，而是「连播下一个片段」的触发点。
           * 有默认选项 → 短延迟后自动跳；无默认 → 选项面板保持可见等用户点。 */
          this.handleSegmentEnd();
          this.stopPoll();
          logWarn(
            '[bili] video ended（末尾判据）pos=' + st.positionMs + ' dur=' + durMs +
            ' frames=' + st.frames + ' alive=' + (st.pipelineAlive ? 1 : 0) +
            (this.interact.active ? ' [interact] 等待连播' : ' → 停轮询，不再自愈 seek')
          );
          return;
        }
        /* ---------- 直播终止判据（P1-4，仅直播） ----------
         * 直播没有时长，走不了上面的 isStreamEnded（dur<=0 恒 false）。主播下播时
         * native 发 EOS → patch_state(STOPPED) → normalizeState 归一成 'idle'，
         * 而页面原有的 `if (st.state === 'ended')` 分支在 native 上永远不可达 →
         * 界面停在「播放中」、进度条（直播位置=墙钟）继续走。
         *
         * 为什么必须放在这里（自愈看门狗之前）：下播后管线还在但不再出帧，
         * videoStallMs 会一路涨，两个 stall 看门狗会把「正常下播」当成假死，
         * 反复原地 seek 重连 —— 用户看到的是界面卡住 + 无任何提示。
         *
         * 注意直播位置是墙钟（native live_position_ms()），EOS 后照样每秒 +1000，
         * 所以**不能**用「位置停止增长」判结束，只能看 state 落回 idle/ended。 */
        /* 先算重连标志：正在重连时 state 理论上仍是 playing（native2 约定不动 state），
         * 但万一日后实现改了把它置回 idle，也不能把「重连中」误报成「已结束」——
         * 这两个提示的语义完全相反（等一会儿就好 vs 别等了）。 */
        const liveReconnecting = isLivePlay && isLiveReconnecting(st, isLivePlay);
        if (!seekBusy && !liveReconnecting && isLiveEnded(st, isLivePlay, this._livePlayed)) {
          this.play.state = 'ended';
          this.play.note = ''; // 清掉「直播重连中…」之类残留
          this.play.frames = st.frames;
          this.play.positionMs = st.positionMs;
          this.stopPoll();
          logWarn(
            '[bili] live ended（直播终止判据）state=' + st.state +
            ' pos=' + st.positionMs + ' frames=' + st.frames +
            ' played=' + (this._livePlayed ? 1 : 0) +
            ' alive=' + (st.pipelineAlive ? 1 : 0) +
            ' → 停轮询，界面显示「直播已结束」'
          );
          return;
        }
        // 息屏期间画面停滞是正常现象，不判故障（但仍然每 5s 打一行日志留证据）
        if (screenOff && !audioOnlyMode && st.state === 'playing' && st.videoStallMs > STALL_SILENT_MS && !this._screenOffStallLogged) {
          this._screenOffStallLogged = true;
          logWarn('[bili] 息屏期间 videoStall=' + st.videoStallMs + 'ms（正常，画面不在屏上）→ 看门狗让位');
        }
        if (!screenOff) this._screenOffStallLogged = false;

        /* ---------- 无首帧兜底看门狗（review2 审计 P0-1） ----------
         * 下面两个 stall 看门狗都建立在「videoStallMs 会增长」之上，但 videoStallMs
         * 只在"出过帧之后"才有意义：一帧都没出时 native 返回哨兵 -1（现在已被
         * readStatus 归一化成 0），0 > 8000 同样恒 false → 两个看门狗都永远不触发。
         * B 站 m4s 直链带 deadline（约 2 小时过期），缓存里的老 URL 会 403/超时，
         * 表现正是"一帧都出不来"且 native 不报错 —— 用户看到永久「加载中…」。
         *
         * 判据：还在等起播（opening/loading）或累计帧数仍为 0，且这种状态已经
         * 连续持续超过 15s → 直接判失败，不再等帧间隔指标。用**滚动计时**
         * （_noFrameAt）而不是"起播时刻"：这样 seek 后/recover 后重新零帧也能兜住，
         * 同时只要中途出过帧（frames > 0）就清零重新计。 */
        const waitingFrames =
          st.state === 'opening' ||
          st.state === 'loading' ||
          (st.state === 'playing' && st.frames === 0);
        /* 直播重连期间让位：重连必然伴随 frames 停涨（最坏 45s = souphttpsrc
         * retries=3 × timeout=15s），按 15s 判失败会把「等一会儿就好」直接判死。
         * native 侧有硬上限（45s 后自己报错 → state=error → 走页面失败路径），
         * 所以这里不需要再加时间闸。 */
        if (waitingFrames && !liveReconnecting && !screenOff && !audioOnlyMode && !seekBusy && !this.commentsOpen) {
          if (this._noFrameAt <= 0) this._noFrameAt = now;
          const noFrameMs = now - this._noFrameAt;
          if (noFrameMs > NO_FRAME_FAIL_MS) {
            this._noFrameAt = 0;
            logWarn(
              '[bili] 无首帧 ' + noFrameMs + 'ms（state=' + st.state + ' frames=' + st.frames +
              ' stall=' + st.videoStallMs + ' gate=' + st.gateWaitMs +
              '）/ 阈值 ' + NO_FRAME_FAIL_MS + 'ms → 判起播失败，停止轮询让用户返回重试'
            );
            this.play.state = 'error';
            this.play.note = '起播失败 · 可返回重试';
            this.stopPoll();
            return;
          }
        } else {
          // 出过帧 / 不在等起播 → 计时归零，下次零帧重新起算
          this._noFrameAt = 0;
        }

        // A/V 一致性巡检：视频 8s 无新帧而音频仍在写 → 原地恢复（不重启管线）
        if (
          !screenOff &&
          !audioOnlyMode &&
          !seekBusy &&
          /* 直播重连中让位：native 自己正在重连（最坏 45s），JS 再动手只会
           * 和它抢管线；等 native 报错（state=error）或恢复，页面各自有路径。 */
          !liveReconnecting &&
          st.state === 'playing' &&
          !st.gateActive &&
          // 重同步期间让位，但**有限让位**——超过 15s 仍未恢复就交回 JS 兜底，
          // 否则一旦 native 侧重启卡死，两个看门狗都被压住 → 画面永久冻结（真机实测过 66s+）。
          (!st.resyncing || (st.resyncingMs || 0) > RESYNC_GIVEUP_MS) &&
          st.videoStallMs > STALL_SILENT_MS &&
          st.audioBytes > 0 &&
          st.audioBytes !== (this._lastAvAudioBytes || 0) &&
          !this.commentsOpen
        ) {
          if (cooldownOk && quotaOk) {
            this._avRecoverAt = now;
            this._avRecoverCount = (this._avRecoverCount || 0) + 1;
            logWarn(
              '[bili] A/V stall: video ' + st.videoStallMs + 'ms 无新帧但音频在播 → 原地恢复' +
              '（第 ' + this._avRecoverCount + '/' + WATCHDOG_MAX_RECOVER + ' 次）pos=' + st.positionMs
            );
            this.play.note = '音画不同步，正在恢复…';
            this.tryRecover(myGen, st, 'av');
          } else if (!quotaOk && !this._avQuotaWarned) {
            this._avQuotaWarned = true;
            logWarn('[bili] A/V stall 自愈配额已用尽（' + WATCHDOG_MAX_RECOVER + ' 次）→ 不再动手，交给用户');
            this.play.note = '画面已停滞，可返回重进';
          }
        }
        // 僵尸涓流看门狗：视频停帧 ≥25s 且音频字节也不再增长 = 双链路假死
        // （TCP 涓流让 rw_timeout 永不触发，实测可冻结 60s+）。同样先原地恢复。
        if (
          !screenOff &&
          !audioOnlyMode &&
          !seekBusy &&
          !liveReconnecting &&
          st.state === 'playing' &&
          !st.gateActive &&
          (!st.resyncing || (st.resyncingMs || 0) > RESYNC_GIVEUP_MS) &&
          st.videoStallMs > HARD_STALL_MS &&
          st.audioBytes === (this._lastAvAudioBytes || 0) &&
          !this.commentsOpen
        ) {
          if (cooldownOk && quotaOk) {
            this._avRecoverAt = now;
            this._avRecoverCount = (this._avRecoverCount || 0) + 1;
            logWarn(
              '[bili] hard stall: video ' + st.videoStallMs + 'ms 无帧且音频冻结 → 原地恢复' +
              '（第 ' + this._avRecoverCount + '/' + WATCHDOG_MAX_RECOVER + ' 次）'
            );
            this.play.note = '网络不稳定，正在重连…';
            this.tryRecover(myGen, st, 'hard');
          } else if (!quotaOk && !this._hardQuotaWarned) {
            this._hardQuotaWarned = true;
            logWarn('[bili] hard stall 自愈配额已用尽（' + WATCHDOG_MAX_RECOVER + ' 次）→ 不再动手');
            this.play.note = '网络异常，可返回重进';
          }
        }
        this._lastAvAudioBytes = st.audioBytes;
        /* ---------- seek 的「定位中…」（P0-2 要求 2） ----------
         * seek 受理后画面要到首帧才换（实测 500~600ms），这段窗口里：
         *   1) 必须显示「定位中…」——不能是「加载中…」，也不能是黑屏无提示；
         *   2) 不能被下面「无画面帧 → 加载中…」覆盖（seek 期间 frames 会短暂停涨/归零）；
         *   3) 不能触发看门狗（seek 本身会让 videoStallMs 增长，属正常）。
         * 判据见 play_session.js 的 seekNoteDone()：**必须先看到 st.seekPending 落回
         * false**（= native 的 do_seek 真的跑完），再看帧数/落点。为什么不能只看
         * frames 增长（旧实现的真 bug，真机 23:12:51 复现）：seek 下发后约 200ms 内
         * 旧管线仍在出帧（native 还在 debounce），帧数一涨就被误判成"首帧已到"，
         * 于是下一轮 tick 用 native 的**旧**位置覆盖刚写下的落点 → 进度条往左弹一下。
         * 4s 兜底收起，避免弱网下把用户困在提示里。 */
        if (this._seekNoteAt > 0) {
          const waited = Date.now() - this._seekNoteAt;
          if (st.seekPending === true) this._seekSawPending = true;
          /* 【3.6.3 修「拖完进度条字幕先出、画面后到」】真机日志每条都是
           *   seek 首帧到达 耗时=1187~1838ms frames=0 pos=… target=… frozen=1
           * 也就是判据成立那一刻 native 的帧计数还是 0。原因是 do_seek 收尾顺序
           * （session.c:4255 起）patch_position → patch_seek(0) → pb2_probe_reset()：
           * pending 落回与「帧计数归零」是同一瞬间，而 nearTarget 又恒真（位置已
           * 被 patch 成落点），于是「首帧到达」在真正出帧前 0.3~1.2s 就成立 → 字幕
           * 门禁被提前解除，用户看到字幕先张嘴、画面还在黑。
           * 加一条硬判据：新管线必须真的吐过帧。probe_reset 保证帧计数从 0 起算，
           * frames>0 就等价于「新管线已经出帧」——这才是用户说的「等画面」。 */
          const frameReady = Number(st.frames) > 0;
          if (
            (frameReady &&
            seekNoteDone(st, this._seekFrames0, this._seekNoteTarget, SEEK_LAND_NEAR_MS, this._seekSawPending)) ||
            (audioOnlyMode && !st.seekPending && seekNoteDone(st, this._seekFrames0, this._seekNoteTarget, SEEK_LAND_NEAR_MS, this._seekSawPending))
          ) {
            logWarn(
              '[bili] seek 首帧到达 耗时=' + waited + 'ms frames=' + st.frames +
              ' pos=' + st.positionMs + ' target=' + this._seekNoteTarget +
              /* 【3.5.32】把字幕锚点一起打出来：拖完进度条后字幕错位是用户报过
               * 的 bug，修法是让 _ccAnchor 跟着落点走。这行是它在真机上唯一可观测
               * 的证据 —— 若 anchor 与 pos 差得远，说明又有人把锚点重建漏在了某个
               * 分支里。 */
              ' cc=' + Math.round(this.cc.posMs) +
              ' anchor=' + (this._ccAnchor ? Math.round(this._ccAnchor.pos) : -1) +
              ' ccDelta=' + (this._ccAnchor ? Math.round(this._ccAnchor.pos - st.positionMs) : 0) +
              ' frozen=' + (this._ccAnchor && this._ccAnchor.frozen ? 1 : 0)
            );
            this._seekNoteAt = 0;
            this._seekSawPending = false;
            /* 【3.6.1】首帧到了就立刻按 native 的真实位置重锚一次，不要等下一个
             * tick（1s）—— 这段窗口里 subtitleText() 因为 _seekNoteAt>0 是空白的，
             * 若还等 tick 才能重锚，画面出来了字幕却要继续空 1s 才出现。
             * 用 st.positionMs（不是 goal）：关键帧对齐后 native 报的位置才是真落点。 */
            this._ccAnchor = {
              pos: Math.max(0, Math.floor(st.positionMs || 0)),
              at: Date.now(),
              frozen: st.state !== 'playing'
            };
            /* 【3.6.7】按「首次打开字幕」的做法同步写 cc.posMs（同 onCcToggle / reopenAt），
             * 不等 250ms 字幕钟下一拍。 */
            this.cc.posMs = this._ccAnchor.pos;
            if (this.play.note === '定位中…') this.play.note = '';
          } else if (waited > SEEK_NOTE_TIMEOUT_MS) {
            logWarn(
              '[bili] seek 等首帧超时 ' + waited + 'ms（frames=' + st.frames +
              ' pos=' + st.positionMs + ' target=' + this._seekNoteTarget +
              ' pending=' + (st.seekPending === true ? 1 : 0) + '）→ 收起提示'
            );
            this._seekNoteAt = 0;
            this._seekSawPending = false;
            /* 【3.6.1】超时分支同样要重锚，否则字幕会在「画面还在目标附近乱跳」时
             * 按 seekTo 写下的 goal 张嘴（真机 12:24:01：target=163722 但 pos=529801，
             * 差 6 分钟）。这里一律按 native 报的位置重建，再交给下一 tick 接管。 */
            this._ccAnchor = {
              pos: Math.max(0, Math.floor(st.positionMs || 0)),
              at: Date.now(),
              frozen: st.state !== 'playing'
            };
            /* 【3.6.7】按「首次打开字幕」的做法同步写 cc.posMs（同 onCcToggle / reopenAt），
             * 不等 250ms 字幕钟下一拍。 */
            this.cc.posMs = this._ccAnchor.pos;
            if (this.play.note === '定位中…') this.play.note = '';
          } else {
            seekWaiting = true; // 还在等首帧：保持提示、且不让「加载中」覆盖
          }
        }
        // v2.9.4：**只要还没有任何视频帧就提示「加载中」**。原因（真机诊断实测）：起播门 15s 会
        // 先放行音频（"极弱网先出声"），此时音频已响但画面仍是冻的 → 用户感受正是"画面卡住但声音
        // 正常"。原判据（首帧+位置0+无音频字节）在音频放行后就不成立了，于是画面冻着却没有任何提示。
        // 注意区分：resyncing（视频流重启）走上面的 2.5s 门槛保持静默自愈，避免提示刷屏。
        // seek 等首帧期间（seekWaiting）不覆盖「定位中…」：seek 后 frames 会短暂归零/停涨，
        // 若按这里判定就会把提示改成「加载中…」，用户看到的是"定位"变"加载"，语义错且更焦虑。
        if (seekWaiting) {
          // 保持「定位中…」原样
        } else if (liveReconnecting) {
          /* 直播重连期间画面必然停滞（frames 不再增长），若按下面判定就会挂
           * 「加载中…」，但真实情况是「等几秒就好」—— 语义不同，交给下面的
           * 重连提示统一处理，这里让位。 */
        } else if (!audioOnlyMode && st.state === 'playing' && st.frames === 0 && !st.resyncing) {
          if (this.play.note !== '加载中…') {
            this.play.note = '加载中…';
            logWarn('[bili] 无画面帧（起播/卡死）→ 加载中…');
          }
        } else if (this.play.note === '加载中…' && st.frames > 0) {
          this.play.note = '';
        }
        /* 位置回写：seek 等首帧期间保持本地乐观值（目标落点），否则 thumb 会被旧的
         * native 位置拉回去，表现为"拖完往左弹一下"。首帧到达后再交回 native。 */
        /* 【3.6.4】回写也用过滤后的 posNow：把 0 毛刺写进 play.positionMs 会连带
         * 污染 onCcToggle 的重锚（它读的就是 play.positionMs）、进度条 thumb、
         * 以及弹幕分片选择。 */
        if (!seekWaiting) this.play.positionMs = posNow;
        this.play.frames = st.frames;
        /* 直播「曾经播起来过」的事实记录（P1-4）：主播下播就在我们点进去的瞬间发生时，
         * 轮询（1s 一次）可能一次都抓不到 playing，只有 idle —— 若不留这条历史，
         * isLiveEnded() 就只能靠 frames>0 兜底（位置不行：直播位置是墙钟，一进页面就有值）。
         * 一旦确认 playing 就置位、会话内不清。 */
        if (isLivePlay && st.state === 'playing' && !this._livePlayed) {
          this._livePlayed = true;
        }
        /* ---------- 直播重连提示（P1-4 的 JS 侧配套） ----------
         * native 直播走 souphttpsrc（timeout=15s、retries=3），最坏 45 秒画面冻住而
         * state 仍是 playing，用户没有任何反馈。native2 在重连开始时 patch_error
         * (PB2_E_LIVE_RECONNECT=17)（**不动 state**），重连成功清零。
         *
         * 这里只负责翻译成提示：出现就挂「直播重连中…」，消失就撤。
         * 只撤自己挂的那句 —— 别把别人（音画恢复/加载中）的提示清掉。 */
        if (isLivePlay) {
          const reconnecting = liveReconnecting;
          if (reconnecting) {
            /* 只在「从没提示过」时挂提示 —— 不覆盖「定位中…」之类更紧急的实时状态
             * 倒是次要；关键是别让每秒一次的 tick 反复重写同一个字符串。 */
            if (this.play.note !== LIVE_RECONNECT_NOTE) {
              this.play.note = LIVE_RECONNECT_NOTE;
            }
            if (!this._liveReconnectLogged) {
              this._liveReconnectLogged = true;
              logWarn(
                '[bili] live reconnect（直播重连中）code=' + st.lastError +
                ' msg=' + (st.lastErrorMsg || '') + ' pos=' + st.positionMs
              );
            }
          } else {
            /* 只撤自己挂的那句 —— 别把「加载中…」「音画不同步…」的提示清掉。 */
            if (this.play.note === LIVE_RECONNECT_NOTE) this.play.note = '';
            /* 日志标志必须无条件复位：提示可能已被上面的「加载中…」覆盖，
             * 若只跟着 note 复位，下一次重连就再也打不出日志了。 */
            if (this._liveReconnectLogged) {
              this._liveReconnectLogged = false;
              logWarn('[bili] live reconnect 已恢复 pos=' + st.positionMs + ' frames=' + st.frames);
            }
          }
        }
        if (st.state === 'ended') {
          this.play.state = 'ended';
          this.play.note = ''; // 播完时清掉残留提示。
          this.syncCloudHistory(0, { session: this.play.session, finished: true, force: true });
          /* 互动片段：native 先报 ended（EOS 到了但位置没到 dur）也要进连播/等选择，
           * 否则会停在一个没有选项的最后一帧。 */
          this.handleSegmentEnd();
          /* 播完要让控件回来：否则隐藏控件后播完，用户既看不到"已播完"
           * 也没有重播/拖回去的入口。 */
          this.syncChromeForState();
          this.stopPoll();
          logWarn('[bili] video ended frames=' + st.frames);
        } else if (st.state === 'paused') {
          this.play.state = 'paused';
          /* 可能被系统/后台暂停：同样要让控件（暂停标记）出现。setChrome 幂等，
           * 状态没变时不会重复下发 setVideoRect。 */
          this.syncChromeForState();
        } else if (st.state === 'playing') {
          this.play.state = 'playing';
          const curSess = this.play && this.play.session;
          if (curSess && !isLivePlay && st.frames > 0 && Date.now() - (this._histReportAt || 0) >= HISTORY_REPORT_INTERVAL_MS) {
            const secNow = Math.max(0, Math.floor((st.positionMs || 0) / 1000));
            const keyNow = (curSess.aid || 0) + ':' + (curSess.cid || 0);
            if (keyNow !== this._histReportKey || Math.abs(secNow - (this._histReportSec || 0)) >= 5) {
              this.syncCloudHistory(secNow, { session: curSess });
            } else {
              this._histReportAt = Date.now();
            }
          }
          /* 进/出全屏如果发生在取流中（loading），那一轮 setVideoRect 会被
           * applyVideoGeometry 的"没出画面就不改矩形"挡掉。这里按当时记下的
           * 原因补一次（必须是 full-*，控件显隐不需要补）。 */
          if (this._rectDirty) {
            this._rectDirty = false;
            const pending = this._rectPendingReason || '';
            this._rectPendingReason = '';
            if (pending.indexOf('full-') === 0 || pending === 'cc') {
              this.applyVideoGeometry(pending);
            }
          }
        }
      };
      /* tick 是 async 的，里面任何一次抛错都会变成「未处理的 promise 拒绝」：
       * 后面半段（位置回写 / 末尾判据 / 状态跟随）静默不执行，界面看起来就是
       * 「进度条不走、字幕不出、播完没反应」，而日志里只有一行没人看的红字。
       * 真机踩过一次 TDZ（见 tick 里 seekWaiting 的注释），所以这里显式兜住并打点：
       * 保证下一个 1s 还能照常跑，且事故在日志里留下可检索的一行。 */
      this._poll = setInterval(() => {
        const p = tick();
        if (p && typeof p.then === 'function') {
          p.then(null, (err) => {
            logWarn('[bili] poll tick 异常（本轮中断，下一轮继续）: ' + ((err && err.message) || err));
          });
        }
      }, 1000);
      this._intervals.add(this._poll);
      /* 字幕位置插值：native 每秒才回一次 positionMs，1s 粒度会让字幕明显不同步。
       * 用「上次状态位置 + 墙钟增量」在 250ms 节拍上推进，暂停/seek 时冻结。 */
      if (this._ccClock) {
        clearInterval(this._ccClock);
        this._intervals.delete(this._ccClock);
      }
      this._ccClock = setInterval(() => {
        /* 弹幕搭这趟车，不另开定时器：它只需要在跨 6 分钟分片时动一次，
         * 其余时候就是一次整数比较。放在字幕的「没开就早退」之前，
         * 因为字幕关着的时候不代表弹幕也关着。 */
        this.tickDm(this._ccAnchor && !this._ccAnchor.frozen
          ? this._ccAnchor.pos + Math.max(0, Date.now() - this._ccAnchor.at)
          : this.play.positionMs);
        if (!this.ccActive && !this.audioCcActive) {
          if (this.cc.posMs !== 0) this.cc.posMs = 0;
          return;
        }
        const a = this._ccAnchor;
        let p = a ? a.pos : this.play.positionMs;
        /* 外推上限 = 一次轮询间隔 + 余量。tick 若被长任务拖住，没有上限就会把
         * 字幕推到很远的地方（实测卡顿时 12 秒）。 */
        if (a && !a.frozen) p = a.pos + Math.min(CC_EXTRAP_MAX_MS, Math.max(0, Date.now() - a.at));
        if (p !== this.cc.posMs) this.cc.posMs = p;
      }, 250);
      this._intervals.add(this._ccClock);
    },
    async onTogglePlay() {
      const st = this.play.state;
      // 未起播时点视频区没有意义动作 —— 以前会写一条「当前不可控制（取流中…）」，
      // 属于用户已经能从画面看出来的多余状态说明（PStore 规则 4），现在静默忽略。
      if (st !== 'playing' && st !== 'paused') return;
      const myGen = this.gen;
      const wasPlaying = st === 'playing';
      const r = await togglePlay(this.makeCtx(myGen), wasPlaying);
      if (this.gen !== myGen) return;
      if (!r.ok) {
        this.play.note = r.message;
        logWarn('[bili] toggle fail: ' + r.message);
        return;
      }
      if (r.state === 'playing' || r.state === 'paused') this.play.state = r.state;
      else this.play.state = wasPlaying ? 'paused' : 'playing';
      this.play.note = '';
      if (this.play.state === 'paused') {
        this.syncCurrentPlaybackHistory();
      }
      /* 暂停必须让控件出现：暂停标记就画在顶部悬浮条里（画面中间压不到，
       * 见 play_chrome.js 顶部的设备约束）。 */
      this.syncChromeForState();
      logWarn('[bili] toggle → ' + this.play.state);
    },
    /* 暂停/播完/出错 → 强制展开控件；播放中保持用户当前选择。
     * 恢复播放时要重新开始"全屏静默收起"的计时（暂停期间是清掉的）。 */
    syncChromeForState() {
      if (chromeForState(this.play.state) === true) {
        this.clearAutoHide(); // 暂停态不该被自动收起
        this.setChrome(true);
        return;
      }
      if (this.play.state === 'playing') this.scheduleAutoHide();
    },
    /* 单击画面空白处：展开/收起整套控件（用户要求）。
     * 暂停态点画面 = 继续播放（B 站习惯：暂停时点画面不会把暂停标记藏起来）；
     * 直播没有控件（无时长、seek 无意义），点画面仍旧是暂停/继续。
     * 全屏态再多一条：控件展开后静默 3.5s 自动收起（见 scheduleAutoHide）。 */
    /* 点画面 = 展开/收起控件（暂停态点画面 = 继续播）。
     *
     * 【连点闸】`.pvideo` 和 `<hole>` 都绑了 click（falcon 的点击不一定从子节点
     * 冒泡，只绑父级会有一半面积点不动，见模板注释）。代价是真机上有机会**两个
     * 都收到** —— 一次物理点击 toggle 两次 = 等于没变，却下发两次 setVideoRect。
     * 300ms 内的重复点击只认第一次：手感上"点一下"就是一次，而连点这种设备
     * 抖动/双击习惯不会再让画面矩形来回抖。
     * （另一半保险在 applyVideoGeometry：几何没变就一次都不下发。） */
    onVideoTap() {
      const now = Date.now();
      const st = this.play.state;
      if (st === 'loading') return; // 取流中不抢交互，避免误触
      /* 同一次物理点击会被 .pvideo 与 <hole> 各收一次（falcon 的点击不一定从子
       * 节点冒泡，所以两个都必须绑）。不先把这个重复判掉，它会被当成一次真正的
       * 双击 → 点一下就暂停。60ms 内丢弃重复事件；真人双击的两下间隔普遍
       * 120~250ms，不会被误吞。 */
      if (now - (this._tapAt || 0) < 60) return;
      this._tapAt = now;
      if (now < (this._pinchSuppressUntil || 0)) return;
      /* 双击仲裁：第一击不立即生效，挂一个延时；延时内又来一击 = 暂停/播放，
       * 否则延时到期才切沉浸态。 */
      if (this._tapT) {
        clearTimeout(this._tapT);
        this._timers.delete(this._tapT);
        this._tapT = 0;
        this.onTogglePlay();
        return;
      }
      const t = setTimeout(() => {
        this._timers.delete(t);
        this._tapT = 0;
        this.setChrome(!this.ui.chrome);
      }, TAP_DELAY_MS);
      this._tapT = t;
      this._timers.add(t);
    },
    onToggleFullscreen() {
      this.setSide(!this.ui.side);
    },
    clearPinchState() {
      this._pinchPointers = {};
      this._pinch = null;
      this._zoomPending = false;
      if (this._zoomThrottleT) {
        clearTimeout(this._zoomThrottleT);
        if (this._timers) this._timers.delete(this._zoomThrottleT);
        this._zoomThrottleT = 0;
      }
      if (this._pinchNoteT) {
        clearTimeout(this._pinchNoteT);
        if (this._timers) this._timers.delete(this._pinchNoteT);
        this._pinchNoteT = 0;
      }
    },
    showZoomNote(scale, promptFull) {
      const pct = Math.round(scale * 100);
      const txt = promptFull
        ? '请全屏后再放大（单击画面）'
        : ('画面大小 ' + pct + '%');
      this._zoomNoteText = txt;
      this.play.note = txt;
      if (this._pinchNoteT) {
        clearTimeout(this._pinchNoteT);
        this._timers.delete(this._pinchNoteT);
        this._pinchNoteT = 0;
      }
      const t = setTimeout(() => {
        this._timers.delete(t);
        this._pinchNoteT = 0;
        if (this.play.note === this._zoomNoteText) this.play.note = '';
      }, promptFull ? 1800 : 1500);
      this._pinchNoteT = t;
      this._timers.add(t);
    },
    async flushZoomGeometry() {
      if (this._zoomBusy) {
        this._zoomPending = true;
        return;
      }
      this._zoomBusy = true;
      try {
        await this.applyVideoGeometry('zoom');
      } finally {
        this._zoomBusy = false;
        if (this._zoomPending) {
          this._zoomPending = false;
          this.flushZoomGeometry();
        }
      }
    },
    async scheduleZoomGeometry(immediate) {
      if (this.mode !== 'play') return;
      if (immediate) {
        if (this._zoomThrottleT) {
          clearTimeout(this._zoomThrottleT);
          this._timers.delete(this._zoomThrottleT);
          this._zoomThrottleT = 0;
        }
        this.flushZoomGeometry();
        return;
      }
      if (this._zoomThrottleT) return;
      if (this.play.state !== 'playing') return;
      const t = setTimeout(() => {
        this._timers.delete(t);
        this._zoomThrottleT = 0;
        this.flushZoomGeometry();
      }, 45);
      this._zoomThrottleT = t;
      this._timers.add(t);
    },
    _pinchPair() {
      const map = this._pinchPointers || {};
      const keys = Object.keys(map);
      if (keys.length < 2) return null;
      const a = map[keys[0]];
      const b = map[keys[1]];
      if (!a || !b) return null;
      return [a, b];
    },
    _startPinch(pair) {
      const d0 = pinchDistance(pair[0], pair[1]);
      if (d0 < 16) return;
      this._pinch = {
        startDist: d0,
        startCenter: pinchCenter(pair[0], pair[1]),
        startScale: this.videoScale,
        startPanX: this.videoPanX,
        startPanY: this.videoPanY,
        lastApplied: this.videoScale,
        lastAppliedPanX: this.videoPanX,
        lastAppliedPanY: this.videoPanY,
        promptFull: false,
        active: false
      };
    },
    _clampFullPan(panX, panY, scale) {
      const s = this.play && this.play.session;
      const isPt = this.isPortraitPlay === true;
      const vw = (s && (isPt ? s.height : s.width)) || (isPt ? 1280 : 640);
      const vh = (s && (isPt ? s.width : s.height)) || (isPt ? 720 : 360);
      const vpW = this.L.num.width;
      const boxH = isPt ? this.L.num.height : this.bands.video;
      const fit = fitLogicalRect(vw, vh, { width: vpW, height: boxH });
      return clampVideoPan(panX, panY, {
        full: true,
        viewportW: vpW,
        viewportH: boxH,
        boxH: boxH,
        scale: scale,
        fitW: fit.width,
        fitH: fit.height
      });
    },
    onVideoTS(e) {
      if (this.mode !== 'play') return;
      const st = this.play.state;
      if (st !== 'playing' && st !== 'paused') return;
      const ts = (e && e.changedTouches) || [];
      if (!ts.length) return;
      const now = Date.now();
      const map = this._pinchPointers || (this._pinchPointers = {});
      Object.keys(map).forEach((k) => {
        if (now - map[k].at > 4000) delete map[k];
      });
      for (let i = 0; i < ts.length; i++) {
        const pt = extractTouchPoint(ts[i]);
        if (!pt) continue;
        map[touchPointerId(ts[i], i)] = { x: pt.x, y: pt.y, at: now };
      }
      const pair = this._pinchPair();
      if (pair && !this._pinch) this._startPinch(pair);
    },
    onVideoTM(e) {
      if (this.mode !== 'play') return;
      const st = this.play.state;
      if (st !== 'playing' && st !== 'paused') return;
      const ts = (e && e.changedTouches) || [];
      if (!ts.length) return;
      const now = Date.now();
      const map = this._pinchPointers || (this._pinchPointers = {});
      for (let i = 0; i < ts.length; i++) {
        const pt = extractTouchPoint(ts[i]);
        if (!pt) continue;
        map[touchPointerId(ts[i], i)] = { x: pt.x, y: pt.y, at: now };
      }
      const pair = this._pinchPair();
      if (!pair) return;
      if (!this._pinch) {
        this._startPinch(pair);
        return;
      }
      if (now - pair[0].at > 2000 || now - pair[1].at > 2000) return;
      const isFull = this.ui.side === true;
      const d = pinchDistance(pair[0], pair[1]);
      const curCenter = pinchCenter(pair[0], pair[1]);
      const next = pinchScaleFromPoints(pair[0], pair[1], this._pinch.startDist, this._pinch.startScale, isFull);
      if (next == null) return;
      const panMoved = isFull && curCenter && this._pinch.startCenter
        ? pinchDistance(curCenter, this._pinch.startCenter) >= 6
        : false;
      if (!this._pinch.active) {
        if (Math.abs(d - this._pinch.startDist) < 6 && Math.abs(next - this._pinch.startScale) < 0.02 && !panMoved) {
          return;
        }
        this._pinch.active = true;
        if (this._tapT) {
          clearTimeout(this._tapT);
          this._timers.delete(this._tapT);
          this._tapT = 0;
        }
      }
      this._pinchSuppressUntil = now + 500;
      const rawOverMax = !isFull && (this._pinch.startScale * (d / this._pinch.startDist) > 1.03 ||
        (next >= 1 && d > this._pinch.startDist && this._pinch.startScale >= 1));
      if (rawOverMax) this._pinch.promptFull = true;
      let nextPanX = 0;
      let nextPanY = 0;
      if (isFull && curCenter && this._pinch.startCenter) {
        const rawPan = pinchPanFromPoints(
          this._pinch.startCenter,
          curCenter,
          { x: this._pinch.startPanX, y: this._pinch.startPanY },
          this._pinch.startScale,
          next,
          { x: this.L.num.width / 2, y: (this.isPortraitPlay ? this.L.num.height : this.bands.video) / 2 }
        );
        const clamped = this._clampFullPan(rawPan.x, rawPan.y, next);
        nextPanX = clamped.x;
        nextPanY = clamped.y;
      }
      const changed = next !== this.videoScale || nextPanX !== this.videoPanX || nextPanY !== this.videoPanY;
      if (changed) {
        this.videoScale = next;
        this.videoPanX = nextPanX;
        this.videoPanY = nextPanY;
        this._pinch.promptFull = this._pinch.promptFull || rawOverMax;
        const needSync = Math.abs(next - this._pinch.lastApplied) >= 0.008 ||
          Math.abs(nextPanX - this._pinch.lastAppliedPanX) >= 2 ||
          Math.abs(nextPanY - this._pinch.lastAppliedPanY) >= 2;
        if (needSync) {
          this._pinch.lastApplied = next;
          this._pinch.lastAppliedPanX = nextPanX;
          this._pinch.lastAppliedPanY = nextPanY;
          this.scheduleZoomGeometry(false);
        }
      }
    },
    onVideoTE(e) {
      this._finishVideoTouch(e, false);
    },
    onVideoTC(e) {
      this._finishVideoTouch(e, true);
    },
    _finishVideoTouch(e, canceled) {
      const ts = (e && e.changedTouches) || [];
      const map = this._pinchPointers || {};
      if (canceled && !ts.length) {
        this._pinchPointers = {};
      } else {
        for (let i = 0; i < ts.length; i++) {
          delete map[touchPointerId(ts[i], i)];
        }
      }
      if (this._pinch && Object.keys(this._pinchPointers || {}).length < 2) {
        const wasActive = this._pinch.active;
        const startScale = this._pinch.startScale;
        const promptFull = this._pinch.promptFull === true;
        this._pinch = null;
        if (wasActive) {
          const isFull = this.ui.side === true;
          this._pinchSuppressUntil = Date.now() + 450;
          if (this._tapT) {
            clearTimeout(this._tapT);
            this._timers.delete(this._tapT);
            this._tapT = 0;
          }
          const snapped = snapVideoScale(this.videoScale, isFull);
          if (snapped !== this.videoScale) this.videoScale = snapped;
          if (isFull) {
            if (this.videoScale === 1 && Math.abs(this.videoPanX) <= 8 && Math.abs(this.videoPanY) <= 8) {
              this.videoPanX = 0;
              this.videoPanY = 0;
            } else {
              const clamped = this._clampFullPan(this.videoPanX, this.videoPanY, this.videoScale);
              this.videoPanX = clamped.x;
              this.videoPanY = clamped.y;
            }
          } else {
            this.videoPanX = 0;
            this.videoPanY = 0;
          }
          if (Math.abs(this.videoScale - startScale) >= 0.01 || promptFull) {
            this.showZoomNote(this.videoScale, promptFull && !isFull && this.videoScale >= 1);
          }
          this.scheduleZoomGeometry(true);
          logWarn('[zoom] scale=' + this.videoScale + ' pan=' + this.videoPanX + ',' + this.videoPanY);
          const zt = setTimeout(() => {
            this._timers.delete(zt);
            this.refreshZoomStat();
          }, 200);
          this._timers.add(zt);
        }
      }
    },
    async refreshZoomStat() {
      try {
        const st = await player.zoomStat();
        if (!st || st.ok === false) return;
        logWarn('[zoom] stat path=' + st.path + ' err=' + st.err +
          ' buf=' + st.bufW + 'x' + st.bufH);
        if (st.path === 1 || st.path === 0) return;
        if (!this._zoomNoteText || !this.play.note) return;
        const tag = st.path === 2 ? ' ·仅缩放' : (' ·未生效' + (st.err || 0));
        this._zoomNoteText = this._zoomNoteText + tag;
        this.play.note = this._zoomNoteText;
      } catch (e) { /* 老 native 无此导出：忽略 */ }
    },
    /* 控件收起时顶栏/控制条只剩纯黑占位：点这两条也要能把控件叫回来。
     * 真机反馈「全屏后点下方不出进度条」—— 那 32px 当时既没有进度条、
     * 也没有绑点击，点了当然没反应。 */
    onBarTap() {
      if (this.play.state === 'loading') return;
      if (!this.ui.chrome) this.setChrome(true);
    },
    /* 顶部条的快进/快退（参考系统播放器的六档跳转：-10m/-1m/-10s/+10s/+1m/+10m）。
     * 笔尖拖进度条本来就不精确，分钟级跳转对 20 分钟以上的稿件很实用；这里取
     * 中间四档（±10s / ±1m）—— 中列 457 宽，6 个按钮会挤掉标题。
     * 目标位置由 seekGoal 钳到 [0, dur-1s]，右端留 1s 免得停在 dur 触发"播完"。 */
    async onSeekStep(deltaMs) {
      const s = this.play.session;
      const st = this.play.state;
      if (!s || !(s.durationMs > 0)) {
        this.play.note = '时长未知，无法定位';
        return;
      }
      if (st !== 'playing' && st !== 'paused') return;
      const goal = seekGoal(this.play.positionMs, s.durationMs, deltaMs);
      await this.seekTo(goal);
    },
    async onSeek(deltaSec) {
      const s = this.play.session;
      const st = this.play.state;
      if (st !== 'playing' && st !== 'paused') {
        this.play.note = '尚未起播';
        return;
      }
      if (!s || !(s.durationMs > 0)) {
        this.play.note = '时长未知，无法定位';
        return;
      }
      const myGen = this.gen;
      this.play.note = '定位中…';
      this._seekFrames0 = this.play.frames || 0;
      this._seekNoteAt = Date.now();
      this._seekNoteTarget = 0; // 落点未定，靠帧数判完成
      this._seekSawPending = false;
      const r = await seekBy(this.makeCtx(myGen), this.play.positionMs, s.durationMs, deltaSec * 1000);
      if (this.gen !== myGen) return;
      if (!r.ok) {
        this._seekNoteAt = 0;
        this.play.note = r.message;
        logWarn('[bili] seek fail: ' + r.message);
        return;
      }
      this.play.positionMs = r.positionMs;
      this.syncCloudHistory(Math.floor((r.positionMs || 0) / 1000), { session: s, force: true });
      this._seekNoteTarget = Number(r.target) > 0 ? Number(r.target) : Number(r.positionMs) || 0;
      // 「定位中…」交给 startPoll 的首帧判据清（见 tick 的 seekNote 段），不在这里清
      logWarn('[bili] seek ' + (deltaSec > 0 ? '+' : '') + deltaSec + 's → pos=' + r.positionMs + 'ms');
    },
    /* 播放态右栏只有评论区；点收藏按钮时用收藏夹覆盖层顶掉它（m07040-5）。
       覆盖层不遮挡视频（视频在 KMS 平面），切换时不暂停 render。 */
    openComments() {
      if (this.mode === 'play') {
        this.favOverlay = false;
        this.ensureReply();
        return;
      }
      if (this.commentsOpen) return;
      const ctx = this.replyCtx || { oid: 0, type: 1 };
      const ready = ctx.oid > 0;
      // 面板先开、再补数据：以前这里是「无 oid 直接 return」，而 oid 只在 openVideo **成功**路径
      // 才会被写入 → 播放器起不来（如 X6 Pro 的 PLAYER_NATIVE_MISSING）时评论区成了死路，
      // 表现是点按钮毫无反应。现在改为：面板打开 + 若无 oid 用 bvid 补一次 view 拿 aid。
      this.commentsOpen = true;
      if (ready) return;
      this.resolveReplyCtx();
    },
    // 评论 oid 兜底解析：feed 层不带 aid，正常靠 openVideo 成功时回传的 session.aid；
    // 播放失败 / 直播 / 图文异常时这里按 bvid 现取一次（x/web-interface/view 已在播放链用过，有缓存）。
    async resolveReplyCtx() {
      const bvid = (this.play.session && this.play.session.bvid) || '';
      if (!/^BV[0-9A-Za-z]{10}$/.test(bvid)) {
        this.replyLoading = false;
        this.replyStatus = '评论暂不可用（拿不到稿件号）';
        return;
      }
      const myGen = this.gen;
      this.replyLoading = true;
      this.replyStatus = '评论加载中…';
      let v = { ok: false };
      try {
        v = await this.client.fetchView(bvid);
      } catch (e) {
        logWarn('[bili] replyCtx view fail: ' + (e && e.message));
      }
      if (this.gen !== myGen) return;
      const aid = (v && v.ok && v.aid) || 0;
      if (!(aid > 0)) {
        this.replyLoading = false;
        this.replyStatus = '评论加载失败（拿不到稿件号）';
        return;
      }
      this.replyCtx = { oid: aid, type: 1 };
      logWarn('[bili] replyCtx resolved aid=' + aid + ' bvid=' + bvid);
      await this.loadReplies(aid, 1); // loadReplies 内部会自己置 loading 状态
    },
    closeComments() {
      if (!this.commentsOpen) return;
      this.commentsOpen = false;
      /* 【3.5.33】关闭面板必须同时退出评论详情（用户 m02401-2）。
       * 否则图文态点了「返回图文」、再点图标栏重新打开评论时，replyDetail
       * 还留着上一条 —— 面板一开就直接是详情页，用户看不到评论列表。
       * 播放态靠 resetExtras() 兜，但图文态不走 openVideo，必须在这里清。 */
      this.replyDetail = null;
      this.replyOpen = { root: 0, items: [], shown: 0, page: 1, noMore: false, loading: false };
    },

    /* ---------- 左图标栏 ---------- */
    // 返回：播放态走 onBack（停会话回列表），图文态走 onBackArticle（回搜索结果）
    onIbarBack() {
      if (this.mode === 'article') this.onBackArticle();
      else this.onBack();
    },
    async loadLiveAnchorFace(mid, myGen) {
      try {
        const card = await fetchSpaceCard(this.client, mid);
        if (this.gen !== myGen || !card || !card.ok) return;
        const s = this.play && this.play.session;
        if (!s || !s.live) return;
        this.play.session = Object.assign({}, s, {
          upFace: card.face || s.upFace || '',
          up: s.up || card.name || ''
        });
      } catch (e) {
        /* 头像补拉失败不影响直播播放 */
      }
    },
    // 播放页「系统播放」按钮：单次调用系统播放器，不改动设置里的默认播放器选项
    async onOpenInSystemPlayer() {
      const s = (this.play && this.play.session) || {};
      if (s.live) return;
      const item = s.live
        ? { kind: 'live', roomid: s.roomid || 0, title: this.infoTitle || s.title || '', up: s.up || '', upMid: s.upMid || 0, cover: s.cover || '' }
        : {
            bvid: s.bvid || '',
            cid: s.cid || 0,
            useCid: !!(s.cid > 0),
            title: this.infoTitle || s.title || '',
            up: s.up || '',
            upMid: s.upMid || 0,
            cover: s.cover || ''
          };
      if (!item.live && !item.bvid) return;
      this.syncCurrentPlaybackHistory();
      const myGen = ++this.gen;
      this.stopPoll();
      this.stopKeepScreen();
      this.play = Object.assign({}, this.play, { state: 'loading', note: '正在调用系统播放器…' });
      this.startLoadingAnim();
      const ctx = this.makeCtx(myGen);
      await closeSession(ctx);
      if (this.gen !== myGen) return;
      await this.playViaSystemPlayer(myGen, item);
    },
    async playViaSystemPlayer(myGen, item) {
      this.play.note = '正在调用系统播放器…';
      const ctx = this.makeCtx(myGen);
      const sr = await resolveSystemVideoUrl(ctx, item);
      if (this.gen !== myGen) return;
      if (!sr.ok) {
        if (sr.stage === 'cancel') return;
        this.play.state = 'error';
        this.play.note = describePlayError(sr);
        this.stopLoadingAnim();
        logWarn('[bili] system open fail stage=' + sr.stage + ': ' + sr.message);
        return;
      }
      this.stopLoadingAnim();
      const histBvid = sr.live ? 'live:' + (sr.roomid || item.roomid || 0) : item.bvid;
      this.history = pushHistory(
        this.history,
        {
          bvid: histBvid,
          cid: sr.cid || 0,
          title: sr.title || item.title || '',
          up: sr.up || item.up || '',
          cover: item.cover || '',
          durationSec: Math.floor((sr.durationMs || 0) / 1000),
          at: Date.now()
        },
        Date.now()
      ).items;
      saveHistory({ version: 1, items: this.history });
      const route = await player.syncSystemPlayerAudioRoute(this.$refs && this.$refs.sysAudioBridge);
      if (this.gen !== myGen) return;
      if (route && route.ok) {
        logWarn('[bili] system player audio route preset type=' + route.type + (route.mac ? ' mac=' + route.mac : ''));
      }
      const lr = player.launchSystemPlayer(sr.url, sr.title || item.title || '');
      if (!lr || lr.ok !== true) {
        const reason = lr && lr.message ? lr.message : '';
        this.mode = 'play';
        this.play.state = 'error';
        this.play.note = reason
          ? ('未检测到系统视频播放器或拉起失败（' + reason + '），请切回内置播放器')
          : '未检测到系统视频播放器或拉起失败，请切回内置播放器';
        logWarn('[bili] system player launch fail: ' + this.play.note);
        return;
      }
      this.mode = this._playBackMode === 'space' ? 'space' : 'browse';
      this.play = idlePlay();
      logWarn('[bili] system player launch ' + histBvid + ' qn=' + sr.qn);
    },
    // 图文态图标栏的评论开关
    toggleArticleComments() {
      if (this.commentsOpen) this.closeComments();
      else this.openComments();
    },

    /* ---------- 播放页右栏：评论区 + 收藏夹覆盖层 ---------- */
    // 打开收藏夹覆盖层（点左栏收藏按钮）
    openFavOverlay() {
      this.favOverlay = true;
      this.loadFavFolders();
    },
    // 退出收藏夹覆盖层 → 回到评论区
    closeFavOverlay() {
      this.favOverlay = false;
      this.ensureReply();
    },
    // 当前稿件 aid：优先播放会话回传的，其次评论上下文（起播失败时靠 bvid 补解析过）
    playAid() {
      const s = this.play.session || {};
      const a = Math.floor(Number(s.aid) || 0);
      if (a > 0) return a;
      return Math.floor(Number(this.replyCtx && this.replyCtx.oid) || 0);
    },
    // 评论区就位：已有 oid 直接拉，没有就走 bvid → view 兜底解析
    async ensureReply() {
      const ctx = this.replyCtx || { oid: 0, type: 1 };
      if (ctx.oid > 0) {
        if (!this.replies.length && !this.replyLoading) await this.loadReplies(ctx.oid, ctx.type);
        return;
      }
      await this.resolveReplyCtx();
    },
    // csrf（bili_jct）：点赞/投币/收藏都要带
    async csrfToken() {
      try {
        const sess = await loadSession();
        return (sess && sess.login && sess.login.bili_jct) || '';
      } catch (e) {
        return '';
      }
    },
    // 互动状态回读（点赞/投币/收藏夹选中态）
    async refreshAct() {
      const aid = this.playAid();
      if (!(aid > 0)) return;
      const myGen = this.gen;
      const r = await fetchViewState(this.client, aid);
      if (this.gen !== myGen) return;
      if (!r.ok) return;
      this.act.like = r.like;
      this.act.coin = r.coin;
      this.act.fav = !!r.favorite;
      // 左栏计数徽标（全站总数，不是本人状态）
      this.act.likeCount = r.likeCount || 0;
      this.act.coinCount = r.coinCount || 0;
      this.act.favCount = r.favCount || 0;
      // 简介来自 /x/web-interface/view 的 data.desc（列表项里没有），拿到就补进 session
      if (r.desc && this.play.session && !this.play.session.desc) {
        this.play.session = Object.assign({}, this.play.session, { desc: r.desc });
      }
    },
    async onToggleLike() {
      if (this.act.busy) {
        logWarn('[bili] like skip: busy');
        return;
      }
      const aid = this.playAid();
      if (!(aid > 0)) {
        this.act.status = '拿不到稿件号';
        logWarn('[bili] like skip: noaid');
        return;
      }
      const myGen = this.gen;
      const csrf = await this.csrfToken();
      if (this.gen !== myGen) return;
      if (!csrf) {
        this.act.status = '需要登录后才能点赞';
        logWarn('[bili] like skip: nocsrf');
        return;
      }
      const on = !(this.act.like > 0);
      this.act.busy = true;
      const r = await setLike(this.client, aid, on, csrf);
      if (this.gen !== myGen) return;
      this.act.busy = false;
      if (!r.ok) {
        this.act.status = '点赞失败：' + r.message;
        logWarn('[bili] like fail stage=' + r.stage + ' code=' + r.code);
        return;
      }
      this.act.like = on ? 1 : 0;
      this.act.likeCount = Math.max(0, (this.act.likeCount || 0) + (on ? 1 : -1));
      this.act.status = on ? '已点赞' : '已取消赞';
      logWarn('[bili] like → ' + this.act.like);
    },
    async onAddCoin() {
      /* 【3.5.10】四个早退分支以前**一行日志都没有**，设备日志里连
       * `POST /x/web-interface/coin/add` 都查不到（= 根本没进网络），完全没法定位。
       * 现在每个分支都打一行 `[bili] coin skip: ...`，并带上判定所需的原始值。 */
      if (this.act.busy) {
        logWarn('[bili] coin skip: busy');
        return;
      }
      const aid = this.playAid();
      if (!(aid > 0)) {
        this.act.status = '拿不到稿件号';
        logWarn('[bili] coin skip: noaid session=' + JSON.stringify(this.play.session && this.play.session.aid) +
          ' ctxOid=' + (this.replyCtx && this.replyCtx.oid));
        return;
      }
      if (this.act.coin >= 2) {
        this.act.status = '已投满 2 枚';
        logWarn('[bili] coin skip: full coin=' + this.act.coin + ' aid=' + aid);
        return;
      }
      const myGen = this.gen;
      const csrf = await this.csrfToken();
      if (this.gen !== myGen) return;
      if (!csrf) {
        this.act.status = '需要登录后才能投币';
        logWarn('[bili] coin skip: nocsrf');
        return;
      }
      this.act.busy = true;
      logWarn('[bili] coin post aid=' + aid + ' multiply=1');
      const r = await addCoin(this.client, aid, 1, false, csrf);
      if (this.gen !== myGen) return;
      this.act.busy = false;
      if (!r.ok) {
        this.act.status = '投币失败：' + r.message;
        logWarn('[bili] coin fail stage=' + r.stage + ' code=' + r.code + ' msg=' + r.message);
        return;
      }
      this.act.coin = Math.min(2, this.act.coin + 1);
      this.act.coinCount = (this.act.coinCount || 0) + 1;
      this.act.status = '已投 ' + this.act.coin + ' 枚';
      logWarn('[bili] coin ok → ' + this.act.coin);
    },
    async loadFavFolders() {
      const aid = this.playAid();
      if (!(aid > 0)) {
        this.favStatus = '拿不到稿件号';
        return;
      }
      const mid = (this.profile && this.profile.mid) || 0;
      if (!(mid > 0)) {
        this.favStatus = '需要登录后才能收藏';
        return;
      }
      this.favStatus = '加载中…';
      const myGen = this.gen;
      // 收藏夹列表的 fav_state 是「该夹是否含此稿件」——list-all 不带 rid 时恒为 0，
      // 所以选中态判断不了具体夹，这里按整稿收藏态（act.fav）兜底标注。
      const r = await fetchFavFolders(this.client, mid);
      if (this.gen !== myGen) return;
      if (!r.ok) {
        this.favStatus = '收藏夹加载失败：' + r.message;
        return;
      }
      this.favFolders = r.items;
      if (r.needLogin) this.favStatus = '需要登录后才能收藏';
      else if (!r.items.length) this.favStatus = '还没有收藏夹 · 请先在手机端创建';
      else this.favStatus = this.act.fav ? '已收藏 · 点一行可移出' : '点一行加入该收藏夹';
    },
    async onFavPick(f) {
      if (!f || this.act.busy) return;
      const aid = this.playAid();
      if (!(aid > 0)) return;
      const myGen = this.gen;
      const csrf = await this.csrfToken();
      if (this.gen !== myGen) return;
      if (!csrf) {
        this.favStatus = '需要登录后才能收藏';
        return;
      }
      this.act.busy = true;
      const r = await dealFav(this.client, aid, f.has ? [] : [f.id], f.has ? [f.id] : [], csrf);
      if (this.gen !== myGen) return;
      this.act.busy = false;
      if (!r.ok) {
        this.favStatus = '操作失败：' + r.message;
        logWarn('[bili] fav deal fail stage=' + r.stage + ' code=' + r.code);
        return;
      }
      // 用户要求 m09254：点击后该收藏夹行**变粉**（favrow-sel）+ **数量 +1**，作为添加成功的反馈。
      // 真机踩坑：falcon 的 QuickJS 运行时里 `this.$set(obj, k, v)` **不会触发重渲染**
      // （实测点了 4 次，日志 n 每次都 +1，但屏幕上的数字和背景色一直不动；
      //  只有退出再进覆盖层、重新 fetch 整个列表后数字才变）。
      // 所以这里改成**替换整个数组**（不可变更新）——引用变了，v-for 必然重渲染。
      const on = !f.has;
      this.favFolders = this.favFolders.map((x) => {
        if (x.id !== f.id) return x;
        return {
          id: x.id,
          title: x.title,
          count: Math.max(0, (Number(x.count) || 0) + (on ? 1 : -1)),
          isDefault: x.isDefault,
          has: on
        };
      });
      this.act.fav = this.favFolders.some((x) => x.has);
      this.act.favCount = Math.max(0, (this.act.favCount || 0) + (on ? 1 : -1));
      this.favStatus = (on ? '已加入「' : '已移出「') + f.title + '」';
      logWarn('[bili] fav ' + (on ? 'add' : 'del') + ' id=' + f.id);
    },

    /* ---------- 进度条：交给原生 <seekbar>（拖动中不下发 seek） ---------- */
    // 3.5.30 起不再自己算触点和画轨道。设备 libfalcon.so 里 <seekbar> 是
    // JQuick::WXExternalSlider（greenui::ExternalSlider 的 holder）：min/max/step/
    // value/activeColor/backgroundColor/handleColor/trackSize/handleSize 全是原生属性，
    // 拖动由 C++ 直接消费 MotionEvent 并逐帧重绘，JS 只在 changing / change 里收整数。
    //
    // 为什么换掉 DOM 版：falcon 的 touchmove 快速滑动会丢事件（实测从 x=100 拖到
    // x=420、应到 80.6%，只收到第 16 步 66%），手指位置与滑块位置天生对不上，
    // 这就是真机上「拖起来一卡一卡」的根因；原生控件不经过 JS 事件队列。
    // 轨道宽仍由 seekTrackW（= seekMetrics(右列宽)）给，DOM 与控件同源。
    /* 图文图片宽度：不改原图比例，只把超过正文可用宽（X6 880 / X7 856）的压回来。
     * 以前模板里写死 880，X7 Pro 上正文 872 宽，图片会顶到右边缘（裁 8px）。 */
    articleImgWNum(dw) {
      const max = this.articleInnerNum;
      const w = Number(dw) > 0 ? Number(dw) : max;
      return w > max ? max : w;
    },
    articleImgW(dw) {
      return this.articleImgWNum(dw) + 'px';
    },
    articleImgHNum(dw, dh) {
      const max = this.articleInnerNum;
      const rawW = Number(dw) > 0 ? Number(dw) : max;
      const rawH = Number(dh) > 0 ? Number(dh) : 240;
      if (rawW > max) {
        return Math.max(40, Math.round((rawH * max) / rawW));
      }
      return rawH;
    },
    articleImgH(dw, dh) {
      return this.articleImgHNum(dw, dh) + 'px';
    },
    /* 拖动中：**只更新本地 seekDragMs，绝不下发 seek**。
     *
     * 旧实现每次 touchmove 都走 onSeek → native seek，一次拖动会打出几十次 seek。
     * v1 的 seek 是"停掉双进程 + 重开 + 重过起播门"，实测阻塞 QuickJS 主线程 4961ms，
     * 拖一下就卡死；v2 的 seek 虽然只阻塞 0.1~25ms，但背靠背 seek 会互相干扰
     * （ADR §6.3：前一次还没 ASYNC_DONE 就来的新 seek 会拖到几秒）。
     * 所以拖动期间一次都不发，松手只发最后一次 —— 天然 debounce 到 0 次中间态。
     *
     * 3.5.30 起事件来源换成原生 seekbar：changing 在拖动中连续来（每次都是
     * 0..seekBarMax 的整数），change 在松手时来一次。两条分支共用同一套下发
     * 纪律，只是不再需要处理"触点坐标"（控件自己算完给了数值）。 */
    onSeekChanging(v) {
      const s = this.play.session;
      const dur = s ? s.durationMs || 0 : 0;
      if (!(dur > 0)) return;
      const ratio = seekRatioFromValue(v, this.seekBarMax);
      if (ratio == null) return;
      this.seekDragMs = Math.round(dur * ratio);
      this.clearAutoHide();
    },
    // 松手：change 的参数就是落点，不再需要"再取一次触点"去纠偏 ——
    // 旧 DOM 版必须重取，是因为 falcon 的 touchmove 快滑会丢事件（实测 x=100→420
    // 只收到第 16 步 66%），落点得靠 touchend 那一下补；原生控件没有这个损耗。
    //
    // 下发纪律不变：整个拖动期间不下发，change 只把落点排进 250ms debounce 队列
    // → 一次拖动最多一次 player.seek()。每次 seek 都要重建管线（实测 500ms+），
    // 连发会让画面连续黑闪。
    async onSeekChange(v) {
      const s = this.play.session;
      const dur = s ? s.durationMs || 0 : 0;
      if (dur > 0) {
        const ratio = seekRatioFromValue(v, this.seekBarMax);
        if (ratio != null) this.seekDragMs = Math.round(dur * ratio);
      }
      const target = this.seekDragMs;
      this.seekDragMs = null;
      if (target == null) {
        this.scheduleAutoHide();
        return;
      }
      /* 250ms 内再来的 release 直接顶掉前一次（不叠加、不排队两套）。 */
      if (this._seekDebounceT) {
        clearTimeout(this._seekDebounceT);
        this._timers.delete(this._seekDebounceT);
        this._seekDebounceT = 0;
      }
      // 取证：拖动期间 onSeekChanging 一次 seek 都没发，这里是唯一的下发入口。
      // 真机拖一次应当只看到 1 行 "seek 排队" + 1 行 "[bili] seekTo"（= 只调 1 次 player.seek）。
      logWarn('[bili] seek 排队 target=' + target + 'ms（debounce ' + SEEK_DEBOUNCE_MS + 'ms，拖动中下发 0 次）');
      this._seekDebounceT = setTimeout(() => {
        this._timers.delete(this._seekDebounceT);
        this._seekDebounceT = 0;
        this.seekTo(target).then(
          () => {},
          (err) => logWarn('[bili] seekTo 异常: ' + (err && err.message))
        );
      }, SEEK_DEBOUNCE_MS);
      this._timers.add(this._seekDebounceT);
      this.scheduleAutoHide();
    },
    /* 绝对定位（拖动结束/点击轨道时用）。P1-7 修复：直接下发目标毫秒。
     *
     * 旧实现 seekBy(positionMs, dur, goal - positionMs)，而 positionMs 来自每秒一次的
     * 轮询快照，最多旧 1s → 落点系统性偏 ±1000ms（defect-inventory P1-7）。
     * 现在走 play_session.seekTo(ctx, goal, dur)，钳制 [0, dur-1s] 在服务层做。
     *
     * 注意：这里**不等首帧**。v2 的 seek 立即返回 {ok,seekPending:true}，画面会在
     * 0.1~13.3ms（ADR §6.3）后自己换；await 只等 JSAPI 受理，不阻塞主线程。 */
    async seekTo(targetMs) {
      const s = this.play.session;
      const st = this.play.state;
      if (!s || !(s.durationMs > 0)) {
        this.play.note = '时长未知，无法定位';
        return;
      }
      /* 播完之后拖动：native 早就 EOS 了，seek 不会再吐帧 —— 真机实测
       * 2026-11-22 00:02:47 把落点排进队列后什么也没发生，用户看到的是
       * 「松手了画面不动」，而提示还写着"尚未起播"（明明刚播完）。
       * 所以播完态的落点改走「用落点重开一路」：与回前台/切全屏共用
       * reopenSession，参数复用 open 那份，不重新取流、不换 CDN。 */
      if (st === 'ended') {
        await this.reopenAt(targetMs);
        return;
      }
      if (st !== 'playing' && st !== 'paused') {
        this.play.note = '尚未起播';
        return;
      }
      const dur = s.durationMs;
      const goal = Math.max(0, Math.min(dur - 1000, Math.floor(Number(targetMs) || 0)));
      const myGen = this.gen;
      /* 立刻显示「定位中…」+ thumb 直接跳到目标位置（本地乐观值）。
       * 为什么不能等 native 回报位置：seek 后要到首帧才会更新 positionMs（500~600ms），
       * 期间如果继续显示旧位置，用户会觉得"拖了没反应"；而每帧轮询回来的位置是旧值，
       * 会让 thumb 往回弹。所以这里先本地写死 seekDragMs 的落点，等轮询追上再交回。 */
      this.play.note = '定位中…';
      this.play.positionMs = goal;
      /* 【3.5.32 修「拖完进度条字幕对不上」】字幕钟（250ms 一次）只认 _ccAnchor，
       * 而 _ccAnchor 以前只在 tick（1s 一次）里重建 —— 于是从松手到下一个 tick
       * 之间，画面已经跳到 goal，字幕却还在按**seek 之前**的旧锚点外推，
       * 差多远取决于当时恰好在哪个 tick 间隙松手。这里直接按落点重锚一次，
       * frozen=true：首帧回来之前不要外推（否则会在「定位中…」里超前）。 */
      this._ccAnchor = { pos: goal, at: Date.now(), frozen: true };
      this._seekFrames0 = this.play.frames || 0;
      this._seekNoteAt = Date.now();
      this._seekNoteTarget = goal;
      this._seekSawPending = false;
      const r = await seekToAbsolute(this.makeCtx(myGen), goal, dur);
      if (this.gen !== myGen) return;
      if (!r.ok) {
        this._seekNoteAt = 0;
        this.play.note = r.message;
        logWarn('[bili] seekTo fail: ' + r.message);
        return;
      }
      this.play.positionMs = r.positionMs;
      this.syncCloudHistory(Math.floor((r.positionMs || 0) / 1000), { session: s, force: true });
      /* 落点已由 native 确认，用**它报回来的**位置重锚（可能与 goal 差几十毫秒）。
       * 【3.6.3】这里**保持冻结**：seekToAbsolute 的 ok 只证明 native 受理了 seek，
       * 画面这时还在重建（真机 1.2~1.8s 后才出帧）。原先在这里 frozen:false，
       * 250ms 的字幕钟立刻按落点外推，字幕比画面先跑 —— 这就是用户报的「字幕
       * 先出、画面后到」。解冻统一交给 tick 的 seek 段（真正出帧那一刻）。 */
      this._ccAnchor = { pos: r.positionMs, at: Date.now(), frozen: true };
      /* 「定位中…」不在这里清 —— 由 startPoll 的首帧判据清（见 tick 里的 seekNote 段）。
       * v2 的 seek 是"立即返回 + 0.1~13ms 后开始重建管线"，返回 ok 时画面还没换，
       * 立刻清提示会露出 500ms 的黑屏/旧画面。 */
      logWarn(
        '[bili] seekTo ' + goal + 'ms → pos=' + r.positionMs + 'ms' +
        (r.pending ? ' (pending)' : '') + ' frames0=' + this._seekFrames0
      );
    },

    /* 播完态的定位：用落点重开一路（不能 seek，见 seekTo 的注释）。
     * 与 reopenForForeground 同一套动作，只是不需要 _bgClosed 那道闸。 */
    async reopenAt(targetMs) {
      const s = this.play.session;
      if (!s || !s.openArgs) {
        this.play.note = '无法重新起播，请返回重开';
        return;
      }
      const myGen = this.gen;
      const rect = await this.buildVideoRect();
      if (this.gen !== myGen) return;
      if (!rect || !rect.physical) {
        this.play.note = '无法恢复画面，请重新打开视频';
        return;
      }
      const pos = Math.max(0, Math.floor(Number(targetMs) || 0));
      logWarn('[bili] 播完后定位 → 重开 @' + pos + 'ms');
      const r = await reopenSession(this.makeCtx(myGen), s, pos, rect.physical);
      if (this.gen !== myGen) return;
      if (!r.ok) {
        this.play.state = 'error';
        this.play.note = '重新起播失败：' + (r.message || '未知原因');
        return;
      }
      s.rectPhysical = rect.physical;
      this._rectKey = rect.physical.x + ',' + rect.physical.y + ',' +
        rect.physical.width + ',' + rect.physical.height;
      this.play.state = 'playing';
      this.play.note = '';
      this.play.positionMs = pos;
      this.syncChromeForState();
      /* 【3.6.4】重开等于换了一条新管线：字幕锚点必须立刻钉到新落点。
       * 以前这里只写 play.positionMs，靠下一 tick 重建锚点；但 startPoll 的首个
       * tick 要 1s 后才跑，这 1s 里 250ms 字幕钟一直在用**旧会话**的锚点外推，
       * 于是「播完拖回中间」时字幕会先显示上一段结尾那一句。 */
      this._ccAnchor = { pos: pos, at: Date.now(), frozen: true };
      this.cc.posMs = pos;
      this._lastGoodPos = pos;
      this.startPoll(myGen);
      /* 新会话把 native 的弹幕表清空了，标脏让它重新喂一遍（同回前台）。 */
      this.dm.fed = false;
      this.dm.native = -1;
      logWarn('[bili] 播完后定位完成 out=' + r.outWidth + 'x' + r.outHeight + ' pos=' + pos);
    },

    /* ---------- 评论（覆盖面板 scroller 滑动 + 行内子楼） ---------- */
    /* 【3.5.32】评论时间（用户 m02342-4：「右侧评论区每一条评论也显示评论时间」）。
     * ctime 一直在 normalizeReply 的返回值里（services/bili/reply.js），
     * 只是模板从来没渲染过 —— 这次直接复用播放历史那套格式，零新逻辑。
     * 时间戳异常（0 / NaN）返回空串，模板那边就不会留一条空白行。 */
    replyTime(rp) {
      if (!rp || !(rp.ctime > 0)) return '';
      return formatHistoryTime(rp.ctime * 1000, Date.now());
    },
    /* 【3.5.32】简介折叠（用户 m02342-2）：点一下在 4 行 / 全文之间切换。
     * 【3.6.4】lines 是创建期节点属性：换 class 撤不掉 lines:4，所以折叠态与展开态
     * 是模板里两个独立 text 节点（各带不同 key 强制重建），展开态不带 lines。
     * 这行日志是真机上「点击到底有没有到达方法」的唯一可判读证据。 */
    onDescTap() {
      this.descOpen = !this.descOpen;
      logWarn('[desc] open=' + (this.descOpen ? 1 : 0) + ' len=' + String(this.playDesc || '').length);
    },
    /* ---------- 评论详情（用户 m02401-2） ----------
     * 点列表里任意一条 → 整块评论区换成该条详情：左上「返回」，下面作者头像、
     * 昵称、时间，再下面是全文，继续下滑是该条的全部回复。
     * 为什么不用弹层：falcon 的 position:absolute / z-index 不可靠（右列 274 宽，
     * 浮层必盖到输入框），所以沿用「整栏替换」这套已在分P/合集上验证过的做法。
     * 为什么返回是瞬时的：列表数据一直躺在 this.replies 里，详情只多存一个对象引用，
     * 进出详情都不发请求。回复列表仍复用 replyOpen 那一套（首屏 4 条，每次 +4）。 */
    async openReplyDetail(rp) {
      if (!rp) return;
      this.replyDetail = rp;
      this.replyLikeTip = ''; /* 上一轮点赞提示不带进下一条评论 */
      const ctx = this.replyCtx || { oid: 0, type: 1 };
      if (!(ctx.oid > 0)) return;
      this.replyOpen = { root: rp.rpid, items: [], shown: 0, page: 1, noMore: false, loading: true };
      const myGen = this.gen;
      const myRoot = rp.rpid;
      const r = await fetchSubReplies(this.client, ctx.oid, myRoot, 1, ctx.type);
      if (this.gen !== myGen) return;
      if (!this.replyDetail || this.replyDetail.rpid !== myRoot) return;
      this.replyOpen.loading = false;
      if (!r.ok) {
        this.replyOpen.items = [];
        this.replyOpen.noMore = true;
        logWarn('[bili] sub replies fail: ' + r.stage + ' ' + r.message);
        return;
      }
      this.replyOpen.items = r.items;
      this.replyOpen.shown = Math.min(4, r.items.length); /* 首屏 4 条，其余点「更多回复」每次 +4 */
      this.replyOpen.noMore = r.noMore;
      logWarn('[bili] reply detail root=' + myRoot + ' n=' + r.items.length + '/' + r.count);
    },
    closeReplyDetail() {
      this.replyDetail = null;
      this.replyLikeTip = '';
      this.replyOpen = { root: 0, items: [], shown: 0, page: 1, noMore: false, loading: false };
    },
    /* ---------- 评论点赞（3.6.3）----------
     * 与视频点赞 onToggleLike 的差别只有三处：
     *   ① 目标是 rpid 不是 aid（接口不同，见 services/bili/reply.js 头注）；
     *   ② 乐观更新：先翻转本地对象、立刻重画，失败再翻回来 —— 设备上每次点赞
     *      都是一次 native httpjson，不乐观的话按下到图标变色要 300~600ms；
     *   ③ 必须「换引用」。falcon 的 this.$set 不触发重渲染（onLoadMoreReply 那条
     *      注释是真机踩出来的），所以凡是 rpid 命中的条目，一律 Object.assign 出
     *      新对象再写回 replyDetail / replies / replyOpen.items 三处。
     * type 用 this.replyCtx.type 原样透传，replyType() 在 service 层收敛
     * （视频 1 / 图文 12 / 旧值 17 → 12），所以图文详情不需要任何分支。 */
    applyReplyLike(rpid, liked) {
      const r = Number(rpid) || 0;
      const patch = (x) => {
        if (!x || x.rpid !== r) return x;
        return Object.assign({}, x, {
          liked: liked,
          likes: Math.max(0, (x.likes || 0) + (liked ? 1 : -1))
        });
      };
      if (this.replyDetail && this.replyDetail.rpid === r) this.replyDetail = patch(this.replyDetail);
      this.replies = this.replies.map(patch);
      this.replyOpen = Object.assign({}, this.replyOpen, { items: this.replyOpen.items.map(patch) });
    },
    async toggleReplyLike(rp) {
      if (!rp || !(Number(rp.rpid) > 0)) return;
      const rpid = Number(rp.rpid);
      if (this.replyLikeBusy.indexOf(rpid) >= 0) {
        logWarn('[bili] reply like skip: busy rpid=' + rpid);
        return;
      }
      const ctx = this.replyCtx || { oid: 0, type: 1 };
      if (!(ctx.oid > 0)) {
        this.replyLikeTip = '拿不到稿件号';
        logWarn('[bili] reply like skip: nooid');
        return;
      }
      const myGen = this.gen;
      const csrf = await this.csrfToken();
      if (this.gen !== myGen) return;
      if (!csrf) {
        this.replyLikeTip = '需要登录后才能点赞';
        logWarn('[bili] reply like skip: nocsrf');
        return;
      }
      const on = rp.liked !== true;
      this.replyLikeBusy = this.replyLikeBusy.concat([rpid]);
      this.replyLikeTip = '';
      this.applyReplyLike(rpid, on); /* 乐观：先亮/先灭，不等网络 */
      const r = await setReplyLike(this.client, {
        oid: ctx.oid,
        type: ctx.type, /* 1=视频 12=图文，replyType 内收敛 */
        rpid: rpid,
        on: on,
        csrf: csrf
      });
      if (this.gen !== myGen) return;
      this.replyLikeBusy = this.replyLikeBusy.filter((x) => x !== rpid);
      if (!r.ok) {
        this.applyReplyLike(rpid, !on); /* 回滚到点击前的态 */
        this.replyLikeTip = '点赞失败：' + (r.message || r.stage);
        logWarn('[bili] reply like fail stage=' + r.stage + ' code=' + r.code);
        return;
      }
      this.replyLikeTip = on ? '已点赞' : '已取消赞';
      logWarn('[bili] reply like rpid=' + rpid + ' → ' + (on ? 1 : 0));
    },
    async loadReplies(oid, type) {
      if (!(oid > 0)) return;
      const myGen = this.gen;
      this.replyLoading = true;
      this.replyStatus = '';
      this.replies = [];
      this.replyPage = 1;
      this.replyNoMore = false;
      this.replyOpen = { root: 0, items: [], shown: 0, page: 1, noMore: false, loading: false };
      const r = await fetchReplies(this.client, oid, 1, type);
      if (this.gen !== myGen) return;
      this.replyLoading = false;
      if (!r.ok) {
        this.replyStatus = '评论加载失败（' + (r.message || r.stage) + '）';
        logWarn('[bili] replies fail: ' + r.stage + ' ' + r.message);
        return;
      }
      this.replies = r.items;
      this.replyNoMore = r.noMore;
      this.replyCount = r.count;
      logWarn('[bili] replies load n=' + r.items.length + ' count=' + r.count);
    },
    async loadMoreReplies() {
      if (this.replyLoading || this.replyNoMore) return;
      const ctx = this.replyCtx || { oid: 0, type: 1 };
      if (!(ctx.oid > 0)) return;
      const myGen = this.gen;
      this.replyLoading = true;
      const r = await fetchReplies(this.client, ctx.oid, this.replyPage + 1, ctx.type);
      if (this.gen !== myGen) return;
      this.replyLoading = false;
      if (!r.ok) {
        this.replyStatus = '加载失败（' + (r.message || '') + '）';
        return;
      }
      this.replyPage = r.pn;
      this.replyNoMore = r.noMore;
      const seen = {};
      this.replies.forEach((x) => (seen[x.rpid] = 1));
      const add = r.items.filter((x) => !seen[x.rpid]);
      this.replies = this.replies.concat(add);
      if (add.length === 0) this.replyNoMore = true;
      logWarn('[bili] replies more +' + add.length + ' total=' + this.replies.length);
    },
    /* ---------- 评论输入（两步式，用户手绘稿 m11950）----------
     * 原 onWriteReply 是「弹系统输入法 → 直接发送」一步式；手绘稿要求右下方有常驻输入框，
     * 点框输入文字、点右侧按钮发送。所以拆成两步：
     *   onComposeReply：只负责唤起输入法并把文本回填到 cinText（不提交）
     *   onSendReply   ：把 cinText 真正 POST 出去
     * 两步共用 postReply(text)，保证校验/埋点/头插逻辑只有一份。 */
    async onComposeReply() {
      const sess = await loadSession();
      const csrf = (sess.login && sess.login.bili_jct) || '';
      if (!csrf) {
        this.replyStatus = '请先在「我的」扫码登录后再评论';
        return;
      }
      const ctx = this.replyCtx || { oid: 0, type: 1 };
      if (!(ctx.oid > 0)) {
        this.replyStatus = '当前稿件无评论上下文';
        return;
      }
      const myGen = this.gen;
      // 系统输入法会触发宿主 onHide —— 同 onOpenInput 用 imBusy 守卫，防 teardown 作废本次输入
      this.imBusy = true;
      // 键盘避让（问题 2，goal-b29d60aa）：falcon 输入法是**独立的全屏系统 miniapp**，
      // 占满整个 960x266 逻辑画布（真机截图实测：键盘从逻辑 y=0 铺到 y=266，无留白）。
      // 而视频走 KMS overlay 平面，**盖在 falcon UI 之上** —— 所以只要平面还可见，
      // 无论缩到哪个位置都会遮住键盘的某一块（真机实测：缩到 y 0~260 后键盘顶部
      // 那一条仍被视频压住，用户根本没法点最上面一排候选词）。
      //
      // 结论：键盘弹出期间必须**把平面缩到 1x1**（等价隐藏），而不是缩小到上半部。
      // ⚠️ 不能用 w=h=0：native2 真机实测 kmssink 对零宽高**既不报错也不隐藏**，
      //    而是回退成「未设置矩形」⇒ 平面铺满 480x960，把键盘整个盖掉。
      //    1x1 才是真正不可见的合法几何（实测 `dst: pos[0,0] rect[1 x 1]`）。
      //    放左上角 (0,0)：面板上那一个像素在逻辑坐标 y=107 处的边缘，肉眼不可见。
      //
      // 关闭输入法后恢复原矩形。代价是输入时看不到画面，但这本来就是系统输入法的
      // 全屏行为（v1 老实现也是被完全遮住的，只是那时画面在下面透不出来而已）。
      //
      // 坐标系：传的 x/y 与 open 时下发的同系（视频逻辑区左缘，不含面板偏移）；
      // 面板偏移 PB2_PANEL_X_OFFSET 由 native 统一加（build_pipeline 与 SET_RECT 都加）。
      // 真机实测 orig.x=0 → 管线里是 107；1x1 时 native 不加偏移（见 session.c 防呆）。
      const phys = this.play.session && this.play.session.rectPhysical;
      let rectHidden = false;
      try {
        if (phys && phys.width > 0 && player.setVideoRect) {
          await player.setVideoRect(0, 0, 1, 1);
          rectHidden = true;
        }
      } catch (e) { /* v1 无 setRect 能力（PLAYER_UNSUPPORTED）：接受遮挡，不阻塞输入 */ }
      try {
        const inp = await input.open({
          value: this.cinText || '',
          placeholder: '友善评论，说点什么…',
          maxlength: 1000
        });
        if (this.gen !== myGen) return;
        if (inp && inp.error) {
          this.replyStatus = '输入法不可用(' + inp.error + ')';
          return;
        }
        // 取消（confirmed=false）时保留原文本，不清空用户已写的内容
        if (inp && inp.confirmed) this.cinText = (inp.text || '').trim();
        this.replyStatus = this.cinText ? '' : this.replyStatus;
      } finally {
        this.imBusy = false;
        if (rectHidden) {
          // 无论正常返回、取消还是出错，都把视频恢复到 open 时的原矩形。
          // 用 session 里存的 rectPhysical（含面板偏移的物理坐标）原样回传 ——
          // 与 native build_pipeline 拼出的 rect 完全一致（真机日志核对过
          // <107,299,240,427> 两次相同）。
          try { await player.setVideoRect(phys.x, phys.y, phys.width, phys.height); } catch (e) { /* 恢复失败只影响画面位置 */ }
        }
      }
    },
    async onSendReply() {
      const text = (this.cinText || '').trim();
      if (!text) {
        this.replyStatus = '请先输入评论内容';
        return;
      }
      const ok = await this.postReply(text);
      if (ok) this.cinText = '';
    },
    // 真正提交一条评论 → true 表示成功（发送失败时保留输入框内容，用户不必重打）
    async postReply(text) {
      const sess = await loadSession();
      const csrf = (sess.login && sess.login.bili_jct) || '';
      if (!csrf) {
        this.replyStatus = '请先在「我的」扫码登录后再评论';
        return false;
      }
      const ctx = this.replyCtx || { oid: 0, type: 1 };
      if (!(ctx.oid > 0)) {
        this.replyStatus = '当前稿件无评论上下文';
        return false;
      }
      const myGen = this.gen;
      this.replyStatus = '发送中…';
      const r = await addReply(this.client, ctx.oid, text, csrf, ctx.type);
      if (this.gen !== myGen) return false;
      if (!r.ok) {
        this.replyStatus = '发送失败：' + (r.message || '');
        logWarn('[bili] reply add fail stage=' + r.stage + ' code=' + r.code + ' ' + r.message);
        return false;
      }
      this.replyStatus = '已发布';
      // 头插本地（服务端审核有延迟，先让用户看到自己那条）
      const selfMid = Math.floor(Number((this.profile && this.profile.mid) || (sess.login && sess.login.DedeUserID)) || 0);
      const selfFace = (this.profile && this.profile.face) ? normalizeImageUrl(this.profile.face) : '';
      this.replies.unshift({
        rpid: r.rpid,
        mid: selfMid,
        name: (this.profile && this.profile.uname) || (sess.login && sess.login.uname) || '我',
        avatar: selfFace,
        message: text,
        likes: 0,
        liked: false,
        ctime: Math.floor(Date.now() / 1000),
        rcount: 0
      });
      logWarn('[bili] reply add ok rpid=' + r.rpid + ' len=' + text.length);
      return true;
    },
    // 图文态仍用一步式（那里没有常驻输入框）
    async onWriteReply() {
      const sess = await loadSession();
      const csrf = (sess.login && sess.login.bili_jct) || '';
      if (!csrf) {
        this.replyStatus = '请先在「我的」扫码登录后再评论';
        return;
      }
      const ctx = this.replyCtx || { oid: 0, type: 1 };
      if (!(ctx.oid > 0)) {
        this.replyStatus = '当前稿件无评论上下文';
        return;
      }
      const myGen = this.gen;
      this.imBusy = true;
      try {
        this.replyStatus = '输入评论…';
        const inp = await input.open({ value: '', placeholder: '友善评论，说点什么…', maxlength: 1000 });
        if (this.gen !== myGen) return;
        if (inp && inp.error) {
          this.replyStatus = '输入法不可用(' + inp.error + ')';
          return;
        }
        const text = (inp && inp.confirmed && inp.text ? inp.text : '').trim();
        if (!text) {
          this.replyStatus = '';
          return;
        }
        await this.postReply(text);
      } finally {
        this.imBusy = false;
      }
    },

    /* ---------- 子楼（行内展开：点评论卡在其下方显示回复，scroller 滑动浏览） ---------- */
    async toggleReply(rp) {
      if (this.replyOpen.root === rp.rpid) {
        // 再点同一条 = 收起
        this.replyOpen = { root: 0, items: [], shown: 0, page: 1, noMore: false, loading: false };
        return;
      }
      const ctx = this.replyCtx || { oid: 0, type: 1 };
      if (!(ctx.oid > 0)) return;
      this.replyOpen = { root: rp.rpid, items: [], shown: 0, page: 1, noMore: false, loading: true };
      const myGen = this.gen;
      const myRoot = rp.rpid;
      const r = await fetchSubReplies(this.client, ctx.oid, myRoot, 1, ctx.type);
      if (this.gen !== myGen) return;
      if (this.replyOpen.root !== myRoot) return; // 展开目标已切换，丢弃过期结果
      this.replyOpen.loading = false;
      if (!r.ok) {
        this.replyOpen.items = [];
        this.replyOpen.noMore = true;
        logWarn('[bili] sub replies fail: ' + r.stage + ' ' + r.message);
        return;
      }
      this.replyOpen.items = r.items;
      this.replyOpen.shown = Math.min(4, r.items.length); /* 首屏只显示 4 条，其余点"更多回复"每次 +4 */
      this.replyOpen.noMore = r.noMore;
      logWarn('[bili] sub replies root=' + myRoot + ' n=' + r.items.length + '/' + r.count);
    },
    async loadMoreChildren() {
      if (!this.replyOpen.root || this.replyOpen.loading || this.replyOpen.noMore) return;
      const ctx = this.replyCtx || { oid: 0, type: 1 };
      if (!(ctx.oid > 0)) return;
      const myGen = this.gen;
      const myRoot = this.replyOpen.root;
      this.replyOpen.loading = true;
      const r = await fetchSubReplies(this.client, ctx.oid, myRoot, this.replyOpen.page + 1, ctx.type);
      if (this.gen !== myGen || this.replyOpen.root !== myRoot) return;
      this.replyOpen.loading = false;
      if (!r.ok) return;
      this.replyOpen.page = r.pn;
      this.replyOpen.noMore = r.noMore;
      const seen = {};
      this.replyOpen.items.forEach((x) => (seen[x.rpid] = 1));
      const add = r.items.filter((x) => !seen[x.rpid]);
      this.replyOpen.items = this.replyOpen.items.concat(add);
      if (!add.length) this.replyOpen.noMore = true;
      this.replyOpen.shown = Math.min(this.replyOpen.shown + 4, this.replyOpen.items.length);
      logWarn('[bili] sub replies more +' + add.length + ' total=' + this.replyOpen.items.length);
    },
    /* 子回复"更多"：本地已拉数据内每次 +4（纯前端无网络）；本地耗尽才走网络分页（分页后同样 +4） */
    moreChildren() {
      if (!this.replyOpen.root || this.replyOpen.loading) return;
      if (this.replyOpen.shown < this.replyOpen.items.length) {
        this.replyOpen.shown = Math.min(this.replyOpen.shown + 4, this.replyOpen.items.length);
        return;
      }
      this.loadMoreChildren();
    },

    async onBack() {
      this.syncCurrentPlaybackHistory();
      const myGen = ++this.gen;
      this.stopPoll();
      this.stopLoadingAnim();
      this.stopPlayFadeIn();
      this.clearSpaceChunkTimers();
      this.clearAutoHide();
      this.closeComments();
      this._timers.forEach((t) => clearTimeout(t));
      this._timers.clear();
      this._seekDebounceT = 0;
      this._choiceT = 0;
      this._seekNoteAt = 0;
      this._tapT = 0;
      this.ui.side = false;
      this.ui.frame = 0;
      this._rectKey = '';
      this._zoomViewKey = '';
      this._rectDirty = false;
      this._rectPendingReason = '';
      this._bgClosed = false;
      this._bgPosMs = 0;
      this._bgWasPaused = false;
      this._bgAudioHidden = false;
      this._audioSwitchBusy = false;
      this._lastScreenOff = false;
      this.ep.switching = false;
      this.clearSleepTimer();
      this.clearDmNative();
      // 主动离开播放页：停保活（真正该停的地方，不是 onHide）
      this.stopKeepScreen('onBack');
      this._bgPaused = false;
      await closeSession(this.makeCtx(myGen));
      if (this.gen !== myGen) return;
      const backTo = this._playBackMode === 'space' && this.space.mid > 0 ? 'space' : 'browse';
      this.mode = backTo;
      this.play = idlePlay();
      /* 【3.5.21】退出播放页就把字幕/弹幕的会话数据清干净。
       * 以前这里只换 play，cc.cues 会一路留到下一次 onPlayItem 的
       * resetExtras —— 中间这段「有字幕数据但没有正在播的视频」的窗口
       * 正是「A 的字幕配 B 的画面」这类串片缺陷的温床。 */
      this.resetExtras();
      if (backTo === 'browse' && this.tab === 'mine' && this.mySpace.order === 'history' && this._histNeedRefresh) {
        this._histNeedRefresh = false;
        this.refreshMySpace();
      }
      if (backTo === 'browse') this.restoreBrowseScroll();
      else if (backTo === 'space') this.restoreScrollFor('space', 'spaceScroller');
      logWarn('[bili] back to ' + backTo);
    },
    /* ---------- 作者主页（点击播放页作者头像或名称进入） ---------- */
    async openSpaceFromPlay() {
      if (this.mode !== 'play') return;
      const s = this.play.session || {};
      let mid = Math.floor(Number(s.upMid) || 0);
      let name = s.up || '';
      let face = s.upFace ? normalizeImageUrl(s.upFace) : '';
      const bvid = typeof s.bvid === 'string' ? s.bvid : '';
      const myGen = this.gen;
      // 兜底：若当前会话尚未拿到 upMid（如刚点进播放还在取流），按 bvid 补查一次 view
      if (!(mid > 0) && /^BV[0-9A-Za-z]{10}$/.test(bvid)) {
        this.play.note = '正在获取作者信息…';
        try {
          const v = await this.client.fetchView(bvid);
          if (this.gen !== myGen || this.mode !== 'play') return;
          if (v && v.ok && v.owner) {
            mid = Math.floor(Number(v.owner.mid) || 0);
            if (!name && v.owner.name) name = v.owner.name;
            if (!face && v.owner.face) face = normalizeImageUrl(v.owner.face);
          }
        } catch (e) {
          logWarn('[bili] space resolve mid fail: ' + (e && e.message));
        }
      }
      if (!(mid > 0)) {
        this.play.note = '暂时无法获取作者信息';
        return;
      }
      this._spaceBackMode = 'browse';
      const ok = await this.teardownPlayForSpace();
      if (!ok) return;
      await this.openSpace({ mid: mid, name: name, face: face });
    },
    // 进入用户主页前释放 KMS 视频平面（视频平面 zpos 高于 UI，不关闭会遮挡主页）
    async teardownPlayForSpace() {
      this.syncCurrentPlaybackHistory();
      const closeGen = ++this.gen;
      this.stopPoll();
      this.stopLoadingAnim();
      this.stopPlayFadeIn();
      this.clearSpaceChunkTimers();
      this.clearAutoHide();
      this.closeComments();
      this._timers.forEach((t) => clearTimeout(t));
      this._timers.clear();
      this._seekDebounceT = 0;
      this._choiceT = 0;
      this._seekNoteAt = 0;
      this._tapT = 0;
      this.ui.side = false;
      this.ui.frame = 0;
      this._rectKey = '';
      this._zoomViewKey = '';
      this._rectDirty = false;
      this._rectPendingReason = '';
      this._bgClosed = false;
      this._bgPosMs = 0;
      this._bgWasPaused = false;
      this._bgAudioHidden = false;
      this._audioSwitchBusy = false;
      this._lastScreenOff = false;
      this.ep.switching = false;
      this.clearSleepTimer();
      this.clearDmNative();
      this.stopKeepScreen('openSpace');
      this._bgPaused = false;
      this.resetExtras();
      await closeSession(this.makeCtx(closeGen));
      if (this.gen !== closeGen) return false;
      this.play = idlePlay();
      return true;
    },
    /* 点击评论区用户头像或名称进入用户主页（覆盖播放页评论列表/详情、图文页评论列表/详情、子回复） */
    async openSpaceFromReply(rp) {
      if (!rp) return;
      const now = Date.now();
      if (now - (this._spaceOpeningAt || 0) < 400) return;
      const mid = Math.floor(Number(rp.mid) || 0);
      if (!(mid > 0)) {
        this.replyStatus = '暂时无法获取用户信息';
        return;
      }
      this._spaceOpeningAt = now;
      const name = rp.name || '';
      const face = rp.avatar ? normalizeImageUrl(rp.avatar) : '';
      logWarn('[bili] reply->space mid=' + mid + ' mode=' + this.mode);
      if (this.mode === 'play') {
        this._spaceBackMode = 'browse';
        const ok = await this.teardownPlayForSpace();
        if (!ok) return;
        await this.openSpace({ mid: mid, name: name, face: face });
      } else if (this.mode === 'article') {
        this._spaceBackMode = 'article';
        await this.openSpace({ mid: mid, name: name, face: face });
      }
    },
    async openSpace(opts) {
      const o = opts || {};
      const mid = Math.floor(Number(o.mid) || 0);
      if (!(mid > 0)) return;
      const myGen = ++this.gen;
      this.mode = 'space';
      this._spaceCache = {};
      this._spaceAllItems = [];
      this.spaceAllCount = 0;
      this.space = {
        mid: mid,
        name: o.name || ('UP ' + mid),
        face: o.face || '',
        sign: '',
        level: 0,
        follower: 0,
        following: false,
        archiveCount: 0,
        likeNum: 0,
        official: '',
        order: 'pubdate',
        items: [],
        pn: 1,
        total: 0,
        dynamicOffset: '',
        noMore: false,
        loading: true,
        cardLoading: true,
        followBusy: false,
        status: '加载中…'
      };
      logWarn('[bili] space open mid=' + mid);
      await Promise.all([
        this.loadSpaceCard(mid, myGen),
        this.loadSpaceVideos(mid, 1, 'pubdate', myGen, false)
      ]);
    },
    async loadSpaceCard(mid, myGen) {
      const r = await fetchSpaceCard(this.client, mid);
      if (this.gen !== myGen) return;
      this.space.cardLoading = false;
      if (!r.ok) {
        logWarn('[bili] space card fail mid=' + mid + ' stage=' + r.stage + ' msg=' + r.message);
        return;
      }
      Object.assign(this.space, {
        name: r.name || this.space.name,
        face: r.face || this.space.face,
        sign: r.sign || '',
        level: r.level || 0,
        follower: r.follower || 0,
        following: r.following === true,
        archiveCount: r.archiveCount || 0,
        likeNum: r.likeNum || 0,
        official: r.official || ''
      });
    },
    async fetchSpaceVideosQueued(mid, pn, order, myGen, onStatus) {
      const mx = await ensureMixinResult(this.makeCtx(myGen));
      if (this.gen !== myGen) return { stale: true };
      if (!mx.ok) {
        return {
          ok: false,
          message: describeListError({ ok: false, stage: mx.stage, code: mx.code, message: mx.message }),
          stage: mx.stage,
          code: mx.code
        };
      }
      // 节流：B 站空间投稿接口对短间隔连发必返 HTTP 412，切排序/连点时自动排队补足间隔
      const elapsed = Date.now() - (this._spaceLastReqAt || 0);
      if (this._spaceLastReqAt > 0 && elapsed < SPACE_MIN_INTERVAL_MS) {
        await this.sleep(SPACE_MIN_INTERVAL_MS - elapsed);
        if (this.gen !== myGen) return { stale: true };
      }
      let r = null;
      for (let attempt = 0; attempt <= SPACE_RETRY_DELAYS.length; attempt++) {
        if (attempt > 0) {
          if (onStatus) onStatus('限流缓冲，正在重试…');
          await this.sleep(SPACE_RETRY_DELAYS[attempt - 1]);
          if (this.gen !== myGen) return { stale: true };
        }
        this._spaceLastReqAt = Date.now();
        r = await fetchSpaceVideos(this.client, mx.key, mid, { pn: pn, order: order });
        if (this.gen !== myGen) return { stale: true };
        if (r.ok || !isSpaceRateLimited(r)) break;
        logWarn('[bili] space videos 412 mid=' + mid + ' order=' + order + ' retry=' + (attempt + 1));
      }
      if (!r || !r.ok) {
        return {
          ok: false,
          message: isSpaceRateLimited(r) ? '请求较频繁(412)，请稍候重试' : describeListError(r)
        };
      }
      return r;
    },
    clearSpaceChunkTimers() {
      if (this._spaceChunkTimer) {
        clearTimeout(this._spaceChunkTimer);
        this._spaceChunkTimer = null;
      }
      if (this._mySpaceChunkTimer) {
        clearTimeout(this._mySpaceChunkTimer);
        this._mySpaceChunkTimer = null;
      }
    },
    /* 切栏优先在下一帧就地复用现有节点（配合 index key 避免整批销毁/重建），首屏只挂载 3 行，下滑继续加载。 */
    applySpaceItemsChunked(spaceKey, fullItems, myGen, timerKey) {
      if (this[timerKey]) {
        clearTimeout(this[timerKey]);
        this[timerKey] = null;
      }
      const list = Array.isArray(fullItems) ? fullItems : [];
      this['_' + spaceKey + 'AllItems'] = list;
      this[spaceKey + 'AllCount'] = list.length;
      const limit = Math.min(list.length, this.spaceBatchSize());
      const initialSlice = list.slice(0, limit);
      const target = this[spaceKey];
      if (!target || this.gen !== myGen) return;
      target.items = initialSlice;
      this.resetScrollerLoadmore(spaceKey === 'space' ? 'spaceScroller' : 'mySpaceScroller');
    },
    async loadSpaceVideos(mid, pn, order, myGen, append) {
      this._spaceLoadGen = myGen;
      this.space.loading = true;
      this.space.status = append ? '加载更多…' : '加载中…';
      try {
        if (order === 'dynamic') {
          const r = await fetchSpaceDynamics(this.client, mid, { offset: append ? this.space.dynamicOffset : '' });
          if (this.gen !== myGen) {
            if (this.space.status === '加载中…' || this.space.status === '加载更多…') this.space.status = '';
            return;
          }
          if (!r || !r.ok) {
            this.space.status = (r && r.message) || '动态加载失败';
            logWarn('[bili] space dynamic fail mid=' + mid + ' ' + this.space.status);
            return;
          }
          const prevAll = append ? (this._spaceAllItems || this.space.items) : [];
          const merged = append ? appendDeduped(prevAll, r.items) : { items: r.items, added: r.items.length };
          if (append) {
            this._spaceAllItems = merged.items;
            this.spaceAllCount = merged.items.length;
            const nextCount = Math.min(merged.items.length, this.space.items.length + this.spaceBatchSize());
            this.space.items = merged.items.slice(0, nextCount);
          } else {
            this.applySpaceItemsChunked('space', merged.items, myGen, '_spaceChunkTimer');
          }
          this.space.dynamicOffset = r.offset || '';
          this.space.noMore = r.noMore || (append && merged.added === 0);
          this.space.status = (append && merged.added === 0) ? '没有更多了' : '';
          this._spaceCache.dynamic = {
            items: merged.items,
            dynamicOffset: this.space.dynamicOffset,
            noMore: this.space.noMore
          };
          logWarn('[bili] space dynamic ok mid=' + mid + ' n=' + merged.items.length);
          return;
        }
        const r = await this.fetchSpaceVideosQueued(mid, pn, order, myGen, (s) => {
          this.space.status = s;
        });
        if (this.gen !== myGen || (r && r.stale)) {
          if (this.space.status === '加载中…' || this.space.status === '加载更多…') this.space.status = '';
          return;
        }
        if (!r || !r.ok) {
          this.space.status = (r && r.message) || '加载失败';
          logWarn('[bili] space videos fail mid=' + mid + ' order=' + order + ' pn=' + pn + ' ' + this.space.status);
          return;
        }
        const prevAll = append ? (this._spaceAllItems || this.space.items) : [];
        const merged = append ? appendDeduped(prevAll, r.items) : { items: r.items, added: r.items.length };
        /* 工单 #5：作者投稿绝不做 trimToGridRows 整行裁剪，否则少于 5 条投稿的 UP 主会整页变空，
         * 多页尾部余数作品也会被静默吞掉。 */
        const full = merged.items;
        if (append) {
          this._spaceAllItems = full;
          this.spaceAllCount = full.length;
          const nextCount = Math.min(full.length, this.space.items.length + this.spaceBatchSize());
          this.space.items = full.slice(0, nextCount);
        } else {
          this.applySpaceItemsChunked('space', full, myGen, '_spaceChunkTimer');
        }
        this.space.pn = r.pn;
        this.space.total = r.total || this.space.total;
        this.space.noMore = r.noMore || (append && merged.added === 0);
        this.space.status = (append && merged.added === 0) ? '没有更多了' : '';
        this._spaceCache[order] = {
          items: full,
          pn: this.space.pn,
          total: this.space.total,
          noMore: this.space.noMore
        };
        logWarn('[bili] space videos ok mid=' + mid + ' order=' + order + ' pn=' + r.pn + ' n=' + full.length + ' total=' + r.total);
      } catch (e) {
        this.space.status = '加载异常：' + ((e && e.message) || String(e));
        logWarn('[bili] space videos error mid=' + mid + ' order=' + order + ' ' + this.space.status);
      } finally {
        if (this._spaceLoadGen === myGen) {
          this.space.loading = false;
        }
      }
    },
    setSpaceOrder(order) {
      if (this.mode !== 'space' || !(this.space.mid > 0)) return;
      if (this.space.order === order) return;
      const myGen = ++this.gen;
      this.space.order = order;
      const cached = this._spaceCache && this._spaceCache[order];
      if (cached && Array.isArray(cached.items) && cached.items.length) {
        this.space.loading = false;
        this.space.pn = cached.pn || 1;
        this.space.total = cached.total || this.space.total;
        this.space.dynamicOffset = cached.dynamicOffset || '';
        this.space.noMore = cached.noMore === true;
        this.space.status = '';
        this.applySpaceItemsChunked('space', cached.items, myGen, '_spaceChunkTimer');
        return;
      }
      this.clearSpaceChunkTimers();
      this._spaceAllItems = [];
      this.spaceAllCount = 0;
      this.space.items = [];
      this.space.pn = 1;
      this.space.dynamicOffset = '';
      this.space.noMore = false;
      this.loadSpaceVideos(this.space.mid, 1, order, myGen, false);
    },
    refreshSpace() {
      if (this.mode !== 'space' || !(this.space.mid > 0)) return;
      const now = Date.now();
      if (now - (this._spaceRefreshAt || 0) < 300) return;
      this._spaceRefreshAt = now;
      const myGen = ++this.gen;
      if (this._spaceCache) delete this._spaceCache[this.space.order];
      this._spaceAllItems = [];
      this.spaceAllCount = 0;
      this.space.items = [];
      this.space.pn = 1;
      this.space.noMore = false;
      this.loadSpaceCard(this.space.mid, myGen);
      this.loadSpaceVideos(this.space.mid, 1, this.space.order, myGen, false);
    },
    loadMoreSpace() {
      if (this.mode !== 'space' || !(this.space.mid > 0) || this.space.loading || this.space.noMore) return;
      const myGen = ++this.gen;
      this.loadSpaceVideos(this.space.mid, this.space.pn + 1, this.space.order, myGen, true);
    },
    async onSpaceLoadMore() {
      if (this.mode !== 'space' || !(this.space.mid > 0) || this.space.loading) return;
      const now = Date.now();
      if (now - (this._spaceLoadMoreAt || 0) < 300) return;
      this._spaceLoadMoreAt = now;
      const all = this._spaceAllItems || [];
      const cur = this.space.items.length;
      if (cur < all.length) {
        const nextCount = Math.min(all.length, cur + this.spaceBatchSize());
        this.space.items = all.slice(0, nextCount);
        this.resetScrollerLoadmore('spaceScroller');
        return;
      }
      if (!this.space.noMore) {
        const myGen = ++this.gen;
        await this.loadSpaceVideos(this.space.mid, this.space.pn + 1, this.space.order, myGen, true);
      }
      this.resetScrollerLoadmore('spaceScroller');
    },
    async onToggleFollow() {
      if (this.space.followBusy || !(this.space.mid > 0)) return;
      const myGen = this.gen;
      const csrf = await this.csrfToken();
      if (this.gen !== myGen) return;
      if (!csrf) {
        this.space.status = '请先在「我的」扫码登录后再关注';
        return;
      }
      const nextOn = !this.space.following;
      this.space.followBusy = true;
      const r = await modifyRelation(this.client, { fid: this.space.mid, on: nextOn, csrf: csrf });
      if (this.gen !== myGen) return;
      this.space.followBusy = false;
      if (!r.ok) {
        this.space.status = r.message || '操作失败';
        logWarn('[bili] relation fail mid=' + this.space.mid + ' code=' + r.code);
        return;
      }
      this.space.following = nextOn;
      this.space.follower = Math.max(0, (this.space.follower || 0) + (nextOn ? 1 : -1));
      this.space.status = nextOn ? '已关注' : '已取消关注';
      logWarn('[bili] relation ok mid=' + this.space.mid + ' following=' + (nextOn ? 1 : 0));
    },
    onPlayFromSpace(it) {
      if (!it || !it.bvid) return;
      if (this.space && this.space.loading) {
        this.space.loading = false;
        if (this.space.status === '加载中…' || this.space.status === '加载更多…') this.space.status = '';
      }
      this.onPlayItem(Object.assign({}, it, { fromSpace: true }));
    },
    onBackSpace() {
      ++this.gen;
      this._playBackMode = 'browse';
      const backTo = this._spaceBackMode === 'article' && this.article && this.article.aid > 0 ? 'article' : 'browse';
      this._spaceBackMode = 'browse';
      this.mode = backTo;
      if (backTo === 'browse') this.restoreBrowseScroll();
      if (backTo === 'article' && (!this.replyCtx || this.replyCtx.oid !== this.article.aid || this.replyCtx.type !== 12)) {
        this.replyCtx = { oid: this.article.aid, type: 12 };
        this.replyDetail = null;
        this.loadReplies(this.article.aid, 12);
      }
      logWarn('[bili] back from space to ' + backTo);
    },
    /* ---------- 扫码登录 ---------- */
    /* 【3.5.32】「我的」页 → 设置页（用户 m02342-6 拆出来的独立页）。
     * 走 selectTab 而不是直接改 this.tab：它会顺带 stopQr / 清 statusText，
     * 与点左栏标签走同一条路径，避免两套切换逻辑各自留尾巴。 */
    openSettings() {
      this.selectTab('setting');
    },
    async onGoLogin() {
      const myGen = ++this.gen;
      this.stopPoll();
      this.mineView = 'qr';
      this.qr = { state: 'generate', rows: [], size: 0, seconds: 180, message: '正在生成二维码…', key: '' };
      await this.startQrLogin(myGen);
    },
    async startQrLogin(myGen) {
      const g = parseGenerate(await this.client.postForm(TV_GEN_URL, tvForm(), { acceptCodes: [0] }));
      if (myGen !== this.gen) return;
      if (!g.ok) {
        this.qr.state = 'error';
        this.qr.message = '生成失败：' + g.message;
        logWarn('[bili] qr generate fail: ' + g.message);
        return;
      }
      const enc = encodeQr(g.url, {});
      if (!enc.ok || enc.size > 49) {
        // cell=4px 时 49x49(+quiet 4×2)=57 格 = 228px，正好等于 qr-box 的边长（X6 Pro 画布 266 高）
        // 更大版本需另调 cell
        this.qr.state = 'error';
        this.qr.message = '二维码超尺寸 size=' + (enc.size || 0);
        logWarn('[bili] qr encode bad size=' + (enc.size || 0) + ' reason=' + (enc.reason || ''));
        return;
      }
      this.qr.key = g.authCode; // parseGenerate 返回字段是 authCode（g.key 为 undefined 会让 poll 提交无效码 → 86038）
      this.qr.rows = gridToRows(enc.grid, enc.size);
      this.qr.size = enc.size;
      this.qr.state = 'waiting';
      this.qr.message = '请用手机B站扫码';
      // 日志卫生：只记尺寸，不记 url/auth_code（二维码内容）
      logWarn('[bili] qr generate ok size=' + enc.size);
      await this.pollLoop(g.authCode, myGen);
    },
    async pollLoop(key, myGen) {
      for (let i = 0; i < POLL_MAX_ROUNDS; i++) {
        if (myGen !== this.gen) return;
        const res = await this.client.postForm(TV_POLL_URL, tvForm({ auth_code: key }), {
          acceptCodes: POLL_ACCEPT_CODES
        });
        if (myGen !== this.gen) return;
        const r = parsePoll(res);
        if (r.state === QR_STATE.WAITING) {
          this.qr.state = 'waiting';
          this.qr.seconds = Math.max(0, 180 - Math.round(((i + 1) * POLL_INTERVAL_MS) / 1000));
          this.qr.message = '请用手机B站扫码';
        } else if (r.state === QR_STATE.SCANNED) {
          this.qr.state = 'scanned';
          this.qr.message = '已扫码，请在手机上确认';
          logWarn('[bili] qr scanned → 等待确认');
        } else if (r.state === QR_STATE.EXPIRED) {
          this.qr.state = 'expired';
          this.qr.message = '二维码已过期，请重新生成';
          logWarn('[bili] qr expired');
          return;
        } else if (r.state === QR_STATE.OK) {
          await this.onLoginSuccess(r, myGen);
          return;
        } else {
          this.qr.state = 'error';
          this.qr.message = r.message || '轮询失败';
          logWarn('[bili] qr poll error: ' + r.message);
          return;
        }
        await this.sleep(POLL_INTERVAL_MS);
      }
      this.qr.state = 'expired';
      this.qr.message = '超时，请重新生成';
      logWarn('[bili] qr poll timeout');
    },
    // 登录成功：cookie 持久化（session v2）→ 带新 cookie 验证 nav → 展示档案
    async onLoginSuccess(r, myGen) {
      this.qr.state = 'ok';
      this.qr.message = '登录成功！';
      const sessRes = await loadSessionWithStatus();
      const baseSess = (this.session && this.session.login && this.session.login.SESSDATA && !sessRes.ok)
        ? this.session
        : sessRes.session;
      if (myGen !== this.gen) return;
      const merged = normalizeSession(Object.assign({}, baseSess, {
        version: 2,
        login: Object.assign({}, r.cookies, {
          loggedAt: Date.now()
        })
      }));
      await saveSession(merged); // 归一化落盘（用户要求：保存登录信息）
      this.session = merged;
      this.client.setCookie(cookieFromSession(merged));
      // Cookie 已变更 → 立即作废登录前的匿名推荐缓存（放在 nav 验证之前：
      // 后续 gen 变化跳过日志/档案时，缓存失效也不受影响）
      this.rcmdItems = [];
      logWarn('[bili] rcmd cache invalidated (login state changed)');
      const prof = parseNavProfile(await this.client.request('/x/web-interface/nav'));
      if (myGen !== this.gen) return;
      if (prof.ok) {
        const latest = await loadSession();
        const latestBase = (latest && latest.login && latest.login.SESSDATA) ? latest : merged;
        const withProfile = normalizeSession(Object.assign({}, latestBase, {
          version: 2,
          login: Object.assign({}, latestBase.login, {
            mid: prof.mid,
            uname: prof.uname,
            level: prof.level,
            face: prof.face
          })
        }));
        await saveSession(withProfile);
        this.session = withProfile;
        this.profile = prof;
        this.profileStatus = '已验证';
        // 日志只记公开档案（mid/uname），绝不记 cookie
        logWarn('[bili] login ok mid=' + prof.mid + ' uname=' + prof.uname + ' lv=' + prof.level);
      } else {
        this.profile = null;
        this.profileStatus = 'cookie 已保存，验证失败：' + prof.message;
        logWarn('[bili] login saved but verify fail: ' + prof.stage + ' ' + prof.message);
      }
      await this.sleep(1200);
      if (myGen !== this.gen) return;
      this.mineView = 'info';
      if (this.tab === 'mine' && this.profile && this.profile.mid > 0) {
        this.resetMySpace();
        this.ensureMySpaceLoaded(this.gen);
      }
      /* 登录后补一次字幕：player/v2 的字幕轨道要 Cookie，登录前那一轮必然是
       * 空列表（见 ccSettingHint 的注释）。这里不 await —— 别让网络往返拖住"登录成功"
       * 的回列表动作，字幕晚半秒出来无所谓。 */
      if (this.mode === 'play' && this.play.session && !this.play.session.live && this.cc.on) {
        this.reloadCc(this.gen).then(null, (e) => {
          logWarn('[cc] 登录后补拉失败: ' + ((e && e.message) || e));
        });
      }
    },
    onCancelQr() {
      this.gen++; // 轮询循环 guard 退出
      cancelNativePosts(); // 丢弃在途 poll（幂等）
      this.mineView = 'info';
      this.qr.state = 'idle';
      logWarn('[bili] qr cancelled');
    },
    // 扫码页单一主按钮分发：等待中=取消回列表；过期/出错=真·重新生成（原"重新生成"按钮行为是退出，名不副实）
    onQrPrimary() {
      if (this.qr.state === 'expired' || this.qr.state === 'error') {
        logWarn('[bili] qr regenerate');
        this.onGoLogin();
        return;
      }
      this.onCancelQr();
    },
    resetMySpace() {
      this._mySpaceCache = {};
      this._mySpaceAllItems = [];
      this.mySpaceAllCount = 0;
      this.mySpace = emptyMySpace();
    },
    mySpaceItemMeta(it) {
      if (!it) return '';
      if (it.source === 'cloud-history') {
        const parts = [];
        if (it.up) parts.push(it.up);
        if (it.progress === -1) parts.push('已看完');
        else if (it.progress > 0) parts.push('看到 ' + formatDuration(it.progress));
        if (it.viewAt > 0) {
          const t = formatHistoryTime(it.viewAt * 1000);
          if (t) parts.push(t);
        }
        return parts.join(' · ');
      }
      if (it.source === 'dynamic') {
        const parts = [];
        if (it.up) parts.push(it.up);
        if (it.pubTime) parts.push(it.pubTime);
        else parts.push('动态');
        return parts.join(' · ');
      }
      if (it.source === 'video-cache') {
        const parts = [];
        if (this.cacheManage) parts.push('点击删除');
        if (it.up) parts.push(it.up);
        if (it.size > 0) parts.push(formatCacheSize(it.size));
        if (it.durationSec > 0) parts.push(formatDuration(it.durationSec));
        return parts.join(' · ');
      }
      return this.vmeta(it);
    },
    async ensureMySpaceLoaded(myGen) {
      const mid = this.profile && Math.floor(Number(this.profile.mid) || 0);
      if (!(mid > 0)) return;
      const order = this.mySpace.order || 'pubdate';
      const activeSameGen = this._mySpaceLoadGen === myGen && this.mySpace.loading;
      if (this.mySpace.mid === mid && !this.mySpace.items.length) {
        const cached = this._mySpaceCache && this._mySpaceCache[order];
        if (cached && Array.isArray(cached.items) && cached.items.length) {
          this.mySpace.loading = false;
          this.mySpace.pn = cached.pn || 1;
          this.mySpace.total = cached.total || this.mySpace.total;
          this.mySpace.noMore = cached.noMore === true;
          this.mySpace.status = '';
          this.applySpaceItemsChunked('mySpace', cached.items, myGen, '_mySpaceChunkTimer');
        }
      }
      if (this.mySpace.mid === mid && this.mySpace.cardLoaded && (this.mySpace.items.length || activeSameGen)) {
        return;
      }
      if (this.mySpace.mid !== mid) {
        this._mySpaceCache = {};
        this.mySpace = Object.assign(emptyMySpace(), {
          mid: mid,
          name: this.profile.uname || ('UID ' + mid),
          face: normalizeImageUrl(this.profile.face || ''),
          level: this.profile.level || 0
        });
      }
      this._mySpaceLoadGen = myGen;
      const tasks = [];
      if (!this.mySpace.cardLoaded && !this.mySpace.cardLoading) {
        tasks.push(this.loadMySpaceCard(mid, myGen));
      }
      if (!activeSameGen && !this.mySpace.items.length) {
        tasks.push(this.loadMySpaceList(mid, order, myGen, false));
      }
      if (tasks.length) await Promise.all(tasks);
    },
    async loadMySpaceCard(mid, myGen) {
      this.mySpace.cardLoading = true;
      try {
        const r = await fetchSpaceCard(this.client, mid);
        if (this.gen !== myGen) return;
        if (!r.ok) {
          logWarn('[bili] mySpace card fail mid=' + mid + ' stage=' + r.stage + ' msg=' + r.message);
          return;
        }
        Object.assign(this.mySpace, {
          mid: mid,
          cardLoaded: true,
          name: r.name || this.mySpace.name,
          face: r.face || this.mySpace.face,
          sign: r.sign || '',
          level: r.level || this.mySpace.level,
          follower: r.follower || 0,
          archiveCount: r.archiveCount || 0,
          likeNum: r.likeNum || 0
        });
      } finally {
        this.mySpace.cardLoading = false;
      }
    },
    async loadMySpaceList(mid, order, myGen, append) {
      this.mySpace.loading = true;
      this.mySpace.status = append ? '加载更多…' : '加载中…';
      try {
        if (order === 'dynamic') {
          const r = await fetchAllDynamics(this.client, { offset: append ? this.mySpace.dynamicOffset : '' });
          if (this.gen !== myGen) {
            if (this.mySpace.status === '加载中…' || this.mySpace.status === '加载更多…') this.mySpace.status = '';
            return;
          }
          if (!r || !r.ok) {
            this.mySpace.status = (r && r.message) || '动态获取失败';
            logWarn('[bili] mySpace dynamic fail: ' + this.mySpace.status);
            return;
          }
          const prevAll = append ? (this._mySpaceAllItems || this.mySpace.items) : [];
          const merged = append ? appendDeduped(prevAll, r.items) : { items: r.items, added: r.items.length };
          if (append) {
            this._mySpaceAllItems = merged.items;
            this.mySpaceAllCount = merged.items.length;
            const nextCount = Math.min(merged.items.length, this.mySpace.items.length + this.spaceBatchSize());
            this.mySpace.items = merged.items.slice(0, nextCount);
          } else {
            this.applySpaceItemsChunked('mySpace', merged.items, myGen, '_mySpaceChunkTimer');
          }
          this.mySpace.dynamicOffset = r.offset || '';
          this.mySpace.noMore = r.noMore || (append && merged.added === 0);
          this.mySpace.status = (append && merged.added === 0) ? '没有更多了' : '';
          this._mySpaceCache.dynamic = {
            items: merged.items,
            dynamicOffset: this.mySpace.dynamicOffset,
            noMore: this.mySpace.noMore
          };
          logWarn('[bili] mySpace dynamic ok n=' + merged.items.length);
          return;
        }
        if (order === 'history') {
          const cursor = append ? this.mySpace.historyCursor : null;
          if (append && (!cursor || !(cursor.viewAt > 0))) {
            this.mySpace.noMore = true;
            this.mySpace.status = '没有更多了';
            return;
          }
          const r = await fetchCloudHistory(this.client, cursor || {});
          if (this.gen !== myGen) {
            if (this.mySpace.status === '加载中…' || this.mySpace.status === '加载更多…') this.mySpace.status = '';
            return;
          }
          if (!r || !r.ok) {
            this.mySpace.status = describeListError(r);
            logWarn('[bili] cloud history fail: ' + this.mySpace.status);
            return;
          }
          const prevAll = append ? (this._mySpaceAllItems || this.mySpace.items) : [];
          const merged = append ? appendDeduped(prevAll, r.items) : { items: r.items, added: r.items.length };
          const full = merged.items;
          if (append) {
            this._mySpaceAllItems = full;
            this.mySpaceAllCount = full.length;
            const nextCount = Math.min(full.length, this.mySpace.items.length + this.spaceBatchSize());
            this.mySpace.items = full.slice(0, nextCount);
          } else {
            this.applySpaceItemsChunked('mySpace', full, myGen, '_mySpaceChunkTimer');
          }
          this.mySpace.historyCursor = r.cursor;
          this.mySpace.noMore = r.noMore || (append && merged.added === 0);
          this.mySpace.status = (append && merged.added === 0) ? '没有更多了' : '';
          this._mySpaceCache.history = {
            items: full,
            historyCursor: r.cursor,
            noMore: this.mySpace.noMore
          };
          logWarn('[bili] cloud history ok n=' + full.length);
          return;
        }
        const pn = append ? (this.mySpace.pn + 1) : 1;
        const r = await this.fetchSpaceVideosQueued(mid, pn, order, myGen, (s) => {
          this.mySpace.status = s;
        });
        if (this.gen !== myGen || (r && r.stale)) {
          if (this.mySpace.status === '加载中…' || this.mySpace.status === '加载更多…') this.mySpace.status = '';
          return;
        }
        if (!r || !r.ok) {
          this.mySpace.status = (r && r.message) || '加载失败';
          logWarn('[bili] mySpace videos fail order=' + order + ' ' + this.mySpace.status);
          return;
        }
        const prevAll = append ? (this._mySpaceAllItems || this.mySpace.items) : [];
        const merged = append ? appendDeduped(prevAll, r.items) : { items: r.items, added: r.items.length };
        const full = merged.items;
        if (append) {
          this._mySpaceAllItems = full;
          this.mySpaceAllCount = full.length;
          const nextCount = Math.min(full.length, this.mySpace.items.length + this.spaceBatchSize());
          this.mySpace.items = full.slice(0, nextCount);
        } else {
          this.applySpaceItemsChunked('mySpace', full, myGen, '_mySpaceChunkTimer');
        }
        this.mySpace.pn = r.pn;
        this.mySpace.total = r.total || this.mySpace.total;
        this.mySpace.noMore = r.noMore || (append && merged.added === 0);
        this.mySpace.status = (append && merged.added === 0) ? '没有更多了' : '';
        this._mySpaceCache[order] = {
          items: full,
          pn: this.mySpace.pn,
          total: this.mySpace.total,
          noMore: this.mySpace.noMore
        };
        logWarn('[bili] mySpace videos ok order=' + order + ' pn=' + r.pn + ' n=' + full.length);
      } catch (e) {
        this.mySpace.status = '加载异常：' + ((e && e.message) || String(e));
        logWarn('[bili] mySpace list error order=' + order + ' ' + this.mySpace.status);
      } finally {
        this.mySpace.loading = false;
      }
    },
    setMySpaceOrder(order) {
      if (this.tab !== 'mine' || !(this.profile && this.profile.mid > 0)) return;
      if (this.mySpace.order === order) return;
      const myGen = ++this.gen;
      this.mySpace.order = order;
      this.cacheManage = false;
      if (order === 'cache') {
        this.clearSpaceChunkTimers();
        this._mySpaceAllItems = this.videoCache.slice();
        this.mySpaceAllCount = this.videoCache.length;
        this.mySpace.items = this.videoCache.slice();
        this.mySpace.loading = false;
        this.mySpace.noMore = true;
        this.mySpace.status = '';
        this.refreshVideoCacheList();
        return;
      }
      const cached = this._mySpaceCache && this._mySpaceCache[order];
      if (cached && Array.isArray(cached.items) && cached.items.length) {
        this.mySpace.loading = false;
        this.mySpace.pn = cached.pn || 1;
        this.mySpace.total = cached.total || this.mySpace.total;
        this.mySpace.dynamicOffset = cached.dynamicOffset || '';
        this.mySpace.historyCursor = cached.historyCursor || null;
        this.mySpace.noMore = cached.noMore === true;
        this.mySpace.status = '';
        this.applySpaceItemsChunked('mySpace', cached.items, myGen, '_mySpaceChunkTimer');
        return;
      }
      this.clearSpaceChunkTimers();
      this._mySpaceAllItems = [];
      this.mySpaceAllCount = 0;
      this.mySpace.items = [];
      this.mySpace.pn = 1;
      this.mySpace.historyCursor = null;
      this.mySpace.noMore = false;
      this.loadMySpaceList(this.profile.mid, order, myGen, false);
    },
    refreshMySpace() {
      const order = this.mySpace.order || 'pubdate';
      if (order === 'cache') {
        this.refreshVideoCacheList();
        return;
      }
      const mid = this.profile && Math.floor(Number(this.profile.mid) || 0);
      if (!(mid > 0) || this.mySpace.loading) return;
      const myGen = ++this.gen;
      if (this._mySpaceCache) delete this._mySpaceCache[order];
      this._mySpaceAllItems = [];
      this.mySpaceAllCount = 0;
      this.mySpace.items = [];
      this.mySpace.pn = 1;
      this.mySpace.historyCursor = null;
      this.mySpace.noMore = false;
      this.loadMySpaceCard(mid, myGen);
      this.loadMySpaceList(mid, order, myGen, false);
    },
    loadMoreMySpace() {
      const mid = this.profile && Math.floor(Number(this.profile.mid) || 0);
      if (!(mid > 0) || this.mySpace.loading || this.mySpace.noMore) return;
      const myGen = ++this.gen;
      this.loadMySpaceList(mid, this.mySpace.order || 'pubdate', myGen, true);
    },
    async onMySpaceLoadMore() {
      const mid = this.profile && Math.floor(Number(this.profile.mid) || 0);
      if (!(mid > 0) || this.mySpace.loading) return;
      const now = Date.now();
      if (now - (this._mySpaceLoadMoreAt || 0) < 300) return;
      this._mySpaceLoadMoreAt = now;
      const all = this._mySpaceAllItems || [];
      const cur = this.mySpace.items.length;
      if (cur < all.length) {
        const nextCount = Math.min(all.length, cur + this.spaceBatchSize());
        this.mySpace.items = all.slice(0, nextCount);
        this.resetScrollerLoadmore('mySpaceScroller');
        return;
      }
      if (!this.mySpace.noMore) {
        const myGen = ++this.gen;
        await this.loadMySpaceList(mid, this.mySpace.order || 'pubdate', myGen, true);
      }
      this.resetScrollerLoadmore('mySpaceScroller');
    },
    onTapMineLogout() {
      if (!this.profile) return;
      this.mineView = 'logout';
    },
    onCancelLogout() {
      this.mineView = 'info';
    },
    async onConfirmLogout() {
      await this.onLogout();
      this.mineView = 'info';
    },
    async onLogout() {
      const sessRes = await loadSessionWithStatus();
      const base = sessRes.ok ? sessRes.session : (this.session || sessRes.session);
      const sess = Object.assign({}, base, { version: 2, login: null });
      await saveSession(sess);
      this.session = sess;
      this.client.setCookie(cookieFromSession(sess));
      this.profile = null;
      this.profileStatus = '';
      this.resetMySpace();
      // 退出后推荐应回到匿名形态 → 同样作废缓存
      this.rcmdItems = [];
      logWarn('[bili] logout; rcmd cache invalidated');
    },
    async onRefreshProfile() {
      const prof = parseNavProfile(await this.client.request('/x/web-interface/nav'));
      if (prof.ok) {
        this.profile = prof;
        this.profileStatus = '已验证';
        logWarn('[bili] profile refresh ok lv=' + prof.level);
      } else {
        this.profileStatus =
          prof.stage === 'unauthorized' ? '已过期，请重新扫码' : ('失败：' + prof.message);
        if (prof.stage === 'unauthorized') this.profile = this.profile; // 保留展示，由用户决定退出
        logWarn('[bili] profile refresh fail: ' + prof.stage);
      }
    },

    /* ---------- 「我的 → 视频调节 / 直播」设置 ----------
     * falcon 没有原生下拉，四行设置全部是「点击轮转到下一个选项」。
     * 为什么不用弹层选择：播放页右栏已经被收藏夹覆盖层占过一次，再叠一层交互
     * 状态机会让「我的」页的分支爆炸；轮转零状态、零弹层，且当前值永远可见。
     * 每次改动立刻落盘（setStorage 才真正写），重启后仍然生效。 */
    async onCyclePlayerMode() {
      this.videoSettings = Object.assign({}, this.videoSettings, {
        playerMode: nextOptionId(PLAYER_MODE_OPTIONS, this.videoSettings.playerMode)
      });
      await saveVideoSettings(this.videoSettings);
      logWarn('[bili] playerMode → ' + this.videoSettings.playerMode);
    },
    async onCycleVideoQuality() {
      this.videoSettings = Object.assign({}, this.videoSettings, {
        videoQuality: nextOptionId(VIDEO_QUALITY_OPTIONS, this.videoSettings.videoQuality)
      });
      await saveVideoSettings(this.videoSettings);
      logWarn('[bili] videoQuality → ' + this.videoSettings.videoQuality);
    },
    async onCycleLiveQuality() {
      this.videoSettings = Object.assign({}, this.videoSettings, {
        liveQuality: nextOptionId(LIVE_QUALITY_OPTIONS, this.videoSettings.liveQuality)
      });
      await saveVideoSettings(this.videoSettings);
      logWarn('[bili] liveQuality → ' + this.videoSettings.liveQuality);
    },
    async onToggleAutoRotatePortrait() {
      const next = !isAutoRotatePortrait(this.videoSettings);
      this.videoSettings = Object.assign({}, this.videoSettings, {
        autoRotatePortrait: next
      });
      await saveVideoSettings(this.videoSettings);
      logWarn('[bili] autoRotatePortrait → ' + next);
    },
    autoRotatePortraitText() {
      return autoRotatePortraitLabel(this.videoSettings);
    },
    async onToggleScreenOffPlay() {
      const next = !isScreenOffPlay(this.videoSettings);
      this.videoSettings = Object.assign({}, this.videoSettings, {
        screenOffPlay: next
      });
      await saveVideoSettings(this.videoSettings);
      logWarn('[bili] screenOffPlay → ' + next);
      if (!next && this.play && this.play.audioOnly && !this.play.listenMode && !this._audioSwitchBusy) {
        this.exitScreenOffAudioMode('toggleOff');
      }
    },
    screenOffPlayText() {
      return screenOffPlayLabel(this.videoSettings);
    },
    ensureAudioSubtitles() {
      if (this.mode !== 'play' || this.isLivePlay) return;
      if (this.ccHaveGoodCues() || this.cc.loading || this.cc.dead) return;
      const myGen = this.gen;
      if (this.cc.tracks && this.cc.tracks.length > 0) {
        this.loadCcCues(myGen, this.cc.tracks).then(() => {}, () => {});
        return;
      }
      if (this.hasLogin) {
        this.reloadCc(myGen).then(() => {}, () => {});
      }
    },
    async onToggleListenMode() {
      if (this.mode !== 'play' || this._audioSwitchBusy) return;
      const next = !(this.play && this.play.listenMode);
      this.play.listenMode = next;
      logWarn('[bili] listenMode → ' + next);
      if (next) {
        this.ui.chrome = true;
        this.clearAutoHide();
        this.ensureAudioSubtitles();
        if (this.play.state !== 'ended' && !this.play.audioOnly) {
          await this.enterScreenOffAudioMode('listenOn', { force: true });
        } else {
          this.stopKeepScreen('listenOn');
        }
        return;
      }
      this.sleepTimer.pickerOpen = false;
      if (this.play.audioOnly && this.play.state !== 'ended') {
        await this.exitScreenOffAudioMode('listenOff');
      } else {
        this.startKeepScreen();
      }
    },
    onAudioStageTap() {
      this.onTogglePlay();
    },
    sleepPad2(n) {
      return sleepPad2Val(n);
    },
    sleepWheelTextClass(val, sel) {
      const d = Math.abs(val - sel);
      if (d === 0) return 'sleep-w-on';
      if (d === 1) return 'sleep-w-near';
      return 'sleep-w-far';
    },
    sleepWheelTextStyle(val, sel) {
      const d = Math.abs(val - sel);
      if (d === 0) return this.themeStyles.accentText;
      if (d === 1) return this.isPortraitPlay ? this.themeStyles.text : this.themeStyles.playText;
      return this.isPortraitPlay ? this.themeStyles.textDim : this.themeStyles.playTextDim;
    },
    onTapSleepTimerBtn() {
      if (this.mode !== 'play') return;
      if (this.sleepTimer.pickerOpen) {
        this.closeSleepPicker();
      } else {
        this.openSleepPicker();
      }
    },
    openSleepPicker() {
      this.ui.side = false;
      this.interact.visible = false;
      this.favOverlay = false;
      if (this.sleepTimer.active && this.sleepTimer.remainMs > 0) {
        const totalMin = Math.max(1, Math.ceil(this.sleepTimer.remainMs / 60000));
        this.sleepTimer.wheelHour = clampSleepHour(Math.floor(totalMin / 60));
        this.sleepTimer.wheelMin = clampSleepMinute(totalMin % 60);
      }
      this.sleepTimer.pickerOpen = true;
      const syncWheels = () => {
        if (!this.sleepTimer.pickerOpen) return;
        this.snapSleepWheel('hour', this.sleepTimer.wheelHour);
        this.snapSleepWheel('min', this.sleepTimer.wheelMin);
      };
      this.$nextTick(() => {
        syncWheels();
        const t = setTimeout(syncWheels, 60);
        this._timers.add(t);
      });
    },
    closeSleepPicker() {
      this.sleepTimer.pickerOpen = false;
    },
    snapSleepWheel(kind, idx) {
      const isHour = kind === 'hour';
      const refName = isHour ? 'sleepHourWheel' : 'sleepMinWheel';
      const el = this.$refs && this.$refs[refName];
      if (!el || typeof el.scrollTop !== 'function') return;
      const clamped = isHour ? clampSleepHour(idx) : clampSleepMinute(idx);
      const y = clamped * SLEEP_WHEEL_ITEM_H;
      if (isHour) this._sleepHourProgramAt = Date.now();
      else this._sleepMinProgramAt = Date.now();
      try {
        el.scrollTop(y);
      } catch (e) {}
    },
    onSleepHourScroll(e) {
      if (Date.now() - (this._sleepHourProgramAt || 0) < 180) return;
      const idx = wheelIndexFromScrollY(this.readScrollY(e), SLEEP_WHEEL_ITEM_H, SLEEP_HOURS.length - 1);
      if (this.sleepTimer.wheelHour !== idx) this.sleepTimer.wheelHour = idx;
      if (this._sleepHourSnapT) {
        clearTimeout(this._sleepHourSnapT);
        this._timers.delete(this._sleepHourSnapT);
      }
      this._sleepHourSnapT = setTimeout(() => {
        this._sleepHourSnapT = 0;
        if (this.sleepTimer.pickerOpen) this.snapSleepWheel('hour', this.sleepTimer.wheelHour);
      }, 160);
      this._timers.add(this._sleepHourSnapT);
    },
    onSleepMinScroll(e) {
      if (Date.now() - (this._sleepMinProgramAt || 0) < 180) return;
      const idx = wheelIndexFromScrollY(this.readScrollY(e), SLEEP_WHEEL_ITEM_H, SLEEP_MINUTES.length - 1);
      if (this.sleepTimer.wheelMin !== idx) this.sleepTimer.wheelMin = idx;
      if (this._sleepMinSnapT) {
        clearTimeout(this._sleepMinSnapT);
        this._timers.delete(this._sleepMinSnapT);
      }
      this._sleepMinSnapT = setTimeout(() => {
        this._sleepMinSnapT = 0;
        if (this.sleepTimer.pickerOpen) this.snapSleepWheel('min', this.sleepTimer.wheelMin);
      }, 160);
      this._timers.add(this._sleepMinSnapT);
    },
    onPickSleepHour(h) {
      this.sleepTimer.wheelHour = clampSleepHour(h);
      this.snapSleepWheel('hour', this.sleepTimer.wheelHour);
    },
    onPickSleepMin(m) {
      this.sleepTimer.wheelMin = clampSleepMinute(m);
      this.snapSleepWheel('min', this.sleepTimer.wheelMin);
    },
    onConfirmSleepTimer() {
      const ms = computeSleepDurationMs(this.sleepTimer.wheelHour, this.sleepTimer.wheelMin);
      if (ms <= 0) {
        this.onCancelSleepTimer();
        return;
      }
      const now = Date.now();
      this.sleepTimer.active = true;
      this.sleepTimer.endAtMs = now + ms;
      this.sleepTimer.remainMs = ms;
      this.sleepTimer.pickerOpen = false;
      this.startSleepTick();
      logWarn('[bili] sleepTimer started: ' + formatSleepPickLabel(this.sleepTimer.wheelHour, this.sleepTimer.wheelMin));
    },
    onCancelSleepTimer() {
      const wasActive = this.sleepTimer.active;
      this.clearSleepTimer();
      this.sleepTimer.pickerOpen = false;
      if (wasActive) logWarn('[bili] sleepTimer cancelled');
    },
    startSleepTick() {
      if (this._sleepTick) {
        clearInterval(this._sleepTick);
        this._intervals.delete(this._sleepTick);
      }
      this._sleepTick = setInterval(() => {
        if (!this.sleepTimer.active) return;
        const remain = Math.max(0, this.sleepTimer.endAtMs - Date.now());
        this.sleepTimer.remainMs = remain;
        if (remain <= 0) {
          this.onSleepTimerExpired();
        }
      }, 500);
      this._intervals.add(this._sleepTick);
    },
    clearSleepTimer() {
      if (this._sleepTick) {
        clearInterval(this._sleepTick);
        this._intervals.delete(this._sleepTick);
        this._sleepTick = 0;
      }
      if (this.sleepTimer) {
        this.sleepTimer.active = false;
        this.sleepTimer.endAtMs = 0;
        this.sleepTimer.remainMs = 0;
        this.sleepTimer.pickerOpen = false;
      }
    },
    async onSleepTimerExpired() {
      this.clearSleepTimer();
      logWarn('[bili] sleepTimer expired → pause playback');
      if (this.mode !== 'play') return;
      if (this.play.state !== 'playing') {
        this.play.note = '定时结束，已暂停';
        return;
      }
      const myGen = this.gen;
      try {
        const r = await togglePlay(this.makeCtx(myGen), true);
        if (this.gen !== myGen) return;
        this.play.state = (r && r.state === 'paused') ? 'paused' : 'paused';
        this.play.note = '定时结束，已暂停';
        this.syncCurrentPlaybackHistory();
        this.syncChromeForState();
      } catch (e) {
        logWarn('[bili] sleepTimer pause fail: ' + ((e && e.message) || e));
      }
    },
    openPtComments(tab) {
      this.ptTab = tab || 'reply';
      this.ptCommentOpen = true;
    },
    closePtComments() {
      this.ptCommentOpen = false;
      this.replyDetail = null;
    },
    async onTogglePortraitMode() {
      if (this._portraitSwitching) return;
      const s = this.play.session;
      if (!s || s.live || !s.openArgs) return;
      this._portraitSwitching = true;
      this.stopPoll();
      const myGen = this.gen;
      const prevPortrait = s.portrait === true;
      const nextPortrait = !prevPortrait;
      const posMs = Math.max(0, Math.floor(this.play.positionMs || 0));
      const wasPaused = this.play.state === 'paused';
      try {
        this.play.state = 'loading';
        this.play.note = nextPortrait ? '切换竖屏中…' : '切换横屏中…';
        const p = await ensureProfile();
        if (this.gen !== myGen) return;
        const nextSession = Object.assign({}, s, { portrait: nextPortrait });
        const rectRes = await this.buildVideoRect(nextSession);
        if (this.gen !== myGen) return;
        const rect = rectRes ? rectRes.physical : s.rectPhysical;
        const transpose = nextPortrait ? 0 : p.transpose;
        const swScale = nextPortrait ? (p.swScale || 2) : p.swScale;
        /* 先在旧布局 + holeVisible=false 下彻底关停旧 KMS 管线，再切竖屏 DOM 与重开，避免父子双 @click 或带帧切换挖洞导致 X6 Pro 崩溃 */
        await closeSession(this.makeCtx(myGen));
        if (this.gen !== myGen) return;
        this.ptCommentOpen = false;
        this.ui.side = false;
        this.ui.chrome = false;
        this.videoScale = 1;
        this.videoPanX = 0;
        this.videoPanY = 0;
        this.clearPinchState();
        this.play.session = nextSession;
        const r = await reopenSession(this.makeCtx(myGen), this.play.session, posMs, rect, {
          transpose: transpose,
          swScale: swScale,
          audioOnly: !!(this.play && this.play.listenMode)
        });
        if (this.gen !== myGen) return;
        if (!r || !r.ok) {
          this.play.session = Object.assign({}, s, { portrait: prevPortrait });
          this.play.state = 'error';
          this.play.note = (r && r.message) || '切换方向失败';
          return;
        }
        this._rectKey = rect ? (rect.x + ',' + rect.y + ',' + rect.width + ',' + rect.height) : '';
        this._zoomViewKey = '';
        this._dmLastTickKey = '';
        this.dm.fed = false;
        this.dm.native = -1;
        if (this._dmLaneState) resetDmLaneState(this._dmLaneState);
        this.play.state = wasPaused ? 'paused' : 'playing';
        this.play.note = '';
        if (wasPaused) {
          try { await player.pause(); } catch (_) {}
        }
        this.startPoll(myGen);
      } finally {
        this._portraitSwitching = false;
      }
    },
    // 模板不能直接调模块函数 → 方法转发（两个 label）
    // 名字刻意与导入的 videoQualityLabel 等不同：方法内直接调同名导入虽然也能解析到
    // 模块作用域，但读代码时极易误以为递归，改名规避歧义。
    playerModeText() {
      return playerModeLabel(this.videoSettings);
    },
    vqText() {
      return videoQualityLabel(this.videoSettings);
    },
    lqText() {
      return liveQualityLabel(this.videoSettings);
    },

    /* ---------- 检查更新（双源 Release：GitCode 主 / GitHub 备）----------
     *
     * 三条硬约束（都是真机实测，别按常识改）：
     *   1) 检测走**直连** api.github.com。镜像 v4.gh-proxy.org 访问 api.github.com
     *      会被共享出口 IP 限流（实测 403 rate limit exceeded），所以镜像只用于下载。
     *   2) 只用 /releases/latest —— 它天然排除 prerelease 与 draft，满足「不检测预览版」。
     *   3) 弹窗是**整页替换**不是浮层：falcon 的 position:absolute 不可靠，全仓零
     *      z-index，靠 upd.visible 让正常视图整体不渲染。
     *
     * 手动检测永远弹（用户主动点了就得有反馈，包括「已是最新」），
     * 自动检测要过 shouldAutoPrompt 三关（跳过版本 / 今天内不提示 / 不是更新版本）。
     */
    async checkUpdate(mode) {
      const m = mode === 'manual' ? 'manual' : 'auto';
      this.upd = {
        visible: true,
        mode: m,
        source: SOURCES[0].id,
        stage: 'checking',
        message: '正在检查最新正式版本…',
        release: null,
        lines: [],
        tip: ''
      };
      const r = await fetchLatestRelease();
      if (!r.ok) {
        logWarn('[bili] upd check fail: ' + r.stage + ' ' + (r.message || ''));
        this.upd = Object.assign({}, this.upd, {
          stage: 'error',
          message: (r.message || '网络错误'),
          tip: '检查失败不影响正常观看；稍后可再试一次'
        });
        return;
      }
      if (!isNewer(r.release.tag, APP_VERSION)) {
        this.upd = Object.assign({}, this.upd, {
          source: r.source || this.upd.source,
          stage: 'latest',
          message: '当前 v' + APP_VERSION + ' 已是线上最新的正式版本（' + r.release.tag + '）',
          release: r.release,
          // 已是最新时也把**本版本**的发布说明摆出来 —— 用户点「检查更新」多半
          // 就是想看看这版改了什么，左栏空着一句占位反而像坏了。
          lines: bodyLines(r.release.body)
        });
        return;
      }
      this.updShowReady(m, r.release, r.source);
    },

    // 「发现新版本」：把发布说明切成行（<text> 里不能有换行，见 base.less 铁律）
    updShowReady(mode, release, source) {
      this.upd = {
        visible: true,
        mode: mode,
        source: source || this.upd.source || SOURCES[0].id,
        stage: 'ready',
        message: '新版本 ' + release.tag + ' · 当前 v' + APP_VERSION,
        release: release,
        lines: bodyLines(release.body),
        tip: ''
      };
      logWarn('[bili] upd ready ' + release.tag + ' src=' + this.upd.source +
              ' asset=' + (release.assetName || '-') + ' size=' + (release.assetSize || 0));
    },

    // 进入软件时的自动检测（静默失败：检查更新绝不能打断正常观看）
    async autoCheckUpdate() {
      try {
        const st = normalizeUpdateState(await getJson(KEYS.update, null));
        const r = await fetchLatestRelease();
        if (!r.ok) {
          logWarn('[bili] upd auto check fail: ' + r.stage + ' ' + (r.message || ''));
          return;
        }
        if (!shouldAutoPrompt(st, r.release.tag, APP_VERSION, Date.now())) {
          logWarn('[bili] upd auto suppressed (skip=' + (st.skipVersion || '-') +
                  ' quiet=' + (st.quietDay || '-') + ' remote=' + r.release.tag + ')');
          return;
        }
        this.updShowReady('auto', r.release, r.source);
      } catch (e) {
        logWarn('[bili] upd auto check error: ' + ((e && e.message) || e));
      }
    },

    updHide() {
      this.upd = Object.assign({}, this.upd, { visible: false, busy: false });
    },

    /* ---------- 在线公告（GitCode BiliNext-Announcement） ---------- */
    async autoCheckAnnouncement() {
      try {
        const st = normalizeAnnouncementState(await getJson(KEYS.announcement, null));
        const r = await fetchAnnouncements(st);
        if (!r || !r.ok || !Array.isArray(r.items) || !r.items.length) return;
        this.ann = {
          visible: true,
          viewMode: 'detail',
          fromList: false,
          loading: false,
          error: '',
          index: 0,
          items: r.items
        };
        logWarn('[bili] ann loaded count=' + r.items.length);
      } catch (e) {
        logWarn('[bili] ann check error: ' + ((e && e.message) || e));
      }
    },

    async onOpenAnnList() {
      if (this.ann.loading) return;
      this.ann = {
        visible: true,
        viewMode: 'list',
        fromList: true,
        loading: true,
        error: '',
        index: 0,
        items: []
      };
      const r = await fetchAllAnnouncements();
      if (!r || !r.ok) {
        this.ann = Object.assign({}, this.ann, {
          loading: false,
          error: '拉取公告失败：' + ((r && r.message) || '网络错误')
        });
        return;
      }
      this.ann = Object.assign({}, this.ann, {
        loading: false,
        error: '',
        items: Array.isArray(r.items) ? r.items : []
      });
    },

    onSelectAnnItem(idx) {
      const i = Number(idx);
      if (isNaN(i) || i < 0 || i >= this.ann.items.length) return;
      this.ann = Object.assign({}, this.ann, {
        viewMode: 'detail',
        fromList: true,
        index: i
      });
    },

    onBackAnnList() {
      this.ann = Object.assign({}, this.ann, {
        viewMode: 'list',
        fromList: true
      });
    },

    onAnnPrev() {
      if (this.ann.index > 0) {
        this.ann = Object.assign({}, this.ann, { index: this.ann.index - 1 });
      }
    },

    onAnnNext() {
      if (this.ann.index < this.ann.items.length - 1) {
        this.ann = Object.assign({}, this.ann, { index: this.ann.index + 1 });
      }
    },

    async onAnnDismiss() {
      const cur = this.annCurrent;
      if (!cur) {
        this.ann = Object.assign({}, this.ann, { visible: false });
        return;
      }
      try {
        const st = normalizeAnnouncementState(await getJson(KEYS.announcement, null));
        const next = dismissAnnouncement(st, cur.id);
        await setJson(KEYS.announcement, next);
      } catch (e) {}
      const rest = this.ann.items.filter((it) => it && it.id !== cur.id);
      if (!rest.length) {
        this.ann = Object.assign({}, this.ann, { visible: false, index: 0, items: [] });
      } else {
        const nextIdx = this.ann.index >= rest.length ? rest.length - 1 : this.ann.index;
        this.ann = Object.assign({}, this.ann, { visible: true, viewMode: 'detail', fromList: false, index: nextIdx, items: rest });
      }
      logWarn('[bili] ann dismissed ' + cur.id);
    },

    onAnnClose() {
      this.ann = Object.assign({}, this.ann, { visible: false });
    },

    /* ---------- 工单反馈（GitCode Issue：dz56dz/BiliNext-Report 填表） ---------- */
    ticketFieldPreview(val, placeholder) {
      const s = typeof val === 'string' ? val.replace(/\r?\n/g, ' ').trim() : '';
      return s || placeholder;
    },

    async onOpenTicket() {
      const env = readFalconEnv();
      const pf = buildProfile({ env: env });
      const detectedModel = mapProfileToDeviceLabel(pf && pf.name, env && env.model);
      const cur = this.ticket || {};
      const keepUserModel = cur.modelPicked && DEVICE_MODEL_OPTIONS.indexOf(cur.deviceModel) >= 0;
      this.ticket = {
        visible: true,
        deviceModel: keepUserModel ? cur.deviceModel : detectedModel,
        modelPicked: !!keepUserModel,
        boardModel: cur.boardModel || '',
        osBuild: cur.osBuild || '',
        connectedDevice: cur.connectedDevice || '',
        description: cur.description || '',
        steps: cur.steps || '',
        expected: cur.expected || '',
        actual: cur.actual || '',
        frequency: cur.frequency === 'occasional' ? 'occasional' : 'always',
        sending: false,
        status: '',
        statusIsErr: false
      };
      logWarn('[bili] ticket open model=' + detectedModel);
      try {
        const hw = await player.getHardwareInfo();
        if (hw && (hw.hardwareModel || hw.boardModel || hw.osBuild) && this.ticket) {
          const nativeModel = mapProfileToDeviceLabel(pf && pf.name, env && env.model, hw);
          const patch = {
            boardModel: hw.boardModel || this.ticket.boardModel,
            osBuild: hw.osBuild || this.ticket.osBuild
          };
          if (!this.ticket.modelPicked && nativeModel) {
            patch.deviceModel = nativeModel;
          }
          this.ticket = Object.assign({}, this.ticket, patch);
          logWarn('[bili] ticket hw=' + (hw.hardwareModel || nativeModel) + ' board=' + (hw.boardModel || ''));
        }
      } catch (e) { /* 忽略原生硬件探测异常 */ }
      if (!this.ticket.connectedDevice) {
        try {
          const mac = await player.getConnectedBluetoothMac();
          if (mac && this.ticket && this.ticket.visible && !this.ticket.connectedDevice) {
            this.ticket = Object.assign({}, this.ticket, { connectedDevice: '蓝牙音频设备（已连接）' });
          }
        } catch (e) { /* 忽略蓝牙探测异常 */ }
      }
    },

    onTicketCancel() {
      if (this.ticket && this.ticket.sending) return;
      this.ticket = Object.assign({}, this.ticket, {
        visible: false,
        status: '',
        statusIsErr: false
      });
    },

    onTicketCycleModel() {
      if (this.ticket && this.ticket.sending) return;
      const idx = DEVICE_MODEL_OPTIONS.indexOf(this.ticket.deviceModel);
      const next = DEVICE_MODEL_OPTIONS[(idx + 1) % DEVICE_MODEL_OPTIONS.length];
      this.ticket = Object.assign({}, this.ticket, { deviceModel: next, modelPicked: true });
    },

    onTicketFreq(freqId) {
      if (this.ticket && this.ticket.sending) return;
      this.ticket = Object.assign({}, this.ticket, {
        frequency: freqId === 'occasional' ? 'occasional' : 'always'
      });
    },

    async onTicketFieldInput(field) {
      if (!this.ticket || this.ticket.sending) return;
      const metaMap = {
        description: { placeholder: '请简述遇到的问题（如：黑屏、音画不同步等）', maxlength: 500 },
        steps: { placeholder: '1. 打开… 2. 点击… 3. 出现…', maxlength: 500 },
        expected: { placeholder: '请填写预期正常表现', maxlength: 300 },
        actual: { placeholder: '请填写实际异常表现', maxlength: 300 },
        connectedDevice: { placeholder: '如蓝牙耳机/音箱型号，无则留空', maxlength: 100 }
      };
      const cfg = metaMap[field];
      if (!cfg) return;
      const myGen = this.gen;
      this.imBusy = true;
      try {
        const r = await input.open({
          value: String(this.ticket[field] || ''),
          placeholder: cfg.placeholder,
          maxlength: cfg.maxlength
        });
        if (this.gen !== myGen) return;
        if (r && r.error) {
          this.ticket = Object.assign({}, this.ticket, {
            status: '输入法不可用（' + r.error + '）',
            statusIsErr: true
          });
          logWarn('[bili] ticket input fail: ' + r.error);
          return;
        }
        if (r && r.confirmed) {
          const patch = { status: '', statusIsErr: false };
          patch[field] = (r.text || '').trim();
          this.ticket = Object.assign({}, this.ticket, patch);
        }
      } finally {
        this.imBusy = false;
      }
    },

    async onTicketSend() {
      if (!this.ticket || this.ticket.sending) return;
      const desc = String(this.ticket.description || '').trim();
      if (!desc) {
        this.ticket = Object.assign({}, this.ticket, {
          status: '请先点击「问题描述 *」填写内容',
          statusIsErr: true
        });
        return;
      }
      this.ticket = Object.assign({}, this.ticket, {
        sending: true,
        status: '正在收集近30分钟日志并发送工单…',
        statusIsErr: false
      });
      try {
        const jsLogs = getRecentLogs(FEEDBACK_LOG_WINDOW_MS);
        let nativeLogText = '';
        try {
          const tail = await player.logTail(8192);
          if (tail && tail.ok && typeof tail.text === 'string') {
            nativeLogText = tail.text;
          }
        } catch (e) {
          nativeLogText = '';
        }
        const env = readFalconEnv();
        const pf = await ensureProfile().catch(() => buildProfile({ env: env }));
        const meta = {
          appVersion: APP_VERSION,
          model: env && env.model ? env.model : '',
          profile: pf && pf.name ? pf.name : '',
          playerImpl: player.getPlayerImpl(),
          screen: pf && pf.cfg ? pf.cfg.width + 'x' + pf.cfg.height : '',
          boardModel: this.ticket.boardModel || '',
          osBuild: this.ticket.osBuild || ''
        };
        const res = await submitFeedback({
          form: {
            deviceModel: this.ticket.deviceModel,
            appVersion: APP_VERSION,
            connectedDevice: this.ticket.connectedDevice,
            description: desc,
            steps: this.ticket.steps,
            expected: this.ticket.expected,
            actual: this.ticket.actual,
            frequency: this.ticket.frequency
          },
          jsLogs: jsLogs,
          nativeLogText: nativeLogText,
          meta: meta
        });
        const issueTip = res && res.number ? '（#' + res.number + '）' : '';
        this.ticket = Object.assign({}, this.ticket, {
          visible: true,
          connectedDevice: '',
          description: '',
          steps: '',
          expected: '',
          actual: '',
          frequency: 'always',
          sending: false,
          status: '发送成功' + issueTip + '，感谢反馈！',
          statusIsErr: false
        });
        this.statusText = '工单反馈已发送' + issueTip;
        setTimeout(() => {
          if (this.ticket && this.ticket.visible && !this.ticket.sending && !this.ticket.description) {
            this.ticket = Object.assign({}, this.ticket, { visible: false, status: '', statusIsErr: false });
          }
        }, 1200);
      } catch (e) {
        const msg = (e && e.message) || String(e || '发送失败');
        this.ticket = Object.assign({}, this.ticket, {
          sending: false,
          status: msg,
          statusIsErr: true
        });
      }
    },

    onOpenSponsor() {
      this.sponsorVisible = true;
    },

    onCloseSponsor() {
      this.sponsorVisible = false;
    },

    // 「暂不更新」/「关闭」：只关窗，不写任何持久状态（下次进软件还会提醒）
    onUpdClose() {
      if (this.updBusy) return;
      logWarn('[bili] upd close (mode=' + this.upd.mode + ' stage=' + this.upd.stage + ')');
      this.updHide();
    },

    // 「跳过此版本」：持久化到 storage，只有出现**更高**版本时才会再提醒
    async onUpdSkip() {
      const r = this.upd.release;
      if (!r) return;
      const st = normalizeUpdateState(await getJson(KEYS.update, null));
      const next = Object.assign({}, st, { skipVersion: r.tag });
      await setJson(KEYS.update, next);
      logWarn('[bili] upd skip ' + r.tag);
      this.updHide();
    },

    // 「今天内不提示」：按**本地日期**记一天（用户理解的「今天」是设备时区的今天）
    async onUpdQuiet() {
      const st = normalizeUpdateState(await getJson(KEYS.update, null));
      const next = Object.assign({}, st, { quietDay: dayKey(Date.now()) });
      await setJson(KEYS.update, next);
      logWarn('[bili] upd quiet until tomorrow (' + next.quietDay + ')');
      this.updHide();
    },

    // 「查看发布页」：词典笔上没有能唤起浏览器的 JSAPI（全仓 grep 确认），
    // 所以只能把地址显示出来让用户自己抄/扫码，不能假装能跳转。
    onUpdShowUrl() {
      const r = this.upd.release;
      const url = (r && r.htmlUrl) || REPO_URL;
      this.upd = Object.assign({}, this.upd, { tip: url });
      logWarn('[bili] upd release page: ' + url);
    },

    /* 换源下载：按指定平台重新取 Release 再直连下载。
     * 为什么需要两个按钮而不是只留一个：「部分用户网络环境无法连接 github」是真实的，
     * 反过来 GitHub 在某些海外/校园网又比 GitCode 稳。两个平台互为备用，
     * 但**都走直连** —— 用户明确要求去掉镜像（v3.5.6）。 */
    async onUpdInstallFrom(onlyId) {
      const id = onlyId || this.upd.source;
      const cur = this.upd.release;
      // 目标源就是当前命中的源、包也已经在手 -> 不用再请求一次
      if (id === this.upd.source && cur && cur.assetUrl) {
        await this.onUpdInstall();
        return;
      }
      const tag = cur ? cur.tag : '-';
      this.upd = Object.assign({}, this.upd, {
        stage: 'checking',
        message: '正在从 ' + sourceLabel(id) + ' 获取 ' + tag + '…',
        tip: ''
      });
      logWarn('[bili] upd switch source -> ' + id + ' for ' + tag);
      const r = await fetchLatestRelease(id);
      if (!r.ok || !r.release || !r.release.assetUrl) {
        this.upd = Object.assign({}, this.upd, {
          stage: 'ready',
          message: '新版本 ' + tag + ' · 当前 v' + APP_VERSION,
          tip: sourceLabel(id) + ' 暂时取不到该版本，可点另一个按钮重试'
        });
        logWarn('[bili] upd switch source fail ' + id + ': ' + (r.message || '-'));
        return;
      }
      // 两个平台的发布顺序不保证同步：目标平台上可能还没有这个 tag。
      // 这时**不能**把手上那个源的包当作"从目标源下载"去下 —— 日志和提示都会说谎，
      // 用户也会以为 GitHub 能通（实际根本没连到 GitHub）。宁可明确报"还没有"。
      const sameOrNewer = r.release.tag === tag || isNewer(r.release.tag, tag);
      if (!sameOrNewer) {
        this.upd = Object.assign({}, this.upd, {
          stage: 'ready',
          message: '新版本 ' + tag + ' · 当前 v' + APP_VERSION,
          tip: sourceLabel(id) + ' 上还没有 ' + tag + '，可点另一个按钮'
        });
        logWarn('[bili] upd switch source: ' + id + ' has ' + r.release.tag +
                ' < ' + tag + ' -> keep ' + this.upd.source);
        return;
      }
      this.upd = Object.assign({}, this.upd, {
        source: r.source,
        stage: 'ready',
        release: r.release,
        message: '新版本 ' + r.release.tag + ' · 当前 v' + APP_VERSION
      });
      await this.onUpdInstall();
    },

    /* 下载 + 安装，**只走直连**（v3.5.6 起没有镜像按钮）。
     * altSourceId 给了且首源失败时，换另一个平台再试一次：
     * 「我的」页手动检测只有 2 个按钮，用户没法自己换源，必须有兜底。 */
    async onUpdInstall(altSourceId) {
      if (this.upd.stage === 'downloading' || this.upd.stage === 'installing') return;
      const r = this.upd.release;
      if (!r || !r.assetUrl) {
        this.upd = Object.assign({}, this.upd, { tip: '该版本没有可用安装包，请到发布页手动下载' });
        return;
      }
      if (await this.updTryInstall(r, this.updSourceLabel)) return;
      if (!altSourceId) return;
      // 换源重试：换的是**源**，不是镜像前缀
      const alt = sourceById(altSourceId);
      this.upd = Object.assign({}, this.upd, {
        stage: 'checking',
        message: '正在从 ' + alt.label + ' 重试…',
        tip: ''
      });
      logWarn('[bili] upd retry via source ' + alt.id);
      const r2 = await fetchLatestRelease(alt.id);
      if (!r2.ok || !r2.release || !r2.release.assetUrl) {
        this.upd = Object.assign({}, this.upd, {
          stage: 'error',
          message: '两个平台都取不到安装包',
          tip: '请到发布页手动下载'
        });
        return;
      }
      this.upd = Object.assign({}, this.upd, {
        source: r2.source,
        stage: 'ready',
        release: r2.release,
        message: '新版本 ' + r2.release.tag + ' · 当前 v' + APP_VERSION
      });
      await this.updTryInstall(r2.release, alt.label);
    },

    /* 单个源上的一次完整「下载 -> 安装」。成功返回 true；失败返回 false 并把
     * 阶段的 message/tip 写好（调用方决定要不要换源重试）。 */
    async updTryInstall(rel, label) {
      const url = downloadUrl(rel.assetUrl, false);
      if (!url) {
        this.upd = Object.assign({}, this.upd, {
          stage: 'error',
          message: '没有可用的下载地址',
          tip: '请到发布页手动下载'
        });
        return false;
      }
      this.upd = Object.assign({}, this.upd, {
        stage: 'downloading',
        message: '正在从 ' + label + ' 下载 ' + (rel.assetName || '安装包') + '…',
        tip: progressText(0, rel.assetSize)
      });
      logWarn('[bili] upd download via ' + label + ' 直连: ' + url);
      let lastPct = -1;
      const d = await downloadFileToDisk(url, (pct) => {
        if (pct === lastPct || this.upd.stage !== 'downloading') return;
        lastPct = pct;
        this.upd = Object.assign({}, this.upd, {
          tip: pct + '%'
        });
      });
      if (!d.ok) {
        logWarn('[bili] upd download fail via ' + label + ': ' + (d.message || ''));
        this.upd = Object.assign({}, this.upd, {
          stage: 'error',
          message: '下载失败：' + (d.message || '未知错误'),
          tip: d.message || ''
        });
        return false;
      }
      logWarn('[bili] upd downloaded via ' + label + ' -> ' + d.filePath);
      this.upd = Object.assign({}, this.upd, {
        stage: 'installing',
        message: '下载完成，正在安装…',
        tip: d.filePath || ''
      });
      const ins = await installAmr(d.filePath);
      if (!ins.ok) {
        logWarn('[bili] upd install fail: ' + (ins.message || '') +
                ' rc=' + (ins.rc == null ? '?' : ins.rc));
        this.upd = Object.assign({}, this.upd, {
          stage: 'error',
          message: '安装失败：' + (ins.message || '未知错误'),
          tip: '安装包已下载到 ' + (d.filePath || SAVE_DIR)
        });
        return false;
      }
      logWarn('[bili] upd install done ' + rel.tag);
      this.upd = Object.assign({}, this.upd, {
        stage: 'done',
        message: '已安装 ' + rel.tag,
        tip: '重新打开软件即可使用新版本'
      });
      return true;
    },

    /* ---------- 「我的」页手动检测更新 ---------- */
    onCheckUpdateTap() {
      this.checkUpdate('manual');
    },
    onOpenDiag() {
      try {
        if (typeof $falcon !== 'undefined' && $falcon && typeof $falcon.navTo === 'function') {
          $falcon.navTo('diag');
          return;
        }
        logWarn('[bili] open diag fail: $falcon.navTo unavailable');
      } catch (e) {
        logWarn('[bili] open diag fail: ' + ((e && e.message) || e));
      }
    },

    /* probeUpdate：检查更新全链路自证（种子 {"enabled":true,"autotest":true,"probeUpdate":true}）。
     * 为什么需要：http.downloadFile 与 pm.installPackage 的参数形态**没有文档**
     * （libfalcon.so 里只有 `[PMS]empty filepath.` 一条线索），只能靠真机日志确认；
     * 这条探针把检测/下载/安装三次调用的结论逐行打出来，一条 grep 就能判定。 */
    async runUpdateProbe() {
      logWarn('[bili] UPD-PROBE start local=' + APP_VERSION + ' repo=' + REPO_URL);
      const r = await fetchLatestRelease();
      logWarn('[bili] UPD-PROBE check ok=' + (r.ok ? 1 : 0) + ' stage=' + (r.stage || '-') +
              ' msg=' + (r.message || '-') + ' tag=' + (r.ok ? r.release.tag : '-') +
              ' asset=' + (r.ok ? (r.release.assetName || '-') : '-') +
              ' size=' + (r.ok ? r.release.assetSize : 0));
      if (!r.ok) {
        logWarn('[bili] UPD-PROBE FAIL at check');
        return;
      }
      const newer = isNewer(r.release.tag, APP_VERSION);
      logWarn('[bili] UPD-PROBE newer=' + (newer ? 1 : 0) + ' prompt=' +
              (shouldAutoPrompt(normalizeUpdateState(null), r.release.tag, APP_VERSION, Date.now()) ? 1 : 0));
      const link = downloadUrl(r.release.assetUrl, false);
      logWarn('[bili] UPD-PROBE direct url=' + (link || '(none)'));
      if (!link) {
        logWarn('[bili] UPD-PROBE FAIL at url');
        return;
      }
      const d = await downloadFileToDisk(link);
      logWarn('[bili] UPD-PROBE download ok=' + (d.ok ? 1 : 0) +
              ' path=' + (d.filePath || '-') + ' msg=' + (d.message || '-'));
      if (!d.ok) {
        logWarn('[bili] UPD-PROBE FAIL at download');
        return;
      }
      const ins = await installAmr(d.filePath);
      logWarn('[bili] UPD-PROBE install ok=' + (ins.ok ? 1 : 0) +
              ' shape=' + (ins.shape || '-') + ' msg=' + (ins.message || '-'));
      logWarn('[bili] UPD-PROBE done ' + (ins.ok ? 'PASS' : 'FAIL'));
    },

    /* ---------- 生命周期：前后台 / 离开播放页 / 卸载 ----------
     *
     * 三种"离开"必须区分开（defect-inventory P0-6 的核心错误就是把它们混成一个 teardown）：
     *   1. 应用退到后台（onHide）—— 系统级，用户随时回来。**不能 teardown**：
     *      管线进程被杀掉后回来只会看到黑屏，得再点一次播放（用户报的"要点两次"）。
     *      正确处理：暂停播放 + 保留会话 + 停掉保活定时器，onShow 恢复。
     *   2. 离开播放页（onBack / 切 tab）—— 用户主动结束。teardown。
     *   3. 卸载（onUnload）—— 页面销毁。teardown（定时器必须清干净）。
     */
    teardown(note) {
      this.gen++;
      this.stopPoll();
      this.stopLoadingAnim();
      this.stopPlayFadeIn();
      this.clearSpaceChunkTimers();
      this.ui.chrome = true; // 下次进播放页默认展开控件
      this.ui.side = false;  // 沉浸态是"这一次播放"的状态，离开就复位（回列表还是三列）
      this.ui.frame = 0;
      this.clearAutoHide();  // 自动收起句柄必须先清：下面 forEach 只 clearTimeout 不置零
      this._rectDirty = false;
      this._rectPendingReason = '';
      /* 新会话必须清掉矩形记忆：管线是新建的，平面按 build_pipeline 的盒子
       * 重配过，跟我们上一轮记的 chrome 盒子不一定相同。 */
      this._rectKey = '';
      this._zoomViewKey = '';
      this._bgClosed = false;
      this._bgPosMs = 0;
      this._bgWasPaused = false;
      this._bgAudioHidden = false;
      this._audioSwitchBusy = false;
      this._lastScreenOff = false;
      if (this.play) {
        this.play.audioOnly = false;
        this.play.listenMode = false;
      }
      this.clearSleepTimer();
      this._timers.forEach((t) => clearTimeout(t));
      this._timers.clear();
      this.resetExtras(); // 顺手停掉自动连播定时器、清空互动历史与字幕时轴
      /* 弹幕数据必须让 native 也丢掉：下次起播是另一个稿子，
       * 留着旧列表会看到别人的弹幕飘在当前视频上。模式（self.dm.mode）
       * 不动 —— 那是用户设置，换集之后仍按原档显示。 */
      this.clearDmNative();
      this._seekDebounceT = 0; // 排队中的 seek 已随 _timers 一起清掉
      this._choiceT = 0;       // 互动倒计时句柄同上（resetExtras 已 clear）
      this._seekNoteAt = 0;
      cancelNativePosts(); // 丢弃在途 form POST（幂等）
      input.dispose(); // 退订系统输入法回调（幂等）
      // 真正离开播放页才停保活；定时器不清干净会在页面销毁后继续跑
      this.stopKeepScreen('teardown');
      this._bgPaused = false;
      if (this.mode === 'play') {
        closeSession(this.makeCtx(this.gen)).then(
          () => {},
          () => {}
        );
        this._playBackMode = 'browse';
        this.mode = 'browse';
        this.play = idlePlay();
      }
      if (note) this.statusText = note;
    },
    /* 进入/维持播放态 → 启动 20s 屏幕保活（播放态和暂停态都要保活）。
     * 幂等：screen.js 内部是单例 keeper，重复调用只返回当前状态。
     *
     * 注意周期必须 < 30s：`hal-screen keep` 自身只续 30 秒窗口，且 30s 就是第一级
     * 调暗阈值（真机 /etc/input-event-daemon.conf 的 [Idle]）。KEEP_INTERVAL_MS=20000。 */
    startKeepScreen() {
      if (this._noKeep) return; // 诊断模式（noKeep）下不保活，保持息屏前提
      if (this.play && this.play.audioOnly) return;
      if (this._keepOn) return;
      this._keepOn = keepScreenOn();
      if (this._keepOn) {
        logWarn(
          '[bili] 屏幕保活启动 backend=' + (keepScreenBackend() || 'probe-pending') +
          ' interval=' + KEEP_INTERVAL_MS / 1000 + 's'
        );
      } else {
        logWarn('[bili] 屏幕保活不可用（brightness JSAPI 缺失）→ 30s 后系统会自动调暗，需 native 侧兜底');
      }
    },
    /* 停保活（onHide/teardown 共用）。必须打一行含 ticks 的日志：
     * 两次进出播放态后应看到 ticks=0 重新计数 —— 若看到两套 #N 交错，就是定时器泄漏。 */
    stopKeepScreen(where) {
      const wasOn = this._keepOn || isKeepingScreen();
      const ticks = keepScreenTicks();
      keepScreenOff();
      this._keepOn = false;
      if (wasOn) logWarn('[bili] 屏幕保活停止（' + where + '）ticks=' + ticks);
    },
    onShow() {
      if (this.mode === 'play' && this._bgAudioHidden) {
        this._bgAudioHidden = false;
        if (this.play.listenMode) {
          return;
        }
        this.startKeepScreen();
        if (this.play.audioOnly) {
          this.exitScreenOffAudioMode('onShow');
        }
        return;
      }
      /* 【第二十三轮】回前台第一件事：把 onHide 关掉的会话重开。
       * 必须在恢复播放之前 —— 后台期间会话是关掉的，先 resume 没有对象。
       * 重开成功后再走"恢复播放"分支（此时已在播，_bgPaused 已被清掉）。 */
      if (this.mode === 'play' && this._bgClosed) {
        this.startKeepScreen();
        this._bgPaused = false;
        this.reopenForForeground('onShow');
        return;
      }
      /* 回前台：若退后台时暂停过播放，这里恢复。
       * 只恢复"我们自己暂停的那一次"，用户手动暂停的不动。
       * 不自动联网（列表/播放状态原样保留）。 */
      if (this.mode === 'play' && this._bgPaused) {
        this._bgPaused = false;
        this.startKeepScreen();
        const myGen = this.gen;
        togglePlay(this.makeCtx(myGen), false).then(
          (r) => {
            if (this.gen !== myGen) return;
            if (r && r.ok) {
              if (r.state === 'playing' || r.state === 'paused') this.play.state = r.state;
              logWarn('[bili] onShow → 恢复播放 state=' + this.play.state);
            } else {
              logWarn('[bili] onShow 恢复失败: ' + ((r && r.message) || '未知'));
            }
          },
          (e) => logWarn('[bili] onShow 恢复异常: ' + (e && e.message))
        );
        return;
      }
      // 后台期间保活被停过，回前台仍处播放态则重启
      if (this.mode === 'play') this.startKeepScreen();
    },
    onHide() {
      this.clearPinchState();
      // 系统输入法拉起/关闭会触发 onHide —— 输入会话中不做任何处理
      //（否则 gen++ 会让输入确认结果被丢弃：表现为"返回后显示已停止且无内容"）
      if (this.imBusy) {
        logWarn('[bili] onHide during IM session → skip');
        return;
      }
      if (this.mode === 'play' && this.shouldKeepAudioInBg &&
          (this.play.state === 'playing' || this.play.state === 'loading' || this.play.audioOnly || this.play.listenMode)) {
        this.stopKeepScreen('onHide');
        this._bgAudioHidden = true;
        if (!this.play.audioOnly && !this._audioSwitchBusy && this.play.session && this.play.session.openArgs) {
          this.enterScreenOffAudioMode('onHide');
        }
        return;
      }
      /* 【第二十三轮】退后台 = 关闭会话：既满足「下拉状态栏时视频不要浮在
       * 系统面板上面」，又避免用 setVideoRect 改矩形（那条路会让画面变扁，
       * 见 hideForBackground 的注释）。回前台由 reopenForForeground 重开。 */
      if (this.mode === 'play') this.hideForBackground('onHide');
      /* 会话已经（或正在）关闭：不要再下发 pause —— 那会和 teardown 抢同一个
       * 管线，日志里只会多一条"暂停失败"。直播不走这条路（上面 return 了）。 */
      if (this.mode === 'play' && this._bgClosed) {
        this.stopKeepScreen('onHide');
        return;
      }
      /* 应用退后台：**保留会话**，只暂停 + 停保活。
       *
       * 为什么暂停而不是让它后台播：本机音频输出是独占的（alsasink），后台继续播会
       * 抢走其他应用的音频；而且息屏后视频 vsink 不消费帧，白占 CPU。
       * 为什么不能 teardown：旧实现（defect-inventory P0-6）在这里 teardown，回来
       * 时播放器进程已经没了，用户看到黑屏必须再点一次 —— 这正是"要点两次"的一半成因。
       *
       * 保活必须**连定时器一起停**：应用在后台还每 20s 唤一次屏，等于永不熄屏（烧屏风险），
       * 也白耗电。onShow 会重新 startKeepScreen()，所以停是安全的。 */
      if (this.mode === 'play' && (this.play.state === 'playing' || this.play.state === 'paused')) {
        this.stopKeepScreen('onHide');
        if (this.play.state === 'playing') {
          this._bgPaused = true;
          const myGen = this.gen;
          // 不 await：onHide 是同步生命周期，await 会拖住系统
          togglePlay(this.makeCtx(myGen), true).then(
            (r) => {
              if (this.gen !== myGen) return;
              if (r && r.ok) {
                this.play.state = 'paused';
                logWarn('[bili] onHide → 暂停并保留会话（回前台恢复）');
              } else {
                logWarn('[bili] onHide 暂停失败: ' + ((r && r.message) || '未知'));
              }
            },
            (e) => logWarn('[bili] onHide 暂停异常: ' + (e && e.message))
          );
        }
        return;
      }
      // 非播放态（浏览列表等）：退后台无需保留任何资源
      this.teardown('');
    },
    onUnload() {
      this.clearMsgScrollTimers();
      this.stopDlTimer();
      this.teardown('');
    },
    /* ---------- 视频离线缓存 ---------- */
    stopDlTimer() {
      if (this._dlTimer) {
        clearInterval(this._dlTimer);
        this._dlTimer = 0;
      }
    },
    async refreshVideoCacheList() {
      try {
        const list = await pruneMissingCache(await loadVideoCache());
        this.videoCache = list;
        if (this.mySpace && this.mySpace.order === 'cache') {
          this._mySpaceAllItems = list.slice();
          this.mySpaceAllCount = list.length;
          this.mySpace.items = list.slice();
          this.mySpace.noMore = true;
          this.mySpace.loading = false;
          this.mySpace.status = '';
        }
      } catch (e) {
        logWarn('[cache] refresh fail: ' + ((e && e.message) || e));
      }
    },
    onToggleCacheManage() {
      this.cacheManage = !this.cacheManage;
    },
    onToggleGuestCache() {
      this.guestCacheOpen = !this.guestCacheOpen;
      this.cacheManage = false;
      if (this.guestCacheOpen) {
        this.refreshVideoCacheList();
      }
    },
    async onTapCachedItem(it) {
      if (!it || !it.localPath) return;
      if (this.cacheManage) {
        await deleteCachedFile(it.localPath);
        const next = removeCacheEntry(this.videoCache, it.key);
        this.videoCache = next;
        await saveVideoCache(next);
        if (this.mySpace && this.mySpace.order === 'cache') {
          this._mySpaceAllItems = next.slice();
          this.mySpaceAllCount = next.length;
          this.mySpace.items = next.slice();
        }
        if (!next.length) this.cacheManage = false;
        logWarn('[cache] deleted key=' + it.key);
        return;
      }
      this.onPlayItem(it);
    },
    async onTapDownload() {
      const s = this.play && this.play.session;
      if (!s || this.isLivePlay) return;
      if (this.dlState.status === 'cached') {
        this.play.note = '已缓存，可在「我的-视频缓存」查看';
        return;
      }
      if (this.dlState.status === 'downloading') {
        this.play.note = '正在下载中（' + this.dlState.progress + '%）…';
        return;
      }
      if (this.dlJob && (this.dlJob.state === 'downloading' || this.dlJob.state === 'muxing')) {
        this.play.note = '已有其他视频正在下载中，请稍候';
        return;
      }
      const oa = s.openArgs;
      if (!oa || !oa.input || oa.input.charAt(0) === '/') {
        this.play.note = '请等待视频加载完成后再下载';
        return;
      }
      const key = cacheKey(s.bvid, s.cid);
      const r = await startVideoDownload({
        videoUrl: oa.input,
        audioUrl: oa.input2 || '',
        userAgent: oa.userAgent || '',
        referer: oa.referer || 'https://www.bilibili.com/',
        bvid: s.bvid,
        cid: s.cid
      });
      if (!r || !r.ok) {
        this.play.note = (r && r.error) || '启动下载失败';
        return;
      }
      const job = {
        id: r.id,
        key: key,
        bvid: s.bvid,
        cid: s.cid || 0,
        savePath: r.savePath,
        state: 'downloading',
        progress: 0,
        downloaded: 0,
        total: 0,
        size: 0,
        error: '',
        meta: {
          bvid: s.bvid,
          cid: s.cid || 0,
          aid: s.aid || 0,
          title: s.title || s.bvid,
          part: s.part || '',
          up: s.up || '',
          upMid: s.upMid || 0,
          upFace: s.upFace || '',
          cover: s.cover || '',
          desc: s.desc || '',
          pubdate: s.pubdate || 0,
          durationMs: s.durationMs || 0,
          width: s.width || 1280,
          height: s.height || 720,
          qn: s.qn || 0,
          localPath: r.savePath
        }
      };
      this.dlJob = job;
      this.play.note = '开始缓存视频…';
      this.stopDlTimer();
      const jobId = r.id;
      const t = setInterval(async () => {
        if (!this.dlJob || this.dlJob.id !== jobId) {
          this.stopDlTimer();
          return;
        }
        const p = await pollDownloadProgress(jobId);
        if (!p || !this.dlJob || this.dlJob.id !== jobId) return;
        if (p.state === 'done') {
          this.stopDlTimer();
          const entry = Object.assign({}, this.dlJob.meta, {
            size: p.size || p.downloaded || 0,
            cachedAt: Date.now()
          });
          const next = upsertCacheEntry(this.videoCache, entry);
          this.videoCache = next;
          await saveVideoCache(next);
          if (this.mySpace && this.mySpace.order === 'cache') {
            this._mySpaceAllItems = next.slice();
            this.mySpaceAllCount = next.length;
            this.mySpace.items = next.slice();
          }
          const curS = this.play && this.play.session;
          if (curS && cacheKey(curS.bvid, curS.cid) === this.dlJob.key) {
            this.play.note = '缓存完成（' + formatCacheSize(entry.size) + '）';
          }
          this.dlJob = null;
          logWarn('[cache] done bvid=' + entry.bvid + ' size=' + entry.size);
          return;
        }
        if (p.state === 'error' || p.state === 'cancelled') {
          this.stopDlTimer();
          const curS = this.play && this.play.session;
          if (curS && cacheKey(curS.bvid, curS.cid) === this.dlJob.key) {
            this.play.note = p.error ? '缓存失败：' + p.error : '缓存已取消';
          }
          this.dlJob = Object.assign({}, this.dlJob, {
            state: p.state,
            error: p.error || ''
          });
          logWarn('[cache] fail id=' + jobId + ' state=' + p.state + ' err=' + (p.error || ''));
          return;
        }
        this.dlJob = Object.assign({}, this.dlJob, {
          state: p.state,
          progress: p.progress,
          downloaded: p.downloaded,
          total: p.total
        });
      }, 300);
      this._dlTimer = t;
      this._intervals.push(t);
    },

    /* ---------- 真机自检（storage 预置 bili_autotest 触发；
         全部复用按钮同一代码路径 —— 设备无触摸注入的替代取证） ---------- */
    // WBI 压测（诊断；种子 bili_autotest = {enabled:true, wbiStress:<N>}）：
    // 连打 N 次 nav 取密钥，统计失败率与成功时走的传输（jsapi / native）。
    /* 直播「下播」判据的引擎级自证（种子 bili_autotest = {enabled:true, autotest:true, probeLiveEnd:true}）。
     *
     * 为什么要在真机上跑这个：判据已有 Node 单测，但真机是 QuickJS，
     * `typeof` / `Number()` / 正则的行为与 V8 可能有细微差异；而真实下播无法随时复现
     * （要等主播关播，或断网等 souphttpsrc 重试耗尽）。用假 status 喂真函数，
     * 几毫秒跑完，结论可直接 grep。
     *
     * 不取流、不播放、不亮屏（屏幕保活都不会被这里触发），因此不影响防烧屏纪律。
     * 失败时额外打一行「判据数据源不一致」警告，但不中断后续流程。 */
    runLiveEndProbe() {
      try {
        const r = runLiveEndCases();
        for (let i = 0; i < r.lines.length; i++) logWarn(r.lines[i]);
        if (r.fail > 0) {
          logWarn(
            '[bili] LIVE-END PROBE 本机引擎结论与 Node 单测不一致：失败 ' +
              r.fail + ' 条 —— 判据不可信，「直播已结束」可能误判！' +
              ' 详情见上方 FAIL 行'
          );
          return { ok: false, pass: r.pass, fail: r.fail };
        }
        return { ok: true, pass: r.pass, fail: 0 };
      } catch (e) {
        // 自证代码自身抛错（比如模块加载失败）不能带崩首屏
        logWarn('[bili] LIVE-END PROBE 异常: ' + ((e && e.message) || e));
        return { ok: false, pass: 0, fail: -1 };
      }
    },
    async runWbiStress(n) {
      let okJsapi = 0;
      let okNative = 0;
      let bad = 0;
      try {
        for (let i = 0; i < n; i++) {
          const r = await this.client.fetchWbiKeys();
          if (r.ok) {
            if (r.via === 'native') okNative++;
            else okJsapi++;
          } else {
            bad++;
          }
          logWarn(
            '[bili] WBI stress #' + (i + 1) + '/' + n + ' ok=' + r.ok +
              ' via=' + (r.via || '-') + ' stage=' + (r.stage || '-') +
              ' code=' + (r.code != null ? r.code : '-') + ' ms=' + (r.ms != null ? r.ms : '-') +
              (r.ok ? '' : ' msg=' + (r.message || ''))
          );
          await this.sleep(300);
        }
      } catch (e) {
        logWarn('[bili] WBI stress 异常: ' + ((e && e.message) || e));
      }
      logWarn('[bili] WBI stress done n=' + n + ' jsapi=' + okJsapi + ' native=' + okNative + ' fail=' + bad);
    },
    // 直播专项自检（种子 bili_autotest = {enabled:true, liveOnly:true, liveRoom:<id 可选>}）：
    // 只跑直播链路 —— 直播栏搜索 → 取 FLV 直链 → 播放 → 首帧断言 → 返回。
    // 真机证据链：设备日志出现 `live playinfo streams=2` 与 `stream LIVE`（证明直连取流成功）。
    async runLiveAutotest(room, holdMs) {
      const ensure = (cond, msg) => {
        if (!cond) throw new Error(msg);
      };
      try {
        logWarn('[bili] LIVE AUTOTEST start' + (room ? ' room=' + room : ' (搜首个直播间)'));
        this.keyword = '游戏';
        this.searchType = 'live';
        await this.selectTab('search');
        ensure(this.searchItems.length > 0, '直播搜索结果为空: ' + this.statusText);
        const item = room ? { kind: 'live', roomid: room, title: 'LIVE ' + room } : this.searchItems[0];
        logWarn('[bili] LIVE open room=' + item.roomid + ' title=' + (item.title || ''));
        await this.onPlayItem(item);
        ensure(this.play.state === 'playing', '直播起播失败: ' + this.play.note);
        ensure(this.play.session.live === true, '会话未标记为 live');
        const w = await this.waitForFrames(45000);
        ensure(w.st.ok && w.st.frames > 0, '45s 内无帧: ' + (w.st && (w.st.message || w.st.state)));
        logWarn('[bili] LIVE AUTOTEST PASS first frame ' + w.ms + 'ms frames=' + w.st.frames + ' pos=' + w.st.positionMs);
        // 取证窗口：停在播放态 15s，便于外部 adb dump /dev/fb0 抓画面（自检本身不改画面）
        await this.sleep(holdMs > 0 ? holdMs : 15000);
        logWarn('[bili] LIVE AUTOTEST end, back to list');
        await this.onBack();
      } catch (e) {
        logWarn('[bili] LIVE AUTOTEST FAIL: ' + ((e && e.message) || e));
      }
    },
    /* 播放探针（缺陷 C / 屏幕保活取证专用）。
     *
     * 种子：{enabled:true, playProbe:<秒>, soakBv?:'BV...', pollEvery:1}
     * 行为：起播推荐首个稿件（或 soakBv 指定稿件），然后每 2s 打一行 [bili] probe，
     *       持续 N 秒后 onBack 收尾。**不做任何断言**，只输出证据。
     *
     * 为什么需要它：全链路 runAutotest 会主动 seek/暂停/切 tab，把"息屏期间管线是否
     * 被看门狗误杀"这件事的现场搅乱了。探针只做一件事——挂着播，让外部（关屏）干预。
     * 采样行包含 screen=亮/息屏、keep=保活后端、frames/stall，足够判定：
     *   · frames 是否持续增长（管线活着）
     *   · 息屏期间有没有 av/hard 自愈触发（日志里搜 "原地恢复"）
     */
    async runPlayProbe(seconds, bv) {
      logWarn('[bili] PROBE start ' + seconds + 's bv=' + (bv || 'auto'));
      try {
        await this.selectTab('rcmd');
        const item = bv ? { bvid: bv, title: 'PROBE ' + bv, up: '', cover: '', durationSec: 0 } : this.rcmdItems[0];
        if (!item) {
          logWarn('[bili] PROBE 推荐列表为空，无法起播');
          return;
        }
        await this.onPlayItem(item);
        if (this.play.state !== 'playing') {
          logWarn('[bili] PROBE 起播失败: ' + this.play.note);
          return;
        }
        const w = await this.waitForFrames(30000);
        logWarn('[bili] PROBE first frame ' + w.ms + 'ms frames=' + (w.st && w.st.frames) + ' pos=' + (w.st && w.st.positionMs));
        const t0 = Date.now();
        let lastFrames = (w.st && w.st.frames) || 0;
        while (Date.now() - t0 < seconds * 1000) {
          await this.sleep(2000);
          if (this.mode !== 'play') break;
          const st = await readStatus(this.makeCtx(this.gen));
          const rawScr = getScreenState();
          const scr = rawScr == null ? 'null' : screenStateName(rawScr) + '(' + rawScr + ')';
          /* 亮度/状态原始值（P0-1 要求 4）：两个 API 是两套编号，必须同时打原始数字才能
           * 判断"保活到底生效没"。真机实测语义见 screen.js 的 screenStateName 注释：
           *   getScreenState() 0=亮屏、3=调暗(DIM，能救)、1=熄灭(OFF，不强行点亮)
           *   getBrightness()  返回的是**亮度设置档位**（真机恒为 80），
           *                    屏幕被调暗到 bl_br=5 时它依然是 80 —— 所以不能只看它。 */
          const rawBright = getBrightness();
          const grew = (st.frames || 0) - lastFrames;
          lastFrames = st.frames || 0;
          logWarn(
            '[bili] probe t=' + Math.round((Date.now() - t0) / 1000) + 's screen=' + scr +
            ' bright=' + (rawBright == null ? 'null' : rawBright) +
            ' keep=' + (this._keepOn ? (keepScreenBackend() || 'probe') : 'off') +
            ' ticks=' + keepScreenTicks() +
            ' state=' + st.state + ' frames=' + st.frames + '(+' + grew + ')' +
            ' pos=' + st.positionMs + ' stall=' + (st.videoStallMs || 0) +
            ' ab=' + (st.audioBytes || 0) + ' plane=' + (st.planeActive ? 1 : 0) +
            ' alive=' + (st.pipelineAlive ? 1 : 0) +
            ' recover=' + (this._avRecoverCount || 0) + '/' + WATCHDOG_MAX_RECOVER
          );
        }
        logWarn('[bili] PROBE done（自愈触发 ' + (this._avRecoverCount || 0) + ' 次）');
        /* seek 探针：一次测三件事，缺一不可。
         *
         *   1) JS 侧往返耗时（callMs）—— 旧实现 seek 同步阻塞 4961ms
         *      （app 日志 `Msg process take too many time`）。>200ms 说明还在阻塞。
         *   2) 落点是否等于目标（landing）—— 曾经 `js_seek` 只返回 {ok:1}，
         *      seekToAbsolute 拿不到 seekTargetMs/positionMs，回落到 0，
         *      页面把 thumb 归零。所以只测耗时是假阳性。
         *   3) 到首帧耗时（firstMs）—— 从下发到 frames 增长。旧实现 6136ms 起播门。
         *
         * 关键：**每次 seek 之间必须等这条命令真的被 native 执行完再发下一个**。
         * v2 的 seek 是覆盖式 debounce（native 侧 PB2_SEEK_DEBOUNCE_MS=250），
         * 背靠背连发只会执行最后一个，前 N-1 个的耗时/落点全是假的。
         * 串行保证由 waitLanded 提供：它要求「seekPending 落回 false」+「位置靠近目标」
         * 同时成立才返回（见 play_session.js 的 waitLanded 注释），不再靠固定 sleep(300) 猜。 */
        if (this._probeSeek > 0) {
          const myGen = this.gen;
          const ctx = this.makeCtx(myGen);
          const dur = (this.play.session && this.play.session.durationMs) || 0;
          for (let i = 1; i <= this._probeSeek; i++) {
            if (this.gen !== myGen) break;
            if (this.mode !== 'play') break;
            const target = Math.floor((dur * i) / (this._probeSeek + 1));
            const t0 = Date.now();
            const r = await seekToAbsolute(ctx, target, dur);
            const callMs = Date.now() - t0;
            if (!r.ok) {
              logWarn('[bili] seekProbe target=' + target + ' FAIL ' + r.message + ' 耗时=' + callMs + 'ms');
              continue;
            }
            /* 等落点：必须先看到 seekPending 落回 false（= native 真的执行过这条命令，
             * do_seek 收尾才 pb2_stats_patch_seek(...,0,...)），再看 positionMs 靠近
             * target。只看位置会被"目标离当前位置本来就近"骗过去，就又是假阳性。
             * 判据细节与真机依据见 play_session.js 的 waitLanded 注释。 */
            const land = await waitLanded(
              function () { return readStatus(ctx); },
              target,
              { sleep: this.sleep.bind(this), failOnNewError: true }
            );
            /* 到首帧：seek 后 native 会把 frames 归零（pb2_probe_reset），所以
             * frames 第一次 >0 就是新管线真的出帧了。这是软指标（超时不算失败）。
             * 注意：若落点确认时 frames 已经 >0，说明 seek 完成前就已出新帧，
             * 再等下去只会白等一个轮询周期并把 first 谎报成 ~100ms —— 直接用
             * 落点耗时当"到首帧"的上界。 */
            const ff = !land.ok
              ? { ok: false, frameMs: -1, frames: 0, atLand: false }
              : land.frames > 0
                ? { ok: true, frameMs: land.waitedMs, frames: land.frames, atLand: true }
                : await waitFirstFrame(function () { return readStatus(ctx); }, { sleep: this.sleep.bind(this), deadlineMs: SEEK_FRAME_RETRY_DEADLINE_MS });
            logWarn(
              '[bili] seekProbe target=' + target +
              ' landing=' + (land.ok ? Math.round(land.landing) : 'FAIL') +
              /* 没落点就没有偏差可言 → n/a；不要打 0ms（那是"落点正好=目标"的意思） */
              ' drift=' + (land.ok ? Math.round(land.drift) + 'ms' : 'n/a') +
              ' call=' + callMs + 'ms' +
              ' pending=' + (r.pending ? 1 : 0) +
              ' 落点耗时=' + land.waitedMs + 'ms(采样' + land.samples + ')' +
              ' pending耗时=' + (land.sawPending ? land.pendingMs + 'ms' : 'n/a') +
              ' first=' + (ff.ok ? ff.frameMs + 'ms' : 'TIMEOUT') +
              (ff.atLand ? '(落点即已出帧)' : '') +
              (land.ok ? '' : ' 原因=' + land.error)
            );
            if (!land.ok) break; /* 落点没到，继续发只会更乱 */
          }
        }
        /* 暂停探针：量缺陷 A（暂停后恢复卡顿）。
         * 判据三项，缺一不可：
         *   1) 暂停期间 frames 完全冻结（旧实现靠 SIGSTOP 也能冻结，所以这项只是前提）
         *   2) 恢复后到下一帧的延迟（旧实现 2703ms）
         *   3) **恢复后 2s 窗口内的帧率**（旧实现掉到 10fps、有 1127/540/293ms 空档、
         *      要 10 秒才收敛；新实现应立刻满速 ~30fps）
         * 只有 3) 达标才算真的修好了——只看"能恢复"是假阳性。 */
        if (this._probePause > 0) {
          const myGen = this.gen;
          const ctx = this.makeCtx(myGen);
          for (let i = 1; i <= this._probePause; i++) {
            if (this.gen !== myGen || this.mode !== 'play') break;
            const before = await readStatus(ctx);
            if (!before.ok || before.state !== 'playing') break;
            const tPause0 = Date.now();
            await this.onTogglePlay();
            const pauseMs = Date.now() - tPause0;
            if (this.play.state !== 'paused') {
              logWarn('[bili] pauseProbe ' + i + ' FAIL 暂停未生效 state=' + this.play.state);
              break;
            }
            await this.sleep(1200);
            const held = await readStatus(ctx);
            const frozen = (held.frames || 0) - (before.frames || 0);
            const tResume0 = Date.now();
            await this.onTogglePlay();
            const resumeMs = Date.now() - tResume0;
            if (this.play.state !== 'playing') {
              logWarn('[bili] pauseProbe ' + i + ' FAIL 恢复未生效 state=' + this.play.state);
              break;
            }
            /* 到下一帧：轮询 100ms，最多 5s。旧实现 2703ms。 */
            let firstMs = -1;
            for (let k = 0; k < 50; k++) {
              await this.sleep(100);
              const s = await readStatus(ctx);
              if (!s.ok) break;
              if ((s.frames || 0) > (held.frames || 0)) { firstMs = Date.now() - tResume0; break; }
            }
            /* 恢复后 2s 的稳态帧率——这才是"卡顿有没有修好"的真判据。 */
            const win0 = Date.now();
            const s0 = await readStatus(ctx);
            await this.sleep(2000);
            const s1 = await readStatus(ctx);
            const winMs = Date.now() - win0;
            const fps = winMs > 0 ? (((s1.frames || 0) - (s0.frames || 0)) * 1000) / winMs : 0;
            logWarn(
              '[bili] pauseProbe ' + i +
              ' pause=' + pauseMs + 'ms resume=' + resumeMs + 'ms' +
              ' 暂停期新增帧=' + frozen + '(应=0)' +
              ' 恢复后到首帧=' + (firstMs < 0 ? 'TIMEOUT' : firstMs + 'ms') +
              ' 恢复后帧率=' + fps.toFixed(2) + 'fps' +
              ' 采样窗口=' + Math.round(winMs) + 'ms' +
              (fps >= 24 ? ' PASS' : ' SLOW')
            );
          }
        }
        /* SET_RECT 探针：验证键盘避让链路（JS → JSAPI → cmdq → worker → kmssink）。
         * 这一步不能靠"看代码对不对"，因为 SET_RECT 要穿过 4 层才到 kmssink，
         * 且 g_w.vsink 历史上存的是分支 bin（没有 render-rectangle 属性，会静默无效）。
         * 判据：native 日志出现缩小的 rect，再出现原 rect。
         * 注意这里**不能**用 input.open（会真的弹系统输入法、并触发宿主 onHide），
         * 直接调 player.setVideoRect 走同一条 native 路径。 */
        if (this._probeRect) {
          const phys = this.play.session && this.play.session.rectPhysical;
          if (!phys || !(phys.width > 0)) {
            logWarn('[bili] rectProbe SKIP 无 rectPhysical（会话未建立）');
          } else {
            const w = phys.width;
            const h = Math.round((w * phys.height) / Math.max(1, phys.width * 1.6));
            const shrinkH = Math.max(120, Math.min(h, 260));
            logWarn('[bili] rectProbe orig=' + JSON.stringify(phys) + ' shrink=<' + phys.x + ',0,' + w + ',' + shrinkH + '>');
            let r1 = null;
            try {
              r1 = await player.setVideoRect(phys.x, 0, w, shrinkH);
              logWarn('[bili] rectProbe shrink ret=' + JSON.stringify(r1));
            } catch (e) {
              logWarn('[bili] rectProbe shrink FAIL ' + ((e && e.message) || e));
            }
            /* 等 native 真的执行完再发恢复命令。
             * 1.5s 实测不够：探针紧跟着 onBack → closeSession → worker 收到
             * shutdown 时恢复命令还在队列里，被直接丢弃（真机日志只看到缩小那条
             * SET_RECT）。3s 留足 worker 空闲轮询的余量。 */
            await this.sleep(3000);
            /* 恢复原矩形——这一半同样重要：只缩不恢复会让视频永远停在半屏。 */
            try {
              const r2 = await player.setVideoRect(phys.x, phys.y, phys.width, phys.height);
              logWarn('[bili] rectProbe restore ret=' + JSON.stringify(r2));
            } catch (e) {
              logWarn('[bili] rectProbe restore FAIL ' + ((e && e.message) || e));
            }
          }
        }
        /* ================= 暂停态键盘避让探针 =================
         * 判据：native 日志出现 `SET_RECT <0,0,1,1> (hide) ... [paused->pulse PLAYING]`
         * 和 `SET_RECT: pulse done -> back to PAUSED`，且 debugfs 里平面真的变 1x1。
         * JS 侧只能证明命令发出去了，所以这里额外把暂停/恢复状态也打出来。 */
        if (this._probePauseRect) {
          const phys = this.play.session && this.play.session.rectPhysical;
          if (!phys || !(phys.width > 0)) {
            logWarn('[bili] pauseRectProbe SKIP 无 rectPhysical（会话未建立）');
          } else {
            logWarn('[bili] pauseRectProbe start state=' + this.play.state +
                    ' orig=' + JSON.stringify(phys));
            /* 先确保处于暂停态 */
            if (this.play.state === 'playing') {
              await this.onTogglePlay();
              await this.sleep(600);
            }
            logWarn('[bili] pauseRectProbe paused state=' + this.play.state);
            /* 暂停态隐藏平面 */
            try {
              const r1 = await player.setVideoRect(0, 0, 1, 1);
              logWarn('[bili] pauseRectProbe hide ret=' + JSON.stringify(r1));
            } catch (e) {
              logWarn('[bili] pauseRectProbe hide FAIL ' + ((e && e.message) || e));
            }
            await this.sleep(2500);
            /* 暂停态恢复原矩形 */
            try {
              const r2 = await player.setVideoRect(phys.x, phys.y, phys.width, phys.height);
              logWarn('[bili] pauseRectProbe restore ret=' + JSON.stringify(r2));
            } catch (e) {
              logWarn('[bili] pauseRectProbe restore FAIL ' + ((e && e.message) || e));
            }
            await this.sleep(2500);
            logWarn('[bili] pauseRectProbe done state=' + this.play.state);
          }
        }
        await this.onBack();
      } catch (e) {
        logWarn('[bili] PROBE 异常: ' + (e && e.message));
      }
    },
    /* 【3.6.3 调试】评论点赞探针（种子 {"enabled":true,"autotest":true,"replyProbe":1}）。
     * 为什么需要：评论点赞要走 /x/v2/reply/action，参数（oid/type/rpid/action/csrf）
     * 错一个就只会在界面上「点了没反应」。这条探针不起 UI，直接调页面的
     * openReplyDetail / toggleReplyLike，把每步的 ok / code / likes 打出来，
     * 一条 grep 就能判定接口通不通、乐观更新有没有生效。
     * 判据：出现 [replyprobe] like ok=1 且 likes 比点赞前 +1（再点一次 -1）。 */
    async runReplyProbe(rounds, bv) {
      let myGen = this.gen;
      const dump = (tag) => {
        const d = this.replyDetail;
        logWarn('[replyprobe] ' + tag +
          ' detail=' + (d ? (d.rpid + ' likes=' + d.likes + ' liked=' + (d.liked ? 1 : 0)) : '-') +
          ' list0=' + (this.replies[0] ? (this.replies[0].rpid + ' likes=' + this.replies[0].likes) : '-') +
          ' sub=' + this.replyOpen.items.length +
          ' busy=' + this.replyLikeBusy.length +
          ' tip=' + (this.replyLikeTip || '-'));
      };
      try {
        await this.selectTab('rcmd');
        const item = bv ? { bvid: bv, title: 'REPLYPROBE ' + bv, up: '', cover: '', durationSec: 0 } : this.rcmdItems[0];
        if (!item) { logWarn('[replyprobe] 推荐列表为空'); await this.onBack(); return; }
        await this.onPlayItem(item);
        myGen = this.gen;
        await this.waitForFrames(30000);
        logWarn('[replyprobe] ctx oid=' + ((this.replyCtx && this.replyCtx.oid) || 0) +
          ' type=' + ((this.replyCtx && this.replyCtx.type) || 0));
        if (!this.commentsOpen) this.openComments();
        for (let i = 0; i < 40 && !this.replies.length; i++) {
          await this.sleep(500);
          if (this.gen !== myGen || this.mode !== 'play') break;
        }
        logWarn('[replyprobe] replies=' + this.replies.length + ' status=' + (this.replyStatus || '-') +
          ' ctx oid=' + ((this.replyCtx && this.replyCtx.oid) || 0) +
          ' type=' + ((this.replyCtx && this.replyCtx.type) || 0));
        if (!this.replies.length) { logWarn('[replyprobe] 没有评论，无法验证'); await this.onBack(); return; }
        const rp = this.replies[0];
        logWarn('[replyprobe] pick rpid=' + rp.rpid + ' likes=' + rp.likes + ' liked=' + (rp.liked ? 1 : 0));
        await this.openReplyDetail(rp);
        for (let i = 0; i < 20 && this.replyOpen.loading; i++) await this.sleep(300);
        dump('opened');
        for (let r = 0; r < rounds; r++) {
          if (this.gen !== myGen || this.mode !== 'play') break;
          const before = this.replyDetail ? this.replyDetail.likes : 0;
          const wasLiked = !!(this.replyDetail && this.replyDetail.liked);
          logWarn('[replyprobe] ---- like #' + (r + 1) + ' before=' + before + ' liked=' + (wasLiked ? 1 : 0) + ' ----');
          await this.toggleReplyLike(this.replyDetail);
          dump('after ' + 400 + 'ms');
          await this.sleep(1200);
          dump('settled');
          const now = this.replyDetail ? this.replyDetail.likes : 0;
          logWarn('[replyprobe] like result delta=' + (now - before) +
            ' liked=' + ((this.replyDetail && this.replyDetail.liked) ? 1 : 0) +
            ' expect=' + (wasLiked ? -1 : 1));
        }
        logWarn('[replyprobe] done');
      } catch (e) {
        logWarn('[replyprobe] FAIL ' + ((e && e.message) || e));
      }
      await this.onBack();
    },
    /* 【3.6.4 调试】字幕时序探针（种子 {"enabled":true,"autotest":true,"ccTrace":8}）。
     * 与 ccSeek 的区别：ccSeek 只看「seek 窗口里字幕是否为空」，这条测**稳态偏差**。
     * 用户实测（3.6.4 装机后）：①起播后没 seek 时字幕慢画面 0.5s；②拖进度条后字幕
     * 干脆不出来；③关再开之后字幕又比画面快 0.5~1s。三个症状都必须用「cc.posMs 相对
     * native positionMs 的差」量化（dcc）：稳态下 dcc 应该≈0，负=字幕慢、正=字幕快。
     * 同时打 rtt（一次 readStatus 往返耗时）—— 锚点 at 目前是在 await 之后取的，
     * rtt 有多大，字幕就慢多少，这是①的首要嫌疑。四个阶段：
     *   p1 正常播放 → p2 seek 中 → p3 seek 落定后（不开关字幕，抓②）→ p4 关再开（抓③）。 */
    async runCcTraceProbe(sec, bv) {
      let myGen = this.gen;
      try {
        await this.selectTab('rcmd');
        /* 3.6.4 起：字幕没加载成功的稿件一律跳过，换下一支重试。上一轮就因为
         * 首支稿件 player/v2 与字幕直链全部 NET_TIMEOUT，整条探针只剩 cc=0 的空采样，
         * 白等 5 分钟还看不出 bug1。判据：cues>0 且 ccActive 且 ccOwned 才算 ready。 */
        const cands = [];
        if (bv) cands.push({ bvid: bv, title: 'CCTRACE ' + bv, up: '', cover: '', durationSec: 0 });
        for (let k = 0; k < this.rcmdItems.length && cands.length < 4; k++) cands.push(this.rcmdItems[k]);
        if (!cands.length) { logWarn('[cctrace] 推荐列表为空'); await this.onBack(); return; }
        let ready = false;
        for (let k = 0; k < cands.length && !ready; k++) {
          if (k > 0) {
            logWarn('[cctrace] 换片重试 #' + k + ' bvid=' + cands[k].bvid);
            await this.onBack();
            await this.sleep(2500);
            await this.selectTab('rcmd');
            await this.sleep(800);
          }
          if (this.gen !== myGen && k > 0) myGen = this.gen;
          await this.onPlayItem(cands[k]);
          myGen = this.gen;
          const w = await this.waitForFrames(30000);
          logWarn('[cctrace] first frame ' + w.ms + 'ms frames=' + (w.st && w.st.frames) + ' bvid=' + cands[k].bvid);
          if (!this.cc.on) await this.onCcToggle();
          for (let i = 0; i < 120 && !this.cc.cues.length; i++) {
            await this.sleep(500);
            if (this.gen !== myGen || this.mode !== 'play') break;
          }
          logWarn('[cctrace] cues=' + this.cc.cues.length + ' cid=' + this.cc.cid +
            ' cur=' + ((this.play.session && this.play.session.cid) || 0) +
            ' ccActive=' + (this.ccActive ? 1 : 0) + ' ccOwned=' + (this.ccOwned ? 1 : 0) +
            ' bvid=' + cands[k].bvid);
          ready = this.cc.cues.length > 0 && this.ccActive && this.ccOwned;
          if (!ready) logWarn('[cctrace] ABORT 这支没拿到可用字幕，换下一支');
        }
        if (!ready) { logWarn('[cctrace] give up：四支候选都没有可用字幕'); await this.onBack(); return; }
        const sample = async (tag) => {
          const t0 = Date.now();
          const st = await readStatus(this.makeCtx(myGen));
          const t1 = Date.now();
          const a = this._ccAnchor;
          const cc = Math.round(this.cc.posMs);
          const cuesN = this.cc.cues ? this.cc.cues.length : 0;
          const txt = String(this.subtitleText || '');
          logWarn('[cctrace] ' + tag + ' rtt=' + (t1 - t0) + ' pos=' + st.positionMs +
            ' cc=' + cc + ' dcc=' + (cc - st.positionMs) +
            ' a=' + (a ? Math.round(a.pos) + (a.frozen ? 'F' : '') + '@-' + Math.round(t1 - a.at) : '-') +
            ' frames=' + st.frames + ' state=' + st.state +
            ' cues=' + cuesN + ' ccA=' + (this.ccActive ? 1 : 0) + ' ccO=' + (this.ccOwned ? 1 : 0) + ' onc=' + (this.cc.on ? 1 : 0) +
            ' gate=' + (this._seekNoteAt > 0 ? 1 : 0) +
            ' len=' + txt.length + ' text="' + txt.slice(0, 12) + '"' +
            ' exp="' + String(cueAt(this.cc.cues, st.positionMs) || '').slice(0, 12) + '"');
        };
        logWarn('[cctrace] ---- p1 normal ' + sec + 's ----');
        for (let i = 0; i < sec * 4; i++) {
          await this.sleep(250);
          if (this.gen !== myGen || this.mode !== 'play') break;
          await sample('p1');
        }
        logWarn('[cctrace] ---- p2 seek ----');
        /* 3.6.6：跳转点必须落在片中。上一轮用 pos+90s 直接撞到片尾（pos 停住、anchor 老化到
         * -12000ms），p3/p4 全部失真。这里按时长取中间位置：往前后都可以，只要离当前位置
         * 超过 5s、且离片尾留 30% 余量。 */
        const durMs0 = (this.play.session && this.play.session.durationMs) || 0;
        const base0 = Math.round(this.play.positionMs);
        let seekGoal = base0 + 45000;
        if (durMs0 > 30000) {
          const hi = Math.round(durMs0 * 0.7);
          const lo = Math.round(durMs0 * 0.2);
          if (seekGoal > hi) seekGoal = (Math.abs(hi - base0) >= Math.abs(lo - base0)) ? hi : lo;
          if (Math.abs(seekGoal - base0) < 5000) seekGoal = (base0 > durMs0 / 2) ? lo : hi;
        }
        seekGoal = Math.max(0, seekGoal);
        logWarn('[cctrace] seek goal=' + seekGoal + ' base=' + base0 + ' dur=' + durMs0);
        const pend = this.seekTo(seekGoal);
        for (let i = 0; i < 40; i++) {
          await this.sleep(250);
          if (this.gen !== myGen || this.mode !== 'play') break;
          await sample('p2');
        }
        await pend;
        logWarn('[cctrace] ---- p3 after seek ----');
        for (let i = 0; i < 24; i++) {
          await this.sleep(250);
          if (this.gen !== myGen || this.mode !== 'play') break;
          await sample('p3');
        }
        logWarn('[cctrace] ---- p4 toggle ----');
        await this.onCcToggle();
        await this.sleep(1000);
        await sample('p4off');
        await this.onCcToggle();
        for (let i = 0; i < 24; i++) {
          await this.sleep(250);
          if (this.gen !== myGen || this.mode !== 'play') break;
          await sample('p4');
        }
        logWarn('[cctrace] done');
      } catch (e) {
        logWarn('[cctrace] FAIL ' + ((e && e.message) || e));
      }
      await this.onBack();
    },
    /* 【3.6.4 调试】字幕 seek 探针（种子 {"enabled":true,"autotest":true,"ccSeek":1}）。
     * 为什么需要：触摸注入在真机上命中率不稳（同一点时灵时不灵），而 bug1「拖完
     * 进度条字幕不显示 / 关再开不同步」必须在**确定开着字幕**的前提下复现，否则
     * 日志里的 cc=0 只说明字幕压根没开，等于没测。这条探针不碰 UI，直接调页面自己
     * 的 seekTo / onCcToggle，把 frames / positionMs / cc.posMs / subtitleText 长度
     * 逐点打出来。判据：
     *   · seek 窗口内 len 必须恒为 0 —— 不空就是字幕抢跑（bug1 前半）；
     *   · 首帧之后 cc 与 pos 的差必须 < 1000ms —— 差大就是锚点没跟上落点；
     *   · 关再开那一瞬间 cc 必须已经≈pos —— 还是 0/旧值就是 bug1 后半。 */
    async runCcSeekProbe(rounds, bv) {
      /* 注意：myGen 必须在 onPlayItem **之后**取。onPlayItem 内部 ++this.gen，
       * 在方法开头取会让下面所有 `this.gen !== myGen` 守卫立刻成立，整条探针
       * 变成空跑（第一版就踩了这个坑：日志里只有 base 行，没有 seek 采样行）。 */
      let myGen = this.gen;
      try {
        await this.selectTab('rcmd');
        const item = bv ? { bvid: bv, title: 'CCPROBE ' + bv, up: '', cover: '', durationSec: 0 } : this.rcmdItems[0];
        if (!item) { logWarn('[ccprobe] 推荐列表为空'); await this.onBack(); return; }
        await this.onPlayItem(item);
        myGen = this.gen;
        const w = await this.waitForFrames(30000);
        logWarn('[ccprobe] first frame ' + w.ms + 'ms frames=' + (w.st && w.st.frames));
        if (!this.cc.on) await this.onCcToggle();
        /* 上游 player/v2 每次返回的分桶不同，loadCcCues 要跑满 3 轮换池子（实测 10~30s），
         * 这里给到 60s；拿不到 cues 就没法验证字幕，直接判无效轮次。 */
        for (let i = 0; i < 120 && !this.cc.cues.length; i++) {
          await this.sleep(500);
          if (this.gen !== myGen || this.mode !== 'play') break;
        }
        logWarn('[ccprobe] cc.on=' + (this.cc.on ? 1 : 0) + ' cues=' + this.cc.cues.length +
          ' cid=' + this.cc.cid + ' cur=' + ((this.play.session && this.play.session.cid) || 0) +
          ' ccActive=' + (this.ccActive ? 1 : 0) + ' ccOwned=' + (this.ccOwned ? 1 : 0));
        await this.sleep(3000);
        logWarn('[ccprobe] base pos=' + Math.round(this.play.positionMs) + ' cc=' + Math.round(this.cc.posMs) +
          ' text="' + String(this.subtitleText || '').slice(0, 24) + '"');
        for (let r = 0; r < rounds; r++) {
          if (this.gen !== myGen || this.mode !== 'play') break;
          const target = Math.max(0, Math.round(this.play.positionMs) + 90000);
          logWarn('[ccprobe] ---- seek #' + (r + 1) + ' target=' + target + ' ----');
          const pend = this.seekTo(target); // 故意不 await：探针要按 150ms 采样整个窗口
          const t0 = Date.now();
          for (let i = 0; i < 100; i++) {
            await this.sleep(150);
            const st = await readStatus(this.makeCtx(myGen));
            logWarn('[ccprobe] t=' + (Date.now() - t0) + 'ms frames=' + st.frames +
              ' pos=' + st.positionMs + ' pending=' + (st.seekPending ? 1 : 0) +
              ' gate=' + (this._seekNoteAt > 0 ? 1 : 0) +
              ' anchor=' + (this._ccAnchor ? Math.round(this._ccAnchor.pos) + (this._ccAnchor.frozen ? 'F' : '') : '-') +
              ' cc=' + Math.round(this.cc.posMs) +
              ' len=' + String(this.subtitleText || '').length);
            if (this._seekNoteAt === 0 && st.frames > 0 && i > 4) break;
          }
          await pend;
          await this.sleep(1500);
          logWarn('[ccprobe] settled pos=' + Math.round(this.play.positionMs) + ' cc=' + Math.round(this.cc.posMs) +
            ' text="' + String(this.subtitleText || '').slice(0, 24) + '"');
        }
        logWarn('[ccprobe] ---- toggle off/on ----');
        await this.onCcToggle();
        await this.sleep(2000);
        logWarn('[ccprobe] off pos=' + Math.round(this.play.positionMs) + ' cc=' + Math.round(this.cc.posMs));
        await this.onCcToggle();
        for (let i = 0; i < 12; i++) {
          await this.sleep(250);
          logWarn('[ccprobe] on+' + (i * 250) + 'ms pos=' + Math.round(this.play.positionMs) +
            ' cc=' + Math.round(this.cc.posMs) +
            ' len=' + String(this.subtitleText || '').length +
            ' text="' + String(this.subtitleText || '').slice(0, 16) + '"');
        }
        logWarn('[ccprobe] done');
      } catch (e) {
        logWarn('[ccprobe] FAIL ' + ((e && e.message) || e));
      }
      await this.onBack();
    },
    async runAutotest(soakSec, soakBv) {
      const ensure = (cond, msg) => {
        if (!cond) throw new Error(msg);
      };
      logWarn('[bili] AUTOTEST start');
      try {
        await this.selectTab('rcmd');
        ensure(this.rcmdItems.length > 0, '推荐列表为空');
        await this.onPlayItem(this.rcmdItems[0]);
        ensure(this.play.state === 'playing', '起播失败: ' + this.play.note);
        // 首帧等待：DASH 双输入并发探测在窄带宽下更慢 → 窗口 12s（网歴1.5~8s）
        const w1 = await this.waitForFrames(30000);
        ensure(w1.st.ok && w1.st.frames > 0, '30s 内无帧输出: ' + (w1.st.message || w1.st.state));
        logWarn('[bili] AUTOTEST first frame ' + w1.ms + 'ms frames=' + w1.st.frames + ' pos=' + w1.st.positionMs);

        await this.onTogglePlay();
        ensure(this.play.state === 'paused', '暂停失败: ' + this.play.note);
        await this.sleep(800);
        await this.onTogglePlay();
        ensure(this.play.state === 'playing', '继续失败: ' + this.play.note);

        // 右栏回归 + 截图取证窗口（每态停留 3s，便于外部 capture 取图）
        // v3.0.0：播放态右栏只剩「评论区」，收藏夹改为覆盖层（favOverlay）。
        this.closeFavOverlay();
        await this.sleep(3000);
        ensure(!this.favOverlay, '收藏夹覆盖层未关闭');
        ensure(this.replies.length > 0 || this.replyLoading || !!this.replyStatus, '评论区无数据也无提示');
        logWarn('[bili] AUTOTEST side comments n=' + this.replies.length);
        this.openFavOverlay();
        await this.sleep(3000);
        ensure(this.favOverlay, '收藏夹覆盖层未打开');
        ensure(this.favFolders.length > 0 || !!this.favStatus, '收藏夹覆盖层无数据也无提示');
        logWarn('[bili] AUTOTEST fav overlay n=' + this.favFolders.length + ' st=' + this.favStatus);
        this.closeFavOverlay();
        await this.sleep(500);

        /* 位置断言用"相对量"而非绝对值：onSeek 内部要等帧恢复（seek=重启解码+探流，弱网/重稿件
         * 下实测可达 15s+），这期间画面仍在前进 → 绝对位置天然会偏大（旧断言 <6000ms 会把
         * "恢复慢"误判成"定位错"）。容差 6s 覆盖恢复期前进量。 */
        const posBeforePlus = this.play.positionMs;
        await this.onSeek(this.seekStepSec);
        await this.sleep(1200);
        ensure(
          this.play.positionMs >= posBeforePlus + 14000,
          'seek+' + this.seekStepSec + 's 位置异常: ' + posBeforePlus + '→' + this.play.positionMs
        );
        const posBeforeMinus = this.play.positionMs;
        await this.onSeek(-this.seekStepSec);
        // seek 返回即目标位置（native 直给）→ 立即断位置；再等帧恢复（seek=重启解码）
        ensure(
          this.play.positionMs <= Math.max(6000, posBeforeMinus - 14000),
          'seek-' + this.seekStepSec + 's 位置异常: ' + posBeforeMinus + '→' + this.play.positionMs
        );
        // v2.2.5：seek 恢复窗口 12s → 25s。seek=重启解码+重新探流，弱网/CDN 劣化时实测可超 12s
        // （探流阶段等 probesize 就够 60s+）→ 12s 会把"网络慢"误判成"定位失败"（真机连续踩过）。
        const w2 = await this.waitForFrames(25000);
        ensure(w2.st.ok && w2.st.frames > 0, 'seek 后 25s 帧未恢复: frames=' + (w2.st && w2.st.frames));
        const frames2 = w2.st.frames;
        logWarn('[bili] AUTOTEST seek recover ' + w2.ms + 'ms frames=' + frames2);

        await this.onBack();
        ensure(this.mode === 'browse', '返回列表失败');

        await this.selectTab('hot');
        ensure(this.hotItems.length > 0, '热门列表为空');
        await this.loadMoreHot();
        ensure(this.hotItems.length >= 13, '热门翻页无效: ' + this.hotItems.length);

        // 推荐"加载更多"= 热门续底（rcmd 匿名不可翻页）
        await this.selectTab('rcmd');
        const beforeMore = this.rcmdItems.length;
        await this.loadMoreFromHot();
        ensure(this.rcmdItems.length > beforeMore, '推荐续底无效: ' + beforeMore + '→' + this.rcmdItems.length);

        // 搜索：自检直连服务（输入框需人工；同一 searchVideos 代码路径）
        this.keyword = '测试';
        await this.selectTab('search');
        ensure(this.searchItems.length > 0, '搜索结果为空: ' + this.statusText);
        logWarn('[bili] AUTOTEST search n=' + this.searchItems.length);

        // 图文详情：切到「图文」分栏 → 打开首条 → 断言正文块渲染 → 返回搜索结果。
        // 这条路径没有别的程序化入口（输入框需人工），只能靠自检覆盖。
        this.setSearchType('article');
        const artDeadline = Date.now() + 15000;
        while (!this.searchResults.article.length && Date.now() < artDeadline) await this.sleep(300);
        ensure(this.searchResults.article.length > 0, '图文搜索结果为空: ' + this.statusText);
        const artItem = this.searchResults.article[0];
        await this.openArticle(artItem);
        ensure(this.mode === 'article', '图文详情未打开');
        const artBody = Date.now() + 20000;
        while (!(this.article.blocks && this.article.blocks.length) && this.article.state !== 'error' && Date.now() < artBody) {
          await this.sleep(300);
        }
        ensure(this.article.blocks && this.article.blocks.length > 0, '图文正文为空: ' + this.article.note);
        logWarn('[bili] AUTOTEST article aid=' + this.article.aid + ' blocks=' + this.article.blocks.length);
        // 图文页取证窗口：外部 capture 取图用（3s 足够一次 adb pull）
        await this.sleep(3000);
        this.onBackArticle();
        ensure(this.mode === 'browse' && this.tab === 'rcmd', '图文返回失败');
        this.setSearchType('video');
        await this.sleep(300);

        await this.selectTab('mine');
        ensure(this.history.length >= 1, '播放历史未记录');

        // 扫码入口自检：generate 成功 + 首轮 poll=waiting（人工扫码不在自动化范围）
        // 注意：onGoLogin 内的 pollLoop 是**持续循环**，不能 await（会阻塞到登录完成）；
        // 这里只等首轮状态落地（generate → waiting/error），随后取消。
        this.onGoLogin();
        const qrDeadline = Date.now() + 10000;
        while (this.qr.state === 'generate' && Date.now() < qrDeadline) await this.sleep(200);
        ensure(this.qr.rows.length > 0, '二维码未渲染: ' + this.qr.message);
        ensure(this.qr.size >= 21 && this.qr.size <= 49, '二维码尺寸异常: ' + this.qr.size);
        ensure(
          this.qr.state === 'waiting' || this.qr.state === 'scanned',
          '首轮轮询异常 state=' + this.qr.state + ' ' + this.qr.message
        );
        logWarn('[bili] AUTOTEST qr size=' + this.qr.size + ' state=' + this.qr.state);
        this.onCancelQr();
        ensure(this.mineView === 'info', '取消二维码未返回 info');

        // 收尾回到推荐页（截图取证的终态）
        await this.selectTab('rcmd');
        ensure(this.rcmdItems.length > 0, '收尾回推荐失败');

        logWarn(
          '[bili] AUTOTEST PASS frames=' + frames2 +
          ' hot=' + this.hotItems.length +
          ' search=' + this.searchItems.length +
          ' hist=' + this.history.length +
          ' qr=ok'
        );

        /* —— v2.4.0 音画对齐长播验证（seed soak 秒，缺省 0=跳过）：复播推荐第一个视频持续播放。
         * poll tick 每秒带 skip=/drift=/rs= 落设备日志；这里每 5s 采样，每 30s 打一条检查点，
         * 结束输出漂移上界与强制重同步次数。通过线 |drift|≤1500ms——v2.2.7 起 native AV_RESYNC_MS
         * 为 1000ms（音频最多超前画面 1s 就强制重同步；提示频率已由"快速重启不弹提示"解决），
         * 故采样点合法上界 = 1000 + 锚偏移 ~42ms + 采样裕量。
         * 另：重同步窗口本身与其后 10s 追赶瞬态不计入判据（那是设计内的"跳到同步 + 快进吸收"）。 */
        if (soakSec > 0) {
          await this.onPlayItem(soakBv ? { bvid: soakBv, title: 'SOAK ' + soakBv, up: '', cover: '', durationSec: 0 } : this.rcmdItems[0]);
          ensure(this.play.state === 'playing', 'soak 起播失败: ' + this.play.note);
          const wsf = await this.waitForFrames(30000);
          ensure(wsf.st.ok && wsf.st.frames > 0, 'soak 30s 内无帧: ' + (wsf.st.message || wsf.st.state));
          logWarn('[bili] AUTOTEST SOAK start ' + soakSec + 's bv=' + (this.play.bvid || ''));
          const t0 = Date.now();
          let maxDrift = 0;
          let minDrift = 0;
          let skipBase = -1;
          let skipEnd = 0;
          let n = 0;
          let resyncEnd = 0;
          let seenResync = 0;
          let settleUntil = 0;
          while (Date.now() - t0 < soakSec * 1000 && this.mode === 'play' && this.play.state === 'playing') {
            await this.sleep(5000);
            if (this.mode !== 'play' || this.play.state !== 'playing') break;
            const st = await readStatus(this.makeCtx(this.gen));
            if (!st.ok || st.state !== 'playing') continue;
            // 重同步窗口内 avDriftMs 是伪值（video_base 已前移到 apos+lead、frames=0 → 恒为 -lead），
            // 计入 min/max 会把判据打成假 FAIL；只统计稳态漂移。
            if (st.resyncing) continue;
            // 重同步后的追赶瞬态同样不算：强制重同步是"跳到同步点 + 平滑快进吸收残余"，
            // 首帧落屏到残余排空之间 drift 会短暂偏高（实测可达 ~1.8s），这是设计内的，
            // 稳态判据只看排空之后。每次 resyncCount 增加即开 10s 稳定窗口。
            if ((st.resyncCount || 0) !== seenResync) {
              seenResync = st.resyncCount || 0;
              settleUntil = Date.now() + 10000;
            }
            if (Date.now() < settleUntil) continue;
            const d = st.avDriftMs || 0;
            if (d > maxDrift) maxDrift = d;
            if (d < minDrift) minDrift = d;
            if (skipBase < 0) skipBase = st.videoSkips || 0;
            skipEnd = st.videoSkips || 0;
            resyncEnd = st.resyncCount || 0;
            n++;
            const el = Math.round((Date.now() - t0) / 1000);
            if (el % 30 < 5) {
              logWarn(
                '[bili] SOAK t=' + el + 's pos=' + st.positionMs + ' drift=' + d + 'ms skips=' + st.videoSkips +
                ' rs=' + (st.resyncCount || 0)
              );
            }
          }
          const over = Math.max(Math.abs(maxDrift), Math.abs(minDrift)) > 1500;
          logWarn(
            '[bili] AUTOTEST SOAK ' + (over ? 'FAIL' : 'PASS') +
            ' n=' + n + ' drift=[' + minDrift + ',' + maxDrift + ']ms' +
            ' skips=+' + (skipEnd - (skipBase < 0 ? skipEnd : skipBase)) +
            ' resyncs=' + resyncEnd +
            (over ? '（|drift| 超 ±1500ms）' : '')
          );
          if (this.mode === 'play') await this.onBack();
        }
      } catch (e) {
        logWarn('[bili] AUTOTEST FAIL: ' + ((e && e.message) || e));
        this.gen++; // 停掉在途操作
        this.stopPoll();
        if (this.mode === 'play') {
          // 失败不孤儿化：若已进播放页，走同一条返回路径停掉播放
          try {
            await this.onBack();
          } catch (e2) {
            logWarn('[bili] autotest 失败收尾异常: ' + (e2 && e2.message));
          }
        }
      }
    }
  }
};
</script>

<style lang="less" scoped>
/* 样式必须以 <style> 块形式存在于 .vue 内（真机证据：无 style 块 → 规则不进 bundle → 全黑）。
   形态与本工作区其它页面一致：<style lang="less" scoped> + @import。 */
@import "../../styles/base.less";
</style>
