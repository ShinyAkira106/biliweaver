// Biliweaver page engine, part 2: the parallel range downloader.
//
// One byte range the player asks for becomes several smaller ranges ("pieces") fetched at
// the same time from whichever CDN hosts are currently fastest. Pieces are kept in a small
// per-file cache, so a range that a prefetch already loaded, or that two requests share, is
// downloaded once. Every piece is checked against the Content-Range the server sends back
// and against the file size seen before, so bytes from a wrong or truncated answer never
// reach the player.
(function defineBiliweaverTransfer(root) {
  "use strict";
  const bw = root.__biliweaver;
  if (!bw || bw.transfer) return;
  const { util, hosts, slots, stats, native } = bw;

  // Less memory on smaller machines: the player keeps its own buffer as well. The second
  // buffer setting lets the cache hold what the player's buffer has no room for, up to
  // 512 MB (less on machines with less memory).
  const MB = 1024 * 1024;
  const DEVICE_GB = Number(root.navigator?.deviceMemory) || 8;
  const CACHE_BUDGET = (DEVICE_GB <= 2 ? 48 : DEVICE_GB <= 4 ? 96 : 160) * MB;
  const SECOND_BUFFER_BUDGET = Math.max(CACHE_BUDGET, Math.min(512, DEVICE_GB * 64) * MB);
  // Tests lower the memory limits to something a small file can fill.
  const limits = { budget: 0, played: 0 };
  const budget = () => limits.budget || (bw.settings.secondaryBuffer ? SECOND_BUFFER_BUDGET : CACHE_BUDGET);
  // With "keep played data" on, pieces the video has already passed (more than PLAYED_GRACE
  // seconds back) may stay beyond the budget, up to this much, so a drag back to something
  // just watched needs no new download. What is ahead never has to make room for it.
  const PLAYED_ALLOWANCE = (DEVICE_GB <= 2 ? 32 : DEVICE_GB <= 4 ? 64 : 128) * MB;
  const PLAYED_GRACE = 10;
  // Video and audio are loaded ahead at the same time, so each may use this share.
  const FILE_SHARE = 0.4;
  const MAX_ATTEMPTS = 6;
  // How long a host may take to answer. What the player is stalled on waits less: a host
  // that slow is better replaced at once. Tests shorten these.
  const timeouts = { headerMs: 8000, urgentHeaderMs: 3000 };
  const MIN_SPEED_FOR_TIMEOUT = 24 * 1024; // bytes per second before a piece counts as stalled
  // Right after the video starts or seeks, small pieces bring the first bytes sooner.
  const STARTUP_PIECE = 128 * 1024;
  // Pieces loaded ahead are sized to take about this long on a usual host here: larger on
  // fast hosts (fewer requests), smaller on slow ones (less is lost when one breaks).
  const PREFETCH_PIECE_MS = 2000;
  // Capped at 2 MB: in the real reports, the largest prefetch pieces made the next request wait longest.
  const MAX_PREFETCH_PIECE = 2 * MB;
  // Right after the video starts or seeks, prefetch loads only a short stretch, so the
  // player's own next requests are not stuck behind a whole buffer's worth of pieces; the
  // rest follows a few seconds later. Tests change these numbers.
  const ramp = { ms: 4000, seconds: 10 };
  const align = (bytes) => Math.ceil(bytes / 16384) * 16384;

  // The smallest piece one request may be cut into.
  function pieceSize(kind) {
    const floor = bw.settings.chunkKB * 1024;
    if (kind === "urgent") return Math.min(floor, STARTUP_PIECE);
    if (kind !== "low") return floor;
    const speed = hosts.typicalSpeed();
    if (speed <= 0) return Math.max(floor, MB);
    return align(Math.min(MAX_PREFETCH_PIECE, Math.max(floor, speed * PREFETCH_PIECE_MS)));
  }

  class TransferError extends Error {
    constructor(message, { hard = false, status = 0, expired = false } = {}) {
      super(message);
      this.name = "TransferError";
      this.hard = hard;
      this.status = status;
      this.expired = expired;
    }
  }

  // ---------------------------------------------------------------------------------
  // Per-file state and the piece cache.
  // ---------------------------------------------------------------------------------
  const files = new Map();
  let cachedBytes = 0;

  function fileState(key) {
    let file = files.get(key);
    if (!file) {
      file = { key, total: null, contentType: "", entries: [], lastUse: Date.now() };
      files.set(key, file);
    }
    file.lastUse = Date.now();
    return file;
  }

  function dropEntry(file, entry) {
    const at = file.entries.indexOf(entry);
    if (at >= 0) file.entries.splice(at, 1);
    if (entry.data) cachedBytes -= entry.data.byteLength;
    entry.data = null;
  }

  // Where playback is in this file, in bytes, or null when that cannot be told.
  function playedBytes(file) {
    const position = bw.media.position();
    const rate = bw.media.bytesPerSecond(file.key, file.total);
    return position !== null && rate > 0 ? position * rate : null;
  }

  // Over budget, pieces go oldest first, and the ones playback has already passed (more
  // than ten seconds back) before any that are still ahead. With "keep played data" on, up
  // to PLAYED_ALLOWANCE of the passed pieces do not count against the budget.
  function evict() {
    const budgetLimit = budget();
    if (cachedBytes <= budgetLimit) return;
    const done = [];
    let passedBytes = 0;
    for (const file of files.values()) {
      const played = playedBytes(file);
      const behind = played === null ? -1 : played - PLAYED_GRACE * bw.media.bytesPerSecond(file.key, file.total);
      for (const entry of file.entries) {
        if (!entry.data || entry.waiters > 0) continue;
        const passed = entry.end < behind;
        if (passed) passedBytes += entry.data.byteLength;
        done.push([file, entry, passed ? 0 : 1]);
      }
    }
    const kept = bw.settings.keepPlayed ? Math.min(limits.played || PLAYED_ALLOWANCE, passedBytes) : 0;
    const limit = budgetLimit + kept;
    if (cachedBytes <= limit) return;
    done.sort((a, b) => a[2] - b[2] || a[1].lastUse - b[1].lastUse);
    for (const [file, entry] of done) {
      if (cachedBytes <= limit * 0.8) break;
      dropEntry(file, entry);
    }
  }

  // ---------------------------------------------------------------------------------
  // One HTTP request for one piece on one host. When the body breaks off after a checked
  // start, the bytes that did arrive go with the error (`partial`), so the next attempt
  // only asks for the rest.
  // ---------------------------------------------------------------------------------
  async function requestPiece(file, candidate, start, end, outerSignal, headerMs = timeouts.headerMs, feed = null) {
    const controller = new AbortController();
    const abortFromOuter = () => controller.abort();
    outerSignal?.addEventListener("abort", abortFromOuter, { once: true });
    const host = candidate.host;
    const entry = hosts.get(host);
    entry.inflight += 1;
    const began = native.now();
    // Which of the two timers stopped the request, for the error log.
    let abortReason = "";
    let headerTimer = setTimeout(() => { abortReason = `no answer in ${Math.round(headerMs / 100) / 10} s`; controller.abort(); }, headerMs);
    let stallTimer = null;
    let data = null;
    let firstByteMs = 0;
    let offset = 0;
    try {
      const response = await native.fetch(candidate.url, {
        method: "GET",
        headers: { Range: `bytes=${start}-${end}` },
        credentials: "omit",
        mode: "cors",
        cache: "no-store",
        signal: controller.signal
      });
      clearTimeout(headerTimer);
      headerTimer = null;
      firstByteMs = native.now() - began;
      if (response.status === 416) throw new TransferError("range not satisfiable", { status: 416 });
      // A 403 for an address past its deadline says nothing about the host: the address is
      // stale, and bilibili's player will fetch a new one.
      if (response.status === 403 && util.expired(candidate.url)) throw new TransferError("address expired", { status: 403, expired: true });
      // 429 and 412 (bilibili's own "too many requests") are always rate limiting. A 403 from
      // a host that has already served this page well is too; a 403 from a host never used
      // is just a host that cannot serve the file.
      const limited = response.status === 429 || response.status === 412;
      if (limited || (response.status === 403 && entry.requests > 0)) bw.guard.rateLimited(host, response.status);
      if (limited) throw new TransferError(`HTTP ${response.status}`, { status: response.status });
      if (response.status === 403 || response.status === 404) throw new TransferError(`HTTP ${response.status}`, { hard: true, status: response.status });
      if (response.status !== 206) {
        // A server that ignores Range would send the whole file; that host is useless here.
        throw new TransferError(`HTTP ${response.status} instead of 206`, { hard: response.status === 200, status: response.status });
      }
      const range = util.parseContentRange(response.headers.get("content-range"));
      if (!range || range.start !== start) throw new TransferError("bad Content-Range", { hard: true });
      if (range.total !== null) {
        if (file.total !== null && file.total !== range.total) throw new TransferError("file size differs from other hosts", { hard: true });
        if (file.total === null) file.total = range.total;
      }
      const wantedEnd = file.total !== null ? Math.min(end, file.total - 1) : end;
      if (range.end !== wantedEnd) throw new TransferError("short Content-Range", { hard: false });
      if (!file.contentType) file.contentType = response.headers.get("content-type") || "";

      const length = wantedEnd - start + 1;
      data = new Uint8Array(length);
      const reader = response.body.getReader();
      const allowedMs = Math.max(6000, (length / MIN_SPEED_FOR_TIMEOUT) * 1000);
      stallTimer = setTimeout(() => {
        abortReason = `too slow: ${Math.round(offset / 1024)} of ${Math.round(length / 1024)} KB in ${Math.round(allowedMs / 1000)} s`;
        controller.abort();
      }, allowedMs);
      for (;;) {
        const { done, value } = await reader.read();
        if (done) break;
        if (offset + value.byteLength > length) {
          // What this host sent before cannot be trusted either.
          if (offset > 0) feed?.spoil();
          offset = 0;
          throw new TransferError("more bytes than asked for", { hard: true });
        }
        data.set(value, offset);
        feed?.add(start + offset, data.subarray(offset, offset + value.byteLength));
        offset += value.byteLength;
        stats.addBytes(value.byteLength);
      }
      if (offset !== length) throw new TransferError(`body ended after ${offset} of ${length} bytes`);
      hosts.success(host, length, native.now() - began, firstByteMs);
      return data;
    } catch (error) {
      if (outerSignal?.aborted) throw util.abortError();
      const transfer = error instanceof TransferError ? error : new TransferError(controller.signal.aborted ? abortReason || "timed out" : String(error?.message || error));
      if (data && offset > 0 && !transfer.hard) transfer.partial = data.subarray(0, offset);
      // The body broke off after bytes arrived, and no timer of ours stopped it: a dropped connection.
      transfer.cut = Boolean(transfer.partial) && !abortReason;
      transfer.host = host;
      if (transfer.status !== 416 && !transfer.expired) hosts.failure(host, transfer.message, { hard: transfer.hard, cut: transfer.cut });
      throw transfer;
    } finally {
      if (headerTimer) clearTimeout(headerTimer);
      if (stallTimer) clearTimeout(stallTimer);
      outerSignal?.removeEventListener("abort", abortFromOuter);
      entry.inflight -= 1;
    }
  }

  const joinBytes = (head, tail) => {
    const out = new Uint8Array(head.byteLength + tail.byteLength);
    out.set(head, 0);
    out.set(tail, head.byteLength);
    return out;
  };

  // A piece with retries on other hosts, and a duplicate on a second host when the first
  // one is much slower than expected (the slowest piece decides when the player gets data).
  // Bytes that arrived before a host broke off are kept, and the retry asks for the rest.
  async function fetchPiece(file, candidates, start, end, ref, signal, feed) {
    const tried = new Set();
    let lastError = null;
    let head = null;
    // For the developer timing: when the piece was asked for, how long it waited for a
    // connection the first time, and which copy brought it in.
    const began = native.now();
    const priority = ref.priority;
    let waitMs = null;
    const meta = { hedged: false, backupWon: false, winner: "", ref, feed };
    for (let attempt = 0; attempt < MAX_ATTEMPTS; attempt += 1) {
      // The engine stepped aside (network trouble, repeated errors): no more retries.
      if (attempt > 0 && bw.guard.paused()) break;
      const release = await slots.acquire(ref, signal);
      if (waitMs === null) waitMs = native.now() - began;
      try {
        let candidate = hosts.pick(candidates, tried, {
          explore: ref.priority === "low" && attempt === 0,
          bytes: ref.priority === "urgent" ? end - start + 1 : 0
        });
        if (!candidate) {
          tried.clear();
          candidate = hosts.pick(candidates) || candidates[0];
        }
        tried.add(candidate.host);
        const from = start + (head ? head.byteLength : 0);
        const rest = await hedged(file, candidates, candidate, from, end, signal, tried, ref.priority === "urgent", meta);
        const data = head ? joinBytes(head, rest) : rest;
        bw.timing.add("piece", {
          ms: Math.round(native.now() - began), waitMs: Math.round(waitMs), bytes: data.byteLength, priority,
          attempts: attempt + 1, hedged: meta.hedged, backupWon: meta.backupWon, resumedBytes: head ? head.byteLength : 0, host: meta.winner,
          explored: Boolean(candidate.explored)
        });
        return data;
      } catch (error) {
        if (signal?.aborted || error?.name === "AbortError") throw util.abortError();
        if (error?.status === 416 || error?.expired) throw error;
        if (error?.partial?.byteLength) {
          head = head ? joinBytes(head, error.partial) : error.partial;
          stats.counters.resumedPieces += 1;
          // A dropped connection leaves the host usable: the rest is asked of it again first.
          if (error.cut && error.host && hosts.get(error.host).cooldownUntil <= Date.now()) tried.delete(error.host);
          bw.log("resume", file.key, start, "from", start + head.byteLength);
        }
        lastError = error;
      } finally {
        release();
      }
    }
    throw lastError || new TransferError("no host could serve this range");
  }

  function hedged(file, candidates, candidate, start, end, signal, tried, urgent = false, meta = {}) {
    return new Promise((resolve, reject) => {
      const racers = [];
      let settled = false;
      let failures = 0;
      let timer = null;
      let partial = null;
      const finish = (fn, value) => {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        for (const racer of racers) racer.controller.abort();
        fn(value);
      };
      const launch = (choice, release, backup = false) => {
        const controller = new AbortController();
        const onAbort = () => controller.abort();
        signal?.addEventListener("abort", onAbort, { once: true });
        const racer = { controller };
        racers.push(racer);
        requestPiece(file, choice, start, end, controller.signal, urgent ? timeouts.urgentHeaderMs : timeouts.headerMs, meta.feed).then(
          (data) => {
            if (!settled) Object.assign(meta, { winner: choice.host, backupWon: backup });
            finish(resolve, data);
          },
          (error) => {
            failures += 1;
            // Of the copies that broke off, the one that got furthest is kept.
            if (error?.partial && (!partial || error.partial.byteLength > partial.byteLength)) partial = error.partial;
            if (failures >= racers.length) {
              if (partial && error && typeof error === "object") error.partial = partial;
              finish(reject, error);
            }
          }
        ).finally(() => {
          signal?.removeEventListener("abort", onAbort);
          release?.();
        });
      };
      launch(candidate, null);
      const speed = Math.max(hosts.get(candidate.host).speed, 0.2); // bytes per ms; 0.2 ≈ 200 KB/s
      const expectedMs = (end - start + 1) / speed;
      // The player is waiting at startup, so a backup copy starts much sooner then.
      const delay = urgent ? Math.min(4000, expectedMs * 1.5 + 400) : Math.min(15000, expectedMs * 2.5 + 1200);
      timer = setTimeout(() => {
        if (settled) return;
        const other = hosts.pick(candidates, new Set([...tried]), { bytes: urgent ? end - start + 1 : 0 });
        if (!other) return;
        const release = slots.tryAcquire(meta.ref?.priority);
        if (!release) return;
        tried.add(other.host);
        bw.log("hedge", file.key, start, end, candidate.host, "→", other.host);
        meta.hedged = true;
        launch(other, release, true);
      }, delay);
      signal?.addEventListener("abort", () => finish(reject, util.abortError()), { once: true });
    });
  }

  // ---------------------------------------------------------------------------------
  // The bytes of a piece that is still loading, from its first byte without a gap. Every
  // copy of a piece (a backup, a retry that goes on where one broke off) asks for the same
  // bytes of the same file, so each only adds what lies past what is already there, and
  // nothing is given twice or out of place. `spoils` counts the times a host turned out to
  // be sending wrong data: what was read before then must not be continued.
  // ---------------------------------------------------------------------------------
  function createFeed(start) {
    let parts = [];
    let waiting = [];
    const wake = () => {
      const list = waiting;
      waiting = [];
      for (const resolve of list) resolve();
    };
    const feed = {
      length: 0,
      spoils: 0,
      add(position, bytes) {
        const skip = start + feed.length - position;
        if (skip < 0 || skip >= bytes.byteLength) return;
        const fresh = bytes.subarray(skip);
        parts.push(fresh);
        feed.length += fresh.byteLength;
        wake();
      },
      spoil() {
        parts = [];
        feed.length = 0;
        feed.spoils += 1;
        wake();
      },
      // A copy of bytes [from, to) of the piece, which must have arrived.
      read(from, to) {
        const out = new Uint8Array(to - from);
        let at = 0;
        for (const part of parts) {
          const begin = Math.max(from, at);
          const stop = Math.min(to, at + part.byteLength);
          if (stop > begin) out.set(part.subarray(begin - at, stop - at), begin - from);
          at += part.byteLength;
          if (at >= to) break;
        }
        return out;
      },
      changed: () => new Promise((resolve) => waiting.push(resolve)),
      // The finished piece is held by the cache from here on.
      end() {
        parts = [];
        wake();
      }
    };
    return feed;
  }

  // ---------------------------------------------------------------------------------
  // Cache entries: a piece of one file, loading or loaded.
  // ---------------------------------------------------------------------------------
  function createEntry(file, candidates, start, end, priority) {
    if (!Number.isInteger(start) || !Number.isInteger(end)) {
      // Never ask a server for part of a byte; round inwards and say so in the log.
      bw.log("fractional range", start, end);
      start = Math.ceil(start);
      end = Math.floor(end);
    }
    const controller = new AbortController();
    const ref = { priority };
    const feed = createFeed(start);
    const entry = { start, end, data: null, done: false, failed: false, waiters: 0, lastUse: Date.now(), controller, ref, feed, promise: null };
    entry.promise = fetchPiece(file, candidates, start, end, ref, controller.signal, feed).then(
      (data) => {
        entry.done = true;
        feed.end();
        // The file may be shorter than this piece claimed; keep what really exists.
        entry.end = start + data.byteLength - 1;
        if (files.get(file.key) === file && file.entries.includes(entry)) {
          entry.data = data;
          cachedBytes += data.byteLength;
          evict();
        }
        return data;
      },
      (error) => {
        entry.failed = true;
        dropEntry(file, entry);
        throw error;
      }
    );
    // Errors are handled by whoever waits on the entry; this only silences prefetches.
    entry.promise.catch(() => {});
    file.entries.push(entry);
    return entry;
  }

  function findEntry(file, position) {
    return file.entries.find((entry) => !entry.failed && entry.start <= position && entry.end >= position) || null;
  }

  function nextEntryStart(file, position) {
    let next = Infinity;
    for (const entry of file.entries) if (!entry.failed && entry.start > position && entry.start < next) next = entry.start;
    return next;
  }

  // The pieces that make up [start, end]: cached or loading entries where they exist, new
  // ones for the gaps between them. A gap is cut into as many pieces as there are threads
  // right now (fewer after rate limiting); at startup one thread is left free so a backup
  // copy of a slow piece can start at once.
  function plan(file, candidates, start, end, priority) {
    const pieces = [];
    const available = bw.guard.threads();
    const threads = priority === "urgent" ? Math.max(1, available - 1) : available;
    const minChunk = pieceSize(priority);
    let position = start;
    while (position <= end) {
      const entry = findEntry(file, position);
      if (entry) {
        const pieceEnd = Math.min(entry.end, end);
        pieces.push({ entry, from: position - entry.start, length: pieceEnd - position + 1 });
        position = pieceEnd + 1;
        continue;
      }
      const gapEnd = Math.min(end, nextEntryStart(file, position) - 1);
      const gapLength = gapEnd - position + 1;
      const count = Math.max(1, Math.min(threads, Math.ceil(gapLength / minChunk)));
      // Round piece sizes up to 16 KiB so neighbouring requests line up.
      const size = Math.ceil(gapLength / count / 16384) * 16384;
      for (let pieceStart = position; pieceStart <= gapEnd; pieceStart += size) {
        const pieceEnd = Math.min(gapEnd, pieceStart + size - 1);
        const created = createEntry(file, candidates, pieceStart, pieceEnd, priority);
        pieces.push({ entry: created, from: 0, length: pieceEnd - pieceStart + 1 });
      }
      position = gapEnd + 1;
    }
    return pieces;
  }

  // How far past `end` to load ahead: up to the buffer length setting (45 seconds unless
  // changed) past the playback position, counted in this stream's bytes per second. When
  // the bit rate is not known yet, twice the request, between 2 and 24 MB.
  function prefetchWindow(file, end, requested) {
    const rate = bw.media.bytesPerSecond(file.key, file.total);
    const cap = budget() * FILE_SHARE;
    if (rate <= 0) return Math.min(24 * MB, Math.max(2 * MB, requested * 2));
    const played = playedBytes(file);
    const target = (played === null ? end : played) + bw.settings.bufferSeconds * rate;
    return Math.min(cap, Math.max(2 * MB, target - end));
  }

  // After a seek, pieces loaded ahead for the old position are only in the way: those not
  // finished yet that lie before the new request or past the new window are stopped.
  function dropStalePrefetch(file, start, limit) {
    for (const entry of [...file.entries]) {
      if (entry.done || entry.waiters > 0 || entry.ref.priority !== "low") continue;
      if (entry.end >= start && entry.start <= limit) continue;
      entry.controller.abort();
      dropEntry(file, entry);
    }
  }

  // Load ahead of what the player asked for, at low priority, so its next request is
  // already on the way. Stops at the file end and at the buffer length setting.
  function prefetchAfter(file, candidates, start, end, requested) {
    if (file.total === null) return;
    let ahead = prefetchWindow(file, end, requested);
    if (file.rampUntil && Date.now() < file.rampUntil) {
      const rate = bw.media.bytesPerSecond(file.key, file.total);
      ahead = Math.min(ahead, rate > 0 ? Math.max(MB, ramp.seconds * rate) : 2 * MB);
    }
    dropStalePrefetch(file, start, end + ahead);
    if (!bw.settings.prefetch || bw.media.prefetchHeld()) return;
    let position = end + 1;
    if (position >= file.total) return;
    // Whole bytes only: the window comes from the playback position and the bit rate, both
    // fractional, and a Range of "bytes=12.75-..." is refused by strict servers (as a CORS
    // error), misread by others, and needs a preflight request in any case.
    const limit = Math.floor(Math.min(file.total - 1, end + ahead));
    while (position <= limit) {
      const entry = findEntry(file, position);
      if (entry) { position = entry.end + 1; continue; }
      const gapEnd = Math.min(limit, nextEntryStart(file, position) - 1);
      const size = pieceSize("low");
      for (let pieceStart = position; pieceStart <= gapEnd; pieceStart += size) {
        createEntry(file, candidates, pieceStart, Math.min(gapEnd, pieceStart + size - 1), "low");
      }
      position = gapEnd + 1;
    }
  }

  // ---------------------------------------------------------------------------------
  // The public call.
  // ---------------------------------------------------------------------------------
  // With `progressive`, a request the player is stalled on is answered as soon as the first
  // byte of its first piece is in, and that piece is passed on as it arrives.
  async function fetchRange({ key, candidates, start, end = null, signal = null, progressive = false }) {
    if (!candidates?.length) throw new TransferError("no candidates");
    const began = native.now();
    const file = fileState(key);
    const used = [];
    // Let go of every entry this request holds. On abort, pieces nobody else waits for stop
    // downloading; a finished or prefetched piece stays in the cache.
    const releaseAll = (aborting) => {
      signal?.removeEventListener("abort", onAbort);
      for (const entry of used) {
        entry.waiters -= 1;
        if (aborting && entry.waiters <= 0 && !entry.done && entry.ref.priority !== "low") {
          entry.controller.abort();
          dropEntry(file, entry);
        }
      }
      used.length = 0;
    };
    const onAbort = () => releaseAll(true);
    if (signal?.aborted) throw util.abortError();
    signal?.addEventListener("abort", onAbort, { once: true });
    // The first request for a file, and one that does not follow on from the last (a
    // seek), is what the player is stalled on: it goes ahead of everything else, in
    // smaller pieces. One already in the cache needs none of that.
    const cached = findEntry(file, start);
    const startup = (file.lastEnd === undefined || start !== file.lastEnd + 1) && !cached?.done;
    const priority = startup ? "urgent" : "high";
    const streaming = progressive && priority === "urgent";
    // Rejects when the player gives up, also while another request keeps the piece loading.
    const aborted = new Promise((_resolve, reject) => {
      if (streaming) signal?.addEventListener("abort", () => reject(util.abortError()), { once: true });
    });
    aborted.catch(() => {});
    // Waits until the piece has bytes past `offset` (counted from its start) or is finished;
    // throws when it cannot be had.
    const arrival = async (entry, offset) => {
      while (!entry.done && entry.feed.length <= offset) await Promise.race([entry.feed.changed(), entry.promise, aborted]);
    };
    // Whether any piece was still to be downloaded when it was taken on (the first piece of
    // a file whose size is unknown is awaited before the rest is planned, and is no cache hit).
    let downloaded = false;
    const adopt = (pieces) => {
      for (const piece of pieces) {
        piece.entry.waiters += 1;
        piece.entry.lastUse = Date.now();
        if (piece.entry.done) stats.counters.cacheHits += 1;
        else { downloaded = true; slots.boost(piece.entry.ref, priority); }
        used.push(piece.entry);
      }
      return pieces;
    };

    let pieces = [];
    if (file.total === null) {
      // The size is unknown until one host answers; ask for the first piece alone.
      const probe = pieceSize(priority);
      const probeEnd = end === null ? start + probe - 1 : Math.min(end, start + probe - 1);
      const first = adopt(plan(file, candidates, start, probeEnd, priority));
      try {
        if (streaming) await arrival(first[0].entry, first[0].from);
        else await Promise.all(first.map((piece) => piece.entry.promise));
        if (file.total === null) throw new TransferError("server did not report the file size");
      } catch (error) {
        releaseAll(false);
        throw error;
      }
      pieces = first;
    }
    if (start >= file.total) {
      releaseAll(false);
      throw new TransferError("range not satisfiable", { status: 416 });
    }
    const last = Math.min(end === null ? file.total - 1 : end, file.total - 1);
    // A first piece still loading may reach past the file end it has just learned.
    for (const piece of pieces) piece.length = Math.min(piece.length, Math.min(piece.entry.end, last) - piece.entry.start + 1 - piece.from);
    const covered = pieces.reduce((sum, piece) => sum + piece.length, 0);
    if (start + covered <= last) pieces = pieces.concat(adopt(plan(file, candidates, start + covered, last, priority)));
    file.lastEnd = last;
    file.lastStart = start;
    if (priority === "urgent" && ramp.ms > 0) {
      file.rampUntil = Date.now() + ramp.ms;
      clearTimeout(file.rampTimer);
      // When the short stretch is over, load the rest past the player's latest request
      // (a later seek starts its own short stretch and replaces this timer).
      file.rampTimer = setTimeout(() => {
        file.rampUntil = 0;
        if (files.get(file.key) !== file) return;
        prefetchAfter(file, candidates, file.lastStart, file.lastEnd, file.lastEnd - file.lastStart + 1);
      }, ramp.ms);
    }
    prefetchAfter(file, candidates, start, last, last - start + 1);
    const fromCache = !downloaded;
    // What the player is stalled on is only answered once its first piece is in: if that
    // piece cannot be had, the error comes before any answer, and the player's own request
    // goes out the ordinary way instead.
    // Passed on as it arrives, it needs only its first byte for that.
    const live = streaming && pieces.length && !pieces[0].entry.done ? pieces[0] : null;
    if (priority === "urgent" && pieces.length && !pieces[0].entry.done) {
      try {
        if (live) await arrival(live.entry, live.from);
        else await pieces[0].entry.promise;
      } catch (error) {
        releaseAll(true);
        throw error;
      }
    }
    stats.counters.acceleratedRequests += 1;

    const cleanup = () => releaseAll(false);
    // Developer timing: how long the player waited for the first bytes and for all of them.
    let firstByteMs = null;
    const timed = () => {
      const sample = {
        ms: Math.round(native.now() - began), firstByteMs: Math.round(firstByteMs ?? native.now() - began),
        bytes: last - start + 1, priority, fromCache, pieces: pieces.length
      };
      bw.timing.add("request", sample);
      bw.compare?.noteEngine?.(sample);
    };
    const slice = async (piece) => {
      const data = await piece.entry.promise;
      return data.subarray(piece.from, piece.from + piece.length);
    };

    // How much of the live piece the player has been given.
    let sent = 0;
    let spoils = 0;
    const flow = async (piece) => {
      const { entry } = piece;
      await arrival(entry, piece.from + sent);
      if (sent === 0) spoils = entry.feed.spoils;
      else if (entry.feed.spoils !== spoils) throw new TransferError("a host sent wrong data");
      const stop = piece.from + piece.length;
      const part = entry.done
        ? (await entry.promise).subarray(piece.from + sent, stop)
        : entry.feed.read(piece.from + sent, Math.min(stop, entry.feed.length));
      sent += part.byteLength;
      return part;
    };

    let index = 0;
    const stream = () => new ReadableStream({
      async pull(controller) {
        try {
          if (index >= pieces.length) {
            cleanup();
            timed();
            controller.close();
            return;
          }
          const piece = pieces[index];
          const part = piece === live ? await flow(piece) : await slice(piece);
          if (firstByteMs === null) firstByteMs = native.now() - began;
          if (piece !== live || sent >= piece.length) index += 1;
          stats.counters.acceleratedBytes += part.byteLength;
          controller.enqueue(part);
        } catch (error) {
          cleanup();
          // The player already has the answer's start, so it sees this as a broken download.
          if (live && error?.name !== "AbortError") bw.recordError("stream", error?.host || "", error?.message || String(error));
          controller.error(error);
        }
      },
      cancel() {
        releaseAll(true);
      }
    });
    const body = async () => {
      try {
        const parts = await Promise.all(pieces.map(slice));
        const out = new Uint8Array(last - start + 1);
        let offset = 0;
        for (const part of parts) { out.set(part, offset); offset += part.byteLength; }
        stats.counters.acceleratedBytes += out.byteLength;
        return out;
      } finally {
        cleanup();
      }
    };
    return { total: file.total, start, end: last, contentType: file.contentType || "video/mp4", stream, body };
  }

  // What the cache holds: its size and limit, and how many seconds past the playback
  // position are loaded without a gap, for the stream that has the fewest (the video and
  // the audio both have to be there to play).
  function memorySnapshot() {
    let aheadSeconds = null;
    const now = Date.now();
    for (const file of files.values()) {
      if (now - file.lastUse > 20000 || file.total === null) continue;
      const rate = bw.media.bytesPerSecond(file.key, file.total);
      const played = playedBytes(file);
      if (rate <= 0 || played === null) continue;
      let position = Math.floor(played);
      for (;;) {
        const entry = file.entries.find((item) => item.done && item.data && item.start <= position && item.end >= position);
        if (!entry) break;
        position = entry.end + 1;
      }
      const seconds = Math.max(0, (position - played) / rate);
      aheadSeconds = aheadSeconds === null ? seconds : Math.min(aheadSeconds, seconds);
    }
    return { bytes: cachedBytes, budget: budget(), aheadSeconds: aheadSeconds === null ? null : Math.round(aheadSeconds) };
  }

  bw.transfer = Object.freeze({
    memorySnapshot,
    fetchRange,
    TransferError,
    _files: files,
    cacheSize: () => cachedBytes,
    cacheBudget: budget,
    limits,
    prefetchWindow,
    pieceSize,
    ramp,
    timeouts
  });
})(globalThis);
