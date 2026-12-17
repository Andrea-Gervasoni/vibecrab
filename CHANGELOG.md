# Changelog

## 0.4.3
- `--status`: shows the installed version, the newest on GitHub, when the page was built and what the updater did (including its last error).

## 0.4.2
- Mobile: the Usage button is now a round icon button above the menu, no longer crowding the hero.

## 0.4.1
- The Usage button moved to the bottom right, same height as the menu. Every button now reacts to hover (lift, glow, shine on the Usage button).
- Usage view: clean rounded corners (no scrollbar), clearer seconds on the dial, gaps between bars on the tape.

## 0.4.0
- **Usage right now** button at the top, replacing the inline panel: a sky dial for the 5-hour window, a 72-hour tape, the week against your best, and a stopwatch when no Claude Code data exists. Manual switch and "Detect again" if the guess is wrong.
- **Wake-up message** (`--wake-on HH:MM`, `--wake-off`): sends a tiny `hi` through the Claude CLI to open the 5-hour window early, only if none is open, at most every 4 hours. macOS, Windows and Linux schedulers; optional `pmset` line printed for Macs that sleep.
- Page commands use the repository name from `package.json`, not a stale git remote.

## 0.3.0
- `--install-app`: one-time desktop icon (macOS app, Windows shortcut, Linux entry) that opens instantly and refreshes in the background. `--uninstall-app`, `--dry-run`, and an "Add to desktop" button in the page.
- **The numbers now stay fresh.** `--install-app` also installs a background job (launchd / Task Scheduler / systemd user timer) that refreshes every 15 minutes, and an open page reloads itself when idle, keeping its scroll position.
- **Self-update.** The background job checks GitHub about every 12 hours for a newer version number on `main` and swaps the app copy in one step. `--no-auto-update` turns it off. New: `--refresh`, `--update-app`.
- **Right now panel.** Current 5-hour window with a live countdown, and the last 7 days against your best week, from `ccusage blocks`. Compares you with your own records, not with plan limits.
- **Free plan.** A manual 5-hour timer, and `--import-chats` to read the official claude.ai export: messages, busy windows and estimated tokens, kept apart from the aura.
- The icon and the background job now receive the data folder explicitly (`--home`); before, a custom folder was ignored.
- Fixed: the app copy is replaced atomically, tests can no longer touch the real scheduler.

## 0.2.0
- `--demo` (sample data, no Claude Code needed), `--live` (local server, refreshes every 2 minutes), `--help`, `--version`.
- Claude Code plugin: `/plugin install vibecrab --marketplace Andrea-Gervasoni/vibecrab`, then run its `vibecrab` command.
- README badge (`badge.svg`) and a page button to save it.
- New opening sequence with real steps, skip and "always skip".
- Gentle notices when you reach a new level or trophy, and a weekly recap offer (once a week, easy to dismiss).
- A damaged `history.json` is kept aside instead of being lost; a history from a newer schema is never overwritten.
- Content security policy: the page cannot make network requests.
- Windows: `npx` is launched through a shell with one fixed command string.
- Removed the "streak at risk" wording.
- Public demo build for GitHub Pages; CI on Linux, macOS and Windows.

## 0.1.0
- First version: recap page with 3D mascot, aura levels, trophies, share card, recap and the secret clip.
