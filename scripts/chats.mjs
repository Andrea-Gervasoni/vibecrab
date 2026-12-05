// Import claude.ai chats from the official data export (Settings > Privacy > Export data).
// Everything here is an ESTIMATE: the export has texts and times, not token counts. Tokens are guessed
// as characters / 4, attachments and hidden reasoning are not counted, and nothing here is a plan limit.
// Zero dependencies: a tiny zip reader on top of node:zlib. Nothing is uploaded anywhere.
import { readFileSync, writeFileSync, existsSync, renameSync, statSync } from "node:fs";
import { join } from "node:path";
import { inflateRawSync } from "node:zlib";

const WINDOW_MS = 5 * 3600 * 1000;

// ---- zip -------------------------------------------------------------------------------------
export function readZipEntry(buf, wanted) {
  let eocd = -1;
  for (let i = buf.length - 22; i >= Math.max(0, buf.length - 65557); i--) if (buf.readUInt32LE(i) === 0x06054b50) { eocd = i; break; }
  if (eocd < 0) throw new Error("not a zip file");
  const count = buf.readUInt16LE(eocd + 10); let p = buf.readUInt32LE(eocd + 16);
  if (count === 0xffff || p === 0xffffffff) throw new Error("zip64 archives are not supported: unzip it and pass conversations.json");
  for (let n = 0; n < count; n++) {
    if (buf.readUInt32LE(p) !== 0x02014b50) break;
    const method = buf.readUInt16LE(p + 10), csize = buf.readUInt32LE(p + 20), nl = buf.readUInt16LE(p + 28), el = buf.readUInt16LE(p + 30), cl = buf.readUInt16LE(p + 32), off = buf.readUInt32LE(p + 42);
    const name = buf.toString("utf8", p + 46, p + 46 + nl);
    if (wanted(name)) {
      const ln = buf.readUInt16LE(off + 26), le = buf.readUInt16LE(off + 28), start = off + 30 + ln + le, data = buf.subarray(start, start + csize);
      return method === 0 ? data : method === 8 ? inflateRawSync(data) : (() => { throw new Error(`unsupported zip compression ${method}`); })();
    }
    p += 46 + nl + el + cl;
  }
  throw new Error("conversations.json not found inside the zip");
}

// ---- parsing ---------------------------------------------------------------------------------
const textOf = (m) => {
  if (typeof m.text === "string" && m.text) return m.text;
  if (typeof m.content === "string") return m.content;
  if (Array.isArray(m.content)) return m.content.map((c) => (typeof c === "string" ? c : c?.text || "")).join("\n");
  return "";
};
const localDay = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;

// conversations: the parsed conversations.json (array). Pure function: no files, easy to test.
export function summarize(conversations) {
  if (!Array.isArray(conversations)) throw new Error("expected a list of conversations");
  const days = {}, stamps = []; let messages = 0, convs = 0;
  for (const c of conversations) {
    const ms = c.chat_messages || c.messages; if (!Array.isArray(ms)) continue;
    let used = false;
    for (const m of ms) {
      const t = Date.parse(m.created_at || m.timestamp || m.updated_at || ""); if (!Number.isFinite(t)) continue;
      const role = (m.sender || m.role || "").toLowerCase(), chars = textOf(m).length;
      const d = (days[localDay(new Date(t))] ??= { messages: 0, human: 0, assistant: 0, chars: 0, estTokens: 0, convs: 0, _c: new Set() });
      d.messages++; d[role === "human" || role === "user" ? "human" : "assistant"]++; d.chars += chars; d._c.add(c.uuid || c.id || convs);
      stamps.push(t); messages++; used = true;
    }
    if (used) convs++;
  }
  for (const d of Object.values(days)) { d.estTokens = Math.ceil(d.chars / 4); d.convs = d._c.size; delete d._c; }
  // 5-hour windows: the first message opens one, it lasts five hours, the next message after that opens the next.
  stamps.sort((a, b) => a - b);
  const windows = {}; let cur = null;
  for (const t of stamps) {
    if (!cur || t >= cur.s + WINDOW_MS) { cur = { s: t, l: t, n: 0 }; windows[new Date(t).toISOString()] = cur; }
    cur.n++; cur.l = t;
  }
  const w = {}; for (const [k, v] of Object.entries(windows)) w[k] = { start: k, end: new Date(v.s + WINDOW_MS).toISOString(), last: new Date(v.l).toISOString(), messages: v.n };
  return { days, windows: w, messages, conversations: convs };
}

// ---- history ---------------------------------------------------------------------------------
export function importChats(file, historyPath) {
  let json;
  if (statSync(file).isDirectory()) json = readFileSync(join(file, "conversations.json"), "utf8");
  else { const buf = readFileSync(file); json = buf.subarray(0, 4).toString("latin1") === "PK\u0003\u0004" ? readZipEntry(buf, (n) => /(^|\/)conversations\.json$/.test(n)).toString("utf8") : buf.toString("utf8"); }
  const r = summarize(JSON.parse(json));
  let history = { version: 1, days: {} };
  if (existsSync(historyPath)) {
    history = JSON.parse(readFileSync(historyPath, "utf8"));
    if ((history.version ?? 1) > 1) throw new Error("history.json is from a newer vibecrab. Update before importing.");
  }
  const chats = (history.chats ??= { days: {}, windows: {} });
  // never delete: a later export without an old chat must not erase what an earlier one recorded
  for (const [k, v] of Object.entries(r.days)) if (!chats.days[k] || v.messages >= chats.days[k].messages) chats.days[k] = v;
  for (const [k, v] of Object.entries(r.windows)) if (!chats.windows[k] || v.messages >= chats.windows[k].messages) chats.windows[k] = v;
  chats.days = Object.fromEntries(Object.entries(chats.days).sort(([a], [b]) => a.localeCompare(b)));
  chats.windows = Object.fromEntries(Object.entries(chats.windows).sort(([a], [b]) => a.localeCompare(b)));
  chats.importedAt = new Date().toISOString(); chats.source = "claude.ai data export";
  history.updatedAt = new Date().toISOString();
  const tmp = historyPath + ".tmp"; writeFileSync(tmp, JSON.stringify(history, null, 2)); renameSync(tmp, historyPath);
  return { messages: r.messages, conversations: r.conversations, days: Object.keys(r.days).length, windows: Object.keys(r.windows).length };
}
