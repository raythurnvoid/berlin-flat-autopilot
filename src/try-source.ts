// Reads one source once and prints what its parser found. It saves nothing and sends nothing: one load of the search
// page. Use it to test a new source on the live page, and show the parsed ads to the user.
// Run: vp env exec pnpm run try-source <source name>
import { enrich_listing, type ScrapedListing } from "./listing.ts";
import { all_sources } from "./sources/load.ts";

const sources = await all_sources();
const source = sources.find((item) => item.name === process.argv[2]);
if (!source) {
	console.log(`Give a source name: try-source.ts <${sources.map((item) => item.name).join(" | ")}>`);
	process.exit(1);
}
const items = await source.read();
console.log(`${source.name}: ${items.length} ads on ${source.url}`);
for (const item of items) {
	// No address lookup here, so no travel times; the flags show what the radar's rules read in the title.
	const { flags } = enrich_listing(item, undefined, new Date().toISOString());
	const rent = item.rentWarm !== null ? `${item.rentWarm} € warm` : item.rentCold !== null ? `${item.rentCold} € cold` : "no rent";
	console.log(
		`- ${item.sourceId} | ${item.kind} | ${item.title.slice(0, 60)} | ${rent} | ${item.sizeM2 ?? "-"} m² | ` +
			`${item.rooms ?? "-"} rooms | ${item.address} ${item.postcode ?? ""} | free ${item.availableFrom ?? "-"} | ` +
			`posted ${item.publishedAt ?? "-"} | ${item.imageUrls.length} photos | ${flags.join(", ") || "no flags"} | ${item.url}`,
	);
}
const missing = (test: (item: ScrapedListing) => boolean) => `${items.filter(test).length}/${items.length}`;
console.log(
	`Missing: rent ${missing((item) => item.rentWarm === null && item.rentCold === null)}, size ${missing((item) => item.sizeM2 === null)}, ` +
		`post date ${missing((item) => item.publishedAt === null)}, photos ${missing((item) => item.imageUrls.length === 0)}`,
);
// A browser source can leave its connection open for a moment.
process.exit(0);
