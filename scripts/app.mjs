// Desktop launcher + background refresh: one-time install.
//  - a clickable icon (macOS .app, Windows shortcut, Linux .desktop) that opens the last page at once;
//  - a scheduler (launchd, Task Scheduler, systemd user timer) that refreshes the numbers every 15 minutes
//    even when the page is closed, and keeps the app copy up to date (see selfupdate.mjs).
// The icon and the scheduler run a private copy of vibecrab in <home>/app, so no npx and no terminal are needed.
import { cpSync, mkdirSync, rmSync, writeFileSync, existsSync, chmodSync, renameSync } from "node:fs";
import { spawnSync } from "node:child_process";
import { homedir, platform } from "node:os";
import { join, dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const COPY = ["bin", "scripts", "fonts", "vendor", "sounds", "assets", "template.html", "package.json"];
export const EVERY_MIN = 15;
const q = (s) => `"${String(s).replace(/"/g, '\\"')}"`;
const xml = (s) => String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

// Where things go. Every location can be overridden so tests never touch the real home folder.
export function targets({ home, plat = platform(), user = homedir() } = {}) {
  const appDir = join(home, "app");
  const t = { plat, home, appDir, node: process.execPath, entry: join(appDir, "bin", "vibecrab.mjs") };
  if (plat === "darwin") {
    t.bundle = join(process.env.VIBECRAB_APPS_DIR || join(user, "Applications"), "Vibecrab.app");
    t.agent = join(process.env.VIBECRAB_LAUNCHAGENTS_DIR || join(user, "Library", "LaunchAgents"), "local.vibecrab.refresh.plist");
    t.files = [t.bundle, t.agent];
  } else if (plat === "win32") {
    t.vbs = join(appDir, "launch.vbs"); t.vbsRefresh = join(appDir, "refresh.vbs");
    t.lnk = join(process.env.VIBECRAB_DESKTOP_DIR || join(user, "Desktop"), "Vibecrab.lnk");
    t.start = join(process.env.APPDATA || join(user, "AppData", "Roaming"), "Microsoft", "Windows", "Start Menu", "Programs", "Vibecrab.lnk");
    t.task = "Vibecrab refresh";
    t.files = [t.lnk, t.start];
  } else {
    const sd = process.env.VIBECRAB_SYSTEMD_DIR || join(user, ".config", "systemd", "user");
    t.desktopFile = join(process.env.VIBECRAB_APPS_DIR || join(user, ".local", "share", "applications"), "vibecrab.desktop");
    t.desktopCopy = join(process.env.VIBECRAB_DESKTOP_DIR || join(user, "Desktop"), "vibecrab.desktop");
    t.service = join(sd, "vibecrab.service"); t.timer = join(sd, "vibecrab.timer");
    t.files = [t.desktopFile, t.desktopCopy, t.service, t.timer];
  }
  return t;
}

export function plan(t, { appOnly = false } = {}) {
  const p = [`copy the app to ${t.appDir}`];
  if (!appOnly) { p.push(...t.files.map((f) => `create ${f}`)); p.push(`refresh your numbers every ${EVERY_MIN} minutes in the background${t.plat === "win32" ? ` (scheduled task "${t.task}")` : ""}`); }
  p.push("your history stays in the same folder and is never touched");
  return p;
}

// Swap the app copy in one step so a click during an update never finds a half-written folder.
function copyApp(t) {
  if (resolve(root) === resolve(t.appDir)) return;         // already running from the installed copy
  const next = t.appDir + ".new", old = t.appDir + ".old";
  rmSync(next, { recursive: true, force: true }); rmSync(old, { recursive: true, force: true });
  mkdirSync(next, { recursive: true });
  for (const p of COPY) if (existsSync(join(root, p))) cpSync(join(root, p), join(next, p), { recursive: true });
  if (existsSync(t.appDir)) renameSync(t.appDir, old);
  try { renameSync(next, t.appDir); } catch (e) { if (existsSync(old)) renameSync(old, t.appDir); throw e; }
  rmSync(old, { recursive: true, force: true });
}

const noLoad = () => process.env.VIBECRAB_NO_SCHED_LOAD === "1";

function installScheduler(t) {
  if (t.plat === "darwin") {
    mkdirSync(dirname(t.agent), { recursive: true }); mkdirSync(join(t.home, "logs"), { recursive: true });
    writeFileSync(t.agent, `<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0"><dict>
<key>Label</key><string>local.vibecrab.refresh</string>
<key>ProgramArguments</key><array><string>${xml(t.node)}</string><string>${xml(t.entry)}</string><string>--refresh</string><string>--home</string><string>${xml(t.home)}</string></array>
<key>EnvironmentVariables</key><dict><key>PATH</key><string>${xml(dirname(t.node))}:/opt/homebrew/bin:/usr/local/bin:/usr/bin:/bin</string></dict>
<key>StartInterval</key><integer>${EVERY_MIN * 60}</integer>
<key>RunAtLoad</key><true/>
<key>ProcessType</key><string>Background</string>
<key>Nice</key><integer>10</integer>
<key>StandardOutPath</key><string>${xml(join(t.home, "logs", "refresh.log"))}</string>
<key>StandardErrorPath</key><string>${xml(join(t.home, "logs", "refresh.err.log"))}</string>
</dict></plist>
`);
    if (!noLoad()) {
      const dom = `gui/${process.getuid?.() ?? 501}`;
      spawnSync("launchctl", ["bootout", `${dom}/local.vibecrab.refresh`], { stdio: "ignore" });
      const r = spawnSync("launchctl", ["bootstrap", dom, t.agent], { encoding: "utf8" });
      if (r.status !== 0) t.schedNote = `launchctl could not load the refresh job (${(r.stderr || "").trim()}). The icon still works; it refreshes when you open it.`;
    }
  } else if (t.plat === "win32") {
    writeFileSync(t.vbsRefresh, `CreateObject("WScript.Shell").Run """${t.node}"" ""${t.entry}"" --refresh --home ""${t.home}""", 0, False\r\n`);
    if (!noLoad()) {
      const r = spawnSync("schtasks", ["/Create", "/F", "/SC", "MINUTE", "/MO", String(EVERY_MIN), "/TN", t.task, "/TR", `wscript.exe ${q(t.vbsRefresh)}`], { encoding: "utf8" });
      if (r.status !== 0) t.schedNote = `Task Scheduler refused the refresh task (${(r.stdout || r.stderr || "").trim()}). The icon still works; it refreshes when you open it.`;
    }
  } else {
    mkdirSync(dirname(t.service), { recursive: true });
    writeFileSync(t.service, `[Unit]\nDescription=Vibecrab refresh\n\n[Service]\nType=oneshot\nExecStart=${q(t.node)} ${q(t.entry)} --refresh --home ${q(t.home)}\nNice=10\n`);
    writeFileSync(t.timer, `[Unit]\nDescription=Vibecrab refresh every ${EVERY_MIN} minutes\n\n[Timer]\nOnBootSec=2min\nOnUnitActiveSec=${EVERY_MIN}min\nPersistent=true\n\n[Install]\nWantedBy=timers.target\n`);
    if (!noLoad()) {
      const a = spawnSync("systemctl", ["--user", "daemon-reload"], { encoding: "utf8" });
      const b = a.status === 0 ? spawnSync("systemctl", ["--user", "enable", "--now", "vibecrab.timer"], { encoding: "utf8" }) : a;
      if (a.error || b.status !== 0) t.schedNote = `systemd is not available here, so nothing refreshes in the background. Add this to your crontab instead:\n  */${EVERY_MIN} * * * * ${q(t.node)} ${q(t.entry)} --refresh --home ${q(t.home)}`;
    }
  }
}

export function install({ home, dry = false, plat, user, appOnly = false } = {}) {
  const t = targets({ home, plat, user });
  if (dry) return { ...t, dry: true, plan: plan(t, { appOnly }) };
  copyApp(t);
  const icon = join(t.appDir, "assets", "icon");
  const homeArg = `--home ${q(t.home)}`;
  if (t.plat === "darwin") {
    const c = join(t.bundle, "Contents");
    rmSync(t.bundle, { recursive: true, force: true });
    mkdirSync(join(c, "MacOS"), { recursive: true }); mkdirSync(join(c, "Resources"), { recursive: true });
    cpSync(join(icon, "vibecrab.icns"), join(c, "Resources", "vibecrab.icns"));
    writeFileSync(join(c, "Info.plist"), `<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0"><dict>
<key>CFBundleName</key><string>Vibecrab</string>
<key>CFBundleDisplayName</key><string>Vibecrab</string>
<key>CFBundleIdentifier</key><string>local.vibecrab.app</string>
<key>CFBundleExecutable</key><string>vibecrab</string>
<key>CFBundleIconFile</key><string>vibecrab</string>
<key>CFBundlePackageType</key><string>APPL</string>
<key>CFBundleVersion</key><string>1</string>
<key>LSUIElement</key><false/>
</dict></plist>
`);
    const sh = join(c, "MacOS", "vibecrab");
    // Finder starts apps with a bare PATH, so try the node used at install time first, then common places.
    writeFileSync(sh, `#!/bin/bash
export PATH="${dirname(t.node)}:/opt/homebrew/bin:/usr/local/bin:/usr/bin:/bin:$PATH"
NODE="${t.node}"; [ -x "$NODE" ] || NODE="$(command -v node)"
[ -n "$NODE" ] || { osascript -e 'display dialog "Vibecrab needs Node.js 18 or newer: https://nodejs.org" buttons {"OK"}'; exit 1; }
exec "$NODE" "${t.entry}" --app ${homeArg}
`);
    chmodSync(sh, 0o755);
  } else if (t.plat === "win32") {
    // wscript runs the command with no console window.
    writeFileSync(t.vbs, `CreateObject("WScript.Shell").Run """${t.node}"" ""${t.entry}"" --app --home ""${t.home}""", 0, False\r\n`);
    if (!appOnly) {
      const ps = (p) => `$s=(New-Object -ComObject WScript.Shell).CreateShortcut('${p.replace(/'/g, "''")}');$s.TargetPath='wscript.exe';$s.Arguments='"${t.vbs.replace(/'/g, "''")}"';$s.IconLocation='${join(icon, "vibecrab.ico").replace(/'/g, "''")}';$s.Description='Vibecrab';$s.Save()`;
      for (const l of t.files) {
        mkdirSync(dirname(l), { recursive: true });
        const r = spawnSync("powershell", ["-NoProfile", "-Command", ps(l)], { encoding: "utf8" });
        if (r.status !== 0) throw new Error(`could not create ${l}: ${(r.stderr || "").trim()}`);
      }
    }
  } else if (!appOnly) {
    const entry = `[Desktop Entry]
Type=Application
Name=Vibecrab
Comment=Your Claude Code usage recap
Exec=${q(t.node)} ${q(t.entry)} --app ${homeArg}
Icon=${join(icon, "icon-256.png")}
Terminal=false
Categories=Utility;Development;
`;
    for (const f of [t.desktopFile, t.desktopCopy]) { mkdirSync(dirname(f), { recursive: true }); writeFileSync(f, entry); chmodSync(f, 0o755); }
  }
  const had = [t.agent, t.timer, t.vbsRefresh].some((f) => f && existsSync(f));
  if (!appOnly || had) installScheduler(t);
  return { ...t, plan: plan(t, { appOnly }) };
}

export function uninstall({ home, plat, user } = {}) {
  const t = targets({ home, plat, user });
  if (!noLoad()) {
    if (t.plat === "darwin") spawnSync("launchctl", ["bootout", `gui/${process.getuid?.() ?? 501}/local.vibecrab.refresh`], { stdio: "ignore" });
    else if (t.plat === "win32") spawnSync("schtasks", ["/Delete", "/F", "/TN", t.task], { stdio: "ignore" });
    else spawnSync("systemctl", ["--user", "disable", "--now", "vibecrab.timer"], { stdio: "ignore" });
  }
  for (const f of t.files) rmSync(f, { recursive: true, force: true });
  rmSync(t.appDir, { recursive: true, force: true });
  return t;
}
