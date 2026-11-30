// Starts, stops or shows the radar in the background, so it keeps running after you close the terminal or the chat.
// In demo mode (demoSite.enabled in config.json) it starts and stops the demo site too.
// Logs: <personal>/logs/radar.log and demo-site.log. Process ids: <personal>/logs/radar.pid and demo-site.pid.
// Run: vp env exec pnpm run radar:start | radar:stop | radar:status
import { spawn, spawnSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { PERSONAL_DIR, REPO_DIR, settings } from "./settings.ts";

type App = { name: string; script: string; port: number; on: boolean };
// The demo site first, so the radar's first run finds it.
const APPS: App[] = [
	{ name: "demo-site", script: path.join(REPO_DIR, "src", "demo-site.ts"), port: settings.demoSite.port, on: settings.demoSite.enabled },
	{ name: "radar", script: path.join(REPO_DIR, "src", "main.ts"), port: settings.port, on: true },
];
const LOGS = path.join(PERSONAL_DIR, "logs");
const pid_file = (app: App) => path.join(LOGS, `${app.name}.pid`);
const log_file = (app: App) => path.join(LOGS, `${app.name}.log`);

// The command line of a running process, or "" when none runs with that id.
function command_line(pid: number) {
	const result =
		process.platform === "win32"
			? spawnSync("powershell.exe", ["-NoProfile", "-Command", `(Get-CimInstance Win32_Process -Filter "ProcessId=${pid}").CommandLine`], { encoding: "utf8" })
			: spawnSync("ps", ["-o", "args=", "-p", String(pid)], { encoding: "utf8" });
	return (result.stdout ?? "").trim();
}

// The id in the pid file, when that process still runs this app's script. Windows reuses process ids, so check.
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
// set its own account folder). A process that Windows starts gets the user's plain environment, so pass these on.
const ACCOUNT_VARS = ["CLAUDE_CONFIG_DIR", "CODEX_HOME"];

// Starts the app with its output in its log, and writes its process id. env: "NAME=value" items to add.
function launch(app: App, env: string[] = []) {
	const log = fs.openSync(log_file(app), "a");
	const extra = Object.fromEntries(env.map((item) => [item.slice(0, item.indexOf("=")), item.slice(item.indexOf("=") + 1)]));
	const child = spawn(process.execPath, [app.script], {
		cwd: REPO_DIR,
		detached: true,
		stdio: ["ignore", log, log],
		windowsHide: true,
		env: { ...process.env, ...extra },
	});
	fs.writeFileSync(pid_file(app), String(child.pid));
	child.unref();
}

// On Windows, a process started from an agent's shell can be closed together with that shell (job objects). Windows
// itself (WMI) starts this launcher, so the app keeps running after the chat ends. No window shows.
function launch_outside(app: App) {
	const quote = (text: string) => `'${text.replaceAll("'", "''")}'`;
	const env = ACCOUNT_VARS.filter((name) => process.env[name]).map((name) => ` "${name}=${process.env[name]}"`);
	const command = `"${process.execPath}" "${path.join(REPO_DIR, "src", "radar.ts")}" launch ${app.name}${env.join("")}`;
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

async function start() {
	fs.mkdirSync(LOGS, { recursive: true });
	for (const app of APPS.filter((item) => item.on)) {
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
		if (process.platform === "win32") launch_outside(app);
		else launch(app);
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
}

function stop() {
	for (const app of APPS) {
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
}

async function status() {
	for (const app of APPS.filter((item) => item.on)) {
		const pid = running_pid(app);
		const up = await answers(app.port);
		const where = `http://127.0.0.1:${app.port}/`;
		if (pid && up) console.log(`${app.name}: running (PID ${pid}), ${where}`);
		else if (pid) console.log(`${app.name}: starting or stuck (PID ${pid}, no answer on ${where}). Read ${log_file(app)}.`);
		else if (up) console.log(`${app.name}: something answers on ${where}, but not a process from radar:start.`);
		else console.log(`${app.name}: not running. Start it with: pnpm run radar:start`);
	}
}

const [command, name, ...env] = process.argv.slice(2);
if (command === "start") await start();
else if (command === "stop") stop();
else if (command === "status") await status();
else if (command === "launch") launch(APPS.find((app) => app.name === name)!, env);
else console.log("Use: radar.ts start | stop | status");
