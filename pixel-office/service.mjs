#!/usr/bin/env node
// Pixel Office 3D 的后台服务：在本机开一个地址（只认 127.0.0.1），用你自己的浏览器打开办公室。
//   页面：www/ 里打包好的办公室（index.html + pixel-office.min.js）
//   /api/state?office=<项目>：读这台电脑上 Gerdr 各项目里 Superagent 面板的数据，整理成办公室要的样子（只读，不写那边任何东西）
//     tasks：待办 / 进行中 / 待验收的任务，每个带 live（working 在干活 / waiting 在等别人 / you 要你拍板 / stopped 停下了）和开着的问题
//     secy：秘书自己在等你回答的问题（superagent.json 的 asks 里 status = open 的）
//     mail：外面来的消息和去向（state：delivered / attached = 交给了 tasks 里那个任务，accepted = 新建了任务，ignored = 不接，
//           waiting = 秘书问了你，pending = 还没判断）。页面按“没见过的 id”让快递员送信，秘书按去向把信送到那个员工身边
//     gpu：整台 Mac 的显卡占用（ioreg，不用 sudo）和占得最多的几个程序；you：拉数据的是哪个浏览器
//
// 两种跑法：
//   Gerdr 插件（addon.json 的 service）：stdin 收 hello / settings（端口），stdout 报状态和地址（设置页「打开」按钮、侧边栏按钮用）；
//     stdin 关了就退出。
//   开发：node office/addon/service.mjs --dev [端口，默认 8779]：页面直接用 office/ 的源码，/engine/… 指到仓库根目录的 engine/，
//     改了代码刷新就能看到；2D 版在 /2d/office2d/（/2d/… 指到仓库根目录）。
// 只用 Node 自带的模块（插件商店里带服务的插件都这样跑：command 是 node）。
import { execFile } from "node:child_process";
import fs from "node:fs";
import http from "node:http";
import os from "node:os";
import path from "node:path";
import readline from "node:readline";
import { fileURLToPath } from "node:url";

const HERE = path.dirname(fileURLToPath(import.meta.url));
const argv = process.argv.slice(2);
const DEV = argv.includes("--dev");
const GERDR = process.env.GERDR_DIR || path.join(os.homedir(), ".gerdr");
const WWW = DEV ? path.resolve(HERE, "..") : path.join(HERE, "www");
const ENGINE = DEV ? path.resolve(HERE, "../../engine") : null;
const DEFAULT_PORT = 7880;
const log = (...a) => process.stderr.write(a.join(" ") + "\n");
const say = (o) => { if (!DEV) process.stdout.write(JSON.stringify(o) + "\n"); };

// 跑一个命令拿 stdout；失败（没有这个命令、超时）给 ""
const run = (cmd, args, timeout = 5000) =>
  new Promise((res) => execFile(cmd, args, { timeout, maxBuffer: 64 << 20 }, (err, stdout) => res(err && !stdout ? "" : String(stdout || ""))));
const readJSON = (f) => { try { return JSON.parse(fs.readFileSync(f, "utf8")); } catch { return null; } };
const dirs = (d) => { try { return fs.readdirSync(d, { withFileTypes: true }).filter((e) => e.isDirectory() || e.isSymbolicLink()).map((e) => e.name); } catch { return []; } };

// ---- 每个 Gerdr 项目一间办公室 ----
// 一个项目的面板都在 <panels>/<名字>/：数据在 user/data/superagent.json。别的面板也可能存一个 superagent.json，
// 所以先挑 ui/package.json 是 gerdr-panel-superagent 的；有几个时挑数据最新的
function findData(panels) {
  let best = null;
  for (const name of dirs(panels)) {
    const dir = path.join(panels, name), f = path.join(dir, "user", "data", "superagent.json");
    let mt;
    try { mt = fs.statSync(f).mtimeMs; } catch { continue; }
    let sa = false;
    try { sa = fs.readFileSync(path.join(dir, "ui", "package.json"), "utf8").includes('"gerdr-panel-superagent"'); } catch {}
    if (!best || sa > best.sa || (sa === best.sa && mt > best.mt)) best = { data: path.dirname(f), sa, mt };
  }
  return best && best.data;
}
let offCache = { at: 0, v: [] };
async function offices() {
  if (Date.now() - offCache.at < 10000) return offCache.v;
  const names = {};
  try { for (const p of JSON.parse((await run("gerdr", ["project", "list"])) || "{}").projects || []) names[p.id] = p.name || p.id; } catch {}
  const out = [];
  const d0 = process.env.SUPERAGENT_DATA ? process.env.SUPERAGENT_DATA.replace(/^~(?=\/)/, os.homedir()) : findData(path.join(GERDR, "panels"));
  if (d0) out.push({ id: "default", name: names.default || "default", data: d0 });
  for (const id of dirs(path.join(GERDR, "projects")).sort()) {
    if (id === "default") continue;
    const d = findData(path.join(GERDR, "projects", id, "panels"));
    if (d) out.push({ id, name: names[id] || id, data: d });
  }
  offCache = { at: Date.now(), v: out };
  return out;
}

// 会话 id → 状态（running / idle / waiting / error …），每个项目 2 秒缓存
const sessCache = {};
async function sessions(project) {
  const c = (sessCache[project] ??= { at: 0, map: {} });
  if (Date.now() - c.at < 2000) return c.map;
  try { const m = {}; for (const s of JSON.parse((await run("gerdr", ["session", "list", "--all", "--project", project])) || "[]")) m[s.id] = s.status || ""; c.map = m; } catch {}
  c.at = Date.now();
  return c.map;
}

// working = 会话在跑；you = 问了你 / 在等你批准；waiting = 在等别人；stopped = 都不是
function liveOf(t, sess) {
  if ((t.asks || []).some((a) => a.status === "open")) return "you";
  const s = sess[t.session || ""] || "";
  if (["waiting", "error", "permission"].includes(s)) return "you";
  if (s === "running") return "working";
  if ((t.waits || []).some((w) => !w.end)) return "waiting";
  return "stopped";
}

const num = (id) => (/^\D?\d+$/.test(id) ? +id.replace(/^\D/, "") : 0);
// 额度（Claude Code 的 5 小时 / 本周）：只有 Gerdr 界面那一半读得到（g.usage），插件的 index.tsx 每 3 分钟发过来一次
//   { h5: { p, resetsAt }, week: { p, resetsAt }, at }；开发模式（--dev）里没有，办公室按“额度还多”画
let USAGE = null;
async function state(office) {
  const offs = await offices();
  const o = offs.find((x) => x.id === office) || offs[0];
  const list = offs.map((x) => ({ id: x.id, name: x.name }));
  if (!o) return { tasks: [], mail: [], secy: { asks: [] }, at: Date.now(), gpu: await gpu(), usage: USAGE, office, offices: [] };
  const sess = await sessions(o.id);
  const tasks = [];
  let mail = [];
  let reqFiles = [];
  try { reqFiles = fs.readdirSync(path.join(o.data, "reqs")).filter((f) => f.endsWith(".json")); } catch {}
  for (const f of reqFiles) {
    const req = readJSON(path.join(o.data, "reqs", f));
    if (!req) continue;
    for (const t of req.tasks || []) {
      if (t.origin) mail.push({ id: "o:" + t.id, at: t.createdAt || 0, title: t.title || "", state: "accepted", tasks: [t.id] });
      if (!["todo", "running", "review"].includes(t.status)) continue;
      tasks.push({
        id: t.id, title: t.title || "", status: t.status, live: liveOf(t, sess),
        asks: (t.asks || []).filter((a) => a.status === "open").map((a) => ({ id: a.id, title: a.title || "" })),
        waits: (t.waits || []).filter((w) => !w.end).map((w) => String(w.what || "").slice(0, 80)),
        summary: String(t.summary || "").slice(0, 160), updatedAt: t.updatedAt || 0,
      });
    }
    for (const a of req.activity || []) if (a.kind === "message") mail.push({ id: `m:${req.id}:${a.at}`, at: a.at || 0, title: String(a.text || "").slice(0, 60) });
  }
  const secy = { asks: [] };
  const sa = readJSON(path.join(o.data, "superagent.json"));
  if (sa) {
    // 秘书自己在等你回答的问题（任务面板上「秘书 · 等你」那几条）
    secy.asks = (sa.asks || []).filter((a) => a.status === "open").map((a) => ({ id: a.id, title: a.title || "" }));
    for (const it of sa.items || []) {
      const ev = it.event || {};
      mail.push({ id: "c:" + it.id, at: it.at || it.sentAt || 0, title: String(ev.title || ev.text || "").slice(0, 80), state: it.state || "pending", tasks: it.tasks || [] });
    }
  }
  // 秘书收件箱里的一条消息新建了任务：那个任务的“来源”就不再单算一封信
  const via = new Set(mail.filter((m) => m.id.startsWith("c:")).flatMap((m) => m.tasks || []));
  mail = mail.filter((m) => !(m.id.startsWith("o:") && via.has((m.tasks || [])[0]))).sort((a, b) => a.at - b.at).slice(-200);
  tasks.sort((a, b) => num(a.id) - num(b.id));
  return { tasks, mail, secy, at: Date.now(), gpu: await gpu(), usage: USAGE, office: o.id, offices: list };
}

// ---- 显卡占用（Mac）：total = 驱动报的 Device Utilization %；top = 两次之间每个程序占了多少（GPU 客户端的 accumulatedGPUTime 增量，按 .app 合并）----
const NICE = { Storage: "系统设置·储存空间", WindowServer: "WindowServer（屏幕合成）" };
const gpuSt = { at: 0, v: null, snap: null, snapAt: 0, names: {} };
async function appName(pid, short) {
  const c = gpuSt.names;
  if (!(pid in c)) {
    const p = (await run("ps", ["-p", pid, "-o", "comm="], 2000)).trim();
    const m = /\/([^/]+)\.app(ex)?\//.exec(p);
    const n = m ? m[1] : short;
    c[pid] = NICE[n] || n || short;
  }
  return c[pid];
}
async function gpu() {
  if (process.platform !== "darwin") return null;
  if (Date.now() - gpuSt.at < 2000) return gpuSt.v;
  const now = Date.now() / 1000;
  gpuSt.at = Date.now();
  const out = await run("ioreg", ["-l", "-w0", "-r", "-c", "IOAccelerator"], 3000);
  if (!out) return (gpuSt.v = null);
  const m = /"Device Utilization %"=(\d+)/.exec(out);
  const snap = {};
  const re = /"IOUserClientCreator" = "pid (\d+), ([^"]*)"([\s\S]*?)(?="IOUserClientCreator"|$)/g;
  for (let b; (b = re.exec(out)); ) {
    let sum = 0;
    for (const g of b[3].matchAll(/"accumulatedGPUTime"=(\d+)/g)) sum += +g[1];
    if (sum) { const k = b[1] + "\t" + b[2]; snap[k] = (snap[k] || 0) + sum; }
  }
  const top = [];
  if (gpuSt.snap && now - gpuSt.snapAt < 30 && now > gpuSt.snapAt) {
    const dt = now - gpuSt.snapAt, per = {};
    for (const [k, v] of Object.entries(snap)) {
      const d = v - (gpuSt.snap[k] ?? v);
      if (d > 0) { const [pid, short] = k.split("\t"); const n = await appName(pid, short); per[n] = (per[n] || 0) + d / (dt * 1e9) * 100; }
    }
    for (const [n, v] of Object.entries(per).sort((a, b) => b[1] - a[1])) if (v >= 1 && top.length < 4) top.push([n, Math.round(v)]);
  }
  gpuSt.snap = snap; gpuSt.snapAt = now;
  return (gpuSt.v = { total: m ? +m[1] : null, top });
}

// 拉数据的这个连接是哪个程序开的：lsof 按对方端口找进程 → App 名，页面拿它在“占得最多的程序”里找自己那一项。按端口缓存 60 秒
const peerCache = {};
async function peerApp(port) {
  if (process.platform !== "darwin") return null;
  const c = peerCache[port];
  if (c && Date.now() - c.at < 60000) return c.v;
  let v = null;
  for (const pid of (await run("lsof", ["-t", "-nP", `-iTCP@127.0.0.1:${port}`], 2000)).split(/\s+/).filter(Boolean)) {
    if (pid === String(process.pid)) continue;
    if ((await run("ps", ["-p", pid, "-o", "comm="], 2000)).includes(".app/")) v = await appName(pid, "");
    break;
  }
  peerCache[port] = { at: Date.now(), v };
  return v;
}

// ---- HTTP ----
const TYPES = { ".html": "text/html; charset=utf-8", ".js": "text/javascript; charset=utf-8", ".mjs": "text/javascript; charset=utf-8", ".json": "application/json; charset=utf-8",
  ".css": "text/css; charset=utf-8", ".png": "image/png", ".jpg": "image/jpeg", ".svg": "image/svg+xml", ".wasm": "application/wasm" };
let port = 0;
function send(res, code, body, type, extra = {}) {
  res.writeHead(code, { "Content-Type": type, "Content-Length": Buffer.byteLength(body), ...extra });
  res.end(body);
}
function file(res, root, rel) {
  const p = path.resolve(root, "." + path.posix.normalize("/" + rel));
  if (!p.startsWith(root + path.sep) && p !== root) return send(res, 404, "not found", "text/plain");
  fs.readFile(p, (err, buf) => {
    if (err) return send(res, 404, "not found", "text/plain");
    // no-cache：插件更新 / 改了代码以后刷新就是新的（ES module 默认按 Last-Modified 缓存）
    send(res, 200, buf, TYPES[path.extname(p).toLowerCase()] || "application/octet-stream", { "Cache-Control": "no-cache" });
  });
}
const server = http.createServer(async (req, res) => {
  // 只认用本机地址打开的：别的网站借 DNS 重绑定指到 127.0.0.1 也读不到任务数据
  const host = String(req.headers.host || "").replace(/:\d+$/, "");
  if (!["127.0.0.1", "localhost", "[::1]"].includes(host)) return send(res, 403, "forbidden", "text/plain");
  if (req.method !== "GET" && req.method !== "HEAD") return send(res, 405, "method not allowed", "text/plain");
  const u = new URL(req.url, "http://x");
  try {
    if (u.pathname === "/api/state") {
      const st = await state(u.searchParams.get("office") || "default");
      const ra = req.socket.remoteAddress || "";
      if (ra === "127.0.0.1" || ra === "::ffff:127.0.0.1") st.you = await peerApp(req.socket.remotePort);
      return send(res, 200, JSON.stringify(st), "application/json; charset=utf-8", { "Cache-Control": "no-store" });
    }
    if (ENGINE && u.pathname.startsWith("/engine/")) return file(res, ENGINE, u.pathname.slice("/engine/".length));
    // 开发：2D 版（office2d/，用到 office/ 的 people.js、data.js 和 home2d/ 的 px.js）挂在 /2d/ 底下，指到仓库根目录：/2d/office2d/
    if (DEV && u.pathname.startsWith("/2d/")) { const rel = decodeURIComponent(u.pathname.slice("/2d/".length)); return file(res, path.resolve(HERE, "../.."), rel.endsWith("/") ? rel + "index.html" : rel); }
    return file(res, WWW, u.pathname === "/" ? "index.html" : decodeURIComponent(u.pathname.slice(1)));
  } catch (e) {
    log("request failed:", e && e.stack || e);
    send(res, 500, "error", "text/plain");
  }
});

// 设置页里显示的状态跟着 Gerdr 的语言（hello 里的 lang）；没收到 hello（本地开发）按中文
let zh = true;
const tx = (cn, en) => (zh ? cn : en);

// 端口被占了就往后找一个（最多 20 个），找到的报给 Gerdr
function listen(want) {
  return new Promise((resolve) => {
    let p = want;
    const tryOne = () => {
      server.once("error", (e) => {
        if (e.code === "EADDRINUSE" && p < want + 20) { p++; tryOne(); }
        else { log("listen failed:", e.message); say({ type: "status", text: tx(`端口 ${want} 起不来：${e.message}`, `Port ${want} won't open: ${e.message}`) }); resolve(0); }
      });
      server.listen(p, "127.0.0.1", () => {
        server.removeAllListeners("error");
        port = p;
        const url = `http://127.0.0.1:${p}/`;
        say({ type: "status", text: p === want ? url : tx(`${url}（${want} 被占用）`, `${url} (${want} is taken)`), links: { open: url } });
        if (DEV) console.log("Superagent 办公室：" + url);
        resolve(p);
      });
    };
    tryOne();
  });
}
async function relisten(want) {
  if (port === want) return;
  if (port) await new Promise((r) => server.close(() => r()));
  port = 0;
  await listen(want);
}

if (DEV) {
  const p = +argv.find((a) => /^\d+$/.test(a)) || 8779;
  listen(p);
} else {
  // Gerdr 插件：先收设置里的端口再开（hello 之后紧跟着 settings）；一秒没收到就用默认的
  let started = false;
  const start = (p) => { started = true; relisten(p); };
  const fallback = setTimeout(() => !started && start(DEFAULT_PORT), 1000);
  const rl = readline.createInterface({ input: process.stdin });
  rl.on("line", (line) => {
    let m;
    try { m = JSON.parse(line); } catch { return; }
    if (m.type === "hello" && m.lang) { zh = m.lang === "zh"; return; }
    if (m.type === "message" && m.data && m.data.usage !== undefined) { USAGE = m.data.usage; return; }
    if (m.type === "settings") { clearTimeout(fallback); start(Math.max(1024, Math.min(65535, +(m.settings && m.settings.port) || DEFAULT_PORT))); }
  });
  // stdin 关了 = 要停：关掉服务，3 秒内退出
  rl.on("close", () => { server.close(); setTimeout(() => process.exit(0), 200).unref(); });
}
