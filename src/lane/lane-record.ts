// Records messages and marks the flats of sent messages "contacted", in one step (SKILL.md step 4 "Record").
// Run: bash <main checkout>/src/lane/lane.sh lane-record <file with a JSON array of messages>
// It skips messages that are already there (same listingId, direction, at and text), like record-messages.
import fs from "node:fs";
import path from "node:path";
import { record_messages, type Message } from "../messages.ts";
import { PERSONAL_DIR, settings } from "../settings.ts";

const MESSAGES_FILE = path.join(PERSONAL_DIR, "data", "messages.json");
const API = `http://127.0.0.1:${settings.port}`;

const input = process.argv[2];
if (!input) {
	console.error("Give the path of a JSON file with an array of messages.");
	process.exit(1);
}
if (!fs.existsSync(path.dirname(MESSAGES_FILE))) {
	console.error(`No folder ${path.dirname(MESSAGES_FILE)}. Run this from the main checkout of the repo.`);
	process.exit(1);
}
// PowerShell 5.1 writes UTF-8 files with a BOM, which JSON.parse does not accept.
const entries = JSON.parse(fs.readFileSync(path.resolve(process.env.LANE_DIR ?? process.env.INIT_CWD ?? process.cwd(), input), "utf8").replace(/^﻿/, "")) as Message[];
console.log(`Added ${record_messages(MESSAGES_FILE, entries)} message(s).`);

// A flat we wrote to must not stay "new" or "saved" (SKILL.md step 4 "Record").
const { listings } = (await (await fetch(`${API}/api/state`)).json()) as { listings: { id: string; status: string }[] };
for (const id of new Set(entries.filter((m) => m.direction === "sent").map((m) => m.listingId))) {
	const listing = listings.find((l) => l.id === id);
	if (!listing) console.log(`${id}: not in the store, status not changed`);
	else if (!["new", "saved"].includes(listing.status)) console.log(`${id}: already ${listing.status}`);
	else {
		const res = await fetch(`${API}/api/listings/${encodeURIComponent(id)}/status`, {
			method: "POST",
			headers: { "content-type": "application/json" },
			body: JSON.stringify({ status: "contacted" }),
		});
		console.log(`${id}: ${res.ok ? "marked contacted" : `status change failed (${res.status})`}`);
	}
}
