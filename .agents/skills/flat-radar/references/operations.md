# Operations

For a user on Windows with T3 Code. Run commands from the repo folder unless a line says otherwise.

## Where things are

- **Code:** this repo (`berlin-flat-autopilot`), with the instructions in `.agents/skills/flat-radar/`.
- **Personal files:** `<personal>` = `../<repo folder name>-personal/`, next to the repo, never inside it (`PERSONAL_DIR` in
  `src/settings.ts` is the repo folder name + `-personal`). The README tells the user to copy `personal-template/`
  there. Never commit anything from it.
  - `config.json`: the search rules and the setup (`search.md`, `browser.md`).
  - `profile.md` (facts the agents may share), `message-template.md`, `contacts.md` (flat contacts by phone),
    `viewings.md` (booked viewings and calls), `accounts/`, `documents/`.
  - `data/listings.json`: the flats and the user's marks (saved, contacted, hidden).
  - `data/messages.json`: the message log. `data/images/<id with ":" as "_">/<n>.<ext>`: photos, up to 10 per flat.
  - `data/geocode-cache.json`, `data/inbox-seen.json`.
  - `sites.md`: the agents' notes about each site the user uses.
  - `sources/<site>.ts`: the code that reads each site (`src/sources/load.ts` loads them at start; test one with
    `pnpm run try-source <name>`). `inbox/<site>.ts`: optional inbox readers for `inbox-diff`. Site code lives only
    here, never in the repo.
  - `demo-site/`: the demo site's messages (`messages.json`) and its start time, in demo mode.
  - `logs/radar.log` (the radar), `logs/sender.log` (the instant sender), `logs/agent-scans.md` (the scan journal),
    `logs/send-lock.txt` (another agent is sending), `logs/claims/`, `logs/contact-skips.md` (flats not written to).
  - `scans/scan-<date>/`: the run folder of each scan (briefs, worker folders, reports). `scratch/`: other agent
    scratch files (scripts, screenshots, patches).
- **The calendar:** the user's calendar, through the calendar tool the user connected in T3 Code (for example a
  Google Calendar connector). Without one, `viewings.md` is the calendar and the lead agent tells the user about
  each new call.
- **Call notes:** if the user records a call, they save the transcript as a text file and give the lead agent its
  path.

## What the radar does on each run

- It reads each site, keeps ads up to `keepMaxRentWarm` from the last 7 days, and marks ideal flats.
- After the searches it checks tracked ads for deletion (`check_ad` of each source, `src/ad-checks.ts`). It drops
  flats posted more than 7 days ago
  (saved and contacted stay; hidden stay while the ad is online), then deletes the photo folders of flats it no
  longer tracks. Photos are fetched once per flat (`needs_images` in `src/images.ts`); a failed photo is not
  fetched again.
- `adCheckedAt` is saved with each flat, so the limited check batches rotate after a restart too.
- After a run's last site line, `running` stays `true` for a few minutes while the ad checks go on. That is not a
  stuck run.
- A scan agent starts most runs with `POST /api/run`. When no run started for 15 minutes, the radar's own timer runs
  one.

## Start and stop the radar

- **Start:** `vp env exec pnpm run radar:start` (or `pnpm run radar:start` without Vite Plus). It starts the radar in
  the background, with no window, and waits until the dashboard answers. In demo mode (`demoSite.enabled`) it starts
  the demo site first. They keep running after the terminal or the chat closes: on Windows, Windows itself (WMI)
  starts them, so they are not in the agent's process tree. The output goes to `logs/radar.log` (and
  `logs/demo-site.log`), the process ids to `logs/radar.pid` (and `demo-site.pid`). `health` and the scans
  read `radar.log`.
- **Stop:** `vp env exec pnpm run radar:stop`. It stops only the processes `radar:start` started (it checks the
  command line of each saved process id), never their trees.
- **Status:** `vp env exec pnpm run radar:status` says for each one: running, starting or stuck, or not running.
- **For a test,** run `vp env exec pnpm start` in a terminal: it prints `Dashboard: http://127.0.0.1:<port>` and its
  errors there. Stop it with Ctrl+C. The commands in this file use 4477, the default `port` in `config.json`: if
  you changed it, use your port.
- `config.json` and the files in `<personal>/sources/` are read only at start. Restart (`radar:stop`, then
  `radar:start`) after every change to them or to `src/`. To know if a `src/` change is loaded, compare the start
  time of the radar's node process (`CreationDate`) with the time of the change.
- **Optional: start at logon.** The radar stops when the PC restarts. A Windows Scheduled Task
  `berlin-flat-autopilot` can run `radar:start` at each logon. Ask the user before you make it. In the repo folder:

  ```powershell
  $cmd = if (Get-Command vp -ErrorAction SilentlyContinue) { 'vp env exec pnpm run radar:start' } else { 'pnpm run radar:start' }
  $action = New-ScheduledTaskAction -Execute 'cmd.exe' -Argument "/c $cmd" -WorkingDirectory $PWD.Path
  Register-ScheduledTask -TaskName berlin-flat-autopilot -Action $action -Trigger (New-ScheduledTaskTrigger -AtLogOn -User $env:USERNAME)
  ```

  The task ends after the start; the radar keeps running. Run it now with `Start-ScheduledTask -TaskName
  berlin-flat-autopilot`. Remove it with `Unregister-ScheduledTask -TaskName berlin-flat-autopilot`.

## Restarting safely

- The Playwriter relay (port 19988) is shared by every agent that uses the browser. The radar starts one itself
  when none runs, and then the relay is a child of the radar. Before you stop the radar, check the relay's parent
  process. Never kill the radar's whole process tree: it can take the relay with it and drop every session. To keep
  the relay out of the radar's tree, start it first with `vp env exec node node_modules/playwriter/bin.js browser
  list`, then the radar.
- A relay that is a child of the old radar can keep `radar.log` open. Then the new start exits at once with result 1
  and no log line. Check the file lock before you retry; restarting the relay needs the user's OK first.
- Restart steps: `radar:stop`, then `radar:start`. A radar started another way (by hand, or an older logon task
  that ran `src/main.ts` itself) has no pid file: find the owner of the port (`(Get-NetTCPConnection -LocalPort
  4477).OwningProcess`; with `-State Listen` it can find nothing), read its full command line and parent, and stop
  only that verified radar process with `Stop-Process -Id <PID>`. Other projects can also run a `src/main.ts`. Then
  start it with `radar:start`.
- After a start, check that exactly one node runs `src/main.ts` from this repo and owns the port, and that a
  `Dashboard:` line shows. Read `radar.log` for about 4 minutes: if a stack trace shows, start again.
- With the PC at 100% CPU, a start can take up to 15 minutes. Wait before you retry: a second start while the first
  is still slow only adds another slow start.

## When the radar is down

- **Crashed:** port 4477 refuses, the end of `radar.log` is a stack trace (for example `Error: Assertion error` in
  Playwright's `crConnection.js`) with no `Dashboard:` line after it. Nothing handles an uncaught error yet, and
  the logon task does not restart the radar by itself. Every scan checks first that the radar is up (`POST
  /api/run` refused = down) and starts it (check the relay's parent first).
- **Frozen:** `POST /api/run` is accepted, then nothing answers (even `/` times out, `CLOSE_WAIT` sockets pile up, no
  new log line). Stop the verified process and start again.
- **Many sites fail at once:** check `Get-Process msedge` start times and `Get-ScheduledTaskInfo`. A logon or Edge
  restart ends some site logins (`browser.md`).
- **`fetch failed` or `ERR_NAME_NOT_RESOLVED` on every site:** the PC's network or DNS is down, not a site problem.
  Nothing to fix; it passes.
- **`EPERM ... rename '...listings.json.tmp'`** on one run: a short file lock. `POST /api/run` again after 20 s. Do
  not restart for it.
- If the radar goes down while workers run, their status API calls fail. A worker retries its API calls and says
  in its report which ones failed. The scan agent checks `/api/state` before and after the workers and compares the
  message log with the statuses (a flat with a sent message but still `new`).

## The API

- The server listens on 127.0.0.1 only, checks the Host header, and needs a JSON content type on POST.
- `/api/state` is large and can take many seconds when the PC is busy. Always set a time limit: `curl -m 60`
  in Git Bash, or `Invoke-RestMethod -TimeoutSec 60`. A call with no limit can hang the tool call.
- To find ideal flats in PowerShell, do not filter with `$_.idealMisses -ne $null`: for an empty array it returns
  nothing. Use `$null -ne $_.idealMisses -and @($_.idealMisses).Count -eq 0`.

## Scheduled scans

- The scans are T3 Code scheduled tasks, made by the lead agent with the `schedule_task` tool. Each one runs the
  "Scheduled scan" section of `SKILL.md` in this project. Ask the user which hours; fixed times are better than an
  interval, because an interval task has no quiet hours.
- After a time zone change, a task's next run can keep the old zone until it runs once. Saving the same time does
  not fix it: set another minute, save, then set the right time.
- A scan sends urgent news to the lead agent's thread with `t3_thread_send`, and writes a line to
  `logs/agent-scans.md`.
- Scans run in the main checkout (set the T3 project to local threads, not a new worktree each time). Check
  `git worktree list` anyway: a scheduled task may not follow the project setting.

## Worktrees

- The radar, `node_modules` and the personal folder belong to the main checkout. From a worktree, the relative
  path `../<repo folder name>-personal/` does not exist (the folder is next to the main checkout, not the
  worktree), and `health` stops with "No data at ...". Use the absolute path of the main checkout's personal folder,
  and run `health` from the main checkout.
- A new worktree has no `node_modules`. Run `vp env exec pnpm install --frozen-lockfile` there, or link the main one
  for a quick test: `New-Item -ItemType Junction -Path node_modules -Target <main checkout>\node_modules`, then
  remove only the link with `(Get-Item node_modules).Delete()`.
- Do not delete another run's worktree.

## Checks

- `vp env exec pnpm run typecheck`, `vp env exec pnpm run test`, `vp env exec pnpm run health`.
- `health` prints, per site: the last state, the cards found and kept, the share of kept flats with missing facts,
  the problems in the log of the last 24 hours, and the photo disk use.
- One test: `vp env exec pnpm exec vitest run <file> -t '<test name>'`. `pnpm run test -- ...` passes the extra
  `--` to Vitest and runs all tests.
- Prove a fix: save an off-switch as a `.patch` in `<personal>/scratch/`, `git apply` it, see the named test
  fail, `git apply -R`, see it pass. A test that stays green with the fix off proves nothing. Example: a test
  server that drops the connection at once makes `fetch()` fail, not the body read; drop it a moment later.
- A parser change updates a stored ad only when the ad is seen again. A better missing-data share right after a
  restart is not proof by itself: the search cards change.

## Files many agents write

- The message log is written by the instant sender, the scans and the lead agent at the same time. A plain read and
  write can lose another agent's entries. Use `vp env exec pnpm run record-messages <file with a JSON array>` (a
  lock, then read, skip duplicates, write); workers use `lane.sh lane-record`. Read the file back and check your
  entries. Never remove or edit another agent's entries.
- Write JSON or lines with German letters from Node or the Write tool, not from PowerShell: `Set-Content -Encoding
  UTF8` adds a BOM (the next `JSON.parse` fails), `Out-File -Encoding ascii` turns umlauts into `?`, and umlauts
  typed into a PowerShell command can come out double-encoded (`Ã¶`).

## Editing code and instructions

- Node runs the `.ts` files directly, so only erasable TypeScript (`AGENTS.md`). `tsconfig` lib is ES2023: no
  `Object.groupBy`.
- Test fixtures use made-up data. No real addresses, names, phone numbers or ad ids.
- Edit regex code with the edit tool, not with `sed` or `node -e`: shell quoting eats the backslashes.
- Node ESM imports from a scratch script need `file:///C:/...` URLs (`pathToFileURL(path).href`); a bare `C:/...`
  import fails with `ERR_UNSUPPORTED_ESM_URL_SCHEME`.
- In PowerShell 5.1, assign a JSON array directly from `ConvertFrom-Json`; wrapping it in `@(...)` can nest the
  whole array as one item. `$Matches` changes after each successful `-match`: save a capture before the next match.
- If `rg` is missing, use PowerShell `Select-String`.
- **Commits:** the instructions improve themselves. Agents commit their learnings in the user's own copy of the
  repo (a fork). Stage only the files you changed, by name. Push only to `origin`, never to the public repo (`AGENTS.md`). Never
  commit anything from the personal folder. If `.claude/skills` is a link to `.agents/skills`, stage skill files by
  the `.agents/...` path (`git add .claude/...` fails with "beyond a symbolic link").
- After a `src/` change, restart the radar so it runs the new code.
