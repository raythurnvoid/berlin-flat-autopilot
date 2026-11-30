# Browser (Playwriter, Chrome Or Edge)

Sources that need the user's login are read in the user's own browser (Google Chrome or Microsoft Edge) through
the Playwriter extension. The agents also read the inboxes (the sites, Gmail) and send messages there. The "flats profile" below is the browser profile
with the Playwriter extension, named in the personal `config.json`.

## Setup

- Install the Playwriter extension in one Chrome or Edge profile (in Edge, first allow extensions from other
  stores) and click its icon in a tab to connect it.
- In `config.json`: `browserEmail` is that profile's email, and `browserId` is its Playwriter key
  (`install:Chrome:...` or `install:Edge:...`, from `playwriter browser list`). `src/browser.ts` connects with
  `connectViaExtension`, by email first, by key when Playwriter shows the profile as "(not signed in)". Never write
  the email into the repo.
- The user keeps one window of the flats profile open, signed in to the sites and Gmail (the Gmail account in
  `gmailAccount`, `mail.google.com/mail/u/<gmailAccount>/`). Agents never start or restart the browser: a restart
  can log the sites out.

## Find the right profile

- Playwriter can show the flats profile as "(not signed in)" (`email: null`). Then the key in `browserId` is the
  way to find it.
- The key can change after a computer restart or an extension reconnect, and it can switch back later. Always read
  `playwriter browser list` and use the key shown there, not an old one.
- To find the flats profile among unknown keys, read-only: start a session on each key and list the URLs of
  `context.pages()`. The flats profile has the user's site and Gmail tabs. A "(not signed in)" key with 0
  pages can still be the right one: try its key before you ask the user. Then put the key in `browserId` and restart
  the radar (`operations.md`). The scan agent may do this fix itself. Do not use another profile.

## Connection errors and what they mean

- **"The Playwriter extension is not connected"**: no extension is linked to the relay (the local server
  between the CLI and the browser). Only the user can fix it: click the Playwriter icon in a tab of the flats profile.
- **`selectBrowser returned no connected browser`**: the saved profile is not linked (only another profile is).
  Compare `browser list` with `browserId`. A new key there: update `browserId` and restart. No key: ask the user.
- **`Target.createTarget: No current window`**: the profile is linked but has no open window. The user must open a
  window of the flats profile; another profile's window is not enough.
- **`browser list` shows only `headless`**: no extension is linked. It is a quick read-only check.
- **"Unknown extensionId" (code 4003)** in `radar.log` while the relay is up: the extension dropped for good. Only
  the user can fix it. Do not restart the shared relay. Say it first in the summary.
- **A short drop:** the link can be gone for a few minutes, and after it `context.pages()` can be empty (the tabs
  are gone, but cookies and logins stay). Wait 1 to 2 minutes and retry before you write "only the user can fix it".
  The next radar run opens its own tabs again.
- **A crash loop:** when the extension comes back under a NEW key on each call, with 0 pages, every `newPage()`
  makes it drop again. Stop using the browser (no retry loop). The scan agent stops the browser workers (lanes) and
  runs them again once `browser list` shows one key for 2 minutes. Do not restart the relay or the browser.
- `session list` keeps old sessions after the extension dropped, so a session in the list does not prove the
  extension is linked. Check `browser list`.
- Too many old sessions slow everything down (connects time out for many minutes, `newPage()` gives "Extension
  request timeout"). Before it starts the lanes, the scan agent deletes the sessions of earlier scans: `session
  list`, then `session delete` for each session whose CWD is an older run folder. Keep other projects' sessions.
- After a radar restart the app starts its own relay when none runs. The extension needs about 30 s to link to a
  new relay, so the first run can fail on all browser sources. The next run is fine. The same happens at login.
- The relay log is `~/.playwriter/relay-server.log`, with no times. Its connection ids (`Extension connected
  (<id>_...)`) are base36 times: `new Date(parseInt("<id>", 36))`. Code 1006 (link lost) and 1001 (the browser
  closed the link) show the extension dropping.
- When the computer runs at 100% CPU (another program), every read gets slow and some hit the 2-minute limit. Find
  the program (macOS: `top -o cpu -l 1 | head -20`; Windows PowerShell: `Get-Process | Sort-Object CPU -Descending`)
  and leave it alone.
- "Playwriter X is outdated (extension requires Y)" is a warning only. Sessions, reads and navigation still work.
  Do not restart the shared relay for it.

## How the app uses the browser

- Each browser read has a 2-minute limit (`with_time_limit`), so a stuck relay or tab cannot hold up every later
  run.
- `read_in_browser` (`src/browser.ts`) opens its own new tab in the browser tab group "flats", waits for the result
  cards, reads the page and closes the tab. It never uses a tab the user opened.
- "No result cards on <host> after 20 s" means no card showed: the page may ask for a login, or the card markup
  changed. A single failure that passes on the next run needs no fix. Before you ask the user to do something, open
  the page in your own tab and look.
- The app never solves a robot check and never hides that it is a bot.
- A login or a browser restart can end the sites' logins. Only the user signs in again.

## Using the Playwriter CLI yourself

### How to run it

- Run the repo's installed CLI from the repo folder, in bash or zsh (Git Bash on Windows):
  `node node_modules/playwriter/bin.js -s <n> --timeout 5000 -e '...'`. Workers use
  `bash <repo>/src/lane/lane.sh pw ...` (`SKILL.md`, "Rules for every worker"): it sends code through a file, brings
  the tab to the front first, and returns long values through a file.
- If you use `pnpx playwriter`, pin the version in `package.json` (`pnpx playwriter@<version>`). A bare
  `pnpx playwriter` fetches the newest version; when it differs from the running relay, it prints "CDP relay server
  version mismatch ... restarting" and restarts the shared relay, which drops every session. For the same reason do
  not run `pnpx playwriter skill`: read this file instead. Never `npx` or `bunx`.
- On Windows, use Git Bash, not Windows PowerShell 5.1: PowerShell strips the double quotes inside a `-e '...'`
  argument. If the shell cannot find `node`, start Git Bash from PowerShell with
  `& 'C:/Program Files/Git/bin/bash.exe' -lc '...'` and check that `uname -s` says `MINGW` or `MSYS`.
- `session list` shows the profile, the tab group and the CWD of each session.

### Passing code

- Put code with strings, regexes or German text in a `.js` file (written with the Write tool) and pass
  `-f <absolute path>` or `-e "$(cat file.js)"`. `eval(readFileSync(...))` inside `-e` does not work (the code runs
  detached).
- A `-e` string must be one line on Windows (a multi-line one fails with `ERR_PNPM_CLI_DLX_SPAWN`).
- On Windows, Git Bash turns a `/word/` regex in an argument into a Windows path. Use `.includes("word")` in inline
  code.
- A regex with backslashes in a heredoc or `node -e` loses its backslashes. A one-line `-e` with escaped inner
  quotes can be refused by Claude Code's shell safety check. Use a file for both.
- On Windows, write paths with forward slashes in page code (`C:/Users/...`): `\U` and `\r` become escapes.
- `page.evaluate` takes ONE argument: pass an object for several values.
- `document` outside `page.evaluate` throws, but a click before it has already happened. Read the page state before
  you retry a send, or a message goes out twice.
- Functions you store in `state` keep the `console` of the call that made them: push lines to `state.buf` and print
  them from the calling code.
- The CLI cuts console output at about 5,000 characters. Return long values through a file.
- Filter CLI noise by exact phrases only (`is outdated (extension`, `Tip: Need stealth`): a broad filter on
  "outdated" or "Tip:" also deletes page text.
- A node script that runs `lane.sh` with `spawnSync` gets empty output. Loop in bash with `< /dev/null` instead.
  Never run `bash $L` with an empty `$L`: it waits for input and hangs.

### Timeouts and waiting

- Pass `--timeout 5000` or less on every `-e` call. Metadata commands (`browser list`, `session list`) reject that
  flag; bound them with `timeout 5s ...` (Git Bash, Linux; macOS has no `timeout`: use your tool's own time
  limit).
- Known slow steps get a higher limit, said in one line: `context.newPage()` (9 to 40 s), `bringToFront()` with
  many workers (15 to 60 s), a slow site form (20 s), ticking many Gmail rows (60 to 90 s). Workers pass it as `lane.sh pw run <file> --timeout 20000`.
- Start a navigation without awaiting it (`page.goto(url).catch(() => {})`), end the call, then read in the next
  call after 6 to 9 s.
- The harness refuses one long `sleep`. A loop with short sleeps and a check each turn is accepted. A background
  `until` loop can end early: check the condition again yourself.
- A call that prints nothing for 30 s and is moved to the background can hang; stopping it can drop your session
  (`Session ... not found`). Then make a new one.
- `Execution context was destroyed` during a page refresh: list the tabs and retry the same read. Do not reload
  or reset the shared browser.

### Sessions

- Make your own session: `session new --browser <browserId> --tab-group scan` (a worker: `lane.sh pw new
  <lane>`, tab group `scan-<lane>`; the instant sender: `lane.sh pw new instant`, group `scan-instant`). Never reuse
  the instant sender's session or another agent's. It can print no id: read it from `session list` (your group's
  row).
- Start the session from your worker folder in the scan run folder (`cd` there first). Its CWD is the sandbox's
  file root: `require("fs").readFileSync("msg1.txt", "utf8")` reads a message file with umlauts and `€`, and
  `keyboard.insertText(text)` types it unchanged.
- The sandbox `fs` can write only inside the session CWD and the OS temp folder (`EPERM ... outside allowed
  directories` elsewhere). Use absolute paths in the scratch folder for screenshots. A session started in the repo
  writes relative files into the repo: move them out at once and check `git status`.
- To check the dashboard without touching the user's tabs, use `session new --browser headless`. There
  `page.evaluate(...)` answers when `waitForSelector` times out on a page that still loads photos.
- T3 Code's browser preview can be off for a scan thread while the browser and Playwriter work. Do not retry it; use the CLI.
- Page text can contain the account email: never copy it into the repo.

### Tabs

- `context.newPage()` can time out and still make the tab: it is the last `about:blank` in `context.pages()`. Use
  it, and close only your own extra blank tab. Reuse it with `goto(url, { waitUntil: "commit" })`.
- A saved page in `state` can be closed between calls ("page reference is closed"). Find your tab by URL in each
  call (`context.pages().find(p => p.url().includes("..."))`), and check `state.reply.url()` before a `goto`: it may
  be an old inbox tab. Match a full part of the URL (`#inbox`, `#search`), not only the domain.
- Reads of a background tab hang: call `bringToFront()` in its own call, then read. `page.evaluate` can still work
  when `page.title()` hangs.
- Screenshots: `bringToFront()` in one call, the screenshot in the next, with an absolute path. If it still times
  out, read text instead.
- A hung tab stays hung: wait about 3 minutes, open a new tab, close the old one.
- A missing tab in `context.pages()` is not proof that it was closed; check the next radar run.
- Close the tabs you opened before you end. Never close other tabs: the user keeps the dashboard and the "flats"
  tabs open.
- `page.mouse.click(x, y)` outside the window does nothing and says nothing: `scrollIntoViewIfNeeded` first and
  check that `boundingBox()` is inside `innerHeight`.
- Locator clicks can stall, even with `{ force: true }`. Read the live state first (some clicks finish before the
  timeout), then click the `boundingBox()` center with `page.mouse.click()`.
- To check a layout, read `boundingBox()` across several steps. Screenshots alone miss small moves.

### Many workers at once

All workers share one browser window. Then `bringToFront()` takes 1 to 60 s, `newPage()` times out but still makes the
tab, and many calls hit 5 s. Use `lane.sh pw` (it brings the tab to the front in its own call, up to 3 tries) and
40 to 60 s limits for `bringToFront`, `newPage` and slow pages. If a connect times out, retry in a loop (about 40 s
per try, 20 s pause). A long feed that loads as you scroll is faster with ONE in-page `evaluate` that scrolls, waits
and collects, run in the background with a long timeout and read from its output file. De-duplicate the posts.

## Inboxes

Times in Gmail and the site inboxes show the computer's time zone. Compare with the message log
by text, not only by time, before you convert.

### Gmail

- The Gmail account in `gmailAccount` can also hold the user's private mail. Open only mail from the rental sites
  and from flat contacts in the message log. Never open other mail.
- Start from a search, not the plain inbox. `in:inbox newer_than:3d` shows what is really in the inbox;
  `newer_than:5d` also lists archived mail. If a list looks too short, try `in:anywhere newer_than:4d` before you
  say "no new mail". Set `location.hash = "#search/<query>"` inside `evaluate`; a `goto` of a
  `#search/...` URL can show the old list.
- Gmail keeps hidden rows of older views in the page. Read `div[role=main] tr.zA` rows with `offsetParent !== null`
  only. Unread rows have class `zE`; ticked rows `x7`. The sender is `.yW span[email]`, the date `.xW span[title]`
  (search all `[title]` of the row: one can be the "Inbox" label), the subject `.bog`, the snippet `.y2`.
- Row dates use a narrow no-break space before AM and PM, so `includes("10:46 PM")` finds nothing: match on the
  digits only.
- Open a mail by `#inbox/<data-legacy-thread-id>` or by clicking the row's `.bog`. Read the visible `.a3s` elements
  (there are hidden copies, so `waitForSelector(".a3s")` can time out). `getByRole("article").allInnerTexts()` reads
  full bodies; the `article` CSS selector finds nothing.
- **Mark as unread again** (after you read a mail the user has not seen): `Shift+U` does not last, and an open mail
  has no visible button. Go back to the list, `mouse.click` the center of the row's `div[role=checkbox]`, check that
  only your rows are ticked, then `mouse.click` the visible `[aria-label="Mark as unread"]` (there are two; take the
  one with `offsetParent !== null`). Check that the row has `zE`, then untick it. A mail you opened is gone from an
  `is:unread` search: find it with `from:<site> newer_than:1d`.
- **Archive:** tick the rows, check that only your rows are ticked (`tr.zA.x7`), then `mouse.click` the visible
  `[aria-label=Archive]`. For many rows, tick them in one `evaluate` with `mousedown`, `mouseup` and `click` events
  on each checkbox (a click on a row below the view times out). For a whole search: tick `div[gh=tm]
  [role=checkbox]`, click "Select all conversations that match this search", Archive, and OK in "Confirm bulk
  action". Gmail then works for a few minutes; search again until it shows "No messages matched your search".
  Dialogs are `position: fixed`: find them by `getBoundingClientRect().width > 0`, not `offsetParent`.
- **Reply:** open the thread, click "Reply", `insertText` into `div[aria-label="Message Body"]`, read it back, and
  click "Send" in a separate call.

- Gmail can group confirmations for different flats in one thread ("Thank you for your inquiry"). Read each
  message's flat title and time and record it under its own flat. A confirmation that a request is reviewed is not a
  booked viewing. Restore the whole thread to unread.

