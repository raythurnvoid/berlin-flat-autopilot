---
name: flat-radar
description: Run, check, fix and improve the Berlin flat autopilot (this repo) - the radar app that reads the rental sites the user added, the instant sender that writes to a new ideal flat within minutes, the scheduled scan that splits the sites over parallel workers, and the lead agent the user talks to. Holds what earlier agents learned about the browser setup (Playwriter, Chrome or Edge), inboxes, message style, scam checks and Berlin renting terms. Use for any work on this repo, to set it up for a user (references/setup.md), for a scheduled scan, for the instant sender, or when the user asks about flats, replies, calls or a contract.
---

# Berlin Flat Autopilot

The system has four parts:

- **The radar** (the app, no AI) reads the user's rental sites every 15 minutes (one source file per site in
  `<personal>/sources/`, loaded by `src/sources/load.ts`) and shows the flats on a dashboard at
  http://127.0.0.1:4477. An ad that meets every rule in `config.json` is **ideal**. 4477 is the default `port` in
  `config.json`: if you changed it, use your port in every command below. It runs in the background
  (`pnpm run radar:start`, `radar:stop`, `radar:status`).
- **The instant sender** is a short AI run (`claude -p` or `codex exec`, as the user chose) that the radar starts
  when it finds a new ideal flat. It writes the first message within minutes ("Instant send").
- **The scan agent** is a T3 Code scheduled task that runs "Scheduled scan" a few times a day. It splits the sites
  over parallel **workers** that send first messages, read every inbox and answer replies.
- **The lead agent** is the one T3 Code thread the user talks to. It tells the user what needs a decision and turns
  the user's decisions into rules ("The lead agent").

Every agent shares four things: the user's browser (Chrome or Edge with Playwriter, signed in to the user's
accounts), the **message log** (`data/messages.json`), the user's calendar, and these instructions (this skill).

Read `README.md` and `AGENTS.md` first.

**Commands.** The user may be on macOS or Windows. Run the commands below in bash or zsh; on Windows that means
Git Bash (from PowerShell, plain `bash` can be WSL or missing: call `& "C:\Program Files\Git\bin\bash.exe" -lc '...'`).
`pnpm` below means `vp env exec pnpm` when the `vp` command exists, else plain `pnpm`. Use `curl` for the radar's API
(in PowerShell it must be `curl.exe`) and short Node scripts for files.

**The personal folder.** Personal files live next to the repo, never inside it: the repo folder name plus
`-personal`, for example `~/berlin-flat-autopilot-personal` (macOS) or
`C:\Users\<name>\berlin-flat-autopilot-personal` (Windows) (`PERSONAL_DIR` in `src/settings.ts`). Below,
`<personal>` means that folder. It holds `config.json` (the search rules), `profile.md` (facts about the user that
agents may use), `message-template.md`, `sites.md` (the notes about each site the user uses: links, forms, limits),
`contacts.md` (phone numbers of flat contacts), `viewings.md` (booked calls), `data/` (`listings.json`,
`messages.json`, `images/`, `inbox-seen.json`), `logs/`
(`radar.log`, `sender.log`, `agent-scans.md` = the scan journal, `send-lock.txt`, `claims/`, `open-leads.md`),
`sources/` (the code that reads each site), `inbox/` (optional inbox readers), `accounts/`, `documents/`, and
`lead.json` (the repo path, the T3 project, the lead agent's thread, the scan thread and tasks, written at the end of
the setup). Never
commit anything from it. All site-specific code and notes live there, never in the repo: the repo names no real
site.

**Demo mode.** With `demoSite.enabled` in `config.json`, the built-in `example-site` source reads the demo site
(`src/demo-site.ts`), a fake rental site on this computer with fake landlords who answer. Its `sites.md` section says how
to read, send and answer there (plain HTTP, no browser). Treat it like any other site.

## What to read

Read only the file you need. Search it by keyword when it is long.

| File                                                   | Read it when you                                             |
| ------------------------------------------------------ | ------------------------------------------------------------ |
| [references/setup.md](references/setup.md)             | set up the autopilot for a user, or add a site               |
| `<personal>/config.json` and `src/settings.ts`         | need the user's rules (rent, size, distance, dates)          |
| [references/search.md](references/search.md)           | need to know what the user looks for and how ideal works     |
| `<personal>/sites.md`                                  | send, read an inbox, fix a source, or a site looks different |
| [references/browser.md](references/browser.md)         | use Playwriter, browser tabs or Gmail                        |
| [references/berlin.md](references/berlin.md)           | meet a German term or a Berlin renting rule                  |
| [references/operations.md](references/operations.md)   | start, stop, restart, read logs, run checks, or test code    |
| [references/honesty.md](references/honesty.md)         | read a reply, or check that a landlord or broker is honest   |
| `<personal>/profile.md`, `message-template.md`         | write a message or fill a form                               |

## Safety rules (every agent)

These hold for the lead agent, the scan agent, every worker and the instant sender.

- **Send nothing new that the user did not allow.** Agents write first messages only to ideal flats, answer replies,
  and send only facts from `profile.md` and `message-template.md`. Anything else goes to the user first.
- **Answer every human reply,** in the same run that reads it. Landlords pick the people who answer fast.
- **Never edit or delete a sent message** unless the user asks. The other side may have read it already, and a
  changed or missing message looks odd.
- **Never book two calls at the same time.** Keep at least 1 hour between calls, and check the calendar first.
- **Never cancel a booked call without the user,** and never delete its calendar event: a cancelled call is hard
  to get back. When a booked call breaks a rule, send nothing and ask the user.
- **After a video call, agents do not write to that contact** unless the user asks. The user knows the talk; an
  agent message can undo it.
- **Never pay, and never send an ID, a passport or money.** Only the user does that. Other documents follow
  "Documents".
- **Follow each site's terms.** Never solve a robot check, and never try to hide the bot from a site. When a site
  asks for a check, report it to the user.
- **Never type a password, and never make a new account.** An agent may press a "Continue with Google" button and
  pick the search's Gmail account (`gmailAccount`) that is already signed in in the browser. Any other login page (a
  password, its own robot check) goes to the user.
- **Close only the tabs you opened.** Never close the user's tabs or the radar's tabs.
- **No personal data in the repo.** Names, numbers, addresses, ids and messages stay in `<personal>`.

## Health check

Start every session and every scan with:

```bash
pnpm run health
```

It prints, per site: the last state, how many cards it found and kept, the share of kept flats with missing size,
rooms, post date, place or photos, the problems in the log of the last 24 hours, and the disk use of photos. A
number that is worse than before, or a source in `error`, is the first thing to look at.

When something about the setup looks wrong (the radar does not start, the browser or the sender CLI is missing),
run `pnpm run doctor`. It prints one line per check, with the fix for each failed one.

## Learn and save (do this in every session)

These instructions improve themselves. Every time you learn something, write it here and commit it.

**Every decision the user writes becomes a rule at once, without being asked.** A "too far", "too expensive", "not
furnished enough" or "a video call is a must" about one flat is a rule for all flats. A limit (rent, size, distance,
dates) goes into `<personal>/config.json` (read by `src/settings.ts`). A new kind of rule goes into `src/ideal.ts`
(with a test) or into these instructions. Tell the user in one line what changed. When the user gives no number,
pick one from their examples, say which, and ask once.

1. **Write it down while you work.** A learning is anything the next agent would otherwise find out again the hard
   way: a site changed its markup, a selector, a command that failed and its fix, a Berlin rule. Put each one in the
   right reference file as a short rule plus a short reason. If an old line is now wrong, fix or delete it. Do not
   keep two lines that disagree. A note about one site (its links, forms, page layout, limits) goes in
   `<personal>/sites.md`, not in the repo.
2. **No personal data.** Never write the user's or a contact's name, phone number, email, profile link or id, or
   the address of a real flat, into the repo. Tests use made-up addresses and ids (like `example-site:1234567890`).
   **In demo mode,** save only lessons about the tools and the code (a command, a selector, a bug). Never save a
   lesson about landlords, replies, scams or sites from the demo: its landlords are fake and follow a script, so
   what they do says nothing about real people.
3. **Check.** If code changed, run `pnpm run typecheck` and `pnpm run test`. Prove a fix by
   turning it off and seeing its test fail (`references/operations.md`).
4. **Commit.** Commit learnings in the user's own copy of the repo (their fork). Stage only the files you changed,
   by name, and never a file from `<personal>`. Write a short commit message. Push only to `origin`,
   never to the public repo (`AGENTS.md`). Restart the app if code under `src/` changed (`references/operations.md`).
5. **Unfinished work.** Write something to improve that you did not finish to `<personal>/logs/open-leads.md`: one
   item with its evidence (health numbers, log lines), the date and the status. Remove an item when it is done. Each
   scan reads this file in step 6, and the lead agent reads it when the user asks for news.

## The lead agent

The lead agent is the one T3 Code thread in this project that the user talks to. Scans and the instant sender
report to it; it is the only agent that speaks with the user about decisions.

- **Tell the user only what needs a decision.** A booked or offered call, a landlord who wants to go ahead
  (application, documents, contract, deposit), a fact only the user has, a strong new answer, a scam sign, a
  check or login only the user can do. Everything else the user can follow on the dashboard.
- **A flat that waits for a decision gets a card:** rooms and m², furnished or not, warm rent and what is extra,
  deposit, length of stay, Anmeldung (registering your address, see `references/berlin.md`), minutes by bike, what
  happened so far, the decision and your advice, then the radar link
  (`http://127.0.0.1:4477/#flats/<id>,<id>`) and the ad link.
- **News.** When the user asks for news, read the scan journal, the summaries of the scans since the last news
  (`t3_thread_read` of the "Flat scans" thread, `scanThreadId` in `lead.json`), the new message log entries, `viewings.md`, `logs/sender.log` and
  `logs/open-leads.md`. Tell first only what needs a decision, then the rest in one short line.
- **A stuck scan.** T3 queues each scan while the "Flat scans" thread is busy, so one stuck run blocks every later
  scan. When you read that thread and it says `running` with no update (`updatedAt`) for over 2 hours, stop the run
  with `t3_thread_interrupt` and tell the user in one line. Never delete the thread: T3 then deletes its scan tasks.
- **Before a call,** when the user asks: a short note with the flat's card, what the landlord said so far, the open
  questions, and the red flags from `references/honesty.md`.
- **Turn every decision into a rule** ("Learn and save"), so the user never has to say it twice.
- **Send the user's answers and documents only on the user's word.** When the user says what to answer, write it
  in the user's style ("Message style") on the right site, record it in the message log, and say where you sent it.
  A document that is not on the user's OK list goes out only when the user says so.
- **Read the whole chat before you suggest a reply.** A screenshot shows only the last messages, and the message log
  can miss what the user wrote by hand. Open the chat on the site and read all of it.
- **Check the contract before the user signs.** Read it fully and compare it with the chat and the ad: the names
  (landlord or main tenant) match the person the user met and the bank account; the rent, the extras, the deposit
  (at most 3 months' cold rent) and the dates match what was agreed; a sublet has the owner's written permission
  (Untermieterlaubnis); the landlord will give the Wohnungsgeberbestätigung (the form you need for the Anmeldung);
  the notice and end date; the furniture list. Name every odd clause in simple words. Use `references/berlin.md`
  and `references/honesty.md`. The user signs; the lead agent never does.
- **Never pay, never send an ID, a passport or money.** If a landlord asks for money before a viewing or before a
  signed contract, it is a scam sign (`references/honesty.md`).
- **Chats the user takes over.** When the user says "I will write" for a contact, or a video call with them took
  place, mark the contact "THE USER WRITES HERE" in `contacts.md`. Agents then only read and record that chat, on
  every site, and report new replies.
- **Call notes.** If the user records a call, they save the transcript as a text file and give the lead agent its
  path. Read it, save the facts in `viewings.md`, and update the flat's card.
- **Voice messages.** Agents cannot hear them. Tell the user, who listens and says what was said (or uses a
  transcription tool if they have one).
- **The calendar.** Use the user's calendar through the calendar tool the user connected in T3 Code (for example a
  Google Calendar connector). Without one, `viewings.md` is the calendar and the lead agent tells the user about
  each new call.
- **Times.** If the user lives in another time zone, write the user's time first and Berlin time in
  brackets: "12:30 your time (13:30 Berlin)". Landlords, `viewings.md` and the messages use Berlin time.
- **Where things are.** `<personal>/lead.json` holds `repo` (the repo path), `projectId` (the T3 project),
  `leadThreadId` (this chat), `scanThreadId` (the "Flat scans" thread) and `scanTaskIds` (the scan tasks). A new or
  compacted chat reads it first. Pass its `projectId` to every T3 call that takes one (`list_scheduled_tasks`,
  `t3_thread_list`, `schedule_task`): a chat in another project gets that project's tasks and threads otherwise.
- **A new lead chat.** The scans send news to the thread id written in each task's prompt. When the user moves to a
  new chat (the old one got too long, or was deleted), make the new chat the lead agent. It must be in full access
  (`runtimeMode` in `orchestrator_capabilities`), or it cannot change the tasks: ask the user to switch it first.
  Read `lead.json`, get the new chat's thread id (`parentThreadId` from `orchestrator_capabilities`), then for each
  task in `list_scheduled_tasks` (`projectId`) call `schedule_task` with only its `scheduledTaskId` and the same
  prompt with the new thread id. Change nothing else: never pass `bindToCurrentThread` or `freshSession`, or the task
  leaves the "Flat scans" thread. Check with `list_scheduled_tasks`, then write the new id into `lead.json`.
- **Update the repo** (when the user asks, README "Update"). Pause the scan tasks (`schedule_task`, `enabled:
  false`) and wait until no scan runs. In `<repo>`: `git pull --no-rebase upstream main` (or the user's own remote;
  keep both sides in a conflict), `<pnpm> install`, `<pnpm> run doctor`, `<pnpm> run radar:stop`, `<pnpm> run radar:start`. Compare the
  scan prompt in "Scheduled scan" with the tasks' prompt: when it changed, give each task the new prompt (with this
  repo's path and the lead thread id), as "A new lead chat" does. Then turn the tasks on again.

## Scheduled scan

**Set it up once** (setup step 8, `references/setup.md`). T3 Code scheduled tasks run the prompt below. A few fixed
times a day are enough, for example 09:00, 13:00, 18:00 and 22:00; run it every hour if speed matters more than
tokens. Use fixed-time tasks, not an interval, when you want quiet hours. All scans run in one helper thread, "Flat
scans", in the repo folder: a thread started with `t3_thread_launch` and `workspaceStrategy: { type: "root" }` makes
every task with `bindToCurrentThread: true` and `freshSession: true`. Never make a scan task with
`bindToCurrentThread: false`: T3 then starts each run in a new git worktree from a remote's `main` (in a fresh
clone, the public repo's), with no personal folder, no packages and the public skill. `schedule_task` copies the
model and the access mode of the thread that
makes the task, so the helper runs on the model you want for scans, in full access (`runtimeMode` `full-access` in
`orchestrator_capabilities`): a scan runs when nobody watches, and a scan that asks for approval waits forever.
Replace `<repo>` in the prompt with the absolute repo path and `<lead agent thread id>` with the lead agent's thread
id. To move a scan time, change the existing task's `timeOfDay`; do not delete and create it. After a change of the
computer's time zone, a task can keep the old zone until it runs once: set another minute, then the right one.

The prompt for each task:

```text
Scan for flats. Work only in the berlin-flat-autopilot repo at <repo>: run every command there, never in another
copy of the repo (a git worktree has no personal folder). Read the flat-radar skill at
<repo>/.agents/skills/flat-radar/SKILL.md and follow its "Scheduled scan" section step by step. Start with step 0: if
another scan thread is still running, stop at once. Otherwise you are the scan agent: start the scan, run the
health check, read the log since the last journal line, review the ideal flats, then run steps 4 and 5 in
parallel workers, exactly as "Workers" says (on the model this task runs on).
Time is never an issue: be thorough, write to every ideal flat, read every inbox. When the workers are back, merge
their reports, look into anything new, fix small things with a test, write every learning into the instructions,
commit only if something is new (push only to `origin`, never to the public repo), append one line with the scan's
START time to the scan journal, send urgent news to the lead agent's thread <lead agent thread id>, and end with a
short summary. Never solve a robot check. Close the tabs you opened (keep one only if it waits for the user), and
never close tabs you did not open.
```

Between scans, the radar's own timer runs every 15 minutes, so read all log lines since the last journal line,
not only those of your own run. The steps:

0. **Stop if a scan is still running.** In the "Flat scans" thread, T3 queues a run while the thread is busy, so two
   scans there never overlap. Still look for a scan in another thread of this project (an older scan thread, or a
   scan the user started by hand) that is `running` or `starting` (`t3_thread_list` with `projectId` and
   `statuses`). Only a thread that runs a scan counts: never your own thread, the lead agent's (`leadThreadId` in
   `lead.json`, busy whenever the user talks to it), or a thread that does other work. If there is one, stop at once
   with one short line. A thread that says `running` but has had no update (`updatedAt`) for over 2 hours is dead:
   it does not count; name it in the summary. An old thread that the app resumed with "Continue where you left off"
   (after a usage limit) is not a scan in progress: it ends within a minute.
   **Models.** Run on the model the task was made with. Workers use the same model, never a more expensive one: a
   scan with 6 workers uses many tokens.
1. **Scan.** Do step 2's app-age check first (a restart kills a run). If `/api/state` already says `running` (the
   radar's own timer), wait for that run: it counts as the scan. Otherwise start one and wait. A run takes about 2
   to 7 minutes (ad checks make it longer); poll for up to 10 minutes before you suspect a hang.

   ```bash
   curl -s -m 60 -X POST -H "Content-Type: application/json" -d "{}" http://127.0.0.1:4477/api/run
   # Then poll every ~15 s until "running" is false:
   curl -s -m 60 http://127.0.0.1:4477/api/state | node -p "JSON.parse(require('fs').readFileSync(0, 'utf8')).running"
   ```

   If the server does not answer three times in a row, the app is down: restart it (`references/operations.md`)
   and try once more. A run that fails at once on a short file lock (`EPERM ... rename`) needs only a second
   `POST /api/run` 20 s later, not a restart.
   **Use the wait.** While the run goes on, do the rest of step 2 and the scan agent's prep in "Workers" (send lock,
   stale Playwriter sessions, run folder, `lane-brief.md`). Step 3 and the send lists need the run's results.
   **Sites with no source.** Some sites in `<personal>/sites.md` have no source in the radar: their workers read the
   new offers there, as the notes say ("Workers"). Add each real flat offer and each WG room offer
   (`kind: "room"`) with `POST /api/listings` (fields: `src/server.ts`, `ListingBody`; the source name is the site's
   name in `sites.md`). The radar's rules then mark it ideal or not. Ideal offers get a message like any other flat;
   many posts leave out the rent, size or street, and the message asks. Stay within the limits in `sites.md`; the
   rest wait for the next scan.
2. **Look.** Compare the start time of the app (the node process that owns port 4477) with the time of the last
   commit that changed `src/`. If the app is older, restart it first (`references/operations.md`): old code means
   old rules and wrong `idealMisses`. Run the health check. Read the lines of `<personal>/logs/radar.log` since the
   last journal line and the last lines of the scan journal (`<personal>/logs/agent-scans.md`). In a git worktree,
   run `health` from the main checkout (`git worktree list` shows it).
3. **Review ideal flats.** In `/api/state`, ideal flats have `idealMisses: []` and status `new` (rules:
   `config.json` and `references/search.md`). Filter with Node, not PowerShell (`ConvertFrom-Json` turns an empty
   array into nothing, so a PowerShell filter finds 0 ideal flats):
   `curl -s -m 60 http://127.0.0.1:4477/api/state | node -e "const s = JSON.parse(require('fs').readFileSync(0, 'utf8')); for (const l of s.listings) if (l.idealMisses.length === 0 && l.status === 'new') console.log(l.id, l.title)"`.
   - **Floor.** For each ideal flat whose `floor` is `null`, read its `description` and look at its photos
     (`<personal>/data/images/<id with ":" as "_">/`). `ground`: a photo shows the window at street level, or the
     text says Erdgeschoss, EG, Hochparterre or Souterrain. `upper`: a view from above the street (rooftops, tree
     tops), or the text names an upper floor. `unclear`: no photo shows the outside. Do not guess.

     ```bash
     curl -s -m 60 -X POST -H "Content-Type: application/json" -d '{"floor":"upper"}' "http://127.0.0.1:4477/api/listings/$id/floor"
     ```

   - **Warm rent.** The radar reads many card prices as cold rent and adds about 3 €/m² (`rentWarmEstimated: true`,
     shown as "~"), but many private ads give the warm or all-in price. Read the `description` (and later the
     replies) and find the warm price: the rent with heating and service costs. The limits in `config.json` check
     only this number. Small extras (electricity, internet) do not count toward the limit: name them for the user,
     and do not add estimates for them. When the text gives the warm price, save it; when it gives only a cold
     price, leave it and ask. Do the same in steps 4 and 5 whenever a reply shows another warm rent.

     ```bash
     curl -s -m 60 -X POST -H "Content-Type: application/json" -d '{"rentWarm":900}' "http://127.0.0.1:4477/api/listings/$id/rent"
     ```

   - **Skip from the stored data first.** Look at the first photos and the stored description of every new ideal
     flat before a worker gets it. Skip and hide (step 4) the clear cases with no page load: an empty or bare flat
     when the user needs furniture, a housing company or bare-shell flat, a templated scam, an age limit in the
     title, a known scam family. This saves page loads.
   - **The same flat twice.** Match every new ideal flat with the store by street and size (within 1 m²) and by
     poster. A flat we already wrote to on another site gets a skip line, not a second message. An ad you cannot open
     can be on another site under another name (for example as a "room"): search before you leave it.
   - **Booked calls.** Every run, check each booked call in `viewings.md` against `config.json` and the "Read the ad
     first" rules (step 4): a reply or a rule change can break a rule after the booking. A call that now breaks a rule
     goes first in the summary and to the lead agent. Never cancel it.
   - Note any ideal flat that looks like a swap or a scam the rules missed, and fix the rule (step 7).
4. **Write to ideal flats.** The workers do this step ("Workers"). Personal files: the template and form answers in
   `message-template.md`, the facts in `profile.md`, sent messages in `data/messages.json` (schema:
   `src/messages.ts`), skipped flats in `logs/contact-skips.md`.
   Skip all sending while `logs/send-lock.txt` is less than 3 hours old and not yours: another agent is sending a
   batch, and two senders could write to the same flat ("Workers" says how to take and clear the lock). Also send
   nothing while another thread answers the flat chats right now (look at `t3_thread_list` with `allProjects` and
   `statuses` `running`, and read its last messages): then workers only read and record. **For a worker,** a lock
   with "scan workers" from its own scan counts as its own, and the scan agent already did the thread check: skip
   both checks (the scan's own threads are not "another thread"). Right before the first send, read
   `message-template.md` and these instructions again: other agents may have changed them during the scan.
   - **Who.** All ideal flats and WG rooms with status `new` or `saved`, with no limit per run: short lets and
     fixed-term flats first (the longest stay first), then other flats, then WG rooms (rooms up to 25 min on foot
     first, then the cheapest), then the newest. `src/sender.ts` sorts the same way. Skip a flat that has a `sent`
     message, a skip line, or is the same flat as one we wrote to on another site.
   - **Read the ad first.** Open the ad page and read all of it, unless the stored text and photos already settle it.
     Never ask what the ad already answers (rent, furniture, dates, Anmeldung): landlords notice and stop answering.
     When the radar's `description` is empty or shorter than the ad, save the full ad text before you send, in
     `<personal>/data/ad-texts/<id with ":" as "_">.md`, so the reply readers have it. Do not write, and add a line
     `- <id>: <reason> (<date>)` to `contact-skips.md`, when the ad:
     - needs a WBS (a social housing permit) or forbids the Anmeldung;
     - cannot start by `ideal.moveInLatest`, or ends before the stay `config.json` asks for, or says the tenant must
       start before `ideal.moveInEarliest` ("ab sofort", "ASAP", "we can't wait"). A place free a little earlier
       with no such words: write, and make "can I start on <date>?" the first question;
     - is a "wanted" ad, a promo, a swap, a commuter room (Pendlerzimmer, weekdays only), or rules out the user's
       household (a flag in `ideal.householdBlocks` in `config.json`, for example "women only");
     - asks for strange payments: paying for renovation, buying furniture or a kitchen (Ablöse), a deposit above 3
       months' cold rent;
     - is gone (deleted, deactivated, "Reserviert", application phase closed);
     - shows a scam sign: sale-ad text, AI or staged photos, owner abroad, money or documents before a viewing,
       contact only by a chat app, phone or email outside the site (`references/honesty.md`).
     A WG ad that asks a test question (a keyword, "your favorite film", something about you) needs facts only the
     user has: do not write; give it to the lead agent.
   - **Furnished.** When the user needs a furnished place (`profile.md`, `references/search.md`), a flat or room
     needs at least a bed and a kitchen. Judge it yourself from the text and the photos, with no fixed word list.
     Clearly unfurnished (empty rooms, "unmöbliert", a housing company or a new building): skip it. Partly furnished
     or unclear (no bed in any photo): write, and ask what furniture stays and for photos of the bedroom. Find this
     out before you bring a flat to the user. A flat we already wrote to that turns out unfurnished: stop answering
     (send no decline), hide it, add a skip line, and tell the lead agent.
   - **Hide skipped flats.** Right after you add a skip line, set the flat's status to `hidden`, so it leaves the
     dashboard list. Hide only flats with a skip line: a flat you skip "for now" (a login or check only the user can
     do) stays as it is.
   - **Check before you send.** Right before each send, check the flat once more: `idealMisses` in `/api/state` is
     still empty, the dates, the warm price, the distance, furnished, not "Reserviert", no Ablöse, no SCHUFA (German
     credit record) asked before a viewing when the user has none, not written to on another site, and do what the
     ad asks the applicant to write (a keyword, a short intro). A flat that fails: do not send; skip it as above. A
     rent a little over the limit is the one exception: you may write and ask for the exact total, and report it.
   - **Message.** Follow "Message style". Pick the template version for the advertiser (private person or company)
     and the ad's language (when the user does not write that language: German if they write it, else English),
     and fill it: the contact's name if the ad shows one, rooms, street. Ask for every fact
     the ad leaves out (the template's question line): warm rent, size, street, floor, move-in date, length of stay.
     Write and ask rather than skip a flat for a missing fact. **WG rooms and short WG sublets:** the first question
     is whether the Anmeldung is possible; send no documents and book no call before a written yes, because most
     short sublets do not allow it.
   - **Send** through the site's own contact form in the user's browser profile with Playwriter (`browser.md`), unless
     the site's notes say otherwise (the demo site takes plain HTTP requests). First
     list the open tabs (`context.pages()` URLs): the page you need (a login, an ad) is often already open; use it as
     it is. Form notes per site are in `<personal>/sites.md`. Check the success page before any retry, so a flat
     never gets two messages. A robot check, a login page, or a form that needs an upload or a new account: skip the
     flat for now and report it.
   - **Record** each sent message at once with `lane.sh lane-record <file>` (workers) or
     `pnpm run record-messages <file>` (never by hand; fields `listingId`, `direction: "sent"`, `site`,
     `from`, `to`, `text`, `at`). `lane-record` also marks the flat `contacted`; after `record-messages`, do it
     yourself:

     ```bash
     curl -s -m 60 -X POST -H "Content-Type: application/json" -d '{"status":"contacted"}' "http://127.0.0.1:4477/api/listings/$id/status"
     ```

     A listing id (`<source>:<id>`) uses only letters, digits, `_`, `-` and one `:`, so it needs no escaping in the
     URL.

5. **Read replies.** The workers do this step, every run, also while `send-lock.txt` exists. Answer every reply in
   the same scan that reads it. Look in the user's browser profile. Call Playwriter only through the toolkit in `src/lane/` or
   `node <repo>/node_modules/playwriter/bin.js`, the same version as the app; `pnpx playwriter` can hang and drop the
   sessions (`browser.md`).
   - **Waiting contacts first.** Before the inboxes, list every call in `viewings.md` that is not cancelled and still
     waits for an OK, and every chat where we asked a question in the last 3 days. Open each of these chats directly
     and read its last message: a reply can sit in an old email thread or a chat the list does not show. A call due
     within 3 hours that still has no OK: send one short follow-up ("passt es heute um 18 Uhr per Videocall?") and
     report it.
   - **Open only the chats that changed.** For every inbox with a reader (Gmail in `src/lane/inbox-diff.ts`, and the
     site readers the user added in `<personal>/inbox/`), read the list with
     `bash <repo>/src/lane/lane.sh inbox-diff <site> --waiting "<name>;<name>"`. It compares each row
     with `data/inbox-seen.json` and the message log, and prints the chats to open: row changed, last message not
     recorded, on the waiting list, or a 24 h follow-up due. Once a day per site it does a full pass and prints every
     chat: then open every flat chat. Open and read the printed chats, then run `inbox-diff <site> --save`. A chat it
     does not print counts as read. `--waiting` matches a part of the row name, so give the name the ROW shows
     (sometimes "Privat", "Herr <surname>" or the site's name) and full names: a short name can match another chat.
     Gmail: open only the flat mails it prints, then set them unread with `lane.sh mail-unread <thread id>`, one
     thread per call (`browser.md`, Gmail). If a reader finds no rows, read the list by hand and report it.
   - **The inboxes.** The inbox link of each site is in `<personal>/sites.md`, with its notes. Some inboxes mark a
     chat read when you open it: mark it unread again, so the user still sees it. An inbox can also hold the user's
     private chats: read only flat chats, and never click a fixed x/y position.
   - **Email.** Some sites and landlords answer by email to the address in `profile.md`. Read only the
     search's Gmail account, `https://mail.google.com/mail/u/<gmailAccount>/` (`gmailAccount` in `config.json`); never
     another account. This may be the user's everyday address: open, archive or mark only flat mails, and leave every
     other mail as it is. Mark a flat mail unread again after you read it. **Find new mails by time, not by subject
     or unread state:** a provider's new reply often lands in an old thread, and handled mails stay unread. Open
     every flat thread newer than the last journal line, read every message in it, and record the ones missing from
     the message log. A reply that sits only in a site's notification mail belongs to that site's worker: hand it on.
     **Keep this inbox clean:** archive (never delete) site newsletters, search alerts, "we got your request" mails
     you dealt with, login codes older than a day, and the threads of flats that are over (a rejection, a flat set
     `hidden`). Keep every human reply, viewing invitation, and anything the user must do. When unsure, keep it.
   - **Record** each new reply with `lane-record` or `record-messages` and `direction: "received"` (same `listingId`,
     the sender as `from`, the full text, the time of the reply as `at`). Record every flat chat, also the user's own
     messages and chats with no radar listing. Skip a message that is already there: look for the same listing and
     text first, because a site that shows only "vor 1 Tag" gives no exact time, and a guessed time makes a duplicate.
   - **Answer.** Read the whole chat first. Skip it when our message is the last one, unless it is a good lead where
     they answered once and our last message is 24 hours old or more: then send one short follow-up that repeats the
     open question. One ping per 24 hours at most; after two pings with no answer, stop and report it. Check each
     reply with `references/honesty.md`: on a red flag, ask its honesty questions and add what you learn to its
     "Learned" list. Otherwise answer **every** question and request in their message (also those inside a pasted ad
     text), with facts from `profile.md` and `message-template.md` only. A fact you do not have: leave that part out
     and give it to the lead agent. Do not ask who the landlord is, who signs, or who the main tenant is unless
     `honesty.md` shows a red flag: people rarely ask this.
   - **Before you answer a flat we wrote to under older rules,** check its `idealMisses`. If a hard rule now fails,
     answer their question, propose no call, and report it.
   - **Move with them.** When they ask to move to email, write there too and ask for the facts we still miss
     (except the "Off the site" red flag in `references/honesty.md`: a first answer that only says "write to my
     email", with no facts). When
     they ask to move to a phone or a chat app, give the phone number from `profile.md` and tell the lead agent: the
     user takes that chat.
   - **Viewings.** Follow "Viewings" in `profile.md`. While the user is not in Berlin, ask for a video
     viewing, decline in-person times politely, and say when the user arrives. **A live video call is a must before
     the user commits:** a recorded video or photos are not enough (scammers send those). An ad with no photos of the
     bedroom: ask for photos or a short video call. Use the call app `profile.md` names ("Viewings"); never list several apps.
   - **Booking a call.** Accept the time the landlord offers, or offer one (the next days, 09:00 to 21:00 Berlin).
     Before you accept or offer, read `viewings.md` and the user's calendar for that day, and keep at least 1 hour
     from every call and meeting. Right after you send, add the call to `viewings.md` (also when it waits for their
     OK) and to the calendar: 1 hour, `timeZone` "Europe/Berlin" (give the start and end with the Berlin offset,
     like `2027-02-10T18:00:00+01:00`: a plain local time is read in the computer's time zone), a 15-minute reminder, the
     title "Flat call: <who> – <street>, <warm rent>" (add "(not confirmed)" until they say OK), and a description
     with the site, the flat facts, the questions to ask and the radar link. Search the calendar for the listing id
     first, so a call never gets two events. Add no guests, so nobody gets an email. A moved call: update the event.
     Report each booked call first in your summary. When several landlords offer the same hour, accept one (short
     lets first) and offer other days to the rest; keep each `viewings.md` line at its real state. A landlord can
     still confirm the old hour after our new offer: report that clash to the lead agent, never double-book.
   - **Saying no.** Never agree to a deposit amount or a payment in a chat: say "we can talk about the deposit after
     the call". A flat with no booked call that breaks a hard rule (start date, Anmeldung, WBS, scam) gets one short
     polite no. When we already showed interest (asked for a video, got photos), the no must fit the chat: thank them
     for what they sent, give the real reason as a soft thought ("Ich denke inzwischen, dass ich … brauche" / "I'm
     thinking that I need …"), and end with "I'll let you know if I change my mind" ("Falls ich es mir anders
     überlege, melde ich mich!"), not a good-luck wish. Use their form of address (Sie or du). Never invent a reason.
     A rent over the limit never ends a talk: the price is often negotiable, so keep talking and report it. A flat
     with a booked call that breaks a rule: send nothing, keep the call, and report it first.
   - **Urgent news** (a booked call, a call due soon, a landlord who wants to go ahead, a scam sign): workers put it
     first in their job report, and the instant sender first in its end lines. Only the scan agent sends it to the
     lead agent's thread, as soon as it has it: send the lines with the T3 tool `t3_thread_send` (load it with
     ToolSearch first), `mode: "queue"`. No T3 tool: the summary is enough.
6. **Goal check.** Measure the system against the goal ("The goal and how to measure it"), every run. Pick the
   measure furthest from its target, find the cause (often one of the agents' own rules), and fix it (step 7) or
   report it. Read `logs/sender.log` since the last journal line: check that each flat the instant sender wrote to is
   in the message log, and save what it learned into the instructions. Read `logs/open-leads.md` ("Learn and save",
   step 5) and work on an open item when you can. Look into anything new or odd: a source in error, a share
   of missing data that went up, a new kind of ad, a word on cards the radar does not flag, a card the parser read
   wrong. Look at the real page before you change a parser.
7. **Fix small things** with a test, as in "Learn and save". Write bigger ideas and unfinished work to
   `logs/open-leads.md`.
8. **Save.** Write learnings into the instructions and commit, as in "Learn and save". If nothing is new, do not
   commit.
9. **Journal.** Append one line to the scan journal. `<ISO time>` is the time the scan STARTED (when step 0 passed),
   not the end time: the next scan reads it to know which log lines are new. Write how long the scan took:
   `- <ISO time>: <minutes>, <sources ok/error>, <new flats>, <messages sent, skipped, replies>, goal: <speed, missed, waste, stale>, <what you learned or "nothing new">`.
10. **Summary.** The scan's thread is a notification for the user. The FIRST line is either `For you:` and the items,
    or `Nothing for you.` An item is only something NEW since the last journal line that needs the user (see "The
    lead agent"): one line each, with who, which flat (street, rent, link), what they want, and what the user should
    do; a flat that waits for a decision gets a card. Add one dashboard link for the flats you name:
    `http://127.0.0.1:4477/#flats/<id>,<id>`. Do not repeat items from earlier scans. Then, shorter: replies you
    answered, flats you wrote to, and skips.

**Rules for scheduled scans:**

- **Tabs (also for the instant sender).** Before you open a page, list `context.pages()` URLs and reuse an open tab
  of that site; open a new tab only when the site has none. Before you end, close every tab you opened, except one
  that waits for the user (say so in the summary). Leave the radar's tabs (the "flats" group) alone.
- **A source in error.** Read its message in `/api/state` first. When a site asks for a check or a login, stop work
  on that site, skip its flats for now, and report it. Do not keep the scan open to wait; the next scan does that
  site.
- Another agent may be working in the repo. If `git status` shows changes you did not make, leave them alone.
- **Time is never an issue.** Be thorough: read every page, chat and group the steps name. Never skip or shorten a
  step to end sooner. Only the limits in `sites.md` and the pages only the user can pass limit how much you open. A
  chat that `inbox-diff` does not print was read by an earlier scan: it counts as read.
- **Polling.** Poll in the foreground: a `for` loop with `sleep 15` and a `break`, under 5 minutes per call. A
  background wait tool can return at once for an `until` loop.

## Workers (parallel lanes)

The scan agent does steps 0 to 3 and 6 to 10 itself, and runs steps 4 and 5 as **workers** (called lanes in the
code and the commands): parallel agents that each do a fixed list of jobs, one site per job. Each job has a name
(the lane name in the tools): the site's section name in `<personal>/sites.md`, or `mail` for Gmail.

**The scan agent, after step 3:**

1. **The send lock.** Do the checks at the top of step 4 (another thread answering the chats, read the template
   again). Then take the lock with one command that creates the file only when it does not exist yet (`wx`) and
   writes your text in the same step:

   ```bash
   node -e "require('fs').writeFileSync(process.argv[1], process.argv[2], { flag: 'wx' })" "<personal>/logs/send-lock.txt" "scan workers $(date -u +%Y-%m-%dT%H:%MZ)"
   ```

   When it fails with `EEXIST`, the file is someone else's: never write to it (the instant sender deletes only a
   lock with its own text). Find the owner:
   - the instant sender (text "instant sender", a "start" line in `sender.log`): poll every 15 s until the file is
     gone (it takes a few minutes); when `sender.log` shows the sender already ended, delete the lock and say so;
   - a scan thread that `failed` or was `interrupted`, and whose run folder has had no new file for an hour: delete
     the lock and that scan's Playwriter sessions, and say so;
   - an agent that is really sending: start the workers **read-only** (they read and record, and send nothing).
   Only the scan agent writes and deletes this lock.
2. **The run folder and the brief.** Make `<personal>/scans/scan-<YYYY-MM-DD-HHmm>/`. Build the send list as step 4's
   "Who" says, drop flats that are the same flat on two sites (keep one), drop flats whose `sendStartedAt` is under
   45 minutes old (the instant sender has them), and give each flat to the job of its site. A call in
   `viewings.md` whose time has passed and that is not cancelled counts as done: mark that contact "THE USER WRITES
   HERE" in `contacts.md` first ("Chats the user takes over"), and tell the lead agent. List, per site, the
   waiting contacts of step 5 and the contacts marked "THE USER WRITES HERE". Write it all into one file,
   `lane-brief.md` in the run folder: the paths, the real UTC time, the site states, the hard rules from
   `config.json`, the send lists, the waiting contacts, and the report format. Copy the last scan's brief and update
   it; the worker prompts then only name their jobs.
3. **Stale sessions.** Run `node node_modules/playwriter/bin.js session list` and `session delete <id>` for every session whose folder is a
   scan run folder of an earlier scan. Keep other projects' sessions and the radar's own. Many stale sessions make
   new ones fail to connect for half an hour.
4. **Start up to 6 workers, all in one message,** so they run in parallel. More tabs fighting for the front of one
   browser window are too many. Make one job per site in `<personal>/sites.md`, plus a `mail` job for Gmail (not in
   demo mode: the demo site has no email, and demo scans never open Gmail), and spread
   the jobs over the workers so each worker has about the same work. Each worker runs its jobs **one after the
   other**. Write the split into `lane-brief.md`, so the next scan can reuse it.

   Each site has only one job, so no site gets more load than one agent gives it. Start the workers with
   the harness's subagent tool, one call per worker, on the same model as the scan: in Claude Code the Agent tool
   (`subagent_type: "general-purpose"`, `run_in_background: false`), in Codex `spawn_agent`, then wait for all. Each
   worker prompt names: its jobs in order, the run folder and `lane-brief.md`, and: "For each job, read SKILL.md
   (steps 4 and 5, Message style, Documents, Safety rules, Rules for scheduled scans, Workers) and the parts of
   `<personal>/sites.md` and `references/browser.md` for that site. Do only your jobs, in order. When a job is done,
   close its tab and session, then start the next. Do not run the other steps, start agents, edit the instructions,
   commit or write the journal. End with all your job reports as text."
5. **When all workers are back:**
   - A job that failed or sent no report runs once more; if it fails again, report it. For a worker that died
     mid-way: check each chat for our text before sending again (it may have sent and not recorded), read
     `contact-skips.md` before answering any chat, and run its jobs as separate parallel agents.
   - Save the reports in the run folder (a worker's own write tool may refuse it).
   - Check that every message in the reports is in the message log (record the missing ones), and that no flat with
     a sent message is still `new`.
   - Check the app's start time and `/api/state`: the app can crash and restart while the workers run.
   - **Round 2.** Read `/api/state` for ideal `new` flats with no claim (first seen while your lock stood, so the
     instant sender could not take them), and for a source that was in `error` at the start and is `ok` now. Run a
     short round 2 for them.
   - Delete `send-lock.txt`, and delete your workers' Playwriter sessions.
   - Then do steps 6 to 10 with the reports: write their learnings into the instructions, and their items into the
     summary (once, also when several reports name the same item).

**Jobs:**

| Job         | Work |
| ----------- | ---- |
| `<site>`    | send to its flats (step 4); for a site with no source, read its new offers and add them first (step 1); read and answer its inbox (step 5); follow its notes and limits in `sites.md` |
| `mail`      | Gmail: replies by email, answer them, keep the inbox clean (step 5 "Email") |

**Rules for every worker:**

- **Hard rules.** Check the rules of `config.json` and step 4 ("Read the ad first") before every send, every answer
  and every booking. A start after `ideal.moveInLatest` rules the flat out, also when a landlord replies or offers a
  call: one short polite no, and book nothing. Write only to a flat that fits the rules; never because an earlier
  worker wrote to a similar flat. A near miss goes into your report.
- **A booked call is the user's.** Never cancel it, never write the landlord about it, never delete its calendar
  event. When it breaks a rule, put it first in your report. When you decline a flat, report any call booked for it.
  A call that took place (a call row in a chat, or a past call in `viewings.md`): report it and
  send that contact nothing more; the scan agent marks the contact "THE USER WRITES HERE".
- **No scan agent work.** Never write or delete `send-lock.txt`. Run no `git` command that changes anything.
- **Files stay in your folder.** Use absolute paths into the run folder for every scratch file, never the repo
  folder (the shell's current folder).
- **Claim before you send,** and before you store an offer you found yourself. Create
  `<personal>/logs/claims/<listing id with ":" as "_">` with your job and the time in it, with the same `wx` command
  as the send lock ("The scan agent, after step 3"). If it fails with `EEXIST`, another sender has the flat: do not
  send. A job that runs a second time and
  finds its own claim first checks the site's sent messages. Claims stay; they show who wrote when.
- **The toolkit.** Use the tools in `src/lane/`; do not write your own Playwriter wrapper, inbox reader or feed
  collector. (The demo site needs no browser: use its `sites.md` section, plain `curl`.) Run them in bash from
  your job folder as `bash <repo>/src/lane/lane.sh <tool> ...` (on Windows in Git
  Bash; from PowerShell, plain `bash` can be WSL or missing: call
  `& "C:\Program Files\Git\bin\bash.exe" <repo>/src/lane/lane.sh <tool> ...`).
  - `pw new <job>` (own session, tab group `scan-<job>`; it needs `browserId` in `config.json`), `pw tab <url>` (open
    or reuse your own tab), `pw run <file.js> [name=value ...]` or `pw eval '<code>'` (page code; both first bring
    your tab to the front), `pw end` (close your tab and delete your session);
  - `inbox-diff <site> [--waiting "a;b"]` and `inbox-diff <site> --save` (step 5; `gmail`, plus the site readers
    the user added in `<personal>/inbox/<site>.ts`);
  - `lane-record <file>` (record messages from a JSON array file; marks sent flats `contacted`);
  - `mail-unread <thread id> [--dry]` (set a Gmail thread unread again; ids from `inbox-diff gmail`). Give one
    thread id per call: the tool takes several, but ticking several rows at once failed (`browser.md`, Gmail).
  Each file's first lines say how to use it. A tool that fails or misses something: do that part by hand and report
  it.
- **Own folder, session and tab.** Each job works in its own folder, `<run folder>/<job>/`: the tools keep the
  session id and their files there. Never use another worker's session, tab or `state`. Only your job uses your site, so you
  may reuse an open tab of your site.
- **Tabs in the background.** All workers share one browser window, so your tab is often in the background, and reads
  there hang. Bring it to the front in its own call right before a read or a click; on a timeout, try again up to 3
  times. `pw run` and `pw eval` do this for you.
- **The relay can restart.** If `session list` shows no sessions or you get "Session not found": run `pw new` again,
  take your old tab from `context.pages()` by URL (do not open a second one), and run the tool again.
- **The app can crash.** When `/api/state` does not answer, wait 30 s and ask again before you restart it
  (`references/operations.md`): another worker may already be doing it. A tool that hit `ECONNREFUSED` at its last
  step loses nothing if you run it again after the restart.
- **Messages.** Never write `messages.json` by hand. Right after each send or each new reply, write the entries to a
  JSON array file in your folder and run `lane-record`. It takes a lock, skips entries already there, and keeps the
  other workers' entries. It skips only an exact match, so first look in the log for the same listing and text.
- **Other files.** Add skip lines to `contact-skips.md` with one append (`fs.appendFileSync(file, line, "utf8")`;
  on Windows, PowerShell 5.1 `Add-Content` breaks umlauts), never by rewriting the file. Status, floor, rent and new listings go
  through the app's API, which is safe in parallel.
- **Bookings.** Before you offer or accept a call time, take `<personal>/logs/booking-lock.txt` the same way
  (the `wx` command; when it exists, wait 15 s and try again; a lock older than 10 minutes is from a
  crashed worker: delete it). While you hold it: read `viewings.md` and the calendar, check the flat has no call yet,
  pick the time, send, add the call to `viewings.md` and the calendar, then delete the lock. Two workers must never
  book the same hour.
- **Limits per site.** Follow the limits in `<personal>/sites.md` (for example how many first messages per scan).
  Before each send, search the message log by the poster's name and the street, not only the listing id: the same
  flat is often posted several times under several ids. At the first warning from a site, stop sending there, write
  it in `sites.md`, and report it; only the user decides when to start again.
- **Near the end of your jobs,** read `/api/state` for ideal `new` flats of your sites with no claim, and cover them.
- **A check or a login wall:** stop work on that site, leave the tab, and report it.
- **Job report** (your final answer): sent messages (listing id, to, `at` and the full text), replies recorded and
  answered, skips, bookings, items for the user, problems, and learnings (the file and the line to add).

## The goal and how to measure it

The user needs a flat in Berlin (`config.json`, `references/search.md`). The system must check the sites, add new
ads, remove ads that are gone, write first to every ideal flat, and handle all the messages, so the user only makes
decisions. Every scan checks that this works and makes it better. Measure since the last journal line, from
`/api/state`, `data/messages.json`, `logs/sender.log`, `logs/radar.log` and the journal:

| Measure  | What to count | Target |
| -------- | ------------- | ------ |
| speed    | minutes from a flat's `firstSeenAt` to our first message, per message sent (in the sender's hours) | under 30 |
| missed   | ideal flats (`new`, no message, no skip line) first seen over 1 hour ago, each with its reason | 0 |

| answers  | replies that gave the facts we asked for; flats that turned out not ideal after the answer | going up |
| tone     | sent messages that break a "Message style" rule: too long, form-letter, AI words, a fact the ad already gave | 0 |
| waste    | of the ad pages a sender opened, how many were gone or not ideal after reading | under 1 in 4 |
| stale    | ideal flats whose last ad check (`adCheckedAt`) is over 2 hours old | 0 |
| sites    | radar runs per source: ok, error | all ok |
| sender   | instant sender runs in `sender.log`: exit code and result per flat | all ended with code 0 |
| replies  | human replies (not auto-mails like "Bewerbung eingegangen") per message sent, split by the ad's age when we wrote (under 2 h, 2 to 24 h, older) | going up |

Replies are the real result: messages sent days after the ad was posted rarely get one.

A reason that only the user can remove (a check, a paid-only ad, a login) is not a bug: list it for the user. Do
not change the user's rules (rent, distance, sites, how often) on your own; propose the change to the lead agent.

**Question the agents' own rules.** Most rules here were made by agents, not the user: limits, waits, locks, skip
reasons, check order, which step runs where. They are guesses that can be wrong. When a measure misses its target,
find the rule behind it and ask: does it still help, or does it cost more than it saves (missed or slow messages,
wasted page loads, work for the user)? If it costs more, change or remove it, write the reason next to it,
and watch the measure in the next scans. Undo the change if the measure gets worse. A rule the user chose on an
agent's advice counts as the user's: bring the evidence and propose the change.

## Instant send

When a radar run finds new ideal flats, the app (`src/sender.ts`) starts one agent run for at most 8 of them, sorted
as step 4's "Who" says: Claude Code (`claude -p`) or Codex (`codex exec`), as `instantSender.provider` says. That CLI
must be installed and signed in on this computer (`pnpm run doctor` checks it; on Windows it must be a native
`.exe`). It is off until the user sets `instantSender.enabled` to `true` in `config.json`; `instantSender.model` (a
model of that provider), `fromHour` and `toHour` (the computer's time) set the model and the hours. The run has all
permissions and a 45-minute limit. Its output goes to `<personal>/logs/sender.log`, its process id to
`logs/sender.pid` while it runs; `radar:stop` stops it too. Landlords answer the first people who write, so a first
message within minutes matters more than at the next scan.

1. If `logs/send-lock.txt` exists and is less than 3 hours old, stop. An older lock was left by a crash: the app
   deletes it before it starts you (delete it yourself if it is still there). Then take it with the `wx` command of
   "Workers" (text: the time and "instant sender") and delete it when you end, also when you stop early. (The app
   deletes a lock with this text when the run exits, and `radar:stop` does too.)
   You start in the repo folder: make `<personal>/scratch/instant-<time>/` and write every working file (message
   JSON, scripts, screenshots) there, with absolute paths. Start your Playwriter session from that folder with
   `bash <repo>/src/lane/lane.sh pw new instant` (tab group `scan-instant`), use the toolkit of "Workers", and end
   with `pw end`. When every flat is on a site whose notes need no browser (the demo site), skip the session.
2. For each listing id in the prompt: read it from `/api/state`. Skip it if it is no longer `new`, its `idealMisses`
   is not empty, it has a `sent` message, or it has a skip line. Then do step 4 for it: review the floor and the
   warm rent (step 3) when needed, skip from the stored data when you can, read the ad, skip and hide, write the
   message ("Message style"), claim the flat ("Claim before you send" in "Workers"; skip it when the claim exists),
   send, record. Follow the site's notes and limits in `<personal>/sites.md`; flats over a limit wait for the next
   run. A page that asks for a check or a login: skip the flat for now and say so.
3. Do not start a radar run, read replies, or change code or the instructions: the scan does those. Write what you
   learned at the end instead; the next scan saves it. Reuse and close tabs as "Rules for scheduled scans" says.
4. End with one line per flat: `<id>: sent | skipped for now (<reason>) | skipped (<reason>)`,
   then the learnings.

## Message style

First messages must feel natural, like the user's own writing (short, direct, friendly, plain words), and give
away only what people usually say in a first message. A long template that repeats the same block every time reads
like a form letter, and landlords skip it. The facts come from `profile.md` and `message-template.md`; these rules
apply to every message, also when you change the wording:

- **Short.** About 70 words in German, fewer in English. One idea per sentence. No list, no bold, no emoji.
- **Like a person.** "Hallo {first name}" for a private person; "Guten Tag Herr/Frau {name}" (or just "Guten Tag,")
  for an agency or a housing company. Never "Sehr geehrte Damen und Herren". Mention one true detail from the ad when
  there is one (the balcony, the quiet street), without praise words. Use one form of address (du or Sie) in the
  whole message.
- **Polite first, then chat.** The first message ends with a polite closing, signed as `message-template.md` shows.
  A later reply in the same chat has no greeting, no sign-off and no name: only the essential lines. Start by
  reacting to what they just wrote, like the next line of a talk: to "we can do a video call on Saturday at 11:00"
  write "Sounds good! Could you tell me the monthly rent, and could I stay from <date>?", not "Hi <name>, Saturday
  works for me. Two quick questions before: ...".
- **Sound like a person in chats.** Match their style: a short, casual message gets a short, casual reply with one
  or two questions, not a list. Send one message and wait; never a second one before they answer. Read who is
  writing: it can be a friend or a flatmate of the person we wrote to.
- **No AI tone.** No "Ich hoffe, diese Nachricht erreicht Sie gut", no "perfekt", "ideal", "traumhaft", no repeated
  "sehr gern", no long dashes, no three-part lists of adjectives.
- **Hold back.** Only what the template says for a first message. Contract details, employer, email, date of birth
  and "no debts" come later: when the landlord asks, or in a form field made for them. Name only the people who will
  live there, as `profile.md` says. Never send documents or money in a first message. The phone
  number may go out on the flat sites, in forms and chats: it gives credibility.
- **Ask.** Ask for the facts the ad leaves out (the question line), and always ask when the user can see the flat (in
  person or by video call, as `profile.md` says). Booked times go to the lead agent at once.
- **Check before you send.** Read the message back from the page, including its first character (a stray `*` or a
  leftover placeholder shows), and check it against this list. Fix it if it breaks a rule.

The scan reviews every message sent since its last run against this list (step 6, measure "tone") and fixes the
template or this list when a message broke a rule.

## Documents

The user decides which documents agents may send: `profile.md` lists the documents the user has (in
`<personal>/documents/`) and marks the ones that are OK to send. A worker or the instant sender may send an OK
document without asking, only when all of these hold:

1. a landlord asked for it;
2. the flat meets the rules (`idealMisses` empty, and furnished when the user needs it);
3. the chat and the ad show no scam sign (`references/honesty.md`).

Say in the same message what is missing and why (for example "no SCHUFA yet"), if `message-template.md` gives that
answer ("Give only when asked"). A form filled for one flat (like a Selbstauskunft, the tenant's self-disclosure
form) is not for another flat: ask the user. Every other document goes out only on the user's word,
through the lead agent. Never send an ID, a passport or money without the user.
