// Biliweaver page module: videos and bangumi on www.bilibili.com and m.bilibili.com.
//
// The play address API answers with every address of each video and audio stream (main
// and backup). Biliweaver reads those answers, and the copy the page embeds as
// window.__playinfo__, to know which other hosts serve the same file. When the player then
// asks for a byte range of a stream, the request is answered by the parallel downloader
// with pieces from those hosts and from the public mirrors chosen in the settings.
(function defineBiliweaverVod(root) {
  "use strict";
  const bw = root.__biliweaver;
  if (!bw || !bw.transfer || !bw.intercept || bw.vod) return;
  const host = root.location?.hostname || "";
  if (!/^(?:www|m)\.bilibili\.com$/i.test(host) && root.__BILIWEAVER_TEST__ !== true) return;
  const { util, intercept, transfer } = bw;
  const { MIRRORS } = root.BiliweaverSettings;

  // fileKey → Set of absolute URLs that serve it.
  const alternates = new Map();
  // What the route self test measures: the stream the player fetched last, or else the
  // first one the play address answer listed.
  let lastMediaUrl = "";
  let firstListedUrl = "";

  function remember(urls) {
    const clean = urls.map((url) => util.absoluteUrl(url)).filter((url) => /^https?:/i.test(url));
    if (!firstListedUrl) firstListedUrl = clean.find((url) => /\.(?:m4s|mp4|flv)(?:\?|$)/i.test(url)) || "";
    // A backup may name the same stream under another path, so the group is filed under
    // the key of every address in it.
    for (const key of new Set(clean.map(util.fileKey).filter(Boolean))) {
      let set = alternates.get(key);
      if (!set) {
        set = new Set();
        alternates.set(key, set);
      }
      for (const url of clean) set.add(url);
    }
  }

  // Walks any play address answer and remembers every stream that lists addresses.
  function scan(value, depth = 0) {
    if (!value || typeof value !== "object" || depth > 9) return;
    if (Array.isArray(value)) {
      for (const item of value) scan(item, depth + 1);
      return;
    }
    const main = value.baseUrl || value.base_url || (typeof value.url === "string" && /\/upgcxcode\//.test(value.url) ? value.url : "");
    const backups = value.backupUrl || value.backup_url;
    if (typeof main === "string" && main) {
      const urls = [main, ...(Array.isArray(backups) ? backups.filter((item) => typeof item === "string") : [])];
      remember(urls);
      // The stream's bit rate turns the buffer length setting into bytes.
      if (Number(value.bandwidth) > 0) for (const url of urls) bw.media.setBitrate(util.fileKey(util.absoluteUrl(url)), value.bandwidth);
      // The play info says which streams are sound; "Accelerate audio" can leave those alone.
      const mime = String(value.mimeType || value.mime_type || "");
      if (/^audio\//i.test(mime) || AUDIO_IDS.has(Number(value.id))) for (const url of urls) audioKeys.add(util.fileKey(util.absoluteUrl(url)));
    }
    for (const key of Object.keys(value)) {
      const child = value[key];
      if (child && typeof child === "object") scan(child, depth + 1);
    }
  }

  let scannedPlayinfo = null;
  function scanPlayinfo() {
    const info = root.__playinfo__;
    if (!info || info === scannedPlayinfo) return;
    scannedPlayinfo = info;
    try { scan(typeof info === "string" ? JSON.parse(info) : info); } catch (_error) {}
  }

  const PLAY_API = /\/(?:x\/player\/(?:wbi\/)?playurl|x\/player\/online\/playurl|pgc\/player\/web\/(?:v2\/)?playurl|pgc\/player\/web\/playurl\/html5|ogv\/player\/playview|x\/v2\/playurl)(?:[/?]|$)/;
  intercept.observe((url) => PLAY_API.test(url), (text) => {
    try { scan(JSON.parse(text)); } catch (_error) {}
  });

  // bilibili numbers its sound streams 30216, 30232 and 30280 (AAC), 30250 (Dolby) and
  // 30251 (Hi-Res); the number ends the file name, as in …-1-30280.m4s.
  const AUDIO_IDS = new Set([30216, 30232, 30280, 30250, 30251]);
  const audioKeys = new Set();
  function isAudio(url) {
    if (audioKeys.has(util.fileKey(url))) return true;
    const id = /-(\d{5})\.m4s(?:\?|$)/i.exec(url);
    return Boolean(id && AUDIO_IDS.has(Number(id[1])));
  }

  function isMedia(url) {
    try {
      const parsed = new URL(url);
      if (!/\/upgcxcode\//.test(parsed.pathname)) return false;
      if (!/\.(?:m4s|mp4|flv)$/i.test(parsed.pathname)) return false;
      if (/(?:^|\.)(?:bilivideo\.(?:com|cn)|akamaized\.net|szbdyd\.com|hdslb\.com)$/i.test(parsed.hostname) || util.isPcdn(url) || root.__BILIWEAVER_TEST__ === true) return true;
      // Another script or extension may have moved the video to a host of its own. The
      // signed bilibili path (with its upsig signature) still says what it is.
      return parsed.searchParams.has("upsig") || bw.settings.customHosts.some((host) => host === parsed.hostname);
    } catch (_error) {
      return false;
    }
  }

  // Every address Biliweaver may use for this file, best first. `penalty` makes a host
  // less likely to be picked without ruling it out.
  function candidatesFor(url) {
    const settings = bw.settings;
    const key = util.fileKey(url);
    const known = [url, ...(alternates.get(key) || [])];
    const out = [];
    const seen = new Set();
    const add = (candidateUrl, penalty = 0) => {
      const candidateHost = util.hostOf(candidateUrl);
      if (!candidateHost || seen.has(candidateHost)) return;
      seen.add(candidateHost);
      out.push({ url: candidateUrl, host: candidateHost, penalty });
    };
    const isUpos = (item) => { try { return /^upos-/i.test(new URL(item).hostname); } catch (_error) { return false; } };
    const template = known.find((item) => isUpos(item) && !util.isPcdn(item)) || known.find((item) => !util.isPcdn(item)) || url;
    const rewritable = (() => { try { return new URL(template).pathname.startsWith("/upgcxcode/"); } catch (_error) { return false; } })();
    const mirror = (list, penalty) => {
      if (!rewritable) return;
      for (const name of list) add(util.withHost(template, name), penalty);
    };
    const addKnown = (penalty) => {
      for (const item of known) {
        if (settings.avoidPcdn && util.isPcdn(item)) continue;
        add(item, penalty);
      }
    };

    switch (settings.cdn) {
      case "mainland": addKnown(0.2); mirror(MIRRORS.mainland, 0); break;
      case "overseas": mirror(MIRRORS.overseas, 0); addKnown(0.2); break;
      case "original": addKnown(0); break;
      case "custom": mirror(settings.customHosts, 0); addKnown(0.3); break;
      default: addKnown(0); mirror(MIRRORS.mainland, 0); break;
    }
    // The address the player asked for always stays available as the last resort.
    if (!seen.has(util.hostOf(url))) add(url, !out.length ? 0 : util.isPcdn(url) && settings.avoidPcdn ? 4 : 0.5);
    // bilibili chose that host for this viewer; when a host is checked again, it goes first.
    const own = util.hostOf(url);
    for (const candidate of out) if (candidate.host === own) candidate.own = true;
    return out;
  }

  // Developer timing: the player's own video requests while acceleration is off (or off
  // for one jump of the seek comparison), so its host can be set against Biliweaver's.
  intercept.watch(
    (request) => request.method === "GET" && isMedia(request.url) && (bw.compareOff || (bw.isReady && !bw.settings.enabled)),
    (sample) => {
      const ms = Math.round(sample.ms);
      const entry = {
        host: util.hostOf(sample.url),
        pcdn: util.isPcdn(sample.url),
        status: sample.status,
        firstByteMs: Math.round(sample.firstByteMs),
        ms,
        bytes: sample.bytes,
        kBps: ms > 0 ? Math.round(sample.bytes / ms * 1000 / 1024) : null,
        audio: isAudio(sample.url),
        comparing: bw.compareOff
      };
      bw.timing.add("native", entry);
      bw.compare?.noteNative?.(entry);
    }
  );

  intercept.addRoute((request) => {
    if (request.method !== "GET" || !isMedia(request.url)) return null;
    if (bw.isReady && (!bw.settings.enabled || bw.compareOff)) return null;
    if (bw.guard.paused()) return null;
    // Past its deadline the address only gets 403s; bilibili's player sees that and asks for
    // a new one, which is accelerated again.
    if (util.expired(request.url, 5000)) return null;
    // "Accelerate audio" off: the sound goes the way bilibili sends it.
    if (!bw.settings.audio && isAudio(request.url)) return null;
    const rangeHeader = request.headers.get("range");
    if (rangeHeader && !util.parseRangeHeader(rangeHeader)) return null;
    return async () => {
      await bw.ready;
      if (!bw.settings.enabled || bw.compareOff) throw intercept.PASS;
      scanPlayinfo();
      lastMediaUrl = request.url;
      const range = rangeHeader ? util.parseRangeHeader(rangeHeader) : { start: 0, end: null };
      const result = await transfer.fetchRange({
        key: util.fileKey(request.url),
        candidates: candidatesFor(request.url),
        start: range.start,
        end: range.end,
        signal: request.signal,
        // An XHR hands over its arraybuffer only when complete, so only fetch gains from
        // getting bytes early; XHR keeps the whole first piece before any answer.
        progressive: request.kind === "fetch"
      });
      const length = result.end - result.start + 1;
      const headers = {
        "content-type": result.contentType,
        "content-length": String(length),
        "accept-ranges": "bytes",
        "x-biliweaver": "1"
      };
      if (rangeHeader) headers["content-range"] = `bytes ${result.start}-${result.end}/${result.total}`;
      bw.guard.success();
      return intercept.makeResponse(result.stream(), { status: rangeHeader ? 206 : 200, headers, url: request.url });
    };
  });

  // The address mirror hosts are swapped into: a main store address if one is known.
  function templateFor(url) {
    const known = [url, ...(alternates.get(util.fileKey(url)) || [])];
    const isUpos = (item) => { try { return /^upos-/i.test(new URL(item).hostname); } catch (_error) { return false; } };
    const template = known.find((item) => isUpos(item) && !util.isPcdn(item)) || known.find((item) => !util.isPcdn(item)) || url;
    let rewritable = false;
    try { rewritable = new URL(template).pathname.startsWith("/upgcxcode/"); } catch (_error) {}
    return { template, rewritable, known };
  }

  function testTarget() {
    if (lastMediaUrl) return lastMediaUrl;
    scanPlayinfo();
    return firstListedUrl;
  }

  bw.vod = Object.freeze({ scan, candidatesFor, isMedia, alternates, templateFor, testTarget });
})(globalThis);
