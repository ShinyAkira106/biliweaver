// Automatic check of Biliweaver in the Ardia browser, on the fixed test video.
//
// Run it through the wrapper, which passes in the version the repository expects:
//
//   scripts/ardia-check.sh
//
// or by hand (the version check is then skipped):
//
//   ardia browse script scripts/ardia-compare.js --timeout 600s --out report.json
//
// What it does: finds the test video tab (or opens it in a tab of its own and closes it again),
// waits until Biliweaver is ready, reads the installed version, and then runs
//   1. the seek comparison (acceleration on and off),
//   2. a keep played data check: watch a stretch, jump far away, jump back to it, and see
//      whether the answers come from the cache instead of a new download,
//   3. a resume check: how many connections were cut mid body and how many pieces were
//      resumed instead of failing.
// Live replay clip pages only open on real replay links, so that part is not tested here.
// Settings are never changed; the video's mute, play state and position are put back, and
// a tab the script opened is closed.
//
// The result is { summary, raw }: a short summary with one line of text (pass, warn or
// fail), and the full timing report.
const VIDEO_ID = typeof TEST_VIDEO_ID === "string" && /^BV\w+$/.test(TEST_VIDEO_ID) ? TEST_VIDEO_ID : "BV1TtHCzzEYR";
const VIDEO = `https://www.bilibili.com/video/${VIDEO_ID}/`;
const EXPECTED = typeof EXPECTED_VERSION === "string" ? EXPECTED_VERSION : null;

let ownTab = null;
let url = "";
try { url = await page.url(); } catch (_error) { url = ""; }
if (!url.includes(VIDEO_ID)) {
  await browse("open", VIDEO);
  const list = (await browse("tab", "list")).text || "";
  ownTab = (list.match(/→\s*\[(t\d+)\]/) || [])[1] || null;
}

// Wait for the page, the video and Biliweaver.
let ready = null;
for (let i = 0; i < 45 && !ready?.ok; i += 1) {
  ready = await page.evaluate(() => {
    const video = document.querySelector("video");
    const bw = window.__biliweaver;
    return { ok: !!(bw && video && video.readyState >= 2 && Number.isFinite(video.duration) && video.duration > 600) };
  }).catch(() => ({ ok: false }));
  if (!ready.ok) await sleep(1000);
}
if (!ready?.ok) {
  if (ownTab) await browse("tab", "close", ownTab).catch(() => {});
  const line = "FAIL: Biliweaver or the test video did not become ready in 45 s (is the extension on, and the page reachable?)";
  log(line);
  return { summary: { verdict: "fail", line }, raw: null };
}

// One page.evaluate call may take 60 s at most, so the work is split into short steps that
// share small helpers kept on window.__bwAuto (removed again at the end).
await page.evaluate(() => {
  const video = document.querySelector("video");
  const asked = (request, answer, detail = {}) => new Promise((resolve) => {
    const id = `${request}-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
    const onAnswer = (event) => {
      let data = {};
      try { data = JSON.parse(event.detail); } catch (_error) { return; }
      if (data.id !== id) return;
      document.removeEventListener(answer, onAnswer);
      resolve(data);
    };
    document.addEventListener(answer, onAnswer);
    document.dispatchEvent(new CustomEvent(request, { detail: JSON.stringify({ id, ...detail }) }));
  });
  window.__bwAuto = {
    asked,
    sleep: (ms) => new Promise((resolve) => setTimeout(resolve, ms)),
    report: async () => (await asked("biliweaver:timing-report", "biliweaver:timing-report-result")).report,
    buffered: (time) => {
      for (let i = 0; i < video.buffered.length; i += 1) if (video.buffered.start(i) <= time && video.buffered.end(i) >= time) return true;
      return false;
    },
    seek: (time) => new Promise((resolve) => {
      const began = performance.now();
      const timer = setTimeout(() => { video.removeEventListener("seeked", onSeeked); resolve(null); }, 20000);
      const onSeeked = () => { clearTimeout(timer); resolve(Math.round(performance.now() - began)); };
      video.addEventListener("seeked", onSeeked, { once: true });
      video.currentTime = time;
    }),
    start: { muted: video.muted, paused: video.paused, time: video.currentTime },
    compare: null
  };
});

const result = await page.evaluate((expected) => {
  const bw = window.__biliweaver;
  const video = document.querySelector("video");
  const installed = bw.version || null;
  video.muted = true;
  if (video.paused) video.play().catch(() => {});
  document.dispatchEvent(new CustomEvent("biliweaver:timing-reset", { detail: "{}" }));
  // The comparison takes longer than one call may, so it runs on in the page and is polled.
  if (bw.compare) {
    window.__bwAuto.compare = { done: false, result: null };
    window.__bwAuto.asked("biliweaver:compare", "biliweaver:compare-result").then((answer) => {
      window.__bwAuto.compare = { done: true, result: answer.result };
    });
  }
  return {
    version: { installed, expected, status: !expected ? "unchecked" : installed === expected ? "ok" : "mismatch" },
    hasCompare: !!bw.compare,
    keepSetting: "keepPlayed" in bw.settings ? !!bw.settings.keepPlayed : null
  };
}, EXPECTED);

// An earlier run may have left the engine in its automatic pause; give it up to 90 s to end.
let waitedForPause = 0;
while (waitedForPause < 90) {
  const paused = await page.evaluate(() => window.__biliweaver.guard.paused()).catch(() => false);
  if (!paused) break;
  await sleep(3000);
  waitedForPause += 3;
}

// 1. Seek comparison.
let compare = { skipped: "this version has no seek comparison" };
if (result.hasCompare) {
  compare = { ok: false, reason: "no answer in 4 minutes" };
  for (let i = 0; i < 80; i += 1) {
    const state = await page.evaluate(() => window.__bwAuto.compare);
    if (state?.done) { compare = state.result; break; }
    await sleep(3000);
  }
}

// 2. Keep played data: watch a stretch, jump far away, jump back into it.
let keepPlayed;
if (result.keepSetting === null) {
  keepPlayed = { status: "skipped", reason: "this version has no keep played data setting" };
} else if (!result.keepSetting) {
  keepPlayed = { status: "skipped", reason: "keep played data is switched off in the settings" };
} else {
  const watch = await page.evaluate(async () => {
    const { seek, sleep } = window.__bwAuto;
    const video = document.querySelector("video");
    const place = Math.floor(video.duration * 0.5);
    await seek(place);
    if (video.paused) await video.play().catch(() => {});
    const began = Date.now();
    while (Date.now() - began < 30000 && video.currentTime < place + 15) await sleep(500);
    return { place, watched: Math.round((video.currentTime - place) * 10) / 10 };
  });
  if (watch.watched < 8) {
    keepPlayed = { status: "warn", reason: `the video played only ${watch.watched} s of the 15 s needed`, watched: watch.watched };
  } else {
    keepPlayed = await page.evaluate(async (watch) => {
      const { seek, sleep, buffered, report } = window.__bwAuto;
      const video = document.querySelector("video");
      await seek(watch.place + 600);
      await sleep(3000);
      const target = [1, 2, 3, 4, 6].map((k) => watch.place + k).find((time) => !buffered(time));
      if (target === undefined) return { status: "warn", watched: watch.watched, reason: "the player still holds the watched stretch itself, so the cache cannot be told apart" };
      const mark = Date.now();
      const ms = await seek(target);
      await sleep(2500);
      const rep = await report();
      const after = (rep.recent?.request || []).filter((item) => Date.parse(item.at) >= mark - 100);
      const cached = after.filter((item) => item.fromCache).length;
      const fetched = after.length - cached;
      return {
        status: !after.length ? "warn" : fetched === 0 ? "pass" : cached > 0 ? "warn" : "fail",
        watched: watch.watched, seekMs: ms, requests: after.length, fromCache: cached, downloaded: fetched,
        reason: !after.length ? "the engine saw no request for the backward jump"
          : fetched === 0 ? "every answer came from the cache"
          : cached > 0 ? "some answers came from the cache, some were downloaded again" : "the watched data was downloaded again"
      };
    }, watch);
  }
}

// 3. The full report (for the resume check and the host errors), then put everything back.
const raw = await page.evaluate(async () => {
  const bw = window.__biliweaver;
  const video = document.querySelector("video");
  const auto = window.__bwAuto;
  const full = await auto.report();
  try { video.currentTime = auto.start.time; } catch (_error) {}
  video.muted = auto.start.muted;
  if (auto.start.paused) video.pause();
  bw.compareOff = false;
  delete window.__bwAuto;
  return full;
});

if (ownTab) await browse("tab", "close", ownTab).catch(() => {});

// The numbers and the verdict.
const report = raw || {};
const errors = report.errors || [];
const cuts = errors.filter((item) => /body ended after/.test(item.message || "")).length;
const counters = report.counters || {};
const resumed = counters.resumedPieces || 0;
const hosts = (report.hosts || []).map((host) => ({ host: host.host, requests: host.requests, errors: host.errors, lastError: host.lastError || "" }));
const hostErrors = hosts.reduce((sum, host) => sum + (host.errors || 0), 0);
const resume = {
  status: counters.fallbacks > 0 ? "warn" : cuts === 0 ? "pass" : resumed > 0 ? "pass" : "warn",
  cutConnections: cuts,
  resumedPieces: resumed,
  fallbacks: counters.fallbacks || 0,
  note: cuts === 0 ? "no connection was cut during this run, so resuming was not exercised"
    : resumed > 0 ? "cut connections were resumed from where they stopped" : "connections were cut but nothing was resumed"
};
const compareStatus = compare.skipped ? "skipped" : !compare.ok ? (compare.reason === "paused" ? "warn" : "fail") : compare.faster !== null && compare.faster < 0.9 ? "warn" : "pass";
const paused = !!report.protection?.paused;
const parts = [
  `version ${result.version.installed || "unknown"}${result.version.status === "mismatch" ? ` (repository expects ${result.version.expected})` : ""}`,
  compare.ok ? `seeks ${compare.on.p50} ms on, ${compare.off.p50} ms off, ${compare.faster}x` : `seeks ${compare.skipped || compare.reason || "failed"}`,
  `keep played ${keepPlayed.status}`,
  `cut ${cuts}, resumed ${resumed}`,
  `host errors ${hostErrors}`
];
const statuses = [compareStatus, keepPlayed.status, resume.status];
const verdict = statuses.includes("fail") || !report.version ? "fail"
  : statuses.includes("warn") || result.version.status === "mismatch" || paused || hostErrors > 0 ? "warn" : "pass";
const summary = {
  verdict,
  line: `${verdict.toUpperCase()}: ${parts.join("; ")}`,
  version: result.version,
  compare: compare.ok
    ? { status: compareStatus, onP50: compare.on.p50, offP50: compare.off.p50, faster: compare.faster, jumpsPerSide: compare.on.count, firstByte: compare.firstByte }
    : { status: compareStatus, reason: compare.skipped || compare.reason || "failed" },
  keepPlayed: keepPlayed,
  resume,
  hostErrors: { total: hostErrors, hosts },
  protectionPaused: paused,
  waitedForPauseSeconds: waitedForPause,
  liveReplay: { status: "skipped", reason: "replay clip pages only exist on real replay links, so this needs a person on a replay page" }
};
log(summary.line);
return { summary, raw };
