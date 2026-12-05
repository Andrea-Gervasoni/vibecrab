// Self-update for the installed app copy. Checks GitHub at most once every 12 hours, and only for
// a newer version number in package.json on the main branch. It sends nothing about you:
// two plain GET requests with no identifiers beyond what any HTTP client sends.
// Turn it off with `vibecrab --no-auto-update`, or the environment variable VIBECRAB_NO_UPDATE=1.
import { readFileSync, writeFileSync, existsSync, mkdirSync } from "node:fs";
import { spawnSync } from "node:child_process";
import { join } from "node:path";
import { platform } from "node:os";

export const readConfig = (home) => { try { return JSON.parse(readFileSync(join(home, "config.json"), "utf8")); } catch { return {}; } };
export const writeConfig = (home, patch) => { mkdirSync(home, { recursive: true }); writeFileSync(join(home, "config.json"), JSON.stringify({ ...readConfig(home), ...patch }, null, 2)); };

export const newer = (a, b) => { const p = (v) => String(v).split(/[.-]/).slice(0, 3).map((x) => parseInt(x, 10) || 0); const [x, y] = [p(a), p(b)]; for (let i = 0; i < 3; i++) { if (x[i] !== y[i]) return x[i] > y[i]; } return false; };

const get = async (url, accept) => {
  const r = await fetch(url, { headers: { "user-agent": "vibecrab-updater", accept: accept || "*/*" }, signal: AbortSignal.timeout(8000) });
  if (!r.ok) throw new Error(`${url} -> ${r.status}`);
  return r.text();
};

// Returns { updated, from, to } | { skipped: reason }
export async function autoUpdate({ home, localVersion, repo, force = false, run = true, fetcher = get }) {
  const cfg = readConfig(home);
  if (process.env.VIBECRAB_NO_UPDATE === "1" || cfg.autoUpdate === false) return { skipped: "disabled" };
  if (!repo) return { skipped: "no repo" };
  if (!force && cfg.lastCheck && Date.now() - cfg.lastCheck < 12 * 3600 * 1000) return { skipped: "checked recently" };
  writeConfig(home, { lastCheck: Date.now() });
  let remote;
  try { remote = JSON.parse(await fetcher(`https://raw.githubusercontent.com/${repo}/main/package.json`)).version; } catch (e) { return { skipped: "offline" }; }
  if (!newer(remote, localVersion)) return { skipped: "up to date", from: localVersion, to: remote };
  if (!run) return { updated: false, available: remote, from: localVersion };
  // Pin to the exact commit so npx cannot serve a cached older copy.
  let sha = "main";
  try { const s = (await fetcher(`https://api.github.com/repos/${repo}/commits/main`, "application/vnd.github.sha")).trim(); if (/^[0-9a-f]{40}$/.test(s)) sha = s; } catch {}
  const spec = `github:${repo}#${sha}`;
  const cmd = platform() === "win32" ? spawnSync(`npx -y ${spec} --update-app --home "${home}"`, { shell: true, encoding: "utf8", timeout: 300000 })
    : spawnSync("npx", ["-y", spec, "--update-app", "--home", home], { encoding: "utf8", timeout: 300000 });
  if (cmd.status !== 0) { writeConfig(home, { lastUpdateError: String(cmd.stderr || cmd.error || "failed").split("\n").slice(0, 3).join(" ") }); return { skipped: "update failed", from: localVersion, to: remote }; }
  writeConfig(home, { lastUpdate: new Date().toISOString(), lastUpdateError: null });
  return { updated: true, from: localVersion, to: remote };
}
