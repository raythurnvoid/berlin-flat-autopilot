import fs from "node:fs";
import { z } from "zod";
import { with_file_lock, write_file_safely } from "./file-lock.ts";

// One message to or from an advertiser. The sender and the inbox reader add them; the dashboard only shows them.
const Message = z.object({
	listingId: z.string(),
	direction: z.enum(["sent", "received"]),
	at: z.string(),
	site: z.string(),
	from: z.string(),
	to: z.string(),
	text: z.string(),
});
export type Message = z.infer<typeof Message>;

const MessagesFile = z.object({ messages: z.array(Message) });

// A missing file means no messages yet. A broken file must not stop the dashboard, so it returns the error to show.
export function read_messages(file: string): { messages: Message[]; error: string | null } {
	if (!fs.existsSync(file)) return { messages: [], error: null };
	try {
		const { messages } = MessagesFile.parse(JSON.parse(fs.readFileSync(file, "utf8")));
		return { messages: messages.sort((a, b) => a.at.localeCompare(b.at)), error: null };
	} catch (error) {
		return { messages: [], error: `Could not read the messages file: ${error instanceof Error ? error.message : String(error)}` };
	}
}

// Many scan agents record at the same time, so a plain read and write loses entries. Take a lock file, read the
// file again, skip entries that are already there (same listingId, direction, at and text), then write. Returns the number added.
export function record_messages(file: string, entries: Message[]): number {
	const parsed = entries.map((entry) => Message.parse(entry));
	return with_file_lock(file, () => {
		const text = fs.existsSync(file) ? fs.readFileSync(file, "utf8").replace(/^﻿/, "") : '{"messages":[]}';
		const { messages } = MessagesFile.parse(JSON.parse(text));
		const key = (m: Message) => `${m.listingId}|${m.direction}|${m.at}|${m.text}`;
		const seen = new Set(messages.map(key));
		const added: Message[] = [];
		for (const m of parsed) {
			if (seen.has(key(m))) continue;
			seen.add(key(m));
			added.push(m);
		}
		if (added.length) write_file_safely(file, JSON.stringify({ messages: [...messages, ...added] }));
		return added.length;
	});
}
