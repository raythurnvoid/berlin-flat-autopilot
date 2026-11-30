// Starts, stops or shows the radar in the background, so it keeps running after you close the terminal or the chat.
// In demo mode (demoSite.enabled in config.json) it starts and stops the demo site too. Stop also stops a running
// instant sender.
// Logs: <personal>/logs/radar.log and demo-site.log. Process ids: <personal>/logs/radar.pid and demo-site.pid, and
// sender.pid while the instant sender runs (src/sender.ts).
// Run: pnpm run radar:start | radar:stop | radar:status
import { spawn, spawnSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { PERSONAL_DIR, REPO_DIR } from "./paths.ts";
import type { Settings } from "./settings.ts";

// The start of the instant sender's prompt (src/sender.ts). radar:stop finds the sender's process by it.
export const SENDER_PROMPT = "You are the instant sender of the Berlin flat autopilot.";

type App = { name: string; script: string; port: number; on: boolean };
// The demo site first, so the radar's first run finds it. Without settings (radar:stop) the ports are unknown.
function apps(settings?: Settings): App[] {
	return [
		{ name: "demo-site", script: path.join(REPO_DIR, "src", "demo-site.ts"), port: settings?.demoSite.port ?? 0, on: settings?.demoSite.enabled ?? true },
		{ name: "radar", script: path.join(REPO_DIR, "src", "main.ts"), port: settings?.port ?? 0, on: true },
	];
}
// Only start and status read config.json: radar:stop must work while config.json is wrong.
const apps_with_settings = async () => apps((await import("./settings.ts")).settings);
const LOGS = path.join(PERSONAL_DIR, "logs");
const pid_file = (app: App) => path.join(LOGS, `${app.name}.pid`);
const log_file = (app: App) => path.join(LOGS, `${app.name}.log`);

// The command line of a running process, or "" when none runs with that id.
function command_line(pid: number) {
	const result =
		process.platform === "win32"
			? spawnSync("powershell.exe", ["-NoProfile", "-Command", `(Get-CimInstance Win32_Process -Filter "ProcessId=${pid}").CommandLine`], { encoding: "utf8" })
			: // -ww: the whole line, never cut to the terminal width.
				spawnSync("ps", ["-ww", "-o", "command=", "-p", String(pid)], { encoding: "utf8" });
	return (result.stdout ?? "").trim();
}

// The id in the pid file, when that process still runs this app's script. Process ids are reused, so check.
function running_pid(app: App) {
	if (!fs.existsSync(pid_file(app))) return null;
	const pid = Number(fs.readFileSync(pid_file(app), "utf8"));
	const norm = (text: string) => text.replaceAll("\\", "/").toLowerCase();
	return pid > 0 && norm(command_line(pid)).includes(norm(app.script)) ? pid : null;
}

const answers = (port: number) =>
	fetch(`http://127.0.0.1:${port}/`, { signal: AbortSignal.timeout(3_000) }).then(
		() => true,
		() => false,
	);

// The instant sender must use the same Claude Code and Codex accounts as the shell that runs radar:start (T3 Code can
// set its own account folder). A logon task (Windows) or a LaunchAgent (macOS) has no such shell. So radar:start saves
// these values in the file and uses the saved ones when the shell has none. Delete the file to forget them.
const ACCOUNT_VARS = ["CLAUDE_CONFIG_DIR", "CODEX_HOME"];
export function account_env(file: string, env: NodeJS.ProcessEnv = process.env): Record<string, string> {
	const saved = (fs.existsSync(file) ? JSON.parse(fs.readFileSync(file, "utf8")) : {}) as Record<string, string>;
	const values = { ...saved };
	for (const name of ACCOUNT_VARS) if (env[name]) values[name] = env[name];
	if (JSON.stringify(values) !== JSON.stringify(saved)) fs.writeFileSync(file, JSON.stringify(values, null, "\t"));
	return values;
}

// The environment of the radar and the demo site. A chat's agent and T3 Code set their own variables (CLAUDECODE,
// CLAUDE_CODE_SESSION_ID, CODEX_THREAD_ID, T3CODE_THREAD_ID, ...); the radar and its instant sender must not get them,
// or the sender acts as a part of that chat. The sign-in settings stay (a token from `claude setup-token`, Bedrock or
// Vertex, the Git Bash path), and so do the account folders. pnpm's own variables (INIT_CWD, npm_*) belong to the
// `radar:start` run, not to later commands.
const SIGN_IN_VARS = /^(CLAUDE_CODE_OAUTH_TOKEN|CLAUDE_CODE_GIT_BASH_PATH|CLAUDE_CODE_USE_\w+|CLAUDE_CODE_SKIP_\w+_AUTH|CODEX_API_KEY)$/;
const CHAT_VARS = /^(CLAUDECODE$|CLAUDE_CODE_|CLAUDE_PID$|CLAUDE_EFFORT$|CLAUDE_AGENT_SDK_|CODEX_|T3CODE_|INIT_CWD$|npm_)/;
export function app_env(env: NodeJS.ProcessEnv, account: Record<string, string>) {
	const kept = Object.entries(env).filter(([name]) => ACCOUNT_VARS.includes(name) || SIGN_IN_VARS.test(name) || !CHAT_VARS.test(name));
	return { ...Object.fromEntries(kept), ...account };
}

// One argument for a Windows command line, in quotes. Backslashes before the closing quote are doubled: else `\"`
// counts as a quote inside the text (an account folder like "C:\Users\me\.claude\").
export const windows_arg = (text: string) => `"${text.replace(/\\+$/, (slashes) => slashes + slashes)}"`;

// Two starts at the same time would both launch the app, and the pid file could get the id of the one that died.
// Returns false while another start holds the lock. A lock older than 15 minutes is left by a start that crashed.
export function take_lock(file: string, maxAgeMs = 15 * 60_000): boolean {
	try {
		fs.writeFileSync(file, String(process.pid), { flag: "wx" });
		return true;
	} catch (error) {
		if ((error as NodeJS.ErrnoException).code !== "EEXIST") throw error;
		const lockedAt = fs.statSync(file, { throwIfNoEntry: false })?.mtimeMs ?? 0;
		if (Date.now() - lockedAt < maxAgeMs) return false;
		fs.rmSync(file, { force: true });
		return take_lock(file, maxAgeMs);
	}
}

// Starts the app with its output in its log, and writes its process id. It runs in its own session (detached), so it
// keeps running when the terminal or the chat closes.
function launch(app: App, env: Record<string, string>) {
	const log = fs.openSync(log_file(app), "a");
	const child = spawn(process.execPath, [app.script], {
		cwd: REPO_DIR,
		detached: true,
		stdio: ["ignore", log, log],
		windowsHide: true,
		env: app_env(process.env, env),
	});
	fs.writeFileSync(pid_file(app), String(child.pid));
	child.unref();
}

// On Windows, a process started from an agent's shell can be closed together with that shell (job objects). Windows
// itself (WMI) starts this launcher, so the app keeps running after the chat ends. No window shows. A process that
// Windows starts gets the user's plain environment, so the account values go along as arguments.
function launch_outside(app: App, env: Record<string, string>) {
	const quote = (text: string) => `'${text.replaceAll("'", "''")}'`;
	const values = Object.entries(env).map(([name, value]) => ` ${windows_arg(`${name}=${value}`)}`);
	const command = `"${process.execPath}" "${path.join(REPO_DIR, "src", "radar.ts")}" launch ${app.name}${values.join("")}`;
	const script = [
		"$startup = New-CimInstance -ClassName Win32_ProcessStartup -ClientOnly -Property @{ ShowWindow = [uint16]0 }",
		`$result = Invoke-CimMethod -ClassName Win32_Process -MethodName Create -Arguments @{ CommandLine = ${quote(command)}; CurrentDirectory = ${quote(REPO_DIR)}; ProcessStartupInformation = $startup }`,
		"exit $result.ReturnValue",
	].join("\n");
	const result = spawnSync("powershell.exe", ["-NoProfile", "-NonInteractive", "-EncodedCommand", Buffer.from(script, "utf16le").toString("base64")], {
		encoding: "utf8",
	});
	if (result.status !== 0) throw new Error(`Windows could not start ${app.name} (code ${result.status}). ${result.stderr ?? ""}`);
}

// Stops a process and the programs it started: its process group on macOS and Linux (the sender gets its own,
// src/sender.ts), its process tree on Windows.
export function stop_tree(pid: number) {
	if (process.platform === "win32") spawnSync("taskkill", ["/PID", String(pid), "/T", "/F"], { windowsHide: true });
	else {
		try {
			process.kill(-pid, "SIGTERM");
		} catch {}
	}
}

// The instant sender is a child of the radar, but it keeps running when the radar stops, and its send lock would
// block the next senders for hours. Stops it and deletes its lock. Returns its id, or null when none ran.
export function stop_sender(pidFile: string, lockFile: string) {
	if (!fs.existsSync(pidFile)) return null;
	const pid = Number(fs.readFileSync(pidFile, "utf8"));
	// Process ids are reused: stop it only while it still runs the sender's prompt.
	const running = pid > 0 && command_line(pid).includes(SENDER_PROMPT);
	if (running) stop_tree(pid);
	fs.rmSync(pidFile, { force: true });
	try {
		if (fs.readFileSync(lockFile, "utf8").includes("instant sender")) fs.rmSync(lockFile);
	} catch {}
	return running ? pid : null;
}

async function start() {
	fs.mkdirSync(LOGS, { recursive: true });
	const lock = path.join(LOGS, "radar-start.lock");
	if (!take_lock(lock)) {
		console.log(`Another radar:start is running. Wait a minute, then run: pnpm run radar:status (or delete ${lock} if no start runs).`);
		process.exitCode = 1;
		return;
	}
	try {
		const env = account_env(path.join(LOGS, "radar-env.json"));
		for (const app of (await apps_with_settings()).filter((item) => item.on)) {
			const running = running_pid(app);
			if (running) {
				console.log(`${app.name}: already running (PID ${running}), http://127.0.0.1:${app.port}/`);
				continue;
			}
			if (await answers(app.port)) {
				console.log(`${app.name}: port ${app.port} is in use by another program. Stop that program, or set another port in config.json.`);
				process.exitCode = 1;
				continue;
			}
			fs.rmSync(pid_file(app), { force: true });
			if (process.platform === "win32") launch_outside(app, env);
			else launch(app, env);
			// A start takes a few seconds; on a busy PC much longer.
			let up = false;
			for (let i = 0; i < 60 && !up; i++) {
				await new Promise((resolve) => setTimeout(resolve, 1_000));
				up = await answers(app.port);
			}
			const pid = running_pid(app);
			if (up) console.log(`${app.name}: running (PID ${pid}), http://127.0.0.1:${app.port}/`);
			else {
				console.log(`${app.name}: no answer on port ${app.port} after 60 s. Check "pnpm run radar:status" in a minute, and read ${log_file(app)}.`);
				process.exitCode = 1;
			}
		}
	} finally {
		fs.rmSync(lock, { force: true });
	}
}

function stop() {
	for (const app of apps()) {
		const pid = running_pid(app);
		if (!pid) {
			console.log(`${app.name}: not running (no process from radar:start)`);
			continue;
		}
		// Stop only this process, never its tree: the shared Playwriter relay can be its child (operations.md).
		process.kill(pid);
		fs.rmSync(pid_file(app), { force: true });
		console.log(`${app.name}: stopped (PID ${pid})`);
	}
	// After the radar, so it cannot start a new sender.
	const sender = stop_sender(path.join(LOGS, "sender.pid"), path.join(LOGS, "send-lock.txt"));
	if (sender) console.log(`instant sender: stopped (PID ${sender})`);
}

async function status() {
	for (const app of (await apps_with_settings()).filter((item) => item.on)) {
		const pid = running_pid(app);
		const up = await answers(app.port);
		const where = `http://127.0.0.1:${app.port}/`;
		if (pid && up) console.log(`${app.name}: running (PID ${pid}), ${where}`);
		else if (pid) console.log(`${app.name}: starting or stuck (PID ${pid}, no answer on ${where}). Read ${log_file(app)}.`);
		else if (up) console.log(`${app.name}: something answers on ${where}, but not a process from radar:start.`);
		else console.log(`${app.name}: not running. Start it with: pnpm run radar:start`);
	}
	const senderPid = path.join(LOGS, "sender.pid");
	const sender = fs.existsSync(senderPid) ? Number(fs.readFileSync(senderPid, "utf8")) : 0;
	if (sender > 0 && command_line(sender).includes(SENDER_PROMPT)) console.log(`instant sender: running (PID ${sender}), log: ${path.join(LOGS, "sender.log")}`);
}

if (import.meta.main) {
	const [command, name, ...env] = process.argv.slice(2);
	if (command === "start") await start();
	else if (command === "stop") stop();
	else if (command === "status") await status();
	else if (command === "launch") {
		// From launch_outside: "NAME=value" items to add to the environment.
		const values = Object.fromEntries(env.map((item) => [item.slice(0, item.indexOf("=")), item.slice(item.indexOf("=") + 1)]));
		launch(apps().find((app) => app.name === name)!, values);
	} else console.log("Use: radar.ts start | stop | status");
}
