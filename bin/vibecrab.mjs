#!/usr/bin/env node
// vibecrab: your Claude Code usage as a local recap. One command, macOS, Linux and Windows.
// Reads usage with ccusage, merges it into ~/.vibecrab/history.json (days are never deleted),
// builds one HTML file and opens it. Nothing is uploaded.
import { spawnSync, spawn } from "node:child_process";
import { mkdirSync, writeFileSync, existsSync, readFileSync, statSync, createReadStream, unlinkSync } from "node:fs";
import { createServer } from "node:http";
import { homedir, tmpdir, platform } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const pkg = JSON.parse(readFileSync(join(root, "package.json"), "utf8"));
const args = process.argv.slice(2), flag = (f) => args.includes(f), val = (f, d) => { const i = args.indexOf(f); return i >= 0 && args[i + 1] ? args[i + 1] : d; };
const isWin = platform() === "win32";
const repoSlug = (pkg.repository?.url || "").match(/github\.com[/:]([^/]+\/[^/]+?)(?:\.git)?$/)?.[1] || "";

if (flag("--version") || flag("-v")) { console.log(pkg.version); process.exit(0); }
if (flag("--help") || flag("-h")) {
  console.log(`vibecrab ${pkg.version}: your Claude Code usage as a playful local recap. Unofficial.

Usage: vibecrab [options]
  (no options)     read usage with ccusage, update the history, build the page, open it
  --demo           open the page with made-up sample data (no Claude Code needed)
  --live           serve the page on http://127.0.0.1 and refresh the numbers every 2 minutes
  --install-app    one-time setup: a Vibecrab icon, plus a background job that refreshes your numbers every 15 minutes
  --uninstall-app  remove the icon and the background job (your history stays)
  --dry-run        with --install-app: show what would be created, change nothing
  --status         show installed version, last refresh and what the updater did
  --refresh        refresh the numbers now without opening anything (what the background job runs)
  --update-app     replace the installed copy with this version
  --no-auto-update / --auto-update   turn the daily "is there a newer version?" check off or on (default on)
  --wake-on HH:MM  every day at that time send one tiny "hi" to Claude Code, so your 5-hour window opens while you sleep
  --wake-off       stop that
  --import-chats <file>   add claude.ai chats from the official data export (zip or conversations.json), as estimates
  --no-open        do not open the browser, just print the page path
  --home <dir>     where to keep history.json, index.html and badge.svg (default ~/.vibecrab)
  --version, --help

Environment: VIBECRAB_NAME sets the nickname shown on the card, VIBECRAB_HOME the data folder.
What it reads: the output of ccusage. What it writes: ${join(homedir(), ".vibecrab")}. What it sends: nothing.`);
  process.exit(0);
}
const [major] = process.versions.node.split(".").map(Number);
if (major < 18) { console.error(`vibecrab needs Node 18 or newer (you have ${process.versions.node}). Get it from https://nodejs.org`); process.exit(1); }

const home = val("--home", process.env.VIBECRAB_HOME || join(homedir(), ".vibecrab"));
const history = join(home, "history.json"), page = join(home, "index.html");
mkdirSync(home, { recursive: true });

if (flag("--status")) {
  // What is installed, when it last refreshed, and what the updater did. Nothing is changed.
  const { readConfig, newer } = await import("../scripts/selfupdate.mjs");
  const cfg = readConfig(home), ago = (t) => { if (!t) return "never"; const m = Math.round((Date.now() - t) / 60000); return m < 90 ? `${m} min ago` : m < 2880 ? `${Math.round(m / 60)} h ago` : `${Math.round(m / 1440)} days ago`; };
  const appCopy = join(home, "app", "package.json"); let appV = null; try { appV = JSON.parse(readFileSync(appCopy, "utf8")).version; } catch {}
  let remote = null; try { remote = JSON.parse(await (await fetch(`https://raw.githubusercontent.com/${repoSlug}/main/package.json`, { signal: AbortSignal.timeout(8000) })).text()).version; } catch {}
  const ver = appV || pkg.version;
  console.log(`vibecrab status
  data folder      ${home}
  installed app    ${appV ? `${appV} (${join(home, "app")})` : "none: run --install-app once"}
  this command     ${pkg.version}
  newest on GitHub ${remote ?? "could not reach GitHub"}
  page built       ${existsSync(page) ? ago(statSync(page).mtimeMs) : "never"}
  auto-update      ${cfg.autoUpdate === false ? "OFF" : "on"}; last check ${ago(cfg.lastCheck)}; last update ${cfg.lastUpdate ? ago(Date.parse(cfg.lastUpdate)) : "never"}
  last error       ${cfg.lastUpdateError || "none"}`);
  if (!appV) console.log("\n=> No installed copy here, so nothing can update itself. Run:  npx -y github:" + repoSlug + " --install-app");
  else if (remote && newer(remote, ver)) console.log(`\n=> ${remote} is available and you have ${ver}. Update now with:  node "${join(home, "app", "bin", "vibecrab.mjs")}" --refresh --force-update --home "${home}"\n   (or, if that fails, run the --install-app command again).`);
  else if (remote) console.log("\n=> You are on the newest version.");
  process.exit(0);
}
const node = (script, a, env = {}) => spawnSync(process.execPath, [join(root, "scripts", script), ...a], { encoding: "utf8", env: { ...process.env, ...env } });
const show = (r) => { process.stdout.write(r.stdout || ""); process.stderr.write(r.stderr || ""); };

function openFile(target) {
  const p = platform();
  if (p === "darwin") spawnSync("open", [target], { stdio: "ignore" });
  else if (isWin) spawnSync("cmd", ["/c", "start", "", target], { stdio: "ignore" });
  else spawnSync("xdg-open", [target], { stdio: "ignore" });
}

const ccusage = (sub) => {
  // On Windows npx is npx.cmd: it needs a shell, and a single fixed command string avoids argument-quoting surprises.
  const o = { encoding: "utf8", maxBuffer: 256 * 1024 * 1024 };
  return isWin ? spawnSync(`npx -y ccusage@latest ${sub.join(" ")}`, { ...o, shell: true }) : spawnSync("npx", ["-y", "ccusage@latest", ...sub], o);
};
const jsonOf = (r) => { if (r.status !== 0) return null; const t = (r.stdout || "").trim(); const i = t.indexOf("{"); return i >= 0 ? t.slice(i) : null; };

function update({ quiet = false } = {}) {
  const log = quiet ? () => {} : console.log;
  log("Reading Claude Code usage with ccusage...");
  const cc = ccusage(["daily", "--breakdown", "--json"]);
  const daily = jsonOf(cc);
  if (daily) {
    const tmp = join(tmpdir(), `ccusage-${process.pid}.json`); writeFileSync(tmp, daily);
    show(node("merge.mjs", [tmp, history]));
    // The 5-hour windows. A failure here never blocks the rest.
    const bj = jsonOf(ccusage(["blocks", "--json"]));
    if (bj) { const bt = join(tmpdir(), `ccusage-blocks-${process.pid}.json`); writeFileSync(bt, bj); show(node("merge-blocks.mjs", [bt, history])); }
  } else if (!existsSync(history) || !hasChats()) {
    console.error(existsSync(history) ? "ccusage failed: rebuilding from the saved history." : "ccusage found no Claude Code usage here. Try it first with fake numbers:  npx github:Andrea-Gervasoni/vibecrab --demo\nUsing the free Claude app only? Add your chats:  vibecrab --import-chats <your claude.ai data export>");
    if (cc.stderr) console.error(cc.stderr.split("\n").slice(0, 4).join("\n"));
  }
  const b = node("build.mjs", [history, page]); if (!quiet) show(b);
  return b.status === 0;
}
function hasChats() { try { return Object.keys(JSON.parse(readFileSync(history, "utf8")).chats?.days || {}).length > 0; } catch { return false; } }

// One refresh at a time: the background job, a click on the icon and --live can overlap.
function withLock(fn) {
  const lock = join(home, ".refresh.lock");
  try { if (existsSync(lock) && Date.now() - statSync(lock).mtimeMs < 10 * 60 * 1000) return false; writeFileSync(lock, String(process.pid)); } catch { return false; }
  try { return fn(); } finally { try { unlinkSync(lock); } catch {} }
}

if (flag("--no-auto-update") || flag("--auto-update")) {
  const { writeConfig } = await import("../scripts/selfupdate.mjs");
  writeConfig(home, { autoUpdate: flag("--auto-update") });
  console.log(flag("--auto-update") ? "Automatic updates are on." : "Automatic updates are off. Update by running --install-app again.");
  process.exit(0);
}

if (flag("--import-chats")) {
  const file = val("--import-chats", "");
  if (!file || !existsSync(file)) { console.error("Give the path of your claude.ai data export (the .zip or conversations.json):\n  vibecrab --import-chats ~/Downloads/data-....zip"); process.exit(2); }
  const { importChats } = await import("../scripts/chats.mjs");
  try { const r = importChats(file, history); console.log(`chats: ${r.messages} messages in ${r.conversations} conversations, ${r.days} days, ${r.windows} five-hour windows. These are estimates, not token counts.`); }
  catch (e) { console.error("Could not read that export: " + e.message); process.exit(1); }
  if (!node("build.mjs", [history, page]).status) { console.log(`Page: ${page}`); if (!flag("--no-open")) openFile(page); }
  process.exit(0);
}

if (flag("--wake-on") || flag("--wake-off") || flag("--wake")) {
  const w = await import("../scripts/wake.mjs");
  if (flag("--wake-off")) { w.uninstallWake({ home }); console.log("Wake-up hi is off."); process.exit(0); }
  if (flag("--wake-on")) {
    const at = val("--wake-on", "");
    if (!w.validTime(at)) { console.error("Give a time like 06:30 (24-hour):  vibecrab --wake-on 06:30"); process.exit(2); }
    // the schedule must point at a copy that stays put, not at a temporary npx folder
    try { (await import("../scripts/app.mjs")).install({ home, appOnly: true }); const r = w.installWake({ home, at }); console.log(`Every day at ${at}, Vibecrab will send one tiny "hi" to Claude Code (only if no 5-hour window is open).`); console.log("It does not add quota: it only moves when your window starts. It uses a few tokens of your own plan."); if (r.note.sched) console.log("\nNote: " + r.note.sched); if (r.note.mac) console.log(`\nA Mac that is asleep runs the job when it wakes. To wake it a minute earlier, run this yourself in Terminal (macOS asks for your password; Vibecrab never sees it):\n  ${r.note.mac}`); }
    catch (e) { console.error("Could not set it up: " + e.message); process.exit(1); }
    process.exit(0);
  }
  // --wake: what the schedule runs
  const claude = w.findClaude();
  const isActive = () => { const j = jsonOf(ccusage(["blocks", "--json", "--active"])); try { return (JSON.parse(j).blocks || []).some((b) => b.isActive); } catch { return false; } };
  const r = w.wakeOnce({ home, isActive, claude, force: flag("--force") });
  console.log(`wake ${new Date().toISOString()}: ${r.status}${r.note ? ` (${r.note})` : ""}`);
  if (r.status === "opened") { await new Promise((ok) => setTimeout(ok, 4000)); withLock(() => update({ quiet: true })); }
  process.exit(r.status === "failed" ? 1 : 0);
}

if (flag("--refresh")) {
  // Run by the background job. Quiet, lock-protected, and it never opens anything.
  const ran = withLock(() => update({ quiet: true }));
  if (ran === false) { console.log("another refresh is running, skipping"); process.exit(0); }
  const { autoUpdate } = await import("../scripts/selfupdate.mjs");
  const u = await autoUpdate({ home, localVersion: pkg.version, repo: repoSlug, force: flag("--force-update") });
  console.log(`refreshed ${new Date().toISOString()}${u.updated ? `; updated ${u.from} -> ${u.to}` : u.skipped && u.skipped !== "checked recently" && u.skipped !== "disabled" ? `; update check: ${u.skipped}` : ""}`);
  process.exit(0);
}

if (flag("--update-app")) {
  const app = await import("../scripts/app.mjs");
  try { app.install({ home, appOnly: true }); console.log(`Vibecrab app updated to ${pkg.version}.`); process.exit(0); }
  catch (e) { console.error("Could not update the app: " + e.message); process.exit(1); }
}

if (flag("--install-app") || flag("--uninstall-app")) {
  const app = await import("../scripts/app.mjs");
  try {
    if (flag("--uninstall-app")) { (await import("../scripts/wake.mjs")).uninstallWake({ home }); const t = app.uninstall({ home }); console.log(`Removed the icon and ${t.appDir}. Your history is still in ${home}.`); process.exit(0); }
    // Build the page first so the very first click has something to show.
    if (!flag("--dry-run") && !flag("--no-build") && !update()) process.exit(1);
    const r = app.install({ home, dry: flag("--dry-run") });
    console.log(flag("--dry-run") ? "Dry run, nothing changed. It would:" : "Done:");
    for (const l of r.plan) console.log("  - " + l);
    if (r.schedNote) console.log("\nNote: " + r.schedNote);
    if (!flag("--dry-run")) console.log(r.plat === "darwin" ? "\nOpen ~/Applications and drag Vibecrab to your Dock (or right-click > Make Alias to the Desktop)." : r.plat === "win32" ? "\nThe shortcut is on your Desktop and in the Start menu. Right-click it > Pin to taskbar." : "\nThe icon is in your applications menu and on your Desktop (right-click > Allow Launching if your desktop asks).");
  } catch (e) { console.error("Could not install the icon: " + e.message); process.exit(1); }
  process.exit(0);
}

if (flag("--app")) {
  // Icon mode: show the last page at once. If it is stale, a separate background refresh starts and the open page
  // picks the new numbers up by itself (see the auto-refresh in the page).
  if (!existsSync(page)) { if (!withLock(() => update({ quiet: true }))) process.exit(1); }
  openFile(page);
  const stale = !existsSync(page) || Date.now() - statSync(page).mtimeMs > 2 * 60 * 1000;
  if (stale) spawn(process.execPath, [process.argv[1], "--refresh", "--home", home], { detached: true, stdio: "ignore", windowsHide: true }).unref();
  process.exit(0);
}

if (flag("--demo")) {
  const dir = join(home, "demo"); mkdirSync(dir, { recursive: true });
  const sample = join(dir, "history.json");
  const { sampleHistory } = await import("../scripts/sample.mjs");
  writeFileSync(sample, JSON.stringify(sampleHistory()));
  const out = join(dir, "index.html"), b = node("build.mjs", [sample, out], { VIBECRAB_DEMO: "1" }); show(b);
  if (b.status !== 0) process.exit(1);
  console.log(`Demo page (sample data): ${out}`);
  if (!flag("--no-open")) openFile(out);
  process.exit(0);
}

if (!update()) process.exit(1);
console.log(`Page: ${page}`);

if (flag("--live")) {
  const port = Number(val("--port", 0)), every = Math.max(30, Number(val("--every", 120)));
  const server = createServer((req, res) => {
    const url = (req.url || "/").split("?")[0];
    if (url === "/__v") { res.writeHead(200, { "content-type": "text/plain", "cache-control": "no-store" }); res.end(String(statSync(page).mtimeMs)); return; }
    if (url !== "/" && url !== "/index.html" && url !== "/badge.svg") { res.writeHead(404); res.end("not found"); return; }
    const f = url === "/badge.svg" ? join(home, "badge.svg") : page;
    if (!existsSync(f)) { res.writeHead(404); res.end(); return; }
    res.writeHead(200, { "content-type": url === "/badge.svg" ? "image/svg+xml" : "text/html; charset=utf-8", "cache-control": "no-store", "content-security-policy": "default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; img-src data: blob:; media-src data: blob:; font-src data:; connect-src 'self'" });
    createReadStream(f).pipe(res);
  });
  // 127.0.0.1 only: the page contains your usage numbers and must not be reachable from the network.
  server.listen(port, "127.0.0.1", () => {
    const addr = `http://127.0.0.1:${server.address().port}/`;
    console.log(`Live at ${addr}  (refreshes every ${every}s, Ctrl+C to stop)`);
    if (!flag("--no-open")) openFile(addr);
  });
  setInterval(() => { update(); }, every * 1000).unref?.();
  setInterval(() => {}, 1 << 30);
} else if (!flag("--no-open")) openFile(page);
