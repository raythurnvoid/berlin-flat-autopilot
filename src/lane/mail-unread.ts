// Marks Gmail threads unread again after the lane read them, so the user still sees them (SKILL.md step 5).
// Run from your lane folder, with your own tab on the search's Gmail account (gmailAccount in config.json):
//   bash <main checkout>/src/lane/lane.sh mail-unread <thread id> [<thread id> ...] [--dry]
// The thread ids are the data-legacy-thread-id values that inbox-diff.ts prints. --dry only ticks and unticks the
// rows, to check that they are found. The steps follow browser.md: tick the row checkboxes with real mouse clicks,
// click the visible "Mark as unread", check the rows have class zE, untick.
import { settings } from "../settings.ts";
import { front, pw } from "./pw.ts";

const GMAIL = `https://mail.google.com/mail/u/${settings.gmailAccount}/`;

const ids = process.argv.slice(2).filter((a) => !a.startsWith("--"));
const dry = process.argv.includes("--dry");
if (!ids.length) {
	console.log("Give the thread ids: mail-unread.ts <id> [<id> ...] [--dry]");
	process.exit(1);
}

// Click the checkbox of each row (or every ticked row when `which` is "ticked") with the mouse.
const tick = (which: string[] | "ticked") => `const p = state.tab;
if (!p.url().includes(${JSON.stringify(GMAIL)})) throw new Error("your tab is not on " + ${JSON.stringify(GMAIL)} + ": " + p.url());
const which = ${JSON.stringify(which)};
const done = [];
for (let i = 0; i < 30; i++) {
	const pos = await p.evaluate(({ which, done }) => {
		for (const r of document.querySelectorAll("div[role=main] tr.zA")) {
			if (r.offsetParent === null) continue;
			const id = r.querySelector("[data-legacy-thread-id]")?.getAttribute("data-legacy-thread-id");
			const box = r.querySelector("div[role=checkbox]");
			const ticked = box?.getAttribute("aria-checked") === "true";
			const want = which === "ticked" ? ticked : which.includes(id) && !ticked && !done.includes(id);
			if (!want) continue;
			r.scrollIntoView({ block: "center" });
			const b = box.getBoundingClientRect();
			return { id, x: b.x + b.width / 2, y: b.y + b.height / 2 };
		}
		return null;
	}, { which, done });
	if (!pos) break;
	done.push(pos.id);
	await p.mouse.click(pos.x, pos.y);
	await p.waitForTimeout(300);
}
const rows = await p.evaluate(() => [...document.querySelectorAll("div[role=main] tr.zA")].filter((r) => r.offsetParent !== null).map((r) => ({
	id: r.querySelector("[data-legacy-thread-id]")?.getAttribute("data-legacy-thread-id"),
	ticked: r.querySelector("div[role=checkbox]")?.getAttribute("aria-checked") === "true",
	unread: r.classList.contains("zE") })));
console.log("ROWS " + JSON.stringify(rows));`;

type Row = { id: string; ticked: boolean; unread: boolean };
const rowsOf = (out: string): Row[] | null => {
	const line = out.split("\n").find((l) => l.includes("ROWS "));
	return line ? JSON.parse(line.slice(line.indexOf("ROWS ") + 5)) : null;
};

if (!front()) {
	console.log("Could not bring your tab to the front. Try again in a minute.");
	process.exit(1);
}
// The list view, not an open mail: an open mail has no visible "Mark as unread" (browser.md).
pw('await state.tab.evaluate(() => { location.hash = "#search/in%3Ainbox+newer_than%3A3d"; }); await state.tab.waitForTimeout(3000); console.log("list")', 10_000);
const ticked = rowsOf(pw(tick(ids), 40_000).out);
if (!ticked) {
	console.log("Could not read the Gmail list. Nothing was changed.");
	process.exit(1);
}
const missing = ids.filter((id) => !ticked.some((r) => r.id === id));
const extra = ticked.filter((r) => r.ticked && !ids.includes(r.id));
console.log(`Ticked: ${ticked.filter((r) => r.ticked).map((r) => r.id).join(", ") || "nothing"}`);
if (missing.length) console.log(`Not in the list (older than 3 days?): ${missing.join(", ")}`);
if (!dry && !extra.length && ticked.some((r) => r.ticked)) {
	front();
	pw(`const p = state.tab;
const b = await p.evaluate(() => { const e = [...document.querySelectorAll('[aria-label="Mark as unread"]')].find((x) => x.offsetParent !== null); if (!e) return null; const r = e.getBoundingClientRect(); return { x: r.x + r.width / 2, y: r.y + r.height / 2 }; });
if (!b) throw new Error("no visible Mark as unread button");
await p.mouse.click(b.x, b.y);
await p.waitForTimeout(1500);
console.log("clicked");`, 15_000);
}
if (extra.length) console.log(`Other rows were ticked too (${extra.map((r) => r.id).join(", ")}): nothing marked.`);
front();
const after = rowsOf(pw(tick("ticked"), 40_000).out) ?? [];
for (const id of ids) {
	const row = after.find((r) => r.id === id);
	console.log(`${id}: ${row ? (row.unread ? "unread" : "READ") : "not found"}${row?.ticked ? " (still ticked)" : ""}`);
}
