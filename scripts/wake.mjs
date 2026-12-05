// "Wake-up hi": send one tiny message to Claude Code at a time you choose, so your 5-hour window
// opens early (while you sleep) and resets before you sit down.
// It does NOT add quota: it only moves when the window starts. It costs a few tokens, uses your own
// Claude Code login, and the weekly limit still counts. It is off until you turn it on.
import { spawnSync } from "node:child_process";
import { existsSync, mkdirSync, writeFileSync, rmSync } from "node:fs";
import { homedir, platform } from "node:os";
import { join, dirname } from "node:path";
import { targets } from "./app.mjs";
import { readConfig, writeConfig } from "./selfupdate.mjs";

export const validTime = (s) => /^([01]\d|2[0-3]):[0-5]\d$/.test(String(s));
const q = (s) => `"${String(s).replace(/"/g, '\\"')}"`;
const xml = (s) => String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
const noLoad = () => process.env.VIBECRAB_NO_SCHED_LOAD === "1";

// ---- find the claude program ------------------------------------------------------------------
export function findClaude(user = homedir(), plat = platform()) {
  if (process.env.VIBECRAB_CLAUDE) return process.env.VIBECRAB_CLAUDE;
  const look = spawnSync(plat === "win32" ? "where" : "which", ["claude"], { encoding: "utf8" });
  if (look.status === 0 && look.stdout.trim()) return look.stdout.trim().split(/\r?\n/)[0];
  const known = plat === "win32"
    ? [join(user, "AppData", "Roaming", "npm", "claude.cmd"), join(user, ".local", "bin", "claude.exe")]
    : [join(user, ".claude", "local", "claude"), join(user, ".local", "bin", "claude"), "/opt/homebrew/bin/claude", "/usr/local/bin/claude"];
  return known.find((p) => existsSync(p)) || null;
}

// ---- the action ---------------------------------------------------------------------------------
// run: (cmd, args, opts) => {status, stdout, stderr}; injected in tests so nothing real is ever sent.
export function wakeOnce({ home, isActive, claude, run = spawnSync, now = Date.now(), force = false }) {
  const cfg = readConfig(home);
  if (!force && cfg.lastWake && now - cfg.lastWake.at < 4 * 3600 * 1000 && cfg.lastWake.status !== "failed") return { status: "skipped", note: "already sent less than 4 hours ago" };
  if (isActive && isActive()) return record(home, now, "window already open", "A window was already open, so nothing was sent.");
  if (!claude) return record(home, now, "failed", "The claude command was not found. Install Claude Code or set VIBECRAB_CLAUDE.");
  const win = platform() === "win32";
  const o = { encoding: "utf8", timeout: 120000, cwd: home, shell: win, stdio: ["ignore", "pipe", "pipe"] };
  // a cheap model first; if this account or version rejects the flag, retry with the default
  let r = run(claude, ["-p", "hi", "--model", "haiku"], o);
  if (r.status !== 0) r = run(claude, ["-p", "hi"], o);
  if (r.status === 0) return record(home, now, "opened", "Sent hi. A new 5-hour window is open.");
  return record(home, now, "failed", (String(r.stderr || r.error || "claude exited with an error").split("\n").find(Boolean) || "failed").slice(0, 160));
}
function record(home, at, status, note) { writeConfig(home, { lastWake: { at, status, note } }); return { status, note }; }

// ---- scheduling -------------------------------------------------------------------------------------
function paths({ home, plat, user }) {
  const t = targets({ home, plat, user }), la = process.env.VIBECRAB_LAUNCHAGENTS_DIR || join(user ?? homedir(), "Library", "LaunchAgents"), sd = process.env.VIBECRAB_SYSTEMD_DIR || join(user ?? homedir(), ".config", "systemd", "user");
  return { ...t, wakeAgent: join(la, "local.vibecrab.wake.plist"), wakeVbs: join(t.appDir, "wake.vbs"), wakeTask: "Vibecrab wake", wakeService: join(sd, "vibecrab-wake.service"), wakeTimer: join(sd, "vibecrab-wake.timer") };
}

export function installWake({ home, at, plat = platform(), user = homedir() }) {
  if (!validTime(at)) throw new Error("time must look like 06:30 (24-hour)");
  const t = paths({ home, plat, user }), [H, M] = at.split(":").map(Number), note = {};
  if (plat === "darwin") {
    mkdirSync(dirname(t.wakeAgent), { recursive: true }); mkdirSync(join(home, "logs"), { recursive: true });
    writeFileSync(t.wakeAgent, `<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0"><dict>
<key>Label</key><string>local.vibecrab.wake</string>
<key>ProgramArguments</key><array><string>${xml(t.node)}</string><string>${xml(t.entry)}</string><string>--wake</string><string>--home</string><string>${xml(home)}</string></array>
<key>EnvironmentVariables</key><dict><key>PATH</key><string>${xml(dirname(t.node))}:/opt/homebrew/bin:/usr/local/bin:${xml(join(user, ".local", "bin"))}:/usr/bin:/bin</string></dict>
<key>StartCalendarInterval</key><dict><key>Hour</key><integer>${H}</integer><key>Minute</key><integer>${M}</integer></dict>
<key>StandardOutPath</key><string>${xml(join(home, "logs", "wake.log"))}</string>
<key>StandardErrorPath</key><string>${xml(join(home, "logs", "wake.err.log"))}</string>
</dict></plist>
`);
    if (!noLoad()) { const dom = `gui/${process.getuid?.() ?? 501}`; spawnSync("launchctl", ["bootout", `${dom}/local.vibecrab.wake`], { stdio: "ignore" }); const r = spawnSync("launchctl", ["bootstrap", dom, t.wakeAgent], { encoding: "utf8" }); if (r.status !== 0) note.sched = `launchctl refused the job: ${(r.stderr || "").trim()}`; }
    // A Mac that is asleep runs a missed launchd job when it wakes. To wake it earlier, macOS needs an admin command that Vibecrab never runs for you.
    const before = new Date(2000, 0, 1, H, M - 1); note.mac = `sudo pmset repeat wakeorpoweron MTWRFSU ${String(before.getHours()).padStart(2, "0")}:${String(before.getMinutes()).padStart(2, "0")}:00`;
  } else if (plat === "win32") {
    writeFileSync(t.wakeVbs, `CreateObject("WScript.Shell").Run """${t.node}"" ""${t.entry}"" --wake --home ""${home}""", 0, False\r\n`);
    if (!noLoad()) { const r = spawnSync("schtasks", ["/Create", "/F", "/SC", "DAILY", "/ST", at, "/TN", t.wakeTask, "/TR", `wscript.exe ${q(t.wakeVbs)}`], { encoding: "utf8" }); if (r.status !== 0) note.sched = `Task Scheduler refused the task: ${(r.stdout || r.stderr || "").trim()}`; }
  } else {
    mkdirSync(dirname(t.wakeService), { recursive: true });
    writeFileSync(t.wakeService, `[Unit]\nDescription=Vibecrab wake-up hi\n\n[Service]\nType=oneshot\nExecStart=${q(t.node)} ${q(t.entry)} --wake --home ${q(home)}\n`);
    writeFileSync(t.wakeTimer, `[Unit]\nDescription=Vibecrab wake-up hi at ${at}\n\n[Timer]\nOnCalendar=*-*-* ${at}:00\nPersistent=true\n\n[Install]\nWantedBy=timers.target\n`);
    if (!noLoad()) { const a = spawnSync("systemctl", ["--user", "daemon-reload"], { encoding: "utf8" }); const b = a.status === 0 ? spawnSync("systemctl", ["--user", "enable", "--now", "vibecrab-wake.timer"], { encoding: "utf8" }) : a; if (a.error || b.status !== 0) note.sched = `systemd is not available here. Use cron instead:\n  ${M} ${H} * * * ${q(t.node)} ${q(t.entry)} --wake --home ${q(home)}`; }
  }
  writeConfig(home, { wake: { on: true, at } });
  return { ...t, note };
}

export function uninstallWake({ home, plat = platform(), user = homedir() }) {
  const t = paths({ home, plat, user });
  if (!noLoad()) {
    if (plat === "darwin") spawnSync("launchctl", ["bootout", `gui/${process.getuid?.() ?? 501}/local.vibecrab.wake`], { stdio: "ignore" });
    else if (plat === "win32") spawnSync("schtasks", ["/Delete", "/F", "/TN", t.wakeTask], { stdio: "ignore" });
    else spawnSync("systemctl", ["--user", "disable", "--now", "vibecrab-wake.timer"], { stdio: "ignore" });
  }
  for (const f of [t.wakeAgent, t.wakeVbs, t.wakeService, t.wakeTimer]) rmSync(f, { force: true });
  writeConfig(home, { wake: { on: false, at: readConfig(home).wake?.at ?? null } });
  return t;
}
