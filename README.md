<p align="center"><img src="icons/icon-512.png" width="96" alt="Biliweaver"></p>

# Biliweaver

<p align="center">
  <a href="LICENSE"><img alt="License: MIT" src="https://img.shields.io/badge/license-MIT-2f8f7b"></a>
  <img alt="Chrome 116+" src="https://img.shields.io/badge/Chrome-116%2B-2f8f7b">
  <img alt="Firefox 128+ (experimental)" src="https://img.shields.io/badge/Firefox-128%2B%20experimental-d97706">
  <a href="https://github.com/ShinyAkira106"><img alt="Author: ShinyAkira" src="https://img.shields.io/badge/author-ShinyAkira-2f8f7b?logo=github"></a>
</p>

简体中文 · English · 日本語

一个 Chrome 扩展，让哔哩哔哩的视频和直播缓冲更快：播放器要的每一段数据都会被拆开，同时从多个 CDN 下载，再按顺序交回给播放器。B 站自己的播放器、弹幕和画质切换照常使用。

A Chrome extension that makes bilibili video and live buffering faster. Every range the player asks for is split, downloaded from several CDN hosts at once, and handed back in order. bilibili's own player, danmaku and quality switching keep working as usual.

Chrome 拡張機能で、bilibili の動画とライブの読み込みを速くします。プレーヤーが要求する各区間を分割し、複数の CDN から同時に取得して、順番どおりに返します。bilibili 本来のプレーヤー、弾幕、画質の切り替えはそのまま使えます。

[![How it works](docs/images/how-it-works.png)](https://github.com/ShinyAkira106/biliweaver/releases)

## 安装 / Install / インストール

![Install in three steps](docs/images/install.png)

从 [Releases](https://github.com/ShinyAkira106/biliweaver/releases) 下载 zip 并解压到一个固定的文件夹，打开 `chrome://extensions`（Edge 是 `edge://extensions`），打开“开发者模式”，点“加载已解压的扩展程序”，选择里面有 `manifest.json` 的文件夹。需要 Chrome 116 或更新的版本。扩展不会自动更新，新版本要重新下载；打开完整设置页时会提示有没有新版本。

Download the zip from [Releases](https://github.com/ShinyAkira106/biliweaver/releases), unzip it into a folder you will keep, open `chrome://extensions` (`edge://extensions` in Edge), switch on Developer mode, choose "Load unpacked" and pick the folder that contains `manifest.json`. Chrome 116 or newer is required. The extension does not update itself; the full settings page tells you when a newer version exists.

[Releases](https://github.com/ShinyAkira106/biliweaver/releases) から zip をダウンロードして残しておくフォルダに展開し、`chrome://extensions`（Edge は `edge://extensions`）を開いてデベロッパー モードをオンにし、「パッケージ化されていない拡張機能を読み込む」で `manifest.json` のあるフォルダを選びます。Chrome 116 以降が必要です。自動更新はされません。新しいバージョンがあると、設定画面でお知らせします。

**Firefox（实验性 / experimental / 実験的）**：下载 `biliweaver-firefox-v版本号.zip`，需要 Firefox 128 或更新的版本。安装包还没有 Mozilla 签名，所以只能临时载入：打开 `about:debugging`，选“此 Firefox”，点“临时载入附加组件”，选择 zip，重启后要重新载入。它和 Chrome 版用同一套代码并通过了自动检查，但还没有在真正的 Firefox 里试过。

Download `biliweaver-firefox-v<version>.zip`; Firefox 128 or newer is required. The package is not signed by Mozilla yet, so it loads only temporarily: open `about:debugging`, choose "This Firefox", click "Load Temporary Add-on" and pick the zip; load it again after a restart. It runs the same code as the Chrome version and passes the automated checks, but has not been tried in a real Firefox yet.

`biliweaver-firefox-v<バージョン>.zip` をダウンロードします。Firefox 128 以降が必要です。Mozilla の署名がないため一時的にしか読み込めません。`about:debugging` を開き、「この Firefox」から「一時的なアドオンを読み込む」で zip を選びます。再起動後は読み込み直しが必要です。Chrome 版と同じコードで自動チェックには合格していますが、実際の Firefox ではまだ試していません。

> [!WARNING]
> 请不要和其他 B 站加速脚本或扩展（比如 Bilibili-thread-ripper）同时使用，它们同样会接管页面里的视频请求，同时开启会互相干扰。只替换 CDN 的油猴脚本可以一起用。
>
> Please do not run Biliweaver together with other bilibili acceleration scripts or extensions, such as Bilibili-thread-ripper. They also take over the page's video requests and interfere with each other. Userscripts that only swap the CDN can stay on.
>
> Bilibili-thread-ripper など、ほかの bilibili 高速化スクリプトや拡張機能とは併用しないでください。どちらもページの動画リクエストを引き受けるため、互いに干渉します。CDN を差し替えるだけのユーザースクリプトは併用できます。

## 播放器里 / In the player / プレーヤーの中

![The button, the panel and the route self test](docs/images/in-player.png)

设置按钮旁边多了一个编织按钮，点开是和播放器风格一致的小面板：总开关、实时速度、线程、CDN 线路、提前下载，以及正在使用的线路和 1 分钟速度曲线。图中线路和数字都是示例。

A weave button sits next to the settings gear and opens a small panel in the player's own style: the main switch, live speed, threads, CDN route, prefetch, the hosts in use and a one minute speed chart. Hosts and numbers in the picture are examples.

設定ボタンの隣に加わるボタンから、プレーヤーと同じスタイルの小さなパネルが開きます。メインスイッチ、速度、スレッド、CDN ルート、先読み、使用中のホスト、1 分間の速度グラフを表示します。画像のホストと数値は例です。

## 常用设置 / Common settings / よく使う設定

![Common settings](docs/images/settings-examples.png)

默认值适合大多数人。线程默认 8，预缓冲 45 秒，CDN 线路选“自动”，音频加速和保留看过的部分默认打开。实验性功能默认关闭：二级缓冲、自动增加线程、关闭直播 P2P。“并发线程”可以选“自动”（实验性）：从 8 起步，下载一直在排队且速度确有提升时最多加到 32，遇到限流会马上退回。设置在工具栏弹窗和完整设置页里，界面支持简体中文、English 和日本語。如果某个 B 站页面曾经运行过 Biliweaver、现在却没有回应（比如扩展刚更新），弹窗会提示你刷新页面。

The defaults suit most people: 8 threads, 45 seconds of buffer ahead, CDN route on Auto, and Accelerate audio and Keep played data on. Experimental features are off by default: second buffer, automatic threads and turning off live P2P. Parallel threads can be set to Auto (experimental): it starts at 8, adds steps up to 32 while downloads keep waiting and the speed really rises, and steps back at once on rate limiting. Settings live in the toolbar popup and the full settings page, in Simplified Chinese, English and Japanese. If a bilibili page ran Biliweaver before and no longer answers (for example right after an update), the popup tells you to reload it.

既定値は、スレッド 8、先読み 45 秒、CDN ルートは自動、音声の高速化と再生済みの保持はオンです。実験的な機能（二次バッファ、スレッドの自動増加、ライブの P2P オフ）は既定ではオフです。同時スレッド数は「自動」（実験的）にでき、8 から始めて、待ちが続き速度が実際に上がるときだけ最大 32 まで増やし、制限を受けるとすぐに戻します。設定はツールバーのポップアップと設定画面から開け、簡体字中国語、English、日本語に対応しています。以前 Biliweaver が動いていた bilibili のページが応答しなくなった場合（更新直後など）は、ポップアップが再読み込みを促します。

## 自己验证 / Check it yourself / 自分で確かめる

![Compare seeks and the route self test](docs/images/dev-tools.png)

“线路自检”（播放器面板里）会向每条候选线路要一小段数据，列出哪些能用、首字节延迟和速度，并立刻用来调整线路优先级。在设置的“开发者”里打开开发者工具后，播放器面板里会多一个“耗时”页，里面的“对比拖动”会在当前视频里跳 12 次，一半开加速、一半关，再显示两边的中位数。关闭加速只在这个页面里临时生效，不改动你的设置。视频要有五六分钟长，最好是没看过的。图中数字是示例。

The route self test, in the player panel, asks every candidate host for a small piece, lists which work with first byte latency and speed, and feeds the result into the host ranking. With Developer tools switched on under Developer in the settings, the panel gains a Timing page, and its Compare seeks button jumps 12 times through the current video, half with acceleration and half without, then shows the medians. Acceleration is switched off only inside that page for the test; your settings stay as they are. The video should be five or six minutes long and best one you have not watched. Numbers in the picture are examples.

プレーヤーパネルの「ルートの自己診断」は、各候補ホストに小さなデータを要求し、利用できるかどうか、初回応答の遅延、速度を一覧にして、結果をすぐ優先度に反映します。設定の「開発者」で開発者ツールをオンにすると、パネルに「所要時間」ページが加わり、「シークを比較」で現在の動画を 12 回ジャンプして、半分は高速化あり、半分はなしの中央値を表示します。高速化のオフはそのページの中だけで、設定は変わりません。動画は 5、6 分以上で、できれば未視聴のものにしてください。画像の数値は例です。

遇到问题时，在设置页“导入/导出”里点“导出诊断信息”，把报告附在 [Issue](https://github.com/ShinyAkira106/biliweaver/issues/new) 里。报告包含版本、浏览器、设置、线路状态、最近的错误和上次自检，不包含页面标题和视频地址。

If something goes wrong, use "Export diagnostics" under Import and export in the settings and attach the report to an [issue](https://github.com/ShinyAkira106/biliweaver/issues/new). It holds the version, browser, settings, host status, recent errors and the last self test, and leaves out page titles and video addresses.

問題があるときは、設定の「インポート/エクスポート」の「診断情報をエクスポート」でレポートを作り、[Issue](https://github.com/ShinyAkira106/biliweaver/issues/new) に添付してください。バージョン、ブラウザ、設定、ホストの状態、最近のエラー、前回の診断結果を含み、ページタイトルや動画アドレスは含みません。

## 它做什么，不做什么 / What it does and does not do / できること、できないこと

点播和番剧里，每段请求被拆成分片，同时发给当前最快的几个 CDN 主机，核对 `Content-Range` 后按顺序拼回，并提前下载后面的内容。明显慢的线路不接播放器正在等的分片，页面打开时会提前连接上次最快的几台主机。直播间会给 CDN 主机测速排序，提前下载 HLS 分片。任何一步出错，请求都会原样交回浏览器，最差也只是回到不加速的状态。连续出错或遇到限流时会自动暂停或降低线程。Biliweaver 只在本地工作，不上传数据，只在本页的本地存储里记下主机名、速度和冷却时间。

For videos and bangumi, each request is cut into pieces, sent at once to the fastest CDN hosts, checked against `Content-Range`, stitched back in order, and the content after it is loaded ahead. A host far slower than the rest gets nothing the player is waiting for, and a new page connects early to the hosts that were fastest. In live rooms the hosts are ranked by speed and HLS segments are prefetched. If anything goes wrong the request goes back to the browser untouched, so the worst case is ordinary playback. Repeated errors or rate limiting pause acceleration or lower the threads automatically. Everything runs locally and nothing is uploaded; only host names, speeds and cooldown times are kept in the site's own local storage.

点播と番組では、各リクエストを分割して最も速い CDN ホストへ同時に送り、`Content-Range` を確認して順番どおりに組み立て、先の部分も先読みします。極端に遅いホストには再生が待っている部分を任せず、ページを開くと前回速かったホストへ先に接続します。ライブではホストを速度順に並べ、HLS セグメントを先読みします。途中で問題があればリクエストはそのままブラウザに返るので、最悪でも通常の再生です。エラーが続いたり制限を受けたりすると、自動で一時停止やスレッド削減を行います。処理はすべてローカルで、データは送信しません。保存するのはホスト名、速度、クールダウン時刻だけです。

## 已知限制 / Known limits / 既知の制限

加速效果在真实 B 站流量上还没有系统测量过，目前的测试基于模拟的 CDN。Firefox 版和一些较新的实验性功能还没有在真实环境里试过。每个版本的变化见 [CHANGELOG.md](CHANGELOG.md) 和 [Releases](https://github.com/ShinyAkira106/biliweaver/releases)。

Real bilibili traffic has not been measured systematically yet; the tests run against a simulated CDN. The Firefox version and several newer experimental features have not been tried in real conditions. Changes in each version are in [CHANGELOG.md](CHANGELOG.md) and on [Releases](https://github.com/ShinyAkira106/biliweaver/releases).

実際の bilibili の通信での効果はまだ体系的に測定しておらず、テストは模擬 CDN で行っています。Firefox 版と比較的新しい実験的機能は、実環境ではまだ試していません。各バージョンの変更は [CHANGELOG.md](CHANGELOG.md) と [Releases](https://github.com/ShinyAkira106/biliweaver/releases) をご覧ください。

## 开发 / Development / 開発

没有任何依赖。`node scripts/build.mjs` 生成 `dist/biliweaver/` 和 zip（同时生成 Firefox 版），`npm test` 运行全部测试。README 的图片由 `scripts/screenshots.js`、`scripts/how-it-works.js` 和 `scripts/readme-images.js` 生成，背景是示意播放器，线路和数字都是示例。

No dependencies. `node scripts/build.mjs` produces `dist/biliweaver/` and the zip (and the Firefox package), and `npm test` runs every test. The README pictures come from `scripts/screenshots.js`, `scripts/how-it-works.js` and `scripts/readme-images.js`; the player is a drawn mock and hosts and numbers are examples.

依存関係はありません。`node scripts/build.mjs` で `dist/biliweaver/` と zip（Firefox 版も）を生成し、`npm test` で全テストを実行します。README の画像は `scripts/screenshots.js`、`scripts/how-it-works.js`、`scripts/readme-images.js` で生成します。プレーヤーは描いた模型で、ホストと数値は例です。

## 致谢 / Acknowledgements / 謝辞

多 CDN 并发下载的思路受到 [Bilibili-thread-ripper](https://github.com/MrTangLuyao/Bilibili-thread-ripper) 的启发。Biliweaver 是独立编写的，没有使用该项目的源码。

The idea of parallel multi CDN downloading was inspired by [Bilibili-thread-ripper](https://github.com/MrTangLuyao/Bilibili-thread-ripper). Biliweaver is independently written and contains none of that project's source code.

複数 CDN の並列ダウンロードという考え方は [Bilibili-thread-ripper](https://github.com/MrTangLuyao/Bilibili-thread-ripper) から着想を得ました。Biliweaver は独自に書いたもので、そのソースコードは使っていません。

## 作者与许可 / Author and license / 作者とライセンス

Biliweaver 由 [ShinyAkira](https://github.com/ShinyAkira106) 开发和维护，欢迎在 [Issues](https://github.com/ShinyAkira106/biliweaver/issues/new) 提出问题和建议。

Made and maintained by [ShinyAkira](https://github.com/ShinyAkira106). Issues and suggestions are welcome in [Issues](https://github.com/ShinyAkira106/biliweaver/issues/new).

[ShinyAkira](https://github.com/ShinyAkira106) が開発・メンテナンスしています。不具合の報告や提案は [Issues](https://github.com/ShinyAkira106/biliweaver/issues/new) へどうぞ。

版权所有 © 2026 ShinyAkira。基于 [MIT 许可证](LICENSE) 开源。本项目与哔哩哔哩官方无关。

Copyright © 2026 ShinyAkira. Released under the [MIT License](LICENSE). This project is not affiliated with bilibili.

Copyright © 2026 ShinyAkira。[MIT ライセンス](LICENSE)のもとで公開しています。本プロジェクトは bilibili 公式とは関係ありません。
