import fs from "node:fs";
import type { Listing, SourceName } from "./listing.ts";

export type SourceStatus = {
	state: "ok" | "error";
	message: string | null;
	// Listings found by the last good run.
	count: number;
	checkedAt: string;
	url: string;
};

export type Store = {
	listings: Record<string, Listing>;
	sources: Record<SourceName, SourceStatus>;
};

export function read_store(file: string): Store {
	if (!fs.existsSync(file)) return { listings: {}, sources: {} };
	return JSON.parse(fs.readFileSync(file, "utf8")) as Store;
}

export function write_store(file: string, store: Store) {
	// Write a temp file first, so a crash never leaves half a file.
	fs.writeFileSync(`${file}.tmp`, JSON.stringify(store, null, "\t"));
	fs.renameSync(`${file}.tmp`, file);
}
