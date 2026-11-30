# Berlin Flat Autopilot — Agent Rules

Read `README.md` first, then the `flat-radar` skill (`.agents/skills/flat-radar/SKILL.md`). It holds what earlier
agents learned about the browser, Berlin, and running the system. Notes about the user's own sites live in the
personal folder (`sites.md`), never in the repo.

- **Self-improving:** in every session, write what you learn into the skill. Follow "Learn and save" in the skill.
  Commit in the user's own copy of the repo. Push only to `origin`, and never when `origin` is the public repo
  `github.com/raythurnvoid/berlin-flat-autopilot` (setup renames that remote to `upstream`). Workers and the instant
  sender are the exception: they report what they learned, and the scan agent or the lead agent saves it.
- **Personal files** (config, data, logs, contacts, documents) live in the personal folder next to the repo: the
  repo folder name plus `-personal` (`PERSONAL_DIR` in `src/settings.ts`). Never commit them, and never write the
  user's name, email, phone number, or any landlord's name, number, address or listing id into the repo.
- Use `pnpm` through Vite Plus when it is installed: `vp env exec pnpm ...`. Without it, plain `pnpm ...`. No
  `npm`, `npx`, `bun`, or Python.
- Node runs the `.ts` files directly (type stripping). Use only erasable TypeScript: no enums, namespaces, or
  parameter properties. Keep the `.ts` extension in imports.
- Follow each site's terms. Never solve a robot check by code, and never try to hide the bot from a site. When a
  site asks for a check or a login, stop and tell the user.
- Keep requests low: one check every 15 minutes, a few pages per site.
- **The repo names no real rental or social site.** The code and notes for the user's sites live in the personal
  folder: sources in `<personal>/sources/<name>.ts` (loaded by `src/sources/load.ts`), inbox readers in
  `<personal>/inbox/`, notes in `sites.md`. Never copy them into the repo. The built-in `example-site` source reads
  the fake demo site (`src/demo-site.ts`).
- Each source parser is a pure function from page HTML (or DOM card data) to `ScrapedListing[]`. Missing facts are
  `null`, never `0`. `src/sources/example-site.ts` shows the shape, with its test in `src/sources/sources.test.ts`.
  Test a user's source read-only with `pnpm run try-source <name>`.
- Setting it up for a new user: `.agents/skills/flat-radar/references/setup.md`. `pnpm run doctor` checks the PC.
- The search rules come from the user's `config.json` (`src/settings.ts`). Tests use the defaults there, not the
  user's config.
- The dashboard is one plain HTML file, `public/index.html`, with no build step.
