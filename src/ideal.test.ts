import { describe, expect, it } from "vitest";
import { ideal_misses } from "./ideal.ts";
import { enrich_listing, type ScrapedListing } from "./listing.ts";
import { settings } from "./settings.ts";

// Tests use the default rules of src/settings.ts: the office at Alexanderplatz, a flat up to 1300 € warm, 40 m² and
// 30 min by bike, a short let up to 1200 € and 25 min, a WG room up to 700 € and 40 min on foot, move-in from
// 1 March to 1 April 2027.
// About 1 km from Alexanderplatz, 5 min by bike.
const base: ScrapedListing = {
	source: "example-site",
	sourceId: "1",
	url: "https://example.com/1",
	title: "2 Zimmer Wohnung",
	kind: "flat",
	rentWarm: 1150,
	rentCold: null,
	sizeM2: 60,
	rooms: 2,
	address: "Mitte",
	postcode: "10119",
	lat: 52.5306,
	lon: 13.4122,
	availableFrom: null,
	availableTo: null,
	floor: null,
	description: null,
	sellerSince: null,
	wbs: null,
	publishedAt: null,
	imageUrls: [],
};
const misses = (listing: Partial<ScrapedListing>) => ideal_misses(enrich_listing({ ...base, ...listing }, undefined, "x"));
// About 23 min by bike from Alexanderplatz.
const OSTKREUZ = { lat: 52.5031, lon: 13.4693 };
// About 28 min by bike.
const TEMPELHOFER_FELD = { lat: 52.473, lon: 13.403 };
const SPANDAU = { lat: 52.5363, lon: 13.2006 };

describe("ideal_misses", () => {
	it("accepts a flat that meets every rule, also with unknown floor and move-in date", () => {
		expect(misses({})).toEqual([]);
		expect(misses({ floor: "upper", availableFrom: "2027-04-01" })).toEqual([]);
		expect(misses({ floor: "unclear" })).toEqual([]);
	});

	it("allows a flat up to 1300 € warm and 30 min by bike, a short let up to 1200 € and 25 min", () => {
		expect(misses({ rentWarm: 1300 })).toEqual([]);
		expect(misses({ rentWarm: 1350 })).toEqual(["warm rent over 1300 €"]);
		const shortLet = { availableFrom: "2027-04-01", availableTo: "2027-09-30", rentWarm: 1000 };
		expect(misses({ ...shortLet, rentWarm: 1250 })).toEqual(["warm rent over 1200 €"]);
		expect(misses({ ...shortLet, ...OSTKREUZ })).toEqual([]);
		expect(misses({ ...shortLet, ...TEMPELHOFER_FELD })).toEqual(["short let over 25 min by bike"]);
		expect(misses({ ...TEMPELHOFER_FELD })).toEqual([]);
		expect(misses({ ...SPANDAU })).toEqual(["over 30 min by bike"]);
		// A lease of a year or more is not a short let.
		expect(misses({ ...TEMPELHOFER_FELD, availableFrom: "2027-04-01", availableTo: "2028-04-30" })).toEqual([]);
	});

	it("names each rule a flat misses", () => {
		expect(misses({ sizeM2: 39 })).toEqual(["under 40 m²"]);
		expect(misses({ sizeM2: 40 })).toEqual([]);
		expect(misses({ availableFrom: "2027-03-01" })).toEqual([]);
		expect(misses({ availableFrom: "2027-02-15" })).toEqual(["free before 2027-03-01"]);
		expect(misses({ availableFrom: "2027-04-02" })).toEqual(["not free by 2027-04-01"]);
		expect(misses({ floor: "ground" })).toEqual(["ground floor"]);
	});

	it("accepts a WG room up to 700 € warm and 40 min on foot, of any size and on the ground floor", () => {
		const room = { kind: "room" as const, title: "WG-Zimmer", sizeM2: 12, rentWarm: 700, floor: "ground" as const };
		expect(misses(room)).toEqual([]);
		expect(misses({ ...room, rentWarm: 701 })).toEqual(["warm rent over 700 €"]);
		// Moritzplatz, about 32 min on foot: fine. Schlesisches Tor, about 47 min: too far.
		expect(misses({ ...room, lat: 52.5037, lon: 13.4107 })).toEqual([]);
		expect(misses({ ...room, lat: 52.5009, lon: 13.4419 })).toEqual(["over 40 min on foot"]);
		expect(misses({ ...room, title: "Pendlerzimmer" })).toEqual(["commuter room"]);
		expect(misses({ ...room, description: "Nur weibliche Personen." })).toEqual(["women only"]);
		expect(misses({ ...room, description: "Möbelablöse 500 €." })).toEqual(["Ablöse"]);
		// 2 months from 1 April is enough for a room, not for a flat.
		expect(misses({ ...room, availableFrom: "2027-04-01", availableTo: "2027-05-31" })).toEqual([]);
		expect(misses({ ...room, availableFrom: "2027-04-01", availableTo: "2027-04-30" })).toEqual(["under 2 months"]);
		expect(misses({ ...room, availableFrom: "2027-03-01", availableTo: "2027-04-30" })).toEqual(["under 2 months"]);
		expect(misses({ ...room, availableFrom: "2027-04-15" })).toEqual(["not free by 2027-04-01"]);
	});

	it("accepts unknown rent, size and street: the message asks about them", () => {
		expect(misses({ rentWarm: null, sizeM2: null })).toEqual([]);
		expect(misses({ postcode: null })).toEqual([]);
		expect(misses({ postcode: null, lat: null, lon: null, address: "Berlin" })).toEqual([]);
	});

	it("never accepts swap, scam, WBS or no-Anmeldung ads, but a one-person flat is fine", () => {
		expect(misses({ title: "Tauschwohnung" })).toEqual(["swap only"]);
		expect(misses({ description: "Ich bin derzeit im Ausland." })).toEqual(["scam risk"]);
		expect(misses({ title: "Zwischenmiete ohne Anmeldung", wbs: true, rentWarm: 1000 })).toEqual(["no Anmeldung", "WBS needed"]);
		expect(misses({ description: "Die Wohnung ist nur für eine Person." })).toEqual([]);
	});

	it("accepts a short let only when it lasts at least 3 months from the latest move-in day", () => {
		const april = { availableFrom: "2027-04-01" };
		expect(misses({ ...april, availableTo: "2027-06-30", rentWarm: 1000 })).toEqual([]);
		expect(misses({ ...april, availableTo: "2027-05-31", rentWarm: 900 })).toEqual(["temporary under 3 months"]);
		// From March to 31 May is 3 months, but only 2 from 1 April.
		expect(misses({ availableFrom: "2027-03-01", availableTo: "2027-05-31", rentWarm: 900 })).toEqual(["temporary under 3 months"]);
		expect(misses({ title: "Zwischenmiete", description: "Untermiete für 4 Monate", rentWarm: 900 })).toEqual([]);
		expect(misses({ title: "Zwischenmiete", description: "Untermiete für 2 Monate", rentWarm: 900 })).toEqual([
			"temporary under 3 months",
		]);
		// Unknown length or rent: the message asks.
		expect(misses({ title: "Zwischenmiete", rentWarm: null, rentCold: null })).toEqual([]);
	});

	it("uses the warm rent estimate when the ad shows only the cold rent", () => {
		// 1000 € cold + 60 m² × 3 € = 1180 € warm.
		expect(misses({ rentWarm: null, rentCold: 1000 })).toEqual([]);
		expect(misses({ rentWarm: null, rentCold: 1200 })).toEqual(["warm rent over 1300 €"]);
	});

	// The tests below change a rule and put it back.
	const room = { kind: "room" as const, title: "WG-Zimmer", sizeM2: 12, rentWarm: 600 };

	it("counts a month from 31 January to the end of February", () => {
		const { moveInLatest } = settings.ideal;
		const { minMonths } = settings.ideal.room;
		settings.ideal.moveInLatest = "2027-01-31";
		settings.ideal.room.minMonths = 1;
		try {
			expect(misses({ ...room, availableTo: "2027-02-28" })).toEqual([]);
		} finally {
			settings.ideal.moveInLatest = moveInLatest;
			settings.ideal.room.minMonths = minMonths;
		}
	});

	it("never accepts a room when room.maxRentWarm is 0, also with an unknown rent", () => {
		const { maxRentWarm } = settings.ideal.room;
		settings.ideal.room.maxRentWarm = 0;
		try {
			expect(misses({ ...room, rentWarm: null, rentCold: null })).toEqual(["rooms are off"]);
		} finally {
			settings.ideal.room.maxRentWarm = maxRentWarm;
		}
	});

	it("never accepts a flat or a short let when its maxRentWarm is 0, also with an unknown rent", () => {
		const { flat, shortLet } = settings.ideal;
		const [flatRent, shortRent] = [flat.maxRentWarm, shortLet.maxRentWarm];
		flat.maxRentWarm = 0;
		shortLet.maxRentWarm = 0;
		try {
			expect(misses({ rentWarm: null, rentCold: null })).toEqual(["flats are off"]);
			expect(misses({ rentWarm: null, rentCold: null, description: "Zwischenmiete für 6 Monate." })).toContain("short lets are off");
		} finally {
			flat.maxRentWarm = flatRent;
			shortLet.maxRentWarm = shortRent;
		}
	});

	it("blocks only the household flags in householdBlocks", () => {
		const { householdBlocks } = settings.ideal;
		settings.ideal.householdBlocks = ["two persons only"];
		try {
			expect(misses({ ...room, description: "Nur weibliche Personen." })).toEqual([]);
			expect(misses({ description: "Nur an zwei Personen." })).toEqual(["two persons only"]);
		} finally {
			settings.ideal.householdBlocks = householdBlocks;
		}
	});
});
