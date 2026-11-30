import { spawn } from "node:child_process";
import { EventEmitter } from "node:events";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { enrich_listing, type ScrapedListing } from "./listing.ts";
import { stop_tree } from "./radar.ts";
import { start_sender } from "./sender.ts";
import { settings } from "./settings.ts";

vi.mock("node:child_process", () => ({ spawn: vi.fn(), spawnSync: vi.fn() }));
vi.mock("./radar.ts", async (original) => ({ ...(await original<typeof import("./radar.ts")>()), stop_tree: vi.fn() }));

const dir = fs.mkdtempSync(path.join(os.tmpdir(), "radar-sender-"));
fs.mkdirSync(path.join(dir, "logs"));
const lock = path.join(dir, "logs", "send-lock.txt");

// About 1 km from Alexanderplatz (the default office), 60 m², 1150 € warm: ideal.
const base: ScrapedListing = {
	source: "example-site",
	sourceId: "1",
	url: "https://example.com/1",
	title: "2 Zimmer Wohnung",
	kind: "flat",
	rentWarm: 1150,
	rentCold: null,
	sizeM2: 60,
	rooms: 2,
	address: "Mitte",
	postcode: "10119",
	lat: 52.5306,
	lon: 13.4122,
	availableFrom: null,
	availableTo: null,
	floor: null,
	description: null,
	sellerSince: null,
	wbs: null,
	publishedAt: null,
	imageUrls: [],
};
const flat = (sourceId: string, extra: Partial<ScrapedListing> = {}) =>
	enrich_listing({ ...base, sourceId, ...extra }, undefined, "x");

let child: EventEmitter & { kill: () => void; pid: number };
beforeEach(() => {
	settings.instantSender.enabled = true;
	settings.instantSender.provider = "claude";
	settings.instantSender.model = "claude-sonnet-5-5";
	vi.useFakeTimers({ toFake: ["Date"] });
	vi.setSystemTime(new Date(2030, 0, 15, 19, 0));
	child = Object.assign(new EventEmitter(), { kill: vi.fn(), pid: 4242 });
	vi.mocked(spawn).mockReset().mockReturnValue(child as never);
	vi.spyOn(console, "log").mockImplementation(() => {});
});

afterEach(() => {
	child.emit("exit", 0);
	fs.rmSync(lock, { force: true });
	vi.useRealTimers();
	vi.restoreAllMocks();
});

describe("start_sender", () => {
	it("starts one Sonnet run for new ideal flats only, and not again while it runs", () => {
		const fresh = flat("1");
		const seen = Object.assign(flat("2"), { sendStartedAt: "2030-01-15T17:00:00.000Z" });
		const contacted = Object.assign(flat("3"), { status: "contacted" as const });
		// A short let far away; a far permanent lease would be ideal.
		const far = flat("4", { lat: 52.6, lon: 13.2, availableTo: "2027-07-31" });
		const found = flat("5", { source: "agent-found" });
		start_sender([fresh, seen, contacted, far, found], dir, "C:/repo");
		expect(spawn).toHaveBeenCalledTimes(1);
		const [command, args, options] = vi.mocked(spawn).mock.calls[0]!;
		expect(command).toBe("claude");
		expect(args).toEqual(expect.arrayContaining(["--model", "claude-sonnet-5-5", "--effort", "high"]));
		expect(args[1]).toContain('"Instant send" section for these new ideal flats: example-site:1');
		expect(args[1]).not.toContain("example-site:2");
		expect(options).toMatchObject({ cwd: "C:/repo" });
		expect(fresh.sendStartedAt).not.toBeNull();
		expect(far.sendStartedAt).toBeNull();
		// Offers the scan agent added itself (POST /api/listings) get a message too.
		expect(args[1]).toContain("agent-found:5");
		expect(found.sendStartedAt).not.toBeNull();

		start_sender([flat("5")], dir, "C:/repo");
		expect(spawn).toHaveBeenCalledTimes(1);
		child.emit("exit", 0);
		start_sender([flat("5")], dir, "C:/repo");
		expect(spawn).toHaveBeenCalledTimes(2);
	});

	it("gives the flats back to the next run when the agent CLI cannot start", () => {
		const fresh = flat("1");
		start_sender([fresh], dir, "C:/repo");
		expect(fresh.sendStartedAt).not.toBeNull();
		child.emit("error", new Error("spawn claude ENOENT"));
		expect(fresh.sendStartedAt).toBeNull();
		start_sender([fresh], dir, "C:/repo");
		expect(spawn).toHaveBeenCalledTimes(2);
	});

	it("runs Codex instead when the user chose it", () => {
		settings.instantSender.provider = "codex";
		settings.instantSender.model = "gpt-test";
		start_sender([flat("1")], dir, "C:/repo");
		const [command, args, options] = vi.mocked(spawn).mock.calls[0]!;
		expect(command).toBe("codex");
		expect(args).toEqual([
			"exec",
			"--model",
			"gpt-test",
			"-c",
			"model_reasoning_effort=high",
			"--dangerously-bypass-approvals-and-sandbox",
			expect.stringContaining('"Instant send" section for these new ideal flats: example-site:1'),
		]);
		expect(options).toMatchObject({ cwd: "C:/repo" });
	});

	it("takes the 8 newest flats per run and leaves the rest for the next run", () => {
		const flats = Array.from({ length: 10 }, (_, i) =>
			Object.assign(flat(String(i)), { firstSeenAt: `2030-01-15T1${i}:00:00.000Z` }),
		);
		start_sender(flats, dir, "C:/repo");
		expect(flats.filter((item) => item.sendStartedAt !== null).map((item) => item.sourceId)).toEqual([
			"2", "3", "4", "5", "6", "7", "8", "9",
		]);
	});

	it("takes short lets first, the longest stay first", () => {
		const old = "2030-01-14T09:00:00.000Z";
		// A short let must cost up to 1000 € warm.
		const flats = [
			Object.assign(flat("8m", { rentWarm: 950 }), { flags: ["temporary"], stayMonths: 8, firstSeenAt: old }),
			Object.assign(flat("unknown", { rentWarm: 950 }), { flags: ["temporary"], stayMonths: null, firstSeenAt: old }),
			Object.assign(flat("24m"), { flags: ["fixed term"], stayMonths: 24, firstSeenAt: old }),
			...Array.from({ length: 8 }, (_, i) => Object.assign(flat(`p${i}`), { firstSeenAt: `2030-01-16T1${i}:00:00.000Z` })),
		];
		start_sender(flats, dir, "C:/repo");
		const ids = ["24m", "8m", "unknown", "p7", "p6", "p5", "p4", "p3"].map((id) => `example-site:${id}`);
		expect(vi.mocked(spawn).mock.calls[0]![1]![1]).toMatch(new RegExp(`flats: ${ids.join(", ")}$`));
	});

	it("takes WG rooms after flats: walkable rooms first, then the cheapest", () => {
		const old = "2030-01-14T09:00:00.000Z";
		const room = (sourceId: string, rentWarm: number, lat: number, lon: number) =>
			Object.assign(flat(sourceId, { kind: "room", title: "WG-Zimmer", sizeM2: 15, rentWarm, lat, lon }), { firstSeenAt: old });
		// About 1 km (15 min on foot) and Moritzplatz (32 min on foot) from Alexanderplatz.
		const flats = [
			room("far400", 400, 52.5037, 13.4107),
			room("near600", 600, 52.5306, 13.4122),
			room("near500", 500, 52.5306, 13.4122),
			room("far300", 300, 52.5037, 13.4107),
			Object.assign(flat("flat"), { firstSeenAt: old }),
		];
		start_sender(flats, dir, "C:/repo");
		const ids = ["flat", "near500", "near600", "far300", "far400"].map((id) => `example-site:${id}`);
		expect(vi.mocked(spawn).mock.calls[0]![1]![1]).toMatch(new RegExp(`flats: ${ids.join(", ")}$`));
	});

	it("waits while another agent holds the send lock, and at night", () => {
		fs.writeFileSync(lock, "batch");
		// A fresh lock by the test's clock, not by the real one.
		fs.utimesSync(lock, new Date(), new Date());
		const fresh = flat("1");
		start_sender([fresh], dir, "C:/repo");
		expect(spawn).not.toHaveBeenCalled();
		expect(fresh.sendStartedAt).toBeNull();

		fs.rmSync(lock);
		vi.setSystemTime(new Date(2030, 0, 15, 23, 30));
		start_sender([fresh], dir, "C:/repo");
		expect(spawn).not.toHaveBeenCalled();
	});

	it("deletes a send lock older than 3 hours (left by a crash) and starts", () => {
		fs.writeFileSync(lock, "2030-01-15T14:00Z scan workers");
		const old = new Date(Date.now() - 4 * 60 * 60_000);
		fs.utimesSync(lock, old, old);
		start_sender([flat("1")], dir, "C:/repo");
		expect(spawn).toHaveBeenCalledTimes(1);
		// The sender takes the lock with `wx`, which fails while a file exists.
		expect(fs.existsSync(lock)).toBe(false);
	});

	it("stops the sender and the programs it started after 45 minutes", () => {
		vi.useFakeTimers({ toFake: ["Date", "setTimeout", "clearTimeout"] });
		vi.setSystemTime(new Date(2030, 0, 15, 19, 0));
		start_sender([flat("1")], dir, "C:/repo");
		vi.advanceTimersByTime(45 * 60_000);
		expect(stop_tree).toHaveBeenCalledWith(4242);
	});

	it("does nothing while the instant sender is off in config.json", () => {
		settings.instantSender.enabled = false;
		const fresh = flat("1");
		start_sender([fresh], dir, "C:/repo");
		expect(spawn).not.toHaveBeenCalled();
		expect(fresh.sendStartedAt).toBeNull();
	});

	it("deletes a lock that the sender left behind, but not the lock of a scan", () => {
		start_sender([flat("1")], dir, "C:/repo");
		fs.writeFileSync(lock, "2030-01-22T14:40Z instant sender");
		child.emit("exit", 0);
		expect(fs.existsSync(lock)).toBe(false);

		child = Object.assign(new EventEmitter(), { kill: vi.fn(), pid: 4243 });
		vi.mocked(spawn).mockReturnValue(child as never);
		start_sender([flat("2")], dir, "C:/repo");
		fs.writeFileSync(lock, "2030-01-22T17:35Z scan workers");
		child.emit("exit", 0);
		expect(fs.existsSync(lock)).toBe(true);
	});

	it("saves the sender's process id while it runs, for radar:stop", () => {
		const pidFile = path.join(dir, "logs", "sender.pid");
		start_sender([flat("1")], dir, "C:/repo");
		expect(fs.readFileSync(pidFile, "utf8")).toBe("4242");
		// Its own process group on macOS and Linux, so radar:stop can stop the programs it started too.
		expect(vi.mocked(spawn).mock.calls[0]![2]).toMatchObject({ detached: process.platform !== "win32" });
		child.emit("exit", 0);
		expect(fs.existsSync(pidFile)).toBe(false);
	});
});
