// A fake rental site on this PC for demo mode: anyone can try the whole flow (radar, instant sender, scans) without
// real sites or accounts. All ads and people are made up.
// Run: pnpm run demo-site (in demo mode, radar:start starts it too). Port: demoSite.port in config.json.
//   GET  /berlin/flats?sort=newest   the search page; the built-in example source reads it (src/sources/example-site.ts)
//   GET  /offers/<id>                an ad page with a contact form
//   POST /offers/<id>/contact        send a first message (form fields: name, email, message)
//   GET  /inbox, /inbox/<id>         the chats; a fake landlord answers each message after REPLY_DELAY_MS
//   POST /inbox/<id>/reply           answer in a chat (form field: message)
// Every message is saved in <personal>/demo-site/messages.json.
import fs from "node:fs";
import http from "node:http";
import path from "node:path";
import { PERSONAL_DIR, settings, type Settings } from "./settings.ts";

// Ten ads are online at the start, then a new one every few minutes, so the radar keeps finding new ads.
const FIRST_ADS = 10;
export const NEW_AD_MS = 5 * 60_000;
const SEARCH_SIZE = 12;
export const REPLY_DELAY_MS = 2 * 60_000;

// One kind of fake ad. Rent, size, distance and dates are set from the user's own rules (config.json), so the demo
// gets a few ideal flats and a few that miss a rule, whatever the rules are.
type Template = {
	title: string;
	kind: "flat" | "room";
	// "flat", or a short let (shortLet rules), or a WG room (room rules).
	rules: "flat" | "shortLet" | "room";
	// Share of the warm rent limit. Over 1 is too expensive.
	rentShare: number;
	// false: the card shows the cold rent, and the radar estimates the warm rent.
	warm: boolean;
	// Flats: share of minSizeM2. Rooms: m².
	size: number;
	rooms: number | null;
	// Share of the travel limit (bike for flats, on foot for rooms), and the direction from the office in degrees.
	away: number;
	angle: number;
	street: string;
	postcode: string;
	district: string;
	// Days after the first ("earliest") or last ("latest") move-in day.
	free: ["earliest" | "latest", number];
	landlord: string;
	english: boolean;
	description: string;
};

const TEMPLATES: Template[] = [
	{ title: "Helle 2-Zimmer-Wohnung mit Balkon", kind: "flat", rules: "flat", rentShare: 0.92, warm: true, size: 1.4, rooms: 2, away: 0.4, angle: 30, street: "Musterweg", postcode: "10119", district: "Mitte", free: ["earliest", 0], landlord: "Anna Muster", english: false, description: "Ruhige Seitenstraße, Balkon zum Hof. Die Wohnung ist möbliert. Anmeldung ist möglich." },
	{ title: "Moderne 3-Zimmer-Wohnung mit Aufzug", kind: "flat", rules: "flat", rentShare: 1.25, warm: true, size: 1.9, rooms: 3, away: 0.5, angle: 120, street: "Beispielstraße", postcode: "10243", district: "Friedrichshain", free: ["earliest", 5], landlord: "Demo Wohnen GmbH", english: false, description: "Neubau, Einbauküche, Aufzug. Unmöbliert." },
	{ title: "Kleine 1-Zimmer-Wohnung", kind: "flat", rules: "flat", rentShare: 0.6, warm: true, size: 0.7, rooms: 1, away: 0.3, angle: 200, street: "Probeallee", postcode: "10178", district: "Mitte", free: ["earliest", 0], landlord: "Tom Beispiel", english: false, description: "Kompakte Wohnung, ideal für eine Person." },
	{ title: "WG-Zimmer in netter 3er WG", kind: "room", rules: "room", rentShare: 0.9, warm: true, size: 16, rooms: null, away: 0.55, angle: 300, street: "Testufer", postcode: "10997", district: "Kreuzberg", free: ["earliest", 3], landlord: "Lena Probe", english: false, description: "Wir sind zwei Studis und suchen eine nette Person. Das Zimmer ist möbliert, Anmeldung möglich." },
	{ title: "Bright furnished 2-room flat", kind: "flat", rules: "flat", rentShare: 0.85, warm: false, size: 1.3, rooms: 2, away: 0.7, angle: 80, street: "Sample Street", postcode: "10405", district: "Prenzlauer Berg", free: ["earliest", 7], landlord: "Mark Sample", english: true, description: "Fully furnished, quiet courtyard side, registration (Anmeldung) is possible." },
	{ title: "Schöne Wohnung am Stadtrand", kind: "flat", rules: "flat", rentShare: 0.8, warm: true, size: 1.6, rooms: 3, away: 2.2, angle: 150, street: "Fernweg", postcode: "12589", district: "Rahnsdorf", free: ["earliest", 0], landlord: "Paul Weit", english: false, description: "Viel Grün, ruhige Lage am Stadtrand." },
	{ title: "Tauschwohnung: 2 Zimmer gegen 3 Zimmer", kind: "flat", rules: "flat", rentShare: 0.7, warm: true, size: 1.4, rooms: 2, away: 0.4, angle: 250, street: "Tauschgasse", postcode: "10967", district: "Kreuzberg", free: ["earliest", 0], landlord: "Eva Tausch", english: false, description: "Nur Tausch gegen eine größere Wohnung." },
	{ title: "2-Zimmer-Altbau, nur mit WBS", kind: "flat", rules: "flat", rentShare: 0.6, warm: true, size: 1.5, rooms: 2, away: 0.5, angle: 340, street: "Altbauring", postcode: "13347", district: "Wedding", free: ["earliest", 2], landlord: "Demo Wohnen GmbH", english: false, description: "Die Wohnung kann nur mit WBS vermietet werden." },
	{ title: "Ruhige 2-Zimmer-Wohnung im Grünen", kind: "flat", rules: "flat", rentShare: 0.95, warm: true, size: 1.4, rooms: 2, away: 0.8, angle: 10, street: "Gartenweg", postcode: "13187", district: "Pankow", free: ["latest", 30], landlord: "Ute Garten", english: false, description: "Ruhige Lage, Balkon, möbliert. Frei erst später." },
	{ title: "Zwischenmiete: möblierte 2 Zimmer für 6 Monate", kind: "flat", rules: "shortLet", rentShare: 0.95, warm: true, size: 1.2, rooms: 2, away: 0.6, angle: 230, street: "Kurzzeitweg", postcode: "12047", district: "Neukölln", free: ["earliest", 0], landlord: "Jan Kurz", english: false, description: "Ich mache ein Auslandssemester und vermiete meine möblierte Wohnung unter. Anmeldung möglich." },
	{ title: "Zimmer in 4er WG", kind: "room", rules: "room", rentShare: 1.15, warm: true, size: 12, rooms: null, away: 0.6, angle: 100, street: "Wohngemeinschaftsweg", postcode: "10245", district: "Friedrichshain", free: ["earliest", 0], landlord: "Kim Gemein", english: false, description: "Kleines Zimmer in einer großen WG." },
	{ title: "Erdgeschosswohnung mit Garten", kind: "flat", rules: "flat", rentShare: 0.8, warm: true, size: 1.5, rooms: 2, away: 0.5, angle: 280, street: "Hofgarten", postcode: "10827", district: "Schöneberg", free: ["earliest", 4], landlord: "Rita Hof", english: false, description: "Kleiner Garten hinter dem Haus." },
	{ title: "3 Zimmer, Familienwohnung", kind: "flat", rules: "flat", rentShare: 1.1, warm: true, size: 2.1, rooms: 3, away: 0.6, angle: 170, street: "Familienplatz", postcode: "10965", district: "Kreuzberg", free: ["earliest", 1], landlord: "Demo Wohnen GmbH", english: false, description: "Große Wohnung für Familien." },
	{ title: "Gemütliche 2-Zimmer-Wohnung", kind: "flat", rules: "flat", rentShare: 0.85, warm: true, size: 1.25, rooms: 2, away: 0.45, angle: 60, street: "Gemütsweg", postcode: "10435", district: "Prenzlauer Berg", free: ["earliest", 10], landlord: "Ole Gemüt", english: false, description: "Altbau, möbliert, hell. Anmeldung möglich." },
];

export type DemoAd = {
	id: string;
	title: string;
	kind: "flat" | "room";
	rentWarm: number;
	// What the card shows: "1.150 € warm" or "850 € cold".
	rentText: string;
	sizeM2: number;
	rooms: number | null;
	place: string;
	lat: number;
	lon: number;
	// YYYY-MM-DD.
	free: string;
	postedAt: number;
	landlord: string;
	english: boolean;
	description: string;
};

export type DemoMessage = { adId: string; from: "you" | "landlord"; name: string; email: string; text: string; at: string };

const DAY_MS = 24 * 60 * 60_000;

// The ads online at `now`, newest first. Ad n (id 1001 + n) goes online at startedAt + (n - 9) * NEW_AD_MS.
export function demo_ads(config: Settings, startedAt: number, now: number): DemoAd[] {
	const { ideal, office } = config;
	const count = FIRST_ADS + Math.max(0, Math.floor((now - startedAt) / NEW_AD_MS));
	const ads: DemoAd[] = [];
	for (let n = 0; n < count; n++) {
		const t = TEMPLATES[n % TEMPLATES.length]!;
		// The same kind of ad comes back a little cheaper or dearer.
		const share = t.rentShare + (Math.floor(n / TEMPLATES.length) % 2 ? -0.03 : 0);
		// A kind the user turned off (maxRentWarm 0) still gets ads, priced as if on.
		const limit = ideal[t.rules].maxRentWarm || { room: 600, shortLet: 1200, flat: 1300 }[t.rules];
		const rentWarm = Math.round((share * limit) / 10) * 10;
		const sizeM2 = t.kind === "room" ? t.size : Math.round(t.size * Math.max(ideal.flat.minSizeM2, 30));
		// The radar's own formula: straight line x 1.3, at 15 km/h by bike and 5 km/h on foot.
		const minutes = t.away * (t.kind === "room" ? ideal.room.maxWalkMin : ideal[t.rules === "shortLet" ? "shortLet" : "flat"].maxBikeMin);
		const km = (minutes / 60) * (t.kind === "room" ? 5 : 15) / 1.3;
		const rad = (t.angle * Math.PI) / 180;
		const lat = office.lat + (km * Math.sin(rad)) / 111.3;
		const lon = office.lon + (km * Math.cos(rad)) / (111.3 * Math.cos((office.lat * Math.PI) / 180));
		const free = new Date(Date.parse(t.free[0] === "earliest" ? ideal.moveInEarliest : ideal.moveInLatest) + t.free[1] * DAY_MS);
		const cold = rentWarm - sizeM2 * 3;
		ads.push({
			id: String(1001 + n),
			title: t.title,
			kind: t.kind,
			rentWarm,
			rentText: t.warm ? `${rentWarm.toLocaleString("de-DE")} € warm` : `${cold.toLocaleString("de-DE")} € cold`,
			sizeM2,
			rooms: t.rooms,
			place: `${t.street} ${3 + (n % 40)}, ${t.postcode} ${t.district}`,
			lat: Math.round(lat * 10000) / 10000,
			lon: Math.round(lon * 10000) / 10000,
			free: free.toISOString().slice(0, 10),
			postedAt: startedAt + (n - (FIRST_ADS - 1)) * NEW_AD_MS,
			landlord: t.landlord,
			english: t.english,
			description: t.description,
		});
	}
	return ads.reverse();
}

// The landlord answers that are due: one answer to each chat whose last message is ours and older than the delay.
export function due_replies(messages: DemoMessage[], ads: Map<string, DemoAd>, now: number): DemoMessage[] {
	const replies: DemoMessage[] = [];
	for (const adId of new Set(messages.map((message) => message.adId))) {
		const chat = messages.filter((message) => message.adId === adId);
		const last = chat.at(-1)!;
		const ad = ads.get(adId);
		if (!ad || last.from !== "you" || now - Date.parse(last.at) < REPLY_DELAY_MS) continue;
		const first = chat.find((message) => message.from === "you")!;
		const name = first.name.trim().split(/\s+/)[0] ?? "";
		const day = new Date(Date.parse(first.at) + 2 * DAY_MS);
		const date = `${String(day.getDate()).padStart(2, "0")}.${String(day.getMonth() + 1).padStart(2, "0")}.`;
		const thing = ad.kind === "room" ? ["Das Zimmer", "The room"] : ["Die Wohnung", "The flat"];
		// When our message offers another day ("03.12."), the landlord takes it.
		const agreed = /\b(\d{1,2}\.\d{1,2}\.)/.exec(last.text)?.[1] ?? date;
		const script = ad.english
			? [
					`Hi${name ? ` ${name}` : ""}! Thanks for your message. ${thing[1]} is still free, the warm rent is ${ad.rentWarm} €. Do you have time for a short video call on ${date} at 18:00?`,
					`Great, see you on ${agreed} at 18:00! I will send you the link before.`,
					"All right, thanks!",
				]
			: [
					`Hallo${name ? ` ${name}` : ""}! Danke für deine Nachricht. ${thing[0]} ist noch frei, die Warmmiete ist ${ad.rentWarm} €. Hast du am ${date} um 18 Uhr Zeit für einen kurzen Videocall?`,
					`Super, dann bis ${agreed} um 18 Uhr! Ich schicke dir vorher den Link.`,
					"Alles klar, danke!",
				];
		const answered = chat.filter((message) => message.from === "landlord").length;
		replies.push({
			adId,
			from: "landlord",
			name: ad.landlord,
			email: "",
			text: script[Math.min(answered, script.length - 1)]!,
			at: new Date(Date.parse(last.at) + REPLY_DELAY_MS).toISOString(),
		});
	}
	return replies;
}

const esc = (text: string) => text.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

// "12 Min.", "3 Std.", "2 Tage": the post times the example parser reads (parse_posted in src/listing.ts).
function posted_text(ms: number) {
	const minutes = Math.max(1, Math.round(ms / 60_000));
	if (minutes < 60) return `${minutes} Min.`;
	if (minutes < 24 * 60) return `${Math.round(minutes / 60)} Std.`;
	return `${Math.round(minutes / (24 * 60))} Tage`;
}

function page(title: string, body: string) {
	return `<!doctype html><html lang="de"><head><meta charset="utf-8"><title>${esc(title)}</title>
<style>body{font-family:system-ui,sans-serif;max-width:760px;margin:24px auto;padding:0 16px}.demo{background:#fff3c4;padding:8px 12px;border-radius:6px}
article,.chat,.message{border:1px solid #ddd;border-radius:6px;padding:10px;margin:10px 0}textarea{width:100%;height:120px}</style></head>
<body><p class="demo">Demo site: all ads and people here are made up. <a href="/berlin/flats?sort=newest">Search</a> · <a href="/inbox">Inbox</a></p>
<h1>${esc(title)}</h1>${body}</body></html>`;
}

// The card markup of the example source (src/sources/example-site.ts).
export function search_page(ads: DemoAd[], now: number) {
	const cards = ads.slice(0, SEARCH_SIZE).map(
		(ad) => `<article class="offer" data-id="${ad.id}" data-kind="${ad.kind}" data-lat="${ad.lat}" data-lon="${ad.lon}">
<a href="/offers/${ad.id}">${esc(ad.title)}</a>
<span class="rent">${ad.rentText}</span> <span class="size">${ad.sizeM2} m²</span>${ad.rooms === null ? "" : ` <span class="rooms">${ad.rooms} rooms</span>`}
<span class="place">${esc(ad.place)}</span> <span class="free">${ad.free.split("-").reverse().join(".")}</span>
<span class="posted">${posted_text(now - ad.postedAt)}</span>
</article>`,
	);
	return page("Flats and rooms in Berlin, newest first", cards.join("\n"));
}

function ad_page(ad: DemoAd) {
	return page(
		ad.title,
		`<p>${ad.rentText} · ${ad.sizeM2} m²${ad.rooms === null ? "" : ` · ${ad.rooms} rooms`} · ${esc(ad.place)} · free from ${ad.free}</p>
<p>Posted by ${esc(ad.landlord)}</p>
<div class="description">${esc(ad.description)}</div>
<h2>Write to ${esc(ad.landlord)}</h2>
<form method="post" action="/offers/${ad.id}/contact">
<p><label>Your name <input name="name"></label></p>
<p><label>Your email <input name="email"></label></p>
<p><textarea name="message"></textarea></p>
<p><button type="submit">Send message</button></p>
</form>`,
	);
}

function inbox_page(messages: DemoMessage[], ads: Map<string, DemoAd>) {
	const chats = [...new Set(messages.map((message) => message.adId))].map((adId) => {
		const last = messages.filter((message) => message.adId === adId).at(-1)!;
		const ad = ads.get(adId);
		return `<div class="chat" data-id="${adId}"><a href="/inbox/${adId}">${esc(ad?.landlord ?? "?")}</a> · <span class="title">${esc(ad?.title ?? "")}</span>
· <span class="time">${last.at}</span> · <span class="last">${last.from === "you" ? "You" : esc(last.name)}: ${esc(last.text.slice(0, 80))}</span></div>`;
	});
	return page("Inbox", chats.length ? chats.join("\n") : "<p>No chats yet.</p>");
}

function chat_page(ad: DemoAd, chat: DemoMessage[]) {
	const items = chat.map(
		(message) => `<div class="message" data-from="${message.from}"><b>${message.from === "you" ? "You" : esc(message.name)}</b> <time>${message.at}</time><p>${esc(message.text)}</p></div>`,
	);
	return page(
		`Chat with ${ad.landlord}`,
		`<p>About: <a href="/offers/${ad.id}">${esc(ad.title)}</a></p>${items.join("\n")}
<form method="post" action="/inbox/${ad.id}/reply"><p><textarea name="message"></textarea></p><p><button type="submit">Send</button></p></form>`,
	);
}

// Starts the site. dataDir holds messages.json and state.json (the time the site first started, kept across restarts
// so ad ids and post times stay the same).
export function start_site(port = settings.demoSite.port, dataDir = path.join(PERSONAL_DIR, "demo-site")) {
	const MESSAGES_FILE = path.join(dataDir, "messages.json");
	const STATE_FILE = path.join(dataDir, "state.json");
	fs.mkdirSync(dataDir, { recursive: true });
	if (!fs.existsSync(STATE_FILE)) fs.writeFileSync(STATE_FILE, JSON.stringify({ startedAt: Date.now() }));
	const { startedAt } = JSON.parse(fs.readFileSync(STATE_FILE, "utf8")) as { startedAt: number };
	const read = (): DemoMessage[] => (fs.existsSync(MESSAGES_FILE) ? JSON.parse(fs.readFileSync(MESSAGES_FILE, "utf8")) : []);
	const save = (messages: DemoMessage[]) => fs.writeFileSync(MESSAGES_FILE, JSON.stringify(messages, null, 1));
	const ads_now = () => new Map(demo_ads(settings, startedAt, Date.now()).map((ad) => [ad.id, ad]));
	// Adds the landlord answers that are due, and returns all messages.
	const deliver = () => {
		const messages = read();
		const replies = due_replies(messages, ads_now(), Date.now());
		if (replies.length) save([...messages, ...replies]);
		return [...messages, ...replies];
	};
	const timer = setInterval(deliver, 15_000);

	const server = http.createServer(async (request, response) => {
		const send = (code: number, html: string) => {
			response.writeHead(code, { "Content-Type": "text/html; charset=utf-8" });
			response.end(html);
		};
		const url = new URL(request.url ?? "/", "http://127.0.0.1");
		const ads = ads_now();
		const messages = deliver();
		if (request.method === "GET" && url.pathname === "/") {
			return send(200, page("Demo rental site", `<p>${ads.size} ads online. A new one comes every ${NEW_AD_MS / 60_000} minutes.</p>`));
		}
		if (request.method === "GET" && url.pathname === "/berlin/flats") return send(200, search_page([...ads.values()], Date.now()));
		if (request.method === "GET" && url.pathname === "/inbox") return send(200, inbox_page(messages, ads));
		const match = url.pathname.match(/^\/(offers|inbox)\/(\d+)(?:\/(contact|reply))?$/);
		const ad = match ? ads.get(match[2]!) : undefined;
		if (!match || !ad) return send(404, page("Not found", "<p>This page does not exist.</p>"));
		const chat = messages.filter((message) => message.adId === ad.id);
		if (request.method === "GET" && !match[3]) return send(200, match[1] === "offers" ? ad_page(ad) : chat_page(ad, chat));
		// Only POST /offers/<id>/contact and POST /inbox/<id>/reply.
		const action = match[1] === "offers" ? "contact" : "reply";
		if (request.method !== "POST" || match[3] !== action) return send(404, page("Not found", "<p>This page does not exist.</p>"));
		let body = "";
		for await (const chunk of request) body += chunk;
		const form = new URLSearchParams(body);
		const text = (form.get("message") ?? "").trim();
		if (!text) return send(400, page("Not sent", "<p>The message is empty.</p>"));
		// An answer goes only into a chat that exists.
		if (match[3] === "reply" && chat.length === 0) return send(404, page("Not found", "<p>No chat for this ad yet.</p>"));
		// Read the file again: a landlord answer can come in while the body loads, and must not be lost.
		save([
			...read(),
			{ adId: ad.id, from: "you", name: form.get("name") ?? "", email: form.get("email") ?? "", text, at: new Date().toISOString() },
		]);
		return send(200, page("Sent", `<p class="sent-ok">Your message was sent.</p><p><a href="/inbox/${ad.id}">Open the chat</a></p>`));
	});
	server.on("close", () => clearInterval(timer));
	server.listen(port, "127.0.0.1", () => {
		console.log(`Demo site: http://127.0.0.1:${port}/ (messages in ${MESSAGES_FILE})`);
	});
	return server;
}

if (import.meta.main) start_site();
