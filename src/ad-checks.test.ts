import { setTimeout as delay } from "node:timers/promises";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { drop_deleted_ads } from "./ad-checks.ts";
import { ideal_misses } from "./ideal.ts";
import { enrich_listing, type AdCheck, type Listing, type Source } from "./listing.ts";
import type { Store } from "./store.ts";

vi.mock("node:timers/promises", () => ({ setTimeout: vi.fn(async () => {}) }));

// Made-up sources. check_ad answers "online" unless a test changes it.
const check_ad = vi.fn(async (_url: string): Promise<AdCheck> => ({ state: "online", details: {} }));
const source = (name: string, withChecks = true): Source => ({
	name,
	url: `https://example.com/${name}`,
	enabled: true,
	read: async () => [],
	...(withChecks ? { check_ad } : {}),
});
const sources = [source("site-a"), source("site-b"), source("no-checks", false)];

function listing(name: string, id: number): Listing {
	return enrich_listing(
		{
			source: name,
			sourceId: String(id),
			url: `https://example.com/${name}/${id}`,
			title: "Wohnung",
			kind: "flat",
			rentWarm: 900,
			rentCold: null,
			sizeM2: 60,
			rooms: 2,
			address: "Mitte",
			postcode: null,
			// Far from the office (Alexanderplatz in tests), so not ideal; tests that need an ideal flat move it
			// closer, and some also make it too expensive.
			lat: 52.6,
			lon: 13.2,
			availableFrom: null,
			availableTo: null,
			floor: null,
			description: null,
			sellerSince: null,
			wbs: null,
			publishedAt: null,
			imageUrls: [],
		},
		undefined,
		"2030-01-10T10:00:00.000Z",
	);
}

// Near the office, so it can be ideal: 60 m², 900 € warm, 1 km.
const near = (name: string, id: number) =>
	enrich_listing({ ...listing(name, id), lat: 52.5306, lon: 13.4122, postcode: "10119" }, undefined, "x");

function store_of(listings: Listing[]): Store {
	return { listings: Object.fromEntries(listings.map((item) => [item.id, item])), sources: {} };
}

const checked = () => check_ad.mock.calls.map(([url]) => url);

beforeEach(() => {
	vi.clearAllMocks();
	check_ad.mockImplementation(async () => ({ state: "online", details: {} }));
	vi.spyOn(console, "log").mockImplementation(() => {});
});

afterEach(() => {
	vi.restoreAllMocks();
});

describe("drop_deleted_ads", () => {
	it("checks 5 ads per source, 5 s apart, and the next 5 after a reload", async () => {
		const ads = Array.from({ length: 12 }, (_, i) => listing("site-a", i));
		const store = store_of([...ads, listing("site-b", 1), listing("no-checks", 1)]);
		await drop_deleted_ads(store, sources);
		expect(checked()).toEqual([...ads.slice(0, 5).map((item) => item.url), "https://example.com/site-b/1"]);
		expect(store.listings["no-checks:1"]!.adCheckedAt).toBeNull();
		expect(delay).toHaveBeenCalledWith(5000);

		const reloaded = JSON.parse(JSON.stringify(store)) as Store;
		for (const item of Object.values(reloaded.listings)) {
			reloaded.listings[item.id] = enrich_listing(item, item, "2030-01-10T10:15:00.000Z");
		}
		check_ad.mockClear();
		await drop_deleted_ads(reloaded, sources.slice(0, 1));
		expect(checked()).toEqual(ads.slice(5, 10).map((item) => item.url));
	});

	it("removes deleted ads and keeps saved or contacted ads with a warning", async () => {
		const items = [listing("site-a", 1), listing("site-a", 2), listing("site-b", 3)];
		items[1]!.status = "saved";
		items[2]!.status = "contacted";
		const store = store_of(items);
		check_ad.mockImplementation(async () => ({ state: "deleted", details: {} }));
		await drop_deleted_ads(store, sources);
		expect(Object.keys(store.listings)).toEqual(["site-a:2", "site-b:3"]);
		expect(items[1]!.flags).toContain("ad deleted");
		expect(items[2]!.flags).toContain("ad deleted");
		items[1]!.status = "new";
		await drop_deleted_ads(store, sources);
		expect(Object.keys(store.listings)).toEqual(["site-b:3"]);
	});

	it("reads the facts of the ad page, and keeps the warm rent estimate", async () => {
		const item = enrich_listing({ ...listing("site-a", 1), rentWarm: null, rentCold: 800 }, undefined, "x");
		const store = store_of([item]);
		check_ad.mockImplementation(async () => ({ state: "online", details: { description: "Tauschwohnung. Biete 2 Zimmer" } }));
		await drop_deleted_ads(store, sources);
		expect(item).toMatchObject({
			description: "Tauschwohnung. Biete 2 Zimmer",
			flags: ["swap only"],
			rentWarm: 980,
			rentWarmEstimated: true,
		});
		expect(item.adCheckedAt).not.toBeNull();
	});

	it("checks ideal flats first, once an hour each, and not after they are contacted", async () => {
		const ideal = (id: number, checkedMinAgo: number) =>
			Object.assign(near("site-a", id), { adCheckedAt: new Date(Date.now() - checkedMinAgo * 60_000).toISOString() });
		const due = ideal(90, 120);
		const recent = ideal(91, 10);
		const contacted = Object.assign(ideal(92, 120), { status: "contacted" as const });
		expect(ideal_misses(due)).toEqual([]);
		// Too expensive, so not ideal.
		const others = Array.from({ length: 6 }, (_, i) => Object.assign(listing("site-a", i), { rentWarm: 1500 }));
		await drop_deleted_ads(store_of([...others, due, recent, contacted]), sources);
		expect(checked()).toEqual([due.url, ...others.slice(0, 4).map((item) => item.url)]);
	});

	it("a site's warm rent makes a flat no longer ideal", async () => {
		const item = near("site-a", 1);
		expect(ideal_misses(item)).toEqual([]);
		check_ad.mockImplementation(async () => ({ state: "online", details: { rentWarm: 1400, availableFrom: "2027-05-01" } }));
		await drop_deleted_ads(store_of([item]), sources);
		expect(item).toMatchObject({ rentWarm: 1400, rentWarmEstimated: false, availableFrom: "2027-05-01" });
		expect(ideal_misses(item)).toEqual(["warm rent over 1300 €", "not free by 2027-04-01"]);
	});

	it("honors a save click while the ad request is pending", async () => {
		const item = listing("site-a", 1);
		const store = store_of([item]);
		check_ad.mockImplementation(async () => {
			item.status = "saved";
			return { state: "deleted", details: {} };
		});
		await drop_deleted_ads(store, sources);
		expect(store.listings[item.id]?.flags).toContain("ad deleted");
	});

	it("clears a saved ad's warning only after a returning ad is confirmed online", async () => {
		const item = listing("site-a", 1);
		Object.assign(item, { status: "saved", flags: ["ad deleted"], adCheckedAt: "2030-01-10T09:00:00.000Z" });
		const store = store_of([item]);
		check_ad.mockResolvedValueOnce({ state: "unknown", details: {} });
		await drop_deleted_ads(store, sources);
		expect(item.flags).toContain("ad deleted");
		item.lastSeenAt = new Date(Date.now() + 1000).toISOString();
		await drop_deleted_ads(store, sources);
		expect(item.flags).not.toContain("ad deleted");
	});

	it("keeps ads on failed checks and goes on with the next ads", async () => {
		const items = [listing("site-a", 1), listing("site-a", 2), listing("site-b", 1)];
		const store = store_of(items);
		check_ad.mockRejectedValueOnce(new Error("offline")).mockResolvedValueOnce({ state: "deleted", details: {} });
		await expect(drop_deleted_ads(store, sources)).resolves.toBeUndefined();
		expect(Object.keys(store.listings)).toEqual(["site-a:1", "site-b:1"]);
		expect(items[0]!.adCheckedAt).not.toBeNull();
		expect(items[2]!.adCheckedAt).not.toBeNull();
	});
});
