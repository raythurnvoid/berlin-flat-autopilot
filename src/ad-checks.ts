import { setTimeout as delay } from "node:timers/promises";
import { ideal_misses } from "./ideal.ts";
import { enrich_listing, type AdCheck, type Listing, type Source } from "./listing.ts";
import type { Store } from "./store.ts";

// Each run checks a few ads per source, 5 s apart, so the radar puts little load on each site.
const ADS_PER_SOURCE = 5;

// Removes tracked ads that are gone from their site. Only sources with check_ad are checked. Each run takes the ads
// checked longest ago, so every ad gets a turn.
export async function drop_deleted_ads(store: Store, sources: Source[]) {
	for (const listing of Object.values(store.listings)) {
		if (listing.flags.includes("ad deleted") && listing.status !== "saved" && listing.status !== "contacted") {
			delete store.listings[listing.id];
		}
	}
	const listings = Object.values(store.listings)
		.filter((listing) => !listing.flags.includes("ad deleted") || listing.lastSeenAt > (listing.adCheckedAt ?? ""))
		.sort((a, b) => (a.adCheckedAt ?? "").localeCompare(b.adCheckedAt ?? ""));
	// Ideal flats not contacted or hidden go first, once an hour each, so a gone ad leaves the ideal list fast, and
	// the ad page's facts (often the warm rent or a swap) reach the rules before the sender writes.
	const hourAgo = new Date(Date.now() - 60 * 60_000).toISOString();
	const due_ideal = (listing: Listing) =>
		(listing.status === "new" || listing.status === "saved") &&
		(listing.adCheckedAt ?? "") < hourAgo &&
		ideal_misses(listing).length === 0;
	const ideal_first = (a: Listing, b: Listing) => Number(due_ideal(b)) - Number(due_ideal(a));

	for (const source of sources) {
		if (!source.check_ad) continue;
		const batch = listings
			.filter((listing) => listing.source === source.name)
			.sort(ideal_first)
			.slice(0, ADS_PER_SOURCE);
		for (const listing of batch) {
			if (listing !== batch[0]) await delay(5000);
			let result: AdCheck = { state: "unknown", details: {} };
			try {
				result = await source.check_ad(listing.url);
			} catch {
				// A failed request must not remove the ad or stop the other checks.
			}
			listing.adCheckedAt = new Date().toISOString();
			if (result.state === "deleted") {
				// Read the current status: the user may have saved the ad while the request was running.
				if (listing.status === "saved" || listing.status === "contacted") {
					if (!listing.flags.includes("ad deleted")) listing.flags.push("ad deleted");
				} else delete store.listings[listing.id];
				console.log(`${listing.adCheckedAt} ${listing.source}: ad ${listing.sourceId} was deleted`);
			} else if (result.state === "online") {
				// Recompute the flags with the facts of the ad page. Pass no warm rent when it was our estimate, so the
				// site's warm rent or a new estimate replaces it.
				const rentWarm = result.details.rentWarm ?? (listing.rentWarmEstimated ? null : listing.rentWarm);
				Object.assign(listing, enrich_listing({ ...listing, ...result.details, rentWarm }, listing, listing.lastSeenAt));
				listing.flags = listing.flags.filter((flag) => flag !== "ad deleted");
			}
		}
	}
}
