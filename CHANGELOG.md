# 更新记录 / Changelog

每个版本的完整说明（中文、English、日本語）在 [Releases](https://github.com/ShinyAkira106/biliweaver/releases) 里，这里是简短的汇总。

Full notes for every version (Chinese, English and Japanese) are on the [Releases](https://github.com/ShinyAkira106/biliweaver/releases) page; this file is the short summary.

## 1.9.0 (2026-11-29)

**更温和的提前下载**：刚打开视频或拖动之后，提前下载先只补大约 10 秒，几秒后再补满预缓冲时长；提前下载也不再占满所有连接，总会留一个给播放器正在等的请求。拖动以后，播放器的下一批请求不会再排在一大批分片后面。

**Gentler prefetch**: right after a video opens or seeks, prefetch first loads about 10 seconds and fills the rest of the buffer a few seconds later, and it never takes every connection: one is always kept for what the player is waiting on. After a seek, the player's next requests no longer wait behind a large batch of pieces.

**记住线路速度**：默认打开。最近 6 小时测到的线路速度和冷却状态保存在这个网站里，下一个视频直接先用快的线路，跳过刚失败过的线路。

**Remember host speeds**: on by default. Host speeds and cooldowns measured in the last 6 hours are kept on this site, so the next video starts on the fast hosts and skips ones that just failed.

**对比拖动**：开发者工具的“耗时”页里新增按钮，在当前视频里按开、关、关、开的顺序跳 8 次，给出开启和关闭加速时拖动时间的中位数和倍数。不会改动设置。

**Compare seeks**: a new button on the developer Timing page jumps 8 times through the current video in the order on, off, off, on, and shows the median seek time with and without acceleration and the ratio. Settings are never changed.

**修复真实页面上的耗时记录**：1.8.1 里播放、拖动和暂停事件在真实页面上会报错，起播、拖动和卡顿的耗时因此一直是空的。起播时间现在从打开页面算到第一帧。

**Timing fixed on real pages**: in 1.8.1, play, seek and pause events threw an error on real pages, so startup, seek and stall timings stayed empty. Startup is now measured from opening the page to the first frame.

## 1.8.1 (2026-11-29)

**开发者工具**：默认关闭。打开后记录真实播放的耗时（起播、拖动、卡顿、首字节、分片、直播分片），在播放器面板的“耗时”页查看和复制报告，导出的诊断信息里也会带上。

**Developer tools**: off by default. When on, real playback timings are recorded (startup, seeks, stalls, first bytes, pieces, live segments), shown and copied from the Timing page in the player panel, and included in exported diagnostics.

**README 里的 Firefox 安装说明**：Firefox 版本（实验性）的安装方法移到了“安装”一节，顶部加了标记。

**Firefox install steps in the README**: the install steps for the experimental Firefox version moved into the Install section, with a badge at the top.

## 1.8.0 (2026-11-29)

**起播优先**：刚打开视频或者拖动进度条之后的第一段请求排在所有下载前面，按更小的分片下载，并留一个线程给慢分片的备份，第一帧出来得更快。

**Startup first**: the first request after a video opens or seeks goes ahead of every other download, in smaller pieces, with one thread kept free for a backup copy of a slow piece, so the first frame appears sooner.

**断点续传分片**：分片下载到一半断开时，已经收到的部分会保留，重试只下载剩下的部分。

**Broken pieces resume**: when a piece breaks off halfway, the bytes already received are kept and the retry fetches only the rest.

**按实际线程数切片**：被限流降低线程数以后，一段请求只切成当前能同时下载的份数，不再切成很多份排队等待。

**Pieces follow the threads available**: after rate limiting lowers the thread count, a request is cut into only as many pieces as can download at once, instead of many that wait in line.

**提前下载的分片随速度调整**：主机快时用更大的分片，主机慢时用更小的分片。

**Prefetch pieces follow the speed**: larger pieces on fast hosts, smaller ones on slow hosts.

**自动增加线程（实验性）**：默认关闭。下载一直在排队时，每次多加一档线程试 15 秒，速度明显变快才保留，最多加到设置值的两倍；遇到限流马上退回。

**Add threads automatically (experimental)**: off by default. When downloads keep waiting, one more step of threads is tried for 15 seconds and kept only if the speed clearly rises, up to twice the setting; rate limiting takes it back at once.

**直播多线路竞速**：默认打开。HLS 分片比平时慢或者下载失败时，马上从同一路直播的另一台主机再下载一份，谁先完成用谁。

**Race live hosts**: on by default. When an HLS segment is slower than usual or fails, a second copy starts on another host of the same stream, and whichever finishes first is used.

**关闭直播 P2P（实验性）**：默认关闭。直播播放器不再和其他观众互传数据，只从 CDN 下载。

**Turn off live P2P (experimental)**: off by default. The live player stops sharing the stream with other viewers and downloads from the CDN only.

**Firefox for Android（实验性）**：构建时另外生成一份 Firefox 版本的安装包。

**Firefox for Android (experimental)**: the build also produces a Firefox package.

## 1.7.0 (2026-11-17)

本版也包含没有单独发布的 1.6.0 的改动。

This release also includes the changes from 1.6.0, which was not released on its own.

**音频加速开关**、**速度曲线**、**登录后也能留在国内版**、**被其他脚本换过地址的视频也会加速**；1.6.0 的 **HTTP 412 算作限流** 和 **识别过期的视频地址**。

**Accelerate audio switch**, **speed chart**, **signed-in accounts stay on the mainland site**, **videos moved by other scripts are accelerated**; from 1.6.0, **HTTP 412 counts as rate limiting** and **expired video addresses are recognised**.

## 1.5.0 (2026-10-26)

**阻止使用国际版**、**预缓冲时长**（30、45、90、180 秒）、**二级缓冲（实验性）**。

**Stay on the mainland site**, **buffer ahead** (30, 45, 90 or 180 seconds), **second buffer (experimental)**.

## 1.4.0 (2026-10-26)

**自动保护**（连续出错时暂停、限流时减半线程、HLS 放不出来时改用 FLV）、**省流量和省内存**、**新版本提醒**。

**Automatic protection** (pause after repeated errors, halve threads on rate limiting, FLV when HLS fails), **saving data and memory**, **update notices**.

## 1.3.2.1 (2026-10-25)

**全屏时按钮下沉**：修复全屏时 Biliweaver 按钮比旁边的按钮低的问题。

**Button sinking in fullscreen**: the Biliweaver button now stays level with the other player controls in fullscreen.

## 1.3.2 (2026-10-25)

**线路自检**、**导出诊断信息**、**链接更新**。

**Route self test**, **export diagnostics**, **links** pointing to this repository.

## 1.3.1 (2026-10-25)

第一个公开版本：播放器控制栏里的按钮和快捷面板、完整设置页、三种界面语言、实时速度和线路状态。

First public release: the button and quick panel in the player's control bar, the full settings page, three interface languages, live speed and host status.
