import { describe, expect, it } from "vitest";
import { check_example_site_ad, parse_example_site } from "./example-site.ts";

// Small made-up copies of the page markup. Add a describe block for each source you write.

// 10 Jan 2030, 14:00 local time.
const NOW = new Date(2030, 0, 10, 14, 0);
// Links on the page are relative to the search page.
const SEARCH = "https://example-rentals.test/berlin/flats?sort=newest";

describe("parse_example_site", () => {
	const card = (id: string, inner: string, kind = "flat") =>
		`<article class="offer" data-id="${id}" data-kind="${kind}"><a href="/offers/${id}">Helle Wohnung &amp; Balkon</a>${inner}</article>`;

	it("reads a flat with its warm rent, place, dates and photos", () => {
		const html = card(
			"1",
			`<span class="rent">1.150 € warm</span> <span class="size">60,5 m²</span> <span class="rooms">2 rooms</span>
			<span class="place">Musterweg 4, 10119 Mitte</span> <span class="free">01.03.2027</span>
			<span class="posted">Heute, 12:53</span> <img src="https://example-rentals.test/img/1-1.jpg">`,
		);
		expect(parse_example_site(html, SEARCH, NOW)).toEqual([
			{
				source: "example-site",
				sourceId: "1",
				url: "https://example-rentals.test/offers/1",
				title: "Helle Wohnung & Balkon",
				kind: "flat",
				rentWarm: 1150,
				rentCold: null,
				sizeM2: 60.5,
				rooms: 2,
				address: "Musterweg 4, Mitte",
				postcode: "10119",
				lat: null,
				lon: null,
				availableFrom: "2027-03-01",
				availableTo: null,
				floor: null,
				description: null,
				sellerSince: null,
				wbs: null,
				publishedAt: new Date(2030, 0, 10, 12, 53).toISOString(),
				imageUrls: ["https://example-rentals.test/img/1-1.jpg"],
			},
		]);
	});

	it("reads the coordinates when the card has them", () => {
		const html = card("4", "").replace('data-kind="flat"', 'data-kind="flat" data-lat="52.5306" data-lon="13.4122"');
		expect(parse_example_site(html, SEARCH, NOW)).toEqual([expect.objectContaining({ lat: 52.5306, lon: 13.4122 })]);
	});

	it("keeps a cold rent as cold, leaves missing facts null, and skips a broken card", () => {
		const html =
			card("2", `<span class="rent">600 € cold</span> <span class="place">Kreuzberg</span>`, "room") +
			`<article class="offer" data-id="3">no link</article>`;
		expect(parse_example_site(html, SEARCH, NOW)).toEqual([
			expect.objectContaining({
				sourceId: "2",
				kind: "room",
				rentWarm: null,
				rentCold: 600,
				sizeM2: null,
				rooms: null,
				address: "Kreuzberg",
				postcode: null,
				availableFrom: null,
				publishedAt: null,
				imageUrls: [],
			}),
		]);
	});
});

describe("check_example_site_ad", () => {
	it("knows a deleted ad, and keeps failed answers unknown", () => {
		expect(check_example_site_ad(404, "").state).toBe("deleted");
		expect(check_example_site_ad(410, "").state).toBe("deleted");
		expect(check_example_site_ad(200, '<p class="offer-gone">This offer is gone.</p>').state).toBe("deleted");
		expect(check_example_site_ad(500, "").state).toBe("unknown");
	});

	it("reads the ad text of a live ad", () => {
		expect(check_example_site_ad(200, '<div class="description">Ruhige Lage.<br>Balkon.</div>')).toEqual({
			state: "online",
			details: { description: "Ruhige Lage. Balkon." },
		});
		expect(check_example_site_ad(200, "<p>No text</p>")).toEqual({ state: "online", details: {} });
	});
});
