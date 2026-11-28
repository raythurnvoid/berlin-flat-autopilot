// Pure logic of the inbox diff (inbox-diff.ts): which chats of a chat list a lane must open.

// One row of a chat list, as the page shows it.
export type InboxRow = {
	key: string;
	name: string;
	title: string;
	// As the page shows it ("Heute 9:53", "18.01.2030", "Sun, Jan 20, 2030, 10:00 AM"); null when the site shows
	// only an age ("vor 2 Stunden"), which changes every hour.
	time: string | null;
	// The first words of the last message.
	preview: string;
	// Gmail: messages in the thread.
	count: number | null;
	// The row shows that the last message is ours (some lists write "Ich:" or "You:" in front of it).
	ours: boolean;
};

export type SeenRow = { time: string | null; preview: string; count: number | null; savedAt: string };
export type InboxSeen = { sites: Record<string, { fullPassAt: string | null; rows: Record<string, SeenRow> }> };

type Message = { listingId: string; direction: "sent" | "received"; at: string; site: string; text: string };
type ListingState = { id: string; status: string; idealMisses: string[] };

const DAY_MS = 24 * 60 * 60 * 1000;

// "Heute 9:53" and "Gestern 21:22" change their words every day: turn them into dates, so a row read today and
// the same row read tomorrow compare equal. `now` is the read time; the pages show this PC's time zone.
export function row_time(time: string | null, now: Date): string | null {
	if (!time) return null;
	const day = (offset: number) => {
		const d = new Date(now.getTime() - offset * DAY_MS);
		return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
	};
	const clock = (text: string) => text.replace(/^(\d):/, "0$1:");
	const relative = /^(Heute|Gestern)[, ]+(\d{1,2}:\d{2})$/.exec(time.trim());
	if (relative) return `${day(relative[1] === "Heute" ? 0 : 1)} ${clock(relative[2]!)}`;
	if (/^\d{1,2}:\d{2}$/.test(time.trim())) return `${day(0)} ${clock(time.trim())}`;
	const date = /^(\d{2})\.(\d{2})\.(\d{2}|\d{4})$/.exec(time.trim());
	if (date) return `${date[3]!.length === 2 ? `20${date[3]}` : date[3]}-${date[2]}-${date[1]}`;
	return time.replace(/\s+/g, " ").trim();
}

// Older rows show only the date. Two times are the same when they agree as far as both go.
function same_time(a: string | null, b: string | null): boolean {
	if (a === null || b === null) return true;
	if (/^\d{4}-\d{2}-\d{2}/.test(a) && /^\d{4}-\d{2}-\d{2}/.test(b) && (a.length === 10 || b.length === 10))
		return a.slice(0, 10) === b.slice(0, 10);
	return a === b;
}

const norm = (text: string) => text.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, " ").trim();

// The newest message of the site whose text starts with the row's preview. A cut preview ends with "..." and
// its last word may be cut too, so that word is left out.
export function last_message<T extends Message>(row: InboxRow, site: string, messages: T[]): T | null {
	const cut = /(\.\.\.|…)\s*$/.test(row.preview);
	let start = norm(row.preview);
	if (cut) start = start.replace(/\s*\S+$/, "");
	if (!start) return null;
	let best: T | null = null;
	for (const m of messages) {
		if (m.site !== site) continue;
		const text = norm(m.text);
		// A short preview that is not cut must be the whole message ("ok"), not just its start.
		const match = start.length < 12 && !cut ? text === start : text.startsWith(start);
		if (match && (!best || m.at > best.at)) best = m;
	}
	return best;
}

// Why a lane must open this chat; empty when it need not. Rules: open a chat when its row
// changed since the last scan, its last message is not in messages.json yet, it is on the waiting list, a 24 h
// follow-up is due, or it is the daily full pass.
export function open_reasons(
	site: string,
	row: InboxRow,
	seen: SeenRow | undefined,
	opts: { now: Date; fullPass: boolean; waiting: string[]; messages: Message[]; listings: ListingState[] },
): string[] {
	const reasons: string[] = [];
	if (opts.fullPass) reasons.push("daily full pass");
	const name = row.name.toLowerCase();
	if (opts.waiting.some((w) => w && (name.includes(w.toLowerCase()) || w.toLowerCase().includes(name))))
		reasons.push("waiting list");
	const changed =
		!seen ||
		!same_time(seen.time, row_time(row.time, opts.now)) ||
		norm(seen.preview) !== norm(row.preview) ||
		seen.count !== row.count;
	// Gmail rows are not in messages.json (most mails are not flat chats): there only a change counts.
	if (site === "gmail") {
		if (changed) reasons.push(seen ? "row changed" : "new in the list");
		return reasons;
	}
	const last = last_message(row, site, opts.messages);
	if (!last && !row.ours) reasons.push("last message not recorded");
	// Their message is recorded, but the row changed: another agent read it, maybe without an answer.
	else if (last?.direction === "received" && changed) reasons.push("row changed");
	else if (last?.direction === "sent" && follow_up_due(last, opts)) reasons.push("24 h follow-up due");
	return reasons;
}

// Our message is the last one, it is 24 hours old or more, they answered before, we pinged at most once since
// their last answer (one ping per 24 h, stop after two), and the flat is still ideal.
function follow_up_due(last: Message, opts: { now: Date; messages: Message[]; listings: ListingState[] }): boolean {
	if (opts.now.getTime() - Date.parse(last.at) < DAY_MS) return false;
	const chat = opts.messages.filter((m) => m.listingId === last.listingId).sort((a, b) => a.at.localeCompare(b.at));
	const lastReceived = chat.findLastIndex((m) => m.direction === "received");
	if (lastReceived < 0) return false;
	const sentSince = chat.slice(lastReceived + 1).filter((m) => m.direction === "sent").length;
	const listing = opts.listings.find((l) => l.id === last.listingId);
	return sentSince <= 2 && !!listing && listing.status !== "hidden" && listing.idealMisses.length === 0;
}

// Save the rows the lane has read, so the next scan compares with them.
export function save_rows(seen: InboxSeen, site: string, rows: InboxRow[], now: Date, fullPass: boolean) {
	const entry = (seen.sites[site] ??= { fullPassAt: null, rows: {} });
	for (const row of rows)
		entry.rows[row.key] = { time: row_time(row.time, now), preview: row.preview, count: row.count, savedAt: now.toISOString() };
	if (fullPass) entry.fullPassAt = now.toISOString();
}

// The safety net: one "open all" pass a day per site.
export function full_pass_due(seen: InboxSeen, site: string, now: Date): boolean {
	const at = seen.sites[site]?.fullPassAt;
	return !at || now.getTime() - Date.parse(at) >= DAY_MS;
}
