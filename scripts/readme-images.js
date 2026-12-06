// Renders the README pictures that share the "How it works" look: in-player.png,
// settings-examples.png, dev-tools.png and install.png in docs/images. Laid out in HTML and
// captured with Playwright. in-player.png reuses the screenshots made by scripts/screenshots.js,
// so run that first when the interface changed. Host names and numbers are made up.
//   node scripts/readme-images.js
"use strict";
const path = require("node:path");
const fs = require("node:fs");
const { chromium } = require("playwright");

const root = path.resolve(__dirname, "..");
const images = path.join(root, "docs", "images");
const data = (name) => `data:image/png;base64,${fs.readFileSync(path.join(images, name)).toString("base64")}`;

const weave = /const ICON = `([\s\S]*?)`;/.exec(fs.readFileSync(path.join(root, "content", "player-button.js"), "utf8"))[1].replace(/class="bw-weft"[^>]*?pathLength="1" /g, "").replace('width="22" height="22"', 'width="24" height="24"');
const ico = (d) => `<svg viewBox="0 0 22 22" width="22" height="22">${d}</svg>`;
const BAR = [
  '<path d="M3.5 8.5h3.5l5-4v13l-5-4H3.5z" fill="currentColor"/><path d="M15 8a4 4 0 0 1 0 6" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/>',
  '<circle cx="11" cy="11" r="6.5" fill="none" stroke="currentColor" stroke-width="3" stroke-dasharray="3.2 1.9"/><circle cx="11" cy="11" r="2.4" fill="currentColor"/>',
  '<rect x="3" y="5" width="16" height="12" rx="2" fill="none" stroke="currentColor" stroke-width="1.8"/><rect x="11" y="11" width="6" height="4.5" rx="1" fill="currentColor"/>',
  '<path d="M4 8V4h4M14 4h4v4M18 14v4h-4M8 18H4v-4" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"/>'
];
const mockPlayer = `<div style="position:absolute;left:26px;right:26px;top:26px;bottom:26px;border-radius:16px;overflow:hidden;background:radial-gradient(70% 90% at 70% 10%,#3a5870,transparent 70%),radial-gradient(60% 80% at 10% 90%,#5a4458,transparent 70%),#171a20;box-shadow:0 18px 40px rgba(0,0,0,.18)">
  <div style="position:absolute;left:18px;top:18px;padding:7px 12px;border-radius:999px;background:#fff;font-size:12.5px;font-weight:600;box-shadow:0 6px 18px rgba(0,0,0,.18)">Biliweaver <span style="color:#2f8f7b">ON</span></div>
  <div style="position:absolute;left:18px;right:18px;bottom:76px;height:3px;border-radius:2px;background:rgba(255,255,255,.22)"><b style="position:absolute;left:0;top:0;bottom:0;width:30%;border-radius:2px;background:#00aeec"></b></div>
  <div style="position:absolute;right:18px;bottom:30px;display:flex;gap:20px;align-items:center;color:rgba(255,255,255,.9)">${ico(BAR[0])}<span style="position:relative;color:#fff;display:flex"><i style="position:absolute;inset:-9px;border-radius:50%;border:2px solid rgba(95,191,168,.9);box-shadow:0 0 0 6px rgba(95,191,168,.18)"></i>${weave}</span>${ico(BAR[1])}${ico(BAR[2])}${ico(BAR[3])}</div>
</div>`;
const CSS = `
:root{--ink:#111315;--muted:#6e7378;--soft:#9aa0a6;--line:#ececec;--teal:#5fbfa8;--deep:#2f8f7b;--cream:#f2e3c6;--sand:#e7cf9f;--blue:#9db7e0}
*{box-sizing:border-box}
html,body{margin:0;background:#fff}
body{width:1200px;padding:56px 64px 60px;font-family:Inter,"Noto Sans CJK SC",sans-serif;color:var(--ink);-webkit-font-smoothing:antialiased}
[lang=ja]{font-family:Inter,"Noto Sans CJK JP",sans-serif}
[lang=zh-CN]{font-family:Inter,"Noto Sans CJK SC",sans-serif}
h1{margin:0;font-size:42px;letter-spacing:-.02em;font-weight:700;line-height:1.1}
h1 small{font-size:22px;font-weight:600;color:var(--soft);letter-spacing:0;margin-left:14px}
.lead{margin:18px 0 0;max-width:900px;font-size:17px;line-height:1.55;color:#4a4f54}
.lead span{display:block;font-size:14.5px;color:var(--muted);line-height:1.6}
.cards{display:grid;gap:18px;margin-top:44px}
.c3{grid-template-columns:repeat(3,1fr)}.c2{grid-template-columns:repeat(2,1fr)}
.card{border:1px solid var(--line);border-radius:30px;overflow:hidden;display:flex;flex-direction:column;background:#fff}
.top{padding:24px 26px 20px;border-bottom:1px solid var(--line);min-height:206px}
.num{display:grid;place-items:center;width:26px;height:26px;border:1px solid #e3e3e3;border-radius:50%;font-size:12.5px;font-weight:600;color:#5b6065}
.title{margin:20px 0 0;font-size:22px;font-weight:700;letter-spacing:-.01em}
.alt{margin-top:4px;font-size:14px;font-weight:600;color:#3f4448}
.alt i{font-style:normal;color:var(--soft);font-weight:500;margin:0 6px}
.desc{margin-top:12px;font-size:14px;line-height:1.5;color:var(--muted)}
.desc span{display:block;font-size:12.5px;line-height:1.55;color:var(--soft)}
.art{position:relative;background:linear-gradient(#fafafa,#f4f5f5);overflow:hidden;flex:1;padding:22px}
.shot{display:block;width:100%;border-radius:14px;box-shadow:0 14px 34px rgba(0,0,0,.16)}
.pane{background:#fff;border:1px solid #e6e6e6;border-radius:16px;box-shadow:0 4px 10px rgba(0,0,0,.04)}
.row{display:flex;align-items:center;justify-content:space-between;gap:10px;padding:11px 14px;border-bottom:1px solid #f0f0f0;font-size:13px;font-weight:600;color:#3f4448}
.row:last-child{border-bottom:0}
.row small{display:block;font-weight:500;color:var(--soft);font-size:10.5px;margin-top:1px;white-space:nowrap}
.row>div{min-width:0}
.val{padding:4px 11px;border-radius:999px;background:#f2f2f2;font-size:12px;font-weight:700;white-space:nowrap}
.val.g{background:#dff1ec;color:var(--deep)}
.sw{width:34px;height:20px;border-radius:999px;background:#d7d9db;position:relative;flex:none}
.sw::after{content:"";position:absolute;top:2px;left:2px;width:16px;height:16px;border-radius:50%;background:#fff;box-shadow:0 1px 3px rgba(0,0,0,.25)}
.sw.on{background:var(--teal)}.sw.on::after{left:16px}
.chips{display:flex;gap:8px;flex-wrap:wrap}
.chip{padding:8px 12px;border-radius:12px;background:#fff;border:1px solid #e6e6e6;font-size:12px;color:var(--muted);box-shadow:0 4px 10px rgba(0,0,0,.04)}
.chip b{display:block;font-size:17px;color:var(--deep);letter-spacing:-.01em}
.foot{margin-top:34px;display:flex;justify-content:center}
.pillrow{display:flex;align-items:center;gap:8px;font-size:15px;color:var(--soft)}
.pill{padding:8px 14px;border-radius:999px;background:#f2f2f2;color:var(--ink);font-weight:600;font-size:14px}
.pill small{font-weight:500;color:var(--muted);margin-left:4px;font-size:12.5px}
.mono{font-family:"SF Mono",Menlo,monospace}
`;

const head = (en, zh, ja, lead, leadZh, leadJa) => `<h1>${en} <small lang="zh-CN">${zh}</small><small lang="ja">${ja}</small></h1>
<p class="lead">${lead}<span lang="zh-CN">${leadZh}</span><span lang="ja">${leadJa}</span></p>`;
const top = (n, en, zh, ja, d, dz, dj) => `<div class="top"><div class="num">${n}</div><div class="title">${en}</div>
<div class="alt"><span lang="zh-CN">${zh}</span><i>·</i><span lang="ja">${ja}</span></div>
<div class="desc">${d}<span lang="zh-CN">${dz}</span><span lang="ja">${dj}</span></div></div>`;
const page = (body) => `<!doctype html><html><head><meta charset="utf-8"><style>${CSS}</style></head><body>${body}</body></html>`;
const row = (en, zh, ja, value, cls = "") => `<div class="row"><div>${en}<small><span lang="zh-CN">${zh}</span> · <span lang="ja">${ja}</span></small></div>${value === true ? '<span class="sw on"></span>' : value === false ? '<span class="sw"></span>' : `<span class="val ${cls}">${value}</span>`}</div>`;

// 1. In the player: the button, the panel, the self test (real interface screenshots).
const inPlayer = page(`
${head("In the player.", "播放器里", "プレーヤーの中",
  "A weave button sits next to the settings gear. One click opens speed, threads, hosts and the route self test.",
  "设置按钮旁边多了一个编织按钮，点开就能看到速度、线程、线路，还能做线路自检。",
  "設定ボタンの隣にボタンが加わります。押すと、速度、スレッド、ホスト、ルートの自己診断が開きます。")}
<div class="cards c3">
  <section class="card">${top(1, "The button", "按钮", "ボタン", "It matches the size and spacing of the native buttons beside it.", "尺寸和间距与旁边的原生按钮一致。", "隣のボタンと同じ大きさ、間隔にそろえます。")}
    <div class="art" style="min-height:300px">${mockPlayer}</div></section>
  <section class="card">${top(2, "The panel", "面板", "パネル", "Live speed, threads, the hosts in use and a one minute chart.", "实时速度、线程、正在使用的线路和 1 分钟曲线。", "リアルタイムの速度、スレッド、使用中のホスト、1 分間のグラフ。")}
    <div class="art" style="padding:0"><img src="${data("player-panel.png")}" style="width:100%;display:block"></div></section>
  <section class="card">${top(3, "Route self test", "线路自检", "ルートの自己診断", "Asks each candidate host for a small piece and ranks them.", "向每条候选线路要一小段数据，并排出优先级。", "各候補ホストに小さなデータを要求し、順位付けします。")}
    <div class="art" style="padding:0"><img src="${data("player-selftest.png")}" style="position:absolute;inset:0;width:100%;height:100%;object-fit:cover;object-position:right bottom"></div></section>
</div>
<div class="foot"><div class="pillrow">Example data<span class="pill">example.* hosts<small lang="zh-CN">示例线路</small><small lang="ja">例のホスト</small></span></div></div>`);

// 2. Common settings.
const settings = page(`
${head("Common settings.", "常用设置", "よく使う設定",
  "The defaults suit most people. These are the few worth knowing, all under the toolbar icon.",
  "默认值适合大多数人，下面几项最常用，都在工具栏图标里。",
  "既定値のままで多くの場合は十分です。よく使うのは次の数項目で、すべてツールバーのアイコンから開けます。")}
<div class="cards c3">
  <section class="card">${top(1, "Speed", "速度", "速度", "More threads load faster and use more bandwidth.", "线程越多越快，也越占带宽。", "スレッドが多いほど速く、帯域も使います。")}
    <div class="art"><div class="pane">
      ${row("Parallel threads", "并发线程", "同時スレッド数", "8", "g")}
      ${row("Buffer ahead", "预缓冲时长", "先読みの長さ", "45 s", "g")}
      ${row("Accelerate audio", "音频加速", "音声も高速化", true)}
      ${row("Keep played data", "保留看过的部分", "再生済みを保持", true)}
    </div></div></section>
  <section class="card">${top(2, "Routes", "线路", "ルート", "Choose where pieces come from. Slow home nodes are skipped.", "选择分片从哪里来，会避开慢的家用节点。", "分割の取得元を選びます。遅い家庭用ノードは避けます。")}
    <div class="art"><div class="pane">
      ${row("CDN route", "CDN 线路", "CDN ルート", "Auto", "g")}
      ${row("Avoid PCDN nodes", "避开 PCDN 节点", "PCDN ノードを避ける", true)}
      ${row("Prefer HLS for live", "直播优先 HLS", "ライブで HLS を優先", true)}
      ${row("Race live hosts", "直播多线路竞速", "ライブを複数ホストで競争", true)}
    </div></div></section>
  <section class="card">${top(3, "Experimental", "实验性", "実験的", "Off by default. Try them when playback needs more headroom.", "默认关闭，需要更多余量时再试。", "既定ではオフです。余裕が欲しいときに試してください。")}
    <div class="art"><div class="pane">
      ${row("Second buffer", "二级缓冲", "二次バッファ", false)}
      ${row("Add threads automatically", "自动增加线程", "スレッドを自動で増やす", false)}
      ${row("Turn off live P2P", "关闭直播 P2P", "ライブの P2P をオフ", false)}
      ${row("Developer tools", "开发者工具", "開発者ツール", false)}
    </div></div></section>
</div>
<div class="foot"><div class="pillrow">Also in<span class="pill">Popup<small lang="zh-CN">弹窗</small></span><span class="pill">Settings page<small lang="zh-CN">设置页</small><small lang="ja">設定画面</small></span></div></div>`);

// 3. Developer tools: Compare seeks and the route self test.
const hosts = [
  ["edge-sh-01.example-cdn.net", "bilibili", "38 ms", "9.8 MB/s", true], ["edge-bj-02.example-cdn.net", "bilibili", "45 ms", "8.1 MB/s", true],
  ["mirror-hz-1.example-mirror.net", "mainland", "52 ms", "7.4 MB/s", true], ["mirror-tokyo.example-overseas.net", "overseas", "212 ms", "2.1 MB/s", true],
  ["mirror-wh-4.example-mirror.net", "mainland", "timed out", "", false]
];
const devTools = page(`
${head("Check it yourself.", "自己验证", "自分で確かめる",
  "Two small tools show what acceleration does on your network, with no guesswork.",
  "两个小工具，直接看到加速在你的网络上的效果。",
  "2 つの小さなツールで、お使いの回線での効果をそのまま確認できます。")}
<div class="cards c2">
  <section class="card">${top(1, "Compare seeks", "对比拖动", "シークを比較", "Jumps 12 times, half with acceleration and half without, then shows the medians.", "跳 12 次，一半开加速、一半关，再给出中位数。", "12 回ジャンプし、半分は高速化あり、半分はなしで、中央値を表示します。")}
    <div class="art"><div class="pane" style="padding:18px 18px 14px">
      <div style="display:grid;grid-template-columns:1fr 1fr;gap:12px">
        <div class="chip" style="box-shadow:none"><b>0.9 s</b>Seeks with acceleration<br><span lang="zh-CN">开启加速的拖动</span></div>
        <div class="chip" style="box-shadow:none"><b style="color:#8a6d2f">2.8 s</b>Seeks without acceleration<br><span lang="zh-CN">关闭加速的拖动</span></div>
      </div>
      <div class="row" style="margin-top:8px;padding:12px 0">Faster by<span class="val g">3.1×</span></div>
      <div class="row" style="padding:12px 0">First byte: on / off<span class="val mono">0.21 / 0.64 s</span></div>
      <div class="row" style="padding:12px 0;border:0">Host used without acceleration<span class="val mono">edge-gz-03.example-cdn.net</span></div>
    </div></div></section>
  <section class="card">${top(2, "Route self test", "线路自检", "ルートの自己診断", "Lists which hosts work, with first byte latency and speed.", "列出哪些线路能用，以及首字节延迟和速度。", "利用できるホストと、初回応答の遅延、速度を一覧表示します。")}
    <div class="art"><div class="pane" style="padding:6px 0">
      <div class="row" style="border:0;padding-bottom:6px"><div>8 of 10 hosts work<small><span lang="zh-CN">8 / 10 条线路可用</span> · <span lang="ja">10 件中 8 件が利用可能</span></small></div><span class="val g">Test again</span></div>
      ${hosts.map(([host, source, latency, speed, ok]) => `<div class="row" style="font-weight:500;font-size:12px"><div class="mono">${host}<small>${source}</small></div><div style="text-align:right;white-space:nowrap">${ok ? `<span style="color:#6e7378">${latency}</span> <span class="val g" style="margin-left:6px">${speed}</span>` : `<span class="val" style="background:#f6e3e1;color:#b04a3f">${latency}</span>`}</div></div>`).join("")}
    </div></div></section>
</div>
<div class="foot"><div class="pillrow">Needs<span class="pill">Settings · Developer<small lang="zh-CN">设置 · 开发者</small><small lang="ja">設定 · 開発者</small></span></div></div>`);

// 4. Install steps.
const step = (cmd) => `<div class="pane" style="padding:14px 16px;font-size:13px;line-height:1.7">${cmd}</div>`;
const install = page(`
${head("Install.", "安装", "インストール",
  "Three steps in Chrome or Edge. Firefox loads the Firefox zip as a temporary add-on.",
  "Chrome 和 Edge 三步完成。Firefox 用对应的 zip 临时载入。",
  "Chrome と Edge は 3 ステップです。Firefox は Firefox 用 zip を一時的なアドオンとして読み込みます。")}
<div class="cards c3">
  <section class="card">${top(1, "Download", "下载", "ダウンロード", "Get biliweaver-v&lt;version&gt;.zip from Releases and unzip it into a folder you will keep.", "从 Releases 下载 zip，解压到一个固定的文件夹。", "Releases から zip をダウンロードし、残しておくフォルダに展開します。")}
    <div class="art" style="display:grid;align-content:center;gap:10px">
      ${step('<b>biliweaver-v&lt;version&gt;.zip</b><br><span style="color:var(--soft)">github.com/ShinyAkira106/biliweaver/releases</span>')}
      ${step('<span class="mono">biliweaver/</span><br><span class="mono" style="color:var(--soft)">&nbsp;&nbsp;manifest.json</span>')}</div></section>
  <section class="card">${top(2, "Developer mode", "开发者模式", "デベロッパー モード", "Open chrome://extensions and switch on Developer mode, top right.", "打开 chrome://extensions，打开右上角的开发者模式。", "chrome://extensions を開き、右上のデベロッパー モードをオンにします。")}
    <div class="art" style="display:grid;align-content:center">
      <div class="pane" style="padding:16px 12px;display:flex;justify-content:space-between;align-items:center;font-size:12px;font-weight:600;white-space:nowrap;gap:8px"><span class="mono" style="font-weight:500;font-size:11px">chrome://extensions</span><span style="display:flex;align-items:center;gap:8px;font-size:12.5px;color:var(--muted)">Developer mode <span class="sw on"></span></span></div></div></section>
  <section class="card">${top(3, "Load unpacked", "加载扩展", "読み込む", "Pick the folder that contains manifest.json. Chrome 116 or newer.", "选择里面有 manifest.json 的文件夹，需要 Chrome 116 以上。", "manifest.json のあるフォルダを選びます。Chrome 116 以降が必要です。")}
    <div class="art" style="display:grid;align-content:center;gap:10px">
      <div class="pane" style="padding:12px 16px;display:inline-block;justify-self:start;font-size:13px;font-weight:600;background:#0e0f10;color:#fff;border:0">Load unpacked</div>
      ${step('<span class="mono">Biliweaver</span> <span class="val g" style="margin-left:8px">On</span>')}</div></section>
</div>
<div class="foot"><div class="pillrow">Firefox<span class="pill">about:debugging<small lang="zh-CN">临时载入</small><small lang="ja">一時的に読み込み</small></span></div></div>`);

(async () => {
  const browser = await chromium.launch();
  const context = await browser.newContext({ viewport: { width: 1200, height: 400 }, deviceScaleFactor: 2 });
  for (const [name, html] of [["in-player", inPlayer], ["settings-examples", settings], ["dev-tools", devTools], ["install", install]]) {
    const tab = await context.newPage();
    await tab.setContent(html);
    await tab.evaluate(() => document.fonts.ready);
    const output = path.join(images, `${name}.png`);
    await tab.screenshot({ path: output, fullPage: true });
    console.log(output);
  }
  await browser.close();
})();
