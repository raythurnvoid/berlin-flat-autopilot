import { describe, expect, it } from "vitest";
import type { Message } from "../messages.ts";
import { full_pass_due, last_message, open_reasons, row_time, save_rows, type InboxRow, type InboxSeen } from "./inbox.ts";

// Made-up chats of a site chat list.
const now = new Date("2030-01-20T10:37:00");
const row = (preview: string, time = "Heute 9:47", extra: Partial<InboxRow> = {}): InboxRow => ({
	key: "Max Muster|2-Zimmer-Wohnung",
	name: "Max Muster",
	title: "2-Zimmer-Wohnung",
	time,
	preview,
	count: null,
	ours: false,
	...extra,
});
const sent = (text: string, at = "2030-01-20T09:47:00Z", listingId = "example-site:1"): Message => ({
	listingId,
	direction: "sent",
	from: "a",
	to: "b",
	at,
	site: "example-site",
	text,
});
const received = (text: string, at = "2030-01-20T09:47:00Z", listingId = "example-site:1"): Message => ({
	...sent(text, at, listingId),
	direction: "received",
});
const ideal = [{ id: "example-site:1", status: "contacted", idealMisses: [] }];
const opts = (messages: Message[], extra = {}) => ({ now, fullPass: false, waiting: [], messages, listings: ideal, ...extra });
const seenOf = (r: InboxRow) => ({ time: row_time(r.time, now), preview: r.preview, count: r.count, savedAt: "x" });

describe("row_time", () => {
	it("turns today and yesterday into dates, so tomorrow's read compares equal", () => {
		expect(row_time("Heute 9:53", now)).toBe("2030-01-20 09:53");
		expect(row_time("Gestern 21:22", new Date("2030-01-21T08:00:00"))).toBe("2030-01-20 21:22");
		expect(row_time("18.01.2030", now)).toBe("2030-01-18");
		expect(row_time("19.01.30", now)).toBe("2030-01-19");
	});
});

describe("last_message", () => {
	it("finds the message of a cut preview", () => {
		const m = sent("Hallo Max, die Wohnung in der Beispielstraße gefällt mir sehr, besonders der Balkon.");
		expect(last_message(row("Hallo Max, die Wohnung in der Beispielstraße gefällt mir sehr, besonders..."), "example-site", [m])).toBe(m);
	});

	it("needs the whole text for a short preview", () => {
		expect(last_message(row("ok"), "example-site", [received("ok, bis morgen")])).toBeNull();
	});
});

describe("open_reasons", () => {
	it("skips a chat whose last message is our recorded message", () => {
		const r = row("Danke, ich warte gern auf Ihre Antwort.");
		expect(open_reasons("example-site", r, undefined, opts([sent("Danke, ich warte gern auf Ihre Antwort.")]))).toEqual([]);
	});

	it("opens a chat whose last message is not recorded", () => {
		const r = row("Ja, die Wohnung ist noch frei. Wann passt es?");
		expect(open_reasons("example-site", r, seenOf(r), opts([sent("Hallo Max, ist die Wohnung noch frei?")]))).toEqual([
			"last message not recorded",
		]);
	});

	it("opens a recorded reply only when the row changed since the last scan", () => {
		const r = row("Ja, die Wohnung ist noch frei.");
		const m = [received("Ja, die Wohnung ist noch frei.")];
		expect(open_reasons("example-site", r, seenOf(r), opts(m))).toEqual([]);
		expect(open_reasons("example-site", r, undefined, opts(m))).toEqual(["row changed"]);
		// The same row read the next day says "Gestern" and is still unchanged.
		const tomorrow = { ...opts(m), now: new Date("2030-01-21T08:00:00") };
		expect(open_reasons("example-site", row(r.preview, "Gestern 9:47"), seenOf(r), tomorrow)).toEqual([]);
	});

	it("opens a chat on the waiting list and on the daily full pass", () => {
		const r = row("Danke!");
		const m = [sent("Danke!")];
		expect(open_reasons("example-site", r, seenOf(r), opts(m, { waiting: ["max muster"], fullPass: true }))).toEqual([
			"daily full pass",
			"waiting list",
		]);
	});

	it("asks for one follow-up after 24 hours when they answered before", () => {
		const r = row("Wann könnte ich sie per Video sehen?", "18.01.2030");
		const chat = [received("Die Wohnung ist frei.", "2030-01-18T08:00:00Z"), sent("Wann könnte ich sie per Video sehen?", "2030-01-18T09:00:00Z")];
		expect(open_reasons("example-site", r, seenOf(r), opts(chat))).toEqual(["24 h follow-up due"]);
		// Not for a flat that is no longer ideal, and not after two pings.
		expect(open_reasons("example-site", r, seenOf(r), opts(chat, { listings: [{ ...ideal[0], idealMisses: ["far"] }] }))).toEqual([]);
		const pinged = [...chat, sent("Noch Interesse?", "2030-01-18T09:30:00Z"), sent("Hallo?", "2030-01-18T09:40:00Z")];
		expect(open_reasons("example-site", row("Hallo?", "18.01.2030"), seenOf(r), opts(pinged))).toEqual([]);
	});

	it("opens a Gmail thread only when its time or message count changed", () => {
		const mail = row("Neue Nachricht", "Sun, Jan 20, 2030, 10:00 AM", { key: "thread1", count: 2 });
		expect(open_reasons("gmail", mail, seenOf(mail), opts([]))).toEqual([]);
		expect(open_reasons("gmail", { ...mail, count: 3 }, seenOf(mail), opts([]))).toEqual(["row changed"]);
		expect(open_reasons("gmail", mail, undefined, opts([]))).toEqual(["new in the list"]);
	});
});

describe("save_rows", () => {
	it("keeps the rows and the time of the daily full pass", () => {
		const seen: InboxSeen = { sites: {} };
		expect(full_pass_due(seen, "example-site", now)).toBe(true);
		save_rows(seen, "example-site", [row("Danke!")], now, true);
		expect(seen.sites["example-site"]?.rows["Max Muster|2-Zimmer-Wohnung"]?.time).toBe("2030-01-20 09:47");
		expect(full_pass_due(seen, "example-site", new Date("2030-01-20T22:00:00"))).toBe(false);
		expect(full_pass_due(seen, "example-site", new Date("2030-01-21T10:38:00"))).toBe(true);
	});
});
