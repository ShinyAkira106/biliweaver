// Biliweaver page module: the seek comparison, part of the developer tools.
//
// Jumps through the current video to places far enough apart that nothing there is loaded
// yet, half of the jumps with acceleration and half without, in the order on, off, off,
// on, ... so a network that slowly gets faster or slower favours neither side. Each jump
// is timed from setting the position to the video's "seeked" event. Acceleration is only
// switched off inside this page for the jumps that need it; the stored settings are never
// touched. When it is done the video goes back to where it was.
//
// Requested with a "biliweaver:compare" event ({ id }); progress comes as
// "biliweaver:compare-progress" ({ id, done, total }) and the end as
// "biliweaver:compare-result" ({ id, result }). All carry JSON text.
(function defineBiliweaverCompare(root) {
  "use strict";
  const bw = root.__biliweaver;
  if (!bw || bw.compare) return;
  const { native } = bw;
  const MAX_SEEKS = 8;
  const MIN_SEEKS = 4;
  const ORDER = ["on", "off", "off", "on", "on", "off", "off", "on"];
  const timing = { settleMs: 2000, timeoutMs: 15000 };

  const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
  const median = (values) => {
    const sorted = [...values].sort((a, b) => a - b);
    if (!sorted.length) return null;
    const middle = Math.floor(sorted.length / 2);
    return sorted.length % 2 ? sorted[middle] : Math.round((sorted[middle - 1] + sorted[middle]) / 2);
  };
  const buffered = (video, time) => {
    const ranges = video.buffered;
    for (let i = 0; i < (ranges?.length || 0); i += 1) if (ranges.start(i) <= time && ranges.end(i) >= time) return true;
    return false;
  };

  // Where to jump: evenly between 8% and 92% of the video, each far enough from the last
  // that neither the player's buffer nor Biliweaver's prefetch reaches it.
  function targets(duration) {
    const gap = Math.max(60, bw.settings.bufferSeconds) + 30;
    const from = duration * 0.08;
    const span = duration * 0.84;
    const count = Math.min(MAX_SEEKS, Math.floor(span / gap) + 1);
    if (count < MIN_SEEKS) return null;
    const even = count - (count % 2);
    const step = span / (even - 1);
    return Array.from({ length: even }, (_, i) => Math.round(from + i * step));
  }

  function seekOnce(video, position) {
    return new Promise((resolve) => {
      const began = native.now();
      let timer = null;
      const done = (ok) => {
        clearTimeout(timer);
        video.removeEventListener("seeked", onSeeked);
        resolve(ok ? Math.round(native.now() - began) : null);
      };
      const onSeeked = () => done(true);
      video.addEventListener("seeked", onSeeked);
      timer = setTimeout(() => done(false), timing.timeoutMs);
      video.currentTime = position;
    });
  }

  // What went out during the jump in progress: the player's own requests (off) or
  // Biliweaver's answers (on), so each jump can say how soon its first bytes came.
  let current = null;
  const natives = [];

  async function run(onProgress) {
    natives.length = 0;
    const video = bw.media.video();
    const duration = Number(video?.duration);
    if (!video || !Number.isFinite(duration) || duration <= 0) return { ok: false, reason: "noVideo" };
    if (!bw.settings.enabled) return { ok: false, reason: "disabled" };
    if (bw.guard.paused()) return { ok: false, reason: "paused" };
    const places = targets(duration);
    if (!places) return { ok: false, reason: "tooShort", minutes: Math.ceil((Math.max(60, bw.settings.bufferSeconds) + 30) * (MIN_SEEKS - 1) / 0.84 / 60) };
    const original = video.currentTime;
    const seeks = [];
    try {
      for (let i = 0; i < places.length; i += 1) {
        const mode = ORDER[i];
        let position = places[i];
        // Something the player kept from before is no test; move on a little.
        for (let tries = 0; tries < 3 && buffered(video, position); tries += 1) position = Math.min(duration - 5, position + 37);
        bw.compareOff = mode === "off";
        current = { mode, began: Date.now(), firstByteMs: null, host: "" };
        const ms = await seekOnce(video, position);
        seeks.push({ mode, position, ms, firstByteMs: current.firstByteMs, host: current.host });
        current = null;
        onProgress(i + 1, places.length);
        if (ms === null) break;
        await sleep(timing.settleMs);
      }
    } finally {
      current = null;
      bw.compareOff = false;
      try { video.currentTime = original; } catch (_error) {}
    }
    const timed = (mode) => seeks.filter((seek) => seek.mode === mode && seek.ms !== null).map((seek) => seek.ms);
    const on = timed("on");
    const off = timed("off");
    if (seeks.some((seek) => seek.ms === null)) return { ok: false, reason: "timeout", at: Date.now(), seeks };
    const onMs = median(on);
    const offMs = median(off);
    return {
      ok: true,
      at: Date.now(),
      on: { count: on.length, p50: onMs, max: Math.max(...on) },
      off: { count: off.length, p50: offMs, max: Math.max(...off) },
      faster: onMs > 0 ? Math.round((offMs / onMs) * 10) / 10 : null,
      firstByte: {
        on: median(seeks.filter((seek) => seek.mode === "on" && seek.firstByteMs !== null).map((seek) => seek.firstByteMs)),
        off: median(seeks.filter((seek) => seek.mode === "off" && seek.firstByteMs !== null).map((seek) => seek.firstByteMs))
      },
      // Where the player's own requests went during the jumps without acceleration.
      nativeHosts: bw.timing.hostSummary(natives),
      seeks
    };
  }

  let running = null;
  bw.compare = {
    timing,
    last: null,
    get running() { return running !== null; },
    targets,
    noteNative(sample) {
      if (!running) return;
      natives.push(sample);
      if (current?.mode === "off" && current.firstByteMs === null) Object.assign(current, { firstByteMs: sample.firstByteMs, host: sample.host });
    },
    noteEngine(sample) {
      if (current?.mode === "on" && current.firstByteMs === null && !sample.fromCache) current.firstByteMs = sample.firstByteMs;
    },
    start(onProgress = () => {}) {
      if (!running) {
        running = run(onProgress)
          .catch((error) => ({ ok: false, reason: "error", message: String(error?.message || error).slice(0, 160) }))
          .then((result) => { bw.compare.last = result; return result; })
          .finally(() => { running = null; });
      }
      return running;
    }
  };

  root.document?.addEventListener("biliweaver:compare", (event) => {
    let id = "";
    try { id = String(JSON.parse(event.detail).id || ""); } catch (_error) { return; }
    const send = (type, detail) => root.document.dispatchEvent(new CustomEvent(type, { detail: JSON.stringify({ id, ...detail }) }));
    bw.compare.start((done, total) => send("biliweaver:compare-progress", { done, total })).then((result) => send("biliweaver:compare-result", { result }));
  });
})(globalThis);
