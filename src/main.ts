import fs from "node:fs";
import path from "node:path";
import { drop_deleted_ads } from "./ad-checks.ts";
import { create_geocoder } from "./geocode.ts";
import { ideal_misses } from "./ideal.ts";
import { delete_unused_images, needs_images, save_images } from "./images.ts";
import { enrich_listing, MAX_AGE_DAYS, type ScrapedListing, type Source } from "./listing.ts";
import { read_messages } from "./messages.ts";
import { start_sender } from "./sender.ts";
import { start_server } from "./server.ts";
import { CONFIG_FILE, PERSONAL_DIR, REPO_DIR, settings as config } from "./settings.ts";
import { check_example_site_ad, EXAMPLE_SITE_URL, parse_example_site } from "./sources/example-site.ts";
import { read_store, write_store, type Store } from "./store.ts";

const STORE_FILE = path.join(PERSONAL_DIR, "data", "listings.json");
const IMAGES_DIR = path.join(PERSONAL_DIR, "data", "images");
const MESSAGES_FILE = path.join(PERSONAL_DIR, "data", "messages.json");
const POLL_MINUTES = 15;
const MAX_AGE_MS = MAX_AGE_DAYS * 24 * 60 * 60 * 1000;
// Says honestly what makes the requests.
const USER_AGENT = "berlin-flat-autopilot/0.1 (personal flat search)";

// The radar needs the Edge profile with Playwriter: its email or its Playwriter id (pick_browser in browser.ts).
if (!config.browserEmail && !config.browserId) {
	console.error(`Set "browserEmail" or "browserId" in ${CONFIG_FILE}. See personal-template/config.json and the README.`);
	process.exit(1);
}
for (const folder of ["data", "logs"]) fs.mkdirSync(path.join(PERSONAL_DIR, folder), { recursive: true });
const geocode = create_geocoder(path.join(PERSONAL_DIR, "data", "geocode-cache.json"));
const store: Store = read_store(STORE_FILE);
// Rerun the rules on stored ads, so a new rule also covers ads no search has seen since. Pass no warm
// rent when it was our estimate, so it stays one, as the ad checks do.
for (const listing of Object.values(store.listings)) {
	// Flats stored before the instant sender existed count as seen: the scans already handle them.
	if (listing.sendStartedAt === undefined) listing.sendStartedAt = listing.firstSeenAt;
	const rentWarm = listing.rentWarmEstimated ? null : listing.rentWarm;
	Object.assign(listing, enrich_listing({ ...listing, rentWarm }, listing, listing.lastSeenAt));
}

async function fetch_html(url: string) {
	const response = await fetch(url, {
		headers: { "User-Agent": USER_AGENT, "Accept-Language": "de-DE,de;q=0.9" },
		// A server that never answers would stop every later run.
		signal: AbortSignal.timeout(60_000),
	});
	if (!response.ok) throw new Error(`HTTP ${response.status} from ${new URL(url).host}`);
	return await response.text();
}

// The sites the radar reads, one source each. Write a source for each site you use, following the example, and add
// it here with enabled: true (README, "Add your own sites"). For a site that needs your login or a real browser,
// read the page in your Edge instead of fetch_html:
//   read: async () => parse_my_site(await read_in_browser(config, MY_SITE_URL, ".card", (page) => page.content())),
const SOURCES: Source[] = [
	{
		// A made-up site that shows the shape of a source. It stays off: its domain does not exist.
		name: "example-site",
		url: EXAMPLE_SITE_URL,
		enabled: false,
		read: async () => parse_example_site(await fetch_html(EXAMPLE_SITE_URL)),
		check_ad: async (url) => {
			const response = await fetch(url, { headers: { "User-Agent": USER_AGENT }, signal: AbortSignal.timeout(30_000) });
			return check_example_site_ad(response.status, await response.text());
		},
	},
];

// Saves one card or post in the store. Returns null when it is over budget or too old to track.
async function store_item(item: ScrapedListing, checkedAt: string) {
	// Over budget even before service costs.
	if ((item.rentWarm ?? item.rentCold ?? 0) > config.keepMaxRentWarm) return null;
	const previous = store.listings[`${item.source}:${item.sourceId}`];
	// Ads posted more than a week ago are not tracked.
	if (!previous && item.publishedAt && Date.parse(item.publishedAt) < Date.now() - MAX_AGE_MS) return null;
	if (item.lat === null) {
		const query = (place: string) => [place, item.postcode, "Berlin"].filter(Boolean).join(", ");
		// People type streets in many ways ("Wienerstr."). If the street is not found, use the postcode area, then
		// the district center. Nominatim ignores a postcode next to a district name: "Kreuzberg, 10997, Berlin"
		// gave the Kreuzberg center for every postcode, "10997 Berlin" gives the postcode area.
		const district = item.address.split(", ").at(-1)!;
		const point =
			(district !== item.address ? await geocode(query(item.address)) : null) ??
			(item.postcode ? await geocode(`${item.postcode} Berlin`) : null) ??
			(await geocode(query(district)));
		if (point) Object.assign(item, point);
	}
	const listing = enrich_listing(item, previous, checkedAt);
	if (listing.rentWarm !== null && listing.rentWarm > config.keepMaxRentWarm) return null;
	if (needs_images(item, previous)) listing.images = await save_images(IMAGES_DIR, listing.id, item.imageUrls, USER_AGENT);
	store.listings[listing.id] = listing;
	return { listing, isNew: !previous };
}

async function run_source(source: Source) {
	const checkedAt = new Date().toISOString();
	const previous = store.sources[source.name];
	try {
		const scraped = await source.read();
		if (scraped.length === 0) throw new Error("Found no listings. The site may have changed its page.");
		let added = 0;
		for (const item of scraped) {
			if ((await store_item(item, checkedAt))?.isNew) added++;
		}
		store.sources[source.name] = { state: "ok", message: null, count: scraped.length, checkedAt, url: source.url };
		console.log(`${checkedAt} ${source.name}: ${scraped.length} found, ${added} new`);
	} catch (error) {
		const message = error instanceof Error ? error.message : String(error);
		store.sources[source.name] = { state: "error", message, count: previous?.count ?? 0, checkedAt, url: source.url };
		console.log(`${checkedAt} ${source.name}: ${message}`);
	}
	write_store(STORE_FILE, store);
}

// Drops ads posted more than a week ago, unless saved or contacted, then deletes the photos nobody uses.
function prune_old_listings() {
	for (const [id, listing] of Object.entries(store.listings)) {
		// A hidden ad that is still online stays too. Without a post date it would come back as "new" next run.
		const hiddenAndOnline = listing.status === "hidden" && Date.parse(listing.lastSeenAt) >= Date.now() - MAX_AGE_MS;
		const kept = listing.status === "saved" || listing.status === "contacted" || hiddenAndOnline;
		if (!kept && Date.parse(listing.postedAt) < Date.now() - MAX_AGE_MS) delete store.listings[id];
	}
	write_store(STORE_FILE, store);
	delete_unused_images(IMAGES_DIR, Object.keys(store.listings));
}

let running = false;
let lastRunAt = 0;
async function run_all() {
	if (running) return;
	running = true;
	lastRunAt = Date.now();
	try {
		const sources = SOURCES.filter((source) => source.enabled);
		for (const source of sources) await run_source(source);
		await drop_deleted_ads(store, sources);
		start_sender(Object.values(store.listings), PERSONAL_DIR, REPO_DIR);
		prune_old_listings();
	} catch (error) {
		// For example a file that another program holds open. Log it and try again in the next run, do not stop the app.
		console.log(`${new Date().toISOString()} run failed: ${error instanceof Error ? error.message : String(error)}`);
	} finally {
		running = false;
	}
}

start_server({
	port: config.port,
	imagesDir: IMAGES_DIR,
	get_state: () => {
		// Read on each request: the sender and the inbox reader write this file, not the app.
		const { messages, error } = read_messages(MESSAGES_FILE);
		return {
			maxRentWarm: config.keepMaxRentWarm,
			// The dashboard's default filters, so they hide no ideal flat.
			minSizeM2: config.ideal.flat.minSizeM2,
			maxBikeMin: Math.max(config.ideal.flat.maxBikeMin, config.ideal.shortLet.maxBikeMin),
			office: config.office,
			running,
			listings: Object.values(store.listings).map((listing) => ({ ...listing, idealMisses: ideal_misses(listing) })),
			sources: store.sources,
			messages,
			messagesError: error,
		};
	},
	set_status: (id, status) => {
		const listing = store.listings[id];
		if (!listing) return false;
		listing.status = status;
		write_store(STORE_FILE, store);
		return true;
	},
	set_floor: (id, floor) => {
		const listing = store.listings[id];
		if (!listing) return false;
		listing.floor = floor;
		write_store(STORE_FILE, store);
		return true;
	},
	// Not an estimate any more, so later scans keep it (enrich_listing keeps a previous non-estimated warm rent).
	set_rent: (id, rentWarm) => {
		const listing = store.listings[id];
		if (!listing) return false;
		listing.rentWarm = rentWarm;
		listing.rentWarmEstimated = false;
		write_store(STORE_FILE, store);
		return true;
	},
	add_listing: async (item) => {
		const checkedAt = new Date().toISOString();
		const result = await store_item(item, checkedAt);
		// A source the radar does not read itself gets a status line too, so the dashboard shows it.
		if (!SOURCES.some((source) => source.name === item.source)) {
			const count = Object.values(store.listings).filter((listing) => listing.source === item.source).length;
			store.sources[item.source] = { state: "ok", message: null, count, checkedAt, url: new URL(item.url).origin };
		}
		write_store(STORE_FILE, store);
		if (!result) return { stored: false, reason: "over the rent limit or posted over a week ago" };
		return { stored: true, isNew: result.isNew, id: result.listing.id, idealMisses: ideal_misses(result.listing) };
	},
	run_now: () => void run_all(),
});
console.log(`Dashboard: http://127.0.0.1:${config.port}`);

void run_all();
// A scheduled agent starts most runs (POST /api/run). This timer runs only when no run started for POLL_MINUTES,
// so the radar keeps working when the agent does not run.
setInterval(() => {
	if (Date.now() - lastRunAt >= POLL_MINUTES * 60_000) void run_all();
}, 60_000);
