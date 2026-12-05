import test from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, readFileSync, writeFileSync, existsSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { deflateRawSync } from "node:zlib";
import { mergeBlocks } from "../scripts/merge-blocks.mjs";
import { newer, autoUpdate, readConfig, writeConfig } from "../scripts/selfupdate.mjs";
import { summarize, readZipEntry } from "../scripts/chats.mjs";
import { install, uninstall } from "../scripts/app.mjs";

const blk = (start, total, extra = {}) => ({ id: start, startTime: start, endTime: new Date(Date.parse(start) + 5 * 36e5).toISOString(), actualEndTime: start, isGap: false, isActive: false, entries: 3, totalTokens: total, costUSD: 1, models: ["m"], tokenCounts: { inputTokens: 1, outputTokens: 2, cacheCreationInputTokens: 3, cacheReadInputTokens: total - 6 }, ...extra });

test("blocks: gaps skipped, finished blocks never shrink", () => {
  const h = { version: 1, days: {} };
  mergeBlocks(h, { blocks: [blk("2026-12-01T10:00:00.000Z", 1000), { ...blk("2026-12-01T16:00:00.000Z", 0), isGap: true }] });
  assert.equal(Object.keys(h.blocks).length, 1);
  mergeBlocks(h, { blocks: [blk("2026-12-01T10:00:00.000Z", 400)] });            // logs were cleaned: smaller, must not win
  assert.equal(h.blocks["2026-12-01T10:00:00.000Z"].total, 1000);
  mergeBlocks(h, { blocks: [blk("2026-12-01T10:00:00.000Z", 1500, { isActive: true, burnRate: { tokensPerMinute: 50 }, projection: { totalTokens: 9000 } })] });
  assert.equal(h.blocks["2026-12-01T10:00:00.000Z"].total, 1500); assert.equal(h.blocks["2026-12-01T10:00:00.000Z"].tpm, 50);
});

test("version compare", () => {
  assert.ok(newer("0.3.0", "0.2.9")); assert.ok(newer("1.0.0", "0.9.9")); assert.ok(!newer("0.2.0", "0.2.0")); assert.ok(!newer("0.1.9", "0.2.0"));
});

test("auto-update: respects opt-out, throttle, offline, and reports a newer version without running it", async () => {
  const home = mkdtempSync(join(tmpdir(), "vc-up-"));
  const fetcher = async () => JSON.stringify({ version: "9.0.0" });
  const r = await autoUpdate({ home, localVersion: "0.3.0", repo: "a/b", run: false, fetcher });
  assert.equal(r.available, "9.0.0");
  const again = await autoUpdate({ home, localVersion: "0.3.0", repo: "a/b", run: false, fetcher });
  assert.equal(again.skipped, "checked recently");                                   // at most once every 12 hours
  writeConfig(home, { lastCheck: 0, autoUpdate: false });
  assert.equal((await autoUpdate({ home, localVersion: "0.3.0", repo: "a/b", run: false, fetcher })).skipped, "disabled");
  writeConfig(home, { autoUpdate: true, lastCheck: 0 });
  assert.equal((await autoUpdate({ home, localVersion: "0.3.0", repo: "a/b", run: false, fetcher: async () => { throw new Error("net"); } })).skipped, "offline");
  assert.equal((await autoUpdate({ home, localVersion: "9.0.0", repo: "a/b", force: true, run: false, fetcher })).skipped, "up to date");
  assert.ok(readConfig(home).lastCheck > 0);
});

test("chats: estimates, local days, and 5-hour windows", () => {
  const t = (iso) => iso;
  const msg = (n, sender, at, text = "abcdefgh") => ({ uuid: "m" + n, sender, text, created_at: at });
  const convs = [{ uuid: "c1", chat_messages: [msg(1, "human", "2026-12-01T09:00:00Z"), msg(2, "assistant", "2026-12-01T09:01:00Z", "x".repeat(400)), msg(3, "human", "2026-12-01T13:59:00Z"), msg(4, "human", "2026-12-01T14:10:00Z")] },
    { uuid: "c2", chat_messages: [{ sender: "human", created_at: "not a date", text: "skip me" }] }];
  const r = summarize(convs);
  assert.equal(r.messages, 4); assert.equal(r.conversations, 1);
  const ws = Object.values(r.windows);
  assert.equal(ws.length, 2);                                   // 09:00-14:00 window, then 14:10 opens a new one
  assert.equal(ws[0].messages, 3); assert.equal(ws[1].messages, 1);
  const total = Object.values(r.days).reduce((a, d) => a + d.estTokens, 0);
  assert.equal(total, Math.ceil((8 + 400 + 8 + 8) / 4));        // 4 chars per token, rounded per day
  assert.throws(() => summarize({}), /list/);
});

test("zip: reads conversations.json from a real zip (deflate and stored)", () => {
  const entry = (name, data, method) => {
    const nb = Buffer.from(name), comp = method === 8 ? deflateRawSync(data) : data;
    const lh = Buffer.alloc(30); lh.writeUInt32LE(0x04034b50, 0); lh.writeUInt16LE(method, 8); lh.writeUInt32LE(comp.length, 18); lh.writeUInt32LE(data.length, 22); lh.writeUInt16LE(nb.length, 26);
    return { local: Buffer.concat([lh, nb, comp]), nb, method, csize: comp.length, usize: data.length };
  };
  for (const method of [0, 8]) {
    const payload = Buffer.from(JSON.stringify([{ uuid: "c" }]));
    const e = [entry("readme.txt", Buffer.from("hi"), 0), entry("export/conversations.json", payload, method)];
    let off = 0, central = [], locals = [];
    for (const x of e) {
      const ch = Buffer.alloc(46); ch.writeUInt32LE(0x02014b50, 0); ch.writeUInt16LE(x.method, 10); ch.writeUInt32LE(x.csize, 20); ch.writeUInt32LE(x.usize, 24); ch.writeUInt16LE(x.nb.length, 28); ch.writeUInt32LE(off, 42);
      central.push(Buffer.concat([ch, x.nb])); locals.push(x.local); off += x.local.length;
    }
    const cd = Buffer.concat(central), end = Buffer.alloc(22); end.writeUInt32LE(0x06054b50, 0); end.writeUInt16LE(e.length, 10); end.writeUInt32LE(cd.length, 12); end.writeUInt32LE(off, 16);
    const zip = Buffer.concat([...locals, cd, end]);
    assert.equal(readZipEntry(zip, (n) => /conversations\.json$/.test(n)).toString(), payload.toString());
  }
  assert.throws(() => readZipEntry(Buffer.from("nope nope nope nope nope nope"), () => true), /not a zip/);
});

test("scheduler files: linux timer, mac LaunchAgent; uninstall removes them; history stays", () => {
  const d = mkdtempSync(join(tmpdir(), "vc-sch-")); process.env.VIBECRAB_NO_SCHED_LOAD = "1";
  Object.assign(process.env, { VIBECRAB_APPS_DIR: join(d, "apps"), VIBECRAB_DESKTOP_DIR: join(d, "desk"), VIBECRAB_SYSTEMD_DIR: join(d, "sd"), VIBECRAB_LAUNCHAGENTS_DIR: join(d, "la") });
  const h = join(d, "h");
  const l = install({ home: h, plat: "linux", user: d });
  assert.match(readFileSync(l.timer, "utf8"), /OnUnitActiveSec=15min/);
  assert.match(readFileSync(l.service, "utf8"), /--refresh --home/);
  assert.match(readFileSync(l.desktopFile, "utf8"), /--app --home/);                // the icon must know the data folder
  const m = install({ home: h, plat: "darwin", user: d });
  const plist = readFileSync(m.agent, "utf8");
  assert.match(plist, /<key>StartInterval<\/key><integer>900<\/integer>/); assert.match(plist, /<string>--refresh<\/string>/);
  assert.match(readFileSync(join(m.bundle, "Contents", "MacOS", "vibecrab"), "utf8"), /--app --home/);
  writeFileSync(join(h, "history.json"), "{}");
  uninstall({ home: h, plat: "linux", user: d }); uninstall({ home: h, plat: "darwin", user: d });
  assert.equal(existsSync(l.timer), false); assert.equal(existsSync(m.agent), false); assert.ok(existsSync(join(h, "history.json")));
});

test("app update swaps the copy in one step", () => {
  const d = mkdtempSync(join(tmpdir(), "vc-swap-")); process.env.VIBECRAB_NO_SCHED_LOAD = "1";
  Object.assign(process.env, { VIBECRAB_APPS_DIR: join(d, "apps"), VIBECRAB_DESKTOP_DIR: join(d, "desk"), VIBECRAB_SYSTEMD_DIR: join(d, "sd") });
  const h = join(d, "h");
  install({ home: h, plat: "linux", user: d });
  writeFileSync(join(h, "app", "stale.txt"), "old");
  install({ home: h, plat: "linux", user: d, appOnly: true });
  assert.equal(existsSync(join(h, "app", "stale.txt")), false); assert.ok(existsSync(join(h, "app", "bin", "vibecrab.mjs")));
  assert.equal(existsSync(join(h, "app.new")), false); assert.equal(existsSync(join(h, "app.old")), false);
});
