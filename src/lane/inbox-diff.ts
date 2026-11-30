// Reads a chat LIST only and prints which chats the lane must open. Run from your lane folder,
// after `lane.sh pw new`:
//   bash <main checkout>/src/lane/lane.sh inbox-diff <site> [--waiting "name;name"]   read the list, print what to open
//   bash <main checkout>/src/lane/lane.sh inbox-diff <site> --save                    after you read those chats
// Sites: gmail, plus a reader for each site inbox you add in <personal>/inbox/<site>.ts. A chat is opened when its row
// changed, its last message is not in messages.json, it is on the waiting list, a 24 h follow-up is due, or once a
// day for the full pass.
// --save stores the rows in data/inbox-seen.json. Run it only after you have read the chats it listed: a row
// saved before that would hide a new reply from the next scan.
import fs from "node:fs";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { with_file_lock, write_file_safely } from "../file-lock.ts";
import { full_pass_due, open_reasons, save_rows, type InboxRow, type InboxSeen } from "./inbox.ts";
import { front, LANE_DIR, open_tab, pw, pw_value } from "./pw.ts";
import { PERSONAL_DIR, settings } from "../settings.ts";

const SEEN_FILE = path.join(PERSONAL_DIR, "data", "inbox-seen.json");
const GMAIL = `https://mail.google.com/mail/u/${settings.gmailAccount}/`;
const API = `http://127.0.0.1:${settings.port}`;

type RawRow = { id: string; name: string; title: string; time: string | null; preview: string; count: number | null; ours: boolean };

// Each reader is page code (a function source) that waits for the list and returns RawRow[]. To read the chat list
// of a site you use, write <personal>/inbox/<site>.ts (never in the repo): it default-exports an object like the
// gmail entry, with the inbox URL, the site name used in messages.json, the page code that reads its rows, and how
// to open a row (a URL, or what to click).
type Reader = { url: string; site: string; read: string; open: (row: RawRow) => string };
const SITES: Record<string, Reader> = {
	gmail: {
		// Only the Gmail account of the search (gmailAccount in config.json). This search shows fresh rows (browser.md).
		url: `${GMAIL}#search/in%3Ainbox+newer_than%3A3d`,
		site: "gmail",
		read: `async () => {
			const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
			const rows = () => [...document.querySelectorAll("div[role=main] tr.zA")].filter((r) => r.offsetParent !== null);
			for (let i = 0; i < 30 && !rows().length; i++) await sleep(1000);
			await sleep(1500);
			return rows().map((r) => {
				const from = (r.querySelector(".yW")?.innerText || "").replace(/\\s+/g, " ").trim();
				const count = from.match(/\\s(\\d+)$/);
				const times = [...r.querySelectorAll("[title]")].map((e) => e.getAttribute("title")).filter((t) => /\\d{1,2}:\\d{2}/.test(t));
				return { id: r.querySelector("[data-legacy-thread-id]")?.getAttribute("data-legacy-thread-id") || "",
					name: (count ? from.slice(0, -count[0].length) : from) + " <" + [...r.querySelectorAll(".yW span[email]")].map((e) => e.getAttribute("email")).join(", ") + ">",
					title: r.querySelector(".bog")?.innerText || "", time: times[times.length - 1] || null,
					preview: (r.querySelector(".y2")?.innerText || "").replace(/^\\s*-\\s*/, "").slice(0, 120), count: count ? Number(count[1]) : 1, ours: false };
			});
		}`,
		open: (row) => `${GMAIL}#inbox/${row.id}`,
	},
};

const argv = process.argv.slice(2);
const name = argv[0] ?? "";
const INBOX_DIR = path.join(PERSONAL_DIR, "inbox");
const ownReader = path.join(INBOX_DIR, `${name}.ts`);
const site: Reader | undefined =
	SITES[name] ?? (/^[\w-]+$/.test(name) && fs.existsSync(ownReader) ? (await import(pathToFileURL(ownReader).href)).default : undefined);
if (!site) {
	const own = fs.existsSync(INBOX_DIR) ? fs.readdirSync(INBOX_DIR).filter((file) => file.endsWith(".ts")).map((file) => file.slice(0, -3)) : [];
	console.log(`Give a site: inbox-diff.ts <${[...Object.keys(SITES), ...own].join(" | ")}> [--waiting "name;name"] [--save]`);
	process.exit(1);
}
if (!fs.existsSync(path.dirname(SEEN_FILE))) {
	console.error(`No folder ${path.dirname(SEEN_FILE)}. Run this from the main checkout of the repo.`);
	process.exit(1);
}
const ROWS_FILE = path.join(LANE_DIR, `inbox-${name}.json`);
const readSeen = (): InboxSeen => (fs.existsSync(SEEN_FILE) ? JSON.parse(fs.readFileSync(SEEN_FILE, "utf8")) : { sites: {} });

if (argv.includes("--save")) {
	const saved = JSON.parse(fs.readFileSync(ROWS_FILE, "utf8")) as { readAt: string; fullPass: boolean; rows: InboxRow[] };
	with_file_lock(SEEN_FILE, () => {
		const seen = readSeen();
		save_rows(seen, name, saved.rows, new Date(saved.readAt), saved.fullPass);
		write_file_safely(SEEN_FILE, JSON.stringify(seen));
	});
	console.log(`Saved ${saved.rows.length} ${name} rows${saved.fullPass ? " and the daily full pass" : ""}.`);
	process.exit(0);
}

// 1. Read the list in your own tab.
if (!open_tab(site.url).ok || !front()) {
	console.log("Could not open your tab or bring it to the front. Try again in a minute.");
	process.exit(1);
}
// The page load started by open_tab may still replace the old page: wait for it, and read again if it did.
const r = pw_value<RawRow[]>(
	`await state.tab.waitForLoadState("domcontentloaded", { timeout: 30000 }).catch(() => {});
for (let i = 0; ; i++) {
	try { return await state.tab.evaluate(${site.read}); }
	catch (e) { if (i >= 2 || !/context was destroyed/.test(String(e))) throw e; await state.tab.waitForTimeout(3000); }
}`,
	90_000,
);
const raw = r.value ?? [];
if (!raw.length) {
	const look = pw("console.log(state.tab.url()); console.log((await state.tab.evaluate(() => document.body.innerText)).slice(0, 400))", 10_000);
	console.log(`No chat rows found. Stop here and report it if it is a login page or any page that needs the user:\n${r.out}\n${look.out}`);
	process.exit(1);
}

// 2. Compare. Rows with no id get a key from name and ad title; "Reserviert" or "Gelöscht" in front can come and go.
const now = new Date();
const keys = new Map<string, number>();
const rows: InboxRow[] = raw.map((row) => {
	let key = row.id || `${row.name}|${row.title.replace(/^(Reserviert|Gelöscht)\s*•\s*/, "")}`;
	const n = (keys.get(key) ?? 0) + 1;
	keys.set(key, n);
	if (n > 1) key += `#${n}`;
	return { key, name: row.name, title: row.title, time: row.time, preview: row.preview, count: row.count, ours: row.ours };
});
const state = (await (await fetch(`${API}/api/state`)).json()) as { listings: Parameters<typeof open_reasons>[3]["listings"]; messages: Parameters<typeof open_reasons>[3]["messages"] };
const seen = readSeen();
const fullPass = full_pass_due(seen, name, now);
const waitingAt = argv.indexOf("--waiting");
const waiting = waitingAt >= 0 ? (argv[waitingAt + 1] ?? "").split(";").map((w) => w.trim()) : [];
const decided = rows.map((row, i) => ({
	row,
	raw: raw[i]!,
	why: open_reasons(site.site, row, seen.sites[name]?.rows[row.key], { now, fullPass, waiting, messages: state.messages, listings: state.listings }),
}));
fs.writeFileSync(ROWS_FILE, JSON.stringify({ readAt: now.toISOString(), fullPass, rows }, null, 1));

const open = decided.filter((d) => d.why.length);
console.log(`${name}: ${rows.length} chats in the list, ${open.length} to open${fullPass ? " (daily full pass: open every flat chat)" : ""}.`);
for (const { row, raw: rawRow, why } of open)
	console.log(`OPEN ${row.name} | ${row.title.slice(0, 60)} | ${row.time ?? "-"} | "${row.preview.slice(0, 80)}" | ${why.join(", ")} | ${site.open(rawRow)}`);
console.log(
	name === "gmail"
		? `${rows.length - open.length} threads did not change since the last scan. Open only flat mails above, never personal mail.`
		: `${rows.length - open.length} chats need no visit: our recorded message is the last one, or their recorded message is unchanged.`,
);
console.log(`When you have read the chats above, run: bash ${path.join(import.meta.dirname, "lane.sh").replaceAll("\\", "/")} inbox-diff ${name} --save`);
