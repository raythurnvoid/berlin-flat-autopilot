import fs from "node:fs";
import path from "node:path";
import { z } from "zod";

export const REPO_DIR = path.resolve(import.meta.dirname, "..");
// Personal files (config, data, logs) live in a folder next to the repo, never inside it, so no commit can take
// them. For a repo in "berlin-flat-autopilot" it is "berlin-flat-autopilot-personal".
export const PERSONAL_DIR = path.resolve(REPO_DIR, "..", `${path.basename(REPO_DIR)}-personal`);
export const CONFIG_FILE = path.join(PERSONAL_DIR, "config.json");

// The search rules. personal-template/config.json shows them all; a missing value takes the default below.
// Strict objects: a typo in a field name is an error, not a silent default.
const port = z.number().int().min(1).max(65535);
const hour = z.number().int().min(0).max(24);
const Settings = z.strictObject({
	// Email of the browser profile (Chrome or Edge) with the Playwriter extension. Sources that need your login are read there.
	browserEmail: z.string().default(""),
	// Playwriter id of the same profile ("install:Chrome:..." or "install:Edge:..."). Used when Playwriter shows the profile as not signed in.
	browserId: z.string().optional(),
	// The dashboard's port.
	port: port.default(4477),
	// The Gmail account of the search, as in mail.google.com/mail/u/<n>/: 0 is the first account signed in to that profile.
	gmailAccount: z.number().int().default(0),
	// The place you go to most days. The bike and walk times on the dashboard are to this point.
	office: z
		.strictObject({ name: z.string(), lat: z.number(), lon: z.number() })
		.default({ name: "Alexanderplatz", lat: 52.5219, lon: 13.4132 }),
	// The radar keeps only ads up to this warm rent (€ per month). The ideal rules below are stricter.
	keepMaxRentWarm: z.number().int().default(1500),
	// An ad that meets every rule is "ideal": the instant sender may write to it on its own. Unknown facts do not
	// block: the message asks about them.
	ideal: z
		.strictObject({
			// The first and last day you can move in (YYYY-MM-DD).
			moveInEarliest: z.iso.date().default("2027-03-01"),
			moveInLatest: z.iso.date().default("2027-04-01"),
			// Ads only for a household you are not are never ideal. A couple lists "single only"; a woman alone
			// removes "women only".
			householdBlocks: z
				.array(z.enum(["single only", "women only", "two persons only"]))
				.default(["women only", "two persons only"]),
			flat: z
				.strictObject({
					maxRentWarm: z.number().int().default(1300),
					minSizeM2: z.number().default(40),
					maxBikeMin: z.number().default(30),
					groundFloorOk: z.boolean().default(false),
				})
				.prefault({}),
			// A flat for a limited time: a sublet, "Zwischenmiete", a lease under a year.
			shortLet: z
				.strictObject({
					maxRentWarm: z.number().int().default(1200),
					maxBikeMin: z.number().default(25),
					// It must last this many months from moveInLatest.
					minMonths: z.number().default(3),
				})
				.prefault({}),
			// A room in a shared flat (WG). Set maxRentWarm to 0 to never write to rooms.
			room: z
				.strictObject({
					maxRentWarm: z.number().int().default(700),
					maxWalkMin: z.number().default(40),
					minMonths: z.number().default(2),
				})
				.prefault({}),
		})
		// YYYY-MM-DD texts sort like the dates.
		.refine((ideal) => ideal.moveInEarliest <= ideal.moveInLatest, {
			message: "moveInEarliest must be on or before moveInLatest",
			path: ["moveInLatest"],
		})
		.prefault({}),
	// Names of your sources on sites where anyone can post an ad (not only agencies or housing companies). Very cheap
	// flats there get a scam warning (src/listing.ts).
	privateSites: z.array(z.string()).default([]),
	// The demo site (`pnpm run demo-site`): a fake rental site on this PC, to try the whole flow without real sites.
	// enabled: true turns on the built-in example source, which reads it, and radar:start starts it too.
	demoSite: z
		.strictObject({
			enabled: z.boolean().default(false),
			port: port.default(4480),
		})
		.prefault({}),
	// The instant sender writes the first message to a new ideal flat within minutes. Off until you turn it on.
	instantSender: z
		.strictObject({
			enabled: z.boolean().default(false),
			// The agent CLI that runs it: "claude" (Claude Code, `claude -p`) or "codex" (`codex exec`).
			provider: z.enum(["claude", "codex"]).default("claude"),
			// A model of that provider. With "codex", set a Codex model here.
			model: z.string().default("claude-sonnet-5-5"),
			// It sends only from fromHour to toHour, in the PC's time: whole hours from 0 to 24.
			fromHour: hour.default(8),
			toHour: hour.default(23),
		})
		.refine((sender) => sender.fromHour < sender.toHour, { message: "fromHour must be smaller than toHour", path: ["toHour"] })
		.prefault({}),
})
	// The demo site and the dashboard cannot share a port.
	.refine((config) => config.demoSite.port !== config.port, { message: "demoSite.port must differ from port", path: ["demoSite", "port"] });
export type Settings = z.infer<typeof Settings>;

// Reads a config file. A missing or wrong file stops with an error that names it, so no tool runs on the defaults
// by mistake (for example in a git worktree, which has no personal folder next to it).
export function read_settings(file: string) {
	if (!fs.existsSync(file)) throw new Error(`Missing ${file}. Copy personal-template/ to ${path.dirname(file)}; see the README.`);
	let json: unknown;
	try {
		// PowerShell 5.1 writes UTF-8 files with a BOM, which JSON.parse does not accept.
		json = JSON.parse(fs.readFileSync(file, "utf8").replace(/^\uFEFF/, ""));
	} catch (error) {
		throw new Error(`${file} is not valid JSON: ${String(error)}`);
	}
	const result = Settings.safeParse(json);
	if (!result.success) throw new Error(`Wrong settings in ${file}:\n${z.prettifyError(result.error)}`);
	return result.data;
}

// Tests use the defaults, so they do not depend on your personal config.
export const settings: Settings = process.env.VITEST ? Settings.parse({}) : read_settings(CONFIG_FILE);
