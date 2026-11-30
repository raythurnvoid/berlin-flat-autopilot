import { settings } from "./settings.ts";

// What every source parser returns. Missing facts are null, never 0.
export type ScrapedListing = {
	source: SourceName;
	sourceId: string;
	url: string;
	title: string;
	kind: "flat" | "room";
	// Warm rent = everything you pay each month (cold rent + service costs + heating).
	rentWarm: number | null;
	rentCold: number | null;
	sizeM2: number | null;
	rooms: number | null;
	address: string;
	postcode: string | null;
	lat: number | null;
	lon: number | null;
	availableFrom: string | null;
	availableTo: string | null;
	// "unclear": the scan agent looked at the photos and could not tell. null: nobody knows yet.
	floor: Floor | null;
	// The ad text, when the radar read the ad page. The cards show only the title.
	description: string | null;
	// The day the advertiser's account was created, when the ad page shows it.
	sellerSince: string | null;
	wbs: boolean | null;
	// When the ad went online, if the site shows it.
	publishedAt: string | null;
	// Photo URLs on the site. The radar saves copies, because ads and their photos go away.
	imageUrls: string[];
};

export type ListingStatus = "new" | "saved" | "contacted" | "hidden";

// Ground floor includes Hochparterre and Souterrain: all of them are at street level (groundFloorOk in config.json).
export type Floor = "ground" | "upper" | "unclear";

// A failed request or an unexpected page is unknown, not proof that an ad is gone.
export type AdState = "online" | "deleted" | "unknown";

// What a source's check_ad found on an ad page: whether the ad is still online, and facts the search card did not
// show (for example the ad text or the warm rent).
export type AdCheck = { state: AdState; details: Partial<ScrapedListing> };

export type Listing = ScrapedListing & {
	id: string;
	// True when rentWarm is our guess from the cold rent, not a number from the site.
	rentWarmEstimated: boolean;
	distanceKm: number | null;
	bikeMin: number | null;
	walkMin: number | null;
	flags: string[];
	firstSeenAt: string;
	lastSeenAt: string;
	// Last link-check attempt. Kept across scans and restarts so every ad gets a turn.
	adCheckedAt: string | null;
	// When the app started the instant sender for this flat (src/sender.ts).
	sendStartedAt: string | null;
	// The shortest stay the ad states, in months (dates or "für 6 Monate"). null: the ad states no limit.
	stayMonths: number | null;
	// The site's post date, or the time the radar first found the ad when the site shows no date.
	postedAt: string;
	// Saved photo file names, in data/images/<image_folder(id)>/.
	images: string[];
	status: ListingStatus;
};

// A short name for a site, the first part of each listing id ("example-site:123"). The scan agent can also add ads
// it found itself through POST /api/listings, with a source name of its own (no parser).
export type SourceName = string;

// One site the radar reads. src/sources/example-site.ts shows how to write one, and SOURCES in src/main.ts lists
// them (README, "Add your own sites").
export type Source = {
	name: SourceName;
	// The search page. The dashboard links it.
	url: string;
	// false: the radar skips this source.
	enabled: boolean;
	// Loads the search and returns its cards. It throws when the page cannot be read.
	read: () => Promise<ScrapedListing[]>;
	// Optional: loads one ad page and says if the ad is still online (src/ad-checks.ts). Without it, a deleted ad
	// stays on the dashboard until it is a week old.
	check_ad?: (url: string) => Promise<AdCheck>;
};

// Ads posted longer ago are removed with their photos, unless saved or contacted.
export const MAX_AGE_DAYS = 7;

// Typical Berlin service costs incl. heating, per m² per month. Used only when a site shows cold rent.
const SERVICE_COSTS_PER_M2 = 3;

// "1.350 €" -> 1350, "69,10 m²" -> 69.1. Returns null when there is no number.
export function parse_german_number(text: string) {
	const match = text.match(/\d[\d.]*(,\d+)?/);
	if (!match) return null;
	return Number(match[0].replace(/\./g, "").replace(",", "."));
}

// "30.01.2030" -> "2030-01-30". Returns null when there is no date.
export function german_date_to_iso(text: string) {
	const match = text.match(/(\d\d)\.(\d\d)\.(\d{4})/);
	return match ? `${match[3]}-${match[2]}-${match[1]}` : null;
}

// Post times: "20 Sek.", "5 Min.", "3 Std.", "1 T.", "2 Tage", "Heute, 12:53", "Gestern, 22:59", "04.01.2030".
// Returns an ISO time, or null when the text has no post time.
export function parse_posted(text: string, now: Date) {
	const ago = text.match(/(\d+) (Sek|Min|Std|Tag|T\.)/);
	if (ago) {
		const seconds = { Sek: 1, Min: 60, Std: 3600, Tag: 86400, "T.": 86400 }[ago[2] as "Sek" | "Min" | "Std" | "Tag" | "T."];
		return new Date(now.getTime() - Number(ago[1]) * seconds * 1000).toISOString();
	}
	const day = text.match(/(Heute|Gestern), (\d\d):(\d\d)/);
	if (day) {
		const date = new Date(now);
		if (day[1] === "Gestern") date.setDate(date.getDate() - 1);
		date.setHours(Number(day[2]), Number(day[3]), 0, 0);
		return date.toISOString();
	}
	const iso = german_date_to_iso(text);
	return iso ? new Date(`${iso}T00:00:00`).toISOString() : null;
}

export function decode_html(text: string) {
	return text
		.replace(/&nbsp;/g, " ")
		.replace(/&euro;/g, "€")
		.replace(/&sup2;/g, "²")
		.replace(/&quot;/g, '"')
		.replace(/&#0?39;/g, "'")
		.replace(/&lt;/g, "<")
		.replace(/&gt;/g, ">")
		.replace(/&#(\d+);/g, (_, code: string) => String.fromCharCode(Number(code)))
		.replace(/&amp;/g, "&");
}

export function strip_tags(html: string) {
	return decode_html(html.replace(/<[^>]+>/g, " "))
		.replace(/\s+/g, " ")
		.trim();
}

function distance_km(lat: number, lon: number) {
	const rad = (deg: number) => (deg * Math.PI) / 180;
	const { office } = settings;
	const dLat = rad(lat - office.lat);
	const dLon = rad(lon - office.lon);
	const a = Math.sin(dLat / 2) ** 2 + Math.cos(rad(office.lat)) * Math.cos(rad(lat)) * Math.sin(dLon / 2) ** 2;
	return 6371 * 2 * Math.asin(Math.sqrt(a));
}

const NO_ANMELDUNG =
	/ohne anmeldung|keine a(?:nm|mn)eldung|no anmeldung|no registration|anmeldung:? (?:ist )?nicht möglich|anmeldung:? (?:is )?not possible|registration is not possible/i;
// Common scam lines: the landlord is abroad, money or keys go by mail before any viewing, or the only contact is a
// phone number or a chat app.
const SCAM_LINES =
	/\b(bin|lebe|wohne|arbeite) (derzeit |zurzeit |momentan )?im ausland|\bi am (currently )?abroad|out of the country|western union|moneygram|schlüssel(übergabe)? (per|mit der) (post|dhl)|keys? by (post|mail)|kaution (vorab|im voraus)|deposit (in advance|before)|contact only (?:via|by|through|on) (?:phone|whatsapp|call)|contact (?:via|by|through) (?:phone|whatsapp|call)(?:\/(?:phone|whatsapp|call)| or (?:phone|whatsapp|call))? only|kontakt (?:nur|ausschließlich) (?:per|über|via) (?:whatsapp|telefon)/i;

// Month names and day.month dates, for titles like "Feb. 3rd -Mar. 20th" or "Untermiete 15.01.2030 - 27.04.2030".
const MONTH = String.raw`(?:jan(?:uar|uary)?|feb(?:ruar|ruary)?|mär(?:z)?|mar(?:ch)?|apr(?:il)?|mai|may|jun(?:i|e)?|jul(?:i|y)?|aug(?:ust)?|sep(?:t|tember)?|okt(?:ober)?|oct(?:ober)?|nov(?:ember)?|dez(?:ember)?|dec(?:ember)?)\b\.?`;
const DATE = String.raw`\d{1,2}\.\d{1,2}\b\.?(?:\d{2,4})?`;
// A title with an end date, a date range or a month count is a short let. Many sublet titles say only "Untermiete"
// or "sublet" and the dates, so the dates must count too. "Untermiete" alone can be long term, so it
// does not count. "mindestens 6 Monate", "2 Monate rent free" and "1 month deposit" are not short lets.
const TEMPORARY_TITLE = new RegExp(
	[
		String.raw`zwischenmiete|(?<!un)befristet|\bshort[\s-]?term\b|\btempor(?:ary|är)|\bfür (?:ein|1) jahr\b`,
		String.raw`${DATE}\s*(?:[-–]|bis)\s*${DATE}`,
		String.raw`\b(?:bis|until|till)\s+${DATE}`,
		String.raw`\b${MONTH}(?:\s*\d{1,2}(?:st|nd|rd|th)?\.?)?(?:\s+\d{4})?\s*(?:[-–]|\bbis\b|\bto\b|\buntil\b)\s*(?:\d{1,2}\.?\s*)?${MONTH}`,
		String.raw`\b(?:bis|until|till)\s+(?:\d{1,2}\.?\s*)?${MONTH}`,
		String.raw`(?<!mind\.?\s*|mindestens\s*|min\.?\s*|kaution\s*)\b\d+(?:[.,]\d+)?(?:\s*[-–]\s*\d+)?[\s-]*(?:monate?|months?|wochen|weeks?)\b(?!\s*(?:rent[\s-]?free|mietfrei|deposit|kaution))`,
	].join("|"),
	"i",
);

// The longest stay the ad allows: "Mietdauer: 12 bis 24 Monate", "befristet auf 2 Jahre", "für 1 Jahr". A stay of a
// year or more is fine, but the dashboard still shows it. "Mindestmietdauer" and "mindestens" are minimums.
// In the ad text, "für" counts only for a short limit: a sublet text can say "für 5 Jahre" about something else.
// A limit under a year is a short let, as in "für 6 Monate im Auslandssemester". "2 Monate Kaution" and
// "3 Monate mietfrei" are not limits.
const term_pattern = (words: string) =>
	new RegExp(
		String.raw`(?:${words})\s*:?\s*(\d+|eine[mn]?|ein|one|zwei|two|drei|three|vier|four|fünf|five|sechs|six)(?:\s*(?:[-–]|bis|to)\s*(\d+))?\s*(monat(?:e|en)?|months?|wochen?|weeks?|jahr(?:e|en)?|years?)\b(?!\s*(?:kaution|kalt|miete|mietfrei|deposit|rent))`,
		"gi",
	);
const TERM_WORDS = String.raw`(?<!mindest)mietdauer|laufzeit|befristet (?:auf|für)|\bmax(?:imal|\.)?|höchstens`;
const TERM_STRICT = term_pattern(TERM_WORDS);
const TERM_LOOSE = term_pattern(String.raw`${TERM_WORDS}|\bfür|\bfor`);
const NUMBER_WORDS: Record<string, number> = {
	ein: 1, eine: 1, einem: 1, einen: 1, one: 1, zwei: 2, two: 2, drei: 3, three: 3, vier: 4, four: 4, fünf: 5, five: 5, sechs: 6, six: 6,
};

// Each limit the text states, in months. Weeks count as a month at least ("3 bis 5 Wochen" is a short let).
function term_months(text: string, pattern: RegExp) {
	return [...text.matchAll(pattern)].map(([, from, to, unit]) => {
		const count = Number(to ?? NUMBER_WORDS[from!.toLowerCase()] ?? from);
		if (/^(?:woche|week)/i.test(unit!)) return Math.max(1, Math.round((count * 7) / 30.4));
		return /^(?:jahr|year)/i.test(unit!) ? count * 12 : count;
	});
}

// A title that names one month only: "2-Zimmer-Wohnung – nur Dezember" is a 1-month let.
const ONLY_MONTH_TITLE = new RegExp(String.raw`\b(?:nur|only)\s+(?:für\s+|in\s+|for\s+)?${MONTH}(?!\s*(?:[-–]|bis|to|until))`, "i");

// A title with two full dates gives the length of the let: "24. Dez. 2026 – 23. Jan. 2027" is 1 month, so the
// under-3-months rule can skip it. Dates without a year are left out: the length would be a guess.
const DATE_PART = String.raw`(\d{1,2})\.?\s*(\d{1,2}|[a-zä]{3,9})\.?\s*(\d{4})`;
const DATE_RANGE = new RegExp(String.raw`${DATE_PART}\s*(?:[-–]|bis|to|until)\s*${DATE_PART}`, "gi");
const MONTH_NUMBERS: Record<string, number> = {
	jan: 1, feb: 2, mar: 3, mär: 3, apr: 4, mai: 5, may: 5, jun: 6, jul: 7, aug: 8, sep: 9, okt: 10, oct: 10, nov: 11, dez: 12, dec: 12,
};

function date_ms(day: string, month: string, year: string) {
	const number = /^\d+$/.test(month) ? Number(month) : MONTH_NUMBERS[month.slice(0, 3).toLowerCase()];
	return number !== undefined && number >= 1 && number <= 12 ? Date.UTC(Number(year), number - 1, Number(day)) : null;
}

// Each date range in the text, in months.
function range_months(text: string) {
	return [...text.matchAll(DATE_RANGE)].flatMap(([, d1, m1, y1, d2, m2, y2]) => {
		const from = date_ms(d1!, m1!, y1!);
		const to = date_ms(d2!, m2!, y2!);
		return from !== null && to !== null && to >= from ? [Math.round((to - from) / (30.4 * DAY_MS))] : [];
	});
}

// The ad text says the flat itself is at street level: "Die Wohnung befindet sich im Erdgeschoss", "liegt im
// Hochparterre", "• Erdgeschoss •", "Etage: EG". It wins over the floor field, which a seller set to "1" for a flat
// whose text says Erdgeschoss. Words like "Café im Erdgeschoss" do not count.
const GROUND_LEVEL = String.raw`(?:erdgeschoss|hochparterre|souterrain|ground floor|EG)`;
const GROUND_FLOOR_TEXT = new RegExp(
	[
		String.raw`(?:wohnung|apartment|flat|\bsie)\b[^!?]{0,60}?\b(?:befindet sich|liegt|located|is)\b[^.!?]{0,40}?\b(?:im|on the)\s+(?:\S+\s+){0,2}?${GROUND_LEVEL}\b`,
		String.raw`(?:[•*|,]|\s-|etage:?\**)\s*${GROUND_LEVEL}\b\s*(?:\(|[•*|,]|-\s|$)`,
	].join("|"),
	"i",
);
// A title names the flat's own floor: "Handwerkerwohnung mit Potenzial im Erdgeschoss!".
const GROUND_FLOOR_TITLE = /\b(?:im|in the|on the)\s+(?:erdgeschoss|hochparterre|souterrain|ground floor)\b|\berdgeschosswohnung\b|\bEG-wohnung\b/i;

// A room in a shared flat on a site that lists flats: "WG Zimmer zur Untermiete", "Room in a 300 sqm Flatshare", or
// an ad text that looks for one flatmate. "WG-geeignet" (a whole flat fit
// for sharing), "ohne Mitbewohner" and a swap "gegen ... WG-Zimmer" do not count. "Private room in a
// 4-room flat" is a room too, not a whole flat.
const ROOM_TITLE =
	/(?<!\bgegen\b[^.]{0,40})\bWG[\s-]*zimmer|\bzimmer in (?:einer |unserer )?(?:\d+er[\s-]?)?WG\b|\bflat[\s-]?share\b|\bprivate room\b|(?<!ohne |keine[n]? )\bmitbewohner/i;
// "1 Zimmer in Penthouse WG" is a room too.
const ROOM_TEXT = /\bsuchen?\b[^.!?]{0,60}\bmitbewohner|\bzur \d+er[\s-]?WG\b|\b\d zimmer in (?:\w+\s+){0,2}WG\b(?!-)/i;
// A "wanted" ad: someone looks for a flat ("Achtung Suche Wohnung ab 3 zimmer", "(Suche) - Wohnung in
// Berlin"; "Suche 2–3-Zimmer-Wohnung" has an en dash). "Suche Nachmieter" is a real flat.
const WANTED_TITLE = /^(?:achtung\W+)?\(?suche\)?[\s-]+(?!nachmieter)(?:[\w–-]+\s+){0,2}[\w–-]*wohnung/i;
// The flat is only for one person. It is only a note, not a reason to skip the flat.
const SINGLE_ONLY =
	/\bnur (?:an )?(?:eine |einzel)\w*\s*person|(?:nicht an|keine) paare|\bfür eine person, keine wg|\bone person only|\bonly (?:to )?(?:a )?(?:single|one) person|\bno couples/i;
const WOMEN_ONLY =
	/\bnur (?:an |für )?(?:weibliche|frauen|damen)\b|\bfrauen[\s-]?wg\b|\bausschließlich (?:an )?(?:weibliche|frauen)|\bwomen[\s-]only\b|\bfemales?[\s-]only\b|\bonly (?:for |to )?(?:women|females?)\b|\bfor females?(?: tenants?| students?| flatmates?)\b|\bflinta\b|\bfemale (?:person|flatmate|roommate)s?\b/i;
// English ads say "female-only flat ... for female tenants" or "a female/flinta flatmate".
// A payment to the old tenant for furniture or the kitchen is a hard skip. It sits only in the ad
// text. "keine Ablöse", "ohne Ablöse", "ablösefrei" and "Ablöse nicht nötig" mean the opposite.
const ABLOESE = /(?<!keine |keinerlei |kein |ohne |no |without )(?:möbel|küchen)?ablöse(?!frei|[^.!?]{0,30}\b(?:nicht|nein|entfällt)\b)/i;
// Some landlords let a flat only to a household of two persons, so one person cannot rent it.
const TWO_PERSONS_ONLY = /\b(?:nur|ausschließlich)\s+(?:an\s+)?(?:einen?\s+)?(?:2|zwei)[\s-]*personen/i;
// Some landlords let empty flats "for handymen" or as a bare shell: the titles say "Renovierungsbedürftige", "für
// Heimwerker", "Handwerkerwohnung" or "zur freien Gestaltung", often with no ad text on the card. Without this rule
// they reach the instant sender, and they are never furnished.
const NEEDS_RENOVATION =
	/(?<!nicht |kein |keine )renovierungsbedürftig|\bheimwerker|handwerkerwohnung|zur freien Gestaltung/i;

// Each rule: flag, pattern for the title and address, pattern for the ad text (null: the title only). The ad text
// needs stricter patterns, because it often says "ausgetauscht", "kein Tausch", "nicht befristet", "teilmöbliert"
// or "ein paar Minuten".
const FLAG_RULES: [string, RegExp, RegExp | null][] = [
	["swap only", /tausch/i, /(?<!kein |keinen )(tauschwohnung|wohnungstausch|tauschangebot)/i],
	// "unbefristet" means the opposite. A sublet can be long term, so the ad text needs a month count. "Short term"
	// counts only in the title: an ad text may say "no short term".
	[
		"temporary",
		TEMPORARY_TITLE,
		/(?<!keine )zwischenmiete|(?<!un|nicht )befristet|\bsublet\s+(?:-\s*|for\s+)?\d+\s+months?\b/i,
	],
	["wanted ad", WANTED_TITLE, null],
	["single only", SINGLE_ONLY, SINGLE_ONLY],
	// Women-only ads ("Nur weibliche Personen") are flagged, so the sender skips them.
	["women only", WOMEN_ONLY, WOMEN_ONLY],
		["Ablöse", ABLOESE, ABLOESE],
		["two persons only", TWO_PERSONS_ONLY, TWO_PERSONS_ONLY],
		["needs renovation", NEEDS_RENOVATION, NEEDS_RENOVATION],
	// A commuter room is only for weekdays, a home elsewhere, and rarely allows the Anmeldung.
	[
		"commuter room",
		/(?<!keine |kein |no )(?:pendler|commuter|wochenendheimfahrer)/i,
		/pendlerzimmer|\bfür (?:wochenend)?pendler|commuter room|wochenendheimfahrer|weekdays only|nur (?:von )?mo(?:ntag|.)?\s*(?:-|–|bis)\s*fr/i,
	],
	["no Anmeldung", NO_ANMELDUNG, NO_ANMELDUNG],
	// Many cards have no WBS field, but their titles say "nur mit WBS" or "*WBS 140 - 180*".
	// "ohne WBS" and "WBS nicht erforderlich" mean the opposite.
	[
		"WBS needed",
		/(?<!ohne |kein |keinen )\bWBS\b(?![^,.;!]*\bnicht\b)/i,
		/nur mit (?:einem )?WBS|\bWBS\b[\s\d/-]*(?:ist )?(?:erforderlich|notwendig|benötigt|zwingend|required)|wbs[- ]pflichtig|\bWBS\s+(?:m\.|mit)\s+besondere[nmr]?\s+Wohnbedarf/i,
	],
	["scam risk", SCAM_LINES, SCAM_LINES],
	// "unmöbliert" / "unfurnished" mean the opposite. The ad text counts only a fully furnished flat, not "teilmöbliert".
	[
		"furnished",
		/(?<!un)möbliert|(?<!un)furnished|eingerichtet/i,
		/\b(?:voll|komplett|vollständig)\s*möbliert|\bfully furnished/i,
	],
	["couples ok", /paar|couple/i, null],
];

// Warm rent per m² below this is among the cheapest few flats in Berlin. On the private sites, where anyone
// can post, such a price is a common scam sign.
const SCAM_PRICE_PER_M2 = 10;

// On private sites, cheap furnished flats often come from accounts only days or weeks old. Furnished flats from
// older accounts cost much more per m². An old account can be stolen, so a furnished flat far under that is a
// scam sign by itself.
const NEW_ACCOUNT_DAYS = 30;
const NEW_ACCOUNT_PRICE_PER_M2 = 20;
const CHEAP_FURNISHED_PRICE_PER_M2 = 15;

// Service costs with heating are about 3 € per m² or more for almost all of the state companies' flats. Service
// costs far too low are a scam sign (Verbraucherzentrale).
const LOW_SERVICE_COSTS_PER_M2 = 2;

const DAY_MS = 24 * 60 * 60 * 1000;

export function enrich_listing(scraped: ScrapedListing, previous: Listing | undefined, now: string): Listing {
	// The card shows only the cold rent. Keep a warm rent an earlier run read from the ad page, or the agent set
	// after reading the ad (POST /api/listings/<id>/rent).
	const siteRentWarm = scraped.rentWarm ?? (previous && !previous.rentWarmEstimated ? previous.rentWarm : null);
	const rentWarmEstimated = siteRentWarm === null && scraped.rentCold !== null && scraped.sizeM2 !== null;
	const rentWarm = rentWarmEstimated
		? Math.round(scraped.rentCold! + scraped.sizeM2! * SERVICE_COSTS_PER_M2)
		: siteRentWarm;
	const distanceKm = scraped.lat !== null && scraped.lon !== null ? distance_km(scraped.lat, scraped.lon) : null;

	// The card has no details, so keep what an earlier run read from the ad page or the agent found.
	const description = scraped.description ?? previous?.description ?? null;
	const text = `${scraped.title} ${scraped.address}`;
	const flags = FLAG_RULES.filter(
		([, pattern, adTextPattern]) => pattern.test(text) || (description !== null && adTextPattern?.test(description)),
	).map(([flag]) => flag);
	const kind =
		scraped.kind === "flat" && (ROOM_TITLE.test(scraped.title) || (description !== null && ROOM_TEXT.test(description)))
			? "room"
			: scraped.kind;
	// Sites where anyone can post an ad: the demo site, and the sources in privateSites of config.json (so no site name
	// enters the repo). The price checks below run only for these: on sites of agencies and housing companies, cheap
	// old contracts are real.
	const privateSite = scraped.source === "example-site" || settings.privateSites.includes(scraped.source);
	const pricePerM2 = rentWarm !== null && scraped.sizeM2 ? rentWarm / scraped.sizeM2 : null;
	const cheap = pricePerM2 !== null && pricePerM2 < SCAM_PRICE_PER_M2;
	if (privateSite && kind === "flat" && cheap && !flags.includes("swap only") && !flags.includes("scam risk")) {
		flags.push("scam risk");
	}
	const sellerSince = scraped.sellerSince ?? previous?.sellerSince ?? null;
	const accountDays = sellerSince ? (Date.parse(now) - Date.parse(sellerSince)) / DAY_MS : null;
	if (
		privateSite && kind === "flat" && accountDays !== null && accountDays <= NEW_ACCOUNT_DAYS &&
		pricePerM2 !== null && pricePerM2 < NEW_ACCOUNT_PRICE_PER_M2
	) {
		flags.push("new seller account");
	}
	// A sublet costs the tenant's own rent, often an old cheap contract, so its price says nothing.
	if (
		privateSite && kind === "flat" && flags.includes("furnished") && !flags.includes("temporary") &&
		pricePerM2 !== null && pricePerM2 < CHEAP_FURNISHED_PRICE_PER_M2
	) {
		flags.push("cheap for furnished");
	}
	const serviceCosts =
		!rentWarmEstimated && rentWarm !== null && scraped.rentCold !== null && scraped.sizeM2
			? (rentWarm - scraped.rentCold) / scraped.sizeM2
			: null;
	if (serviceCosts !== null && serviceCosts > 0 && serviceCosts < LOW_SERVICE_COSTS_PER_M2) {
		flags.push("low service costs");
	}
	const scamSigns = ["new seller account", "cheap for furnished", "low service costs"];
	if (scamSigns.some((sign) => flags.includes(sign)) && !flags.includes("scam risk")) flags.push("scam risk");
	if (scraped.wbs && !flags.includes("WBS needed")) flags.push("WBS needed");
	if (scraped.availableTo && !flags.includes("temporary")) flags.push("temporary");
	// A stated limit under a year is a short let ("temporary"). A year or more is fine: show "fixed term" instead.
	const dateMonths =
		scraped.availableFrom && scraped.availableTo
			? Math.round((Date.parse(scraped.availableTo) - Date.parse(scraped.availableFrom)) / (30.4 * DAY_MS))
			: null;
	const limits = [
		...term_months(text, TERM_LOOSE),
		...term_months(description ?? "", TERM_STRICT),
		...term_months(description ?? "", TERM_LOOSE).filter((months) => months < 12),
		...range_months(scraped.title),
		...(ONLY_MONTH_TITLE.test(scraped.title) ? [1] : []),
	];
	if (dateMonths !== null) limits.push(dateMonths);
	if (limits.length > 0 && Math.min(...limits) >= 12) {
		if (flags.includes("temporary")) flags.splice(flags.indexOf("temporary"), 1);
		flags.push("fixed term");
	} else if (limits.length > 0 && !flags.includes("temporary")) {
		flags.push("temporary");
	}
	if (kind === "room" && scraped.sizeM2 !== null && scraped.sizeM2 < 14) flags.push("small room");
	// A stale search card must not clear a confirmed deletion on a saved ad.
	if (previous?.flags.includes("ad deleted")) flags.push("ad deleted");

	const firstSeenAt = previous?.firstSeenAt ?? now;
	return {
		...scraped,
		id: `${scraped.source}:${scraped.sourceId}`,
		kind,
		rentWarm,
		rentWarmEstimated,
		distanceKm: distanceKm === null ? null : Math.round(distanceKm * 10) / 10,
		// Straight line x1.3 for real streets, at 15 km/h by bike and 5 km/h on foot.
		bikeMin: distanceKm === null ? null : Math.round(((distanceKm * 1.3) / 15) * 60),
		walkMin: distanceKm === null ? null : Math.round(((distanceKm * 1.3) / 5) * 60),
		availableFrom: scraped.availableFrom ?? previous?.availableFrom ?? null,
		floor:
			GROUND_FLOOR_TITLE.test(scraped.title) || (description !== null && GROUND_FLOOR_TEXT.test(description))
				? "ground"
				: (scraped.floor ?? previous?.floor ?? null),
		description,
		sellerSince,
		flags,
		firstSeenAt,
		lastSeenAt: now,
		adCheckedAt: previous?.adCheckedAt ?? null,
		sendStartedAt: previous?.sendStartedAt ?? null,
		stayMonths: limits.length > 0 ? Math.min(...limits) : null,
		postedAt: scraped.publishedAt ?? firstSeenAt,
		images: previous?.images ?? [],
		status: previous?.status ?? "new",
	};
}
