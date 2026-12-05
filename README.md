<p align="center">
  <img src="docs/social.png" alt="A 3D crab mascot coding on a cloud next to the numbers 184 days and 1.83B tokens" width="760">
</p>

<h1 align="center">vibecrab</h1>

<p align="center"><b>Your Claude Code year, narrated by a crab.</b><br>
A local recap of your Claude Code usage with a 3D mascot, aura levels, trophies and a card made for stories.</p>

<p align="center">
  <a href="https://github.com/Andrea-Gervasoni/vibecrab/actions/workflows/test.yml"><img alt="tests" src="https://github.com/Andrea-Gervasoni/vibecrab/actions/workflows/test.yml/badge.svg"></a>
  <a href="LICENSE"><img alt="MIT license" src="https://img.shields.io/badge/license-MIT-0F1B24"></a>
  <img alt="Node 18 or newer" src="https://img.shields.io/badge/node-%E2%89%A518-0F1B24">
  <img alt="100% local" src="https://img.shields.io/badge/100%25-local-DC6A32">
  <img alt="no dependencies" src="https://img.shields.io/badge/dependencies-0-DC6A32">
</p>

<p align="center"><sub>Unofficial. Not affiliated with, endorsed by or sponsored by Anthropic. Nothing leaves your machine.</sub></p>

<p align="center"><a href="https://andrea-gervasoni.github.io/vibecrab/"><b>Try the live demo</b></a> (sample data, no install) · <a href="#run-it">Run it on your own usage</a></p>

<p align="center"><img src="docs/demo.gif" alt="15 second tour: the crab, the numbers, the level cards, the secret clip" width="300"></p>

## Run it

```bash
npx github:Andrea-Gervasoni/vibecrab
```

That reads your usage with [ccusage](https://github.com/ryoppippi/ccusage), keeps a permanent history, builds one HTML file and opens it. Needs Node 18 or newer and Claude Code logs on the same machine.

| You want | Run |
| --- | --- |
| Try it with fake numbers | `npx github:Andrea-Gervasoni/vibecrab --demo` |
| Keep the page open and fresh | `npx github:Andrea-Gervasoni/vibecrab --live` |
| Use it from inside Claude Code | `/plugin install vibecrab --marketplace Andrea-Gervasoni/vibecrab`, then run its `vibecrab` command |
| Add an icon that refreshes itself every 15 minutes | `npx github:Andrea-Gervasoni/vibecrab --install-app` |
| Add your claude.ai chats (free plan) | `vibecrab --import-chats <your export.zip>` |

## Add it to your desktop (once)

Typing the command every day is not the point. Run this **one time**:

```bash
npx github:Andrea-Gervasoni/vibecrab --install-app
```

- **macOS**: `Vibecrab.app` in `~/Applications`. Drag it to the Dock.
- **Windows**: a shortcut on the Desktop and in the Start menu. Right-click, Pin to taskbar.
- **Linux**: an entry in your applications menu and on the Desktop.

It also installs a small background job (launchd on macOS, Task Scheduler on Windows, a systemd user timer on Linux) that **refreshes your numbers every 15 minutes, even when the page is closed**. Click the icon and the last page opens at once. If the page is already open, it reloads itself when it is idle and a newer file is there (it keeps your scroll position and skips the intro).

It keeps its own copy in `~/.vibecrab/app`, so it works without `npx` and without a terminal. `--uninstall-app` removes the icon and the job (your history stays). `--install-app --dry-run` shows what it would create without touching anything.

**Updates.** About once every 12 hours the background job asks GitHub whether `package.json` on `main` has a newer version number. If it does, it fetches that exact commit with `npx` and swaps the app copy in one step. This only happens when the version number is raised, which is how I mark a release. Turn it off with `vibecrab --no-auto-update` (or `VIBECRAB_NO_UPDATE=1`); then update by running the `--install-app` command again. Auto-update runs code from this repository's `main` branch: if you do not want to trust that, turn it off.

The Linux path is tested; the macOS and Windows launchers and schedulers are written to the platforms' documented formats but I could not run them on those systems. If one fails, open an issue with the message.

## Usage right now

The **Usage right now** button at the top opens a full-screen view.

- **If Claude Code activity is found** on your computer, you get a sky dial for the current 5-hour window (when it opened, a live countdown, how much work you did against your best window), a 72-hour tape of past windows and the last 7 days against your best week.
- **If not**, it becomes a **5-hour stopwatch**: press start when you begin chatting (or say you started earlier). It lives in your browser only.
- **Wrong guess?** *Not right?* switches mode by hand and *Detect again* reloads the data.

The site cannot see your plan, so "premium" means "Claude Code data exists here". Anthropic does not publish plan limits and nothing on your computer can read them, so all bars compare you with **your own records**, not with a quota. "Work" is input, output and cache writes; re-read cache is left out. For official numbers use `/usage` in Claude Code.

### Open the window while you sleep (optional)

A 5-hour window starts with your first message. If a tiny message goes out at, say, 06:30, the window opens and closes at 11:30, so it resets earlier in your day. vibecrab can send that message (`claude -p "hi"`, small model) at a time you choose:

```bash
vibecrab --wake-on 06:30
vibecrab --wake-off
```

It only sends if no window is already open and at most once every 4 hours. It does not add quota, it only moves the clock. The Claude CLI must be installed and logged in.

On a Mac that is asleep, the job runs when the Mac wakes. To wake it for real, `--wake-on` prints one `sudo pmset repeat wakeorpoweron ...` line for you to run yourself; vibecrab never uses sudo. Not tested on a real Mac or Windows PC by me.

## Free plan, or only the Claude app?

The free Claude app shows neither time left nor tokens, and there are no local logs to read. Two things help:

- **The stopwatch** in the Usage view (above).
- **Your chats, from the official export.** On claude.ai: Settings, Privacy, Export data. You receive a zip by email, then:

```bash
npx -y github:Andrea-Gervasoni/vibecrab --import-chats ~/Downloads/your-export.zip
```

You get messages per day, your busiest 5-hour windows and **estimated** tokens (about 4 characters per token). Attachments and hidden reasoning are not counted, and none of this is your plan limit. Export again and re-run it to refresh; days already imported are never deleted. The chats stay out of the aura and the level, which only use real Claude Code numbers.

## What you get

- **A level.** Seven aura levels computed from your whole history, from NPC to Final Boss. The mascot wears the gear you have unlocked.
- **A card for your stories.** A 1080×1920 image with your level and aura. One tap to share or save.
- **Trophies.** Twelve of them, each ring shows your real progress.
- **A recap.** Seven fullscreen slides, like stories, built from your numbers.
- **The numbers.** Days, tokens, estimated cost at API prices, per-model split, a calendar of your streak and a month-by-month ledger.
- **A secret.** Type `huss`, or poke the crab three times.

<p align="center"><img src="docs/levels.png" alt="The seven aura levels from NPC to Final Boss, with the mascot gaining a headband, shades, headphones, a crown, a gold chain and a halo" width="900"></p>

## How the aura is computed

No rankings and no comparison with other people: it is a game against your own history.

| | Points |
| --- | --- |
| Every million tokens | +1 |
| Every day of your longest streak | +50 |
| Every active day | +10 |

| Level | Name | From | Unlocks |
| --- | --- | --- | --- |
| 1 | NPC | 0 | |
| 2 | Vibe Rookie | 250 | a headband |
| 3 | Vibe Coder | 1,000 | pixel shades |
| 4 | Ship Machine | 2,500 | headphones |
| 5 | Context Lord | 5,000 | a crown |
| 6 | Token Whale | 12,000 | a gold chain |
| 7 | Final Boss | 30,000 | a halo |

The thresholds are hand-picked. If they feel too easy or too hard on your numbers, [open an issue](../../issues/new?template=feature.yml).

## Put your level in your profile

Every run writes `badge.svg` next to the page (`~/.vibecrab/badge.svg`), and the page has a **README badge** button. Add it to your profile README:

```md
![vibecrab](vibecrab-badge.svg)
```

## Privacy

| | |
| --- | --- |
| **Reads** | The output of `ccusage`: token counts, costs and model names per day. vibecrab never opens your prompts or code; ccusage itself reads the Claude Code logs on your machine. |
| **Writes** | `~/.vibecrab/`: `history.json`, `index.html`, `badge.svg`, `config.json`, `app/`, `logs/`; plus the icon and the background job if you ran `--install-app`. |
| **Sends** | The page sends nothing: its content security policy blocks requests to other sites, and it has no analytics or telemetry. The one network call outside it is the update check of the installed app (see above): a plain `GET` of `package.json` from `raw.githubusercontent.com` about every 12 hours, and, when a newer version exists, `api.github.com` plus `npx` to fetch it. Nothing about you is sent. `--no-auto-update` turns it off. |
| **`--live`** | Serves only on `127.0.0.1`, never on your network. |
| **Dependencies** | None. No install scripts. The source is a few hundred lines of Node plus one HTML template. |

The generated HTML contains your usage numbers: think before sending the file to someone. The share card contains only what you see on it.

Claude Code deletes its logs after 30 days by default. Every run merges the daily totals into `history.json` and never removes a day already there, so your streaks and totals survive.

## FAQ

**Is it official?** No. It is an independent project, not affiliated with Anthropic.

**Does it upload anything?** No. You can read `scripts/` and `bin/`. The programs it starts are `npx ccusage`, `git remote get-url` (to print the repo name on your card), your system's "open" command, the scheduler you opted into, and `npx` when it updates itself.

**Why is my level low?** The aura is computed on the history vibecrab has seen. Logs older than Claude Code's retention window are gone unless an earlier run saved them.

**Are the costs what I pay?** No. They are estimates from ccusage at public API prices. On a subscription you do not pay that.

**Does it work on Windows and macOS?** The test workflow targets Linux, macOS and Windows. The page itself has been checked on Linux with Chromium; Safari, macOS and Windows are not tested by hand yet. If it breaks for you, please open an issue with the output.

**The video I record will not post.** The browser decides the format. Chromium may write VP9, which some apps refuse. Safari should write H.264.

## Known limits

- The 3D scene and the sky shader are heavy on very old GPUs.
- Glass refraction on the buttons runs in Chromium; elsewhere it falls back to frosted glass.
- `sounds/huss.mp3` has no verified license, see [`sounds/README.md`](sounds/README.md). Delete it and the clip uses a synthesized sound.

## Develop

```bash
npm test                              # history merge, aura, badge
node bin/vibecrab.mjs --demo          # page with sample data
node scripts/pages.mjs                # builds the public demo into ./site
```

| File | Role |
| --- | --- |
| `bin/vibecrab.mjs` | the command: `--demo`, `--live`, `--no-open`, `--help` |
| `scripts/merge.mjs` | merges a ccusage export into the history by date, never deleting a day |
| `scripts/aura.mjs` | levels, formula and badge, shared by the page and the badge |
| `scripts/build.mjs` | template + history + fonts + three.js, into one HTML file |
| `template.html` | the page: sky shader, 3D mascot, charts, aura, card, recap |
| `.claude-plugin/`, `commands/` | the Claude Code plugin |

Contributions are welcome: see [CONTRIBUTING.md](CONTRIBUTING.md).

## Credits and license

MIT, see [LICENSE](LICENSE). Usage data from [ccusage](https://github.com/ryoppippi/ccusage) by ryoppippi. Fonts: Instrument Serif and Instrument Sans (SIL OFL 1.1). 3D: [three.js](https://threejs.org) (MIT). The audio in `sounds/` is not covered by the license.

Claude and Claude Code are trademarks of Anthropic.
