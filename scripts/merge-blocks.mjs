#!/usr/bin/env node
// Merge `ccusage blocks --json` into history.json under `blocks` (additive, never deletes).
// A block is one 5-hour window, keyed by its start time. Same protection rule as days:
// a stored block is only replaced by one with at least as many tokens.
// Usage: node merge-blocks.mjs <blocks.json> <history.json>
import { readFileSync, writeFileSync, existsSync, renameSync } from "node:fs";

export function mergeBlocks(history, raw) {
  const rows = Array.isArray(raw) ? raw : raw.blocks;
  if (!Array.isArray(rows)) throw new Error("ccusage output has no 'blocks' array");
  const num = (v) => (Number.isFinite(+v) ? +v : 0);
  history.blocks ??= {};
  let added = 0, updated = 0;
  for (const b of rows) {
    if (!b || b.isGap || !b.startTime || !b.endTime) continue;
    const tc = b.tokenCounts ?? {};
    const next = {
      start: b.startTime, end: b.endTime, last: b.actualEndTime ?? b.startTime, entries: num(b.entries),
      input: num(tc.inputTokens), output: num(tc.outputTokens), cacheCreation: num(tc.cacheCreationInputTokens), cacheRead: num(tc.cacheReadInputTokens),
      total: num(b.totalTokens), cost: num(b.costUSD), models: Array.isArray(b.models) ? b.models.slice(0, 8) : [],
    };
    if (b.isActive && b.burnRate) next.tpm = num(b.burnRate.tokensPerMinute);
    if (b.isActive && b.projection) next.proj = num(b.projection.totalTokens);
    const prev = history.blocks[b.startTime];
    if (!prev) { history.blocks[b.startTime] = next; added++; }
    else if (next.total >= (prev.total ?? 0)) { history.blocks[b.startTime] = next; if (next.total !== prev.total) updated++; }
  }
  // blocks older than the last day we know about are kept; only the order is normalised
  history.blocks = Object.fromEntries(Object.entries(history.blocks).sort(([a], [b]) => a.localeCompare(b)));
  return { added, updated, count: Object.keys(history.blocks).length };
}

if (import.meta.url === `file://${process.argv[1]}` || process.argv[1]?.endsWith("merge-blocks.mjs")) {
  const [, , blocksPath, historyPath] = process.argv;
  if (!blocksPath || !historyPath) { console.error("usage: merge-blocks.mjs <blocks.json> <history.json>"); process.exit(2); }
  if (!existsSync(historyPath)) { console.error("history.json does not exist yet: run the daily merge first"); process.exit(2); }
  const history = JSON.parse(readFileSync(historyPath, "utf8"));
  if ((history.version ?? 1) > 1) { console.error("history.json is from a newer vibecrab. Update before running again."); process.exit(3); }
  const r = mergeBlocks(history, JSON.parse(readFileSync(blocksPath, "utf8")));
  const tmp = historyPath + ".tmp"; writeFileSync(tmp, JSON.stringify(history, null, 2)); renameSync(tmp, historyPath);
  console.log(`blocks: +${r.added} new, ${r.updated} updated; ${r.count} windows on file`);
}
