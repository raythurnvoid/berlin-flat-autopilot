import {
	decode_html,
	german_date_to_iso,
	parse_german_number,
	parse_posted,
	strip_tags,
	type AdCheck,
	type ScrapedListing,
} from "../listing.ts";

// A made-up site, "example-rentals.test", that shows how a source works. The .test domain never exists, and the
// entry in SOURCES (src/main.ts) is off. Copy this file for each site you use (README, "Add your own sites"), and
// follow the site's terms.
//
// A source has two parts:
// - this file: pure functions that turn the site's pages into ScrapedListing[] and AdCheck. They make no requests,
//   so a test can feed them small made-up markup (sources.test.ts);
// - its entry in SOURCES (src/main.ts): it loads the pages and calls these functions.
export const EXAMPLE_SITE_URL = "https://example-rentals.test/berlin/flats?sort=newest";

// A card on the search page looks like this:
//   <article class="offer" data-id="123" data-kind="flat">
//     <a href="/offers/123">Bright 2 rooms with balcony</a>
//     <span class="rent">1.150 € warm</span> <span class="size">60 m²</span> <span class="rooms">2 rooms</span>
//     <span class="place">Musterweg 4, 10119 Mitte</span> <span class="free">01.03.2027</span>
//     <span class="posted">Heute, 12:53</span> <img src="https://example-rentals.test/img/123-1.jpg">
//   </article>
export function parse_example_site(html: string, now = new Date()): ScrapedListing[] {
	const listings: ScrapedListing[] = [];
	for (const card of html.split('<article class="offer"').slice(1)) {
		const field = (name: string) => {
			const match = card.match(new RegExp(`class="${name}">([^<]*)<`));
			return match ? decode_html(match[1]!).trim() : "";
		};
		const id = card.match(/data-id="(\d+)"/)?.[1];
		const link = card.match(/<a href="([^"]+)">([^<]*)<\/a>/);
		// Skip a card the parser does not understand, instead of storing wrong facts.
		if (!id || !link) continue;
		const rent = field("rent");
		const place = field("place");
		const kind = card.includes('data-kind="room"') ? "room" : "flat";
		listings.push({
			source: "example-site",
			sourceId: id,
			url: new URL(link[1]!, EXAMPLE_SITE_URL).href,
			title: decode_html(link[2]!).trim(),
			kind,
			// The site says if a price is warm or cold. With only the cold rent, the radar estimates the warm rent.
			rentWarm: rent.includes("warm") ? parse_german_number(rent) : null,
			rentCold: rent.includes("cold") ? parse_german_number(rent) : null,
			sizeM2: parse_german_number(field("size")),
			rooms: kind === "room" ? null : parse_german_number(field("rooms")),
			// "Musterweg 4, 10119 Mitte" -> "Musterweg 4, Mitte" and "10119". The district goes last.
			address: place.replace(/\b\d{5}\s*/, ""),
			postcode: place.match(/\b\d{5}\b/)?.[0] ?? null,
			// No coordinates on the card: the radar looks up the address (src/geocode.ts).
			lat: null,
			lon: null,
			availableFrom: german_date_to_iso(field("free")),
			availableTo: null,
			floor: null,
			description: null,
			sellerSince: null,
			wbs: null,
			publishedAt: parse_posted(field("posted"), now),
			imageUrls: [...card.matchAll(/<img src="([^"]+)"/g)].map((match) => match[1]!),
		});
	}
	return listings;
}

// Reads the answer for one ad page. The site gives 404 or 410 for a deleted ad, and a "gone" notice for a
// deactivated one. Anything else is "unknown": a failed request is no proof that an ad is gone.
export function check_example_site_ad(status: number, html: string): AdCheck {
	if (status === 404 || status === 410) return { state: "deleted", details: {} };
	if (status !== 200) return { state: "unknown", details: {} };
	if (html.includes('class="offer-gone"')) return { state: "deleted", details: {} };
	// The ad page has the full text, which the card does not show. The flag rules (src/listing.ts) read it.
	const text = html.match(/<div class="description">([\s\S]*?)<\/div>/)?.[1];
	return { state: "online", details: text ? { description: strip_tags(text) } : {} };
}
