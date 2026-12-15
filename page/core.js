// Biliweaver page engine, part 1: shared state that every other page module uses.
// Runs in the page's own JavaScript world (manifest "world": "MAIN") so it can wrap the
// fetch and XMLHttpRequest the bilibili player calls. It never touches chrome.* APIs; the
// content relay (content/relay.js) brings settings in and carries stats out through DOM
// events carrying JSON text.
(function defineBiliweaverCore(root) {
  "use strict";
  const NS = "__biliweaver";
  if (root[NS]) return;
  const Settings = root.BiliweaverSettings;
  if (!Settings) return;

  const bw = { version: "__BW_VERSION__" };
  Object.defineProperty(root, NS, { value: bw, configurable: false, enumerable: false, writable: false });

  // Keep the browser's own functions before anything wraps them.
  bw.native = Object.freeze({
    fetch: root.fetch.bind(root),
    XHR: root.XMLHttpRequest,
    open: root.XMLHttpRequest.prototype.open,
    send: root.XMLHttpRequest.prototype.send,
    setRequestHeader: root.XMLHttpRequest.prototype.setRequestHeader,
    abort: root.XMLHttpRequest.prototype.abort,
    Response: root.Response,
    Headers: root.Headers,
    now: () => (root.performance?.now ? root.performance.now() : Date.now())
  });

  // ---------------------------------------------------------------------------------
  // Settings. The relay mirrors the stored settings into this origin's localStorage, so a
  // page load after the first one has them synchronously, before the player starts.
  // ---------------------------------------------------------------------------------
  let readyResolve;
  bw.ready = new Promise((resolve) => { readyResolve = resolve; });
  bw.isReady = false;
  bw.settings = Settings.normalize(Settings.DEFAULTS);
  const settingsListeners = new Set();
  bw.onSettings = (listener) => settingsListeners.add(listener);

  function applySettings(next, final) {
    bw.settings = Settings.normalize(next);
    for (const listener of settingsListeners) {
      try { listener(bw.settings); } catch (error) { console.warn("[Biliweaver] settings listener", error); }
    }
    if (final && !bw.isReady) {
      bw.isReady = true;
      readyResolve(bw.settings);
    }
  }

  try {
    const cached = root.localStorage?.getItem(Settings.STORAGE_CACHE_KEY);
    if (cached) applySettings(JSON.parse(cached), true);
  } catch (_error) {
    // Storage blocked: wait for the relay instead.
  }

  root.document?.addEventListener("biliweaver:settings", (event) => {
    try { applySettings(JSON.parse(event.detail), true); } catch (_error) {}
  });
  // Without an answer the defaults apply, so a missing relay never stalls the player.
  setTimeout(() => { if (!bw.isReady) applySettings(bw.settings, true); }, 600);
  root.document?.dispatchEvent(new CustomEvent("biliweaver:hello"));

  // ---------------------------------------------------------------------------------
  // Small helpers.
  // ---------------------------------------------------------------------------------
  const util = {};
  bw.util = util;

  util.absoluteUrl = (value) => {
    try { return new URL(String(value), root.location?.href).href; } catch (_error) { return ""; }
  };

  // "bytes=100-199" → { start: 100, end: 199 }; "bytes=100-" → { start: 100, end: null }.
  // Multi-range or suffix requests are not handled and return null.
  util.parseRangeHeader = (value) => {
    const match = /^\s*bytes\s*=\s*(\d+)\s*-\s*(\d*)\s*$/i.exec(String(value || ""));
    if (!match) return null;
    const start = Number(match[1]);
    const end = match[2] === "" ? null : Number(match[2]);
    if (!Number.isSafeInteger(start) || (end !== null && (!Number.isSafeInteger(end) || end < start))) return null;
    return { start, end };
  };

  // "bytes 0-99/1000" → { start: 0, end: 99, total: 1000 }; total is null for "*".
  util.parseContentRange = (value) => {
    const match = /^\s*bytes\s+(\d+)-(\d+)\/(\d+|\*)\s*$/i.exec(String(value || ""));
    if (!match) return null;
    return { start: Number(match[1]), end: Number(match[2]), total: match[3] === "*" ? null : Number(match[3]) };
  };

  // Hosts that belong to the peer CDN (home routers and small edge boxes). They are often
  // much slower than the main store and may disappear in the middle of a file.
  // Signed video addresses carry deadline=<unix seconds>. Past it, every host answers 403,
  // and only bilibili's player can get a fresh address, so such a request is left to it.
  util.expired = (url, marginMs = 0) => {
    try {
      const deadline = Number(new URL(url).searchParams.get("deadline"));
      return Number.isFinite(deadline) && deadline > 1e9 && deadline * 1000 <= Date.now() + marginMs;
    } catch (_error) {
      return false;
    }
  };

  util.isPcdn = (url) => {
    try {
      const parsed = new URL(url);
      const host = parsed.hostname;
      if (/\.mcdn\.bilivideo\.(?:cn|com)$/i.test(host) || /(?:^|\.)szbdyd\.com$/i.test(host)) return true;
      if (/^\d{1,3}(?:\.\d{1,3}){3}$/.test(host) || host.includes(":")) return true;
      if (parsed.port && parsed.port !== "443") return true;
      return /^(?:mcdn|pcdn)$/i.test(parsed.searchParams.get("os") || "");
    } catch (_error) {
      return false;
    }
  };

  util.withHost = (url, host) => {
    try {
      const parsed = new URL(url);
      parsed.protocol = "https:";
      parsed.hostname = host;
      parsed.port = "";
      return parsed.href;
    } catch (_error) {
      return "";
    }
  };

  util.hostOf = (url) => {
    try { return new URL(url).host; } catch (_error) { return ""; }
  };

  // One file has the same path on every mirror; the last path part names it uniquely.
  util.fileKey = (url) => {
    try {
      const path = new URL(url).pathname;
      const store = path.indexOf("/upgcxcode/");
      return store >= 0 ? path.slice(store) : path.split("/").pop() || path;
    } catch (_error) {
      return "";
    }
  };

  util.sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

  util.abortError = () => new DOMException("The operation was aborted.", "AbortError");

  // The last few things that went wrong, for the diagnostics report. Only host names and
  // short reasons are kept, never full addresses (they carry signatures).
  const errorLog = [];
  bw.recordError = (kind, host, message) => {
    errorLog.push({ at: Date.now(), kind: String(kind), host: String(host || ""), message: String(message || "").slice(0, 160) });
    if (errorLog.length > 30) errorLog.shift();
  };
  bw.recentErrors = (count = 10) => errorLog.slice(-count);

  // ---------------------------------------------------------------------------------
  // Host pool: what Biliweaver has learned about each CDN host on this page.
  // ---------------------------------------------------------------------------------
  const hosts = new Map();
  const isKnown = (entry) => entry.samples > 0 || entry.remembered;
  // The usual time to the first byte across hosts; a host not yet measured is assumed to be this.
  const typicalFirstByte = () => {
    const known = [...hosts.values()].map((entry) => entry.firstByte).filter((value) => value > 0).sort((a, b) => a - b);
    return known.length ? known[Math.floor(known.length / 2)] : 0;
  };
  const firstByteOf = (entry) => (entry.firstByte > 0 ? entry.firstByte : typicalFirstByte());
  // One prefetch pick in `every` may go to a host measured longer ago than `staleMs`.
  const EXPLORE = { every: 8, staleMs: 60 * 1000 };
  let exploreCount = 0;
  // A host is slow when it is `ratio` times slower than the fastest one. Both need `samples`
  // downloads and a measurement newer than `staleMs`, so a first impression or old news
  // decides nothing. A speed only remembered from an earlier page never does either.
  const SLOW = { ratio: 4, samples: 3, staleMs: 3 * 60 * 1000 };
  const judged = (entry, now) => entry.samples >= SLOW.samples && now - entry.measuredAt <= SLOW.staleMs;
  // The speed to compare with: the fastest well measured host that is not cooling down.
  const fastestOf = (entries, now) => entries.reduce((best, entry) => (judged(entry, now) && entry.cooldownUntil <= now ? Math.max(best, entry.speed) : best), 0);
  const isSlow = (entry, fastest, now) => judged(entry, now) && entry.speed * SLOW.ratio < fastest;
  // What was measured on earlier pages of this site (the last 6 hours), so a new video
  // starts on the hosts that were fast and leaves alone the ones still cooling down.
  // Only host names, speeds and cooldown ends are stored, in this site's localStorage.
  const MEMORY_KEY = "biliweaver:hosts";
  const MEMORY_MS = 6 * 60 * 60 * 1000;
  const MEMORY_MAX = 32;
  const readMemory = () => {
    try {
      const saved = JSON.parse(root.localStorage?.getItem(MEMORY_KEY) || "{}");
      return saved && typeof saved === "object" && !Array.isArray(saved) ? saved : {};
    } catch (_error) {
      return {};
    }
  };
  bw.hosts = {
    get(host) {
      let entry = hosts.get(host);
      if (!entry) {
        entry = { host, speed: 0, samples: 0, remembered: false, measuredAt: 0, goodSpeed: 0, hardUntil: 0, firstByte: 0, inflight: 0, failures: 0, cooldownUntil: 0, bytes: 0, requests: 0, errors: 0, lastError: "" };
        hosts.set(host, entry);
      }
      return entry;
    },
    usable(host) {
      return bw.hosts.get(host).cooldownUntil <= Date.now();
    },
    success(host, bytes, ms, firstByteMs = 0) {
      const entry = bw.hosts.get(host);
      // How soon this host starts answering (ms), averaged; urgent pieces weigh it most.
      if (firstByteMs > 0) entry.firstByte = entry.firstByte > 0 ? entry.firstByte * 0.7 + firstByteMs * 0.3 : firstByteMs;
      const sample = bytes / Math.max(1, ms);
      // Short requests mostly measure latency; weigh them less.
      const weight = Math.min(1, bytes / (256 * 1024)) * 0.35 + 0.05;
      // A speed remembered from an earlier page counts as a guess: the first real
      // measurement weighs at least half.
      if (entry.samples) entry.speed = entry.speed * (1 - weight) + sample * weight;
      else if (entry.remembered) entry.speed = entry.speed * (1 - Math.max(weight, 0.5)) + sample * Math.max(weight, 0.5);
      else entry.speed = sample;
      // The speed of the downloads that worked, without the halving a failure brings: what
      // the host memory keeps, so one bad moment is not carried into the next page.
      entry.goodSpeed = entry.samples || entry.remembered ? (entry.goodSpeed || entry.speed) * (1 - weight) + sample * weight : sample;
      entry.remembered = false;
      entry.samples += 1;
      entry.measuredAt = Date.now();
      entry.failures = 0;
      entry.cuts = 0;
      entry.bytes += bytes;
      entry.requests += 1;
    },
    // `cut`: the body broke off after bytes had arrived. From a host that has been serving
    // well, that is a dropped connection, not a bad host: it is logged and its speed dips a
    // little, but it is not cooled down, and the piece goes on from the byte reached. Three in
    // a row, with no success between them, count as the host failing after all.
    failure(host, reason, { hard = false, cut = false } = {}) {
      const entry = bw.hosts.get(host);
      entry.errors += 1;
      entry.lastError = String(reason || "error").slice(0, 120);
      bw.recordError("host", host, entry.lastError);
      if (cut && !hard && entry.failures === 0 && entry.requests >= 3 && (entry.cuts || 0) < 2) {
        entry.cuts = (entry.cuts || 0) + 1;
        entry.speed *= 0.85;
        return;
      }
      entry.failures += 1;
      const wait = hard ? 10 * 60 * 1000 : Math.min(5 * 60 * 1000, 3000 * 2 ** Math.min(entry.failures - 1, 7));
      entry.cooldownUntil = Date.now() + wait;
      if (hard) entry.hardUntil = entry.cooldownUntil;
      entry.speed *= 0.5;
      // No answer at all, or no connection, from several hosts at once is the network,
      // not the hosts.
      if (!hard && /^no answer|failed to fetch|network/i.test(entry.lastError)) bw.guard.silence(host);
    },
    // The host expected to finish a request soonest, from the given ones. A prefetch piece
    // (`explore`) now and then goes instead to a host whose speed is old news (only
    // remembered, or not measured for a minute), the player's own host first, so a host
    // that was slow once is not left out for good. What the player waits for never does.
    // Hosts that are slow (see SLOW) get nothing else, backup copies included, unless no
    // other candidate is available.
    // With `bytes` (an urgent piece), the host that would deliver those bytes soonest wins:
    // time to the first byte plus the download, not the throughput alone.
    pick(candidates, exclude = new Set(), { explore = false, bytes = 0 } = {}) {
      const now = Date.now();
      if (explore && (exploreCount = (exploreCount + 1) % EXPLORE.every) === 0) {
        const stale = candidates.filter((candidate) => {
          if (exclude.has(candidate.host)) return false;
          const entry = bw.hosts.get(candidate.host);
          return entry.cooldownUntil <= now && entry.inflight === 0 && (!entry.samples || now - entry.measuredAt > EXPLORE.staleMs);
        });
        stale.sort((a, b) => Number(Boolean(b.own)) - Number(Boolean(a.own)) || bw.hosts.get(a.host).measuredAt - bw.hosts.get(b.host).measuredAt);
        if (stale.length) return { ...stale[0], explored: true };
      }
      const known = [...hosts.values()].filter(isKnown).map((entry) => entry.speed).sort((a, b) => a - b);
      const median = known.length ? known[Math.floor(known.length / 2)] : 1;
      let best = null;
      let bestScore = -Infinity;
      const fastest = fastestOf(candidates.map((candidate) => bw.hosts.get(candidate.host)), now);
      const available = candidates.filter((candidate) => !exclude.has(candidate.host) && bw.hosts.get(candidate.host).cooldownUntil <= now);
      const quick = available.filter((candidate) => !isSlow(bw.hosts.get(candidate.host), fastest, now));
      // A last resort address (a heavy penalty, such as a peer CDN one) does not count as another.
      for (const candidate of quick.some((item) => !(item.penalty >= 1)) ? quick : available) {
        const entry = bw.hosts.get(candidate.host);
        // An untried host is assumed a bit better than the median, so each gets tried once.
        const speed = isKnown(entry) ? entry.speed : median * 1.15 + 0.001;
        const score = bytes > 0
          ? -(firstByteOf(entry) + bytes / speed) * (entry.inflight + 1) - (candidate.penalty || 0) * 1000
          : speed / (entry.inflight + 1) - (candidate.penalty || 0) * median;
        if (score > bestScore) {
          bestScore = score;
          best = candidate;
        }
      }
      return best;
    },
    // The speed of a usual host on this page (the median of the measured ones that are
    // not cooling down), in bytes per millisecond; 0 before anything is measured.
    typicalSpeed() {
      const now = Date.now();
      const known = [...hosts.values()].filter((entry) => isKnown(entry) && entry.cooldownUntil <= now).map((entry) => entry.speed).sort((a, b) => a - b);
      return known.length ? known[Math.floor(known.length / 2)] : 0;
    },
    reset() {
      hosts.clear();
      exploreCount = 0;
    },
    explore: EXPLORE,
    slow: SLOW,
    // The fastest hosts remembered from earlier pages, leaving out peer CDN ones and those
    // still cooling down.
    fastestRemembered(count, now = Date.now()) {
      return Object.entries(readMemory())
        .filter(([host, saved]) => saved && now - Number(saved.at) <= MEMORY_MS && Number(saved.speed) > 0 && !(Number(saved.coolUntil) > now) &&
          /^[a-z\d.-]+$/i.test(host) && !util.isPcdn(`https://${host}/`))
        .sort((a, b) => b[1].speed - a[1].speed)
        .slice(0, count)
        .map(([host]) => host);
    },
    // Load what earlier pages measured (when the switch is on). Hosts measured on this
    // page already keep their own numbers.
    recall(now = Date.now()) {
      if (!bw.settings.rememberHosts) return 0;
      let count = 0;
      for (const [host, saved] of Object.entries(readMemory())) {
        if (!saved || now - Number(saved.at) > MEMORY_MS || !(Number(saved.speed) >= 0)) continue;
        const entry = bw.hosts.get(host);
        if (entry.samples > 0) continue;
        entry.speed = Number(saved.speed);
        entry.goodSpeed = entry.speed;
        entry.remembered = entry.speed > 0;
        if (Number(saved.coolUntil) > now) {
          entry.cooldownUntil = Math.max(entry.cooldownUntil, Number(saved.coolUntil));
          entry.hardUntil = entry.cooldownUntil;
        }
        count += 1;
      }
      return count;
    },
    // Store this page's measurements, merged with what other tabs stored.
    remember(now = Date.now()) {
      if (!bw.settings.rememberHosts) return;
      const memory = readMemory();
      // Only what is sure to hold for the next page: speeds of downloads that worked, and
      // cooldowns from hard errors (403, a wrong range). Timeouts may be a passing hiccup.
      for (const entry of hosts.values()) {
        const hard = entry.hardUntil > now;
        if (!entry.samples && !hard) continue;
        const before = memory[entry.host];
        memory[entry.host] = {
          at: now,
          speed: Math.round((entry.samples ? entry.goodSpeed : Number(before?.speed) || 0) * 1000) / 1000,
          coolUntil: hard ? entry.hardUntil : 0
        };
      }
      const kept = Object.entries(memory)
        .filter(([, saved]) => saved && now - Number(saved.at) <= MEMORY_MS)
        .sort((a, b) => b[1].at - a[1].at)
        .slice(0, MEMORY_MAX);
      try { root.localStorage?.setItem(MEMORY_KEY, JSON.stringify(Object.fromEntries(kept))); } catch (_error) {}
    },
    snapshot() {
      const now = Date.now();
      const fastest = fastestOf([...hosts.values()], now);
      return [...hosts.values()]
        .filter((entry) => entry.requests || entry.errors || entry.inflight)
        .sort((a, b) => b.bytes - a.bytes)
        .slice(0, 16)
        .map((entry) => ({
          host: entry.host,
          speedKBps: Math.round(entry.speed * 1000 / 1024),
          inflight: entry.inflight,
          bytes: entry.bytes,
          requests: entry.requests,
          errors: entry.errors,
          cooling: entry.cooldownUntil > now,
          slow: isSlow(entry, fastest, now),
          firstByteMs: Math.round(entry.firstByte || 0),
          lastError: entry.lastError
        }));
    }
  };

  // ---------------------------------------------------------------------------------
  // Protection: what the engine does on its own when things go wrong.
  // ---------------------------------------------------------------------------------
  const PAUSE_AFTER_FAILURES = 5;
  const FAILURE_WINDOW_MS = 60 * 1000;
  const PAUSE_MS = 5 * 60 * 1000;
  const RATE_LIMIT_HITS = 3;
  const RATE_LIMIT_WINDOW_MS = 30 * 1000;
  const RECOVER_EVERY_MS = 60 * 1000;
  const MIN_THREADS = 2;
  // Adding threads on its own: each step is tried for one window and kept only when the
  // speed rose; a step that did not help is undone and no new one is tried for a while.
  const AUTO_WINDOW_MS = 15 * 1000;
  const AUTO_GAIN = 1.1;
  const AUTO_HOLD_MS = 3 * 60 * 1000;
  const AUTO_QUIET_MS = 2 * 60 * 1000;
  const AUTO_MAX_THREADS = 32;

  // Network trouble: this many different hosts giving no answer within the window means
  // the connection itself is stuck. The engine steps aside for a minute, so the player's
  // own requests go out the ordinary way instead of waiting on host after host.
  const SILENT_HOSTS = 3;
  const SILENT_WINDOW_MS = 15 * 1000;
  const NETWORK_PAUSE_MS = 60 * 1000;
  const freshAuto = () => ({ target: 0, trial: null, holdUntil: 0, windowStart: 0, samples: 0, busy: 0, speedSum: 0 });
  const guard = {
    failures: [],
    silent: [],
    pausedUntil: 0,
    pausedReason: "",
    rateHits: [],
    threadLimit: Infinity,
    lastRateHit: 0,
    lastCut: 0,
    hlsFallback: false,
    auto: freshAuto()
  };
  const THREAD_STEPS = Settings.THREAD_CHOICES;
  const stepAbove = (value, cap) => Math.min(cap, THREAD_STEPS.find((step) => step > value) || cap);
  const stepBelow = (value) => [...THREAD_STEPS].reverse().find((step) => step < value) || THREAD_STEPS[0];
  bw.guard = {
    // Requests that Biliweaver had to hand back to the browser. Several in a short time
    // mean something is wrong with this page; stop trying for a while.
    failure(reason) {
      const now = Date.now();
      guard.failures = guard.failures.filter((at) => now - at < FAILURE_WINDOW_MS);
      guard.failures.push(now);
      if (guard.failures.length >= PAUSE_AFTER_FAILURES && guard.pausedUntil <= now) {
        guard.pausedUntil = now + PAUSE_MS;
        guard.pausedReason = String(reason || "").slice(0, 120);
        guard.failures = [];
        bw.recordError("paused", "", guard.pausedReason);
        bw.timing?.note("paused", {});
      }
    },
    success() {
      guard.failures = [];
    },
    silence(host) {
      const now = Date.now();
      guard.silent = guard.silent.filter((item) => now - item.at < SILENT_WINDOW_MS && item.host !== host);
      guard.silent.push({ host, at: now });
      if (guard.silent.length >= SILENT_HOSTS && guard.pausedUntil <= now) {
        guard.pausedUntil = now + NETWORK_PAUSE_MS;
        guard.pausedReason = "network";
        guard.silent = [];
        bw.recordError("paused", "", `${SILENT_HOSTS} hosts gave no answer; stepping aside for ${NETWORK_PAUSE_MS / 1000} s`);
        bw.timing?.note("paused", { reason: "network" });
      }
    },
    paused() {
      return guard.pausedUntil > Date.now();
    },
    resume() {
      guard.pausedUntil = 0;
      guard.pausedReason = "";
      guard.failures = [];
    },
    // The CDN said "too many requests". Halve the threads after a few of those, then give
    // them back one step a minute while it stays quiet.
    rateLimited(host, status) {
      const now = Date.now();
      guard.lastRateHit = now;
      guard.rateHits = guard.rateHits.filter((at) => now - at < RATE_LIMIT_WINDOW_MS);
      guard.rateHits.push(now);
      // One burst of refusals (several pieces failing at once) counts as one signal: after
      // a cut, wait a little before cutting again.
      if (guard.rateHits.length >= RATE_LIMIT_HITS && now - guard.lastCut > 10 * 1000) {
        guard.lastCut = now;
        const current = Math.min(guard.threadLimit, wantedThreads());
        guard.threadLimit = Math.max(MIN_THREADS, Math.floor(current / 2));
        guard.rateHits = [];
        // Threads added on their own go first, and none are added again for a while.
        guard.auto = { ...freshAuto(), holdUntil: now + AUTO_HOLD_MS };
        bw.recordError("throttled", host, `HTTP ${status}; threads lowered to ${guard.threadLimit}`);
        bw.timing?.note("throttled", { host, status, threads: guard.threadLimit });
      }
    },
    threads() {
      const now = Date.now();
      if (guard.threadLimit !== Infinity && now - guard.lastRateHit > RECOVER_EVERY_MS) {
        guard.threadLimit = guard.threadLimit * 2 >= Settings.baseThreads(bw.settings) ? Infinity : guard.threadLimit * 2;
        guard.lastRateHit = now;
      }
      return Math.max(1, Math.min(wantedThreads(), guard.threadLimit));
    },
    // Called once a second with the current speed and whether requests are waiting for a
    // connection. With "Add threads automatically" on, a window in which requests kept
    // waiting tries one thread step more (up to twice the setting, at most 32); the next
    // window keeps it only if the speed rose by a tenth. Quiet windows give steps back.
    autoTick({ now = Date.now(), speedBps = 0, busy = false } = {}) {
      const auto = guard.auto;
      const base = Settings.baseThreads(bw.settings);
      const blocked = !(bw.settings.autoThreads || bw.settings.threadsAuto) || !bw.settings.enabled || guard.pausedUntil > now ||
        guard.threadLimit !== Infinity || (guard.lastRateHit && now - guard.lastRateHit < AUTO_QUIET_MS);
      if (blocked) {
        guard.auto = { ...freshAuto(), holdUntil: auto.holdUntil };
        return;
      }
      if (!auto.windowStart) auto.windowStart = now;
      auto.samples += 1;
      auto.speedSum += Math.max(0, Number(speedBps) || 0);
      if (busy) auto.busy += 1;
      if (now - auto.windowStart < AUTO_WINDOW_MS) return;
      const speed = auto.speedSum / auto.samples;
      const busyShare = auto.busy / auto.samples;
      Object.assign(auto, { windowStart: now, samples: 0, busy: 0, speedSum: 0 });
      const current = Math.max(base, auto.target);
      const cap = bw.settings.threadsAuto ? Settings.AUTO_THREADS.max : Math.min(AUTO_MAX_THREADS, base * 2);
      if (auto.trial) {
        const trial = auto.trial;
        auto.trial = null;
        if (speed >= trial.speed * AUTO_GAIN) {
          bw.log("auto threads kept", current);
          bw.timing?.note("autoKept", { threads: current, speedBps: Math.round(speed) });
          return;
        }
        auto.target = trial.from > base ? trial.from : 0;
        auto.holdUntil = now + AUTO_HOLD_MS;
        bw.log("auto threads undone", trial.from);
        bw.timing?.note("autoUndone", { threads: Math.max(base, trial.from), speedBps: Math.round(speed) });
        return;
      }
      if (busyShare >= 0.6 && now >= auto.holdUntil && current < cap && speed > 0) {
        auto.trial = { from: current, speed };
        auto.target = stepAbove(current, cap);
        bw.log("auto threads try", auto.target);
        bw.timing?.note("autoTry", { threads: auto.target, speedBps: Math.round(speed) });
        return;
      }
      if (busyShare < 0.2 && auto.target > base) {
        const lower = stepBelow(auto.target);
        auto.target = lower > base ? lower : 0;
      }
    },
    markHlsFallback() { guard.hlsFallback = true; },
    reset() {
      Object.assign(guard, { failures: [], silent: [], pausedUntil: 0, pausedReason: "", rateHits: [], threadLimit: Infinity, lastRateHit: 0, lastCut: 0, hlsFallback: false, auto: freshAuto() });
    },
    snapshot() {
      const now = Date.now();
      return {
        paused: guard.pausedUntil > now,
        pausedReason: guard.pausedReason,
        resumeInMs: Math.max(0, guard.pausedUntil - now),
        threadLimit: guard.threadLimit === Infinity ? null : guard.threadLimit,
        autoThreads: guard.threadLimit === Infinity && guard.auto.target > Settings.baseThreads(bw.settings) ? guard.auto.target : null,
        hlsFallback: guard.hlsFallback,
        prefetchHeld: bw.media.prefetchHeld()
      };
    }
  };
  // The thread count asked for: the setting, or more while automatic steps hold.
  function wantedThreads() {
    return Math.max(Settings.baseThreads(bw.settings), guard.auto.target || 0);
  }
  root.document?.addEventListener("biliweaver:resume", () => bw.guard.resume());

  // ---------------------------------------------------------------------------------
  // Saving bandwidth: no prefetch while the video is paused or the browser asks to save
  // data. The video element's own events tell which.
  // ---------------------------------------------------------------------------------
  let videoPaused = false;
  // Set only by the seek comparison, for the jumps it times without acceleration.
  bw.compareOff = false;
  let lastVideo = null;
  // Bytes per second of each stream, from the bandwidth the play address answer lists.
  const bitrates = new Map();
  const findVideo = () => {
    if (lastVideo && lastVideo.isConnected) return lastVideo;
    lastVideo = root.document?.querySelector?.("video") || null;
    return lastVideo;
  };
  bw.media = {
    update(paused) { videoPaused = paused === true; },
    saveData() { return root.navigator?.connection?.saveData === true; },
    prefetchHeld() {
      if (this.saveData()) return "saveData";
      if (videoPaused) return "paused";
      return null;
    },
    setBitrate(key, bitsPerSecond) {
      const value = Number(bitsPerSecond);
      if (key && Number.isFinite(value) && value > 0) bitrates.set(key, value / 8);
    },
    // How many bytes of this file one second of video takes: the listed bandwidth, or else
    // the file size over the video's length. 0 when neither is known.
    bytesPerSecond(key, total) {
      if (bitrates.has(key)) return bitrates.get(key);
      const duration = Number(findVideo()?.duration);
      return total > 0 && Number.isFinite(duration) && duration > 1 ? total / duration : 0;
    },
    // The video element the page plays, or null.
    video: () => findVideo(),
    // Look the element up again next time (the page swapped its player; tests use it too).
    forgetVideo() { lastVideo = null; },
    // Seconds into the video, or null when there is no video element to ask.
    position() {
      const time = Number(findVideo()?.currentTime);
      return Number.isFinite(time) ? time : null;
    }
  };
  for (const type of ["play", "playing", "pause", "ended", "loadedmetadata", "seeking", "seeked", "waiting"]) {
    root.document?.addEventListener(type, (event) => {
      if (event.target?.tagName !== "VIDEO") return;
      lastVideo = event.target;
      if (type === "play" || type === "playing" || type === "pause" || type === "ended") bw.media.update(type === "pause" || type === "ended");
      bw.timing?.video(type);
    }, true);
  }

  // ---------------------------------------------------------------------------------
  // Connection slots. The first request after the video starts or seeks ("urgent") goes
  // first, then other requests the player waits for ("high"), then prefetch ("low").
  // ---------------------------------------------------------------------------------
  const RANK = Object.freeze({ low: 0, high: 1, urgent: 2 });
  const waiting = { urgent: [], high: [], low: [] };
  const queueOf = (priority) => waiting[priority] || waiting.high;
  let inUse = 0;
  // Prefetch may never take the last connection, so a request the player waits for (or
  // a backup copy of one) can always start at once instead of queueing behind prefetch.
  // With a single thread there is nothing to keep back.
  const reserved = () => (bw.guard.threads() >= 2 ? 1 : 0);
  const lowLimit = () => bw.guard.threads() - reserved();
  function pump() {
    for (;;) {
      let next = null;
      if (inUse < bw.guard.threads() && (waiting.urgent.length || waiting.high.length)) next = waiting.urgent.shift() || waiting.high.shift();
      else if (inUse < lowLimit() && waiting.low.length) next = waiting.low.shift();
      if (!next) return;
      if (next.cancelled) continue;
      next.cancelled = true;
      inUse += 1;
      next.resolve(release());
    }
  }
  function release() {
    let done = false;
    return () => {
      if (done) return;
      done = true;
      inUse -= 1;
      pump();
    };
  }
  bw.slots = {
    // `ref` is { priority: "urgent" | "high" | "low" }; boost(ref, level) later moves a
    // waiting request up to that level (never down).
    acquire(ref = { priority: "high" }, signal) {
      return new Promise((resolve, reject) => {
        if (signal?.aborted) return reject(util.abortError());
        const ticket = { resolve, cancelled: false };
        ref.ticket = ticket;
        signal?.addEventListener("abort", () => {
          if (ticket.cancelled) return;
          ticket.cancelled = true;
          reject(util.abortError());
        }, { once: true });
        queueOf(ref.priority).push(ticket);
        pump();
      });
    },
    boost(ref, level = "high") {
      if ((RANK[ref.priority] ?? RANK.high) >= RANK[level]) return;
      const from = queueOf(ref.priority);
      ref.priority = level;
      const ticket = ref.ticket;
      const at = ticket ? from.indexOf(ticket) : -1;
      if (at < 0) return;
      from.splice(at, 1);
      queueOf(level).push(ticket);
      pump();
    },
    // A slot right now, or null; used for hedged duplicates, which must never queue. A
    // backup copy of prefetch keeps to the prefetch limit; one the player waits for may
    // use the reserved connection.
    tryAcquire(priority = "high") {
      const limit = priority === "low" ? lowLimit() : bw.guard.threads();
      if (inUse >= limit || waiting.urgent.length || waiting.high.length) return null;
      inUse += 1;
      return release();
    },
    get inUse() { return inUse; },
    get reserved() { return reserved(); },
    get queued() { return waiting.urgent.length + waiting.high.length + waiting.low.length; }
  };
  bw.onSettings(() => pump());

  // ---------------------------------------------------------------------------------
  // Stats, sent to the relay once a second while something changes.
  // ---------------------------------------------------------------------------------
  const window3s = [];
  const counters = { acceleratedRequests: 0, acceleratedBytes: 0, cacheHits: 0, fallbacks: 0, liveSegments: 0, resumedPieces: 0, liveRaces: 0 };
  bw.stats = {
    counters,
    addBytes(bytes) {
      window3s.push([Date.now(), bytes]);
    },
    speedBps() {
      const now = Date.now();
      while (window3s.length && window3s[0][0] < now - 3000) window3s.shift();
      return Math.round(window3s.reduce((sum, item) => sum + item[1], 0) / 3);
    }
  };

  // ---------------------------------------------------------------------------------
  // Timing, for the developer tools. How long the viewer waited (startup, seeks, stalls)
  // and how long the engine's own steps took (player requests, pieces, queue, live
  // segments). Kept only while "Developer tools" is on, in small rings of the latest
  // samples. Host names only, never addresses, titles or video ids.
  // ---------------------------------------------------------------------------------
  const TIMING_KEEP = 200;
  const TIMING_RECENT = 50;
  const rings = new Map();
  const timingEvents = [];
  const watch = { playAt: null, startupDone: false, seekAt: null, waitAt: null };
  let timingSince = Date.now();
  const timingOn = () => bw.settings.devTools === true;
  const whole = (value) => Math.round(Number(value) || 0);
  const ringOf = (kind) => rings.get(kind) || [];
  // count, median, 90th percentile and maximum of some numbers.
  function spread(values) {
    const sorted = values.filter(Number.isFinite).sort((a, b) => a - b);
    if (!sorted.length) return { count: 0 };
    const at = (share) => sorted[Math.min(sorted.length - 1, Math.floor(share * sorted.length))];
    return { count: sorted.length, p50: whole(at(0.5)), p90: whole(at(0.9)), max: whole(sorted[sorted.length - 1]) };
  }
  const accelerating = () => bw.settings.enabled && !bw.compareOff && !bw.guard.paused();
  // The player's own requests per host: how many, the usual first byte, and the usual
  // speed of the ones large enough (64 KB) to say more than the latency.
  function hostSummary(samples) {
    const byHost = new Map();
    for (const item of samples) {
      if (!byHost.has(item.host)) byHost.set(item.host, []);
      byHost.get(item.host).push(item);
    }
    return [...byHost.entries()].map(([host, items]) => ({
      host,
      pcdn: items.some((item) => item.pcdn),
      requests: items.length,
      firstByteMs: spread(items.map((item) => item.firstByteMs)).p50 ?? null,
      kBps: spread(items.filter((item) => item.bytes >= 65536).map((item) => item.kBps)).p50 ?? null
    })).sort((a, b) => b.requests - a.requests).slice(0, 8);
  }

  bw.timing = {
    on: timingOn,
    hostSummary,
    add(kind, sample) {
      if (!timingOn()) return;
      let ring = rings.get(kind);
      if (!ring) {
        ring = [];
        rings.set(kind, ring);
      }
      ring.push({ at: Date.now(), ...sample });
      if (ring.length > TIMING_KEEP) ring.shift();
    },
    note(type, detail) {
      if (!timingOn()) return;
      timingEvents.push({ at: Date.now(), type, ...detail });
      if (timingEvents.length > TIMING_RECENT) timingEvents.shift();
    },
    // Video element events, with the time in milliseconds since the page started loading.
    // Startup runs from the page start to the first frame (and also from "play"); a seek
    // from "seeking" to "seeked"; a stall from "waiting" to "playing" outside a seek. Each
    // sample says whether acceleration was on, so the same page can be measured both ways.
    video(type, now = bw.native.now()) {
      // Startup is followed even with the switch off, so turning it on later never
      // mistakes the next "playing" (after a pause) for the start of the video.
      if (!timingOn()) {
        if (type === "play" && watch.playAt === null) watch.playAt = now;
        if (type === "playing") watch.startupDone = true;
        return;
      }
      const accelerated = accelerating();
      if (type === "play" && watch.playAt === null) watch.playAt = now;
      else if (type === "seeking") {
        watch.seekAt = now;
        watch.waitAt = null;
      } else if (type === "seeked" && watch.seekAt !== null) {
        bw.timing.add("seek", { ms: whole(now - watch.seekAt), accelerated });
        watch.seekAt = null;
      } else if (type === "waiting" && watch.seekAt === null && watch.startupDone) watch.waitAt = now;
      else if (type === "playing") {
        if (!watch.startupDone) {
          watch.startupDone = true;
          // bilibili starts the video only once data is in, so "play" to the first frame
          // is nearly nothing; the wait the viewer feels runs from the page start.
          bw.timing.add("startup", { ms: whole(now), playToFrameMs: whole(now - (watch.playAt ?? 0)), accelerated });
        } else if (watch.waitAt !== null) {
          bw.timing.add("stall", { ms: whole(now - watch.waitAt), accelerated });
          watch.waitAt = null;
        }
      }
    },
    // The short form that travels with the stats once a second.
    summary() {
      if (!timingOn()) return null;
      const on = (kind) => ringOf(kind).filter((item) => item.accelerated !== false);
      const off = (kind) => ringOf(kind).filter((item) => item.accelerated === false);
      const ms = (items, key = "ms") => items.map((item) => item[key]);
      const stalls = (items) => ({ ...spread(ms(items)), totalMs: whole(items.reduce((sum, item) => sum + item.ms, 0)) });
      const pieces = ringOf("piece");
      const live = ringOf("live");
      const startup = ringOf("startup").slice(-1)[0] || null;
      const requests = ringOf("request");
      return {
        since: timingSince,
        samples: [...rings.values()].reduce((sum, ring) => sum + ring.length, 0),
        startupMs: startup ? startup.ms : null,
        startupPlayToFrameMs: startup ? startup.playToFrameMs : null,
        startupAccelerated: startup ? startup.accelerated : null,
        seek: spread(ms(on("seek"))),
        seekOff: spread(ms(off("seek"))),
        stall: stalls(on("stall")),
        stallOff: stalls(off("stall")),
        firstByte: spread(ms(requests, "firstByteMs")),
        firstByteUrgent: spread(ms(requests.filter((item) => item.priority === "urgent"), "firstByteMs")),
        request: spread(ms(requests)),
        piece: {
          ...spread(ms(pieces)),
          hedged: pieces.filter((item) => item.hedged).length,
          backupWins: pieces.filter((item) => item.backupWon).length,
          resumed: pieces.filter((item) => item.resumedBytes > 0).length,
          retried: pieces.filter((item) => item.attempts > 1).length,
          explored: pieces.filter((item) => item.explored).length
        },
        queue: {
          urgent: spread(ms(pieces.filter((item) => item.priority === "urgent"), "waitMs")),
          high: spread(ms(pieces.filter((item) => item.priority === "high"), "waitMs")),
          low: spread(ms(pieces.filter((item) => item.priority === "low"), "waitMs"))
        },
        live: { ...spread(ms(live)), raced: live.filter((item) => item.raced).length, backupWins: live.filter((item) => item.backupWon).length },
        liveWait: spread(ms(ringOf("liveServe"), "waitMs")),
        native: { firstByte: spread(ms(ringOf("native"), "firstByteMs")), hosts: hostSummary(ringOf("native")) },
        events: timingEvents.length
      };
    },
    // The full form for "Copy report": the summary, the latest samples of each kind and the
    // protection and thread steps, with the settings that shape them.
    report() {
      const recent = {};
      for (const [kind, ring] of rings) recent[kind] = ring.slice(-TIMING_RECENT).map((item) => ({ ...item, at: new Date(item.at).toISOString() }));
      const s = bw.settings;
      return {
        report: "Biliweaver timing",
        version: bw.version,
        generatedAt: new Date().toISOString(),
        page: root.location?.hostname === "live.bilibili.com" ? "live" : "video",
        settings: { enabled: s.enabled, threads: s.threads, threadsAuto: s.threadsAuto, autoThreads: s.autoThreads, chunkKB: s.chunkKB, prefetch: s.prefetch, bufferSeconds: s.bufferSeconds, secondaryBuffer: s.secondaryBuffer, cdn: s.cdn, avoidPcdn: s.avoidPcdn, audio: s.audio, liveRace: s.liveRace, preferHls: s.preferHls, rememberHosts: s.rememberHosts },
        summary: bw.timing.summary(),
        protection: bw.guard.snapshot(),
        hosts: bw.hosts.snapshot().map(({ host, speedKBps, requests, errors, cooling, slow, firstByteMs, lastError }) => ({ host, speedKBps, requests, errors, cooling, slow, firstByteMs, lastError })),
        // What went wrong lately: host names and short reasons only, never addresses.
        errors: bw.recentErrors(30).map((item) => ({ ...item, at: new Date(item.at).toISOString() })),
        counters: { ...counters },
        recent,
        events: timingEvents.map((item) => ({ ...item, at: new Date(item.at).toISOString() })),
        compare: bw.compare?.last ? { ...bw.compare.last, at: new Date(bw.compare.last.at || Date.now()).toISOString() } : null
      };
    },
    reset() {
      rings.clear();
      timingEvents.length = 0;
      timingSince = Date.now();
      Object.assign(watch, { seekAt: null, waitAt: null });
    }
  };
  root.document?.addEventListener("biliweaver:timing-report", (event) => {
    let id = "";
    try { id = String(JSON.parse(event.detail).id || ""); } catch (_error) { return; }
    root.document.dispatchEvent(new CustomEvent("biliweaver:timing-report-result", { detail: JSON.stringify({ id, report: timingOn() ? bw.timing.report() : null }) }));
  });
  root.document?.addEventListener("biliweaver:timing-reset", () => bw.timing.reset());

  // Host memory: read once the settings are known, written every 10 seconds and when the
  // page goes away.
  bw.ready.then(() => bw.hosts.recall());

  // Connect early to the hosts that were fastest, so the first video request does not wait
  // for DNS and TLS. The engine asks for video without cookies, which uses the browser's
  // anonymous connections: hence crossorigin. The head may not exist yet this early.
  const PRECONNECT_HOSTS = 3;
  function preconnect() {
    if (!bw.settings.enabled || !bw.settings.rememberHosts) return;
    const parent = root.document?.head || root.document?.documentElement;
    if (!parent) return;
    for (const host of bw.hosts.fastestRemembered(PRECONNECT_HOSTS)) {
      try {
        const link = root.document.createElement("link");
        link.rel = "preconnect";
        link.crossOrigin = "anonymous";
        link.href = `https://${host}`;
        parent.appendChild(link);
      } catch (_error) {}
    }
  }
  bw.ready.then(preconnect);
  let rememberTick = 0;
  root.addEventListener?.("pagehide", () => bw.hosts.remember());

  let lastSent = "";
  let lastSentAt = 0;
  setInterval(() => {
    rememberTick = (rememberTick + 1) % 10;
    if (rememberTick === 0) bw.hosts.remember();
    bw.guard.autoTick({ speedBps: bw.stats.speedBps(), busy: bw.slots.queued > 0 && inUse >= bw.guard.threads() - bw.slots.reserved });
    const snapshot = {
      version: bw.version,
      enabled: bw.settings.enabled,
      page: root.location?.hostname === "live.bilibili.com" ? "live" : "video",
      activeThreads: inUse,
      queued: bw.slots.queued,
      speedBps: bw.stats.speedBps(),
      ...counters,
      hosts: bw.hosts.snapshot(),
      recentErrors: bw.recentErrors(),
      protection: bw.guard.snapshot(),
      memory: bw.transfer?.memorySnapshot?.() || null,
      timing: bw.timing.summary()
    };
    const text = JSON.stringify(snapshot);
    // Unchanged stats still go out every few seconds, so the service worker knows the
    // frame is alive.
    if (text === lastSent && Date.now() - lastSentAt < 5000) return;
    lastSent = text;
    lastSentAt = Date.now();
    root.document?.dispatchEvent(new CustomEvent("biliweaver:stats", { detail: text }));
  }, 1000);

  bw.log = (...args) => {
    if (root.localStorage?.getItem("biliweaver:debug") === "1") console.debug("[Biliweaver]", ...args);
  };
})(globalThis);
