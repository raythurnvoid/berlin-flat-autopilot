// Checks what the autopilot needs, one line per check: OK, WARN (it works without it for now) or FAIL (with the fix).
// Exits with code 1 when a check fails. It changes no file. Its browser check can start the Playwriter relay (the
// small local server between the agents and the browser) when none runs.
// Run: pnpm run doctor
// Only Node's own modules are imported at the top, so it also runs before `pnpm install`.
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";

const REPO = path.resolve(import.meta.dirname, "..");
let failed = false;
const ok = (text: string) => console.log(`OK    ${text}`);
const warn = (text: string) => console.log(`WARN  ${text}`);
const fail = (text: string) => {
	failed = true;
	console.log(`FAIL  ${text}`);
};
const summary = () => {
	console.log(failed ? "\nSome checks failed. Fix them, then run the doctor again." : "\nAll required checks passed.");
	process.exitCode = failed ? 1 : 0;
};
// Stops early, before any request. After the requests, the last line only sets the exit code: process.exit() while
// fetch closes its sockets crashed Node on Windows ("Assertion failed: ... async.c").
const end = (): never => {
	summary();
	process.exit();
};

// Node: 24.2 or newer ("engines" in package.json). .node-version is the version the repo is tested on; Vite Plus
// picks it for `vp env exec`.
const tested = fs.readFileSync(path.join(REPO, ".node-version"), "utf8").trim();
const have = process.versions.node;
const [major = 0, minor = 0] = have.split(".").map(Number);
if (major < 24 || (major === 24 && minor < 2)) {
	fail(`Node ${have}; the repo needs Node 24.2 or newer. Install the current Node LTS (https://nodejs.org) or Vite Plus, then run the doctor again.`);
} else ok(`Node ${have}${have === tested ? "" : ` (the repo is tested on ${tested})`}`);

// pnpm: `pnpm run` names itself in npm_config_user_agent. pnpm on Windows is a .cmd file, so it needs a shell.
const pnpm =
	process.env.npm_config_user_agent?.match(/pnpm\/(\S+)/)?.[1] ??
	spawnSync("pnpm --version", { shell: true, encoding: "utf8" }).stdout?.trim();
if (pnpm) ok(`pnpm ${pnpm}`);
else fail("No pnpm. Install it: https://pnpm.io/installation");

if (!fs.existsSync(path.join(REPO, "node_modules", "zod")) || !fs.existsSync(path.join(REPO, "node_modules", "playwriter"))) {
	fail(`The packages are not installed. Run "pnpm install" in ${REPO}.`);
	end();
}

// The personal folder and config.json. settings.ts reads the file when it loads, and its error says the fix.
const { settings, CONFIG_FILE, PERSONAL_DIR } = await import("./settings.ts").catch((error: unknown) => {
	fail(error instanceof Error ? error.message : String(error));
	return end();
});
ok(`Personal folder and config.json: ${CONFIG_FILE}`);

// Sources: the demo source and the user's files in <personal>/sources/. A file that does not load has no url.
const { all_sources } = await import("./sources/load.ts");
const sources = (await all_sources()).filter((source) => source.enabled);
for (const source of sources.filter((source) => source.url === "")) {
	fail(`The source "${source.name}" does not load. See why with "pnpm run try-source ${source.name}".`);
}
if (sources.length === 0) warn("No source is on. Turn on demo mode (demoSite.enabled in config.json) or add a source in <personal>/sources/.");
else ok(`Sources on: ${sources.map((source) => source.name).join(", ")}`);

// The browser: the Chrome or Edge profile with Playwriter. The demo site needs none, so then it is only a warning.
const demoOnly = sources.every((source) => source.name === "example-site");
const browserProblem = demoOnly ? warn : fail;
const list = spawnSync(process.execPath, [path.join(REPO, "node_modules/playwriter/bin.js"), "browser", "list"], {
	cwd: REPO,
	encoding: "utf8",
	timeout: 60_000,
});
// Rows look like "install:Chrome:abc  extension  Chrome  you@example.com". The CLI colors its text.
const text = `${list.stdout ?? ""}${list.stderr ?? ""}`.replace(/\x1b\[[0-9;]*m/g, "");
const profiles = [...text.matchAll(/^(\S+)\s+extension\s+\S+\s+(.+?)\s*$/gm)].map((match) => ({ id: match[1]!, profile: match[2]! }));
const { browserId, browserEmail } = settings;
const found = profiles.find((item) => item.id === browserId || (browserEmail !== "" && item.profile.toLowerCase() === browserEmail.toLowerCase()));
if (profiles.length === 0) {
	browserProblem(
		"Playwriter sees no browser profile. Install the Playwriter extension in Chrome or Edge and click its icon in a tab of your search profile (README, \"You need\").",
	);
} else if (!found) {
	const connected = profiles.map((item) => `${item.id} (${item.profile})`).join(", ");
	browserProblem(
		!browserId && !browserEmail
			? `Set "browserId" in config.json to the key of your search profile: ${connected}`
			: `Your profile (browserId "${browserId ?? ""}") is not connected now. Connected: ${connected}`,
	);
} else if (found.id !== browserId) {
	// Found by email only. The key can change after a restart; the scan workers need the current one.
	browserProblem(`Set "browserId" to "${found.id}" in config.json: the scan workers need it.`);
} else {
	ok(`Browser profile ${found.id} is connected to Playwriter`);
}

// The instant sender's agent CLI. Called with no shell, as src/sender.ts does, so a .cmd-only install shows up here.
const { provider, model, enabled } = settings.instantSender;
const problem = enabled ? fail : warn;
// The sign-in, with the same account folders that radar:start passes on (CLAUDE_CONFIG_DIR, CODEX_HOME): the
// shell's, else the ones it saved (src/radar.ts).
const envFile = path.join(PERSONAL_DIR, "logs", "radar-env.json");
const env = { ...(fs.existsSync(envFile) ? (JSON.parse(fs.readFileSync(envFile, "utf8")) as Record<string, string>) : {}), ...process.env };
const run = (args: string[]) => spawnSync(provider, args, { encoding: "utf8", timeout: 30_000, windowsHide: true, env });
const cli = run(["--version"]);
const login = cli.status === 0 ? run(provider === "claude" ? ["auth", "status"] : ["login", "status"]) : null;
if (cli.status !== 0) {
	const name = provider === "claude" ? "Claude Code" : "Codex";
	// npm on Windows makes only a codex.cmd, which a program cannot start without a shell.
	const windows = process.platform === "win32" ? " On Windows, use its installer, not npm: npm gives a .cmd file that the sender cannot start." : "";
	problem(`No "${provider}" program found for the instant sender. Install the ${name} CLI (README, "You need") and sign in.${windows}`);
} else if (login?.status !== 0) {
	problem(`${provider} is not signed in. Run "${provider === "claude" ? "claude auth login" : "codex login"}" in a terminal.`);
} else {
	ok(`${provider} ${cli.stdout.trim().split("\n")[0]}, signed in (instant sender ${enabled ? "on" : "off"}, model ${model})`);
}
// Only a clear mix-up: Claude names and aliases ("haiku") for Codex, or a GPT model for Claude.
const claudeModel = /^(claude|sonnet|opus|haiku|fable)/.test(model);
if (provider === "codex" ? claudeModel : model.startsWith("gpt")) {
	problem(`instantSender.model "${model}" is not a ${provider} model. Set a ${provider} model in config.json.`);
}

// The dashboard, and the demo site in demo mode. Not running yet is only a warning.
const page = async (port: number) =>
	await fetch(`http://127.0.0.1:${port}/`, { signal: AbortSignal.timeout(5_000) })
		.then((response) => response.text())
		.catch(() => null);
const dashboard = await page(settings.port);
if (dashboard === null) warn(`The radar does not run on port ${settings.port}. Start it: pnpm run radar:start`);
else if (!dashboard.includes("<title>Berlin Flat Autopilot</title>")) fail(`Another program uses port ${settings.port}. Set another "port" in config.json.`);
else ok(`Dashboard: http://127.0.0.1:${settings.port}`);
if (settings.demoSite.enabled) {
	const demo = await page(settings.demoSite.port);
	if (demo === null) warn(`The demo site does not run on port ${settings.demoSite.port}. radar:start starts it, or run: pnpm run demo-site`);
	else if (!demo.includes("Demo site")) fail(`Another program uses port ${settings.demoSite.port}. Set another demoSite.port in config.json.`);
	else ok(`Demo site: http://127.0.0.1:${settings.demoSite.port}/`);
}
summary();
