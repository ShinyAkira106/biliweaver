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
  const MAX_SEEKS = 12;
  const MIN_SEEKS = 4;
  // Six jumps with acceleration and six without, in blocks, so a slow drift favours neither side.
  const ORDER = ["on", "off", "off", "on", "on", "off", "off", "on", "on", "off", "off", "on"];
  const timing = { settleMs: 2000, timeoutMs: 15000 };
  // The first bytes of a jump that came back this fast (ms) did not cross the network: the
  // browser's HTTP cache held them (a video watched before), which tests nothing.
  const CACHE_HIT_MS = 20;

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

  // A jump more than 2.5 times the median of its side is a stall, not the seek itself: it
  // is left out of that side, and the result says how many were left out. Needs at least
  // four jumps on a side, and never leaves fewer than three.
  const OUTLIER_FACTOR = 2.5;
  function trim(values) {
    if (values.length < 4) return { kept: values, dropped: 0 };
    const middle = median(values);
    const kept = values.filter((value) => value <= middle * OUTLIER_FACTOR);
    if (kept.length < 3) return { kept: values, dropped: 0 };
    return { kept, dropped: values.length - kept.length };
  }
  // The numbers for a finished run, from its jumps alone (also used by the tests).
  function summarize(seeks) {
    // A jump that landed on data the player already held tests nothing: left out.
    const timed = (mode) => seeks.filter((seek) => seek.mode === mode && seek.ms !== null && !seek.warm).map((seek) => seek.ms);
    const onAll = trim(timed("on"));
    const offAll = trim(timed("off"));
    const onMs = median(onAll.kept);
    const offMs = median(offAll.kept);
    const firstByte = (mode) => median(seeks.filter((seek) => seek.mode === mode && seek.firstByteMs !== null && !seek.warm).map((seek) => seek.firstByteMs));
    const warm = seeks.filter((seek) => seek.warm).length;
    if (!onAll.kept.length || !offAll.kept.length) return { ok: false, reason: "warm", warm };
    return {
      ok: true,
      warm,
      on: { count: onAll.kept.length, p50: onMs, max: Math.max(...onAll.kept), dropped: onAll.dropped },
      off: { count: offAll.kept.length, p50: offMs, max: Math.max(...offAll.kept), dropped: offAll.dropped },
      faster: onMs > 0 ? Math.round((offMs / onMs) * 10) / 10 : null,
      firstByte: { on: firstByte("on"), off: firstByte("off") }
    };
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
        const warm = buffered(video, position);
        bw.compareOff = mode === "off";
        current = { mode, began: Date.now(), firstByteMs: null, host: "" };
        const ms = await seekOnce(video, position);
        const record = { mode, position, ms, warm, firstByteMs: null, host: "" };
        seeks.push(record);
        onProgress(i + 1, places.length);
        // The jump's requests may still be on their way when the video reports "seeked", so
        // what they showed is read after the pause. Warm: the player already held the place,
        // the browser's HTTP cache answered at once, or Biliweaver's own piece cache did.
        if (ms !== null) await sleep(timing.settleMs);
        record.firstByteMs = current.firstByteMs;
        record.host = current.host;
        // (Only when nothing at all went to the network: a stray answer from the piece cache, say for the sound, does not count.)
        if ((current.cached && current.firstByteMs === null) || (current.firstByteMs !== null && current.firstByteMs <= CACHE_HIT_MS)) record.warm = true;
        current = null;
        if (ms === null) break;
      }
    } finally {
      current = null;
      bw.compareOff = false;
      try { video.currentTime = original; } catch (_error) {}
    }
    if (seeks.some((seek) => seek.ms === null)) return { ok: false, reason: "timeout", at: Date.now(), seeks };
    return {
      ...summarize(seeks),
      at: Date.now(),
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
    summarize,
    noteNative(sample) {
      if (!running) return;
      natives.push(sample);
      if (current?.mode === "off" && current.firstByteMs === null) Object.assign(current, { firstByteMs: sample.firstByteMs, host: sample.host });
    },
    noteEngine(sample) {
      if (current?.mode !== "on") return;
      if (sample.fromCache) current.cached = true;
      else if (current.firstByteMs === null) current.firstByteMs = sample.firstByteMs;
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
