#!/usr/bin/env node
// Genera index.html autosufficiente: template + dati di history.json + font
// incorporati in base64. Nessuna risorsa esterna.
//
// Uso: node build.mjs [history.json] [index.html]
import { readFileSync, writeFileSync, existsSync, renameSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { execSync } from "node:child_process";
import { homedir, userInfo } from "node:os";
import { LEVELS, computeAura, badgeSvg } from "./aura.mjs";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const historyPath = process.argv[2] ?? join(root, "history.json");
const outPath = process.argv[3] ?? join(root, "index.html");

const history = existsSync(historyPath)
  ? JSON.parse(readFileSync(historyPath, "utf8"))
  : { version: 1, days: {} };

const demo = process.env.VIBECRAB_DEMO === "1";
const font = (file) => readFileSync(join(root, "fonts", file)).toString("base64");
const fontCss = `
@font-face{font-family:"Instrument Serif";font-style:normal;font-weight:400;font-display:swap;
  src:url(data:font/woff2;base64,${font("instrument-serif-latin-400-normal.woff2")}) format("woff2")}
@font-face{font-family:"Instrument Sans";font-style:normal;font-weight:400 700;font-display:swap;
  src:url(data:font/woff2;base64,${font("instrument-sans-latin-wght-normal.woff2")}) format("woff2")}`;

// repo name (owner/name) for the share card and the commands in the page.
// package.json is the canonical name; the git remote is only a fallback (a checkout may still carry an old name after a rename).
let repo = "";
try {
  const m = JSON.parse(readFileSync(join(root, "package.json"), "utf8")).repository.url.match(/github\.com[/:]([^/]+)\/([^/]+?)(?:\.git)?$/);
  if (m) repo = `${m[1]}/${m[2]}`;
} catch {}
if (!repo) {
  try {
    const url = execSync("git remote get-url origin", { cwd: root, stdio: ["ignore", "pipe", "ignore"] }).toString().trim();
    const m = url.match(/([^/:]+)\/([^/]+?)(?:\.git)?$/);
    if (m) repo = `${m[1]}/${m[2]}`;
  } catch {}
}

// nickname per la card: VIBECRAB_NAME, poi il nome dell'account Claude Code locale, poi l'utente del computer.
// L'indirizzo email non viene mai usato.
let nick = (process.env.VIBECRAB_NAME || "").trim();
if (!nick) {
  try { nick = (JSON.parse(readFileSync(join(homedir(), ".claude.json"), "utf8")).oauthAccount?.displayName || "").trim().split(/\s+/)[0] || ""; } catch {}
}
if (!nick) {
  try { const u = userInfo().username; if (!/^(root|user|admin|ubuntu|runner|claude)$/i.test(u)) nick = u; } catch {}
}
nick = nick.replace(/[<>"'&]/g, "").slice(0, 20);

// audio della clip segreta: sounds/huss.(mp3|m4a|wav|ogg). Se manca, la clip usa un suono sintetizzato.
let huss = "";
for (const [ext, mime] of [["mp3", "audio/mpeg"], ["m4a", "audio/mp4"], ["wav", "audio/wav"], ["ogg", "audio/ogg"]]) {
  const f = join(root, "sounds", "huss." + ext);
  if (existsSync(f)) { huss = `data:${mime};base64,${readFileSync(f).toString("base64")}`; break; }
}

// JSON sicuro dentro <script>
// 5-hour windows and chats, slimmed for the page: arrays of numbers, not objects
const ms = (x) => Date.parse(x);
const blocks = Object.values(history.blocks ?? {}).map((b) => [ms(b.start), ms(b.end), ms(b.last), b.total ?? 0, b.cacheRead ?? 0, b.output ?? 0, +(b.cost ?? 0).toFixed(4), b.entries ?? 0, b.tpm ?? 0, b.proj ?? 0]);
const chatDays = history.chats?.days ?? {};
const chatWins = Object.values(history.chats?.windows ?? {}).map((w) => [ms(w.start), ms(w.last), w.messages]);
const chats = Object.keys(chatDays).length ? { days: chatDays, windows: chatWins, importedAt: history.chats.importedAt ?? null } : null;

let cfg = {}; try { cfg = JSON.parse(readFileSync(join(dirname(historyPath), "config.json"), "utf8")); } catch {}
const wake = cfg.wake ? { on: !!cfg.wake.on, at: cfg.wake.at ?? null, last: cfg.lastWake ?? null } : null;

const data = JSON.stringify({ updatedAt: history.updatedAt ?? null, builtAt: Date.now(), blocks, chats, wake, repo, nick, huss: process.env.VIBECRAB_NO_AUDIO === "1" ? "" : huss, demo, badge: Object.keys(history.days).length ? badgeSvg(computeAura(history.days)) : "", days: history.days })
  .replace(/</g, "\\u003c");

const template = readFileSync(join(root, "template.html"), "utf8");
// libreria 3D inclusa nel file: nessuna richiesta di rete
const three = readFileSync(join(root, "vendor", "three.min.js"), "utf8").replace(/<\/script/gi, "<\\/script");
const html = template
  .replace("/*__THREE__*/", () => three)
  .replace("/*__LEVELS__*/[]", () => JSON.stringify(LEVELS))
  .replace("/*__FONTS__*/", () => fontCss)
  .replace("/*__DATA__*/null", () => data);

const tmp = outPath + ".tmp";
writeFileSync(tmp, html);
renameSync(tmp, outPath);
console.log(`build: ${outPath} (${Object.keys(history.days).length} giorni, ${(html.length / 1024).toFixed(0)} KB)`);

// badge SVG accanto alla pagina: da copiare nel README del proprio profilo GitHub
if (!demo && Object.keys(history.days).length) {
  const badge = join(dirname(outPath), "badge.svg");
  writeFileSync(badge, badgeSvg(computeAura(history.days)));
  console.log(`badge: ${badge}`);
}
