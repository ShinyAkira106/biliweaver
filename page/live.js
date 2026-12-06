// Biliweaver page module: live rooms on live.bilibili.com (the player may sit in an iframe
// there, so this runs in every live frame).
//
// Live streams cannot be split into byte ranges the way stored videos can: an FLV stream
// is one endless response, and HLS segments are short and only exist for a moment. What
// helps instead:
//   the room's play info lists several CDN hosts per stream; they are put in order of how
//   fast each host has been on this page;
//   with "prefer HLS" on, the FLV entries are removed when HLS is offered, so the player
//   uses HLS (fMP4 first);
//   every time the player loads the HLS playlist, the newest segments it lists start
//   downloading at once, in parallel, and the player's own request for one of them is
//   answered from that download;
//   a finished playlist (a replay or a clip) has no newest segments: the ones after the
//   segment the player asks for load ahead instead.
(function defineBiliweaverLive(root) {
  "use strict";
  const bw = root.__biliweaver;
  if (!bw || !bw.intercept || bw.live) return;
  if (!/^live\.bilibili\.com$/i.test(root.location?.hostname || "") && root.__BILIWEAVER_TEST__ !== true) return;
  const { util, intercept, native, hosts, slots, stats } = bw;

  const active = () => bw.settings.enabled && bw.settings.live;

  // ---------------------------------------------------------------------------------
  // Play info: reorder hosts, prefer HLS.
  // ---------------------------------------------------------------------------------
  function hostScore(name) {
    const entry = hosts.get(util.hostOf(`https://${String(name).replace(/^https?:\/\//, "")}`) || name);
    if (entry.cooldownUntil > Date.now()) return -1;
    return entry.samples ? entry.speed : 0;
  }

  // ---------------------------------------------------------------------------------
  // HLS fallback: if a room fails to play after HLS was chosen for it, remember that for a
  // day and leave its FLV streams alone from the next load on.
  // ---------------------------------------------------------------------------------
  const HLS_FAILED_KEY = "biliweaver:hls-failed:";
  const HLS_FAILED_MS = 24 * 60 * 60 * 1000;
  const HLS_START_TIMEOUT_MS = 20 * 1000;
  const roomId = () => (/\/(?:blanc\/)?(\d+)/.exec(root.location?.pathname || "") || [])[1] || "";
  let hlsChosen = false;
  let hlsVerdict = false;

  function hlsFailedHere() {
    const room = roomId();
    if (!room) return false;
    try {
      const at = Number(root.localStorage?.getItem(HLS_FAILED_KEY + room)) || 0;
      if (at && Date.now() - at < HLS_FAILED_MS) return true;
      if (at) root.localStorage.removeItem(HLS_FAILED_KEY + room);
    } catch (_error) {}
    return false;
  }

  function markHlsFailed(reason) {
    if (!hlsChosen || hlsVerdict) return;
    hlsVerdict = true;
    const room = roomId();
    try { if (room) root.localStorage?.setItem(HLS_FAILED_KEY + room, String(Date.now())); } catch (_error) {}
    bw.guard.markHlsFallback();
    bw.recordError("hls", "", `HLS failed in room ${room || "?"}: ${reason}; FLV from the next load`);
  }

  function watchHlsStart() {
    root.document?.addEventListener("error", (event) => {
      if (event.target?.tagName === "VIDEO") markHlsFailed("video error");
    }, true);
    root.document?.addEventListener("playing", (event) => {
      if (event.target?.tagName === "VIDEO") hlsVerdict = true;
    }, true);
    setTimeout(() => {
      if (hlsVerdict || root.document?.visibilityState !== "visible") return;
      const videos = [...(root.document?.querySelectorAll("video") || [])];
      if (!videos.some((video) => video.readyState >= 3 || video.currentTime > 0)) markHlsFailed("did not start within 20 s");
    }, HLS_START_TIMEOUT_MS);
  }

  // ---------------------------------------------------------------------------------
  // Live P2P. bilibili's live player can share the stream with other viewers over WebRTC,
  // which uses this computer's upload and can stall when peers come and go. With "Turn off
  // live P2P" on, the play info says P2P is off, and the WebRTC constructor is hidden from
  // the page, so the player's check finds no WebRTC and stays on the CDN. Viewing a live
  // room does not need WebRTC otherwise.
  // ---------------------------------------------------------------------------------
  const RTC_NAMES = ["RTCPeerConnection", "webkitRTCPeerConnection"];
  const hiddenRtc = new Map();
  const p2pOff = () => active() && bw.settings.disableLiveP2P;
  function applyP2P() {
    const hide = p2pOff();
    for (const name of RTC_NAMES) {
      try {
        if (hide && !hiddenRtc.has(name) && root[name]) {
          hiddenRtc.set(name, root[name]);
          Object.defineProperty(root, name, { value: undefined, configurable: true, writable: true });
        } else if (!hide && hiddenRtc.has(name)) {
          Object.defineProperty(root, name, { value: hiddenRtc.get(name), configurable: true, writable: true });
          hiddenRtc.delete(name);
        }
      } catch (_error) {}
    }
  }
  applyP2P();
  bw.onSettings(applyP2P);

  function turnOffP2P(playurl) {
    const p2p = playurl?.p2p_data;
    if (!p2p || typeof p2p !== "object") return;
    if ("p2p" in p2p) p2p.p2p = false;
    if ("p2p_type" in p2p) p2p.p2p_type = 0;
    if ("m_p2p" in p2p) p2p.m_p2p = false;
    if ("m_servers" in p2p) p2p.m_servers = null;
  }

  // ---------------------------------------------------------------------------------
  // The hosts each live stream is offered on: a codec lists one path (base_url) and, per
  // host, the query that signs it there (extra). A segment the player loads from one of
  // them can be asked for on the others too.
  // ---------------------------------------------------------------------------------
  const MAX_ROUTE_GROUPS = 24;
  let routeGroups = [];

  function rememberRoutes(streams) {
    const groups = [];
    for (const stream of streams) {
      for (const format of Array.isArray(stream?.format) ? stream.format : []) {
        for (const codec of Array.isArray(format?.codec) ? format.codec : []) {
          if (typeof codec?.base_url !== "string" || !Array.isArray(codec?.url_info)) continue;
          const path = codec.base_url.split("?")[0];
          const dir = path.slice(0, path.lastIndexOf("/") + 1);
          const entries = [];
          for (const info of codec.url_info) {
            const host = util.hostOf(`https://${String(info?.host || "").replace(/^https?:\/\//, "")}`);
            if (!host) continue;
            const extra = String(info?.extra || "");
            entries.push({ host, search: extra ? new URL(extra.startsWith("?") ? extra : `?${extra}`, "https://x").search : "" });
          }
          if (dir && entries.length > 1) groups.push({ dir, entries });
        }
      }
    }
    if (groups.length) routeGroups = groups.concat(routeGroups).slice(0, MAX_ROUTE_GROUPS);
  }

  // The same segment on the other hosts of its stream, best first.
  function alternatesFor(url) {
    let parsed;
    try { parsed = new URL(url); } catch (_error) { return []; }
    const out = [];
    const seen = new Set([parsed.host]);
    for (const group of routeGroups) {
      if (!parsed.pathname.startsWith(group.dir)) continue;
      const own = group.entries.find((entry) => entry.host === parsed.host);
      if (!own) continue;
      for (const entry of group.entries) {
        if (seen.has(entry.host)) continue;
        seen.add(entry.host);
        const other = new URL(parsed.href);
        other.host = entry.host;
        // A segment signed for its own host carries that host's query; swap in the other's.
        if (own.search && parsed.search === own.search) other.search = entry.search;
        out.push({ url: other.href, host: entry.host });
      }
    }
    return out
      .filter((item) => hosts.usable(item.host))
      .sort((a, b) => hostScore(b.host) - hostScore(a.host));
  }

  function transformPlayInfo(data) {
    const playurl = data?.playurl_info?.playurl;
    const streams = playurl?.stream;
    if (!Array.isArray(streams) || !active()) return false;
    if (p2pOff()) turnOffP2P(playurl);
    rememberRoutes(streams);
    const usable = (stream) => Array.isArray(stream?.format) && stream.format.some((format) => Array.isArray(format?.codec) && format.codec.some((codec) => Array.isArray(codec?.url_info) && codec.url_info.length));
    const hlsAllowed = !hlsFailedHere();
    if (!hlsAllowed && bw.settings.preferHls) bw.guard.markHlsFallback();
    if (bw.settings.preferHls && hlsAllowed && streams.some((stream) => stream?.protocol_name === "http_hls" && usable(stream))) {
      playurl.stream = streams.filter((stream) => stream?.protocol_name !== "http_stream");
      if (!hlsChosen) {
        hlsChosen = true;
        watchHlsStart();
      }
    }
    for (const stream of playurl.stream) {
      if (!Array.isArray(stream?.format)) continue;
      if (stream.protocol_name === "http_hls") {
        stream.format.sort((a, b) => (a?.format_name === "fmp4" ? 0 : 1) - (b?.format_name === "fmp4" ? 0 : 1));
      }
      for (const format of stream.format) {
        for (const codec of Array.isArray(format?.codec) ? format.codec : []) {
          if (!Array.isArray(codec?.url_info)) continue;
          // Stable sort: hosts never measured keep the order bilibili gave.
          codec.url_info = codec.url_info
            .map((info, index) => ({ info, index, score: hostScore(info?.host || "") }))
            .sort((a, b) => (b.score - a.score) || (a.index - b.index))
            .map((item) => item.info);
        }
      }
    }
    return true;
  }

  const PLAY_INFO = /\/xlive\/web-room\/v2\/index\/getRoomPlayInfo(?:[/?]|$)/;
  intercept.addRoute((request) => {
    if (request.method !== "GET" || !PLAY_INFO.test(request.url)) return null;
    if (bw.isReady && !active()) return null;
    return async () => {
      await bw.ready;
      if (!active()) throw intercept.PASS;
      const headers = new native.Headers(request.headers);
      const response = await native.fetch(request.url, {
        headers,
        credentials: request.credentials === "omit" ? "omit" : "include",
        signal: request.signal
      });
      const text = await response.text();
      let json = null;
      try { json = JSON.parse(text); } catch (_error) {}
      const changed = json ? transformPlayInfo(json.data) : false;
      return intercept.makeResponse(changed ? JSON.stringify(json) : text, {
        status: response.status,
        statusText: response.statusText,
        headers: { "content-type": response.headers.get("content-type") || "application/json; charset=utf-8" },
        url: request.url
      });
    };
  });

  // The first play info comes inside the page itself, in a global the page assigns while
  // it loads. Catch that assignment and adjust it the same way.
  try {
    const GLOBAL = "__NEPTUNE_IS_MY_WAIFU__";
    if (!Object.prototype.hasOwnProperty.call(root, GLOBAL)) {
      let stored;
      Object.defineProperty(root, GLOBAL, {
        configurable: true,
        enumerable: true,
        get: () => stored,
        set: (value) => {
          try { transformPlayInfo(value?.roomInitRes?.data); } catch (_error) {}
          stored = value;
        }
      });
    }
  } catch (_error) {}

  // ---------------------------------------------------------------------------------
  // HLS: download the newest segments as soon as the playlist lists them.
  // ---------------------------------------------------------------------------------
  const SEGMENT_TTL_MS = 90 * 1000;
  const MAX_SEGMENTS = 32;
  const AHEAD = 3;
  // A finished playlist (a replay or a clip: it ends with #EXT-X-ENDLIST) has no live edge.
  // The player walks through it from wherever it starts or seeks to, so the segments after
  // the one it just asked for are loaded ahead instead of the last ones.
  const REPLAY_AHEAD = 6;
  const segments = new Map(); // absolute URL → { promise, at, used }
  const replays = new Map(); // segment URL → { list, index } for finished playlists
  const MAX_REPLAY_SEGMENTS = 4000;

  function expire() {
    const now = Date.now();
    for (const [url, entry] of segments) if (now - entry.at > SEGMENT_TTL_MS) segments.delete(url);
    while (segments.size > MAX_SEGMENTS) segments.delete(segments.keys().next().value);
  }

  function parsePlaylist(text, base) {
    const out = { map: null, segments: [], master: false, ended: false };
    for (const raw of String(text).split(/\r?\n/)) {
      const line = raw.trim();
      if (!line) continue;
      if (line.startsWith("#EXT-X-STREAM-INF")) out.master = true;
      if (line.startsWith("#EXT-X-ENDLIST")) out.ended = true;
      if (line.startsWith("#EXT-X-MAP")) {
        const uri = /URI="([^"]+)"/.exec(line)?.[1];
        if (uri) out.map = new URL(uri, base).href;
        continue;
      }
      if (line.startsWith("#")) continue;
      try { out.segments.push(new URL(line, base).href); } catch (_error) {}
    }
    return out;
  }

  // One download of one segment from one host.
  async function loadSegment(url, signal) {
    const host = util.hostOf(url);
    const began = native.now();
    hosts.get(host).inflight += 1;
    try {
      const response = await native.fetch(url, { credentials: "omit", mode: "cors", cache: "no-store", signal });
      if (!response.ok) throw new Error(`HTTP ${response.status}`);
      const bytes = new Uint8Array(await response.arrayBuffer());
      if (signal?.aborted) throw util.abortError();
      stats.addBytes(bytes.byteLength);
      const ms = native.now() - began;
      hosts.success(host, bytes.byteLength, ms);
      segmentMs = segmentMs ? segmentMs * 0.7 + ms * 0.3 : ms;
      return { bytes, status: response.status, contentType: response.headers.get("content-type") || "" };
    } catch (error) {
      if (signal?.aborted || error?.name === "AbortError") throw util.abortError();
      hosts.failure(host, String(error?.message || error));
      throw error;
    } finally {
      hosts.get(host).inflight -= 1;
    }
  }

  // A segment from its own host and, with "Race live hosts" on, from the best other host
  // of the same stream when the first is slower than segments have been lately (or
  // fails). Whichever finishes first is used and the other is stopped.
  const RACE_MIN_MS = 400;
  const RACE_MAX_MS = 3000;
  let segmentMs = 0;
  function fetchSegment(url) {
    const began = native.now();
    return new Promise((resolve, reject) => {
      const racers = [];
      let settled = false;
      let failures = 0;
      let lastError = null;
      let timer = null;
      const others = bw.settings.liveRace ? alternatesFor(url) : [];
      const finish = (fn, value) => {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        for (const racer of racers) racer.abort();
        fn(value);
      };
      const launch = (target, release, backup = false) => {
        const controller = new AbortController();
        racers.push(controller);
        loadSegment(target, controller.signal).then(
          (result) => {
            if (!settled) {
              bw.timing.add("live", {
                ms: Math.round(native.now() - began), bytes: result.bytes.byteLength,
                raced: racers.length > 1, backupWon: backup, host: util.hostOf(target)
              });
            }
            finish(resolve, result);
          },
          (error) => {
            if (error?.name !== "AbortError") lastError = error;
            failures += 1;
            if (failures >= racers.length && !(others.length && racers.length === 1 && !settled && raceNow())) finish(reject, lastError || error);
          }
        ).finally(() => release?.());
      };
      // A second copy on the best other host, if a connection is free right now.
      const raceNow = () => {
        if (settled || racers.length > 1) return false;
        const other = others.find((item) => hosts.usable(item.host));
        if (!other) return false;
        const release = slots.tryAcquire();
        if (!release) return false;
        stats.counters.liveRaces += 1;
        bw.log("live race", url, "→", other.host);
        launch(other.url, release, true);
        return true;
      };
      launch(url, null);
      if (others.length) timer = setTimeout(raceNow, Math.min(RACE_MAX_MS, Math.max(RACE_MIN_MS, (segmentMs || 700) * 1.5)));
    });
  }

  function prefetchSegment(url) {
    if (segments.has(url)) return;
    const entry = { at: Date.now(), used: false, promise: null };
    entry.promise = (async () => {
      const release = await slots.acquire({ priority: "low" });
      try {
        return await fetchSegment(url);
      } catch (error) {
        segments.delete(url);
        throw error;
      } finally {
        release();
      }
    })();
    entry.promise.catch(() => {});
    segments.set(url, entry);
  }

  intercept.observe((url) => /\.m3u8(?:[?#]|$)/i.test(url), (text, url) => {
    if (!active() || bw.guard.paused()) return;
    const playlist = parsePlaylist(text, url);
    if (playlist.master) return;
    expire();
    if (playlist.map) prefetchSegment(playlist.map);
    if (playlist.ended) {
      rememberReplay(playlist.segments);
      for (const segment of playlist.segments.slice(0, AHEAD)) prefetchSegment(segment);
      return;
    }
    for (const segment of playlist.segments.slice(-AHEAD)) prefetchSegment(segment);
  });

  function rememberReplay(list) {
    if (replays.size + list.length > MAX_REPLAY_SEGMENTS) replays.clear();
    list.forEach((url, index) => replays.set(url, { list, index }));
  }
  // The player asked for a segment of a finished playlist: the ones after it start loading.
  function replayAhead(url) {
    const found = replays.get(url);
    if (!found || !active() || bw.guard.paused() || !bw.settings.prefetch) return;
    expire();
    for (const next of found.list.slice(found.index + 1, found.index + 1 + REPLAY_AHEAD)) prefetchSegment(next);
  }

  intercept.addRoute((request) => {
    if (request.method !== "GET" || request.headers.has("range")) return null;
    replayAhead(request.url);
    const entry = segments.get(request.url);
    if (!entry || entry.used) return null;
    return async () => {
      // Developer timing: how long the player waited for a segment loaded ahead for it.
      const asked = native.now();
      const result = await entry.promise;
      bw.timing.add("liveServe", { waitMs: Math.round(native.now() - asked), bytes: result.bytes.byteLength });
      entry.used = true;
      stats.counters.liveSegments += 1;
      stats.counters.acceleratedBytes += result.bytes.byteLength;
      return intercept.makeResponse(result.bytes, {
        status: result.status,
        headers: { "content-type": result.contentType || "video/mp4", "content-length": String(result.bytes.byteLength), "x-biliweaver": "1" },
        url: request.url
      });
    };
  });

  bw.live = Object.freeze({ replays, transformPlayInfo, parsePlaylist, segments, markHlsFailed, hlsFailedHere, fetchSegment, alternatesFor });
})(globalThis);
