import { spawn, type ChildProcess } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { ideal_misses } from "./ideal.ts";
import type { Listing } from "./listing.ts";
import { SENDER_PROMPT, stop_tree } from "./radar.ts";
import { settings } from "./settings.ts";

// A sender that runs longer is stuck; kill it so later flats get a sender.
const TIME_LIMIT_MS = 45 * 60_000;
// SKILL.md step 4: another agent is sending while send-lock.txt is less than 3 hours old.
const LOCK_MAX_AGE_MS = 3 * 60 * 60_000;
const MAX_FLATS_PER_RUN = 8;

let sender: ChildProcess | null = null;

// Ideal flats that no sender has seen yet. Offers the scan agent added itself count too: the message asks for the
// facts a post leaves out.
export function new_ideal_flats(listings: Listing[]) {
	return listings.filter(
		(listing) =>
			listing.status === "new" &&
			listing.sendStartedAt === null &&
			ideal_misses(listing).length === 0,
	);
}

// The command that runs the sender with the agent CLI the user chose. Nobody watches the run, so it has all
// permissions and asks nothing. Spawn runs it with no shell: on Windows it must be a native .exe (a codex.cmd from
// npm does not start; README, "You need").
function sender_command(provider: "claude" | "codex", model: string, prompt: string): [string, string[]] {
	if (provider === "codex") {
		// The config value is read as TOML; a plain word that is not TOML is used as text.
		return ["codex", ["exec", "--model", model, "-c", "model_reasoning_effort=high", "--dangerously-bypass-approvals-and-sandbox", prompt]];
	}
	return ["claude", ["-p", prompt, "--model", model, "--effort", "high", "--dangerously-skip-permissions"]];
}

// Landlords answer the first people who write, so a new ideal flat gets a message within minutes, not at the next
// scan. This starts one agent run (Claude Code or Codex) that follows the skill's "Instant send" section. Flats it skips
// for now (for example a login only the user can do) stay "new" for the next scan. The caller saves the store.
export function start_sender(listings: Listing[], personalDir: string, repoDir: string) {
	// No sends at night (instantSender.fromHour and toHour in config.json, the PC's time).
	const { enabled, provider, model, fromHour, toHour } = settings.instantSender;
	const hour = new Date().getHours();
	if (!enabled || sender || hour < fromHour || hour >= toHour) return;
	const lock = path.join(personalDir, "logs", "send-lock.txt");
	if (fs.existsSync(lock)) {
		if (Date.now() - fs.statSync(lock).mtimeMs < LOCK_MAX_AGE_MS) return;
		// An older lock was left by an agent that crashed. Delete it: the sender takes the lock only when no file exists.
		fs.rmSync(lock, { force: true });
	}
	// Short lets and fixed terms first, the longest stay first, then the newest. At most 8 per run, so a run ends well
	// inside its time limit. The rest wait for the next radar run: a
	// rule change can make many flats ideal at once.
	// WG rooms come after flats: first rooms up to 25 min on foot, then the cheapest.
	const stay = (listing: Listing) =>
		listing.flags.includes("temporary") || listing.flags.includes("fixed term") ? (listing.stayMonths ?? 0) : -1;
	const roomRank = (listing: Listing) =>
		listing.kind !== "room" ? 0 : listing.walkMin !== null && listing.walkMin <= 25 ? 1 : 2;
	const flats = new_ideal_flats(listings)
		.sort(
			(a, b) =>
				roomRank(a) - roomRank(b) ||
				(a.kind === "room" ? (a.rentWarm ?? Infinity) - (b.rentWarm ?? Infinity) : stay(b) - stay(a)) ||
				b.firstSeenAt.localeCompare(a.firstSeenAt),
		)
		.slice(0, MAX_FLATS_PER_RUN);
	if (flats.length === 0) return;

	const now = new Date().toISOString();
	for (const flat of flats) flat.sendStartedAt = now;
	const ids = flats.map((flat) => flat.id).join(", ");
	const prompt = `${SENDER_PROMPT} Read .agents/skills/flat-radar/SKILL.md and follow its "Instant send" section for these new ideal flats: ${ids}`;
	const log = fs.openSync(path.join(personalDir, "logs", "sender.log"), "a");
	fs.writeSync(log, `\n${now} start: ${ids}\n`);
	const [command, args] = sender_command(provider, model, prompt);
	// On macOS and Linux the sender gets its own process group, so radar:stop can stop it with all the programs it
	// started (src/radar.ts). On Windows radar:stop stops its process tree.
	const detached = process.platform !== "win32";
	const child = spawn(command, args, { cwd: repoDir, stdio: ["ignore", log, log], windowsHide: true, detached });
	sender = child;
	fs.closeSync(log);
	// The radar does not stop its children when it stops, so radar:stop reads this file.
	const pidFile = path.join(personalDir, "logs", "sender.pid");
	if (child.pid) fs.writeFileSync(pidFile, String(child.pid));
	// Stop the programs it started too (a browser session, a shell), as radar:stop does.
	const timer = setTimeout(() => child.pid && stop_tree(child.pid), TIME_LIMIT_MS);
	const done = (result: string) => {
		clearTimeout(timer);
		sender = null;
		fs.rmSync(pidFile, { force: true });
		// A sender that forgets to delete its own lock blocks the next senders for 3 hours.
		try {
			if (fs.readFileSync(lock, "utf8").includes("instant sender")) fs.rmSync(lock);
		} catch {}
		console.log(`${new Date().toISOString()} sender: ${result}`);
	};
	child.on("exit", (code) => done(`ended with code ${code} (${ids})`));
	child.on("error", (error) => {
		// The agent never ran (no CLI, a wrong path): nothing was sent, so the next radar run tries these flats again.
		for (const flat of flats) flat.sendStartedAt = null;
		done(`could not start: ${error.message}`);
	});
	console.log(`${now} sender: started for ${ids}`);
}
