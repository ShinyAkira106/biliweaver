// Interface text in Simplified Chinese, English and Japanese. The language is a setting
// ("auto" follows the browser), so it can change without reloading the extension; that is
// why this is a plain dictionary rather than chrome.i18n, which only the manifest uses.
(function defineBiliweaverI18n(scope) {
  "use strict";
  if (scope.BiliweaverI18n) return;

  const LANGS = Object.freeze(["zh-CN", "en", "ja"]);
  const NAMES = Object.freeze({ "zh-CN": "简体中文", en: "English", ja: "日本語" });

  // key: [zh-CN, en, ja]
  const TEXT = {
    tagline: ["多 CDN 并发下载，让 B 站缓冲更快", "Faster bilibili buffering with parallel multi CDN downloads", "複数 CDN の並列ダウンロードで bilibili の読み込みを高速化"],
    enabled: ["加速", "Acceleration", "高速化"],
    enabledDesc: ["关闭后所有请求都按 B 站原来的方式发出。", "When off, every request goes out the way bilibili sends it.", "オフにすると、すべてのリクエストが bilibili 本来の方法で送信されます。"],
    speed: ["速度", "Speed", "速度"],
    threadsNow: ["线程", "Threads", "スレッド"],
    accelerated: ["已加速", "Accelerated", "高速化済み"],
    threads: ["并发线程", "Parallel threads", "同時スレッド数"],
    threadsDesc: ["一个标签页同时进行的分片下载数量。越多越快，也越占带宽。", "How many pieces a tab downloads at once. More is faster and uses more bandwidth.", "1 つのタブで同時にダウンロードする分割数。多いほど速く、帯域も多く使います。"],
    navDeveloper: ["开发者", "Developer", "開発者"],
    devTools: ["开发者工具", "Developer tools", "開発者ツール"],
    devToolsDesc: ["记录真实播放时的耗时：起播、拖动、卡顿、首字节、每个分片和直播分片。播放器面板里会多出“耗时”一页，可以复制报告；导出的诊断信息里也会带上这些数据。只记录主机名，不记录视频地址和标题。", "Records how long real playback takes: startup, seeks, stalls, first bytes, every piece and live segment. The player panel gains a Timing page with a report to copy, and exported diagnostics include the numbers. Only host names are kept, never video addresses or titles.", "実際の再生にかかった時間を記録します：再生開始、シーク、停止、最初のバイト、各分割とライブセグメント。プレーヤーパネルに「所要時間」ページが加わり、レポートをコピーできます。エクスポートする診断情報にも含まれます。記録するのはホスト名だけで、動画アドレスやタイトルは記録しません。"],
    timing: ["耗时", "Timing", "所要時間"],
    timingStartup: ["起播", "Startup", "再生開始"],
    timingStartupOff: ["起播（加速关闭）", "Startup (acceleration off)", "再生開始（高速化オフ）"],
    timingSeek: ["拖动后出画面", "Seek to picture", "シーク後の表示"],
    timingSeekOff: ["加速关闭时", "With acceleration off", "高速化オフ時"],
    timingStall: ["卡顿（次数 · 合计）", "Stalls (count · total)", "停止（回数・合計）"],
    timingStallOff: ["加速关闭时", "With acceleration off", "高速化オフ時"],
    timingFirstByte: ["首字节", "First byte", "最初のバイト"],
    timingPieces: ["分片", "Pieces", "分割"],
    timingBackups: ["备份胜出 / 备份 · 续传", "Backup wins / backups · resumed", "予備の勝ち / 予備・再開"],
    timingQueue: ["起播排队", "Startup queue wait", "再生開始の待ち"],
    timingLive: ["直播分片", "Live segments", "ライブセグメント"],
    timingLiveRaces: ["备份胜出 / 竞速", "Backup wins / races", "予備の勝ち / 競争"],
    timingLiveWait: ["播放器等待分片", "Player wait for segments", "プレーヤーの待ち時間"],
    timingEmpty: ["播放或拖动视频后，这里会显示数据。", "Play or seek the video and the numbers appear here.", "動画を再生またはシークすると、ここに表示されます。"],
    timingHint: ["中位数 · p90 · 次数。加速开、关各测一次就能对比。", "Median · p90 · count. Measure once with acceleration on and once off to compare.", "中央値・p90・回数。高速化のオンとオフで 1 回ずつ測ると比較できます。"],
    copyReport: ["复制报告", "Copy report", "レポートをコピー"],
    copyFailed: ["复制失败", "Copy failed", "コピーに失敗"],
    clearTiming: ["清空", "Clear", "クリア"],
    autoThreads: ["自动增加线程（实验性）", "Add threads automatically (experimental)", "スレッドを自動で増やす（実験的）"],
    autoThreadsDesc: ["下载一直在排队时，每次多加一档线程试 15 秒，速度明显变快才保留，最多加到设置值的两倍。遇到限流会马上退回。", "When downloads keep waiting in line, one more step of threads is tried for 15 seconds and kept only if the speed clearly rises, up to twice the setting. Rate limiting takes it back at once.", "ダウンロードが待ち続けているとき、スレッドを 1 段階増やして 15 秒試し、速度がはっきり上がった場合だけ残します。上限は設定値の 2 倍です。制限を受けるとすぐに戻します。"],
    autoThreadsNotice: ["速度还有余量，线程自动增加到 {n}", "Spare speed found; threads raised to {n}", "速度に余裕があるため、スレッドを {n} に増やしています"],
    chunk: ["最小分片", "Minimum piece size", "最小分割サイズ"],
    chunkDesc: ["一段请求最少按多大切分。网络延迟高时调大一些。", "The smallest piece a request is cut into. Raise it on high latency networks.", "リクエストを分割する最小単位。遅延が大きい回線では大きめにします。"],
    cdn: ["CDN 线路", "CDN route", "CDN ルート"],
    cdnDesc: ["从哪些主机下载视频。", "Which hosts video is downloaded from.", "動画をどのホストから取得するか。"],
    cdnAuto: ["自动", "Auto", "自動"],
    cdnAutoLong: ["自动（原线路加大陆镜像）", "Auto (bilibili's hosts and mainland mirrors)", "自動（公式ホストと中国本土ミラー）"],
    cdnMainland: ["大陆", "Mainland", "本土"],
    cdnMainlandLong: ["只用大陆镜像", "Mainland mirrors only", "中国本土ミラーのみ"],
    cdnOverseas: ["海外", "Overseas", "海外"],
    cdnOverseasLong: ["海外镜像", "Overseas mirrors", "海外ミラー"],
    cdnOriginal: ["原线路", "Original", "公式"],
    cdnOriginalLong: ["只用 B 站给的线路", "bilibili's hosts only", "公式ホストのみ"],
    cdnCustom: ["自定义", "Custom", "カスタム"],
    customHosts: ["自定义主机", "Custom hosts", "カスタムホスト"],
    customHostsDesc: ["每行一个主机名，选择“自定义”线路时使用。", "One host name per line, used with the Custom route.", "1 行に 1 つのホスト名。「カスタム」ルートで使用します。"],
    prefetch: ["提前下载", "Prefetch", "先読み"],
    prefetchDesc: ["用空闲线程提前下载后面的内容，下一段直接从缓存返回。视频暂停时和浏览器开启省流量模式时会自动停止。", "Idle threads download ahead, so the next piece comes straight from the cache. It stops while the video is paused or the browser's data saver is on.", "空いているスレッドで先の部分を取得し、次の部分をキャッシュから返します。一時停止中やブラウザのデータセーバーが有効なときは自動で止まります。"],
    avoidPcdn: ["避开 PCDN", "Avoid PCDN", "PCDN を避ける"],
    avoidPcdnLong: ["避开 PCDN 节点", "Avoid PCDN nodes", "PCDN ノードを避ける"],
    avoidPcdnDesc: ["尽量不用家用路由器一类的边缘节点，它们常常很慢，还会中途断开。", "Keeps away from home router edge nodes, which are often slow and drop out mid download.", "家庭用ルーターなどのエッジノードは遅く途中で切れやすいため、なるべく使いません。"],
    live: ["直播加速", "Live acceleration", "ライブ高速化"],
    liveDesc: ["按速度给直播线路排序，并提前下载 HLS 分片。", "Orders live CDN hosts by speed and prefetches HLS segments.", "ライブの CDN ホストを速度順に並べ、HLS セグメントを先読みします。"],
    preferHls: ["直播优先 HLS", "Prefer HLS for live", "ライブで HLS を優先"],
    preferHlsDesc: ["直播间同时提供 FLV 和 HLS 时使用 HLS。某个直播间放不出来时关掉这一项。", "Uses HLS when a room offers both FLV and HLS. Turn this off if a room stops playing.", "FLV と HLS の両方がある配信では HLS を使います。再生できない場合はオフにしてください。"],
    liveRace: ["直播多线路竞速", "Race live hosts", "ライブを複数ホストで競争"],
    liveRaceDesc: ["某个 HLS 分片比平时慢或者下载失败时，马上从同一路直播的另一台主机再下载一份，谁先完成用谁。", "When an HLS segment is slower than usual or fails, a second copy starts at once on another host of the same stream, and whichever finishes first is used.", "HLS セグメントがいつもより遅いか失敗したとき、同じ配信の別ホストからすぐにもう 1 つ取得し、先に終わった方を使います。"],
    disableLiveP2P: ["关闭直播 P2P（实验性）", "Turn off live P2P (experimental)", "ライブの P2P をオフ（実験的）"],
    disableLiveP2PDesc: ["不让直播播放器和其他观众互传数据，只从 CDN 下载。可以省下上传带宽，也能避开 P2P 节点来回变动造成的卡顿。刷新直播间后生效。", "Stops the live player from sharing the stream with other viewers, so it downloads from the CDN only. Saves upload bandwidth and avoids stalls when peers come and go. Takes effect after the room reloads.", "ライブプレーヤーが他の視聴者とデータをやり取りしないようにし、CDN からだけ取得します。アップロード帯域を節約し、P2P の相手の入れ替わりによる途切れを避けます。配信ページを再読み込みすると有効になります。"],
    badge: ["图标上显示线程数", "Thread count on the toolbar icon", "アイコンにスレッド数を表示"],
    badgeDesc: ["在工具栏图标上显示当前标签页正在运行的下载线程数。", "Shows how many download threads the current tab is running.", "現在のタブで動いているダウンロードスレッド数をアイコンに表示します。"],
    playerButton: ["播放器里的按钮", "Button in the player", "プレーヤー内のボタン"],
    playerButtonDesc: ["在播放器控制栏里显示 Biliweaver 按钮，点开可以快速调整。", "Shows the Biliweaver button in the player's control bar for quick changes.", "プレーヤーのコントロールバーに Biliweaver ボタンを表示し、すばやく調整できます。"],
    language: ["语言", "Language", "言語"],
    languageDesc: ["设置页、弹窗和播放器面板使用的语言。", "Language of the settings, the popup and the player panel.", "設定画面、ポップアップ、プレーヤーパネルの言語。"],
    langAuto: ["跟随浏览器", "Follow browser", "ブラウザに合わせる"],
    langAutoShort: ["自动", "Auto", "自動"],
    allSettings: ["全部设置", "All settings", "すべての設定"],
    noteReload: ["线路改动刷新后完全生效", "Route changes fully apply after a reload", "ルート変更は再読み込み後に反映"],
    reloadHint: ["改动设置后刷新页面会更稳定。", "Reload the page after changing settings for best results.", "設定を変えたらページを再読み込みすると確実です。"],
    paused: ["暂停", "Paused", "停止中"],
    buttonOn: ["Biliweaver：加速中", "Biliweaver: accelerating", "Biliweaver：高速化中"],
    buttonOff: ["Biliweaver：已关闭", "Biliweaver: off", "Biliweaver：オフ"],
    openHint: ["打开一个 B 站视频或直播间后，这里会显示实时数据。", "Open a bilibili video or live room to see live stats here.", "bilibili の動画かライブを開くと、ここに状態が表示されます。"],
    secVideo: ["视频", "Video", "動画"],
    secLive: ["直播", "Live", "ライブ"],
    secOther: ["其它", "Other", "その他"],
    navBasic: ["基本设置", "General", "基本設定"],
    navVideo: ["视频加速", "Video", "動画の高速化"],
    navCdn: ["CDN 线路", "CDN routes", "CDN ルート"],
    navLive: ["直播", "Live", "ライブ"],
    navStatus: ["运行状态", "Status", "動作状況"],
    navData: ["导入/导出", "Import and export", "インポート/エクスポート"],
    navAbout: ["关于", "About", "概要"],
    reset: ["重置设置", "Reset settings", "設定をリセット"],
    resetConfirm: ["确定恢复默认设置吗？", "Restore the default settings?", "初期設定に戻しますか？"],
    exportTitle: ["导出设置", "Export settings", "設定をエクスポート"],
    exportDesc: ["把当前设置保存成 JSON 文件。", "Saves the current settings as a JSON file.", "現在の設定を JSON ファイルに保存します。"],
    exportButton: ["导出", "Export", "エクスポート"],
    importTitle: ["导入设置", "Import settings", "設定をインポート"],
    importDesc: ["从之前导出的 JSON 文件恢复设置。", "Restores settings from a JSON file exported earlier.", "以前エクスポートした JSON ファイルから設定を復元します。"],
    importButton: ["选择文件", "Choose file", "ファイルを選択"],
    importOk: ["已导入", "Imported", "インポートしました"],
    importFail: ["这个文件无法读取", "That file couldn't be read", "このファイルは読み込めません"],
    saved: ["已保存", "Saved", "保存しました"],
    statusTitle: ["正在加速的页面", "Pages being accelerated", "高速化中のページ"],
    statusDesc: ["每秒刷新一次。", "Updates every second.", "1 秒ごとに更新します。"],
    statusEmpty: ["现在没有打开 B 站视频或直播间。", "No bilibili video or live room is open right now.", "bilibili の動画やライブは開かれていません。"],
    pageVideo: ["视频", "Video", "動画"],
    pageLive: ["直播", "Live", "ライブ"],
    colHost: ["主机", "Host", "ホスト"],
    colSpeed: ["速度", "Speed", "速度"],
    colData: ["数据", "Data", "データ"],
    mirrorsTitle: ["内置镜像", "Built in mirrors", "内蔵ミラー"],
    mirrorsDesc: ["“自动”和“大陆”使用前一组，“海外”使用后一组。不响应的主机会被自动暂停。", "Auto and Mainland use the first group, Overseas the second. Hosts that don't answer are paused automatically.", "「自動」と「本土」は前のグループ、「海外」は後のグループを使います。応答しないホストは自動的に停止されます。"],
    aboutVersion: ["版本", "Version", "バージョン"],
    aboutAuthor: ["作者", "Author", "作者"],
    aboutAuthorDesc: ["由 ShinyAkira 开发和维护。", "Made and maintained by ShinyAkira.", "ShinyAkira が開発・メンテナンスしています。"],
    aboutGithub: ["GitHub", "GitHub", "GitHub"],
    aboutGithubDesc: ["源代码、更新和问题反馈都在 GitHub 上。", "Source code, updates and issue reports are on GitHub.", "ソースコード、更新情報、不具合の報告は GitHub で。"],
    aboutLicenseDesc: ["基于 MIT 许可证开源，可以自由使用、修改和分发，需保留版权声明。", "Open source under the MIT License: free to use, modify and share, as long as the copyright notice is kept.", "MIT ライセンスのオープンソースです。著作権表示を残せば、自由に使用・改変・再配布できます。"],
    licenseName: ["MIT 许可证", "MIT License", "MIT ライセンス"],
    aboutIssues: ["问题反馈", "Report a problem", "不具合の報告"],
    aboutIssuesDesc: ["遇到问题或有建议，可以在 GitHub Issues 里提出。", "Found a problem or have an idea? Open an issue on GitHub.", "不具合や提案は GitHub の Issues へどうぞ。"],
    openIssues: ["打开 Issues", "Open Issues", "Issues を開く"],
    aboutReleases: ["下载新版本", "Get new versions", "新しいバージョン"],
    aboutReleasesDesc: ["扩展不会自动更新，新版本发布在 GitHub Releases。", "The extension doesn't update itself; new versions are published on GitHub Releases.", "拡張機能は自動更新されません。新しいバージョンは GitHub Releases で公開しています。"],
    openReleases: ["打开 Releases", "Open Releases", "Releases を開く"],
    selfTest: ["线路自检", "Route self test", "ルートの自己診断"],
    selfTestDesc: ["向当前视频的每条候选线路请求一小段数据，看哪些能用、延迟和速度各是多少。", "Asks every candidate host for a small piece of the current video and shows which work, with latency and speed.", "現在の動画の候補ホストすべてに小さなデータを要求し、使えるかどうかと遅延・速度を表示します。"],
    runSelfTest: ["开始自检", "Run test", "診断を開始"],
    rerunSelfTest: ["重新测试", "Test again", "もう一度"],
    selfTestRunning: ["正在测试…", "Testing…", "診断中…"],
    selfTestNoVideo: ["这个页面还没有可测试的视频，先播放一下再试。", "No video to test on this page yet. Play it for a moment and try again.", "このページにはまだ診断できる動画がありません。少し再生してからもう一度お試しください。"],
    selfTestLive: ["直播间不支持线路自检，请在视频页面使用。", "The self test works on video pages, not live rooms.", "自己診断は動画ページで使えます。ライブ配信には対応していません。"],
    selfTestError: ["自检没有完成。", "The test didn't finish.", "診断を完了できませんでした。"],
    selfTestSummary: ["{working} / {tested} 条线路可用", "{working} of {tested} hosts work", "{tested} 件中 {working} 件のホストが利用可能"],
    selfTestHint: ["测试会让 Biliweaver 立刻优先使用更快的线路。", "Running the test also makes Biliweaver prefer the faster hosts right away.", "診断結果はすぐに反映され、速いホストが優先されます。"],
    colSource: ["来源", "Source", "種類"],
    colLatency: ["首字节", "First byte", "初回応答"],
    unavailable: ["不可用", "Unavailable", "利用不可"],
    sourceBilibili: ["B 站线路", "bilibili", "公式"],
    sourceMainland: ["大陆镜像", "Mainland mirror", "本土ミラー"],
    sourceOverseas: ["海外镜像", "Overseas mirror", "海外ミラー"],
    sourceCustom: ["自定义", "Custom", "カスタム"],
    diagTitle: ["导出诊断信息", "Export diagnostics", "診断情報をエクスポート"],
    diagDesc: ["把版本、浏览器、设置、线路状态、最近的错误和上次自检结果整理成一段文本，方便在 Issues 里附上。不包含页面标题和视频地址。", "Collects version, browser, settings, host status, recent errors and the last self test into text you can attach to an issue. Page titles and video addresses are left out.", "バージョン、ブラウザ、設定、ホストの状態、最近のエラー、前回の診断結果をまとめます。Issues に添付できます。ページタイトルや動画アドレスは含みません。"],
    copyDiag: ["复制", "Copy", "コピー"],
    downloadDiag: ["下载", "Download", "ダウンロード"],
    copied: ["已复制", "Copied", "コピーしました"],
    pausedNotice: ["连续出错，加速已暂停，{min} 分钟后自动恢复", "Paused after repeated errors; resumes in {min} min", "エラーが続いたため一時停止中。{min} 分後に再開します"],
    resumeNow: ["立即恢复", "Resume now", "今すぐ再開"],
    throttledNotice: ["检测到限流，线程暂时降到 {n}", "Rate limited; threads lowered to {n} for now", "制限を検出したため、スレッド数を一時的に {n} にしています"],
    hlsFallbackNotice: ["这个直播间用 HLS 播放失败，已改用 FLV", "HLS failed in this room, so FLV is used", "この配信では HLS が再生できなかったため FLV を使用しています"],
    chartCaption: ["最近 1 分钟 · 峰值 {peak}", "Last minute · peak {peak}", "直近 1 分 · 最大 {peak}"],
    audio: ["音频加速", "Accelerate audio", "音声も高速化"],
    audioDesc: ["音轨也用多线程下载。关掉后只加速画面，声音按 B 站原来的方式下载。声音偶尔卡顿或不同步时可以试试关掉。", "Downloads the sound with several connections too. Off, only the picture is sped up and the sound comes the way bilibili sends it. Worth trying if the sound ever stutters or drifts.", "音声も複数の接続でダウンロードします。オフにすると映像だけを高速化し、音声は bilibili 本来の方法で取得します。音が途切れたりずれたりする場合に試してください。"],
    bufferSeconds: ["预缓冲时长", "Buffer ahead", "先読みの長さ"],
    bufferSecondsDesc: ["提前下载到当前播放位置之后多少秒。网络不稳定时调长一些，流量有限时调短一些。", "How many seconds past the playback position are downloaded ahead. Longer helps on unsteady networks, shorter saves data.", "再生位置から何秒先まで先にダウンロードするか。回線が不安定なら長く、通信量を抑えたいなら短くします。"],
    secondsOption: ["{n} 秒", "{n} seconds", "{n} 秒"],
    secondsShort: ["{n} 秒", "{n} s", "{n} 秒"],
    memoryCache: ["内存缓存", "In memory", "メモリ内"],
    bufferedAhead: ["已缓冲", "Buffered ahead", "先読み済み"],
    secondaryBuffer: ["二级缓冲（实验性）", "Second buffer (experimental)", "二次バッファ（実験的）"],
    secondaryBufferShort: ["二级缓冲", "Second buffer", "二次バッファ"],
    secondaryBufferDesc: ["浏览器的视频缓冲区装不下时，提前下载的部分先存在内存里（最多 512 MB，内存小的电脑会少一些）。4K、8K 也能多缓冲，拖动到已经下载的位置不用重新下载。", "When the browser's video buffer is full, what is downloaded ahead waits in memory (up to 512 MB, less on computers with little memory). 4K and 8K can buffer further, and seeking to a part already downloaded needs no new download.", "ブラウザの動画バッファに入りきらない分を、先読みしたままメモリに保持します（最大 512 MB、メモリの少ないパソコンでは少なめ）。4K や 8K でも長く先読みでき、取得済みの位置へシークしても再ダウンロードしません。"],
    secSite: ["网站", "Site", "サイト"],
    blockIntlHint: ["在海外登录时，把国际版网页换回国内版 B 站", "For signing in from abroad: switches the international site back to mainland bilibili", "海外からログインしたとき、国際版のページを中国本土版に戻します"],
    blockIntl: ["阻止使用国际版", "Stay on the mainland site", "国際版を使わない"],
    blockIntlDesc: ["B 站会给海外用户换上国际版网页：地址前面带语言（比如 bilibili.com/zh-Hans），首页没有分区栏。打开后会把 B 站重定向到国内版网页。", "bilibili may show viewers abroad its international site, with a language in front of the address (such as bilibili.com/zh-Hans) and no channel bar on the home page. When on, bilibili is redirected to the mainland site.", "bilibili は海外の利用者に国際版のページを表示することがあります（アドレスの前に言語が付き、例：bilibili.com/zh-Hans、トップページに分区バーがありません）。オンにすると中国本土版のページへリダイレクトします。"],
    prefetchHeldPaused: ["视频已暂停，暂不提前下载", "Prefetch is on hold while the video is paused", "一時停止中は先読みを止めています"],
    prefetchHeldSaveData: ["浏览器开启了省流量模式，已停止提前下载", "Data saver is on, so prefetch is off", "データセーバーが有効なため先読みを停止しています"],
    updateAvailable: ["发现新版本 {version}", "Version {version} is available", "新しいバージョン {version} があります"],
    updateCurrent: ["你正在使用 {current}。扩展不会自动更新，下载后用新文件覆盖原来的文件夹，再在扩展管理页点一下刷新。", "You have {current}. The extension doesn't update itself: download it, replace the old folder's files and click reload on the extensions page.", "現在のバージョンは {current} です。自動更新されないため、ダウンロードして元のフォルダを上書きし、拡張機能ページで再読み込みしてください。"],
    downloadUpdate: ["下载", "Download", "ダウンロード"],
    releaseNotes: ["更新说明", "Release notes", "リリースノート"],
    viewLicense: ["查看许可证", "View license", "ライセンスを表示"],
    copyright: ["版权所有 © 2026 ShinyAkira", "Copyright © 2026 ShinyAkira", "Copyright © 2026 ShinyAkira"],
    madeBy: ["ShinyAkira 作品", "By ShinyAkira", "ShinyAkira 作"],
    aboutLicense: ["许可", "License", "ライセンス"],
    aboutText: ["Biliweaver 把播放器的视频分段请求拆成多路，同时从多个 CDN 下载，再按顺序交回播放器。任何一步出错，请求都会原样交回浏览器。", "Biliweaver splits the player's segment requests into several parallel downloads from multiple CDN hosts and hands the bytes back in order. If anything fails, the request goes back to the browser unchanged.", "Biliweaver はプレーヤーのセグメント要求を複数に分け、複数の CDN から同時に取得して順番どおりに返します。失敗した場合、リクエストはそのままブラウザに戻されます。"],
    aboutCredit: ["多 CDN 并发下载的思路受到 Bilibili-thread-ripper 的启发。本项目与哔哩哔哩官方无关。", "The parallel multi CDN idea was inspired by Bilibili-thread-ripper. Not affiliated with bilibili.", "複数 CDN 並列ダウンロードのアイデアは Bilibili-thread-ripper に着想を得ました。bilibili 公式とは関係ありません。"],
    on: ["开", "On", "オン"],
    off: ["关", "Off", "オフ"]
  };

  function resolve(setting, browserLanguage) {
    if (LANGS.includes(setting)) return setting;
    const language = String(browserLanguage || "").toLowerCase();
    if (language.startsWith("ja")) return "ja";
    if (language.startsWith("zh")) return "zh-CN";
    return "en";
  }

  function t(lang, key) {
    const entry = TEXT[key];
    if (!entry) return key;
    return entry[Math.max(0, LANGS.indexOf(lang))] ?? entry[0];
  }

  // Fills every element with data-i18n (text), data-i18n-title and data-i18n-placeholder.
  function apply(root, lang) {
    root.querySelectorAll("[data-i18n]").forEach((element) => { element.textContent = t(lang, element.dataset.i18n); });
    root.querySelectorAll("[data-i18n-title]").forEach((element) => { element.title = t(lang, element.dataset.i18nTitle); });
    root.querySelectorAll("[data-i18n-aria]").forEach((element) => { element.setAttribute("aria-label", t(lang, element.dataset.i18nAria)); });
    if (root.documentElement) root.documentElement.lang = lang;
  }

  // Who made Biliweaver; shown on the About page, in the popup and in the README.
  const ABOUT = Object.freeze({
    author: "ShinyAkira",
    profile: "https://github.com/ShinyAkira106",
    github: "https://github.com/ShinyAkira106/biliweaver",
    issues: "https://github.com/ShinyAkira106/biliweaver/issues/new",
    releases: "https://github.com/ShinyAkira106/biliweaver/releases",
    year: 2026,
    license: "MIT"
  });

  const api = Object.freeze({ LANGS, NAMES, ABOUT, resolve, t, apply, keys: Object.freeze(Object.keys(TEXT)) });
  Object.defineProperty(scope, "BiliweaverI18n", { value: api, configurable: false, enumerable: false, writable: false });
})(globalThis);
