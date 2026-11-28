// Prints how well each source worked, so an agent can see what to improve.
// Run: vp env exec pnpm run health
import fs from "node:fs";
import path from "node:path";
import type { Listing } from "./listing.ts";
import { read_store } from "./store.ts";
import { PERSONAL_DIR } from "./settings.ts";

const LOG_FILE = path.join(PERSONAL_DIR, "logs", "radar.log");
const IMAGES_DIR = path.join(PERSONAL_DIR, "data", "images");
const DAY_MS = 24 * 60 * 60 * 1000;

const STORE_FILE = path.join(PERSONAL_DIR, "data", "listings.json");
// The radar has not run yet, or this is a git worktree with no personal folder next to it. Fail loudly instead
// of printing an empty report.
if (!fs.existsSync(STORE_FILE)) {
	console.error(`No data at ${STORE_FILE}. Start the radar once (vp env exec pnpm start), and run this from the main checkout of the repo.`);
	process.exit(1);
}
const store = read_store(STORE_FILE);
const listings = Object.values(store.listings);

console.log("Sources (last run):");
for (const [name, source] of Object.entries(store.sources)) {
	// lastSeenAt is the time of the run that found the listing.
	const seen = listings.filter((listing) => listing.source === name && listing.lastSeenAt === source.checkedAt);
	const share = (test: (listing: Listing) => boolean) =>
		seen.length ? `${Math.round((seen.filter(test).length / seen.length) * 100)}%` : "-";
	console.log(`- ${name}: ${source.state}${source.message ? ` (${source.message})` : ""}, ${source.checkedAt}`);
	// A failed run keeps the count of the last good run.
	const found = `${source.count} cards found${source.state === "ok" ? "" : " in the last good run"}`;
	console.log(`  ${found}, ${seen.length} kept (in budget and recent)`);
	console.log(
		`  missing: size ${share((l) => l.sizeM2 === null)}, rooms ${share((l) => l.rooms === null)}, ` +
			`post date ${share((l) => l.publishedAt === null)}, place ${share((l) => l.lat === null)}, ` +
			`photos ${share((l) => l.images.length === 0)}; warm rent guessed ${share((l) => l.rentWarmEstimated)}`,
	);
}

// Log lines look like "<ISO time> <source>: <message>". Normal lines end with "found, N new".
const problems = new Map<string, number>();
const logText = fs.existsSync(LOG_FILE) ? fs.readFileSync(LOG_FILE, "utf8") : "";
for (const line of logText.split(/\r?\n/)) {
	const match = line.match(/^(\S+Z) ([^:]+): (.*)$/);
	if (!match || Date.parse(match[1]!) < Date.now() - DAY_MS || /found, \d+ new$/.test(match[3]!)) continue;
	const key = `${match[2]}: ${match[3]}`;
	problems.set(key, (problems.get(key) ?? 0) + 1);
}
console.log("\nProblems in the log (last 24 h):");
if (problems.size === 0) console.log("- none");
for (const [problem, count] of problems) console.log(`- ${count}x ${problem}`);

const folders = fs.existsSync(IMAGES_DIR) ? fs.readdirSync(IMAGES_DIR) : [];
let bytes = 0;
for (const folder of folders) {
	for (const file of fs.readdirSync(path.join(IMAGES_DIR, folder))) bytes += fs.statSync(path.join(IMAGES_DIR, folder, file)).size;
}
const byStatus: Record<string, number> = {};
for (const listing of listings) byStatus[listing.status] = (byStatus[listing.status] ?? 0) + 1;
console.log(
	`\nStore: ${listings.length} listings (${Object.entries(byStatus)
		.map(([status, count]) => `${count} ${status}`)
		.join(", ")}), photos ${folders.length} folders, ${Math.round(bytes / 1024 / 1024)} MB`,
);
