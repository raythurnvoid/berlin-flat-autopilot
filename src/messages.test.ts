import { execFile, spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { afterEach, describe, expect, it } from "vitest";
import { read_messages, record_messages } from "./messages.ts";

const dir = fs.mkdtempSync(path.join(os.tmpdir(), "radar-messages-"));
const file = path.join(dir, "messages.json");

const message = (at: string, direction: "sent" | "received") => ({
	listingId: "example-site:100000001",
	direction,
	at,
	site: "example-site",
	from: direction === "sent" ? "Max Mustermann" : "Frau Beispiel",
	to: direction === "sent" ? "Frau Beispiel" : "Max Mustermann",
	text: "Guten Tag",
});

afterEach(() => fs.rmSync(file, { force: true }));

describe("read_messages", () => {
	it("reads messages oldest first", () => {
		const reply = message("2030-01-12T09:00:00.000Z", "received");
		const sent = message("2030-01-11T21:40:00.000Z", "sent");
		fs.writeFileSync(file, JSON.stringify({ messages: [reply, sent] }));
		expect(read_messages(file)).toEqual({ messages: [sent, reply], error: null });
	});

	it("shows no messages without a file", () => {
		expect(read_messages(path.join(dir, "missing.json"))).toEqual({ messages: [], error: null });
	});

	it("returns an error for a broken file instead of throwing", () => {
		fs.writeFileSync(file, JSON.stringify({ messages: [{ listingId: "x" }] }));
		const result = read_messages(file);
		expect(result.messages).toEqual([]);
		expect(result.error).toMatch(/^Could not read the messages file/);
	});
});

describe("record_messages", () => {
	it("adds new messages and skips ones already there", () => {
		const sent = message("2030-01-11T21:40:00.000Z", "sent");
		fs.writeFileSync(file, JSON.stringify({ messages: [sent] }));
		const reply = message("2030-01-12T09:00:00.000Z", "received");
		expect(record_messages(file, [sent, reply, reply])).toBe(1);
		expect(read_messages(file).messages).toEqual([sent, reply]);
	});

	it("takes over a lock left by a crashed agent and removes its own lock", () => {
		fs.writeFileSync(`${file}.lock`, "crashed");
		const old = new Date(Date.now() - 60_000);
		fs.utimesSync(`${file}.lock`, old, old);
		expect(record_messages(file, [message("2030-01-12T09:00:00.000Z", "received")])).toBe(1);
		expect(fs.existsSync(`${file}.lock`)).toBe(false);
	});

	it("loses no message when several agents record at the same time", async () => {
		const module_url = pathToFileURL(path.join(import.meta.dirname, "messages.ts")).href;
		const writers = Array.from({ length: 6 }, (_, writer) => {
			const entries = Array.from({ length: 5 }, (_, i) => message(`2030-01-12T0${writer}:0${i}:00.000Z`, "sent"));
			const code = `const { record_messages } = await import(${JSON.stringify(module_url)});
				for (const entry of ${JSON.stringify(entries)}) record_messages(${JSON.stringify(file)}, [entry]);`;
			return new Promise<void>((resolve, reject) =>
				execFile(process.execPath, ["--input-type=module", "-e", code], (error) => (error ? reject(error) : resolve())),
			);
		});
		await Promise.all(writers);
		expect(read_messages(file).messages).toHaveLength(30);
	}, 30_000);
});

describe("pnpm run record-messages", () => {
	it("reads a relative path from the folder pnpm was called in (INIT_CWD), not from the repo", () => {
		// A copy of the repo's code with its own personal folder, and a worker's folder with the message file.
		const repo = path.join(dir, "repo");
		fs.cpSync(import.meta.dirname, path.join(repo, "src"), { recursive: true });
		fs.symlinkSync(path.join(import.meta.dirname, "..", "node_modules"), path.join(repo, "node_modules"), "junction");
		fs.mkdirSync(path.join(dir, "repo-personal", "data"), { recursive: true });
		fs.writeFileSync(path.join(dir, "repo-personal", "config.json"), "{}");
		const lane = path.join(dir, "lane");
		fs.mkdirSync(lane);
		fs.writeFileSync(path.join(lane, "new.json"), JSON.stringify([message("2030-01-11T21:40:00.000Z", "sent")]));
		const env = { ...process.env, VITEST: "", INIT_CWD: lane };
		const result = spawnSync(process.execPath, [path.join(repo, "src", "record-messages.ts"), "new.json"], { cwd: repo, encoding: "utf8", env });
		// Remove the link first, so deleting the test folder never reaches the real node_modules.
		fs.unlinkSync(path.join(repo, "node_modules"));
		expect(result.stdout, result.stderr).toContain("Added 1 message(s).");
	});
});
