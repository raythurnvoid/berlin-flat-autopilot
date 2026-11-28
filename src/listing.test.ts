import { describe, expect, it } from "vitest";
import { enrich_listing, german_date_to_iso, parse_german_number, parse_posted, type ScrapedListing } from "./listing.ts";

// "example-site" is a private site (anyone can post), so the price checks run; "other-site" is not.
const base: ScrapedListing = {
	source: "example-site",
	sourceId: "1",
	url: "https://example.com/1",
	title: "2 Zimmer Wohnung",
	kind: "flat",
	rentWarm: null,
	rentCold: 900,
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

describe("parse_german_number", () => {
	it("reads German thousands and decimals", () => {
		expect(parse_german_number("1.350 €")).toBe(1350);
		expect(parse_german_number("69,10 m²")).toBe(69.1);
		expect(parse_german_number("no number")).toBeNull();
	});
});

describe("german_date_to_iso", () => {
	it("turns a German date into ISO", () => {
		expect(german_date_to_iso("frei ab 16.01.2030")).toBe("2030-01-16");
		expect(german_date_to_iso("sofort")).toBeNull();
	});
});

describe("parse_posted", () => {
	// 10 Jan 2030, 14:00 local time.
	const now = new Date(2030, 0, 10, 14, 0);

	it("reads times relative to now", () => {
		expect(parse_posted("5 Min.", now)).toBe(new Date(2030, 0, 10, 13, 55).toISOString());
		expect(parse_posted("3 Std.", now)).toBe(new Date(2030, 0, 10, 11, 0).toISOString());
		expect(parse_posted("2 Tage", now)).toBe(new Date(2030, 0, 8, 14, 0).toISOString());
		expect(parse_posted("Heute, 12:53", now)).toBe(new Date(2030, 0, 10, 12, 53).toISOString());
		expect(parse_posted("Gestern, 22:59", now)).toBe(new Date(2030, 0, 9, 22, 59).toISOString());
	});

	it("reads a date, and returns null without a time", () => {
		expect(parse_posted("04.01.2030", now)).toBe(new Date(2030, 0, 4).toISOString());
		expect(parse_posted("TOP", now)).toBeNull();
	});
});

describe("enrich_listing", () => {
	it("uses the post date, or the first time the radar saw the ad", () => {
		expect(enrich_listing(base, undefined, "2030-01-10T10:00:00.000Z").postedAt).toBe("2030-01-10T10:00:00.000Z");
		const posted = enrich_listing({ ...base, publishedAt: "2030-01-04T09:00:00.000Z" }, undefined, "x");
		expect(posted.postedAt).toBe("2030-01-04T09:00:00.000Z");
	});

	it("keeps saved photos from the last run", () => {
		const first = enrich_listing(base, undefined, "x");
		expect(first.images).toEqual([]);
		expect(enrich_listing(base, { ...first, images: ["0.jpg"] }, "y").images).toEqual(["0.jpg"]);
	});

	it("estimates warm rent from cold rent and size", () => {
		const listing = enrich_listing(base, undefined, "2030-01-10T10:00:00.000Z");
		expect(listing.rentWarm).toBe(1080);
		expect(listing.rentWarmEstimated).toBe(true);
	});

	it("keeps a warm rent from the site", () => {
		const listing = enrich_listing({ ...base, rentWarm: 950 }, undefined, "2030-01-10T10:00:00.000Z");
		expect(listing.rentWarm).toBe(950);
		expect(listing.rentWarmEstimated).toBe(false);
	});

	it("measures the distance to the office (Alexanderplatz in tests)", () => {
		// About 1 km from Alexanderplatz.
		const listing = enrich_listing(base, undefined, "2030-01-10T10:00:00.000Z");
		expect(listing.distanceKm).toBe(1);
		expect(listing.bikeMin).toBe(5);
		expect(listing.walkMin).toBe(15);
		expect(enrich_listing({ ...base, lat: null, lon: null }, undefined, "x").walkMin).toBeNull();
	});

	it("adds warning flags", () => {
		const listing = enrich_listing(
			{ ...base, title: "Zwischenmiete ohne Anmeldung, für Paar", wbs: true },
			undefined,
			"2030-01-10T10:00:00.000Z",
		);
		expect(listing.flags).toEqual(["temporary", "no Anmeldung", "couples ok", "WBS needed"]);
		const sublet = enrich_listing({ ...base, title: "Zwischenmiete", availableTo: "2027-03-01" }, undefined, "x");
		expect(sublet.flags).toEqual(["temporary"]);
	});

	it("warns about English sublets with a month count", () => {
		const flags = (title: string) => enrich_listing({ ...base, title }, undefined, "x").flags;
		expect(flags("Apartment to sublet - 1 month")).toEqual(["temporary"]);
		expect(flags("Apartment to sublet for 2 months")).toEqual(["temporary"]);
		expect(flags("Apartment to sublet long term")).toEqual([]);
		expect(flags("Apartment, 1 month deposit")).toEqual([]);
		expect(flags("Short term 4 months")).toEqual(["temporary"]);
		expect(flags("Short-term rental in Berlin")).toEqual(["temporary"]);
		const listing = enrich_listing({ ...base, description: "Available for sublet for 1 month." }, undefined, "x");
		expect(listing.flags).toEqual(["temporary"]);
	});

	it("warns about a month count in German titles", () => {
		const flags = (title: string) => enrich_listing({ ...base, title }, undefined, "x").flags;
		expect(flags("Wohnung in Berlin für 6 Monate ab 1. Dezember")).toEqual(["temporary"]);
		expect(flags("Wohnung für 1 Monat")).toEqual(["temporary"]);
		expect(flags("Wohnung für Paare")).toEqual(["couples ok"]);
	});

	it("warns about date ranges, end dates and month counts in sublet titles", () => {
		const flags = (title: string) => enrich_listing({ ...base, title }, undefined, "x").flags;
		expect(flags("Sublet of my bright flat Feb. 3rd -Mar. 20th")).toEqual(["temporary"]);
		expect(flags("Untermiete Dezember - Jan! / Studio Apartment")).toEqual(["temporary"]);
		expect(flags("Sublet / Untermiete 15.01.2030 - 27.04.2030")).toEqual(["temporary"]);
		expect(flags("Untermiete ab 15.01 bis 28.03")).toEqual(["temporary"]);
		expect(flags("Untermiete bis April 2028: 2-Zimmer-Wohnung")).toEqual(["temporary"]);
		expect(flags("2-3 month Sublet in Berlin")).toEqual(["temporary"]);
		expect(flags("Tolle Wohnung zur Untermiete für 1 Jahr")).toEqual(["fixed term"]);
		expect(flags("2 Zimmer Wohnung zur Untermiete")).toEqual([]);
		expect(flags("1 MONTH RENT FREE - bright studio")).toEqual([]);
		expect(flags("Wohnung, mindestens 12 Monate")).toEqual([]);
		expect(flags("Besichtigung am Samstag von 12:00 bis 13:00 Uhr")).toEqual([]);
		expect(flags("2-Zimmer-Wohnung mit WBS bis 140")).toEqual(["WBS needed"]);
	});

	it("warns about WBS in the title or ad text, but not without WBS", () => {
		const flags = (title: string, description: string | null = null) =>
			enrich_listing({ ...base, title, description }, undefined, "x").flags;
		expect(flags("2-Zimmer-Wohnung *WBS 140 - 180*")).toEqual(["WBS needed"]);
		expect(flags("Nahe Poststadion - nur mit WBS 100/ 140 besonderer Wohnbedarf")).toEqual(["WBS needed"]);
		expect(flags("2 Zimmer ohne WBS")).toEqual([]);
		expect(flags("2 Zimmer, WBS nicht erforderlich")).toEqual([]);
		expect(flags("2 Zimmer", "Ein WBS 140 ist erforderlich.")).toEqual(["WBS needed"]);
			expect(flags("2 Zimmer", "Mit WBS m. besonderem Wohnbedarf, 3 Zimmer mit Aufzug")).toEqual(["WBS needed"]);
		expect(flags("2 Zimmer", "Kein WBS nötig, die WBS-Grenzen gelten hier nicht.")).toEqual([]);
		expect(enrich_listing({ ...base, title: "Nur mit WBS", wbs: true }, undefined, "x").flags).toEqual(["WBS needed"]);
	});

	it("warns when registration is not possible", () => {
		const flags = (description: string) => enrich_listing({ ...base, description }, undefined, "x").flags;
		expect(flags("Anmeldung nicht möglich.")).toEqual(["no Anmeldung"]);
		expect(flags("Anmeldung ist nicht möglich.")).toEqual(["no Anmeldung"]);
		expect(flags("Registration is not possible.")).toEqual(["no Anmeldung"]);
		// A mixed-language post and a typo.
		expect(flags("Anmeldung is not possible.")).toEqual(["no Anmeldung"]);
		expect(flags("Keine Amneldung möglich")).toEqual(["no Anmeldung"]);
		// A post with a "Label: value" line.
		expect(flags("Anmeldung: Not possible")).toEqual(["no Anmeldung"]);
		expect(flags("Anmeldung ist möglich. Registration is possible.")).toEqual([]);
	});

	it("marks furnished flats, but not unfurnished ones", () => {
		const flags = (title: string) => enrich_listing({ ...base, title }, undefined, "x").flags;
		expect(flags("Vollmöblierte Wohnung")).toEqual(["furnished"]);
		expect(flags("Fully furnished flat")).toEqual(["furnished"]);
		expect(flags("Hell, ruhig und schön eingerichtet")).toEqual(["furnished"]);
		expect(flags("2 Zimmer, unmöbliert")).toEqual([]);
		expect(flags("Unfurnished flat")).toEqual([]);
	});

	it("reads a WG room from the title or ad text of a flat ad", () => {
		const kind = (title: string, description: string | null = null) =>
			enrich_listing({ ...base, title, description }, undefined, "x").kind;
		expect(kind("WG Zimmer zur Untermiete")).toBe("room");
		expect(kind("FRAUEN WG-Zimmer in Berlin")).toBe("room");
		expect(kind("FRAUEN WG- Zimmer, BESCHREIBUNG LESEN !!")).toBe("room");
		expect(kind("Room in a 300 sqm Flatshare")).toBe("room");
		expect(kind("Private room in a bright 4-room flat")).toBe("room");
		expect(kind("2 Zimmer", "Ich bleibe in der Wohnung und suche für diese Zeit einen Mitbewohner.")).toBe("room");
		expect(kind("Wohnung zur Miete", "Objektbeschreibung 1 Zimmer in Penthouse WG!!! mit Dachterrasse.")).toBe("room");
		expect(kind("Wohnung zur Miete", "Wir bieten 2 Zimmer in WG-geeigneter Lage.")).toBe("flat");
		expect(kind("3-Zimmer-Wohnung, WG-geeignet")).toBe("flat");
		expect(kind("Ganze Wohnung ohne Mitbewohner, ca. 48 m2")).toBe("flat");
		expect(kind("Tausche 1-Zimmer-Wohnung gegen günstige Wohnung oder WG-Zimmer")).toBe("flat");
		expect(kind("2 Zimmer", "Die Wohnung ist auch für eine WG geeignet.")).toBe("flat");
	});

	it("flags a wanted ad, but not a Nachmieter ad", () => {
		const flags = (title: string) => enrich_listing({ ...base, title }, undefined, "x").flags;
		expect(flags("Achtung Suche Wohnung ab 3 zimmer")).toEqual(["wanted ad"]);
		expect(flags("Suche 2-Zimmer-Wohnung in Berlin")).toEqual(["wanted ad"]);
		expect(flags("(Suche) - Wohnung in Berlin gesucht")).toEqual(["wanted ad"]);
		expect(flags("Suche 2–3-Zimmer-Wohnung in Berlin")).toEqual(["wanted ad"]);
		expect(flags("Suche Nachmieter für 2-Zimmer-Wohnung")).toEqual([]);
		expect(flags("Helle Wohnung, Suche abgeschlossen")).toEqual([]);
	});

	it("flags a flat that is only for one person, but not a flat that suits one", () => {
		const flags = (description: string) => enrich_listing({ ...base, description }, undefined, "x").flags;
		expect(flags("Ich vermiete die Wohnung nur an eine Einzelperson, nicht an Paare.")).toEqual(["single only"]);
		expect(flags("Nur an Einzelperson. Keine Paare.")).toEqual(["single only"]);
		expect(flags("Für eine Person, keine WG, keine Partys.")).toEqual(["single only"]);
		expect(flags("Helles Pendlerzimmer nahe der S-Bahn.")).toEqual(["commuter room"]);
		expect(flags("Zimmer für Wochenendheimfahrer")).toEqual(["commuter room"]);
		expect(flags("Ruhiges Zimmer, ideal für Pendler.")).toEqual(["commuter room"]);
		expect(flags("Das Zimmer ist nur Mo - Fr frei.")).toEqual(["commuter room"]);
		expect(flags("WG-Zimmer, keine Pendler")).toEqual([]);
		expect(flags("Only one person, no couples.")).toEqual(["single only"]);
		expect(flags("Schöne Wohnung für zwei Personen, auch Paare willkommen.")).toEqual([]);
		expect(flags("Ideal für eine Person oder ein Paar.")).toEqual([]);
	});

	it("flags a place for women only, but not a mixed one", () => {
		const flags = (description: string) => enrich_listing({ ...base, description }, undefined, "x").flags;
		expect(flags("Untermiete Dez/Jan. Nur weibliche Personen.")).toEqual(["women only"]);
		expect(flags("Nur für Frauen, bitte.")).toEqual(["women only"]);
		expect(flags("Gemütliche Frauen-WG sucht Mitbewohnerin.")).toEqual(["women only"]);
		expect(flags("Women only, no smoking please.")).toEqual(["women only"]);
		expect(flags("Female-only flat, two rooms for female tenants.")).toEqual(["women only"]);
		expect(flags("Looking for a quiet female/flinta flatmate, non-smoker.")).toEqual(["women only"]);
		expect(flags("Frauen und Männer sind willkommen.")).toEqual([]);
		expect(flags("Nur Nichtraucher, weibliche oder männliche Personen.")).toEqual([]);
	});

	it("flags an Ablöse and a two-person-only flat, but not the opposite", () => {
		const flags = (description: string) => enrich_listing({ ...base, description }, undefined, "x").flags;
		expect(flags("Küche gegen Ablöse von 800 € zu übernehmen.")).toEqual(["Ablöse"]);
		expect(flags("Möbelablöse 2.000 €, Küche bleibt.")).toEqual(["Ablöse"]);
		expect(flags("Keine Ablöse, keine Provision.")).toEqual([]);
		expect(flags("Ohne Ablöse zu vermieten.")).toEqual([]);
		expect(flags("Eine Ablöse ist nicht erforderlich.")).toEqual([]);
		expect(flags("Ablösefrei.")).toEqual([]);
		expect(flags("Vergabe ausschließlich an einen 2-Personen-Haushalt.")).toEqual(["two persons only"]);
		expect(flags("Nur an zwei Personen.")).toEqual(["two persons only"]);
		expect(flags("Ideal für zwei Personen.")).toEqual([]);
	});

	it("flags a flat that needs renovation, but not one that does not", () => {
		const flags = (title: string) => enrich_listing({ ...base, title }, undefined, "x").flags;
		expect(flags("Renovierungsbedürftige 3-Zimmer-Wohnung im Hinterhaus")).toEqual(["needs renovation"]);
		expect(flags("Für Heimwerker: helle 2-Zimmer-Wohnung")).toEqual(["needs renovation"]);
		expect(flags("Handwerkerwohnung mit 3 Zimmern")).toEqual(["needs renovation"]);
		expect(flags("3-Zimmer-Wohnung zur freien Gestaltung - ab sofort")).toEqual(["needs renovation"]);
		expect(flags("Helle 2-Zimmer-Wohnung, nicht renovierungsbedürftig")).toEqual([]);
		expect(flags("Frisch renovierte 2-Zimmer-Wohnung")).toEqual([]);
	});

	it("shows a limit of a year or more as fixed term, not temporary", () => {
		const flags = (description: string, dates: Partial<ScrapedListing> = {}) =>
			enrich_listing({ ...base, description, ...dates }, undefined, "x").flags;
		expect(flags("Mietdauer: 12 bis 24 Monate")).toEqual(["fixed term"]);
		expect(flags("Der Mietvertrag ist befristet auf 2 Jahre.")).toEqual(["fixed term"]);
		expect(flags("Der Mietvertrag ist befristet auf 6 Monate.")).toEqual(["temporary"]);
		expect(flags("Zwischenmiete für 3 Monate, Mietdauer max. 1 Jahr")).toEqual(["temporary"]);
		expect(flags("Mindestmietdauer: 24 Monate")).toEqual([]);
		expect(flags("Ich wohne hier für 5 Jahre, Zwischenmiete Dezember bis Januar.")).toEqual(["temporary"]);
		expect(flags("Meine Freundin ist von Januar bis Juni für 6 Monate im Ausland.")).toEqual(["temporary"]);
		expect(flags("Höchstens 2 Monate Kaution, für 3 Monate mietfrei.")).toEqual([]);
		expect(flags("", { availableFrom: "2027-01-01", availableTo: "2027-12-31" })).toEqual(["fixed term"]);
		expect(flags("", { availableFrom: "2026-12-01", availableTo: "2027-03-31" })).toEqual(["temporary"]);
	});

	it("reads the length of a let from two full dates in the title", () => {
		const months = (title: string) => enrich_listing({ ...base, title }, undefined, "x").stayMonths;
		expect(months("Zwischenmieter*innen gesucht / 24. Dez. 2026 – 23. Jan. 2027")).toBe(1);
		expect(months("2 Zimmer Wohnung von 29.01.2030 bis 16.03.2030 zur Untermiete.")).toBe(2);
		expect(months("Sublet 15 Dec 2026 - 15 Mar 2027")).toBe(3);
		expect(months("Untermiete 15.01.2030 - 27.04.2030")).toBe(3);
		expect(months("Untermiete ab 15.01 bis 28.03")).toBeNull();
		expect(months("1.1-31.3 frische 2-Zimmerwohnung")).toBeNull();
	});

	it("reads a let of weeks or of one named month as a short let", () => {
		const stay = (title: string, description: string | null = null) =>
			enrich_listing({ ...base, title, description }, undefined, "x").stayMonths;
		expect(stay("2-Zimmer-Wohnung – nur Dezember")).toBe(1);
		expect(stay("Wohnung only in January")).toBe(1);
		expect(stay("Wohnung", "für mindestens drei und höchstens fünf Wochen")).toBe(1);
		expect(stay("Wohnung", "Mietdauer: 6 Wochen")).toBe(1);
		expect(stay("Wohnung nur Dezember bis März")).toBeNull();
		expect(stay("Maisonette nur mit Balkon")).toBeNull();
	});

	it("reads swap, temporary and Anmeldung warnings from the ad text, but not furnished or couples", () => {
		const flags = (description: string) => enrich_listing({ ...base, description }, undefined, "x").flags;
		expect(flags("Tauschwohnung. Biete 2 Zimmer")).toEqual(["swap only"]);
		expect(flags("Nur befristet bis Mai, keine Anmeldung möglich")).toEqual(["temporary", "no Anmeldung"]);
		expect(flags("Unbefristeter Mietvertrag, teilmöbliert, ein paar Minuten zur U-Bahn")).toEqual([]);
	});

	it("ignores the same words in a normal ad text", () => {
		const flags = (description: string) => enrich_listing({ ...base, description }, undefined, "x").flags;
		expect(flags("Die Fenster wurden 2024 ausgetauscht, neue Heizung im Austausch.")).toEqual([]);
		expect(flags("Kein Tauschangebot. Der Mietvertrag ist nicht befristet, keine Zwischenmiete.")).toEqual([]);
		expect(flags("Die Kaution geht auf ein Treuhandkonto. Erlebe im Ausland viel, wohne aber hier.")).toEqual([]);
	});

	it("warns about scam lines in the ad text and very cheap flats on private sites", () => {
		const flags = (listing: Partial<ScrapedListing>) => enrich_listing({ ...base, ...listing }, undefined, "x").flags;
		expect(flags({ description: "Ich bin derzeit im Ausland, die Schlüssel per Post." })).toEqual(["scam risk"]);
		expect(flags({ description: "The keys by mail after the deposit in advance." })).toEqual(["scam risk"]);
		expect(flags({ description: "Room 590 EUR, contact only via WhatsApp or call." })).toEqual(["scam risk"]);
		expect(flags({ description: "Studio, contact by phone/WhatsApp only." })).toEqual(["scam risk"]);
		expect(flags({ description: "Kontakt nur per WhatsApp." })).toEqual(["scam risk"]);
		expect(flags({ description: "Contact us via the site or by phone." })).toEqual([]);
		// 60 m² for 590 € warm is under 10 €/m².
		expect(flags({ rentWarm: 590 })).toEqual(["scam risk"]);
		expect(flags({ rentWarm: 590, source: "other-site" })).toEqual([]);
		expect(flags({ rentWarm: 590, title: "Tauschwohnung" })).toEqual(["swap only"]);
		expect(flags({ rentWarm: 650 })).toEqual([]);
	});

	it("warns about cheap flats from new seller accounts on private sites", () => {
		const now = "2030-01-11T12:00:00.000Z";
		const flags = (listing: Partial<ScrapedListing>) => enrich_listing({ ...base, ...listing }, undefined, now).flags;
		// 60 m² for 1080 € warm (the estimate) is 18 €/m².
		expect(flags({ sellerSince: "2030-01-08" })).toEqual(["new seller account", "scam risk"]);
		expect(flags({ sellerSince: "2026-09-01" })).toEqual([]);
		// 1300 € cold is 24.7 €/m² warm: a normal price.
		expect(flags({ sellerSince: "2030-01-08", rentCold: 1300 })).toEqual([]);
		expect(flags({ sellerSince: "2030-01-08", source: "other-site" })).toEqual([]);
		const first = enrich_listing({ ...base, sellerSince: "2030-01-08" }, undefined, now);
		expect(enrich_listing(base, first, now)).toMatchObject({ sellerSince: "2030-01-08", flags: ["new seller account", "scam risk"] });
	});

	it("marks a fully furnished flat from the ad text, and warns when a furnished flat is far too cheap", () => {
		const flags = (listing: Partial<ScrapedListing>) => enrich_listing({ ...base, ...listing }, undefined, "x").flags;
		// 60 m²: 1300 € cold is 24.7 €/m² warm, 900 € is 18 €, 700 € is 14.7 €.
		expect(flags({ description: "Komplett möbliert, mit Balkon.", rentCold: 1300 })).toEqual(["furnished"]);
		expect(flags({ description: "Teilmöbliert, mit Balkon." })).toEqual([]);
		expect(flags({ title: "Möblierte Wohnung" })).toEqual(["furnished"]);
		expect(flags({ title: "Möblierte Wohnung", rentCold: 700 })).toEqual(["furnished", "cheap for furnished", "scam risk"]);
		expect(flags({ title: "Möblierte Wohnung", rentCold: 700, source: "other-site" })).toEqual(["furnished"]);
		expect(flags({ title: "Möblierte Wohnung zur Zwischenmiete", rentCold: 700 })).toEqual(["temporary", "furnished"]);
	});

	it("warns about service costs far below normal", () => {
		const flags = (listing: Partial<ScrapedListing>) =>
			enrich_listing({ ...base, source: "other-site", ...listing }, undefined, "x").flags;
		// 60 m²: 900 € cold + 90 € is 1.50 € per m².
		expect(flags({ rentWarm: 990 })).toEqual(["low service costs", "scam risk"]);
		expect(flags({ rentWarm: 1080 })).toEqual([]);
	});

	it("keeps a warm rent read from the ad page when the card shows only the cold rent", () => {
		const first = enrich_listing({ ...base, source: "other-site", rentWarm: 1100 }, undefined, "x");
		const second = enrich_listing({ ...base, source: "other-site" }, first, "y");
		expect(second).toMatchObject({ rentWarm: 1100, rentWarmEstimated: false });
	});

	it("keeps the warm rent the agent set, although the card price looks like a cold rent", () => {
		// The card says 900 € and the ad text "Warmmiete: 900 €"; the radar estimated 1080 € warm.
		const first = enrich_listing({ ...base, source: "example-site" }, undefined, "x");
		expect(first).toMatchObject({ rentWarm: 1080, rentWarmEstimated: true });
		const agentSet = { ...first, rentWarm: 900, rentWarmEstimated: false };
		expect(enrich_listing({ ...base, source: "example-site" }, agentSet, "y")).toMatchObject({ rentWarm: 900, rentWarmEstimated: false });
	});

	it("keeps the ad text, floor and move-in date read on an earlier run", () => {
		const first = enrich_listing(
			{ ...base, description: "Tauschwohnung.", floor: "upper", availableFrom: "2027-01-01" },
			undefined,
			"2030-01-10T10:00:00.000Z",
		);
		const second = enrich_listing(base, first, "2030-01-10T10:15:00.000Z");
		expect(second).toMatchObject({
			description: "Tauschwohnung.",
			floor: "upper",
			availableFrom: "2027-01-01",
			flags: ["swap only"],
		});
	});

	it("marks the ground floor when the ad text says so, over the floor field", () => {
		const floor = (description: string, scrapedFloor: ScrapedListing["floor"] = "upper") =>
			enrich_listing({ ...base, description, floor: scrapedFloor }, undefined, "x").floor;
		expect(floor("Die Wohnung verfügt über ca. 55 m² und befindet sich im Erdgeschoss eines Altbaus.")).toBe("ground");
		expect(floor("Ausstattung • ca. 55 m² • 2,5 Zimmer • Erdgeschoss • hohe Decken")).toBe("ground");
		expect(floor("Sie liegt im Hochparterre.")).toBe("ground");
		expect(floor("The apartment is a classic high-ceiling, 49 sqm on the ground floor.")).toBe("ground");
		expect(floor("**Etage:** Erdgeschoss - **Balkon:** vorhanden")).toBe("ground");
		expect(floor("Ein Café und ein Bäcker im Erdgeschoss. Die Wohnung liegt im 4. OG.")).toBe("upper");
		expect(floor("Die Erdgeschosswohnungen haben eine Terrasse.", null)).toBeNull();
		const titleFloor = (title: string) => enrich_listing({ ...base, title, floor: null }, undefined, "x").floor;
		expect(titleFloor("Handwerkerwohnung mit Potenzial im Erdgeschoss!")).toBe("ground");
		expect(titleFloor("Helle 2-Zimmer-Wohnung im 3. OG")).toBeNull();
	});

	it("keeps first seen time and status from the last run", () => {
		const first = enrich_listing(base, undefined, "2030-01-10T10:00:00.000Z");
		const second = enrich_listing(base, { ...first, status: "saved" }, "2030-01-10T10:15:00.000Z");
		expect(second.firstSeenAt).toBe("2030-01-10T10:00:00.000Z");
		expect(second.lastSeenAt).toBe("2030-01-10T10:15:00.000Z");
		expect(second.status).toBe("saved");
	});

	it("keeps the last ad check when a card returns", () => {
		const first = enrich_listing(base, undefined, "2030-01-10T10:00:00.000Z");
		const second = enrich_listing(base, {
			...first, adCheckedAt: "2030-01-10T10:05:00.000Z", flags: ["ad deleted"], status: "saved",
		}, "2030-01-10T10:15:00.000Z");
		expect(second.adCheckedAt).toBe("2030-01-10T10:05:00.000Z");
	});

	it("keeps a deletion warning when a stale card returns", () => {
		const first = enrich_listing(base, undefined, "2030-01-10T10:00:00.000Z");
		const second = enrich_listing(base, { ...first, flags: ["ad deleted"], status: "saved" }, "2030-01-10T10:15:00.000Z");
		expect(second.flags).toContain("ad deleted");
	});
});
