# Berlin Flat Autopilot

AI agents that look for a flat in Berlin for you. They collect the new ads, write to the landlords first, answer
the replies and book your video calls. You take the calls and make the decisions.

It runs on your own computer, in your own browser, with [T3 Code](https://github.com/pingdotgg/t3code). It comes with no
rental sites: your agent writes a small source for each site you use, in your own folder ("Add your own sites").

![The whole autopilot: you on top, the lead agent under you, the radar with the instant sender, and the scan agent with its workers. They all write to the landlords.](docs/autopilot.png)

## Set it up

Open T3 Code, start a new chat with Claude or Codex (in any folder), and paste this prompt:

```text
Set up the Berlin flat autopilot for me, then stay in this chat as my lead agent.
1. If this folder is not a clone of https://github.com/raythurnvoid/berlin-flat-autopilot, ask me where to put
   it and clone it there.
2. In the clone, read .agents/skills/flat-radar/references/setup.md and follow it step by step. Ask me only what
   it says to ask, a few questions at a time.
3. When the setup is done, you are my lead agent: follow "The lead agent" in .agents/skills/flat-radar/SKILL.md.
```

The agent checks your computer (`pnpm run doctor`), asks about the sites you use and the flat you want, writes your
first message with you, and starts everything: the radar, the instant sender (when you say yes) and the scheduled
scans. This chat then stays your **lead agent**. Nothing is sent to a landlord until you turn on the instant sender
or the scans.

**Try it first in demo mode.** The agent offers a demo site: a fake rental site on your computer, with fake ads and fake
landlords who answer. The whole autopilot runs on it, and nothing goes to real people. Switch to your real sites
when you are ready.

The setup guide for the agent is [`.agents/skills/flat-radar/references/setup.md`](.agents/skills/flat-radar/references/setup.md).
If you use your own copy of the repo, change the link in the prompt.

## How it works

- **The radar** is a small app with no AI. It runs in the background. Every 15 minutes it collects the new ads from
  your sites and keeps the ones within your budget. An ad that fits all your rules is marked **ideal**. You see all
  ads on a dashboard at http://127.0.0.1:4477.
- **The instant sender** is an AI agent (Claude Code or Codex, you choose) that the radar starts when it finds a new
  ideal flat. It writes the first message from your template, usually within minutes. Landlords answer the first
  people who write.
- **The scan agent** runs a few times a day, always in one T3 thread, "Flat scans", in your repo folder. It splits
  the work among several **workers** that run at the same time. They read your inboxes, answer the landlords, ask for the facts the ad left out, and book video calls.
  A few runs a day cost fewer tokens; the skill says how to run it every hour. Replies that come by email are read
  only from Gmail today; the site inboxes are read in your browser.
- **The lead agent** is the one chat you talk to. It checks the work of the other agents, tells you what needs
  your decision (an offer that looks like a scam, a flat that costs more than the ad said), and turns each of your
  decisions into a rule for all agents.

All agents share four things: your browser with your accounts (so messages go out in your name), one **message
log** with every message, your calendar with every call, and the **instructions**, written rules in
[`.agents/skills/flat-radar/`](.agents/skills/flat-radar/SKILL.md). When an agent learns something new, it adds
a rule to the instructions, so the autopilot gets better with each scan.

![What every agent shares: your browser, the message log, your calendar and the instructions.](docs/shared.png)

**What stays with you:** the video calls and the decisions. The agents never pay anything, never send your ID or
passport, never solve a robot check, and never sign anything. They send other documents only if you allow it.

## Before you start

- **It is for Berlin,** and it comes with no sites. Your agent writes a source for each site you use.
- **It writes in your name.** Read the messages it sends, at least at the start. Check the terms of each site you
  add: many sites do not allow automated access or automated messages. You use this at your own risk.
- **It costs AI tokens.** A scan with 6 workers uses a lot. Start with a few scans a day.
- **It runs only while your computer does.** Keep it on and awake, T3 Code open (for the scans), and one window of
  the browser profile for the search open. On a Mac, turn off sleep while it is plugged in (System Settings,
  Battery or Energy). The radar runs in the background; after a restart, start it again, or let the agent make a
  task that starts it when you log in.
- **It runs on macOS and Windows.** It was built on Windows 11. Linux should work too, but is not tested.

You need:

1. [T3 Code](https://github.com/pingdotgg/t3code) with an AI provider: Claude Code or Codex. Run the setup chat in
   **full access** mode: the scheduled scans run when nobody watches, so they cannot wait for you to approve each
   step.
2. For the instant sender, the CLI of the agent you choose, installed and signed in. It runs with all permissions,
   so it acts without asking you; it follows only the "Instant send" rules. You can leave it off.
   - [Claude Code](https://code.claude.com/docs/en/setup) (`claude`), from its native installer. macOS:
     `curl -fsSL https://claude.ai/install.sh | bash`. Windows (PowerShell): `irm https://claude.ai/install.ps1 | iex`.
   - Or [Codex](https://github.com/openai/codex) (`codex`). macOS: `curl -fsSL https://chatgpt.com/codex/install.sh | sh`
     or `brew install --cask codex`. Windows (PowerShell):
     `powershell -ExecutionPolicy ByPass -c "irm https://chatgpt.com/codex/install.ps1 | iex"`. On Windows do not
     use `npm install -g @openai/codex`: it makes a `codex.cmd` file, and the sender cannot start that.
3. [Google Chrome](https://www.google.com/chrome) or [Microsoft Edge](https://www.microsoft.com/edge) with the
   [Playwriter extension](https://chromewebstore.google.com/detail/playwriter/jfeammnjpkecdekppnclgkkffahnhfhe)
   from the Chrome Web Store (not needed for demo mode). In Edge only, first turn on "Allow extensions from other
   stores" in `edge://extensions`. Use one browser profile for the search, and sign in there yourself to the sites
   you use and to Gmail. After the install, click the extension icon in a tab of that profile to connect it.
4. [Node.js](https://nodejs.org) 24.2 or newer (the repo is tested on the version in `.node-version`),
   [pnpm](https://pnpm.io/installation) and [Git](https://git-scm.com/downloads). On Windows, Git means
   [Git for Windows](https://gitforwindows.org): the agents use its Git Bash. On macOS, `git` comes with the Xcode
   command line tools (`xcode-select --install`).
5. Optional: [Vite Plus](https://viteplus.dev) (`vp`). When it is installed, the agents run `vp env exec pnpm ...`
   so they get the Node version in `.node-version`. Without it, plain `pnpm ...` works.
6. Optional: a calendar connected in T3 Code (for example a Google Calendar connector), so the agents can put
   the calls in it.

The agent's first check, `pnpm run doctor`, tells you what is missing.

## Use it

Run these in the repo folder, in a terminal (on Windows also PowerShell works for these).

| Command                      | What it does                                                                   |
| ---------------------------- | ------------------------------------------------------------------------------ |
| `pnpm run radar:start`       | starts the radar in the background (and the demo site in demo mode)            |
| `pnpm run radar:stop`        | stops them, and a running instant sender                                       |
| `pnpm run radar:status`      | says if they run                                                               |
| `pnpm run doctor`            | checks Node, pnpm, your config, the browser, the sender CLI and the dashboard  |
| `pnpm run health`            | how well each source worked in the last runs                                   |
| `pnpm run try-source <name>` | reads one source once and prints what it found; saves and sends nothing        |
| `pnpm run demo-site`         | runs the demo site in this terminal (radar:start does it for you in demo mode) |

- The radar reads `config.json` and your sources only at start. Restart it (`radar:stop`, then `radar:start`)
  after each change. Its log is `logs/radar.log` in your personal folder.
- Turn off the instant sender: set `"enabled": false` in `instantSender` in `config.json`, then restart the radar.
- To stop the scans, pause the scheduled scan tasks in T3 Code, or ask the lead agent to do it. Never delete the
  "Flat scans" thread: T3 Code then deletes all its scan tasks too.
- For the task that starts the radar when you log in (Windows Task Scheduler or a macOS LaunchAgent), see
  [`references/operations.md`](.agents/skills/flat-radar/references/operations.md).

## Update

Get a new version with `git pull --no-rebase upstream main` in the repo folder (the setup renamed the public repo's
remote to `upstream`; in your own fork, pull from where you keep it). If you cloned by hand and `git remote -v` shows
the public repo as `origin`, run `git remote rename origin upstream` once first, so nothing is ever pushed there.
Your agents may have committed their own lessons in
your copy: then git makes a merge, and may ask you to fix a conflict in a skill file. The easy way: ask your lead
agent to update. It pauses the scans, pulls (keeping both sides), runs `pnpm install` and the doctor, restarts the
radar, gives the scan tasks the new scan prompt when it changed, and turns the scans on again. Your personal folder
is not in the repo, so an update never changes it.

## Your personal folder

Your search lives next to the repo, in `../<repo folder name>-personal/` (for example
`~/berlin-flat-autopilot-personal` on a Mac, `C:\Users\<you>\berlin-flat-autopilot-personal` on Windows), never
inside it. The setup copies `personal-template/` there.

| File                   | What it holds                                                                       |
| ---------------------- | ----------------------------------------------------------------------------------- |
| `config.json`          | your search rules, the browser profile, demo mode and the instant sender            |
| `profile.md`           | the facts about you that agents may share, and the documents they may send          |
| `message-template.md`  | your first messages, in German and English                                          |
| `sites.md`             | the agents' notes about each site you use                                          |
| `sources/`             | the code that reads each of your sites                                              |
| `inbox/`               | optional readers for your site inboxes                                              |
| `contacts.md`          | phone numbers of landlords, to match chats and calls to flats                       |
| `viewings.md`          | your booked calls                                                                   |
| `data/`                | the ads, their photos, and the message log (`messages.json`)                        |
| `logs/`                | the radar and sender logs, and the scan journal                                    |
| `lead.json`            | the repo path, the lead agent's chat and the scans' thread, for a new chat         |
| `documents/`           | your documents (payslips, contract), if you want the agents to send them           |
| `accounts/`            | notes about your site accounts (never passwords)                                   |
| `demo-site/`           | the demo site's messages, in demo mode                                             |
| `scans/`, `scratch/`   | the agents' working files for each scan                                            |

## Add your own sites

The repo has no real rental sites. Its only source, [`src/sources/example-site.ts`](src/sources/example-site.ts),
reads the fake demo site. Your lead agent writes a source for each site you use ("Add a source for <link>"), as the
setup guide says. Your sites stay private: their code and notes live only in your personal folder.

- **First check the site's terms.** Many sites do not allow scripts, scrapers or automated messages. Add only sites
  where you may do this, and keep the requests low.
- **A source is one file,** `sources/<name>.ts` in your personal folder: a pure function that turns the search page
  into ads (`ScrapedListing[]`, the listing model in `src/listing.ts`; a missing fact is `null`), and a default
  export with the `name`, the search `url`, `enabled`, a `read()` that loads the page, and an optional `check_ad()`
  that tells if an ad is still online. The radar loads every file in that folder at start.
- **Plain request or your browser.** `fetch_html` (`src/fetch-html.ts`) loads a page with a plain request. For a
  page that needs your login, `read_in_browser` (`src/browser.ts`) reads it in your browser through Playwriter.
- **Test it** with `pnpm run try-source <name>`: one read of the live page, nothing saved, nothing sent.
- **If anyone can post on the site** (not only agencies or housing companies), add its name to `privateSites` in
  `config.json`: then very cheap flats there get a scam warning.
- **Sites with no source.** The agents can also read a site in your browser themselves and add the offers they find
  with `POST /api/listings`. Their notes about each site go in `sites.md`.

### By hand

You can also set it up without the setup prompt, with plain `pnpm` (Vite Plus is not needed): copy
`personal-template/` to your personal folder, run `pnpm install`, fill in `config.json` (the rules are explained in
`src/settings.ts`), `profile.md` and `message-template.md`, then `pnpm run doctor` and `pnpm run radar:start`. For
demo mode, set `"demoSite": { "enabled": true }` in `config.json` and copy the demo section of `sites.md` from the
setup guide. The scheduled scans need the lead agent: they use T3 Code's `schedule_task` tool and the lead agent's
thread id.

Agents find the instructions by path: `.agents/skills/flat-radar/SKILL.md`. `.claude/skills` is a link to
`.agents/skills` for Claude Code. On Windows, git often makes it a small text file instead (when `core.symlinks` is
off). That does no harm: the agents read the skill by its path.

## What the radar checks

- **Warm rent** is everything you pay each month. When a site shows only the cold rent, the radar adds about
  3 €/m² and shows the rent with a `~`. Only ads up to `keepMaxRentWarm` are kept.
- Only ads posted in the last 7 days are kept. Saved (★) and contacted (✉) flats stay.
- For sources with a `check_ad()`, each run also checks the links of a few tracked ads, and removes deleted ads and
  their photos.
- **Bike** and **walk** are the times to your `office`: straight line × 1.3, at 15 km/h and 5 km/h. Addresses
  without coordinates are looked up with OpenStreetMap Nominatim (cached, 1 request per second).
- **Notes** warn about: no Anmeldung (you cannot register your address there), swap only, WBS needed (a social
  housing permit), temporary, small room, a possible scam.
- A source that fails shows **error** in red on the dashboard, with the reason. The radar never solves a robot
  check: when a site asks for one, it is up to you.

## Checks

```bash
pnpm run typecheck
pnpm run test
pnpm run doctor
pnpm run health   # how well each source worked in the last run
```

## License

[MIT](LICENSE)
