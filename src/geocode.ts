import fs from "node:fs";
import { setTimeout as sleep } from "node:timers/promises";
import { z } from "zod";

type Point = { lat: number; lon: number };

const NominatimResults = z.array(z.object({ lat: z.string(), lon: z.string() }));

// Turns an address into coordinates with OpenStreetMap Nominatim.
// Answers are cached in a file, because Nominatim allows only 1 request per second.
export function create_geocoder(cacheFile: string) {
	const cache: Record<string, Point | null> = fs.existsSync(cacheFile)
		? JSON.parse(fs.readFileSync(cacheFile, "utf8"))
		: {};
	let lastCallAt = 0;

	return async function geocode(query: string): Promise<Point | null> {
		if (query in cache) return cache[query]!;
		const wait = lastCallAt + 1100 - Date.now();
		if (wait > 0) await sleep(wait);
		lastCallAt = Date.now();

		const url = `https://nominatim.openstreetmap.org/search?format=json&limit=1&countrycodes=de&q=${encodeURIComponent(query)}`;
		const response = await fetch(url, {
			headers: { "User-Agent": "berlin-flat-autopilot/0.1 (personal flat search)" },
			// A hanging request would block the whole run.
			signal: AbortSignal.timeout(15_000),
		}).catch(() => null);
		// The body can also fail (the timeout). Do not cache a failed call, so the next run tries again.
		const body = response?.ok ? await response.json().catch(() => null) : null;
		if (!body) return null;
		const [first] = NominatimResults.parse(body);
		cache[query] = first ? { lat: Number(first.lat), lon: Number(first.lon) } : null;
		fs.writeFileSync(cacheFile, JSON.stringify(cache, null, "\t"));
		return cache[query];
	};
}
