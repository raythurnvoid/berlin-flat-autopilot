// One Playwriter wrapper for all scan lanes. Run it in bash (Git Bash on Windows) from your lane folder: the session is made there,
// so its id (.pw-session) and the files your page code writes stay in that folder. L=<main checkout>/src/lane/lane.sh
//   bash $L pw new <lane>          own session, tab group scan-<lane>
//   bash $L pw tab <url>           open your own tab (state.tab) or reuse it, start the page load
//   bash $L pw run <file.js> [--timeout ms] [--no-front] [name=value ...]
//                                  run a code file; it gets ARGS = { name: "value" }
//   bash $L pw eval '<code>' [--timeout ms] [--no-front]
//   bash $L pw end                 close your tab and delete your session
// "run" and "eval" first bring state.tab to the front in a call of its own (up to 3 tries), because all lanes
// share one browser window and reads in a background tab hang (browser.md).
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { CONFIG_FILE, REPO_DIR, settings } from "../settings.ts";

const BIN = path.join(REPO_DIR, "node_modules/playwriter/bin.js");
// lane.sh sets LANE_DIR; pnpm sets INIT_CWD to the folder it was called from.
export const LANE_DIR = process.env.LANE_DIR ?? process.env.INIT_CWD ?? process.cwd();
const SESSION_FILE = path.join(LANE_DIR, ".pw-session");

// Lines the CLI prints on every call. Filter only these exact phrases: post text can contain "Tip:" too.
const NOISE = /is outdated \(extension|Tip: Need stealth|to control a browser in the cloud|^run playwriter skill/;

function cli(args: string[], timeoutMs: number): { ok: boolean; out: string } {
	const result = spawnSync(process.execPath, [BIN, ...args], { cwd: LANE_DIR, encoding: "utf8", timeout: timeoutMs + 30_000 });
	const out = `${result.stdout ?? ""}${result.stderr ?? ""}`
		.split("\n")
		.filter((line) => !NOISE.test(line))
		.join("\n")
		.trim();
	const ok = result.status === 0 && !/^Error executing code|Code execution timed out/m.test(out);
	return { ok, out };
}

function session(): string {
	if (!fs.existsSync(SESSION_FILE)) throw new Error(`No session in ${LANE_DIR}. Run: pw.ts new <lane>`);
	return fs.readFileSync(SESSION_FILE, "utf8").trim();
}

// Run page code in the lane's session. The code goes through a file (-f): no quote or newline trouble in the shell.
export function pw(code: string, timeoutMs = 5000): { ok: boolean; out: string } {
	const file = path.join(LANE_DIR, ".pw-call.js");
	fs.writeFileSync(file, code);
	return cli(["-s", session(), "--timeout", String(timeoutMs), "-f", file], timeoutMs);
}

// Run page code that ends with `return <value>`. The value comes back through a file in the lane folder, because
// the CLI cuts long console output (about 5,000 characters).
export function pw_value<T>(code: string, timeoutMs: number): { ok: boolean; out: string; value: T | null } {
	const file = path.join(LANE_DIR, ".pw-value.json");
	fs.rmSync(file, { force: true });
	const r = pw(
		`const value = await (async () => {\n${code}\n})();\nrequire("fs").writeFileSync(${JSON.stringify(file.replaceAll("\\", "/"))}, JSON.stringify(value));`,
		timeoutMs,
	);
	return { ...r, value: fs.existsSync(file) ? (JSON.parse(fs.readFileSync(file, "utf8")) as T) : null };
}

// Bring the lane's own tab to the front, in a call of its own. With 6 lanes it can take up to 40 s.
export function front(): boolean {
	for (let attempt = 1; attempt <= 3; attempt++) {
		const r = pw('if (!state.tab || state.tab.isClosed()) throw new Error("no own tab: run pw.ts tab <url> first"); await state.tab.bringToFront(); console.log("front")', 40_000);
		if (r.ok) return true;
		if (r.out.includes("no own tab")) throw new Error(r.out);
	}
	return false;
}

// Open the lane's own tab once (newPage is slow with many lanes) and start loading the url without waiting.
export function open_tab(url: string): { ok: boolean; out: string } {
	const code = `if (!state.tab || state.tab.isClosed()) state.tab = await context.newPage();
state.tab.goto(${JSON.stringify(url)}, { waitUntil: "commit" }).catch(() => {});
console.log("loading");`;
	let r = pw(code, 40_000);
	if (!r.ok) r = pw(code, 40_000);
	return r;
}

function main(argv: string[]) {
	const [command = "", first = "", ...rest] = argv;
	const timeoutAt = argv.indexOf("--timeout");
	const timeout = timeoutAt >= 0 ? Number(argv[timeoutAt + 1]) : 5000;
	if (command === "new") {
		if (!first) throw new Error("Give the lane name: pw.ts new <lane>");
		const { browserId } = settings;
		// The id from `playwriter browser list` (browser.md). The email alone is not enough for a new session.
		if (!browserId) throw new Error(`Set "browserId" in ${CONFIG_FILE} (see references/browser.md)`);
		const r = cli(["session", "new", "--browser", browserId, "--tab-group", `scan-${first}`], 30_000);
		// It can print no id (browser.md): then find the session of this folder in the list.
		let id = /Session (\S+) created/.exec(r.out)?.[1];
		if (!id) {
			const list = cli(["session", "list"], 30_000).out.split("\n");
			id = list.find((line) => line.includes(`scan-${first}`) && line.includes(path.basename(LANE_DIR)))?.split(/\s+/)[0];
		}
		if (!id) throw new Error(`No session made:\n${r.out}`);
		fs.writeFileSync(SESSION_FILE, id);
		console.log(`session ${id} for ${LANE_DIR}`);
	} else if (command === "tab") {
		const r = open_tab(first);
		console.log(r.out);
		if (!r.ok) process.exitCode = 1;
	} else if (command === "run" || command === "eval") {
		const args: Record<string, string> = {};
		for (const arg of rest) {
			const m = /^(\w+)=([\s\S]*)$/.exec(arg);
			if (m) args[m[1]!] = m[2]!;
		}
		const body = command === "run" ? fs.readFileSync(path.resolve(LANE_DIR, first), "utf8") : first;
		if (!argv.includes("--no-front") && !front()) {
			console.log("Could not bring your tab to the front (3 tries). Try again in a minute.");
			process.exitCode = 1;
			return;
		}
		const r = pw(`const ARGS = ${JSON.stringify(args)};\n${body}`, timeout);
		console.log(r.out);
		if (!r.ok) process.exitCode = 1;
	} else if (command === "end") {
		const id = session();
		console.log(pw("if (state.tab && !state.tab.isClosed()) await state.tab.close(); console.log('tab closed')", 20_000).out);
		console.log(cli(["session", "delete", id], 30_000).out);
		fs.rmSync(SESSION_FILE, { force: true });
		fs.rmSync(path.join(LANE_DIR, ".pw-call.js"), { force: true });
		fs.rmSync(path.join(LANE_DIR, ".pw-value.json"), { force: true });
	} else {
		console.log("Commands: new <lane> | tab <url> | run <file.js> [--timeout ms] [--no-front] [name=value ...] | eval '<code>' | end");
		process.exitCode = 1;
	}
}

if (import.meta.main) main(process.argv.slice(2));
