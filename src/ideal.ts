import type { Listing } from "./listing.ts";
import { settings } from "./settings.ts";

// Flags that always keep an ad from being ideal. "no Anmeldung": you cannot register your address there, and in
// Berlin you need that registration for almost everything (bank, tax id, SCHUFA). The household flags that rule
// you out are in ideal.householdBlocks of your config.json.
const BLOCKING_FLAGS = ["swap only", "scam risk", "WBS needed", "no Anmeldung", "ad deleted", "wanted ad", "commuter room", "Ablöse", "needs renovation"];

// The day a stay of `months` months from the latest move-in day ends, as YYYY-MM-DD.
function end_after(months: number) {
	const end = new Date(`${settings.ideal.moveInLatest}T00:00:00Z`);
	const day = end.getUTCDate();
	end.setUTCMonth(end.getUTCMonth() + months);
	// 31 January plus a month rolls over into March: use the last day of February instead.
	if (end.getUTCDate() !== day) end.setUTCDate(0);
	end.setUTCDate(end.getUTCDate() - 1);
	return end.toISOString().slice(0, 10);
}

// What keeps a flat or WG room from being ideal, in words for the dashboard. Empty means ideal. The rules are in
// your config.json (src/settings.ts). Unknown facts (rent, size, street, move-in date, floor) do not block: the
// message asks about them.
export function ideal_misses(listing: Listing) {
	const { flat, shortLet, room: roomRules, moveInEarliest, moveInLatest, householdBlocks } = settings.ideal;
	const misses: string[] = [];
	const room = listing.kind === "room";
	const temporary = listing.flags.includes("temporary");
	// The warm rent may be the radar's estimate from the cold rent.
	const maxRent = room ? roomRules.maxRentWarm : temporary ? shortLet.maxRentWarm : flat.maxRentWarm;
	// A maxRentWarm of 0 turns that kind off (rooms, short lets or flats), also ads with an unknown rent.
	if (maxRent === 0) misses.push(`${room ? "rooms" : temporary ? "short lets" : "flats"} are off`);
	else if (listing.rentWarm !== null && listing.rentWarm > maxRent) misses.push(`warm rent over ${maxRent} €`);
	if (!room && listing.sizeM2 !== null && listing.sizeM2 < flat.minSizeM2) misses.push(`under ${flat.minSizeM2} m²`);
	// Without a street or postcode the times are from the district center, a guess; the message asks the street.
	const maxBike = temporary ? shortLet.maxBikeMin : flat.maxBikeMin;
	if (!room && listing.bikeMin !== null && listing.bikeMin > maxBike) {
		misses.push(`${temporary ? "short let " : ""}over ${maxBike} min by bike`);
	}
	if (room && listing.walkMin !== null && listing.walkMin > roomRules.maxWalkMin) {
		misses.push(`over ${roomRules.maxWalkMin} min on foot`);
	}
	if (listing.availableFrom !== null) {
		const from = listing.availableFrom.slice(0, 10);
		if (from > moveInLatest) misses.push(`not free by ${moveInLatest}`);
		if (from < moveInEarliest) misses.push(`free before ${moveInEarliest}`);
	}
	if (!room && !flat.groundFloorOk && listing.floor === "ground") misses.push("ground floor");
	// The months count from the latest move-in day, so a known end date is checked first.
	const endsTooEarly = (months: number) =>
		listing.availableTo !== null
			? listing.availableTo.slice(0, 10) < end_after(months)
			: listing.stayMonths !== null && listing.stayMonths < months;
	if (room && endsTooEarly(roomRules.minMonths)) misses.push(`under ${roomRules.minMonths} months`);
	if (!room && temporary && endsTooEarly(shortLet.minMonths)) misses.push(`temporary under ${shortLet.minMonths} months`);
	const blocking: string[] = [...BLOCKING_FLAGS, ...householdBlocks];
	misses.push(...listing.flags.filter((flag) => blocking.includes(flag)));
	if (listing.status === "hidden") misses.push("hidden");
	return misses;
}
