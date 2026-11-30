import { describe, expect, it } from "vitest";
import { demo_ads, due_replies, NEW_AD_MS, REPLY_DELAY_MS, search_page, type DemoMessage } from "./demo-site.ts";
import { ideal_misses } from "./ideal.ts";
import { enrich_listing } from "./listing.ts";
import { settings } from "./settings.ts";
import { parse_example_site } from "./sources/example-site.ts";

const START = Date.parse("2030-01-10T09:00:00Z");
const SEARCH = "http://127.0.0.1:4480/berlin/flats?sort=newest";

describe("demo_ads", () => {
	it("starts with 10 ads and adds one every few minutes", () => {
		expect(demo_ads(settings, START, START).map((ad) => ad.id)).toEqual(
			["1010", "1009", "1008", "1007", "1006", "1005", "1004", "1003", "1002", "1001"],
		);
		expect(demo_ads(settings, START, START + 2 * NEW_AD_MS)[0]!.id).toBe("1012");
	});

	it("gives the radar a few ideal flats and a few that miss a rule", () => {
		const now = START + 2 * NEW_AD_MS;
		const scraped = parse_example_site(search_page(demo_ads(settings, START, now), now), SEARCH, new Date(now));
		expect(scraped).toHaveLength(12);
		const ideal = scraped
			.map((item) => enrich_listing(item, undefined, new Date(now).toISOString()))
			.filter((listing) => ideal_misses(listing).length === 0)
			.map((listing) => listing.id);
		expect(ideal).toEqual(["example-site:1010", "example-site:1005", "example-site:1004", "example-site:1001"]);
		expect(scraped[0]).toMatchObject({ url: "http://127.0.0.1:4480/offers/1012", rooms: 2 });
	});
});

describe("due_replies", () => {
	const ads = new Map(demo_ads(settings, START, START).map((ad) => [ad.id, ad]));
	const sent: DemoMessage = { adId: "1001", from: "you", name: "Alex Doe", email: "", text: "Hallo!", at: new Date(START).toISOString() };

	it("answers our last message after the delay, once", () => {
		expect(due_replies([sent], ads, START + REPLY_DELAY_MS - 1)).toEqual([]);
		const [reply] = due_replies([sent], ads, START + REPLY_DELAY_MS);
		expect(reply).toMatchObject({ adId: "1001", from: "landlord", at: new Date(START + REPLY_DELAY_MS).toISOString() });
		expect(reply!.text).toMatch(/^Hallo Alex! Danke für deine Nachricht. Die Wohnung ist noch frei, .*Videocall/);
		expect(due_replies([sent, reply!], ads, START + 10 * REPLY_DELAY_MS)).toEqual([]);
	});

	it("goes on with the next line of the talk when we answer", () => {
		const [reply] = due_replies([sent], ads, START + REPLY_DELAY_MS);
		const answer = { ...sent, text: "Gern!", at: new Date(START + 3 * REPLY_DELAY_MS).toISOString() };
		expect(due_replies([sent, reply!, answer], ads, START + 4 * REPLY_DELAY_MS)[0]!.text).toMatch(/^Super, dann bis/);
	});

	it("takes the other day we offer", () => {
		const [reply] = due_replies([sent], ads, START + REPLY_DELAY_MS);
		const answer = { ...sent, text: "Passt es am 04.12. um 18 Uhr?", at: new Date(START + 3 * REPLY_DELAY_MS).toISOString() };
		expect(due_replies([sent, reply!, answer], ads, START + 4 * REPLY_DELAY_MS)[0]!.text).toMatch(/^Super, dann bis 04\.12\. um 18 Uhr/);
	});
});
