// Adds messages to data/messages.json safely while other agents write too.
// Run: pnpm run record-messages <file with a JSON array of messages>
import fs from "node:fs";
import path from "node:path";
import { record_messages } from "./messages.ts";
import { PERSONAL_DIR } from "./settings.ts";

const MESSAGES_FILE = path.join(PERSONAL_DIR, "data", "messages.json");

const input = process.argv[2];
if (!input) {
	console.error("Give the path of a JSON file with an array of messages.");
	process.exit(1);
}
// A worktree has no personal folder next to it. Fail loudly instead of writing to a wrong place.
if (!fs.existsSync(path.dirname(MESSAGES_FILE))) {
	console.error(`No folder ${path.dirname(MESSAGES_FILE)}. Run this from the main checkout of the repo.`);
	process.exit(1);
}
// pnpm runs the script in the repo folder; INIT_CWD is the folder it was called from, where a relative path starts.
const file = path.resolve(process.env.INIT_CWD ?? process.cwd(), input);
// PowerShell 5.1 writes UTF-8 files with a BOM, which JSON.parse does not accept.
const added = record_messages(MESSAGES_FILE, JSON.parse(fs.readFileSync(file, "utf8").replace(/^﻿/, "")));
console.log(`Added ${added} message(s).`);
