import { spawn, spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterAll, describe, expect, it } from "vitest";
import { account_env, app_env, SENDER_PROMPT, stop_sender, take_lock, windows_arg } from "./radar.ts";

const dir = fs.mkdtempSync(path.join(os.tmpdir(), "radar-start-"));
afterAll(() => fs.rmSync(dir, { recursive: true, force: true }));

const alive = (pid: number) => {
	try {
		process.kill(pid, 0);
		return true;
	} catch {
		return false;
	}
};

describe("account_env", () => {
	it("saves the account folders of the shell, and gives the saved ones to a start with none (a logon task)", () => {
		const file = path.join(dir, "radar-env.json");
		expect(account_env(file, { CLAUDE_CONFIG_DIR: "/home/me/.claude-flats", PATH: "/bin" })).toEqual({ CLAUDE_CONFIG_DIR: "/home/me/.claude-flats" });
		expect(account_env(file, {})).toEqual({ CLAUDE_CONFIG_DIR: "/home/me/.claude-flats" });
		// A value in the shell wins, and is saved.
		expect(account_env(file, { CLAUDE_CONFIG_DIR: "/home/me/.claude", CODEX_HOME: "/home/me/.codex" })).toEqual({
			CLAUDE_CONFIG_DIR: "/home/me/.claude",
			CODEX_HOME: "/home/me/.codex",
		});
		expect(account_env(file, {})).toEqual({ CLAUDE_CONFIG_DIR: "/home/me/.claude", CODEX_HOME: "/home/me/.codex" });
	});
});

describe("app_env", () => {
	it("leaves out the chat agent's own variables, and keeps the sign-in settings and account folders", () => {
		const chat = {
			PATH: "/bin",
			CLAUDECODE: "1",
			CLAUDE_CODE_ENTRYPOINT: "cli",
			CLAUDE_CODE_SESSION_ID: "s",
			CODEX_THREAD_ID: "x",
			T3CODE_THREAD_ID: "t",
			INIT_CWD: "/tmp",
			CODEX_HOME: "/home/me/.codex",
			CLAUDE_CODE_OAUTH_TOKEN: "token",
			CLAUDE_CODE_USE_BEDROCK: "1",
		};
		expect(app_env(chat, { CLAUDE_CONFIG_DIR: "/home/me/.claude" })).toEqual({
			PATH: "/bin",
			CODEX_HOME: "/home/me/.codex",
			CLAUDE_CODE_OAUTH_TOKEN: "token",
			CLAUDE_CODE_USE_BEDROCK: "1",
			CLAUDE_CONFIG_DIR: "/home/me/.claude",
		});
	});
});

describe("windows_arg", () => {
	it.runIf(process.platform === "win32")("keeps a value that ends with a backslash whole on a Windows command line", () => {
		const value = "CLAUDE_CONFIG_DIR=C:\\Users\\me\\.claude\\";
		// Node joins the arguments as they are, so the line is the same as the one launch_outside makes.
		const result = spawnSync(process.execPath, ["-p", "JSON.stringify(process.argv.slice(1))", windows_arg(value), windows_arg("next")], {
			encoding: "utf8",
			windowsVerbatimArguments: true,
		});
		expect(JSON.parse(result.stdout)).toEqual([value, "next"]);
	});
});

describe("radar:stop", () => {
	it("works while config.json is wrong", () => {
		// A copy of the repo's code, with a wrong config.json in its personal folder.
		const repo = path.join(dir, "repo");
		fs.cpSync(path.join(import.meta.dirname), path.join(repo, "src"), { recursive: true });
		fs.symlinkSync(path.join(import.meta.dirname, "..", "node_modules"), path.join(repo, "node_modules"), "junction");
		fs.mkdirSync(path.join(dir, "repo-personal"));
		fs.writeFileSync(path.join(dir, "repo-personal", "config.json"), '{ "port": "not a number" }');
		// Without VITEST, settings.ts reads that config.json.
		const env = { ...process.env, VITEST: "" };
		const result = spawnSync(process.execPath, [path.join(repo, "src", "radar.ts"), "stop"], { encoding: "utf8", env });
		// Remove the link first, so deleting the test folder never reaches the real node_modules.
		fs.unlinkSync(path.join(repo, "node_modules"));
		expect(result.stderr).toBe("");
		expect(result.stdout).toContain("radar: not running");
	});
});

describe("take_lock", () => {
	it("lets only one radar:start run at a time, and takes over a lock left by a crashed start", () => {
		const lock = path.join(dir, "radar-start.lock");
		expect(take_lock(lock)).toBe(true);
		expect(take_lock(lock)).toBe(false);
		const old = new Date(Date.now() - 16 * 60_000);
		fs.utimesSync(lock, old, old);
		expect(take_lock(lock)).toBe(true);
		expect(take_lock(lock)).toBe(false);
	});
});

describe("stop_sender", () => {
	const pidFile = path.join(dir, "sender.pid");
	const lock = path.join(dir, "send-lock.txt");

	it("stops a running sender and the programs it started, and deletes its lock", async () => {
		// A fake sender with the sender's prompt in its command line, and a program it started. On Windows that program
		// is detached: else Node ends it with its parent anyway, and the test would not show that the whole tree stops.
		const childFile = path.join(dir, "child.pid");
		const code = `const c = require("child_process").spawn(process.execPath, ["-e", "setInterval(() => {}, 1000)"], { stdio: "ignore", detached: process.platform === "win32" });
require("fs").writeFileSync(${JSON.stringify(childFile)}, String(c.pid)); setInterval(() => {}, 1000);`;
		const sender = spawn(process.execPath, ["-e", code, SENDER_PROMPT], { stdio: "ignore", detached: process.platform !== "win32" });
		const exited = new Promise((resolve) => sender.on("exit", resolve));
		for (let i = 0; i < 100 && !fs.existsSync(childFile); i++) await new Promise((resolve) => setTimeout(resolve, 50));
		const child = Number(fs.readFileSync(childFile, "utf8"));
		fs.writeFileSync(pidFile, String(sender.pid));
		fs.writeFileSync(lock, "2030-01-22T14:40Z instant sender");

		try {
			expect(stop_sender(pidFile, lock)).toBe(sender.pid);
			await exited;
			for (let i = 0; i < 100 && alive(child); i++) await new Promise((resolve) => setTimeout(resolve, 50));
			expect(alive(child)).toBe(false);
			expect(fs.existsSync(pidFile)).toBe(false);
			expect(fs.existsSync(lock)).toBe(false);
		} finally {
			// When the test fails, do not leave the fake programs running.
			for (const pid of [sender.pid!, child]) if (alive(pid)) process.kill(pid);
		}
	}, 20_000);

	it("leaves a process alone that is not the sender, and a scan's lock", () => {
		fs.writeFileSync(pidFile, String(process.pid));
		fs.writeFileSync(lock, "2030-01-22T17:35Z scan workers");
		expect(stop_sender(pidFile, lock)).toBe(null);
		expect(alive(process.pid)).toBe(true);
		expect(fs.existsSync(pidFile)).toBe(false);
		expect(fs.existsSync(lock)).toBe(true);
	});
});
