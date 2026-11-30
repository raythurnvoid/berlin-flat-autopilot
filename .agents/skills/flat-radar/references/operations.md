# Operations

For a user on macOS or Windows with T3 Code. Run commands from the repo folder unless a line says otherwise, in
bash or zsh (on Windows: Git Bash). `pnpm` means `vp env exec pnpm` when the `vp` command exists, else plain `pnpm`.
Where macOS and Windows differ, both ways are given.

## Where things are

- **Code:** this repo (`berlin-flat-autopilot`), with the instructions in `.agents/skills/flat-radar/`.
- **Personal files:** `<personal>` = `../<repo folder name>-personal/`, next to the repo, never inside it, for
  example `~/berlin-flat-autopilot-personal` or `C:\Users\<name>\berlin-flat-autopilot-personal` (`PERSONAL_DIR` in
  `src/settings.ts` is the repo folder name + `-personal`). The setup copies `personal-template/` there. Never
  commit anything from it.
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
  - `logs/radar.pid`, `demo-site.pid`, `sender.pid` (process ids), `logs/radar-env.json` (the account folders
    `radar:start` saved), `logs/radar-start.lock` (a start is running).
  - `lead.json`: the repo path, the T3 project, the lead agent's thread, the "Flat scans" thread and the scan tasks.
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

- **Start:** `pnpm run radar:start`. It starts the radar in the background, with no window, and waits until the
  dashboard answers. In demo mode (`demoSite.enabled`) it starts the demo site first. They keep running after the
  terminal or the chat closes: on Windows, Windows itself (WMI) starts them, so they are not in the agent's process
  tree; on macOS and Linux they run in their own session (a detached process). The output goes to `logs/radar.log`
  (and `logs/demo-site.log`), the process ids to `logs/radar.pid` (and `demo-site.pid`). `health` and the scans
  read `radar.log`. Two starts at the same time: the second one stops at once ("Another radar:start is running").
- **Accounts:** the instant sender uses the Claude Code or Codex account of the shell that ran `radar:start`
  (`CLAUDE_CONFIG_DIR`, `CODEX_HOME`). `radar:start` saves these values in `logs/radar-env.json` and uses the
  saved ones when its shell has none (a login task has none). Delete that file to forget them. It leaves out the
  chat agent's own variables (`CLAUDECODE`, `CLAUDE_CODE_*`, `CODEX_*`), so the sender never acts as a part of the
  chat that ran `radar:start`.
- **Stop:** `pnpm run radar:stop`. It stops only the processes `radar:start` started (it checks the command line of
  each saved process id), never their trees. Then it stops a running instant sender with the programs that sender
  started (its process id is in `logs/sender.pid`), and deletes the sender's send lock.
- **Status:** `pnpm run radar:status` says for each one: running, starting or stuck, or not running, and names a
  running instant sender.
- **For a test,** run `pnpm start` in a terminal: it prints `Dashboard: http://127.0.0.1:<port>` and its errors
  there. Stop it with Ctrl+C. The commands in this file use 4477, the default `port` in `config.json`: if you
  changed it, use your port.
- `config.json` and the files in `<personal>/sources/` are read only at start. Restart (`radar:stop`, then
  `radar:start`) after every change to them or to `src/`. To know if a `src/` change is loaded, compare the start
  time of the radar's process with the time of the change: `ps -o lstart= -p <PID>` (macOS, Linux) or
  `(Get-Process -Id <PID>).StartTime` (Windows PowerShell). The PID is in `logs/radar.pid`.

## Start at login

The radar stops when the computer restarts. It can start by itself when the user logs in. Ask the user before you
make it.

**Windows:** a Scheduled Task `berlin-flat-autopilot`. In Windows PowerShell, in the repo folder:

```powershell
$cmd = if (Get-Command vp -ErrorAction SilentlyContinue) { 'vp env exec pnpm run radar:start' } else { 'pnpm run radar:start' }
$action = New-ScheduledTaskAction -Execute 'cmd.exe' -Argument "/c $cmd" -WorkingDirectory $PWD.Path
$settings = New-ScheduledTaskSettingsSet -AllowStartIfOnBatteries -DontStopIfGoingOnBatteries
Register-ScheduledTask -TaskName berlin-flat-autopilot -Action $action -Settings $settings -Trigger (New-ScheduledTaskTrigger -AtLogOn -User $env:USERNAME)
```

The settings let it start on a laptop that runs on battery (Windows skips such tasks by default). The task ends after
the start; the radar keeps running. Run it now with `Start-ScheduledTask -TaskName
berlin-flat-autopilot`. Remove it with `Unregister-ScheduledTask -TaskName berlin-flat-autopilot`.

**macOS:** a LaunchAgent, a small file in `~/Library/LaunchAgents` that macOS runs at login. Run this in zsh
(the agent runs it with its shell tool; the user may also paste it in Terminal), in the repo folder, after
`pnpm run doctor` shows no FAIL there. It runs `pnpm run radar:start` (with Vite Plus:
`vp env exec pnpm run radar:start`) in zsh, with the `PATH` of the shell that made it: a LaunchAgent gets almost no
`PATH` and would not find `node`, `pnpm` or `claude`. It names no Node version, so a Node update in place
keeps working. When you change how Node or pnpm is installed (for example a new Node version with nvm, whose folder
name has the version in it), remove the agent and make it again.

```bash
CMD="pnpm run radar:start"
command -v vp >/dev/null && CMD="vp env exec pnpm run radar:start"
mkdir -p ~/Library/LaunchAgents
PLIST=~/Library/LaunchAgents/com.berlin-flat-autopilot.radar.plist
cat > "$PLIST" <<EOF
<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
<dict>
	<key>Label</key><string>com.berlin-flat-autopilot.radar</string>
	<key>ProgramArguments</key>
	<array><string>/bin/zsh</string><string>-c</string><string>cd "$PWD" &amp;&amp; $CMD</string></array>
	<key>WorkingDirectory</key><string>$PWD</string>
	<key>EnvironmentVariables</key><dict><key>PATH</key><string>$PATH</string></dict>
	<key>RunAtLoad</key><true/>
	<key>AbandonProcessGroup</key><true/>
	<key>StandardOutPath</key><string>$PWD-personal/logs/login-start.log</string>
	<key>StandardErrorPath</key><string>$PWD-personal/logs/login-start.log</string>
</dict>
</plist>
EOF
plutil -lint "$PLIST"
launchctl bootstrap gui/$(id -u) "$PLIST"
```

`plutil` must say `OK` (a repo path with `&`, `<`, `"` or `$` breaks it: then move the repo). `bootstrap` loads it and runs it
once now (`RunAtLoad`); after that it runs at each login. The job ends after the start; the radar keeps running.
Its own output is in `<personal>/logs/login-start.log`. Run it again now with
`launchctl kickstart gui/$(id -u)/com.berlin-flat-autopilot.radar`. To change it, first remove it, then make it
again. Remove it with `launchctl bootout gui/$(id -u)/com.berlin-flat-autopilot.radar` and
`rm ~/Library/LaunchAgents/com.berlin-flat-autopilot.radar.plist`. macOS may show a "Background Items Added" note:
that is this agent. The repo must not be in Documents, Desktop, Downloads or iCloud Drive: macOS blocks programs
started at login from those folders.

## Restarting safely

- The Playwriter relay (port 19988) is shared by every agent that uses the browser. The radar starts one itself
  when none runs, and then the relay is a child of the radar. Before you stop the radar, check the relay's parent
  process. Never kill the radar's whole process tree: it can take the relay with it and drop every session. To keep
  the relay out of the radar's tree, start it first with `node node_modules/playwriter/bin.js browser list`, then
  the radar.
- A relay that is a child of the old radar can keep `radar.log` open. Then the new start exits at once with result 1
  and no log line. Check the file lock before you retry; restarting the relay needs the user's OK first.
- Restart steps: `radar:stop`, then `radar:start`. A radar started another way (by hand, or an older login task
  that ran `src/main.ts` itself) has no pid file: find the owner of the port, read its full command line and parent,
  and stop only that verified radar process. Other projects can also run a `src/main.ts`. Then start it with
  `radar:start`.
  - macOS, Linux: `lsof -nP -iTCP:4477 -sTCP:LISTEN` (the PID), `ps -ww -o ppid=,command= -p <PID>`, `kill <PID>`.
  - Windows PowerShell: `(Get-NetTCPConnection -LocalPort 4477).OwningProcess` (with `-State Listen` it can find
    nothing), `Get-CimInstance Win32_Process -Filter "ProcessId=<PID>" | Select ParentProcessId, CommandLine`,
    `Stop-Process -Id <PID>`.
- After a start, check that exactly one node runs `src/main.ts` from this repo and owns the port, and that a
  `Dashboard:` line shows. Read `radar.log` for about 4 minutes: if a stack trace shows, start again.
- With the computer at 100% CPU, a start can take up to 15 minutes. Wait before you retry: a second start while the first
  is still slow only adds another slow start.

## When the radar is down

- **Crashed:** port 4477 refuses, the end of `radar.log` is a stack trace (for example `Error: Assertion error` in
  Playwright's `crConnection.js`) with no `Dashboard:` line after it. Nothing handles an uncaught error yet, and
  the login task does not restart the radar by itself. Every scan checks first that the radar is up (`POST
  /api/run` refused = down) and starts it (check the relay's parent first).
- **Frozen:** `POST /api/run` is accepted, then nothing answers (even `/` times out, `CLOSE_WAIT` sockets pile up, no
  new log line). Stop the verified process and start again.
- **Many sites fail at once:** check when the browser started (macOS: `ps -o lstart= -p "$(pgrep -ox 'Google Chrome')"`, or
  `'Microsoft Edge'`; Windows PowerShell: `Get-Process msedge, chrome | Select Name, StartTime`) and when the login task ran.
  A login or a browser restart ends some site logins (`browser.md`).
- **`fetch failed` or `ERR_NAME_NOT_RESOLVED` on every site:** the network or DNS is down, not a site problem.
  Nothing to fix; it passes.
- **`EPERM ... rename '...listings.json.tmp'`** on one run: a short file lock. `POST /api/run` again after 20 s. Do
  not restart for it.
- If the radar goes down while workers run, their status API calls fail. A worker retries its API calls and says
  in its report which ones failed. The scan agent checks `/api/state` before and after the workers and compares the
  message log with the statuses (a flat with a sent message but still `new`).

## The API

- The server listens on 127.0.0.1 only, checks the Host header, and needs a JSON content type on POST (else 415):
  `curl -s -m 60 -X POST -H "Content-Type: application/json" -d "{}" http://127.0.0.1:4477/api/run`.
- `/api/state` is large and can take many seconds when the computer is busy. Always set a time limit: `curl -m 60`
  (`curl.exe` in Windows PowerShell). A call with no limit can hang the tool call. Filter its JSON with Node
  (`SKILL.md`, step 3).
- If you must use Windows PowerShell for ideal flats, do not filter with `$_.idealMisses -ne $null`: for an empty
  array it returns nothing. Use `$null -ne $_.idealMisses -and @($_.idealMisses).Count -eq 0`.

## Scheduled scans

- The scans are T3 Code scheduled tasks. Each one runs the "Scheduled scan" section of `SKILL.md`. Ask the user
  which hours; fixed times are better than an interval, because an interval task has no quiet hours.
- All scans run in one thread, "Flat scans", in the repo folder: a helper thread started with `workspaceStrategy:
  { type: "root" }` makes each task with `bindToCurrentThread: true` and `freshSession: true` (setup step 8). A task
  with `bindToCurrentThread: false` starts each run in a new git worktree from a remote's `main` (in a fresh clone,
  the public repo's), with no personal folder and no packages: never make one. The thread's id and the task ids are
  in `lead.json`.
- To stop the scans, pause the tasks (`schedule_task` with `enabled: false`). Never delete the "Flat scans" thread:
  T3 then deletes all its scan tasks.
- The helper must be in full access: a task keeps the access mode of the thread that made it, and a scan that waits
  for an approval never ends. A thread cannot start another thread with more access than its own.
- Each task's prompt names the lead agent's thread. To move to a new lead chat, update each task with
  `schedule_task` and its `scheduledTaskId` ("A new lead chat" in `SKILL.md`).
- After a time zone change, a task's next run can keep the old zone until it runs once. Saving the same time does
  not fix it: set another minute, save, then set the right time.
- A scan sends urgent news to the lead agent's thread with `t3_thread_send`, and writes a line to
  `logs/agent-scans.md`.
- The scan prompt names the repo path ("work only in <repo>"), as a safety net. Check `git worktree list` now and
  then: a worktree there means a scan ran in the wrong place (its commits stay on its branch).

## Worktrees

- The radar, `node_modules` and the personal folder belong to the main checkout. From a worktree, the relative
  path `../<repo folder name>-personal/` does not exist (the folder is next to the main checkout, not the
  worktree), and `health` stops with "No data at ...". Use the absolute path of the main checkout's personal folder,
  and run `health` from the main checkout.
- A new worktree has no `node_modules`. Run `pnpm install --frozen-lockfile` there, or link the main one for a
  quick test: `ln -s <main checkout>/node_modules node_modules` (macOS) or, in Windows PowerShell,
  `New-Item -ItemType Junction -Path node_modules -Target <main checkout>\node_modules`. Then remove only the link:
  `rm node_modules` (macOS; no `-r`) or `(Get-Item node_modules).Delete()` (Windows).
- Do not delete another run's worktree.

## Checks

- `pnpm run typecheck`, `pnpm run test`, `pnpm run health`.
- `health` prints, per site: the last state, the cards found and kept, the share of kept flats with missing facts,
  the problems in the log of the last 24 hours, and the photo disk use.
- One test: `pnpm exec vitest run <file> -t '<test name>'`. `pnpm run test -- ...` passes the extra
  `--` to Vitest and runs all tests.
- Prove a fix: save an off-switch as a `.patch` in `<personal>/scratch/`, `git apply` it, see the named test
  fail, `git apply -R`, see it pass. A test that stays green with the fix off proves nothing. Example: a test
  server that drops the connection at once makes `fetch()` fail, not the body read; drop it a moment later.
- A parser change updates a stored ad only when the ad is seen again. A better missing-data share right after a
  restart is not proof by itself: the search cards change.

## Files many agents write

- The message log is written by the instant sender, the scans and the lead agent at the same time. A plain read and
  write can lose another agent's entries. Use `pnpm run record-messages <file with a JSON array>` (a
  lock, then read, skip duplicates, write); workers use `lane.sh lane-record`. Read the file back and check your
  entries. Never remove or edit another agent's entries.
- Write JSON or lines with German letters from Node or the Write tool, not from Windows PowerShell: `Set-Content -Encoding
  UTF8` adds a BOM (the next `JSON.parse` fails), `Out-File -Encoding ascii` turns umlauts into `?`, and umlauts
  typed into a PowerShell command can come out double-encoded (`Ã¶`).

## Editing code and instructions

- Node runs the `.ts` files directly, so only erasable TypeScript (`AGENTS.md`). `tsconfig` lib is ES2023: no
  `Object.groupBy`.
- Test fixtures use made-up data. No real addresses, names, phone numbers or ad ids.
- Edit regex code with the edit tool, not with `sed` or `node -e`: shell quoting eats the backslashes.
- Node ESM imports from a scratch script by an absolute path need a file URL (`pathToFileURL(path).href`): on
  Windows a bare `C:/...` import fails with `ERR_UNSUPPORTED_ESM_URL_SCHEME`.
- In Windows PowerShell 5.1, assign a JSON array directly from `ConvertFrom-Json`; wrapping it in `@(...)` can nest
  the whole array as one item. `$Matches` changes after each successful `-match`: save a capture before the next
  match.
- If `rg` is missing, use `grep -rn` (bash, zsh) or PowerShell `Select-String`.
- **Commits:** the instructions improve themselves. Agents commit their learnings in the user's own copy of the
  repo (a fork). Stage only the files you changed, by name. Push only to `origin`, never to the public repo (`AGENTS.md`). Never
  commit anything from the personal folder. If `.claude/skills` is a link to `.agents/skills`, stage skill files by
  the `.agents/...` path (`git add .claude/...` fails with "beyond a symbolic link").
- **`.claude/skills`** links to `.agents/skills`, so Claude Code finds the skill by name. On a Windows clone with
  `core.symlinks` off (the default), git makes it a small text file that holds the path. Leave it as it is and never
  commit a change to it: every prompt and doc names the skill by its path, `.agents/skills/flat-radar/SKILL.md`.
  To get a real link on Windows, the user turns on Developer Mode, runs `git config core.symlinks true`, deletes the
  file, and runs `git restore .claude/skills`.
- After a `src/` change, restart the radar so it runs the new code.
