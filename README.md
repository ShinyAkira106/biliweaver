<p align="center"><img src="icons/icon-512.png" width="96" alt="Biliweaver"></p>

# Biliweaver

<p align="center">
  <a href="LICENSE"><img alt="License: MIT" src="https://img.shields.io/badge/license-MIT-2f8f7b"></a>
  <img alt="Chrome 116+" src="https://img.shields.io/badge/Chrome-116%2B-2f8f7b">
  <img alt="Firefox 128+ (experimental)" src="https://img.shields.io/badge/Firefox-128%2B%20experimental-d97706">
  <img alt="Manifest V3" src="https://img.shields.io/badge/Manifest-V3-2f8f7b">
  <a href="https://github.com/ShinyAkira106"><img alt="Author: ShinyAkira" src="https://img.shields.io/badge/author-ShinyAkira-2f8f7b?logo=github"></a>
</p>

简体中文 · English · 日本語（界面支持三种语言 / interface in three languages / 3 言語に対応）

一个 Chrome 扩展：把哔哩哔哩播放器的视频分段请求拆成多路，同时从多个 CDN 下载，再按顺序交回给播放器，让缓冲更快。直播间也会优选线路，并提前下载 HLS 分片。B 站自己的播放器、弹幕、画质切换都照常使用。另外提供实验性的 Firefox 版本，电脑版和安卓版 Firefox 都可以用。

A Chrome extension that splits the bilibili player's video segment requests into several parallel downloads from multiple CDN hosts, then hands the bytes back to the player in order, so buffering is faster. In live rooms it also orders the CDN hosts by speed and prefetches HLS segments. bilibili's own player, danmaku and quality switching keep working as usual. An experimental Firefox version is also available, for Firefox on desktop and Android.

<p align="center">
  <img src="docs/images/player-panel.png" width="560" alt="播放器里的 Biliweaver 面板 / The Biliweaver panel inside the player">
</p>
播放器控制栏里的 Biliweaver 面板。

The Biliweaver panel in the player's control bar.

## 安装 / Install

从 [Releases](https://github.com/ShinyAkira106/biliweaver/releases) 下载 `biliweaver-v版本号.zip` 并解压到一个固定的文件夹。打开 `chrome://extensions`（Edge 是 `edge://extensions`），打开右上角的“开发者模式”，点“加载已解压的扩展程序”，选择解压出来、里面有 `manifest.json` 的文件夹。需要 Chrome 116 或更新的版本。

Download `biliweaver-v<version>.zip` from [Releases](https://github.com/ShinyAkira106/biliweaver/releases) and unzip it into a folder you will keep. Open `chrome://extensions` (or `edge://extensions`), switch on Developer mode, choose "Load unpacked", and pick the unzipped folder that contains `manifest.json`. Chrome 116 or newer is required.

### Firefox（实验性） / Firefox (experimental) / Firefox（実験的）

从 [Releases](https://github.com/ShinyAkira106/biliweaver/releases) 下载 `biliweaver-firefox-v版本号.zip`，需要 Firefox 128 或更新的版本（电脑版和安卓版都可以）。这个安装包还没有经过 Mozilla 签名，正式版 Firefox 只能临时加载：在电脑上打开 `about:debugging`，选“此 Firefox”，点“临时载入附加组件”，选择 zip 文件，重启浏览器后需要重新加载。安卓版需要 Firefox Nightly 才能从文件安装未签名的扩展。安卓版的 B 站是手机网页，没有电脑版的播放器控制栏，所以看不到播放器里的按钮，可以从 Firefox 的扩展菜单打开设置。

Download `biliweaver-firefox-v<version>.zip` from [Releases](https://github.com/ShinyAkira106/biliweaver/releases); Firefox 128 or newer is required, on desktop or Android. The package is not signed by Mozilla yet, so release Firefox can only load it temporarily: on a computer, open `about:debugging`, choose "This Firefox", click "Load Temporary Add-on" and pick the zip; it has to be loaded again after a restart. On Android, installing an unsigned add-on from a file needs Firefox Nightly. bilibili on Android is the mobile site, which has no desktop player control bar, so the button in the player does not appear; the settings open from Firefox's extensions menu.

[Releases](https://github.com/ShinyAkira106/biliweaver/releases) から `biliweaver-firefox-v<バージョン>.zip` をダウンロードしてください。Firefox 128 以降が必要です（パソコン版と Android 版）。このパッケージはまだ Mozilla の署名を受けていないため、通常版の Firefox では一時的にしか読み込めません。パソコンでは `about:debugging` を開き、「この Firefox」から「一時的なアドオンを読み込む」を押して zip を選びます。再起動すると読み込み直しが必要です。Android で署名のないアドオンをファイルからインストールするには Firefox Nightly が必要です。Android の bilibili はモバイル版のページで、パソコン版のプレーヤーのコントロールバーがないため、プレーヤー内のボタンは表示されません。設定は Firefox の拡張機能メニューから開けます。

这个版本是实验性的：它和 Chrome 版用同一套代码，通过了自动检查，但还没有在真正的 Firefox 里测试过。遇到问题欢迎提交 [Issue](https://github.com/ShinyAkira106/biliweaver/issues/new)。

This version is experimental: it runs the same code as the Chrome version and passes the automated checks, but has not yet been tried in a real Firefox. Please report problems in an [issue](https://github.com/ShinyAkira106/biliweaver/issues/new).

このバージョンは実験的です。Chrome 版と同じコードで自動チェックには合格していますが、実際の Firefox ではまだ試していません。問題があれば [Issue](https://github.com/ShinyAkira106/biliweaver/issues/new) でお知らせください。

> [!WARNING]
> 请不要和其他 B 站加速脚本或扩展同时使用，比如 Bilibili-thread-ripper（BTR）。它们和 Biliweaver 一样会接管页面里的视频请求，同时开启会互相干扰，可能导致卡顿、重复下载或者播放失败。安装 Biliweaver 之前，先在扩展管理页或脚本管理器里把它们关掉。只替换 CDN 的油猴脚本可以一起用：被它换到别的主机的视频照样会加速，但用哪些线路由 Biliweaver 的“CDN 线路”决定。
>
> Please don't run Biliweaver alongside other bilibili acceleration scripts or extensions, such as Bilibili-thread-ripper (BTR). Like Biliweaver, they take over the page's video requests, and running both at once makes them interfere with each other, which can cause stalls, duplicate downloads or failed playback. Switch them off in your extensions page or script manager before installing Biliweaver. Userscripts that only swap the CDN can stay on: a video they move to another host is still accelerated, though Biliweaver's "CDN route" setting decides which hosts are used.

播放器右下角的控制栏里，设置按钮旁边会多一个 Biliweaver 按钮。点开是一个和播放器风格一致的小面板：总开关、实时速度、并发线程、CDN 线路、提前下载、避开 PCDN，以及正在使用的线路和速度。全屏时也能打开。点“全部设置”或工具栏上的 Biliweaver 图标，可以看到完整的设置。图标上的数字是当前标签页正在运行的下载线程数。不想要播放器里的按钮，可以在完整设置里关掉。按钮会自动对齐旁边原生按钮的尺寸、间距和颜色。

完整设置页左边是分组导航（基本设置、视频加速、CDN 线路、直播、运行状态、导入/导出、关于），右边每一项都有标题和一句说明。界面支持简体中文、English 和日本語，默认跟随浏览器，也可以在“基本设置”里切换。

A Biliweaver button sits in the player's bottom right control bar, next to the settings button. It opens a small panel styled like the player's own menus: the main switch, live speed, threads, CDN route, prefetch, PCDN avoidance, and the hosts in use with their speeds. It works in fullscreen too. "全部设置" (all settings) or the Biliweaver toolbar icon opens the full settings. The number on the icon is how many download threads the current tab is running. The in-player button can be switched off in the full settings. It matches the size, spacing and color of the native button next to it automatically.

The full settings page has section navigation on the left (General, Video, CDN routes, Live, Status, Import and export, About), and every setting on the right comes with a title and a one line explanation. The interface is available in Simplified Chinese, English and Japanese; it follows the browser by default and can be switched under General.

## 界面一览 / Screenshots / スクリーンショット

<p align="center">
  <img src="docs/images/player-bar.png" width="600" alt="控制栏里的 Biliweaver 按钮 / The Biliweaver button in the control bar">
</p>

控制栏里的 Biliweaver 按钮，尺寸和间距会自动对齐旁边的原生按钮。

The Biliweaver button in the control bar, matched in size and spacing to the native buttons next to it.

<p align="center">
  <img src="docs/images/settings.png" width="720" alt="完整设置页 / Full settings page">
</p>

完整设置页：左侧是分组导航，右侧每一项都有标题和一句说明。

The full settings page: section navigation on the left, and a title with a one line explanation for every setting on the right.

<p align="center">
  <img src="docs/images/popup.png" width="300" alt="工具栏弹窗 / Toolbar popup">
</p>

工具栏弹窗：常用设置和当前页面的实时数据。

The toolbar popup: the most used settings and live stats for the current page.

<p align="center">
  <img src="docs/images/settings-about-ja.png" width="720" alt="日文界面的关于页 / About page in Japanese">
</p>

界面支持简体中文、English 和日本語，图为日文的“关于”页。

The interface comes in Simplified Chinese, English and Japanese; this is the About page in Japanese.

## 线路自检和诊断信息 / Route self test and diagnostics

播放器面板里的“线路自检”和设置页“运行状态”里的按钮，会向当前视频的每条候选线路请求一小段数据，列出哪些能用、首字节延迟和速度，结果也会马上用来调整线路优先级。设置页“导入/导出”里的“导出诊断信息”可以复制或下载一份报告，包含版本、浏览器、设置、线路状态、最近的错误和上次自检结果，不包含页面标题和视频地址。提交 [Issues](https://github.com/ShinyAkira106/biliweaver/issues/new) 时附上它，能更快找到问题。

"Route self test", in the player panel and on the Status page of the settings, asks every candidate host for a small piece of the current video and lists which work, with first byte latency and speed; the results immediately feed the host ranking too. "Export diagnostics" under Import and export copies or downloads a report with the version, browser, settings, host status, recent errors and the last self test, leaving out page titles and video addresses. Attaching it to an [issue](https://github.com/ShinyAkira106/biliweaver/issues/new) makes problems much faster to track down.

プレーヤーパネルと設定画面の「動作状況」にある「ルートの自己診断」は、現在の動画の候補ホストすべてに小さなデータを要求し、利用できるか、初回応答の遅延と速度を一覧表示します。結果はすぐにホストの優先度にも反映されます。「インポート/エクスポート」の「診断情報をエクスポート」では、バージョン、ブラウザ、設定、ホストの状態、最近のエラー、前回の診断結果をコピーまたはダウンロードできます。ページタイトルや動画アドレスは含みません。[Issues](https://github.com/ShinyAkira106/biliweaver/issues/new) に添付していただくと原因を特定しやすくなります。

<p align="center">
  <img src="docs/images/player-selftest.png" width="480" alt="播放器面板里的线路自检 / Self test in the player panel">
</p>

播放器面板里的线路自检。

The route self test in the player panel.

<p align="center">
  <img src="docs/images/settings-status.png" width="720" alt="设置页运行状态里的线路自检 / Self test on the Status page">
</p>

设置页“运行状态”里的线路自检。截图中的线路和速度为示例数据。

The route self test on the settings Status page. Hosts and speeds in these screenshots are example data.

## 更多功能 / More features / その他の機能

### 自动保护 / Automatic protection / 自動保護

同一个页面短时间内连续出错时，Biliweaver 会暂停加速 5 分钟，让请求按原来的方式发出，面板里会显示原因，也可以点“立即恢复”。CDN 返回限流（429，或者之前正常的主机突然返回 403）时，会把线程数减半，之后每分钟恢复一档。直播间用 HLS 放不出来时，会记住这个直播间，一天内改用 FLV。如果短时间内有 3 台不同的主机都没有回应，多半是网络本身卡住了，Biliweaver 会暂停加速一分钟，让播放器自己去下载，不再挨个主机重试。

After repeated errors on a page, Biliweaver steps aside for 5 minutes so requests go out unchanged; the panel says why and offers "Resume now". When a CDN rate limits (429, or a 403 from a host that was fine before), it halves the threads and restores them a step a minute. If HLS fails to play in a live room, that room uses FLV for a day. When 3 different hosts give no answer within a short time, the network itself is most likely stuck, so Biliweaver steps aside for a minute and lets the player download on its own instead of trying host after host.

同じページでエラーが続くと、Biliweaver は 5 分間高速化を止め、リクエストを元の方法で送ります。理由はパネルに表示され、「今すぐ再開」もできます。CDN が制限をかけたとき（429、またはそれまで正常だったホストからの 403）はスレッド数を半分にし、1 分ごとに 1 段階ずつ戻します。ライブ配信で HLS が再生できない場合は、その配信を 1 日 FLV で再生します。短時間に 3 つの異なるホストが応答しない場合は回線自体が止まっている可能性が高いため、Biliweaver は 1 分間高速化を控え、ホストを順に試す代わりにプレーヤー自身に取得させます。

线路在传输中途偶尔断开一次，不算它出错：只记录，不冷却，剩下的部分先问同一条线路；连续三次才按失败处理。

A host that now and then drops a connection partway through a download is not counted as failing: it is only logged, not cooled down, and the rest is asked of the same host first; three in a row count as a failure.

回線が転送の途中で一度切れても、そのホストは失敗とは数えません。記録するだけでクールダウンはせず、残りは同じホストにまず要求します。3 回続けて切れた場合に失敗として扱います。

### 省流量和省内存 / Saving data and memory / 通信量とメモリの節約

视频暂停时、浏览器开启省流量模式时，会停止提前下载；缓存上限也会按电脑内存大小自动调整。

Prefetch stops while the video is paused or the browser's data saver is on, and the cache limit follows the computer's memory.

一時停止中やデータセーバーが有効なときは先読みを止め、キャッシュの上限はパソコンのメモリに合わせて調整します。

### 预缓冲时长 / Buffer ahead / 先読みの長さ

提前下载会下载到当前播放位置之后多少秒，可以在设置里选 30、45、90 或 180 秒，默认 45 秒。

Prefetch loads up to a set number of seconds past the playback position: 30, 45, 90 or 180, with 45 by default.

先読みは再生位置から決まった秒数先まで取得します。30、45、90、180 秒から選べ、既定は 45 秒です。

### 二级缓冲 / Second buffer / 二次バッファ

实验性功能，默认关闭。浏览器的视频缓冲区装不下时，提前下载的部分先存在内存里，最多 512 MB。4K、8K 也能多缓冲，拖动到已经下载的位置不用重新下载。打开后，面板里会显示内存里已经缓冲了多少秒。

Experimental and off by default. When the browser's video buffer is full, what was downloaded ahead waits in memory, up to 512 MB. 4K and 8K can buffer further, and seeking to a part already downloaded needs no new download. When it is on, the panel shows how many seconds are waiting in memory.

実験的な機能で、既定ではオフです。ブラウザの動画バッファに入りきらない分を、最大 512 MB までメモリに保持します。4K や 8K でも長く先読みでき、取得済みの位置へシークしても再ダウンロードしません。オンにすると、メモリにある秒数がパネルに表示されます。

### 保留看过的部分 / Keep played data / 再生済みを保持

默认打开。已经播放过的部分多留在内存里（最多 128 MB，内存小的电脑会少一些），而且不占用提前下载的内存预算，所以往回拖到刚看过的位置不用重新下载。可以在设置页的“视频”里关掉。

On by default. Parts you have already watched stay in memory (up to 128 MB, less on computers with little memory), and they do not take from the memory used for loading ahead, so dragging back to something just watched needs no new download. It can be turned off under Video on the settings page.

既定でオンです。再生済みの部分をメモリに残します（最大 128 MB、メモリの少ないパソコンでは少なめ）。先読み用のメモリは減らないので、見たばかりの位置へ戻っても再ダウンロードしません。設定ページの「動画」でオフにできます。

### 直播回放和剪辑 / Replays and clips / リプレイとクリップ

直播间里播放已经结束的回放或剪辑时，播放列表带有结束标记，没有“最新的几段”。Biliweaver 现在会在播放器请求某一段时，提前下载它后面的 6 段，跟随“直播加速”开关。以前这类列表会去下载最后几段，对回放没有用。

When a live room plays a finished replay or clip, its playlist carries an end mark and has no newest segments. Biliweaver now loads the 6 segments after the one the player asks for, following the live acceleration switch. Before, such a list loaded its last few segments, which does nothing for a replay.

ライブ配信ページで終了済みのリプレイやクリップを再生するとき、プレイリストには終了マークがあり、最新のセグメントはありません。プレーヤーが要求したセグメントの後ろ 6 つを先読みします（ライブ高速化のスイッチに従います）。これまでは最後の数個を取得しており、リプレイには役立ちませんでした。

### 阻止使用国际版 / Stay on the mainland site / 国際版を使わない

B 站会给海外用户换上国际版网页：地址前面带语言（比如 bilibili.com/zh-Hans），首页没有分区栏。这个设置方便在海外登录的朋友看国内版 B 站，默认关闭，打开后会把 B 站重定向到国内版网页，在设置页和工具栏弹窗里都可以开关。不打开也没关系，国际版里的视频、番剧、稍后再看和收藏夹照常加速。

bilibili may show viewers abroad its international site, with a language in front of the address (such as bilibili.com/zh-Hans) and no channel bar on the home page. This setting is for people signing in from abroad who want mainland bilibili. It is off by default; when on, bilibili is redirected to the mainland site. It can be switched in the settings page and in the toolbar popup. Either way, videos, bangumi, Watch Later and favourites on the international site are accelerated as usual.

bilibili は海外の利用者に国際版のページを表示することがあります（アドレスの前に言語が付き、例：bilibili.com/zh-Hans、トップページに分区バーがありません）。この設定は海外からログインして中国本土版を見たい人向けで、既定ではオフです。オンにすると中国本土版のページへリダイレクトします。設定画面とツールバーのポップアップのどちらでも切り替えられます。どちらの場合も、国際版の動画、番組、後で見る、お気に入りは通常どおり高速化されます。

登录后，有些账号会被 B 站的网页代码按账号设置送回国际版，光靠 cookie 拦不住。打开这个设置时，Biliweaver 会取消这一次“从当前页面跳到它的国际版”的跳转，你自己点开的其他链接不受影响。

Once signed in, some accounts are sent back to the international site by bilibili's page code, which goes by the account rather than the cookie. With this setting on, Biliweaver cancels that one move from the current page to its international twin; other links you open yourself are not affected.

ログイン後、一部のアカウントは bilibili のページのコードによってアカウント設定に従い国際版へ戻されるため、cookie だけでは止められません。この設定がオンのとき、Biliweaver は「今のページからその国際版への移動」だけを取り消します。自分で開いた他のリンクには影響しません。

### 音频加速 / Accelerate audio / 音声も高速化

默认打开，音轨也用多线程下载。关掉后只加速画面，声音按 B 站原来的方式下载。声音偶尔卡顿或者和画面不同步时，可以试试关掉。

On by default, so the sound is downloaded with several connections too. Off, only the picture is sped up and the sound comes the way bilibili sends it. Worth trying if the sound ever stutters or drifts from the picture.

既定ではオンで、音声も複数の接続でダウンロードします。オフにすると映像だけを高速化し、音声は bilibili 本来の方法で取得します。音が途切れたり映像とずれたりする場合に試してください。

### 速度曲线 / Speed chart / 速度グラフ

播放器面板里的数字下面有一条最近 1 分钟的下载速度曲线，还标出这段时间的峰值，能直观看出速度稳不稳。

Under the figures in the player panel, a chart shows the download speed over the last minute with its peak, so you can see at a glance how steady it is.

プレーヤーパネルの数字の下に、直近 1 分間のダウンロード速度のグラフと最大値を表示します。速度が安定しているかがひと目でわかります。

### 新版本提醒 / Update notices / 更新のお知らせ

扩展不会自动更新，所以每次打开完整设置页时，会检查 GitHub 上有没有新版本，有的话在页面顶部显示下载链接。

The extension doesn't update itself, so each time the full settings page opens it checks GitHub for a newer version and shows a download link at the top.

自動更新はされないため、設定画面を開くたびに GitHub で新しいバージョンを確認し、あれば画面上部にダウンロードリンクを表示します。

### 起播优先和断点续传 / Startup first and resuming pieces / 再生開始の優先と途中からの再開

刚打开视频或者拖动进度条之后，播放器等的那一段会排在所有下载前面，按更小的分片下载，还会留一个线程，给慢的分片马上在另一台主机上补一份。分片下载到一半断开时，已经收到的部分会保留，重试只下载剩下的部分。被限流降低线程数以后，一段请求只切成当前能同时下载的份数；提前下载的分片在快的主机上更大、在慢的主机上更小。提前下载永远不会占满所有连接，总会留一个给播放器正在等的请求；刚打开或拖动之后，提前下载先只补大约 10 秒，几秒后再补满预缓冲时长，这样播放器接下来的请求不会排在一大批分片后面。

Right after a video opens or seeks, the part the player is waiting for goes ahead of every other download, in smaller pieces, with one thread kept free so a slow piece gets a backup copy on another host at once. When a piece breaks off halfway, the bytes already received are kept and the retry fetches only the rest. After rate limiting lowers the threads, a request is cut into only as many pieces as can download at once, and pieces loaded ahead are larger on fast hosts and smaller on slow ones. Prefetch never takes every connection: one is always kept for whatever the player is waiting on. Right after a video opens or seeks, prefetch first loads only about 10 seconds and fills the rest of the buffer a few seconds later, so the player's next requests are not stuck behind a large batch of pieces.

動画を開いた直後やシークした直後は、プレーヤーが待っている部分を他のどのダウンロードよりも先に、小さめの分割で取得します。スレッドを 1 つ空けておき、遅い分割はすぐに別のホストで予備を取得します。分割が途中で切れた場合は受信済みの部分を残し、再試行では残りだけを取得します。レート制限でスレッドが減ったときは同時に取得できる数だけに分割し、先読みの分割は速いホストでは大きく、遅いホストでは小さくします。先読みがすべての接続を使うことはなく、プレーヤーが待っているリクエストのために常に 1 つ空けておきます。開いた直後やシーク直後の先読みは、まず約 10 秒分だけ取得し、数秒後に先読みの長さいっぱいまで取得するので、プレーヤーの次のリクエストが大量の分割の後ろで待たされません。

### 自动增加线程 / Add threads automatically / スレッドを自動で増やす

实验性功能，默认关闭。下载一直在排队时，每次多加一档线程试 15 秒，速度明显变快才保留，最多加到设置值的两倍；没有效果就退回，几分钟内不再尝试。遇到限流会马上退回。线程被自动增加时，面板里会显示当前的线程数。

Experimental and off by default. When downloads keep waiting in line, one more step of threads is tried for 15 seconds and kept only if the speed clearly rises, up to twice the setting; a step that does not help is undone and not tried again for a few minutes. Rate limiting takes it back at once. While threads are raised, the panel shows how many.

実験的な機能で、既定ではオフです。ダウンロードが待ち続けているとき、スレッドを 1 段階増やして 15 秒試し、速度がはっきり上がった場合だけ残します。上限は設定値の 2 倍です。効果がなければ元に戻し、数分間は再び試しません。制限を受けるとすぐに戻します。スレッドを増やしている間は、パネルに現在の数を表示します。

### 直播多线路竞速和关闭直播 P2P / Racing live hosts and turning off live P2P / ライブの複数ホスト競争と P2P のオフ

“直播多线路竞速”默认打开：某个 HLS 分片比平时慢或者下载失败时，会马上从同一路直播的另一台主机再下载一份，谁先完成用谁。“关闭直播 P2P”是实验性功能，默认关闭：打开后，直播播放器不再和其他观众互传数据，只从 CDN 下载，可以省下上传带宽，也能避开 P2P 节点来回变动造成的卡顿，刷新直播间后生效。

"Race live hosts" is on by default: when an HLS segment is slower than usual or fails, a second copy starts at once on another host of the same stream, and whichever finishes first is used. "Turn off live P2P" is experimental and off by default: when on, the live player stops sharing the stream with other viewers and downloads from the CDN only, which saves upload bandwidth and avoids stalls when peers come and go. It takes effect after the room reloads.

「ライブを複数ホストで競争」は既定でオンです。HLS セグメントがいつもより遅いか失敗したとき、同じ配信の別ホストからすぐにもう 1 つ取得し、先に終わった方を使います。「ライブの P2P をオフ」は実験的な機能で、既定ではオフです。オンにすると、ライブプレーヤーは他の視聴者とデータをやり取りせず CDN からだけ取得します。アップロード帯域を節約し、P2P の相手の入れ替わりによる途切れを避けます。配信ページを再読み込みすると有効になります。

### 记住线路速度 / Remember host speeds / ホストの速度を記憶

默认打开，在设置页“CDN 线路”里可以关闭。Biliweaver 会把最近 6 小时里测到的各线路速度，以及哪些线路刚失败过，保存在 B 站网站自己的本地存储里。打开下一个视频时，不用再把每条线路都试一遍，直接先用快的线路，刚失败过的线路在冷却结束前也不会再用。新视频的第一次测速至少占一半权重，所以网络变了也能很快跟上。慢过一次的线路也不会被一直冷落：大约每 8 个提前下载的分片里，有一个会派给很久没测过的线路重新测速，优先测 B 站分配给播放器的那台。只保存主机名、速度和冷却结束的时间。

On by default; it can be switched off under CDN routes in the settings. Biliweaver keeps the speeds measured for each host in the last 6 hours, and which hosts just failed, in bilibili's own local storage on this site. The next video then starts on the fast hosts instead of trying every host once, and a host that just failed stays unused until its cooldown ends. The first measurement on a new video counts for at least half, so a changed network is picked up quickly. A host that was slow once is not left out for good either: about one prefetch piece in eight goes to a host not measured for a while, the host bilibili gave the player first. Only host names, speeds and cooldown end times are kept.

既定ではオンで、設定画面の「CDN ルート」でオフにできます。Biliweaver は直近 6 時間に測ったホストごとの速度と、失敗したばかりのホストを、bilibili のサイト自身のローカルストレージに保存します。次の動画ではすべてのホストを 1 回ずつ試す代わりに最初から速いホストを使い、失敗したばかりのホストはクールダウンが終わるまで使いません。新しい動画での最初の測定は少なくとも半分の重みを持つので、回線が変わってもすぐに追従します。一度遅かったホストも放置しません。先読みの分割のおよそ 8 つに 1 つを、しばらく測っていないホストに回して測り直し、bilibili がプレーヤーに割り当てたホストを優先します。保存するのはホスト名、速度、クールダウンの終了時刻だけです。

### 开发者工具 / Developer tools / 開発者ツール

默认关闭，在设置页“开发者”里打开。打开后，Biliweaver 会记录真实播放时的耗时：从打开页面到出第一帧、拖动后多久出画面、卡顿的次数和总时长、播放器等第一批数据要多久、每个分片花的时间（包括备份副本和断点续传），以及直播分片的时间。加速关闭时也会记录画面相关的耗时，所以同一个页面开、关各测一次就能对比。播放器面板里会多出“耗时”一页，显示中位数、p90 和次数，可以一键复制完整报告；导出的诊断信息里也会带上这些数据。只记录主机名，不记录视频地址和标题。提交 [Issue](https://github.com/ShinyAkira106/biliweaver/issues/new) 时附上报告，能帮助判断加速在你的网络上效果如何。

“耗时”页里还有“对比拖动”按钮。点一下，Biliweaver 会在当前视频里跳 12 次，按开、关、关、开的顺序（重复三次）一半开着加速、一半关着，每次都跳到前面还没下载的地方，然后显示两边拖动时间和首字节时间的中位数、快了或慢了多少倍，以及关闭加速时播放器自己用的是哪条线路、速度多快。加速关闭时，“耗时”报告也会记下播放器自己的请求用了哪些线路。关闭加速只在这个页面里临时生效，不会改动你的设置，测完后视频会回到原来的位置。视频至少要五六分钟长，而且最好是没看过的：跳到播放器或浏览器缓存里已有数据的位置不计入结果。

Off by default; switch it on under Developer in the settings. Biliweaver then records how long real playback takes: from opening the page to the first frame, from a seek to the picture, how many stalls and for how long in total, how long the player waits for its first bytes, how long each piece takes (backup copies and resumed pieces included), and how long live segments take. Picture timings are recorded with acceleration off too, so the same page can be measured both ways. The player panel gains a Timing page with the median, p90 and count, and a button that copies the full report; exported diagnostics include the numbers as well. Only host names are kept, never video addresses or titles. Attaching the report to an [issue](https://github.com/ShinyAkira106/biliweaver/issues/new) helps show how well acceleration works on your network.

The Timing page also has a Compare seeks button. One click makes Biliweaver jump 12 times through the current video, half with acceleration and half without, in the order on, off, off, on (three times over), each time to a place nothing has loaded yet, and then shows the median seek time and first byte time for each side, how many times faster or slower acceleration was, and which host the player itself used without acceleration and how fast it was. With acceleration off, the Timing report also records which hosts the player's own requests used. Acceleration is turned off only inside that page for the test, your settings are never changed, and the video goes back to where it was afterwards. The video needs to be at least five or six minutes long, and is best one you have not watched: jumps onto data the player or the browser cache already holds are left out.

既定ではオフで、設定画面の「開発者」でオンにできます。オンにすると、Biliweaver は実際の再生にかかった時間を記録します：ページを開いてから最初の映像まで、シーク後に映像が出るまで、停止の回数と合計時間、プレーヤーが最初のデータを待つ時間、各分割の時間（予備の取得や途中からの再開を含む）、ライブセグメントの時間です。映像に関する時間は高速化がオフのときも記録するので、同じページでオンとオフを比べられます。プレーヤーパネルに「所要時間」ページが加わり、中央値、p90、回数を表示し、完全なレポートをワンクリックでコピーできます。エクスポートする診断情報にも含まれます。記録するのはホスト名だけで、動画アドレスやタイトルは記録しません。[Issue](https://github.com/ShinyAkira106/biliweaver/issues/new) にレポートを添えていただくと、お使いの回線での効果を判断する助けになります。

「所要時間」ページには「シークを比較」ボタンもあります。押すと、Biliweaver は現在の動画で 12 回ジャンプします。オン、オフ、オフ、オンの順（3 回繰り返し）に半分は高速化あり、半分はなしで、毎回まだ何も読み込まれていない場所へ移動し、それぞれのシーク時間と最初のバイトまでの時間の中央値、何倍速く（または遅く）なったか、高速化なしのときプレーヤー自身が使ったホストとその速度を表示します。高速化がオフのときは、プレーヤー自身のリクエストが使ったホストも「所要時間」レポートに記録します。高速化のオフはそのページの中だけの一時的なもので、設定は変更せず、終わると動画は元の位置に戻ります。動画は 5、6 分以上の長さが必要です。

## 工作原理 / How it works

<p align="center">
  <a href="https://github.com/ShinyAkira106/biliweaver/releases"><img src="docs/images/how-it-works.png" width="900" alt="How it works: install once, just press play, the buffer races ahead / 工作原理 / 仕組み"></a>
</p>

普通视频和番剧：播放器从 B 站的播放地址接口拿到每一路视频和音频的主地址和备用地址，再按字节范围（HTTP Range）一段一段地下载。Biliweaver 在页面里包装了 `fetch` 和 `XMLHttpRequest`。播放器要一段数据时，这一段会被切成几个更小的分片，同时发给当前最快的几个 CDN 主机：播放地址接口给出的主机，加上设置里选择的镜像主机。每个分片都会核对服务器返回的 `Content-Range` 和文件总大小，对不上的主机会被暂停使用。某个分片明显比预期慢时，会在另一台主机上再下载一份，谁先完成用谁。播放器的下一段请求通常紧接着上一段，所以 Biliweaver 会用空闲的线程提前下载后面的内容，下一次请求就直接从缓存返回。任何一步出错，请求都会原样交回给浏览器，最差也只是回到不加速的状态。

Videos and bangumi: the player gets the main and backup addresses of every video and audio stream from bilibili's play address API, then downloads them piece by piece with HTTP Range requests. Biliweaver wraps `fetch` and `XMLHttpRequest` inside the page. When the player asks for a range, that range is cut into smaller pieces and sent at the same time to whichever CDN hosts are fastest right now: the hosts the play address API listed, plus the mirror hosts chosen in the settings. Every piece is checked against the `Content-Range` the server returns and against the file size, and a host that disagrees is taken out of use. When one piece is much slower than expected, a second copy is started on another host and whichever finishes first wins. The player's next request usually follows straight after the previous one, so Biliweaver uses idle threads to download ahead, and that next request is answered from the cache. If anything goes wrong, the request is handed back to the browser untouched, so the worst case is ordinary, unaccelerated playback.

直播：直播流不能像点播那样按字节拆分。Biliweaver 会按本页测到的速度给直播间的 CDN 主机排序；打开“优先使用 HLS”时，如果直播间同时提供 FLV 和 HLS，会让播放器使用 HLS（fMP4 优先）。播放器每次刷新 HLS 播放列表，列表里最新的几个分片会立刻并行开始下载，播放器自己请求这些分片时直接拿到已经下载好的数据。

Live: a live stream cannot be split by byte range like a stored video. Biliweaver orders the room's CDN hosts by the speed measured on the page; with "Prefer HLS" on, when a room offers both FLV and HLS, the player is steered to HLS (fMP4 first). Each time the player reloads the HLS playlist, the newest segments it lists start downloading in parallel right away, and when the player requests them it receives the data that is already there.

## 设置 / Settings

“并发线程”是整个标签页同时进行的分片下载数量，默认 8。“最小分片”决定一段请求最多被切成几份。“CDN 线路”可以选择自动（B 站给的线路加大陆镜像）、只用大陆镜像、海外镜像、只用 B 站给的线路，或者自定义主机列表。“避开 PCDN 节点”会尽量不用家用路由器一类的边缘节点，它们常常很慢，还会在下载中途消失。“音频加速”关掉后只加速画面。直播部分可以单独关闭。

"Threads" is the number of piece downloads a tab runs at once, 8 by default. "Minimum piece size" decides how many pieces one request can be split into. "CDN route" can be automatic (bilibili's hosts plus the mainland mirrors), mainland mirrors only, overseas mirrors, bilibili's hosts only, or a custom host list. "Avoid PCDN nodes" keeps away from home router style edge nodes, which are often slow and can disappear mid download. With "Accelerate audio" off, only the picture is sped up. Live acceleration can be switched off on its own.

镜像主机列表在 `shared/settings.js` 里。不响应的主机会被自动暂停，所以列表里有过期的主机，代价也只是一次失败的请求。

The mirror host list is in `shared/settings.js`. Hosts that do not answer are paused automatically, so a stale entry only costs one failed request.

## 开发 / Development

项目没有任何依赖。`node scripts/build.mjs` 生成 `dist/biliweaver/`（可以直接加载）和 `dist/biliweaver-v版本号.zip`。构建时还会生成 Firefox 版本 `dist/biliweaver-firefox/` 和 `dist/biliweaver-firefox-v版本号.zip`，`node tests/firefox-test.mjs` 检查它。`node tests/engine-test.mjs` 在 Node 里用模拟的 CDN 测试下载引擎；`node tests/extension-test.js dist/biliweaver` 用 Playwright 把扩展加载进 Chromium，用模拟的 B 站页面和 CDN 做端到端测试。 README 里的截图由 `node scripts/screenshots.js`、`node scripts/hover-gif.js` 和 `node scripts/how-it-works.js` 生成，背景是示意播放器，数值是示例。

There are no dependencies. `node scripts/build.mjs` produces `dist/biliweaver/` (ready to load) and `dist/biliweaver-v<version>.zip`. The build also writes the Firefox version to `dist/biliweaver-firefox/` and `dist/biliweaver-firefox-v<version>.zip`, which `node tests/firefox-test.mjs` checks. `node tests/engine-test.mjs` tests the download engine in Node against a simulated CDN; `node tests/extension-test.js dist/biliweaver` loads the extension into Chromium with Playwright and runs end to end tests against simulated bilibili pages and CDN hosts. The README images come from `node scripts/screenshots.js`, `node scripts/hover-gif.js` and `node scripts/how-it-works.js`; the player is a drawn mock and the numbers are examples.

```text
manifest.json        扩展清单 / extension manifest
background.js        徽标和统计 / badge and stats (service worker)
shared/settings.js   默认设置、校验、镜像列表 / defaults, validation, mirror list
shared/site.js       国际版地址换回国内版 / international site addresses to mainland ones
shared/i18n.js       界面文字（中、英、日） / interface text (zh, en, ja)
_locales/            扩展名称和简介的翻译 / translated extension name and description
options/             完整设置页 / full settings page
page/core.js         设置、主机评分、线程池、统计 / settings, host scoring, slots, stats
page/transfer.js     并行分片下载和缓存 / parallel range downloader and cache
page/intercept.js    包装 fetch 和 XHR / fetch and XHR wrapping
page/vod.js          点播 / videos and bangumi
page/live.js         直播 / live rooms
page/selftest.js     线路自检 / route self test
page/compare.js      对比拖动 / seek comparison
content/relay.js     页面和扩展之间的桥 / bridge between page and extension
content/player-button.js  播放器控制栏里的按钮和面板 / control bar button and panel
popup/               工具栏弹窗 / toolbar popup
tests/               引擎、浏览器和 Firefox 测试 / engine, browser and Firefox tests
.github/workflows/   推送时测试，打标签时打包 / tests on push, zip on tags
CHANGELOG.md         各版本更新记录 / changes in each version
docs/images/          README 截图和示意图 / README screenshots and diagram
```

页面里的代码运行在页面自己的环境（`world: MAIN`）中，不能使用 `chrome.*`；`content/relay.js` 运行在扩展的隔离环境里，负责读写设置和转发统计，两边通过带 JSON 文本的 DOM 事件通信。Chrome 在同一个框架里只注入同一个脚本文件一次，所以构建时会给每个环境打一个单独的包。

The page code runs in the page's own world (`world: MAIN`) and cannot use `chrome.*`; `content/relay.js` runs in the extension's isolated world, reads and writes the settings and forwards stats, and the two talk through DOM events carrying JSON text. Chrome injects a given script file only once per frame, so the build makes a separate bundle for each world.

开启调试日志：在 B 站页面的控制台运行 `localStorage.setItem("biliweaver:debug", "1")` 后刷新。

Debug logging: run `localStorage.setItem("biliweaver:debug", "1")` in the console of a bilibili page and reload.

## 致谢 / Acknowledgements

多 CDN 并发下载的思路受到 [Bilibili-thread-ripper](https://github.com/MrTangLuyao/Bilibili-thread-ripper) 的启发。Biliweaver 是独立编写的代码，没有使用该项目的源码。

The idea of parallel multi-CDN downloading was inspired by [Bilibili-thread-ripper](https://github.com/MrTangLuyao/Bilibili-thread-ripper). Biliweaver is independently written and contains none of that project's source code.

## 作者 / Author / 作者

Biliweaver 由 [ShinyAkira](https://github.com/ShinyAkira106) 开发和维护。欢迎在 [Issues](https://github.com/ShinyAkira106/biliweaver/issues/new) 里提出问题和建议。

Biliweaver is made and maintained by [ShinyAkira](https://github.com/ShinyAkira106). Issues and suggestions are welcome in [Issues](https://github.com/ShinyAkira106/biliweaver/issues/new).

Biliweaver は [ShinyAkira](https://github.com/ShinyAkira106) が開発・メンテナンスしています。不具合の報告や提案は [Issues](https://github.com/ShinyAkira106/biliweaver/issues/new) へどうぞ。

## 许可 / License / ライセンス

版权所有 © 2026 ShinyAkira。基于 [MIT 许可证](LICENSE) 开源。本项目与哔哩哔哩官方无关。

Copyright © 2026 ShinyAkira. Released under the [MIT License](LICENSE). This project is not affiliated with bilibili.

Copyright © 2026 ShinyAkira。[MIT ライセンス](LICENSE)のもとで公開しています。本プロジェクトは bilibili 公式とは関係ありません。
