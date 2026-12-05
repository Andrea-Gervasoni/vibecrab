import test from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, readFileSync, existsSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { validTime, wakeOnce, installWake, uninstallWake } from "../scripts/wake.mjs";
import { readConfig } from "../scripts/selfupdate.mjs";

const sandbox = () => { const d = mkdtempSync(join(tmpdir(), "vc-wk-")); Object.assign(process.env, { VIBECRAB_NO_SCHED_LOAD: "1", VIBECRAB_APPS_DIR: join(d, "apps"), VIBECRAB_DESKTOP_DIR: join(d, "desk"), VIBECRAB_SYSTEMD_DIR: join(d, "sd"), VIBECRAB_LAUNCHAGENTS_DIR: join(d, "la") }); return d; };

test("time validation", () => {
  for (const ok of ["00:00", "06:30", "23:59"]) assert.ok(validTime(ok));
  for (const bad of ["6:30", "24:00", "12:60", "", "ab:cd", "06:30; rm -rf /"]) assert.ok(!validTime(bad));
});

test("wake: sends one hi with a cheap model, records it, never sends twice within 4 hours", () => {
  const home = sandbox(), calls = [];
  const run = (cmd, args) => { calls.push([cmd, ...args]); return { status: 0, stdout: "hi!", stderr: "" }; };
  const r = wakeOnce({ home, isActive: () => false, claude: "/bin/claude", run, now: 1e12 });
  assert.equal(r.status, "opened"); assert.deepEqual(calls, [["/bin/claude", "-p", "hi", "--model", "haiku"]]);
  assert.equal(readConfig(home).lastWake.status, "opened");
  assert.equal(wakeOnce({ home, isActive: () => false, claude: "/bin/claude", run, now: 1e12 + 3600e3 }).status, "skipped");
  assert.equal(calls.length, 1);
  assert.equal(wakeOnce({ home, isActive: () => false, claude: "/bin/claude", run, now: 1e12 + 5 * 3600e3 }).status, "opened");   // a new day, a new hi
});

test("wake: does nothing when a window is already open, and reports a missing claude", () => {
  const home = sandbox(); let sent = 0; const run = () => { sent++; return { status: 0 }; };
  assert.equal(wakeOnce({ home, isActive: () => true, claude: "/bin/claude", run }).status, "window already open"); assert.equal(sent, 0);
  const none = wakeOnce({ home, isActive: () => false, claude: null, run, force: true });
  assert.equal(none.status, "failed"); assert.match(none.note, /not found/); assert.equal(sent, 0);
});

test("wake: retries without --model when the flag is rejected, reports failure otherwise", () => {
  const home = sandbox(), seen = [];
  const run = (c, a) => { seen.push(a.join(" ")); return a.includes("--model") ? { status: 1, stderr: "unknown model" } : { status: 0 }; };
  assert.equal(wakeOnce({ home, isActive: () => false, claude: "c", run, force: true }).status, "opened"); assert.deepEqual(seen, ["-p hi --model haiku", "-p hi"]);
  const bad = wakeOnce({ home: sandbox(), isActive: () => false, claude: "c", run: () => ({ status: 1, stderr: "Not logged in\nmore" }), force: true });
  assert.equal(bad.status, "failed"); assert.equal(bad.note, "Not logged in");
});

test("scheduling files at the chosen time; mac asleep note; off keeps nothing behind", () => {
  const d = sandbox(), h = join(d, "h");
  const l = installWake({ home: h, at: "06:30", plat: "linux", user: d });
  assert.match(readFileSync(l.wakeTimer, "utf8"), /OnCalendar=\*-\*-\* 06:30:00/); assert.match(readFileSync(l.wakeService, "utf8"), /--wake --home/);
  const m = installWake({ home: h, at: "06:30", plat: "darwin", user: d });
  const plist = readFileSync(m.wakeAgent, "utf8");
  assert.match(plist, /<key>Hour<\/key><integer>6<\/integer><key>Minute<\/key><integer>30<\/integer>/); assert.match(plist, /<string>--wake<\/string>/);
  assert.equal(m.note.mac, "sudo pmset repeat wakeorpoweron MTWRFSU 06:29:00");
  assert.deepEqual(readConfig(h).wake, { on: true, at: "06:30" });
  assert.throws(() => installWake({ home: h, at: "6:30", plat: "linux", user: d }), /time must look like/);
  uninstallWake({ home: h, plat: "linux", user: d }); uninstallWake({ home: h, plat: "darwin", user: d });
  assert.equal(existsSync(l.wakeTimer), false); assert.equal(existsSync(m.wakeAgent), false); assert.equal(readConfig(h).wake.on, false);
});
