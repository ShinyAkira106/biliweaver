// Engine tests in Node: the page modules run in a VM context with a simulated set of CDN
// hosts behind fetch. Run with `node tests/engine-test.mjs`.
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import vm from "node:vm";
import assert from "node:assert/strict";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const FILE_SIZE = 8 * 1024 * 1024 + 12345;
const fileBytes = new Uint8Array(FILE_SIZE);
for (let i = 0; i < FILE_SIZE; i += 1) fileBytes[i] = (i * 31 + (i >> 9)) & 255;
const PATH = "/upgcxcode/12/34/56789/56789-1-30080.m4s";
const QUERY = "?deadline=1&upsig=abc&os=cosbv";

// host → behaviour
let cdn = {};
let requests = [];
let nativeCalls = [];
function resetCdn(map) {
  cdn = map;
  requests = [];
  nativeCalls = [];
}

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

let nextPlaylist = "";
async function fakeFetch(input, init = {}) {
  const url = new URL(typeof input === "string" ? input : input.url);
  nativeCalls.push(url.href);
  if (url.pathname.endsWith(".m3u8")) return new Response(nextPlaylist, { headers: { "content-type": "application/vnd.apple.mpegurl" } });
  if (url.pathname.includes("playurl")) {
    return new Response(JSON.stringify(playurlAnswer), { headers: { "content-type": "application/json" } });
  }
  const behaviour = cdn[url.hostname];
  const range = new Headers(init.headers).get("range");
  requests.push({ host: url.hostname, range });
  if (init.signal?.aborted) throw new DOMException("aborted", "AbortError");
  if (!behaviour) throw new TypeError("Failed to fetch");
  // The wait for an answer ends early when the request is called off, as in a browser.
  await new Promise((resolve, reject) => {
    const timer = setTimeout(resolve, behaviour.latency ?? 5);
    init.signal?.addEventListener("abort", () => { clearTimeout(timer); reject(new DOMException("aborted", "AbortError")); }, { once: true });
  });
  if (behaviour.status) return new Response("no", { status: behaviour.status });
  // A strict server, like some of bilibili's: a Range that is not whole bytes is refused.
  if (behaviour.strict && range && !/^bytes=\d+-\d*$/.test(range)) return new Response("bad range", { status: 400 });
  const size = behaviour.size ?? FILE_SIZE;
  let start = 0;
  let end = size - 1;
  const match = /bytes=(\d+)-(\d*)/.exec(range || "");
  if (match && !behaviour.ignoreRange) {
    start = Number(match[1]);
    end = Math.min(size - 1, match[2] ? Number(match[2]) : size - 1);
  }
  // extra: the server sends that many bytes more than the range it announced.
  const body = fileBytes.slice(start, end + 1 + (behaviour.extra ?? 0));
  const bps = behaviour.bps ?? 200 * 1024 * 1024;
  // cutAfter: the connection breaks once that many bytes are sent (cuts: how many times).
  const cut = behaviour.cutAfter && (behaviour.cuts ?? Infinity) > 0;
  if (cut && behaviour.cuts !== undefined) behaviour.cuts -= 1;
  const stream = new ReadableStream({
    async start(controller) {
      const step = 64 * 1024;
      for (let offset = 0; offset < body.length; offset += step) {
        if (init.signal?.aborted) { controller.error(new DOMException("aborted", "AbortError")); return; }
        const part = body.slice(offset, offset + step);
        await sleep((part.length / bps) * 1000);
        controller.enqueue(part);
        if (cut && offset + part.length >= behaviour.cutAfter) {
          await sleep(10);
          controller.error(new TypeError("network error"));
          return;
        }
      }
      controller.close();
    }
  });
  const headers = { "content-type": "video/mp4" };
  if (match && !behaviour.ignoreRange) headers["content-range"] = `bytes ${start}-${end}/${size}`;
  return new Response(stream, { status: match && !behaviour.ignoreRange ? 206 : 200, headers });
}

const playurlAnswer = {
  code: 0,
  data: {
    dash: {
      video: [{
        id: 80,
        baseUrl: `https://upos-sz-mirrorcos.bilivideo.com${PATH}${QUERY}`,
        backupUrl: [`https://upos-sz-mirrorali.bilivideo.com${PATH}${QUERY}`, `https://cn-backup-01.bilivideo.com${PATH}${QUERY}`]
      }]
    }
  }
};

class FakeXHR extends EventTarget {}
FakeXHR.prototype.open = function open() {};
FakeXHR.prototype.send = function send() {};
FakeXHR.prototype.setRequestHeader = function setRequestHeader() {};
FakeXHR.prototype.abort = function abort() {};

const storage = new Map();
const context = vm.createContext({
  console, setTimeout, clearTimeout, setInterval, clearInterval, URL, Headers, Response, Request, ReadableStream,
  AbortController, DOMException, TextDecoder, TextEncoder, Blob, Event, EventTarget, CustomEvent,
  performance, Promise, Uint8Array, ArrayBuffer, JSON, Math, Date, Map, Set, WeakMap, Object, Array, Number, String, Error, TypeError, RegExp, Symbol,
  ProgressEvent: class ProgressEvent extends Event { constructor(type, init = {}) { super(type); Object.assign(this, init); } },
  fetch: fakeFetch,
  XMLHttpRequest: FakeXHR,
  RTCPeerConnection: class FakeRTCPeerConnection {},
  location: { href: "https://www.bilibili.com/video/BV1test", hostname: "www.bilibili.com" },
  localStorage: { getItem: (key) => storage.get(key) ?? null, setItem: (key, value) => storage.set(key, String(value)), removeItem: (key) => storage.delete(key) },
  document: new EventTarget(),
  __BILIWEAVER_TEST__: true
});
context.globalThis = context;
context.window = context;
for (const file of ["shared/settings.js", "page/core.js", "page/transfer.js", "page/intercept.js", "page/vod.js", "page/live.js", "page/selftest.js", "page/compare.js"]) {
  vm.runInContext(readFileSync(join(root, file), "utf8"), context, { filename: file });
}
const bw = context.__biliweaver;
const setSettings = (patch) => context.document.dispatchEvent(new CustomEvent("biliweaver:settings", { detail: JSON.stringify({ ...context.BiliweaverSettings.DEFAULTS, ...patch }) }));
setSettings({});
await bw.ready;

const mediaUrl = `https://upos-sz-mirrorcos.bilivideo.com${PATH}${QUERY}`;
const pageFetch = (url, init) => context.fetch(url, init);
const bytesOf = async (response) => new Uint8Array(await response.arrayBuffer());
const same = (actual, start, end) => {
  assert.equal(actual.length, end - start + 1, "length");
  for (let i = 0; i < actual.length; i += 4099) assert.equal(actual[i], fileBytes[start + i], `byte ${start + i}`);
  assert.equal(actual[actual.length - 1], fileBytes[end], "last byte");
};
const fresh = async () => {
  // Let downloads left over from the previous test finish first.
  for (let i = 0; i < 100 && (bw.slots.inUse || bw.slots.queued); i += 1) await sleep(50);
  bw.transfer._files.clear();
  bw.vod.alternates.clear();
  bw.hosts.reset();
};

const healthy = () => ({
  "upos-sz-mirrorcos.bilivideo.com": { bps: 40 * 1024 * 1024 },
  "upos-sz-mirrorali.bilivideo.com": { bps: 40 * 1024 * 1024 },
  "upos-sz-mirrorhw.bilivideo.com": { bps: 40 * 1024 * 1024 },
  "upos-sz-mirror08c.bilivideo.com": { bps: 40 * 1024 * 1024 }
});

const tests = [];
const test = (name, fn) => tests.push([name, fn]);

test("splits one range into parallel pieces on several hosts", async () => {
  await fresh();
  resetCdn(healthy());
  setSettings({ prefetch: false });
  const response = await pageFetch(mediaUrl, { headers: { Range: "bytes=0-4194303" } });
  assert.equal(response.status, 206);
  assert.equal(response.headers.get("content-range"), `bytes 0-4194303/${FILE_SIZE}`);
  same(await bytesOf(response), 0, 4194303);
  const pieceRequests = requests.filter((item) => item.range);
  assert.ok(pieceRequests.length >= 4, `expected several pieces, got ${pieceRequests.length}`);
  assert.ok(new Set(pieceRequests.map((item) => item.host)).size >= 2, "expected more than one host");
});

test("a host answering 403 is cooled down and the bytes still arrive", async () => {
  await fresh();
  resetCdn({ ...healthy(), "upos-sz-mirrorali.bilivideo.com": { status: 403 } });
  setSettings({ prefetch: false });
  const response = await pageFetch(mediaUrl, { headers: { Range: "bytes=1000-3000000" } });
  same(await bytesOf(response), 1000, 3000000);
  const ali = bw.hosts.snapshot().find((item) => item.host === "upos-sz-mirrorali.bilivideo.com");
  assert.ok(!ali || ali.cooling, "403 host should be cooling");
});

test("a host reporting a different file size is never trusted", async () => {
  await fresh();
  resetCdn({ ...healthy(), "upos-sz-mirrorhw.bilivideo.com": { size: FILE_SIZE - 1 } });
  setSettings({ prefetch: false, threads: 16 });
  const response = await pageFetch(mediaUrl, { headers: { Range: "bytes=0-2097151" } });
  same(await bytesOf(response), 0, 2097151);
});

test("open-ended range runs to the end of the file", async () => {
  await fresh();
  resetCdn(healthy());
  setSettings({ prefetch: false });
  const response = await pageFetch(mediaUrl, { headers: { Range: `bytes=${FILE_SIZE - 900000}-` } });
  assert.equal(response.headers.get("content-range"), `bytes ${FILE_SIZE - 900000}-${FILE_SIZE - 1}/${FILE_SIZE}`);
  same(await bytesOf(response), FILE_SIZE - 900000, FILE_SIZE - 1);
});

test("a request without Range gets the whole file with status 200", async () => {
  await fresh();
  resetCdn(healthy());
  setSettings({ prefetch: false });
  const response = await pageFetch(mediaUrl);
  assert.equal(response.status, 200);
  same(await bytesOf(response), 0, FILE_SIZE - 1);
});

test("prefetch answers the next sequential request from the cache", async () => {
  await fresh();
  resetCdn(healthy());
  setSettings({ prefetch: true });
  const hitsBefore = bw.stats.counters.cacheHits;
  await bytesOf(await pageFetch(mediaUrl, { headers: { Range: "bytes=0-1048575" } }));
  await sleep(300);
  const before = requests.length;
  same(await bytesOf(await pageFetch(mediaUrl, { headers: { Range: "bytes=1048576-2097151" } })), 1048576, 2097151);
  // New requests may only be the prefetch moving further ahead, never the range itself.
  const overlapping = requests.slice(before).filter((item) => Number(/bytes=(\d+)-(\d+)/.exec(item.range)?.[2]) >= 1048576 && Number(/bytes=(\d+)-/.exec(item.range)?.[1]) <= 2097151);
  assert.equal(overlapping.length, 0, `second range was fetched again: ${JSON.stringify(overlapping)}`);
  assert.ok(bw.stats.counters.cacheHits > hitsBefore);
});

test("a very slow host is raced by a second one", async () => {
  await fresh();
  resetCdn({
    "upos-sz-mirrorcos.bilivideo.com": { bps: 30 * 1024 },
    "upos-sz-mirrorali.bilivideo.com": { bps: 30 * 1024 * 1024 }
  });
  setSettings({ prefetch: false, cdn: "original", threads: 2 });
  bw.vod.scan(playurlAnswer);
  // The slow host looks like the fastest one, so it is picked first and has to be raced.
  bw.hosts.success("upos-sz-mirrorcos.bilivideo.com", 10 * 1024 * 1024, 100);
  bw.hosts.success("upos-sz-mirrorali.bilivideo.com", 1024 * 1024, 100);
  bw.hosts.failure("cn-backup-01.bilivideo.com", "test");
  const began = Date.now();
  same(await bytesOf(await pageFetch(mediaUrl, { headers: { Range: "bytes=0-524287" } })), 0, 524287);
  assert.ok(Date.now() - began < 6000, `took ${Date.now() - began} ms`);
  // At startup the range comes as a small first piece and the rest; each one that went to
  // the slow host was raced on the fast one.
  const order = requests.map((item) => item.host);
  assert.equal(order[0], "upos-sz-mirrorcos.bilivideo.com");
  for (let i = 0; i < order.length; i += 2) assert.deepEqual(order.slice(i, i + 2), ["upos-sz-mirrorcos.bilivideo.com", "upos-sz-mirrorali.bilivideo.com"], JSON.stringify(order));
});

test("aborting the request rejects with AbortError", async () => {
  await fresh();
  resetCdn({ "upos-sz-mirrorcos.bilivideo.com": { bps: 200 * 1024 } });
  setSettings({ prefetch: false, cdn: "original" });
  const controller = new AbortController();
  const pending = pageFetch(mediaUrl, { headers: { Range: "bytes=0-4194303" }, signal: controller.signal }).then(bytesOf);
  setTimeout(() => controller.abort(), 100);
  await assert.rejects(pending, (error) => error.name === "AbortError");
});

test("switched off, requests go out untouched", async () => {
  await fresh();
  resetCdn(healthy());
  setSettings({ enabled: false });
  const response = await pageFetch(mediaUrl, { headers: { Range: "bytes=0-99" } });
  assert.equal(response.headers.get("x-biliweaver"), null);
  assert.deepEqual(requests.map((item) => item.host), ["upos-sz-mirrorcos.bilivideo.com"]);
  setSettings({});
});

test("play address answers add their backup hosts as candidates", async () => {
  await fresh();
  resetCdn(healthy());
  setSettings({ cdn: "original" });
  await (await pageFetch("https://api.bilibili.com/x/player/wbi/playurl?bvid=BV1test")).text();
  await sleep(20);
  const hostsFound = bw.vod.candidatesFor(mediaUrl).map((item) => item.host);
  assert.ok(hostsFound.includes("upos-sz-mirrorali.bilivideo.com"));
  assert.ok(hostsFound.includes("cn-backup-01.bilivideo.com"));
});

test("PCDN addresses are skipped when better ones exist", async () => {
  await fresh();
  setSettings({ cdn: "auto", avoidPcdn: true });
  const pcdn = `https://xy123x45x67x89xy.mcdn.bilivideo.cn:4483${PATH}${QUERY}`;
  bw.vod.scan({ baseUrl: pcdn, backupUrl: [mediaUrl] });
  const list = bw.vod.candidatesFor(pcdn);
  assert.notEqual(list[0].host, "xy123x45x67x89xy.mcdn.bilivideo.cn:4483");
  assert.ok(list.find((item) => item.host.startsWith("xy123")).penalty >= 4);
});

test("live play info prefers HLS fMP4 and keeps every host", async () => {
  setSettings({});
  const data = { playurl_info: { playurl: { stream: [
    { protocol_name: "http_stream", format: [{ format_name: "flv", codec: [{ url_info: [{ host: "https://a.bilivideo.com" }] }] }] },
    { protocol_name: "http_hls", format: [
      { format_name: "ts", codec: [{ url_info: [{ host: "https://b.bilivideo.com" }] }] },
      { format_name: "fmp4", codec: [{ url_info: [{ host: "https://c.bilivideo.com" }, { host: "https://d.bilivideo.com" }] }] }
    ] }
  ] } } };
  assert.equal(bw.live.transformPlayInfo(data), true);
  const streams = data.playurl_info.playurl.stream;
  assert.deepEqual(streams.map((item) => item.protocol_name), ["http_hls"]);
  assert.equal(streams[0].format[0].format_name, "fmp4");
  assert.equal(streams[0].format[0].codec[0].url_info.length, 2);
});

test("HLS playlists are parsed relative to their own address", async () => {
  const playlist = bw.live.parsePlaylist("#EXTM3U\n#EXT-X-MAP:URI=\"h1.m4s\"\n#EXTINF:1,\n100.m4s\n#EXTINF:1,\n101.m4s\n", "https://x.bilivideo.com/live-bvc/1/live_1/index.m3u8?sig=1");
  assert.equal(playlist.map, "https://x.bilivideo.com/live-bvc/1/live_1/h1.m4s");
  assert.equal(JSON.stringify(playlist.segments), JSON.stringify(["https://x.bilivideo.com/live-bvc/1/live_1/100.m4s", "https://x.bilivideo.com/live-bvc/1/live_1/101.m4s"]));
});

test("the route self test checks every candidate host and flags a wrong file size", async () => {
  await fresh();
  resetCdn({ ...healthy(), "upos-sz-mirrorhw.bilivideo.com": { size: FILE_SIZE + 10 }, "upos-sz-mirror08c.bilivideo.com": { status: 403 } });
  setSettings({});
  bw.vod.scan(playurlAnswer);
  const result = await bw.selfTest();
  assert.equal(result.ok, true);
  const byHost = Object.fromEntries(result.results.map((item) => [item.host, item]));
  assert.equal(byHost["upos-sz-mirrorcos.bilivideo.com"].ok, true);
  assert.equal(byHost["upos-sz-mirrorcos.bilivideo.com"].source, "bilibili");
  assert.equal(byHost["upos-sz-mirrorali.bilivideo.com"].ok, true);
  assert.equal(byHost["upos-sz-mirror08c.bilivideo.com"].error, "HTTP 403");
  assert.equal(byHost["upos-sz-mirrorhw.bilivideo.com"].error, "file size differs");
  assert.ok(byHost["upos-sz-mirroraliov.bilivideo.com"], "overseas mirrors are tested too");
  assert.equal(result.working, result.results.filter((item) => item.ok).length);
  assert.ok(result.results[0].ok, "working hosts come first");
  assert.ok(JSON.stringify(result).indexOf("upsig") < 0, "no signed addresses in the result");
  // The hosts that failed are cooled down for real requests too.
  assert.ok(bw.hosts.snapshot().find((item) => item.host === "upos-sz-mirror08c.bilivideo.com")?.cooling);
  assert.ok(bw.recentErrors().some((error) => error.host === "upos-sz-mirror08c.bilivideo.com"));
});

test("after repeated failures the engine steps aside for a while", async () => {
  await fresh();
  bw.guard.reset();
  const broken = Object.fromEntries(Object.keys(healthy()).map((host) => [host, { status: 500 }]));
  resetCdn(broken);
  setSettings({ prefetch: false, cdn: "original" });
  for (let i = 0; i < 5; i += 1) {
    bw.hosts.reset();
    const response = await pageFetch(mediaUrl, { headers: { Range: "bytes=0-99" } });
    assert.equal(response.headers.get("x-biliweaver"), null, "a failed attempt falls back to the browser");
  }
  assert.ok(bw.guard.paused(), "should pause after five failures in a row");
  assert.ok(bw.guard.snapshot().paused && bw.guard.snapshot().resumeInMs > 4 * 60 * 1000);
  resetCdn(healthy());
  await pageFetch(mediaUrl, { headers: { Range: "bytes=0-99" } });
  assert.deepEqual(requests.map((item) => item.host), ["upos-sz-mirrorcos.bilivideo.com"], "while paused the request goes out unchanged");
  context.document.dispatchEvent(new CustomEvent("biliweaver:resume"));
  assert.equal(bw.guard.paused(), false);
  bw.guard.reset();
});

test("rate limiting halves the threads", async () => {
  await fresh();
  bw.guard.reset();
  resetCdn({ ...healthy(), "upos-sz-mirrorali.bilivideo.com": { status: 429 }, "upos-sz-mirrorhw.bilivideo.com": { status: 429 }, "upos-sz-mirror08c.bilivideo.com": { status: 429 } });
  setSettings({ prefetch: false, threads: 8 });
  same(await bytesOf(await pageFetch(mediaUrl, { headers: { Range: "bytes=0-4194303" } })), 0, 4194303);
  assert.equal(bw.guard.snapshot().threadLimit, 4);
  assert.equal(bw.guard.threads(), 4);
  assert.ok(bw.recentErrors().some((error) => error.kind === "throttled"));
  bw.guard.reset();
});

test("HTTP 412 counts as rate limiting too", async () => {
  await fresh();
  bw.guard.reset();
  resetCdn({ ...healthy(), "upos-sz-mirrorali.bilivideo.com": { status: 412 }, "upos-sz-mirrorhw.bilivideo.com": { status: 412 }, "upos-sz-mirror08c.bilivideo.com": { status: 412 } });
  setSettings({ prefetch: false, threads: 8 });
  same(await bytesOf(await pageFetch(mediaUrl, { headers: { Range: "bytes=0-4194303" } })), 0, 4194303);
  assert.equal(bw.guard.snapshot().threadLimit, 4);
  assert.ok(bw.recentErrors().some((error) => error.kind === "throttled" && /412/.test(error.message)));
  bw.guard.reset();
});

test("an expired address is left to bilibili and is not held against any host", async () => {
  await fresh();
  bw.guard.reset();
  resetCdn(healthy());
  setSettings({ prefetch: false });
  const past = Math.floor(Date.now() / 1000) - 60;
  const soon = Math.floor(Date.now() / 1000) + 3600;
  assert.equal(bw.util.expired(`https://x.bilivideo.com${PATH}?deadline=${past}`), true);
  assert.equal(bw.util.expired(`https://x.bilivideo.com${PATH}?deadline=${soon}`), false);
  assert.equal(bw.util.expired(`https://x.bilivideo.com${PATH}?deadline=1`), false, "test addresses without a real deadline");
  // The player asks with a stale address: it goes out unchanged, nothing counts as a failure.
  const stale = `https://upos-sz-mirrorcos.bilivideo.com${PATH}?deadline=${past}&upsig=abc`;
  const fallbacks = bw.stats.counters.fallbacks;
  const response = await pageFetch(stale, { headers: { Range: "bytes=0-65535" } });
  assert.equal(response.headers.get("x-biliweaver"), null);
  assert.equal(nativeCalls.filter((url) => url === stale).length, 1);
  assert.equal(bw.stats.counters.fallbacks, fallbacks);
  // A download whose address runs out while it is under way: every host says 403, which
  // must not cool hosts or count as rate limiting.
  resetCdn(Object.fromEntries(Object.keys(healthy()).map((host) => [host, { status: 403 }])));
  const candidates = Object.keys(healthy()).map((host) => ({ url: `https://${host}${PATH}?deadline=${past}`, host, penalty: 0 }));
  for (const host of Object.keys(healthy())) bw.hosts.get(host).requests = 3;
  await assert.rejects(bw.transfer.fetchRange({ key: "expired-test", candidates, start: 0, end: 65535 }), (error) => error.expired === true);
  assert.equal(requests.length, 1, "no other host is tried for an expired address");
  assert.ok(Object.keys(healthy()).every((host) => bw.hosts.get(host).cooldownUntil <= Date.now()), "no host cooled down");
  assert.equal(bw.guard.snapshot().threadLimit, null);
  assert.equal(bw.guard.snapshot().paused, false);
  bw.guard.reset();
});

test("with audio acceleration off, sound streams go the way bilibili sends them", async () => {
  await fresh();
  bw.guard.reset();
  resetCdn(healthy());
  const audioUrl = `https://upos-sz-mirrorcos.bilivideo.com/upgcxcode/12/34/56789/56789-1-30280.m4s${QUERY}`;
  setSettings({ prefetch: false, audio: false });
  const plain = await pageFetch(audioUrl, { headers: { Range: "bytes=0-65535" } });
  assert.equal(plain.headers.get("x-biliweaver"), null);
  assert.equal(nativeCalls.filter((url) => url === audioUrl).length, 1);
  // The picture is still accelerated.
  assert.equal((await pageFetch(mediaUrl, { headers: { Range: "bytes=0-65535" } })).headers.get("x-biliweaver"), "1");
  setSettings({ prefetch: false, audio: true });
  assert.equal((await pageFetch(audioUrl, { headers: { Range: "bytes=0-65535" } })).headers.get("x-biliweaver"), "1");
  setSettings({});
});

test("a video another script moved to its own host is still accelerated", async () => {
  await fresh();
  bw.guard.reset();
  resetCdn({ ...healthy(), "video.example.org": { latency: 5 } });
  setSettings({ prefetch: false });
  context.__BILIWEAVER_TEST__ = false;
  try {
    const moved = `https://video.example.org${PATH}${QUERY}`;
    assert.equal((await pageFetch(moved, { headers: { Range: "bytes=0-65535" } })).headers.get("x-biliweaver"), "1");
    // Without the signed bilibili path it is not a bilibili video, and is left alone.
    const other = "https://video.example.org/clips/intro.mp4";
    resetCdn({ ...healthy(), "video.example.org": { latency: 5 } });
    await pageFetch(other).catch(() => null);
    assert.deepEqual(requests.map((item) => item.host), ["video.example.org"]);
  } finally {
    context.__BILIWEAVER_TEST__ = true;
  }
  setSettings({});
});

test("prefetch waits while the video is paused or data saver is on", async () => {
  await fresh();
  bw.guard.reset();
  resetCdn(healthy());
  setSettings({ prefetch: true });
  bw.media.update(true);
  await bytesOf(await pageFetch(mediaUrl, { headers: { Range: "bytes=0-1048575" } }));
  await sleep(200);
  assert.ok(requests.every((item) => Number(/bytes=\d+-(\d+)/.exec(item.range)?.[1]) <= 1048575), "no prefetch while paused");
  assert.equal(bw.guard.snapshot().prefetchHeld, "paused");
  bw.media.update(false);
  context.navigator = { connection: { saveData: true } };
  assert.equal(bw.media.prefetchHeld(), "saveData");
  await fresh();
  resetCdn(healthy());
  await bytesOf(await pageFetch(mediaUrl, { headers: { Range: "bytes=0-1048575" } }));
  await sleep(200);
  assert.ok(requests.every((item) => Number(/bytes=\d+-(\d+)/.exec(item.range)?.[1]) <= 1048575), "no prefetch with data saver");
  delete context.navigator;
  assert.equal(bw.media.prefetchHeld(), null);
});

test("a live room where HLS failed keeps its FLV streams", async () => {
  bw.guard.reset();
  setSettings({});
  context.location.pathname = "/7734";
  storage.set("biliweaver:hls-failed:7734", String(Date.now()));
  const data = { playurl_info: { playurl: { stream: [
    { protocol_name: "http_stream", format: [{ format_name: "flv", codec: [{ url_info: [{ host: "https://a.bilivideo.com" }] }] }] },
    { protocol_name: "http_hls", format: [{ format_name: "fmp4", codec: [{ url_info: [{ host: "https://c.bilivideo.com" }] }] }] }
  ] } } };
  bw.live.transformPlayInfo(data);
  assert.equal(JSON.stringify(data.playurl_info.playurl.stream.map((item) => item.protocol_name)), JSON.stringify(["http_stream", "http_hls"]));
  assert.equal(bw.guard.snapshot().hlsFallback, true);
  storage.delete("biliweaver:hls-failed:7734");
  delete context.location.pathname;
  bw.guard.reset();
});

test("the cache budget follows the device memory and the second buffer", async () => {
  setSettings({});
  assert.equal(bw.transfer.cacheBudget(), 160 * 1024 * 1024);
  setSettings({ secondaryBuffer: true });
  assert.equal(bw.transfer.cacheBudget(), 512 * 1024 * 1024);
  setSettings({});
});

// A video element the engine can ask for the playback position.
const withVideo = (video) => {
  bw.media.forgetVideo();
  context.document.querySelector = (selector) => (selector === "video" ? video : null);
};
const highestByte = () => Math.max(...requests.map((item) => Number(/bytes=\d+-(\d+)/.exec(item.range)?.[1]) || 0));

test("prefetch reaches the buffer length past the playback position", async () => {
  bw.transfer.ramp.ms = 0;
  for (const [seconds, expectedEnd] of [[45, 45 * 100 * 1024 - 1], [30, 30 * 100 * 1024 - 1]]) {
    await fresh();
    bw.guard.reset();
    resetCdn(healthy());
    setSettings({ prefetch: true, bufferSeconds: seconds });
    withVideo({ isConnected: true, currentTime: 0, duration: 600 });
    bw.media.update(false);
    // 800 kbit/s: 100 KB for each second of video.
    bw.media.setBitrate(bw.util.fileKey(mediaUrl), 800 * 1024);
    await bytesOf(await pageFetch(mediaUrl, { headers: { Range: "bytes=0-1048575" } }));
    for (let i = 0; i < 60 && bw.slots.inUse + bw.slots.queued; i += 1) await sleep(25);
    const top = highestByte();
    assert.ok(Math.abs(top - expectedEnd) < 1024 * 1024, `${seconds} s should reach about ${expectedEnd}, reached ${top}`);
    const memory = bw.transfer.memorySnapshot();
    assert.ok(memory.aheadSeconds >= seconds - 11 && memory.aheadSeconds <= seconds + 1, `buffered ${memory.aheadSeconds} s`);
  }
  bw.transfer.ramp.ms = 4000;
  delete context.document.querySelector;
  setSettings({});
});

test("after a start or seek, prefetch loads a short stretch first and the rest a moment later", async () => {
  await fresh();
  bw.guard.reset();
  resetCdn(healthy());
  bw.transfer.ramp.ms = 400;
  try {
    setSettings({ prefetch: true, bufferSeconds: 45 });
    withVideo({ isConnected: true, currentTime: 0, duration: 600 });
    bw.media.update(false);
    bw.media.setBitrate(bw.util.fileKey(mediaUrl), 800 * 1024); // 100 KB a second
    const idle = async () => { for (let i = 0; i < 60 && bw.slots.inUse + bw.slots.queued; i += 1) await sleep(25); };
    await bytesOf(await pageFetch(mediaUrl, { headers: { Range: "bytes=0-1048575" } }));
    await idle();
    const short = highestByte();
    assert.ok(short >= 1048576 + 900 * 1024 && short <= 1048576 + 1100 * 1024, `about ten seconds past the request first, reached ${short}`);
    await sleep(450);
    await idle();
    const full = highestByte();
    assert.ok(Math.abs(full - (45 * 100 * 1024 - 1)) < 1024 * 1024, `then the whole buffer length, reached ${full}`);
  } finally {
    bw.transfer.ramp.ms = 4000;
    delete context.document.querySelector;
    setSettings({});
  }
});

test("4K at 180 seconds is held back by memory unless the second buffer is on", async () => {
  withVideo({ isConnected: true, currentTime: 0, duration: 600 });
  const key = "test-4k";
  bw.media.setBitrate(key, 20 * 1000 * 1000);
  const file = { key, total: 1500 * 1024 * 1024 };
  setSettings({ bufferSeconds: 180 });
  assert.equal(Math.round(bw.transfer.prefetchWindow(file, 0, 1) / 1024 / 1024), 64);
  setSettings({ bufferSeconds: 180, secondaryBuffer: true });
  assert.equal(Math.round(bw.transfer.prefetchWindow(file, 0, 1) / 1024 / 1024), 205);
  delete context.document.querySelector;
  setSettings({});
});

test("a seek stops pieces loaded ahead for the old position", async () => {
  await fresh();
  bw.guard.reset();
  const slow = {};
  for (const [host, value] of Object.entries(healthy())) slow[host] = { ...value, bps: 256 * 1024 };
  resetCdn(slow);
  bw.transfer.ramp.ms = 0;
  setSettings({ prefetch: true, bufferSeconds: 180, threads: 2 });
  withVideo({ isConnected: true, currentTime: 0, duration: 600 });
  bw.media.setBitrate(bw.util.fileKey(mediaUrl), 800 * 1024);
  const first = pageFetch(mediaUrl, { headers: { Range: "bytes=0-65535" } });
  await bytesOf(await first);
  const file = bw.transfer._files.get(bw.util.fileKey(mediaUrl));
  assert.ok(file.entries.some((entry) => !entry.done && entry.start > 4 * 1024 * 1024), "loads far ahead first");
  context.document.querySelector("video").currentTime = 75;
  const seekStart = 7 * 1024 * 1024;
  const second = pageFetch(mediaUrl, { headers: { Range: `bytes=${seekStart}-${seekStart + 65535}` } });
  await sleep(20);
  assert.ok(file.entries.every((entry) => entry.done || entry.end >= seekStart), "pieces before the new position stopped");
  await bytesOf(await second);
  bw.transfer.ramp.ms = 4000;
  delete context.document.querySelector;
  setSettings({});
  await fresh();
});

test("international addresses lead to the same page on the mainland site", async () => {
  const siteContext = vm.createContext({ URL, Intl, Object, String, Set, RegExp, Boolean });
  siteContext.globalThis = siteContext;
  vm.runInContext(readFileSync(join(root, "shared/site.js"), "utf8"), siteContext, { filename: "shared/site.js" });
  const { mainlandUrl } = siteContext.BiliweaverSite;
  const cases = [
    ["https://www.bilibili.com/zh-Hans/video/BV1xx411c7mD/?p=2", "https://www.bilibili.com/video/BV1xx411c7mD/?p=2"],
    ["https://www.bilibili.com/zh-Hans/bangumi/play/ep12345", "https://www.bilibili.com/bangumi/play/ep12345"],
    ["https://www.bilibili.com/en/list/watchlater?bvid=BV1xx", "https://www.bilibili.com/list/watchlater?bvid=BV1xx"],
    ["https://www.bilibili.com/ja/list/ml123456?oid=1", "https://www.bilibili.com/list/ml123456?oid=1"],
    ["https://www.bilibili.com/zh-Hant/", "https://www.bilibili.com/"],
    ["https://www.bilibili.com/video/BV1xx?site=OVERSEAS&lang=en&t=30", "https://www.bilibili.com/video/BV1xx?t=30"],
    ["https://www.bilibili.com/video/BV1xx", ""],
    ["https://www.bilibili.com/", ""],
    ["https://www.bilibili.com/tv/", ""],
    ["https://www.bilibili.com/v/popular/all", ""],
    ["https://www.bilibili.com/id/", "https://www.bilibili.com/"],
    ["https://live.bilibili.com/zh-Hans/123", ""],
    ["not a url", ""]
  ];
  for (const [input, expected] of cases) assert.equal(mainlandUrl(input), expected, input);
});

// Requests to hosts the simulated CDN really serves (others fail and are retried elsewhere).
const served = (list) => list.filter((item) => cdn[item.host] && !cdn[item.host].status);
const rangeOf = (item) => {
  const match = /bytes=(\d+)-(\d+)/.exec(item.range || "");
  return match ? { start: Number(match[1]), end: Number(match[2]), size: Number(match[2]) - Number(match[1]) + 1 } : null;
};

test("after rate limiting, a request is cut into as many pieces as threads remain", async () => {
  await fresh();
  bw.guard.reset();
  resetCdn(healthy());
  setSettings({ prefetch: false, threads: 8 });
  await bytesOf(await pageFetch(mediaUrl, { headers: { Range: "bytes=0-131071" } }));
  for (let i = 0; i < 3; i += 1) bw.guard.rateLimited("upos-sz-mirrorali.bilivideo.com", 429);
  assert.equal(bw.guard.threads(), 4);
  const before = requests.length;
  same(await bytesOf(await pageFetch(mediaUrl, { headers: { Range: "bytes=131072-4325375" } })), 131072, 4325375);
  assert.equal(served(requests.slice(before)).length, 4, "four threads, four pieces (not eight that wait in line)");
  bw.guard.reset();
  setSettings({});
});

test("a piece that breaks off goes on from the byte it reached", async () => {
  await fresh();
  bw.guard.reset();
  resetCdn({
    "upos-sz-mirrorcos.bilivideo.com": { cutAfter: 300 * 1024 },
    "upos-sz-mirrorali.bilivideo.com": {}
  });
  setSettings({ prefetch: false, cdn: "original", threads: 2 });
  bw.vod.scan(playurlAnswer);
  bw.hosts.success("upos-sz-mirrorcos.bilivideo.com", 10 * 1024 * 1024, 100);
  bw.hosts.success("upos-sz-mirrorali.bilivideo.com", 1024 * 1024, 100);
  bw.hosts.failure("cn-backup-01.bilivideo.com", "test");
  // Known size, so the range is one ordinary piece.
  bw.transfer._files.set(bw.util.fileKey(mediaUrl), { key: bw.util.fileKey(mediaUrl), total: FILE_SIZE, contentType: "video/mp4", entries: [], lastUse: Date.now(), lastEnd: 1048575 });
  const resumed = bw.stats.counters.resumedPieces;
  same(await bytesOf(await pageFetch(mediaUrl, { headers: { Range: "bytes=1048576-1572863" } })), 1048576, 1572863);
  const ranges = requests.map((item) => ({ host: item.host, ...rangeOf(item) }));
  assert.equal(ranges.length, 2, JSON.stringify(ranges));
  assert.equal(ranges[0].host, "upos-sz-mirrorcos.bilivideo.com");
  assert.equal(ranges[1].host, "upos-sz-mirrorali.bilivideo.com");
  assert.ok(ranges[1].start > 1048576 && ranges[1].start <= 1048576 + 320 * 1024, `the retry starts where the break was, not at the piece start: ${ranges[1].start}`);
  assert.equal(ranges[1].end, 1572863);
  assert.equal(bw.stats.counters.resumedPieces, resumed + 1);
  setSettings({});
});

test("a dropped connection on a host that serves well is resumed there, without a cooldown", async () => {
  await fresh();
  bw.guard.reset();
  const cos = "upos-sz-mirrorcos.bilivideo.com";
  const ali = "upos-sz-mirrorali.bilivideo.com";
  // The cos connection breaks off once, 300 KB into the piece.
  resetCdn({ [cos]: { cutAfter: 300 * 1024, cuts: 1 }, [ali]: {} });
  setSettings({ prefetch: false, cdn: "original", threads: 2 });
  bw.vod.scan(playurlAnswer);
  for (let i = 0; i < 5; i += 1) bw.hosts.success(cos, 4 * 1024 * 1024, 100);
  bw.hosts.success(ali, 1024 * 1024, 100);
  bw.hosts.failure("cn-backup-01.bilivideo.com", "test");
  const speedBefore = bw.hosts.get(cos).speed;
  bw.transfer._files.set(bw.util.fileKey(mediaUrl), { key: bw.util.fileKey(mediaUrl), total: FILE_SIZE, contentType: "video/mp4", entries: [], lastUse: Date.now(), lastEnd: 1048575 });
  same(await bytesOf(await pageFetch(mediaUrl, { headers: { Range: "bytes=1048576-1572863" } })), 1048576, 1572863);
  const ranges = requests.map((item) => ({ host: item.host, ...rangeOf(item) }));
  assert.equal(ranges.length, 2, JSON.stringify(ranges));
  assert.equal(ranges[1].host, cos, "the rest is asked of the same host again");
  assert.ok(ranges[1].start > 1048576, "from the byte reached");
  const entry = bw.hosts.get(cos);
  assert.ok(entry.cooldownUntil <= Date.now(), "no cooldown for one dropped connection");
  assert.ok(entry.speed >= speedBefore * 0.7, `its speed barely moves: ${entry.speed} of ${speedBefore}`);
  assert.equal(entry.errors, 1, "the cut is still logged");
  // Three cuts in a row, with nothing delivered between, are a host that is failing.
  entry.cuts = 2;
  bw.hosts.failure(cos, "body ended after 10 of 20 bytes", { cut: true });
  assert.ok(bw.hosts.get(cos).cooldownUntil > Date.now(), "the third in a row cools the host down");
  bw.hosts.reset();
  setSettings({});
});

test("host speeds and cooldowns are remembered for the next page, for six hours", async () => {
  await fresh();
  setSettings({});
  storage.delete("biliweaver:hosts");
  const fast = "upos-sz-mirrorcos.bilivideo.com";
  const slow = "upos-sz-mirrorali.bilivideo.com";
  const middle = "upos-sz-mirrorhw.bilivideo.com";
  const broken = "upos-sz-mirror08c.bilivideo.com";
  const untried = "upos-sz-mirrorcoso1.bilivideo.com";
  bw.hosts.success(fast, 4 * 1024 * 1024, 400);
  bw.hosts.success(slow, 512 * 1024, 2000);
  bw.hosts.success(middle, 2 * 1024 * 1024, 1000);
  bw.hosts.failure(broken, "HTTP 403", { hard: true });
  const now = Date.now();
  bw.hosts.remember(now);
  const saved = JSON.parse(storage.get("biliweaver:hosts"));
  assert.deepEqual(Object.keys(saved).sort(), [broken, fast, middle, slow].sort());
  assert.ok(!JSON.stringify(saved).includes("upgcxcode"), "only host names are kept");

  // A new page: nothing measured yet, but the fast host is used first and the broken one
  // is still left alone, instead of trying every host once.
  bw.hosts.reset();
  assert.equal(bw.hosts.recall(now), 4);
  const candidates = [untried, slow, broken, middle, fast].map((host) => ({ host }));
  assert.equal(bw.hosts.pick(candidates).host, fast);
  assert.equal(bw.hosts.usable(broken), false, "the cooldown carries over");
  // The first real measurement counts for at least half.
  const before = bw.hosts.get(fast).speed;
  bw.hosts.success(fast, 1024 * 1024, 1024);
  const after = bw.hosts.get(fast).speed;
  assert.ok(Math.abs(after - (before + 1024) / 2) < 0.01, `${before} and 1024 bytes/ms make ${after}`);

  bw.hosts.reset();
  assert.equal(bw.hosts.recall(now + 7 * 60 * 60 * 1000), 0, "older than six hours is forgotten");
  setSettings({ rememberHosts: false });
  assert.equal(bw.hosts.recall(now), 0, "the switch turns it off");
  bw.hosts.success(fast, 1024, 1);
  bw.hosts.remember(now + 1);
  assert.equal(JSON.parse(storage.get("biliweaver:hosts"))[fast].at, now, "and nothing is written");
  bw.hosts.reset();
  storage.delete("biliweaver:hosts");
  setSettings({});
});

// Hosts that answer after about 40 ms: far enough to be a network, not the browser cache.
const slowStart = () => Object.fromEntries(Object.entries(healthy()).map(([host, behaviour]) => [host, { ...behaviour, latency: 40 }]));

test("the seek comparison times jumps with and without acceleration, and puts things back", async () => {
  await fresh();
  bw.guard.reset();
  resetCdn(slowStart());
  // The small stand in file would be loaded ahead from one jump to the next; real jumps are further apart.
  setSettings({ prefetch: false });
  // A stand in video: a jump takes 40 ms with acceleration and 160 ms without.
  const listeners = new Map();
  const modes = [];
  let time = 33;
  const video = {
    isConnected: true, duration: 1800, buffered: { length: 0 },
    get currentTime() { return time; },
    set currentTime(value) {
      time = value;
      const jump = modes.length < 12;
      if (jump) modes.push(bw.compareOff ? "off" : "on");
      const off = bw.compareOff;
      // Like the real player, a jump asks for the bytes at the new place.
      const at = Math.floor(value / 1800 * (FILE_SIZE - 65536) / 16384) * 16384;
      const asked = jump ? pageFetch(mediaUrl, { headers: { Range: `bytes=${at}-${at + 65535}` } }).then((response) => response.arrayBuffer()) : Promise.resolve();
      asked.finally(() => setTimeout(() => (listeners.get("seeked") || []).forEach((fn) => fn()), off ? 160 : 40));
    },
    addEventListener(type, fn) { listeners.set(type, [...(listeners.get(type) || []), fn]); },
    removeEventListener(type, fn) { listeners.set(type, (listeners.get(type) || []).filter((item) => item !== fn)); }
  };
  withVideo(video);
  bw.compare.timing.settleMs = 0;
  try {
    const progress = [];
    const result = await bw.compare.start((done, total) => progress.push(`${done}/${total}`));
    assert.equal(result.ok, true, JSON.stringify(result));
    assert.deepEqual(modes, ["on", "off", "off", "on", "on", "off", "off", "on", "on", "off", "off", "on"], "on, off, off, on, three times: drift favours neither side");
    assert.equal(result.on.count, 6, JSON.stringify(result.seeks));
    assert.equal(result.off.count, 6);
    assert.ok(result.on.p50 >= 35 && result.on.p50 < 120, `on ${result.on.p50}`);
    assert.ok(result.off.p50 >= 150 && result.off.p50 < 260, `off ${result.off.p50}`);
    assert.ok(result.faster >= 1.8, `faster ${result.faster}`);
    assert.equal(progress.at(-1), "12/12");
    assert.ok(result.firstByte.on !== null && result.firstByte.off !== null, JSON.stringify(result.firstByte));
    const host = new URL(mediaUrl).hostname;
    assert.equal(result.nativeHosts[0].host, host, "the player's own host is named");
    assert.equal(result.nativeHosts[0].requests, 6);
    assert.ok(result.seeks.filter((seek) => seek.mode === "off").every((seek) => seek.host === host));
    const places = result.seeks.map((seek) => seek.position);
    for (let i = 1; i < places.length; i += 1) assert.ok(places[i] - places[i - 1] >= 90, "far enough apart that nothing is loaded there");
    assert.equal(time, 33, "the video goes back to where it was");
    assert.equal(bw.compareOff, false);
    assert.equal(bw.settings.enabled, true, "the stored settings were never touched");
    setSettings({ devTools: true });
    assert.equal(timingReport().compare.on.count, 6, "the timing report carries the result");

    // With acceleration off, the player's own requests are timed per host.
    bw.timing.reset();
    setSettings({ devTools: true, enabled: false });
    await bytesOf(await pageFetch(mediaUrl, { headers: { Range: "bytes=0-131071" } }));
    for (let i = 0; i < 20 && !bw.timing.summary().native.firstByte.count; i += 1) await sleep(10);
    const own = bw.timing.summary().native;
    assert.equal(own.firstByte.count, 1);
    assert.equal(own.hosts[0].host, host);
    assert.equal(own.hosts[0].kBps > 0, true, "128 KB is enough to give a speed");
    setSettings({ devTools: true });

    // While a jump runs without acceleration, the player's requests go the usual way.
    const before = bw.stats.counters.acceleratedRequests;
    bw.compareOff = true;
    await bytesOf(await pageFetch(mediaUrl, { headers: { Range: "bytes=0-65535" } }));
    bw.compareOff = false;
    assert.equal(bw.stats.counters.acceleratedRequests, before);

    video.duration = 240;
    assert.equal((await bw.compare.start()).reason, "tooShort");
    withVideo(null);
    assert.equal((await bw.compare.start()).reason, "noVideo");
  } finally {
    bw.compare.timing.settleMs = 2000;
    bw.compareOff = false;
    delete context.document.querySelector;
    setSettings({});
  }
});

test("a jump answered within a few milliseconds came from the browser cache and is left out", async () => {
  await fresh();
  bw.guard.reset();
  // Hosts answering in 3 ms, as the HTTP cache does for a video watched before.
  resetCdn(Object.fromEntries(Object.entries(healthy()).map(([host, behaviour]) => [host, { ...behaviour, latency: 3 }])));
  setSettings({});
  const listeners = [];
  let time = 33;
  const video = {
    isConnected: true, duration: 1800, buffered: { length: 0 },
    get currentTime() { return time; },
    set currentTime(value) {
      time = value;
      const at = Math.floor(value / 1800 * (FILE_SIZE - 65536) / 16384) * 16384;
      pageFetch(mediaUrl, { headers: { Range: `bytes=${at}-${at + 65535}` } }).then((response) => response.arrayBuffer()).finally(() => setTimeout(() => listeners.forEach((fn) => fn()), 20));
    },
    addEventListener(type, fn) { if (type === "seeked") listeners.push(fn); },
    removeEventListener(type, fn) { const at = listeners.indexOf(fn); if (at >= 0) listeners.splice(at, 1); }
  };
  withVideo(video);
  bw.compare.timing.settleMs = 0;
  try {
    const result = await bw.compare.start();
    assert.equal(result.ok, false, JSON.stringify(result));
    assert.equal(result.reason, "warm");
    assert.ok(result.seeks.every((seek) => seek.warm), "every jump is marked");
  } finally {
    bw.compare.timing.settleMs = 2000;
    bw.compareOff = false;
    delete context.document.querySelector;
    setSettings({});
  }
});

test("a host that was slow once is checked again by prefetch, the player's own host first", async () => {
  await fresh();
  setSettings({});
  const own = "upos-sz-mirrorcos.bilivideo.com";
  const other = "upos-sz-mirrorcoso1.bilivideo.com";
  const fast = ["upos-sz-mirrorali.bilivideo.com", "upos-sz-mirrorhw.bilivideo.com", "upos-sz-mirror08c.bilivideo.com"];
  for (const host of fast) bw.hosts.success(host, 4 * 1024 * 1024, 400);
  // Both slow ones were measured long ago (remembered from an earlier page).
  storage.set("biliweaver:hosts", JSON.stringify({ [own]: { at: Date.now(), speed: 0.05, coolUntil: 0 }, [other]: { at: Date.now(), speed: 0.04, coolUntil: 0 } }));
  bw.hosts.recall();
  const candidates = [...fast, other, own].map((host) => ({ host, own: host === own }));
  const plain = Array.from({ length: 24 }, () => bw.hosts.pick(candidates).host);
  assert.ok(!plain.includes(own) && !plain.includes(other), "what the player waits for never goes to a stale slow host");
  const prefetch = Array.from({ length: 8 }, () => bw.hosts.pick(candidates, new Set(), { explore: true }));
  assert.equal(prefetch.filter((item) => item.explored).length, 1, "one prefetch pick in eight checks again");
  assert.equal(prefetch.find((item) => item.explored).host, own, "the player's own host first");
  // Once measured again it is fresh, and fast now: it simply wins on speed.
  bw.hosts.success(own, 4 * 1024 * 1024, 200);
  assert.equal(bw.hosts.pick(candidates).host, own);
  const next = Array.from({ length: 8 }, () => bw.hosts.pick(candidates, new Set(), { explore: true })).find((item) => item.explored);
  assert.equal(next?.host, other, "then the other stale host");
  bw.hosts.reset();
  storage.delete("biliweaver:hosts");

  // Through the downloader: prefetch pieces reach the stale host and say so.
  await fresh();
  bw.guard.reset();
  resetCdn(healthy());
  bw.transfer.ramp.ms = 0;
  try {
    setSettings({ prefetch: true, devTools: true, bufferSeconds: 45 });
    withVideo({ isConnected: true, currentTime: 0, duration: 600 });
    bw.media.update(false);
    bw.media.setBitrate(bw.util.fileKey(mediaUrl), 800 * 1024);
    // About 1 MB prefetch pieces, and a check on every second one, so a few are enough.
    bw.hosts.explore.every = 2;
    for (const host of ["upos-sz-mirrorali.bilivideo.com", "upos-sz-mirrorhw.bilivideo.com", "upos-sz-mirror08c.bilivideo.com"]) bw.hosts.success(host, 512 * 1024, 1000);
    storage.set("biliweaver:hosts", JSON.stringify({ [own]: { at: Date.now(), speed: 0.01, coolUntil: 0 } }));
    bw.hosts.recall();
    bw.timing.reset();
    const before = requests.length;
    await bytesOf(await pageFetch(mediaUrl, { headers: { Range: "bytes=0-1048575" } }));
    for (let i = 0; i < 80 && bw.slots.inUse + bw.slots.queued; i += 1) await sleep(25);
    assert.ok(served(requests.slice(before)).some((item) => item.host === own), "the stale host got a prefetch piece");
    assert.ok(bw.timing.summary().piece.explored >= 1);
    assert.ok(bw.hosts.get(own).samples >= 1, "and has a fresh measurement");
  } finally {
    bw.hosts.explore.every = 8;
    bw.transfer.ramp.ms = 4000;
    delete context.document.querySelector;
    storage.delete("biliweaver:hosts");
    setSettings({});
  }
});

test("the timing report says why hosts failed, without addresses", async () => {
  await fresh();
  bw.guard.reset();
  resetCdn({ "upos-sz-mirrorcos.bilivideo.com": { status: 403 }, "upos-sz-mirrorali.bilivideo.com": {} });
  setSettings({ prefetch: false, devTools: true, cdn: "original" });
  bw.vod.scan(playurlAnswer);
  bw.hosts.success("upos-sz-mirrorcos.bilivideo.com", 4 * 1024 * 1024, 100);
  await bytesOf(await pageFetch(mediaUrl, { headers: { Range: "bytes=0-262143" } }));
  const report = timingReport();
  const cos = report.hosts.find((item) => item.host === "upos-sz-mirrorcos.bilivideo.com");
  assert.equal(cos.lastError, "HTTP 403");
  assert.ok(report.errors.some((item) => item.host === "upos-sz-mirrorcos.bilivideo.com" && item.message === "HTTP 403"), JSON.stringify(report.errors));
  assert.ok(!/upgcxcode|upsig|deadline/.test(JSON.stringify(report.errors)));
  bw.guard.reset();
  setSettings({});
});

test("host memory keeps good speeds and hard errors, not a passing timeout", async () => {
  await fresh();
  bw.guard.reset();
  setSettings({});
  storage.delete("biliweaver:hosts");
  const timedOut = "upos-sz-mirrorcos.bilivideo.com";
  const forbidden = "upos-sz-mirrorali.bilivideo.com";
  bw.hosts.success(timedOut, 4 * 1024 * 1024, 400);
  const good = bw.hosts.get(timedOut).speed;
  bw.hosts.failure(timedOut, "no answer in 8 s");
  bw.hosts.failure(forbidden, "HTTP 403", { hard: true });
  const now = Date.now();
  bw.hosts.remember(now);
  const saved = JSON.parse(storage.get("biliweaver:hosts"));
  assert.ok(Math.abs(saved[timedOut].speed - good) < 0.01, `the speed before the timeout is kept: ${saved[timedOut].speed} vs ${good}`);
  assert.equal(saved[timedOut].coolUntil, 0, "a timeout's cooldown is not carried to the next page");
  assert.ok(saved[forbidden].coolUntil > now, "a 403 is");
  bw.hosts.reset();
  bw.hosts.recall(now);
  assert.equal(bw.hosts.usable(timedOut), true);
  assert.equal(bw.hosts.usable(forbidden), false);
  bw.hosts.reset();
  bw.guard.reset();
  storage.delete("biliweaver:hosts");
});

test("when no host answers, the engine steps aside and the player's request goes out itself", async () => {
  await fresh();
  bw.guard.reset();
  const stuck = {};
  for (const host of Object.keys(healthy())) stuck[host] = { latency: 600 };
  resetCdn(stuck);
  setSettings({ prefetch: false });
  bw.transfer.timeouts.headerMs = 150;
  bw.transfer.timeouts.urgentHeaderMs = 150;
  try {
    const began = Date.now();
    same(await bytesOf(await pageFetch(mediaUrl, { headers: { Range: "bytes=0-262143" } })), 0, 262143);
    assert.ok(Date.now() - began < 4000, `answered in ${Date.now() - began} ms, not after host after host`);
    assert.equal(bw.guard.paused(), true);
    assert.equal(bw.guard.snapshot().pausedReason, "network");
    assert.ok(bw.recentErrors().some((item) => item.kind === "paused" && /no answer/.test(item.message)));
    const before = bw.stats.counters.acceleratedRequests;
    await bytesOf(await pageFetch(mediaUrl, { headers: { Range: "bytes=262144-524287" } }));
    assert.equal(bw.stats.counters.acceleratedRequests, before, "while stepping aside, requests go the ordinary way");
  } finally {
    bw.transfer.timeouts.headerMs = 8000;
    bw.transfer.timeouts.urgentHeaderMs = 3000;
    bw.guard.reset();
    setSettings({});
  }
});

test("every range asked for is whole bytes, even with a fractional bit rate", async () => {
  await fresh();
  bw.guard.reset();
  const strict = {};
  for (const [host, value] of Object.entries(healthy())) strict[host] = { ...value, strict: true };
  resetCdn(strict);
  setSettings({ prefetch: true, bufferSeconds: 45 });
  withVideo({ isConnected: true, currentTime: 0.37, duration: 600 });
  bw.media.update(false);
  // 3024722 bit/s is 378090.25 bytes a second: the prefetch window ends inside a byte.
  bw.media.setBitrate(bw.util.fileKey(mediaUrl), 3024722);
  try {
    await bytesOf(await pageFetch(mediaUrl, { headers: { Range: "bytes=0-1048575" } }));
    for (let i = 0; i < 80 && bw.slots.inUse + bw.slots.queued; i += 1) await sleep(25);
    const ranges = requests.map((item) => item.range);
    assert.ok(ranges.length > 2, "prefetch went out");
    const broken = ranges.filter((range) => !/^bytes=\d+-\d+$/.test(range));
    assert.deepEqual(broken, [], "no range with a fraction of a byte");
    assert.ok(Object.keys(strict).every((host) => bw.hosts.get(host).errors === 0), "and no host was held at fault");
  } finally {
    delete context.document.querySelector;
    setSettings({});
  }
});

test("urgent pieces go to the host that answers soonest, not the one with the best throughput", async () => {
  await fresh();
  setSettings({});
  const cos = "upos-sz-mirrorcos.bilivideo.com";
  const hw = "upos-sz-mirrorhw.bilivideo.com";
  // cos answers in 200 ms at 1 MB/s; hw in 500 ms at 1.5 MB/s.
  for (let i = 0; i < 4; i += 1) {
    bw.hosts.success(cos, 1024 * 1024, 1000, 200);
    bw.hosts.success(hw, 1536 * 1024, 1000, 500);
  }
  const candidates = [{ host: hw }, { host: cos }];
  assert.equal(bw.hosts.pick(candidates).host, hw, "a whole piece is faster on hw");
  assert.equal(bw.hosts.pick(candidates, new Set(), { bytes: 128 * 1024 }).host, cos, "a small urgent piece is done sooner on cos");
  assert.equal(bw.hosts.pick(candidates, new Set(), { bytes: 16 * 1024 * 1024 }).host, hw, "a big one is faster on hw");
  assert.equal(Math.round(bw.hosts.snapshot().find((item) => item.host === cos).firstByteMs), 200, "the first byte is reported");
  bw.hosts.reset();
});

test("a seek comparison leaves out a stall and says how many it left out", async () => {
  const seeks = [
    { mode: "on", ms: 1000 }, { mode: "on", ms: 1100 }, { mode: "on", ms: 1050 }, { mode: "on", ms: 9000 }, { mode: "on", ms: 1020 }, { mode: "on", ms: 1080 },
    { mode: "off", ms: 2000 }, { mode: "off", ms: 2100 }, { mode: "off", ms: 2050 }, { mode: "off", ms: 2200 }, { mode: "off", ms: 2150 }, { mode: "off", ms: 2080 }
  ];
  const result = bw.compare.summarize(seeks);
  assert.equal(result.on.dropped, 1, "the 9 s jump is a stall");
  assert.equal(result.on.count, 5);
  assert.ok(result.on.p50 >= 1000 && result.on.p50 <= 1100, `on median ${result.on.p50}`);
  assert.equal(result.off.dropped, 0);
  assert.equal(result.off.count, 6);
  assert.ok(result.faster >= 1.9 && result.faster <= 2.1, `faster ${result.faster}`);
  const few = bw.compare.summarize([{ mode: "on", ms: 1000 }, { mode: "on", ms: 9000 }, { mode: "off", ms: 2000 }]);
  assert.equal(few.on.dropped, 0, "with too few jumps nothing is left out");
});

test("prefetch pieces grow with the host speed, and stop at 2 MB", async () => {
  await fresh();
  setSettings({});
  bw.hosts.success("upos-sz-mirrorcos.bilivideo.com", 64 * 1024 * 1024, 1000);
  assert.equal(bw.transfer.pieceSize("low"), 2 * 1024 * 1024, "a very fast host gets 2 MB, not more");
  bw.hosts.reset();
  bw.hosts.success("upos-sz-mirrorcos.bilivideo.com", 256 * 1024, 1000);
  assert.equal(bw.transfer.pieceSize("low"), 512 * 1024, "about two seconds of a slow host");
  bw.hosts.reset();
  setSettings({});
});

test("prefetch leaves one connection free for what the player waits for", async () => {
  await fresh();
  bw.guard.reset();
  setSettings({ threads: 4 });
  const flush = () => sleep(0);
  // Prefetch asks for more than there are connections: it gets three of four.
  const low = [];
  for (let i = 0; i < 5; i += 1) bw.slots.acquire({ priority: "low" }).then((release) => low.push(release));
  await flush();
  assert.equal(low.length, 3, "the last connection stays free");
  assert.equal(bw.slots.inUse, 3);
  assert.equal(bw.slots.tryAcquire("low"), null, "a backup copy of prefetch may not take it either");
  // A request the player waits for starts at once on the free connection.
  let high = null;
  bw.slots.acquire({ priority: "high" }).then((release) => { high = release; });
  await flush();
  assert.ok(high, "the player's request did not queue behind prefetch");
  assert.equal(bw.slots.tryAcquire("high"), null, "all four are busy now");
  high();
  // The freed connection is kept back again, not handed to the waiting prefetch.
  await flush();
  assert.equal(low.length, 3);
  const backup = bw.slots.tryAcquire("urgent");
  assert.ok(backup, "a backup copy for the player may use the kept connection");
  backup();
  low.shift()();
  await flush();
  assert.equal(low.length, 3, "a finished prefetch piece makes room for the next one");
  while (low.length) low.shift()();
  for (let i = 0; i < 20 && (bw.slots.inUse || bw.slots.queued); i += 1) {
    await flush();
    while (low.length) low.shift()();
  }
  assert.equal(bw.slots.inUse + bw.slots.queued, 0);
  setSettings({});
});

test("the first request and a seek go ahead of everything else, in small pieces", async () => {
  // The queue: urgent first, then high, then low.
  await fresh();
  bw.guard.reset();
  setSettings({ threads: 2 });
  const held = [await bw.slots.acquire({ priority: "high" }), await bw.slots.acquire({ priority: "high" })];
  const order = [];
  const waits = [["low", { priority: "low" }], ["high", { priority: "high" }], ["urgent", { priority: "urgent" }]]
    .map(([name, ref]) => bw.slots.acquire(ref).then((release) => { order.push(name); release(); }));
  held.forEach((release) => release());
  await Promise.all(waits);
  assert.deepEqual(order, ["urgent", "high", "low"]);

  await fresh();
  resetCdn(healthy());
  setSettings({ prefetch: false, threads: 4 });
  await bytesOf(await pageFetch(mediaUrl, { headers: { Range: "bytes=0-1048575" } }));
  const startup = served(requests).map(rangeOf);
  assert.deepEqual(startup[0], { start: 0, end: 131071, size: 131072 }, "a small first piece tells the size soonest");
  assert.equal(startup.length, 4, "the rest in three pieces, one thread left free for a backup copy");
  let before = requests.length;
  await bytesOf(await pageFetch(mediaUrl, { headers: { Range: "bytes=1048576-2097151" } }));
  assert.deepEqual(served(requests.slice(before)).map((item) => rangeOf(item).size), [524288, 524288], "playing on: ordinary pieces");
  before = requests.length;
  same(await bytesOf(await pageFetch(mediaUrl, { headers: { Range: "bytes=6291456-7340031" } })), 6291456, 7340031);
  assert.equal(served(requests.slice(before)).length, 3, "a seek is urgent again");
  assert.ok(served(requests.slice(before)).every((item) => rangeOf(item).size < 524288));
  setSettings({});
});

test("pieces loaded ahead follow the host speed", async () => {
  const key = bw.util.fileKey(mediaUrl);
  const prefetchSizes = async (bytes, ms) => {
    await fresh();
    bw.guard.reset();
    resetCdn(healthy());
    setSettings({ prefetch: true, bufferSeconds: 45 });
    withVideo({ isConnected: true, currentTime: 0, duration: 600 });
    bw.media.update(false);
    bw.media.setBitrate(key, 400 * 1024 * 8);
    for (const host of Object.keys(healthy())) bw.hosts.success(host, bytes, ms);
    await bytesOf(await pageFetch(mediaUrl, { headers: { Range: "bytes=0-1048575" } }));
    for (let i = 0; i < 80 && bw.slots.inUse + bw.slots.queued; i += 1) await sleep(25);
    return requests.map(rangeOf).filter((range) => range && range.start >= 1048576).map((range) => range.size);
  };
  const fast = await prefetchSizes(10 * 1024 * 1024, 1000);
  assert.ok(Math.max(...fast) >= 1.9 * 1024 * 1024 && Math.max(...fast) <= 2 * 1024 * 1024 + 16384, `fast hosts get large pieces, up to the 2 MB cap: ${fast}`);
  const slow = await prefetchSizes(256 * 1024, 2000);
  assert.ok(slow.length > 6 && Math.max(...slow) <= 512 * 1024, `slow hosts get small pieces: ${slow}`);
  delete context.document.querySelector;
  setSettings({});
  await fresh();
});

test("threads step up only while it helps, and step back after rate limiting", () => {
  // Synchronous on purpose, so the engine's own once a second tick cannot interleave.
  bw.guard.reset();
  let now = Date.now() + 60 * 60 * 1000;
  const tickWindow = (speedBps, busy) => {
    for (let i = 0; i < 15; i += 1) { now += 1000; bw.guard.autoTick({ now, speedBps, busy }); }
  };
  setSettings({ threads: 8, autoThreads: false });
  bw.guard.autoTick({ now, speedBps: 1000, busy: true });
  tickWindow(1000, true);
  assert.equal(bw.guard.threads(), 8, "off: the setting stays");
  setSettings({ threads: 8, autoThreads: true });
  bw.guard.autoTick({ now, speedBps: 1000, busy: true });
  tickWindow(1000, true);
  assert.equal(bw.guard.threads(), 12, "requests kept waiting: one step up");
  assert.equal(bw.guard.snapshot().autoThreads, 12);
  tickWindow(1200, true);
  assert.equal(bw.guard.threads(), 12, "the speed rose, so the step stays");
  tickWindow(1300, true);
  assert.equal(bw.guard.threads(), 16, "next step, capped at twice the setting");
  tickWindow(1300, true);
  assert.equal(bw.guard.threads(), 12, "no gain: the step is undone");
  tickWindow(5000, true);
  assert.equal(bw.guard.threads(), 12, "and no new step for a while");
  tickWindow(5000, false);
  assert.equal(bw.guard.threads(), 8, "nothing waiting: steps go back");
  bw.guard.autoTick({ now, speedBps: 1000, busy: true });
  tickWindow(1000, true);
  assert.equal(bw.guard.threads(), 8, "still on hold after the undone step");
  bw.guard.reset();
  bw.guard.autoTick({ now, speedBps: 1000, busy: true });
  tickWindow(1000, true);
  assert.equal(bw.guard.threads(), 12);
  for (let i = 0; i < 3; i += 1) bw.guard.rateLimited("upos-sz-mirrorali.bilivideo.com", 429);
  assert.equal(bw.guard.threads(), 6, "rate limiting halves from the raised count and drops the added threads");
  assert.equal(bw.guard.snapshot().autoThreads, null);
  bw.guard.reset();
  setSettings({});
});

test("auto threads start at 8, step up toward 32 and step back after rate limiting", () => {
  bw.guard.reset();
  let now = Date.now() + 2 * 60 * 60 * 1000;
  const tickWindow = (speedBps, busy) => {
    for (let i = 0; i < 15; i += 1) { now += 1000; bw.guard.autoTick({ now, speedBps, busy }); }
  };
  setSettings({ threads: 4, threadsAuto: true, autoThreads: false });
  assert.equal(bw.settings.threadsAuto, true);
  assert.equal(bw.guard.threads(), 8, "auto starts at 8, whatever the fixed number was");
  bw.guard.autoTick({ now, speedBps: 1000, busy: true });
  tickWindow(1000, true);
  assert.equal(bw.guard.threads(), 12, "requests kept waiting: one step up, without the old switch");
  tickWindow(1200, true);
  tickWindow(1500, true);
  assert.equal(bw.guard.threads(), 16);
  let speed = 1500;
  for (let i = 0; i < 12 && bw.guard.threads() < 32; i += 1) { speed *= 1.3; tickWindow(speed, true); }
  assert.equal(bw.guard.threads(), 32, "rises while it helps, up to 32");
  for (let i = 0; i < 4; i += 1) { speed *= 1.3; tickWindow(speed, true); }
  assert.equal(bw.guard.threads(), 32, "and no further");
  for (let i = 0; i < 3; i += 1) bw.guard.rateLimited("upos-sz-mirrorali.bilivideo.com", 429);
  assert.equal(bw.guard.snapshot().threadLimit, 16, "rate limiting halves the raised count");
  assert.equal(bw.guard.threads(), 8, "and the added steps go first, back to the start");
  assert.equal(bw.guard.snapshot().autoThreads, null);
  bw.guard.reset();
  setSettings({ threads: 16, threadsAuto: false, autoThreads: false });
  bw.guard.autoTick({ now, speedBps: 1000, busy: true });
  tickWindow(1000, true);
  assert.equal(bw.guard.threads(), 16, "fixed counts are untouched when auto is off");
  const normalized = context.BiliweaverSettings.normalize({ threads: 12 });
  assert.equal(normalized.threadsAuto, false, "old settings stay fixed");
  assert.equal(context.BiliweaverSettings.normalize({ threadsAuto: "yes" }).threadsAuto, false);
  assert.equal(JSON.stringify(context.BiliweaverSettings.threadsPatch("auto")), '{"threadsAuto":true}');
  assert.equal(JSON.stringify(context.BiliweaverSettings.threadsPatch("24")), '{"threadsAuto":false,"threads":24}');
  bw.guard.reset();
  setSettings({});
});

const LIVE_PATH = "/live-bvc/1/live_1_bluray/";
const livePlayInfo = (p2p = true) => ({ playurl_info: { playurl: {
  p2p_data: { p2p, p2p_type: 3, m_p2p: p2p, m_servers: ["peer.example.com"] },
  stream: [{ protocol_name: "http_hls", format: [{ format_name: "fmp4", codec: [{
    base_url: `${LIVE_PATH}index.m3u8?`,
    url_info: [{ host: "https://live-a.example.com", extra: "?sig=a" }, { host: "https://live-b.example.com", extra: "?sig=b" }]
  }] }] }]
} } });

test("a slow live segment is raced on another host of the same stream", async () => {
  await fresh();
  bw.guard.reset();
  setSettings({});
  resetCdn({ "live-a.example.com": { latency: 4000, size: 300000 }, "live-b.example.com": { size: 300000 } });
  bw.live.transformPlayInfo(livePlayInfo());
  const segment = `https://live-a.example.com${LIVE_PATH}100.m4s?sig=a`;
  assert.equal(JSON.stringify(bw.live.alternatesFor(segment).map((item) => item.url)), JSON.stringify([`https://live-b.example.com${LIVE_PATH}100.m4s?sig=b`]));
  const began = Date.now();
  const result = await bw.live.fetchSegment(segment);
  assert.equal(result.bytes.byteLength, 300000);
  assert.ok(Date.now() - began < 2500, `took ${Date.now() - began} ms`);
  assert.ok(nativeCalls.includes(`https://live-b.example.com${LIVE_PATH}100.m4s?sig=b`), "the other host is asked with its own signature");
  // A failing host hands over to the other at once; with racing off, it does not.
  resetCdn({ "live-a.example.com": { status: 502 }, "live-b.example.com": { size: 300000 } });
  bw.hosts.reset();
  assert.equal((await bw.live.fetchSegment(`https://live-a.example.com${LIVE_PATH}101.m4s?sig=a`)).bytes.byteLength, 300000);
  setSettings({ liveRace: false });
  bw.hosts.reset();
  resetCdn({ "live-a.example.com": { status: 502 }, "live-b.example.com": { size: 300000 } });
  await assert.rejects(bw.live.fetchSegment(`https://live-a.example.com${LIVE_PATH}102.m4s?sig=a`));
  assert.deepEqual(requests.map((item) => item.host), ["live-a.example.com"]);
  bw.hosts.reset();
  setSettings({});
});

test("turning off live P2P hides WebRTC and says so in the play info", async () => {
  setSettings({});
  const original = context.RTCPeerConnection;
  const kept = livePlayInfo();
  bw.live.transformPlayInfo(kept);
  assert.equal(kept.playurl_info.playurl.p2p_data.p2p, true, "off by default: P2P untouched");
  assert.equal(context.RTCPeerConnection, original);
  setSettings({ disableLiveP2P: true });
  assert.equal(context.RTCPeerConnection, undefined);
  const info = livePlayInfo();
  bw.live.transformPlayInfo(info);
  assert.deepEqual({ ...info.playurl_info.playurl.p2p_data }, { p2p: false, p2p_type: 0, m_p2p: false, m_servers: null });
  setSettings({ disableLiveP2P: true, live: false });
  assert.equal(context.RTCPeerConnection, original, "live acceleration off: WebRTC is back");
  setSettings({});
  assert.equal(context.RTCPeerConnection, original);
});

const timingReport = () => {
  let report;
  const listener = (event) => { report = JSON.parse(event.detail).report; };
  context.document.addEventListener("biliweaver:timing-report-result", listener);
  context.document.dispatchEvent(new CustomEvent("biliweaver:timing-report", { detail: JSON.stringify({ id: "t" }) }));
  context.document.removeEventListener("biliweaver:timing-report-result", listener);
  return report;
};

test("developer timing records nothing while its switch is off", async () => {
  await fresh();
  bw.guard.reset();
  resetCdn(healthy());
  setSettings({ prefetch: false });
  bw.timing.reset();
  await bytesOf(await pageFetch(mediaUrl, { headers: { Range: "bytes=0-1048575" } }));
  bw.timing.video("seeking", 1000);
  bw.timing.video("seeked", 1500);
  assert.equal(bw.timing.summary(), null);
  assert.equal(timingReport(), null);
  setSettings({ devTools: true });
  assert.equal(bw.timing.summary().samples, 0, "nothing was kept from before");
  setSettings({});
});

test("developer timing reads its own clock when the caller gives no time", async () => {
  await fresh();
  setSettings({ prefetch: false, devTools: true });
  bw.timing.reset();
  bw.timing.video("seeking");
  bw.timing.video("seeked");
  assert.equal(bw.timing.summary().seek.count, 1);
  assert.ok(bw.timing.summary().seek.p50 >= 0);
  setSettings({});
});

test("developer timing measures startup, seeks, stalls, player requests and pieces", async () => {
  await fresh();
  bw.guard.reset();
  resetCdn(healthy());
  setSettings({ prefetch: false, devTools: true });
  bw.timing.reset();
  await bytesOf(await pageFetch(mediaUrl, { headers: { Range: "bytes=0-1048575" } }));
  bw.timing.video("play", 1000);
  bw.timing.video("playing", 1840);
  bw.timing.video("seeking", 5000);
  bw.timing.video("seeked", 5620);
  bw.timing.video("waiting", 7000);
  bw.timing.video("playing", 7300);
  setSettings({ prefetch: false, devTools: true, enabled: false });
  bw.timing.video("seeking", 9000);
  bw.timing.video("seeked", 11000);
  setSettings({ prefetch: false, devTools: true });
  const summary = bw.timing.summary();
  assert.equal(summary.startupMs, 1840, "from the page start to the first frame");
  assert.equal(summary.startupPlayToFrameMs, 840, "and from play to the first frame");
  assert.equal(summary.seek.count, 1);
  assert.equal(summary.seek.p50, 620);
  assert.equal(summary.seekOff.p50, 2000, "a seek with acceleration off is kept apart");
  assert.equal(summary.stall.count, 1);
  assert.equal(summary.stall.totalMs, 300);
  assert.equal(summary.request.count, 1);
  assert.equal(summary.firstByteUrgent.count, 1, "the first request for a file is a startup request");
  assert.ok(summary.firstByte.p50 <= summary.request.p50);
  assert.ok(summary.piece.count >= 2, JSON.stringify(summary.piece));
  assert.ok(summary.queue.urgent.count >= 1);
  const report = timingReport();
  assert.equal(report.report, "Biliweaver timing");
  assert.ok(report.recent.piece.every((piece) => typeof piece.host === "string" && piece.host.length > 0));
  const text = JSON.stringify(report);
  for (const secret of ["upgcxcode", "upsig", "deadline", "56789"]) assert.ok(!text.includes(secret), `the report holds no address parts: ${secret}`);
  bw.timing.reset();
  assert.equal(bw.timing.summary().samples, 0);
  setSettings({});
});

test("developer timing counts resumed pieces and live races", async () => {
  await fresh();
  bw.guard.reset();
  resetCdn({ "upos-sz-mirrorcos.bilivideo.com": { cutAfter: 300 * 1024 }, "upos-sz-mirrorali.bilivideo.com": {} });
  setSettings({ prefetch: false, cdn: "original", threads: 2, devTools: true });
  bw.timing.reset();
  bw.vod.scan(playurlAnswer);
  bw.hosts.success("upos-sz-mirrorcos.bilivideo.com", 10 * 1024 * 1024, 100);
  bw.hosts.success("upos-sz-mirrorali.bilivideo.com", 1024 * 1024, 100);
  bw.hosts.failure("cn-backup-01.bilivideo.com", "test");
  bw.transfer._files.set(bw.util.fileKey(mediaUrl), { key: bw.util.fileKey(mediaUrl), total: FILE_SIZE, contentType: "video/mp4", entries: [], lastUse: Date.now(), lastEnd: 1048575 });
  await bytesOf(await pageFetch(mediaUrl, { headers: { Range: "bytes=1048576-1572863" } }));
  let summary = bw.timing.summary();
  assert.equal(summary.piece.resumed, 1);
  const piece = timingReport().recent.piece[0];
  assert.equal(piece.attempts, 2);
  assert.ok(piece.resumedBytes > 0);
  assert.equal(piece.host, "upos-sz-mirrorali.bilivideo.com", "the host that finished it");

  bw.hosts.reset();
  resetCdn({ "live-a.example.com": { latency: 4000, size: 300000 }, "live-b.example.com": { size: 300000 } });
  setSettings({ devTools: true });
  bw.live.transformPlayInfo(livePlayInfo());
  await bw.live.fetchSegment(`https://live-a.example.com${LIVE_PATH}200.m4s?sig=a`);
  summary = bw.timing.summary();
  assert.equal(summary.live.count, 1);
  assert.equal(summary.live.raced, 1);
  assert.equal(summary.live.backupWins, 1);
  bw.hosts.reset();
  setSettings({});
});

test("played data stays in memory beyond the budget, up to its own allowance", async () => {
  const MB = 1024 * 1024;
  const key = bw.util.fileKey(mediaUrl);
  const keepsAfterReading = async (patch) => {
    await fresh();
    bw.guard.reset();
    resetCdn(healthy());
    setSettings({ prefetch: false, chunkKB: 512, ...patch });
    // Earlier tests left pieces counted that no file holds any more; measure from there.
    const base = bw.transfer.cacheSize();
    bw.transfer.limits.budget = base + 3 * MB;
    bw.transfer.limits.played = 4 * MB;
    // 800 kbit/s is 100 KB a second: at 50 s the video has passed 5.1 MB and everything
    // before about 4.1 MB is more than ten seconds back.
    bw.media.setBitrate(key, 800 * 1024);
    withVideo({ isConnected: true, currentTime: 50, duration: 600 });
    bw.media.update(false);
    for (let i = 0; i < 6; i += 1) await bytesOf(await pageFetch(mediaUrl, { headers: { Range: `bytes=${i * MB}-${(i + 1) * MB - 1}` } }));
    for (let i = 0; i < 40 && bw.slots.inUse + bw.slots.queued; i += 1) await sleep(25);
    const held = bw.transfer.cacheSize() - base;
    bw.transfer.limits.budget = 0;
    bw.transfer.limits.played = 0;
    delete context.document.querySelector;
    bw.media.forgetVideo();
    return held;
  };
  const withKeep = await keepsAfterReading({ keepPlayed: true });
  const without = await keepsAfterReading({ keepPlayed: false });
  assert.ok(without <= 3 * MB, `without it the cache stays within the budget, held ${without}`);
  assert.ok(withKeep >= 5.5 * MB, `with it the passed 4 MB stay as well, held ${withKeep}`);
  setSettings({});
  assert.equal(bw.settings.keepPlayed, true, "on by default");
});

const REPLAY_BASE = "https://live-a.example.com/live-bvc/9/clip/";
const replayList = (count, ended) => `#EXTM3U\n#EXT-X-MAP:URI="h.m4s"\n${Array.from({ length: count }, (_, i) => `#EXTINF:4,\n${i}.m4s`).join("\n")}\n${ended ? "#EXT-X-ENDLIST\n" : ""}`;

test("a finished playlist (a replay clip) loads ahead of the segment asked for, not the last ones", async () => {
  await fresh();
  bw.guard.reset();
  bw.live.segments.clear();
  bw.live.replays.clear();
  resetCdn({ "live-a.example.com": { size: 20000 } });
  setSettings({ live: true, prefetch: true });
  const parsed = bw.live.parsePlaylist(replayList(20, true), `${REPLAY_BASE}index.m3u8`);
  assert.equal(parsed.ended, true);
  assert.equal(bw.live.parsePlaylist(replayList(20, false), `${REPLAY_BASE}index.m3u8`).ended, false);
  // The player loads the playlist through fetch; the engine reads it on the way.
  nextPlaylist = replayList(20, true);
  await bytesOf(await pageFetch(`${REPLAY_BASE}index.m3u8`));
  const loaded = () => [...bw.live.segments.keys()].map((url) => url.replace(REPLAY_BASE, "")).sort();
  assert.ok(loaded().includes("0.m4s") && loaded().includes("2.m4s"), `the first segments load: ${loaded()}`);
  assert.ok(!loaded().includes("19.m4s"), "the last segment is not the live edge here");
  // The player seeks into the middle: segment 10 is asked for, 11 to 16 start loading.
  await bytesOf(await pageFetch(`${REPLAY_BASE}10.m4s`));
  for (let i = 0; i < 40 && bw.slots.inUse + bw.slots.queued; i += 1) await sleep(25);
  for (const name of ["11.m4s", "12.m4s", "16.m4s"]) assert.ok(loaded().includes(name), `${name} loads ahead: ${loaded()}`);
  assert.ok(!loaded().includes("17.m4s"), "no further than six segments");
  // A playlist that is still running keeps the old behaviour: its newest segments.
  bw.live.segments.clear();
  nextPlaylist = replayList(20, false);
  await bytesOf(await pageFetch(`${REPLAY_BASE}live.m3u8`));
  assert.ok(loaded().includes("19.m4s") && !loaded().includes("0.m4s"), `the live edge: ${loaded()}`);
  setSettings({});
});

test("a comparison jump onto data the player already held is left out", async () => {
  const result = bw.compare.summarize([
    { mode: "on", ms: 20, warm: true }, { mode: "on", ms: 900 }, { mode: "on", ms: 950 },
    { mode: "off", ms: 40, warm: true }, { mode: "off", ms: 1800 }, { mode: "off", ms: 1900 }
  ]);
  assert.equal(result.ok, true);
  assert.equal(result.warm, 2);
  assert.equal(result.on.count, 2);
  assert.ok(result.on.p50 >= 900, `the warm 20 ms jump does not count, median ${result.on.p50}`);
  const allWarm = bw.compare.summarize([{ mode: "on", ms: 5, warm: true }, { mode: "off", ms: 5, warm: true }]);
  assert.equal(allWarm.ok, false);
  assert.equal(allWarm.reason, "warm");
});

const COS = "upos-sz-mirrorcos.bilivideo.com";
const ALI = "upos-sz-mirrorali.bilivideo.com";
const HW = "upos-sz-mirrorhw.bilivideo.com";
const measure = (host, kBps, times = 3) => { for (let i = 0; i < times; i += 1) bw.hosts.success(host, 1024 * 1024, 1024 / kBps * 1000); };

test("a host several times slower than the fastest gets nothing the player waits for", async () => {
  await fresh();
  setSettings({});
  const candidates = [{ host: COS }, { host: ALI }];
  measure(COS, 4000);
  measure(ALI, 400);
  // The fast host is busy: speed alone, shared among its requests, would hand over to ali.
  bw.hosts.get(COS).inflight = 20;
  assert.equal(bw.hosts.pick(candidates).host, COS);
  assert.equal(bw.hosts.pick(candidates, new Set(), { bytes: 131072 }).host, COS);
  assert.equal(bw.hosts.snapshot().find((item) => item.host === ALI).slow, true);
  // Nothing else left (cos already asked, or cooling down): the slow one still serves.
  assert.equal(bw.hosts.pick(candidates, new Set([COS])).host, ALI);
  bw.hosts.get(COS).cooldownUntil = Date.now() + 60000;
  assert.equal(bw.hosts.pick(candidates).host, ALI);
  bw.hosts.get(COS).cooldownUntil = 0;
  // A last resort address does not stand in for the slow host.
  assert.equal(bw.hosts.pick([...candidates, { host: "peer.example.com", penalty: 4 }], new Set([COS])).host, ALI);
  // A backup copy goes to a host that is not slow when there is one.
  measure(HW, 2000);
  bw.hosts.get(HW).inflight = 20;
  assert.equal(bw.hosts.pick([...candidates, { host: HW }], new Set([COS])).host, HW);
  // Prefetch probes it once its measurement is a minute old, and a good result brings it back.
  bw.hosts.get(ALI).measuredAt = Date.now() - 61000;
  const probe = Array.from({ length: 8 }, () => bw.hosts.pick(candidates, new Set(), { explore: true })).find((item) => item.explored);
  assert.equal(probe?.host, ALI);
  bw.hosts.success(ALI, 1024 * 1024, 200);
  assert.equal(bw.hosts.pick(candidates).host, ALI, "fast again, and idle");
  bw.hosts.reset();
});

test("too few samples or an old measurement never mark a host as slow", async () => {
  await fresh();
  setSettings({});
  const candidates = [{ host: COS }, { host: ALI }];
  const choosesAli = () => { bw.hosts.get(COS).inflight = 20; return bw.hosts.pick(candidates).host === ALI; };
  measure(COS, 4000);
  measure(ALI, 400, 2);
  assert.ok(choosesAli(), "two samples are not enough");
  bw.hosts.reset();
  measure(COS, 4000, 2);
  measure(ALI, 400);
  assert.ok(choosesAli(), "nor two of the host compared with");
  bw.hosts.reset();
  measure(COS, 4000);
  measure(ALI, 400);
  bw.hosts.get(ALI).measuredAt = Date.now() - bw.hosts.slow.staleMs - 1000;
  assert.ok(choosesAli(), "an old measurement has expired");
  bw.hosts.reset();
  measure(COS, 1200);
  measure(ALI, 400);
  assert.ok(choosesAli(), "three times slower is not several times");
  bw.hosts.reset();
});

test("through the downloader, a slow host is asked for nothing at urgent or high priority", async () => {
  await fresh();
  bw.guard.reset();
  resetCdn({ [COS]: {}, [ALI]: {} });
  setSettings({ prefetch: false, cdn: "original", threads: 16 });
  bw.vod.scan(playurlAnswer);
  measure(COS, 4000);
  measure(ALI, 40);
  bw.hosts.failure("cn-backup-01.bilivideo.com", "test");
  same(await bytesOf(await pageFetch(mediaUrl, { headers: { Range: "bytes=0-4194303" } })), 0, 4194303);
  same(await bytesOf(await pageFetch(mediaUrl, { headers: { Range: "bytes=4194304-6291455" } })), 4194304, 6291455);
  assert.deepEqual(requests.filter((item) => item.host !== COS), []);
  setSettings({});
});

// The core in a page of its own, as at document_start, to watch what it adds to the page.
function loadCore(saved, settings, { head = true } = {}) {
  const added = [];
  const parent = { appendChild: (node) => added.push(node) };
  const page = new EventTarget();
  page.createElement = (tag) => ({ tag });
  if (head) page.head = parent;
  page.documentElement = head ? { appendChild: () => assert.fail("the head was there") } : parent;
  const store = new Map([["biliweaver:hosts", JSON.stringify(saved)], ["biliweaver:settings", JSON.stringify(settings)]]);
  const world = vm.createContext({
    console, URL, Headers, Response, Event, CustomEvent, EventTarget, DOMException, performance,
    setTimeout: () => 0, clearTimeout, setInterval: () => 0,
    fetch: async () => new Response(""), XMLHttpRequest: FakeXHR, document: page,
    localStorage: { getItem: (key) => store.get(key) ?? null, setItem: () => {} }
  });
  world.globalThis = world;
  for (const file of ["shared/settings.js", "page/core.js"]) vm.runInContext(readFileSync(join(root, file), "utf8"), world, { filename: file });
  return added;
}

test("a new page connects early to the fastest remembered hosts", async () => {
  const now = Date.now();
  const saved = {
    "a.example.com": { at: now, speed: 100 },
    "b.example.com": { at: now, speed: 4000 },
    "c.example.com": { at: now, speed: 500 },
    "d.example.com": { at: now, speed: 900 },
    "cooling.example.com": { at: now, speed: 9000, coolUntil: now + 60000 },
    "old.example.com": { at: now - 7 * 60 * 60 * 1000, speed: 9000 },
    "x.mcdn.bilivideo.cn": { at: now, speed: 9000 }
  };
  const added = loadCore(saved, {});
  await sleep(10);
  assert.deepEqual(added.map((link) => [link.tag, link.rel, link.crossOrigin, link.href]),
    ["b", "d", "c"].map((name) => ["link", "preconnect", "anonymous", `https://${name}.example.com`]));
  const early = loadCore(saved, {}, { head: false });
  await sleep(10);
  assert.equal(early.length, 3, "without a head yet, the root element takes them");
  for (const settings of [{ enabled: false }, { rememberHosts: false }]) {
    const none = loadCore(saved, settings);
    await sleep(10);
    assert.equal(none.length, 0, JSON.stringify(settings));
  }
});

// Reads a response chunk by chunk, noting when the first one came.
async function readChunks(response) {
  const began = Date.now();
  const reader = response.body.getReader();
  const chunks = [];
  let firstMs = null;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    if (firstMs === null) firstMs = Date.now() - began;
    chunks.push(value);
  }
  const all = new Uint8Array(chunks.reduce((sum, chunk) => sum + chunk.length, 0));
  let at = 0;
  for (const chunk of chunks) { all.set(chunk, at); at += chunk.length; }
  return { chunks, all, firstMs };
}
const exactly = (actual, start, end) => assert.ok(Buffer.from(actual).equals(Buffer.from(fileBytes.subarray(start, end + 1))), `every byte of ${start}-${end}, once and in order (got ${actual.length})`);
const alone = async (map, settings = {}) => {
  await fresh();
  bw.guard.reset();
  resetCdn(map);
  setSettings({ prefetch: false, cdn: "original", threads: 1, chunkKB: 512, ...settings });
  bw.vod.scan(playurlAnswer);
  // cos is the one asked first; ali is the other, measured too little to count as slow.
  measure(COS, 20000);
  measure(ALI, 10000, 1);
  bw.hosts.failure("cn-backup-01.bilivideo.com", "test");
};

test("the first piece the player waits for is passed on as it arrives", async () => {
  // 128 KB at 256 KB/s: half a second, in two parts.
  await alone({ [COS]: { bps: 256 * 1024 } });
  const began = Date.now();
  const response = await pageFetch(mediaUrl, { headers: { Range: "bytes=0-131071" } });
  const answered = Date.now() - began;
  assert.ok(answered < 420, `answered at the first bytes, not after the piece: ${answered} ms`);
  assert.equal(response.headers.get("content-range"), `bytes 0-131071/${FILE_SIZE}`);
  const { chunks, all } = await readChunks(response);
  assert.ok(chunks.length >= 2, `in parts: ${chunks.length}`);
  exactly(all, 0, 131071);
  // The cache has the whole piece.
  const before = requests.length;
  exactly((await readChunks(await pageFetch(mediaUrl, { headers: { Range: "bytes=0-131071" } }))).all, 0, 131071);
  assert.equal(requests.length, before);
});

test("without progressive (an XHR), the answer waits for the whole first piece", async () => {
  await alone({ [COS]: { bps: 256 * 1024 } });
  const began = Date.now();
  const result = await bw.transfer.fetchRange({ key: bw.util.fileKey(mediaUrl), candidates: [{ url: mediaUrl, host: COS }], start: 0, end: 131071 });
  assert.ok(Date.now() - began >= 450);
  exactly(await result.body(), 0, 131071);
});

test("a first piece that breaks off midway goes on without repeating a byte", async () => {
  await alone({ [COS]: { cutAfter: 64 * 1024, bps: 1024 * 1024 }, [ALI]: { bps: 1024 * 1024 } });
  const resumed = bw.stats.counters.resumedPieces;
  exactly((await readChunks(await pageFetch(mediaUrl, { headers: { Range: "bytes=0-524287" } }))).all, 0, 524287);
  assert.equal(requests[0].host, COS);
  assert.ok(bw.stats.counters.resumedPieces > resumed);
});

test("a backup copy of a first piece already being passed on adds only what is missing", async () => {
  // cos starts, then stands still for longer than the backup waits.
  await alone({ [COS]: { bps: 20 * 1024 }, [ALI]: {} }, { threads: 2 });
  const response = await pageFetch(mediaUrl, { headers: { Range: "bytes=0-131071" } });
  exactly((await readChunks(response)).all, 0, 131071);
  assert.deepEqual(requests.map((item) => item.host), [COS, ALI], "cos first, then the backup");
});

test("with no data at all, the player's own request still goes out", async () => {
  await alone({ [COS]: { status: 500 }, [ALI]: { status: 500 } });
  const fallbacks = bw.stats.counters.fallbacks;
  const response = await pageFetch(mediaUrl, { headers: { Range: "bytes=0-131071" } });
  assert.equal(response.status, 500, "the host's own answer, not one of ours");
  assert.equal(bw.stats.counters.fallbacks, fallbacks + 1);
  bw.guard.reset();
});

test("giving up while the first piece is arriving stops it", async () => {
  await alone({ [COS]: { bps: 128 * 1024 } });
  const controller = new AbortController();
  const response = await pageFetch(mediaUrl, { headers: { Range: "bytes=0-524287" }, signal: controller.signal });
  const reader = response.body.getReader();
  await reader.read();
  controller.abort();
  await assert.rejects(async () => { for (;;) if ((await reader.read()).done) return; }, { name: "AbortError" });
  for (let i = 0; i < 40 && bw.slots.inUse + bw.slots.queued; i += 1) await sleep(25);
  assert.equal(bw.slots.inUse + bw.slots.queued, 0);
});

test("a host that sends too much after bytes were passed on breaks that download off", async () => {
  await alone({ [COS]: { extra: 64 * 1024, bps: 1024 * 1024 }, [ALI]: {} });
  const response = await pageFetch(mediaUrl, { headers: { Range: "bytes=0-99999" } });
  // The second chunk overflows the range: the read fails instead of going on with other data.
  await assert.rejects(readChunks(response), /wrong data/);
  assert.equal(requests[0].host, COS);
  assert.ok(bw.recentErrors().some((item) => item.kind === "stream"));
  bw.guard.reset();
  setSettings({});
});

let failed = 0;
for (const [name, fn] of tests) {
  const began = Date.now();
  try {
    await fn();
    console.log(`ok   ${name} (${Date.now() - began} ms)`);
  } catch (error) {
    failed += 1;
    console.log(`FAIL ${name}\n     ${error.stack || error}`);
  }
}
console.log(failed ? `${failed} of ${tests.length} failed` : `all ${tests.length} passed`);
process.exit(failed ? 1 : 0);
