# 更新记录 / Changelog

每个版本的完整说明（中文、English、日本語）在 [Releases](https://github.com/ShinyAkira106/biliweaver/releases) 里，这里是简短的汇总。

Full notes for every version (Chinese, English and Japanese) are on the [Releases](https://github.com/ShinyAkira106/biliweaver/releases) page; this file is the short summary.

## 1.9.8 (2026-12-16)

**并发线程新增“自动”（实验性）**：播放器面板、工具栏弹窗和设置页的“并发线程”最前面多了“自动”。选中后从 8 个线程起步，下载一直在排队时每次多加一档（8、12、16、24、32）试 15 秒，速度明显变快才保留，最多 32；遇到限流（429、412，或原本正常的主机返回 403）会马上退回，原有的自动保护不变。旧设置和导入的旧文件仍然有效，默认仍是固定 8 线程。新设置项 threadsAuto 会出现在诊断导出里。仍是实验性功能，尚未在真实 B 站流量上验证。

**Parallel threads gets an "Auto" choice (experimental)**: "Auto" is the first choice for parallel threads in the player panel, the toolbar popup and the settings page. It starts at 8 threads and, while downloads keep waiting, tries one more step (8, 12, 16, 24, 32) for 15 seconds, keeping it only if the speed clearly rises, up to 32. Rate limiting (429, 412, or a 403 from a host that was fine) takes it back at once, and the existing automatic protection is unchanged. Old settings and imported old files stay valid, and the default is still a fixed 8 threads. The new threadsAuto setting appears in the diagnostics export. It is still experimental and has not been tried on real bilibili traffic.

**页面没有加载 Biliweaver 时给出提示**：工具栏弹窗在当前 B 站标签页曾经运行过 Biliweaver、现在却没有任何回应时（例如扩展刚更新或被重新加载，旧页面里的脚本已失效），显示一条提示和“刷新页面”按钮；只加载了内容脚本、页面里的加速部分没有运行时，单独说明。设置页的状态页会列出这样的页面，并提供一个刷新它们的按钮。没有新增任何权限，所以无法读取标签页地址：从未运行过脚本的页面无法与非 B 站页面区分，不会提示；页面正在加载、标签页休眠时也不会提示。

**A notice when Biliweaver is not running on a bilibili page**: when the current bilibili tab ran Biliweaver before and nothing answers now (for example the extension was updated or reloaded and the old page's script is dead), the toolbar popup shows a notice with a "Reload page" button; when only the relay is there and the page engine is not running, it says so separately. The status page of the settings lists such pages with one button that reloads them. No permission was added, so a tab's address cannot be read: a page that never ran the scripts cannot be told from a page that is not bilibili and gets no notice, and neither does a page that is still loading or a sleeping tab.

## 1.9.7 (2026-12-07)

**慢线路不再接播放器正在等的分片**：某条线路比最快的线路慢 4 倍以上时，播放器在等的分片（包括备份请求）不再交给它，只由提前下载偶尔试探，变快后自动回来。两条线路都要有至少 3 次、3 分钟内的测量才会下结论；没有别的线路可用时照常使用它。开发者报告的主机列表里新增 `slow`。

**Slow hosts no longer get what the player waits for**: a host 4 times slower than the fastest one is left out of the pieces the player is waiting for, backup copies included; prefetch now and then probes it, and it comes back once it is fast again. Both hosts need at least 3 measurements from the last 3 minutes, and a slow host is still used when there is no other. The developer report's host list gains `slow`.

**提前连接**：页面一开始就按线路记忆给最快的 3 台主机建立连接。扩展关闭或“记住线路”关闭时不做。

**Early connections**: a page now connects to the 3 fastest remembered hosts as it starts. Not when the extension or "Remember hosts" is off.

**首个分片边下边给（仅 fetch）**：用 fetch 请求时，拖动或起播后的第一个分片收到多少就交给播放器多少。哔哩哔哩的视频播放器目前用 XHR 请求，XHR 的数据要整段到齐才能交付，所以它的行为和速度都没有变化。

**The first piece as it arrives (fetch only)**: for a fetch request, the first piece after a start or seek is passed on as its bytes arrive. bilibili's video player currently uses XHR, which can only hand over the whole answer at once, so nothing changes for it.

## 1.9.6 (2026-12-06)

**连接中途被切断不再惩罚线路**：真实测试里 akamaized 偶尔在传到一半时断开（`body ended after …`，1 到 4 次，占请求不到 1%），引擎会从已收到的字节接着下，但这条最快的线路会被冷却 3 秒、速度减半，剩下的部分还被交给别的线路。现在，对一直表现良好的线路，传输中途的一次断开只记录、速度小幅下降 15%，不冷却，剩下的部分先问同一条线路；连续三次没有成功就按失败处理。

**A dropped connection no longer punishes a host**: in real tests akamaized now and then closed the connection partway through a body (`body ended after …`, 1 to 4 times, under 1% of requests). The engine resumed from the bytes received, but that fastest host was cooled down for 3 seconds and its speed halved, and the rest went to another host. Now, for a host that has been serving well, one drop mid body is only logged and dips its speed by 15%, with no cooldown, and the rest is asked of the same host first; three in a row with no success between them count as a failure.

**保留看过的部分**：新设置“保留看过的部分”，默认打开。已经播放过的部分多留在内存里（最多 128 MB，内存小的电脑 64 或 32 MB），不占用提前下载的预算，往回拖到刚看过的位置不用重新下载。

**Keep played data**: a new setting, on by default. Parts already played stay in memory beyond the budget (up to 128 MB, 64 or 32 MB on computers with less memory), so dragging back to something just watched needs no new download.

**直播回放和剪辑**：带结束标记的播放列表（回放、剪辑）不再下载最后几段，而是在播放器请求某一段时提前下载它后面的 6 段。

**Replays and clips**: a playlist with an end mark (a replay or clip) no longer loads its last segments; when the player asks for a segment, the 6 after it load ahead.

**对比拖动不再被缓存干扰**：跳到播放器已经持有数据的位置，或者首字节在 20 毫秒内就回来（浏览器的 HTTP 缓存，看过的视频常见），或者完全没有走网络，这次跳转不计入结果；全部如此时会提示换一个没看过的视频或清掉缓存。查清了早先一次测试里紧急请求为 0 的原因：那个视频已经被播放器和浏览器缓存完整保存。另外修正了一个计时问题：文件的第一次请求被误记成命中缓存。

**The comparison ignores cached data**: a jump onto data the player already held, one whose first bytes came back within 20 ms (the browser's HTTP cache, common for a video watched before), or one that sent nothing over the network, is left out of the result; when every jump is like that, it says to try a video you have not watched or to clear the cache. This explains the zero urgent requests in an earlier test: that video was already held in full by the player and the browser cache. A timing slip is fixed too: the first request for a file was wrongly recorded as a cache hit.

**紧急分片按首字节时间选线路**：每台主机记录它开始回应的时间。拖动后的紧急分片按“首字节时间加上下载时间”挑选主机，而不只看吞吐量，所以小分片会先走回应快的主机（比如 cosov），大分片仍然走吞吐高的主机。

**Urgent pieces choose hosts by first byte**: each host now records how soon it starts answering. Urgent pieces after a seek pick the host with the lowest first byte plus download time, not throughput alone, so small pieces go to the host that answers fastest (such as cosov) and large ones still go to the highest-throughput host.

**对比拖动更稳**：每边跳 6 次（共 12 次）。某次跳转超过同一边中位数的 2.5 倍，视为卡顿，不计入中位数，结果里会写明去掉了几次。

**Steadier Compare seeks**: six jumps per side (12 in all). A jump more than 2.5 times the median of its side is treated as a stall and left out of that median; the result says how many were left out.

**预取分片上限降到 2 MB**：实际报告里，最大的预取分片会让之后的请求等得最久，所以上限从 4 MB 降到 2 MB。自动增加线程仍然默认关闭：真实流量上还没有开着它测过，没有证据表明它会更快。

**Prefetch pieces capped at 2 MB**: in the real reports the largest prefetch pieces made the next request wait longest, so the cap drops from 4 MB to 2 MB. Automatic threads stay off by default: they have not been measured on real traffic, so there is no evidence yet that they would be faster.

开发者报告的主机列表里新增每台主机的首字节时间（firstByteMs）。

The developer report's host list now includes each host's first byte time (firstByteMs).

## 1.9.5 (2026-11-30)

**提前下载的字节范围修正**：提前下载的终点由播放位置和码率算出，这两个数都带小数，导致部分请求的 Range 变成了“bytes=204690048.75-...”这样的非整数。严格的服务器（比如部分 cosov 节点）会直接拒绝，浏览器报成 CORS 错误；另一些服务器会自己取整，返回的范围对不上，报“bad Content-Range”；而且这种请求每次都要先发预检请求。现在所有范围都是整数字节。这个问题从“预缓冲时长”加入时就存在。

**Prefetch byte ranges fixed**: the end of the prefetch window comes from the playback position and the bit rate, both fractional, so some requests asked for ranges like "bytes=204690048.75-...". Strict servers (such as some cosov nodes) refused them, which the browser reported as a CORS error; others rounded on their own and sent a range that did not match ("bad Content-Range"); and every such request needed a preflight first. All ranges are whole bytes now. The problem had been there since "Buffer ahead" was added.

## 1.9.4 (2026-11-30)

**网络卡住时让开**：短时间内有 3 台不同的主机都没有回应时，判断是网络本身出了问题，加速暂停一分钟，请求交还给播放器自己下载，不再一台接一台地重试。播放器正在等的请求，等主机回应的时间从 8 秒缩短到 3 秒；如果第一段数据拿不到，会立即改用播放器自己的请求。

**Stepping aside when the network is stuck**: when 3 different hosts give no answer within a short time, the network itself is taken to be the problem; acceleration steps aside for a minute and requests go back to the player instead of trying host after host. Requests the player is waiting for now wait 3 seconds for a host to answer instead of 8, and if their first piece cannot be had, the player's own request goes out at once.

**线路记忆不再记住一时的故障**：线路记忆只保存成功下载时测到的速度，以及 403、数据范围不对这类确定的错误，不再保存超时和被失败减半的速度。一次短暂的网络卡顿不会再影响之后打开的页面。

**Host memory no longer keeps a passing failure**: it now stores only speeds measured on downloads that worked, and definite errors such as a 403 or a wrong range, not timeouts or speeds halved by failures. A brief network stall no longer carries over to pages opened later.

## 1.9.3 (2026-11-30)

**旧标签页提示**：扩展更新或重新加载以后，已经打开的页面还在运行旧版本的引擎。面板顶部现在会提示“Biliweaver 已更新，这个页面还在运行旧版本”，并提供刷新按钮。

**Old tab notice**: after the extension is updated or reloaded, pages that were already open keep running the old engine. The top of the panel now says "Biliweaver was updated; this page still runs the old version" and offers a Reload button.

**报告里写明出错原因**：开发者工具的耗时报告里，每台主机都带上最后一次出错的原因，另外附上最近 30 条错误（只有主机名和简短原因）。超时也分成了“8 秒内没有回应”和“下载太慢”两种。

**Error reasons in the report**: the developer timing report now gives each host's most recent error reason and the last 30 errors (host names and short reasons only). Timeouts are now told apart as "no answer in 8 s" and "too slow".

## 1.9.2 (2026-11-30)

**慢过一次的线路会被重新测速**：以前一台主机一旦被记成很慢（失败过几次，或者“记住线路速度”里存着旧的低分），引擎就再也不会选它，也就没机会发现它已经变快了。现在大约每 8 个提前下载的分片里，会有一个派给超过一分钟没测过、或者分数只来自记忆的主机，优先测 B 站分配给播放器的那台。播放器正在等的请求不参与。开发者工具的报告里会标出这些分片。

**Hosts that were slow once are measured again**: before, once a host was scored as slow (after a few failures, or from an old low score kept by "Remember host speeds"), the engine never picked it again and could not notice that it had become fast. Now about one prefetch piece in eight goes to a host not measured for a minute or known only from memory, the host bilibili gave the player first. Requests the player is waiting for never do this. The developer report marks these pieces.

## 1.9.1 (2026-11-29)

**播放器自己的线路**：加速关闭时（包括对比拖动里关闭加速的跳转），开发者工具会记录播放器自己的视频请求用了哪台主机、是不是 PCDN、首字节多快、速度多少，只记主机名，不改变这些请求。

**The player's own hosts**: with acceleration off (including the off jumps of Compare seeks), the developer tools record which host the player's own video requests used, whether it is PCDN, how fast the first byte came and the speed. Only host names are kept, and the requests are never changed.

**对比拖动更详细**：结果里新增开和关两边的首字节时间，每次跳转的首字节，以及关闭加速时播放器用的线路和速度。加速较慢时显示“慢了”，不再显示小于 1 的“快了”。

**More detail in Compare seeks**: the result adds the first byte time on both sides, each jump's first byte, and the host and speed the player used without acceleration. When acceleration is slower it says "Slower by" instead of a "Faster by" below 1.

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
