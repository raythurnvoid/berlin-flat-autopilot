# Berlin Flat Autopilot

AI agents that look for a flat in Berlin for you. They collect the new ads, write to the landlords first, answer
the replies and book your video calls. You take the calls and make the decisions.

It runs on your own PC, in your own browser, with [T3 Code](https://github.com/pingdotgg/t3code). It comes with no
rental sites: you add a small source for each site you use ("Add your own sites").

![The whole autopilot: you on top, the lead agent under you, the radar with the instant sender, and the scan agent with its workers. They all write to the landlords.](docs/autopilot.png)

## How it works

- **The radar** is a small app with no AI. Every 15 minutes it collects the new ads from the rental sites you
  added and keeps the ones within your budget. An ad that fits all your rules is marked **ideal**. You see all ads
  on a dashboard at http://127.0.0.1:4477.
- **The instant sender** is an AI agent that the radar starts when it finds a new ideal flat. It writes the first
  message from your template, usually within minutes. Landlords answer the first people who write.
- **The scan agent** runs a few times a day. It splits the work among several **workers** that run at the same
  time. They read your inboxes, answer the landlords, ask for the facts the ad left out, and book video calls.
  A few runs a day cost fewer tokens; the skill says how to run it every hour.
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

- **It is for Berlin,** and it comes with no sites. You write (or ask your lead agent to write) a source for each
  site you use ("Add your own sites").
- **It writes in your name.** Read the messages it sends, at least at the start. Check the terms of each site you
  add: many sites do not allow automated access or automated messages. You use this at your own risk.
- **It costs AI tokens.** A scan with 6 workers uses a lot. Start with a few scans a day.
- **It runs only while your PC does.** Keep the PC on and awake, T3 Code open, the radar's console window open,
  and one window of the Edge search profile open. Otherwise nothing runs.
- **It was built on Windows 11** (PowerShell and Git Bash). macOS or Linux need small changes.

You need:

1. [T3 Code](https://github.com/pingdotgg/t3code) with an AI provider, for example Claude Code or Codex.
2. [Claude Code](https://docs.anthropic.com/en/docs/claude-code), installed with its native installer (so `claude`
   is an `.exe`) and signed in, for the instant sender. It runs `claude -p` with `--dangerously-skip-permissions`,
   so it acts without asking you; it follows only the "Instant send" rules. You can leave it off.
3. [Microsoft Edge](https://www.microsoft.com/edge) with the
   [Playwriter extension](https://chromewebstore.google.com/detail/playwriter/jfeammnjpkecdekppnclgkkffahnhfhe)
   from the Chrome Web Store. In Edge, first turn on "Allow extensions from other stores" in `edge://extensions`.
   Use one Edge profile for the search, and sign in there yourself to the sites you use and to Gmail. After the
   install, click the extension icon in a tab of that profile to connect it; until then, `browser list` prints "No
   browsers detected".
4. [Node.js](https://nodejs.org) 24 (see `.node-version`) and [pnpm](https://pnpm.io), and
   [Git for Windows](https://gitforwindows.org) (for Git Bash).
5. Optional: a calendar connected in T3 Code (for example a Google Calendar connector), so the agents can put
   the calls in it.

## Set it up with T3 Code

1. Make your own copy of this repo on GitHub, so the agents can save what they learn there, then clone it. A fork
   of a public repo is public; your sources will name your sites, so a private copy is safer.
2. Add the folder as a project in T3 Code. Use local threads, not a new worktree per thread: the personal folder
   sits next to the main folder only.
3. Start a new thread in that project and paste this prompt. This thread becomes your **lead agent**:

   ```text
   You are my lead agent for the Berlin flat autopilot in this repo. Read README.md, AGENTS.md and the flat-radar
   skill (.agents/skills/flat-radar/SKILL.md). Then help me set it up, one step at a time, and ask me before each
   step that sends anything or changes my accounts:
   1. Copy personal-template/ to the personal folder next to the repo (see src/settings.ts) and install with pnpm.
   2. Ask me about my search and fill config.json (office, budget, size, distance, move-in dates, WG rooms or not,
      household), profile.md and message-template.md. Show me the first message before you save it.
   3. Help me connect Playwriter in Edge and find my browserId. Start the radar and check the dashboard.
   4. Ask me which sites I use. For each one, check its terms with me, write a source like
      src/sources/example-site.ts with a test, add it to SOURCES in src/main.ts, and note the site in sites.md.
   5. When I say so: turn on the instant sender, and make the scheduled scans with schedule_task.
   From then on I talk to you. Tell me only what needs my decision, and turn each decision into a rule.
   ```

The lead agent then guides you. Nothing is sent to a landlord until you turn the instant sender on or start the
scans.

### By hand

If you prefer to do it yourself:

1. Copy `personal-template/` to `../<repo folder name>-personal/`, for example `../berlin-flat-autopilot-personal/`.
   Your search lives there, never inside the repo.
2. Run `pnpm install` in the repo. Connect the Playwriter extension (see "You need"), then run
   `node node_modules/playwriter/bin.js browser list` and find your Edge search profile.
3. Fill in `config.json` (the rules are explained in `src/settings.ts`), `profile.md` and `message-template.md`.
   `browserEmail` is the email of your Edge search profile, and `browserId` its `install:Edge:...` id from
   `browser list`. Always set `browserId`: the scan workers need it. A profile that is
   not signed in to a Microsoft account shows as "(not signed in)": then leave `browserEmail` empty.
4. Start the radar. The first time, run plain `pnpm start` and wait for the line
   `Dashboard: http://127.0.0.1:4477`. Errors show there, for example a typo in `config.json` or a port that is in
   use. Stop it with Ctrl+C, then start it with the log, and open http://127.0.0.1:4477:

   ```powershell
   cmd /c 'pnpm start >> ..\berlin-flat-autopilot-personal\logs\radar.log 2>&1'
   ```

   The log file is what `pnpm run health` and the scans read (use your folder name if it differs). If the
   dashboard does not open later, read the end of the log:
   `Get-Content ..\berlin-flat-autopilot-personal\logs\radar.log -Tail 30`.

   The repo's agents run commands as `vp env exec pnpm ...` (Vite Plus picks the Node
   version from `.node-version`). Without Vite Plus, run the same command without `vp env exec`.
5. Add a source for each site you use ("Add your own sites").
6. Ask your lead agent to make the scheduled scans ("Scheduled scan" in the
   [skill](.agents/skills/flat-radar/SKILL.md)). You cannot easily do this yourself: it needs the `schedule_task`
   tool and the lead agent's thread id. The lead agent makes one task per time of day, each run in a new thread,
   with its own thread id in the prompt.

## Stop, restart, turn off

- The radar reads `config.json` only at start. Restart it after each change.
- Stop the radar with Ctrl+C or by closing its window. Closing the window or restarting the PC stops it. For an
  optional task that starts it at logon, see
  [`references/operations.md`](.agents/skills/flat-radar/references/operations.md) in the skill.
- Turn off the instant sender: set `"enabled": false` in `instantSender` in `config.json`, then restart the radar.
- Pause or delete the scheduled scans in T3 Code, or ask the lead agent to do it.

## Your personal folder

| File                   | What it holds                                                                       |
| ---------------------- | ----------------------------------------------------------------------------------- |
| `config.json`          | your search rules, the browser profile and the instant sender switch               |
| `profile.md`           | the facts about you that agents may share, and the documents they may send          |
| `message-template.md`  | your first messages, in German and English                                          |
| `sites.md`             | the agents' notes about each site you use                                          |
| `contacts.md`          | phone numbers of landlords, to match chats and calls to flats                       |
| `viewings.md`          | your booked calls                                                                   |
| `data/`                | the ads, their photos, and the message log (`messages.json`)                        |
| `logs/`                | the radar and sender logs, and the scan journal                                    |
| `documents/`           | your documents (payslips, contract), if you want the agents to send them           |
| `accounts/`            | notes about your site accounts (never passwords)                                   |
| `scans/`, `scratch/`   | the agents' working files for each scan                                            |

## Add your own sites

The repo has no real rental sites, only a made-up one: [`src/sources/example-site.ts`](src/sources/example-site.ts)
for the fake site `example-rentals.test`. It is in the source list but turned off. For each site you use, you
write a source like it, or you ask your lead agent to write one ("Write a source for <site>, like the example").

- **First check the site's terms.** Many sites do not allow scripts, scrapers or automated messages. Add only sites
  where you may do this, and keep the requests low.
- **A source has two parts.** In `src/sources/<site>.ts`: pure functions that turn the search page into
  `ScrapedListing[]` (the listing model in `src/listing.ts`; a missing fact is `null`) and, if you want, tell from
  an ad page if the ad is still online. In `SOURCES` in `src/main.ts`: an entry with a `name`, the search `url`,
  `enabled: true`, a `read()` that loads the page and calls your parser, and an optional `check_ad()`.
- **Plain request or your browser.** `fetch_html` in `src/main.ts` loads a page with a plain request. For a page
  that needs your login, `read_in_browser` in `src/browser.ts` reads it in your Edge through Playwriter.
- **Test it** in `src/sources/sources.test.ts` with small made-up markup, like the example's test. Then run the
  checks and restart the radar.
- **If anyone can post on the site** (not only agencies or housing companies), add its name to `PRIVATE_SITES` in
  `src/listing.ts`: then very cheap flats there get a scam warning.
- **Sites with no source.** The agents can also read a site in your browser themselves and add the offers they find
  with `POST /api/listings`. Their notes about each site go in `sites.md` in your personal folder.

Your sources name your sites. If you do not want that public, keep your copy of the repo private.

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

```powershell
pnpm run typecheck
pnpm run test
pnpm run health   # how well each source worked in the last run
```

## License

[MIT](LICENSE)
