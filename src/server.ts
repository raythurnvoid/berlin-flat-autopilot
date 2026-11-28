import fs from "node:fs";
import http from "node:http";
import path from "node:path";
import { z } from "zod";
import type { Floor, ListingStatus, ScrapedListing } from "./listing.ts";

const StatusBody = z.object({ status: z.enum(["new", "saved", "contacted", "hidden"]) });
// The scan agent sends what it saw on the photos.
const FloorBody = z.object({ floor: z.enum(["ground", "upper", "unclear"]) });
// The agent read the ad text or the landlord's reply and judged the real warm rent (for example an ad's
// "Warmmiete: 900 €" was shown as 900 € cold plus an estimate). No parser rule: the agent decides.
const RentBody = z.object({ rentWarm: z.number().positive() });
// An offer the scan agent found itself and judged real (on a site with no source in the radar). Missing facts are
// null. Source and id use only letters, digits, "_" and "-", so the photo folder name stays safe.
const ListingBody = z.object({
	source: z.string().regex(/^[\w-]+$/),
	sourceId: z.string().regex(/^[\w-]+$/),
	url: z.string().startsWith("https://"),
	title: z.string().min(1),
	kind: z.enum(["flat", "room"]),
	rentWarm: z.number().nullable(),
	rentCold: z.number().nullable(),
	sizeM2: z.number().nullable(),
	rooms: z.number().nullable(),
	address: z.string().min(1),
	postcode: z.string().nullable(),
	availableFrom: z.string().nullable(),
	availableTo: z.string().nullable(),
	floor: z.enum(["ground", "upper", "unclear"]).nullable(),
	description: z.string().nullable(),
	publishedAt: z.string().nullable(),
	imageUrls: z.array(z.string()),
});

const INDEX_HTML = path.join(import.meta.dirname, "../public/index.html");

const IMAGE_TYPES: Record<string, string> = { jpg: "image/jpeg", webp: "image/webp", png: "image/png" };

// Local dashboard on 127.0.0.1 only.
export function start_server(options: {
	port: number;
	imagesDir: string;
	get_state: () => unknown;
	set_status: (id: string, status: ListingStatus) => boolean;
	set_floor: (id: string, floor: Floor) => boolean;
	set_rent: (id: string, rentWarm: number) => boolean;
	add_listing: (item: ScrapedListing) => Promise<unknown>;
	run_now: () => void;
}) {
	const server = http.createServer(async (request, response) => {
		const send = (code: number, body: string, type = "application/json") => {
			response.writeHead(code, { "Content-Type": `${type}; charset=utf-8` });
			response.end(body);
		};
		// Only our own page may call the API: no other host names (DNS tricks), and POST must send JSON,
		// which a foreign web page cannot do without a CORS check we never answer.
		const host = request.headers.host ?? "";
		if (host !== `127.0.0.1:${options.port}` && host !== `localhost:${options.port}`) return send(403, "{}");
		if (request.method === "POST" && request.headers["content-type"] !== "application/json") return send(415, "{}");

		try {
			if (request.method === "GET" && request.url === "/") return send(200, fs.readFileSync(INDEX_HTML, "utf8"), "text/html");
			if (request.method === "GET" && request.url === "/api/state") return send(200, JSON.stringify(options.get_state()));
			// Saved photos: /images/<folder>/<n>.<ext>. The strict pattern keeps requests inside imagesDir.
			const imageUrl = request.url?.match(/^\/images\/([\w-]+)\/(\d+)\.(jpg|webp|png)$/);
			if (request.method === "GET" && imageUrl) {
				const file = path.join(options.imagesDir, imageUrl[1]!, `${imageUrl[2]}.${imageUrl[3]}`);
				if (!fs.existsSync(file)) return send(404, "{}");
				response.writeHead(200, { "Content-Type": IMAGE_TYPES[imageUrl[3]!]!, "Cache-Control": "max-age=86400" });
				return response.end(fs.readFileSync(file));
			}
			if (request.method === "POST" && request.url === "/api/run") {
				options.run_now();
				return send(202, "{}");
			}
			const statusUrl = request.url?.match(/^\/api\/listings\/([^/]+)\/status$/);
			if (request.method === "POST" && statusUrl) {
				let body = "";
				for await (const chunk of request) body += chunk;
				const { status } = StatusBody.parse(JSON.parse(body));
				return send(options.set_status(decodeURIComponent(statusUrl[1]!), status) ? 200 : 404, "{}");
			}
			const floorUrl = request.url?.match(/^\/api\/listings\/([^/]+)\/floor$/);
			if (request.method === "POST" && floorUrl) {
				let body = "";
				for await (const chunk of request) body += chunk;
				const { floor } = FloorBody.parse(JSON.parse(body));
				return send(options.set_floor(decodeURIComponent(floorUrl[1]!), floor) ? 200 : 404, "{}");
			}
			const rentUrl = request.url?.match(/^\/api\/listings\/([^/]+)\/rent$/);
			if (request.method === "POST" && rentUrl) {
				let body = "";
				for await (const chunk of request) body += chunk;
				const { rentWarm } = RentBody.parse(JSON.parse(body));
				return send(options.set_rent(decodeURIComponent(rentUrl[1]!), rentWarm) ? 200 : 404, "{}");
			}
			if (request.method === "POST" && request.url === "/api/listings") {
				let body = "";
				for await (const chunk of request) body += chunk;
				const item = ListingBody.parse(JSON.parse(body));
				const result = await options.add_listing({ ...item, lat: null, lon: null, sellerSince: null, wbs: null });
				return send(200, JSON.stringify(result));
			}
			send(404, "{}");
		} catch (error) {
			send(400, JSON.stringify({ error: String(error) }));
		}
	});
	server.listen(options.port, "127.0.0.1");
	return server;
}
