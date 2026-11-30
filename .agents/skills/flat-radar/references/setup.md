# Setup Guide (for the agent)

The user pasted the setup prompt from the README into a new T3 Code chat. You (Claude or Codex) set up the whole
autopilot from this chat, then stay here as the **lead agent**. Follow the steps in order. Do not skip a step; when
one is blocked, say why and what the user must do.

**How to talk.** The user may not be a native English speaker. Use short, simple sentences. Ask a few questions at a
time (one step's questions), and give an example answer or a default for each. Ask only what this guide says to ask.
Never ask for a password.

**T3 tools.** This guide uses T3 Code's tools (`t3_project_list`, `schedule_task`, `orchestrator_capabilities`,
...). They may be deferred: search for them first (ToolSearch for `schedule_task` and `t3_project_list`) before you
decide they are missing. When they are really missing, do every step without them and end with "No T3 tools" below.

**Names used below.**

- `<repo>`: the absolute path of the clone. This chat may run in another folder: always `cd <repo>` first or use
  absolute paths.
- `<personal>`: the personal folder next to the repo, `<repo>` + `-personal` (for example
  `~/berlin-flat-autopilot-personal` on macOS, `C:\Users\<name>\berlin-flat-autopilot-personal` on Windows). The
  user's data lives there, never in the repo.
- `<pnpm>`: `vp env exec pnpm` when the `vp` command exists (Vite Plus picks the Node version), else `pnpm`. Never
  `npm`, `npx` or `bun`.
- `<port>`: `port` in `config.json` (default 4477), the dashboard. `<demo port>`: `demoSite.port` (default 4480).
- **The shell.** The user may be on macOS or Windows (check with `uname -s` or Node's `process.platform`). Run the
  commands in bash or zsh: on Windows, Git Bash. In Windows PowerShell, `curl` is not the real curl: use `curl.exe`.

## 0. An earlier setup?

Before anything else, look for an autopilot that is already set up on this computer: a T3 project whose folder
holds a `package.json` with `"name": "berlin-flat-autopilot"` (`t3_project_list`), and a `lead.json` in its
personal folder (`<that folder>-personal/lead.json`). Also check `~/berlin-flat-autopilot-personal/lead.json`.

- **None found:** a first setup. Go on with step 1.
- **One found:** ask the user: "You already have the autopilot in <repo>. Do you want to **change** it (new
  answers, one more site, fix something), or set up a **second, separate** one?" Changing it is the usual answer:
  two copies keep two message logs, and a landlord could get two messages.
- **Change it:** use that repo and its personal folder; never make a new clone. Read `config.json`, `profile.md`,
  `sites.md` and `lead.json`, and show the user a short list of what is saved. In step 4, ask only the rounds they
  want to change. Step 6 restarts the radar, so it reads the changes. In step 8, change the tasks listed in
  `lead.json` (`schedule_task` with their `scheduledTaskId`): never make a second "Flat scans" thread or a second
  set of tasks. If this chat is not the old lead chat, do "A new lead chat" in `SKILL.md` at the end.
- **A second one:** it needs its own folder, its own ports (`port` and `demoSite.port` in its `config.json`) and
  its own T3 project. Tell the user that the two must never search the same sites.

## 1. Get the repo

- If the chat's folder is already a clone (its `package.json` has `"name": "berlin-flat-autopilot"`), use it.
- Otherwise ask where to put it (default: the user's home folder, for example `~/berlin-flat-autopilot` on macOS or
  `C:\Users\<name>\berlin-flat-autopilot` on Windows) and clone it. On macOS, do not suggest a folder inside
  Documents, Desktop, Downloads or iCloud Drive: macOS blocks programs started at login from reading those folders.
  Check each folder you suggest first: never suggest one that already exists, and never clone into or over an
  existing folder. Clone with `t3_project_clone` (T3 tool), or `git clone https://github.com/raythurnvoid/berlin-flat-autopilot.git <path>`.
  If the user gave another repo link (their own copy), use that.
- **Never push to the public repo.** When the clone's `origin` is
  `https://github.com/raythurnvoid/berlin-flat-autopilot` (with or without `.git`), rename it:
  `git remote rename origin upstream`. Then the copy has no `origin`, and agents only commit locally. A user's own
  copy (a fork or a private repo) keeps its `origin`, and agents push there.

## 2. Check the computer

First check that Node and pnpm exist (`node -v`, and `vp --version` or `pnpm -v`); if not, see the first bullet
below. Then run in `<repo>`: `<pnpm> install`, then `<pnpm> run doctor`. The doctor prints one line per check:
OK, WARN (fine
for now) or FAIL (with the fix). It changes no file; its browser check may start the Playwriter relay (the small
local server between the agents and the browser).

- **Node (24.2 or newer) or pnpm missing:** tell the user to install them (https://nodejs.org,
  https://pnpm.io/installation, or Vite Plus), then run the doctor again. On Windows, Git for Windows is needed too
  (for Git Bash).
- **Packages missing:** run `<pnpm> install`.
- **Personal folder missing:** step 3 makes it. Run the doctor again after step 3.
- The browser, the sender CLI and the dashboard come in later steps; their WARN lines are fine for now.
- **Git name and email.** The agents commit what they learn in this repo. Run `git -C <repo> config user.name` and
  `git -C <repo> config user.email`. If one is empty, ask the user for a name and an email for these commits (any
  name; they stay on this computer unless the user pushes them), and set them for this repo only, for example
  `git -C <repo> config user.name "<name>"`. Never use `--global`: that changes the user's other projects.

## 3. The T3 project and the personal folder

1. **T3 project.** Look for a project whose folder is `<repo>` (`t3_project_list`). If there is none, make one with
   `t3_project_create` (`title` "Berlin flat autopilot", `workspaceRoot` `<repo>`). You may add play buttons with
   `scripts`, for example `{ id: "radar-start", name: "Start radar", command: "<pnpm> run radar:start", icon: "play",
   runOnWorktreeCreate: false }`, and the same for `radar:stop` and `doctor`. Keep its id: the scans run there.
   No T3 tools (after the search in "T3 tools"): skip this part.
2. **Personal folder.** If `<personal>` does not exist, copy `<repo>/personal-template/` to `<personal>` (the whole
   folder). Never overwrite an existing personal folder: it holds the user's data.
3. Run the doctor again. The config line must be OK now.

## 4. Interview the user

Ask in rounds. After each round, write the answers into the files, and say in one line what you saved. Write JSON
and text files with your file tools or Node, not with a Windows PowerShell `>` (it adds a BOM or breaks umlauts).

**Round 1: demo or real sites.**

- "Do you want to try it first with the **demo site** (fake ads and fake landlords on this computer, nothing goes to real
  people), or set it up with your **real rental sites**?" Demo mode is a good first step; the user can switch later
  ("Leave demo mode").
- Real sites: "Which sites do you use? For each one, open your search there (Berlin, your filters, newest first) and
  paste the link." Remind the user: many sites do not allow automated access or messages; they use this at their own
  risk, and should add only sites where they may.
- In demo mode, offer to keep the defaults of `config.json` for rounds 2 and 3 (office at Alexanderplatz, 1300 €
  warm, from 40 m², move in March 2027): the demo ads adapt to any rules, so the user's own answers work too. Also
  offer a made-up profile for round 4 (for example "Alex Doe", a developer with a permanent job, non-smoker, video
  calls first): then show only the first message for their OK. "Leave demo mode" replaces it all with real answers.

**Round 2: place and travel.**

- "Which place do you go to most days (office, school)? An address is enough." Find its coordinates with one
  request (`--data-urlencode` makes spaces and umlauts safe):
  `curl -s -G -A "berlin-flat-autopilot-setup" --data-urlencode "q=<address>, Berlin" --data "format=json&limit=1" https://nominatim.openstreetmap.org/search`.
  Save `office` {name, lat, lon}.
- "How long may the trip be? By bike for a flat (`ideal.flat.maxBikeMin`, default 30 min), by bike for a short let
  (`ideal.shortLet.maxBikeMin`, default 25 min), on foot for a WG room (`ideal.room.maxWalkMin`, default 40 min)."
  Ask only for the kinds the user wants (round 3 asks which; you may ask that first).

**Round 3: the flat.**

- Which kinds: a flat with no end date, a short let (a flat for a limited time: a sublet, "Zwischenmiete"), a WG
  room, or several. Set `maxRentWarm` to 0 for each kind the user does not want (`ideal.flat`, `ideal.shortLet`,
  `ideal.room`): the radar then never marks such an ad ideal, and no agent writes to it. Ask the next questions only
  for the kinds they want.
- Budget: the most warm rent per month (all costs) for each kind they want (`ideal.flat.maxRentWarm`,
  `ideal.shortLet.maxRentWarm`, `ideal.room.maxRentWarm`). Set `keepMaxRentWarm` about 15% over the highest one, so
  the dashboard also shows flats a bit over budget.
- Size: the smallest flat (`ideal.flat.minSizeM2`). Ground floor OK? (`groundFloorOk`).
- Move-in: the first and the last day they can move in (`ideal.moveInEarliest`, `ideal.moveInLatest`, YYYY-MM-DD).
  For short lets and rooms: for how many months at least? (`ideal.shortLet.minMonths`, `ideal.room.minMonths`).
- Household: who moves in (alone, couple, children, pets). Set `ideal.householdBlocks`: a couple adds `single only`
  and removes `two persons only`; a woman removes `women only` (`references/search.md`).
- Wishes the agents judge from text and photos (furnished, balcony, quiet): `profile.md`, "Search wishes".

**Round 4: you and your first message.**

- For `profile.md`: first name and last name, phone, email for the sites, what they do (job, studies), when they
  move to Berlin, smoker or not, pets, viewings (in person from when, or video call, and which one app), the
  documents they have and which ones agents may send when a landlord asks. In demo mode, made-up answers are fine.
- Languages: which languages they write in (German, English). Fill `message-template.md` with their facts. Keep the
  versions for the languages they use.
- Write one first message for a typical ideal flat from the template, show it to the user, and change it until they
  like it. Only then save the template. Follow "Message style" in `SKILL.md`.
- "Form answers" in `message-template.md`: salutation, name, email, phone, household, income (only if they want),
  pets, smoker.

**Round 5: the agents.**

- The **instant sender** writes to a new ideal flat within minutes. Which agent should run it: Claude Code
  (`claude`) or Codex (`codex`)? Which model (a cheaper model costs fewer tokens; default `claude-sonnet-5-5` for
  Claude; for Codex, a Codex model the user has, for example the one T3 shows for Codex)? Which hours may it send
  (`fromHour`, `toHour`, the computer's time)? Save `instantSender.provider`, `model`, `fromHour`, `toHour`. Keep `enabled`
  false for now (step 7).
- The **scans**: say it plainly first: "Like the instant sender, the scans act on their own: they write to landlords,
  answer their replies and book calls in your name, with no OK from you for each message." Then ask: how many per
  day, and at which times (for example 09:00, 13:00, 18:00 and 22:00)? On which agent and model? A scan with
  workers uses many tokens: start with a few per day. No scans is a fine answer too.

## 5. Sites

### Demo mode

1. In `config.json`: `"demoSite": { "enabled": true, "port": 4480 }` (pick a free port when 4480 is in use).
   `browserId` can stay empty.
2. In `<personal>/sites.md`, replace the `{site name}` example section with this section (use the real port):

   ```markdown
   ## demo-site

   - Source in the radar: `example-site` (built in, on while `demoSite.enabled` is true). Listing ids:
     `example-site:<ad id>`.
   - What it is: the local demo site (`pnpm run demo-site`; `radar:start` starts it). All ads and landlords are fake.
     No browser, no login and no Playwriter session: use plain HTTP requests (`curl`). Never do this on a real site.
   - Search: http://127.0.0.1:4480/berlin/flats?sort=newest
   - Ad page: the listing's `url` (`http://127.0.0.1:4480/offers/<ad id>`). Read it with `curl -s <url>`; the ad text
     is in `<div class="description">`.
   - Send: write the message to a UTF-8 file (your file tool or Node), then
     `curl -s -X POST <ad url>/contact --data-urlencode "name=<first name>" --data-urlencode "email=<email>" --data-urlencode "message@<file>"`.
     The answer page says "Your message was sent.". Never put the text in the command itself: umlauts break.
   - Inbox: `curl -s http://127.0.0.1:4480/inbox` lists the chats; `curl -s http://127.0.0.1:4480/inbox/<ad id>` shows
     one chat (each message has `data-from="you"` or `"landlord"` and its time in `<time>`). There is no
     `inbox-diff` reader: read the list and compare it with the message log. Answer:
     `curl -s -X POST http://127.0.0.1:4480/inbox/<ad id>/reply --data-urlencode "message@<file>"`.
   - Record messages with `site: "demo-site"`.
   - Email: none. In demo mode the scans make no `mail` job and never open Gmail.
   - Calls: write booked demo calls only in `viewings.md`, marked "(demo)". Never put them in the user's calendar.
   - Limits: none. A landlord answers about 2 minutes after each message.
   - Lessons: save only lessons about tools and code. The demo landlords are fake and follow a script: never save a
     lesson about landlords, replies, scams or sites from them.
   ```

3. Tell every agent the same rule ("Learn and save" in `SKILL.md`): in demo mode, lessons about tools and code only.

### Real sites

**The browser first** (once): the agents read and write on the sites in the user's own browser. The user needs
Google Chrome or Microsoft Edge with the Playwriter extension (README, "You need"), one browser profile for the
search, signed in there to the sites and to Gmail. Tell them the exact steps for their browser; you cannot do them
("Allow extensions from other stores" is for Edge only). Then run `<pnpm> run doctor`: its browser line lists the
connected profiles. When only one is connected, use it; else ask which one is the search profile. Save its key in
`browserId` (and its email in `browserEmail`, or leave it empty when it shows "(not signed in)"). For Gmail, set
`gmailAccount` (0 is the first account signed in to that profile): ask which address gets the mail from the sites,
and open `https://mail.google.com/mail/u/<n>/` once in that profile to check that it shows this address.

Then do this for each site the user gave. Send nothing while you test.

1. **Name.** A short name with only letters, digits and `-` (for example `site-a`). It is the first part of each
   listing id and the section name in `sites.md`.
2. **Look at the search page** in the user's browser (Playwriter, `references/browser.md`). Load it once and save
   its HTML to `<personal>/scratch/<name>-search.html`. Check: does it need
   the user's login? Is it built by scripts (the cards are missing from a plain request)? Then the source reads it
   in the browser (`read_in_browser`); otherwise a plain request (`fetch_html`) is enough. Load the page as few
   times as you can.
3. **Write the source** in `<personal>/sources/<name>.ts`, never in the repo. Follow
   `<repo>/src/sources/example-site.ts`: a pure `parse` function from the page HTML to `ScrapedListing[]`
   (`src/listing.ts`; a missing fact is `null`, never 0), and a default export with the source. Import the repo's
   helpers by a relative path from the personal folder:

   ```ts
   // The source for <site>. Personal: it stays in this folder, never in the repo.
   import { read_in_browser } from "../../berlin-flat-autopilot/src/browser.ts";
   import { fetch_html } from "../../berlin-flat-autopilot/src/fetch-html.ts";
   import { parse_german_number, type ScrapedListing, type Source } from "../../berlin-flat-autopilot/src/listing.ts";
   import { settings } from "../../berlin-flat-autopilot/src/settings.ts";

   const URL = "<the search link the user gave>";

   export function parse(html: string, now = new Date()): ScrapedListing[] {
   	// Read each card: id, link, title, rent (warm or cold), size, rooms, address, postcode, dates, photos.
   }

   export default {
   	name: "<name>",
   	url: URL,
   	enabled: true,
   	// A plain request. For a page that needs the user's login, read it in the user's browser:
   	//   read: async () => parse(await read_in_browser(settings, URL, "<card selector>", (page) => page.content())),
   	read: async () => parse(await fetch_html(URL)),
   } satisfies Source;
   ```

   Use the repo's folder name in the paths. Each `.ts` file directly in `sources/` must default-export a source (or a
   list); put shared helpers in a subfolder. Only erasable TypeScript (no enums), as in `AGENTS.md`. An optional
   `check_ad(url)` tells whether an ad is still online (see the example).
4. **Test it read-only.** Run the parser on the saved file first (a short Node script in `<personal>/scratch/`).
   Then run `<pnpm> run try-source <name>`: one live load, it prints every ad it parsed and the share of missing
   facts. It saves nothing and sends nothing. Fix the parser until the numbers are right. "Found no listings": look
   at the page in the browser. When the site itself shows no results, the search is too narrow: ask the user to
   widen it (more rent, more districts) and paste the new link. Else the parser misses the cards: fix it.
5. **Check with the user.** Show up to 5 parsed ads next to the same ads on the page (title, rent, size, place, date).
   Ask the user to confirm, and wait for the answer: do not go on to the next site or to step 6 before it, even
   when the user said "continue" earlier. Fix what they find.
6. **Notes.** If anyone can post on the site (not only agencies or housing companies), add the name to
   `privateSites` in `config.json` (cheap flats there get a scam warning). Write a `sites.md` section: the source
   name, the search link, the inbox link, how the contact form works (look at one ad page, do not send), and the
   user's limits (for example "at most 5 first messages per scan"). A site the user wants but you cannot parse: write
   "Source in the radar: none: the agents read it" in its section; the scans then read it in the browser and add
   its ads to the radar themselves. Such a site needs the scans (step 8).
7. **Inbox reader (optional).** To let the scans find changed chats fast, write `<personal>/inbox/<name>.ts` like
   the `gmail` entry in `src/lane/inbox-diff.ts` (default-export `{ url, site, read, open }`). Without one, the
   workers read that inbox by hand.

## 6. The radar

1. **Browser.** Real sites: done in step 5 ("The browser first"). Demo mode needs none.
2. **Start** with `<pnpm> run radar:stop`, then `<pnpm> run radar:start`. The stop matters when a radar already
   runs (a setup that changes an older one): `radar:start` then only says "already running", and the old radar
   keeps the old `config.json`. `radar:start` starts the radar in the background (and the demo site in demo mode),
   so it keeps running after this chat. Logs: `<personal>/logs/radar.log`. Then `<pnpm> run radar:status`.
3. **Check.** Wait about a minute for the first run. Read `/api/state` (`curl -s -m 60 http://127.0.0.1:<port>/api/state`):
   each source must be `ok` with a count over 0, and there must be listings. (When every site of the user is
   "none: the agents read it", no source is on: an empty `/api/state` and the doctor's "No source is on" WARN are
   fine then. The first ads come with the first scan, step 8.) A source in `error`: read its message,
   fix it, then `radar:stop` and `radar:start` (the radar reads `config.json` and the sources only at start). Give the
   user the dashboard link, `http://127.0.0.1:<port>`, and tell them what an ideal flat is.
4. Run `<pnpm> run doctor`. No line may be FAIL now. Two WARN lines are normal: the browser in demo mode (the demo
   site needs no browser), and the sender CLI while the instant sender is off (step 7 checks it). Any other WARN
   (the dashboard, the demo site, no source on, except as in step 3): fix it first.
5. **Start at login (offer it).** The radar stops when the computer restarts. Ask if it should start by itself when
   the user logs in, and wait for the answer (do not leave it as an open point for the end). If yes, make it as
   `references/operations.md` says ("Start at login": a Task Scheduler task on Windows, a LaunchAgent on macOS).

## 7. The instant sender

Explain in two lines: when the radar finds a new ideal flat, it starts the chosen agent (`claude -p` or
`codex exec`), with all permissions and no questions, and it writes the first message from the template within
minutes. Ask: "Turn it on now?" Only on a clear yes:

1. Set `instantSender.enabled` to `true` (provider and model from round 5).
2. Run the doctor: the sender line must be OK (the CLI is installed as a native program, and the model fits the
   provider). The user must be signed in to that CLI.
3. `<pnpm> run radar:stop`, then `<pnpm> run radar:start`.
4. In demo mode, watch it once: after the next radar run (up to 15 minutes, or start one now with
   `curl -s -m 60 -X POST -H "Content-Type: application/json" -d "{}" http://127.0.0.1:<port>/api/run`; the API
   needs that JSON content type), read `<personal>/logs/sender.log` and the demo site's
   `<personal>/demo-site/messages.json`. Show the user the message it sent. Outside the sender's hours
   (`fromHour` to `toHour`, the computer's time) it starts no run: say so, and check it in those hours.

## 8. The scheduled scans

Skip this step when the user wants no scans, or when this chat has no T3 tools ("No T3 tools").

**Full access first.** A scan runs when nobody watches. A task runs in the access mode of the thread that makes it,
so a task made from an approval mode thread stops at its first command and waits for an OK that nobody gives. Read
`runtimeMode` in the result of `orchestrator_capabilities`. If it is not `full-access`, tell the user why in two
lines, and ask them to switch this chat to full access in T3 Code. Go on only after they did (read `runtimeMode`
again). There is no other way: a thread you start cannot have more access than this chat.

**One scan thread, in the repo folder.** A task that makes a new thread for each run starts it in a new git worktree
(a second copy of the repo, made from the public `main`). That copy has no personal folder, no packages, and the
public skill, and its commits stay on its own branch. So all scans run in one thread, "Flat scans", in the repo
folder itself: each task is bound to that thread, and each run starts there with a fresh session (no old context).
A task can only be bound to the thread that makes it, so a helper thread makes the tasks:

1. **Start the helper.** `t3_thread_launch` with `projectId` (the repo's project, step 3), `title` "Flat scans",
   `workspaceStrategy: { type: "root" }` (the repo folder, no worktree), `runtimeMode: "full-access"`, and
   `modelSelection` with the scan model: this chat's (`inheritedProviderInstanceId` and `inheritedModel` from
   `orchestrator_capabilities`), or the agent and model the user chose for scans in round 5. Pass both on purpose:
   a thread made in another project can take that project's defaults. Its `message`:

   ```text
   You make the scheduled flat scans of this project. Make one task per time with schedule_task: projectId
   <projectId>, bindToCurrentThread: true, freshSession: true, schedule { type: "fixed_time", timeOfDay: "<HH:MM>" },
   title "Flat scan <HH:MM>", and exactly the prompt between the lines below. Times: <times>. Then check them with
   list_scheduled_tasks (projectId <projectId>), and end with one line per task: its time and its scheduledTaskId.
   Do nothing else.
   ----
   <the scan prompt>
   ----
   ```

   The scan prompt is the one in `SKILL.md` ("Scheduled scan"), with `<repo>` replaced by the absolute repo path
   and `<lead agent thread id>` by this chat's thread id (`parentThreadId` in the result of
   `orchestrator_capabilities`).
2. **Check.** Wait for the helper (`t3_thread_wait`) and read its answer (`t3_thread_read`). Check the helper thread
   itself: `runtimeMode` `full-access`, the scan model, and no worktree (`worktreePath` empty). Then check the tasks
   yourself with `list_scheduled_tasks` (`projectId`). Each must have `boundThreadId` = the helper's thread id,
   `freshSession: true`, `enabled: true` with a `nextRunAt`, the right `timeOfDay`, and exactly the scan prompt with
   the right `<repo>` and lead thread id. Fix a wrong one with `schedule_task` and its `scheduledTaskId` (send the
   fix to the helper when the binding is wrong: only it can bind a task to its thread). If T3 refuses a task or
   keeps it disabled, tell the user what T3 said.
3. **Save `lead.json` now** (step 9.1), so the scans and a new chat find everything.
4. Offer to run one scan now (`run_scheduled_task_now`), so the user sees it work. In demo mode this is safe; with
   real sites it writes to real landlords, so only on a clear yes. It runs in the "Flat scans" thread: wait for it
   (`t3_thread_wait` on that thread; a scan takes 10 to 40 minutes), read its summary, and show the user what it did
   and any error. When no source is on (step 6.3), this scan brings the first ads to the dashboard.

## 9. Finish

1. **Save where things are** (step 8 did it when there are scans). Write `<personal>/lead.json` (with your file
   tool or Node), so a new or compacted chat
   finds them: `{ "repo": "<repo>", "projectId": "<T3 project id>", "leadThreadId": "<this chat's thread id>",
   "scanThreadId": "<the Flat scans thread id>", "scanTaskIds": ["<id>", ...] }` (empty values without T3 tools). "A new lead chat" in `SKILL.md` says how to move
   to another chat later.
2. End with a short summary for the user:
   - what runs: the radar (and the demo site), the instant sender on or off (agent and model), the scans (times);
   - the dashboard link;
   - how to stop each part: `<pnpm> run radar:stop` in `<repo>` (it also stops a running instant sender); the
     sender for good: `instantSender.enabled` false, then `radar:stop` and `radar:start`; the scans: pause them in
     T3 Code, or ask you. Never delete the "Flat scans" thread: T3 Code then deletes all its scan tasks;
   - what the user still must do (for example sign in to a site, connect a calendar in T3 Code).

From then on, you are the lead agent: follow "The lead agent" in `SKILL.md`. Read `SKILL.md` now if you have not.

## No T3 tools

Use this ending only after the search in "T3 tools" found none (for example, the chat runs in another app). Tell the
user plainly:

- **What runs without T3:** the radar and its dashboard (step 6), the demo site, and the instant sender (step 7).
  They are plain programs on this computer. The instant sender writes the first message to each new ideal flat.
- **What does not run:** the scheduled scans. Nobody reads the inboxes, answers replies or books calls on a timer.
- **What the user can do instead:** open a chat in this repo now and then (for example twice a day) and say "Run a
  scan: follow "Scheduled scan" in .agents/skills/flat-radar/SKILL.md". Without T3, that chat is also the lead agent
  (there is no thread to send news to, so the summary is the news). Or install T3 Code later and do step 8 then.

Then do step 9 (with empty T3 values in `lead.json`).

## Leave demo mode

When the user wants real sites, do these steps in this order. Demo mode allows made-up answers, and the agents must
never send those to a real landlord.

1. **Stop all sending.** Set `instantSender.enabled` to false. Pause every scan task: `schedule_task` with its
   `scheduledTaskId` (from `lead.json`, or `list_scheduled_tasks` with `projectId`) and `enabled: false`. If the
   "Flat scans" thread still runs a scan (`t3_thread_read` of `scanThreadId`), wait until it ends. Then
   `<pnpm> run radar:stop` (it also stops a running instant sender).
2. **Real answers.** Do rounds 2 to 5 of step 4 again (place, rules, profile, message template, form answers,
   agents), with real answers only. Show the user each saved file. Nothing made up may stay in `profile.md` or
   `message-template.md`.
3. **Clear the demo data.** Set `demoSite.enabled` to false. Delete the `demo-site` section from `sites.md`, the
   demo entries in `contacts.md` and `viewings.md` (the "(demo)" lines), `<personal>/logs/claims/`,
   `<personal>/logs/contact-skips.md`, `<personal>/data/` and `<personal>/demo-site/`.
4. **Real sites.** Do round 1 for real sites, step 5 "Real sites", and step 6.
5. **Turn sending on again** only after a clear yes from the user: the instant sender as step 7 says, and the scan
   tasks with `enabled: true`.
