import fs from "node:fs";
import http from "node:http";
import type { AddressInfo } from "node:net";
import os from "node:os";
import path from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { delete_unused_images, image_folder, needs_images, save_images } from "./images.ts";
import { enrich_listing, type ScrapedListing } from "./listing.ts";

describe("needs_images", () => {
	const item: ScrapedListing = {
		source: "example-site",
		sourceId: "1",
		url: "https://example.com/1",
		title: "WG-Zimmer",
		kind: "room",
		rentWarm: 600,
		rentCold: null,
		sizeM2: 15,
		rooms: null,
		address: "Neukölln",
		postcode: null,
		lat: null,
		lon: null,
		availableFrom: null,
		availableTo: null,
		floor: null,
		description: null,
		sellerSince: null,
		wbs: null,
		publishedAt: null,
		imageUrls: ["https://example.com/0.jpg"],
	};
	const seen = (imageUrls: string[], images: string[]) => ({
		...enrich_listing({ ...item, imageUrls }, undefined, "2030-01-10T20:00:00.000Z"),
		images,
	});

	it("fetches photos of a new flat", () => {
		expect(needs_images(item, undefined)).toBe(true);
	});

	it("fetches photos that an ad got after the radar first saw it", () => {
		expect(needs_images(item, seen([], []))).toBe(true);
	});

	it("does not fetch again photos that were saved or failed before", () => {
		expect(needs_images(item, seen(item.imageUrls, ["0.jpg"]))).toBe(false);
		expect(needs_images(item, seen(item.imageUrls, []))).toBe(false);
	});
});

describe("save_images", () => {
	it("skips a photo whose download breaks and saves the others", async () => {
		const server = http.createServer((request, response) => {
			response.writeHead(200, { "Content-Type": "image/jpeg", "Content-Length": "10" });
			response.write("12345");
			// The broken photo stops in the middle of the body, after fetch() already returned the headers.
			if (request.url === "/broken.jpg") setTimeout(() => response.destroy(), 50);
			else response.end("67890");
		});
		await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
		const base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
		const dir = fs.mkdtempSync(path.join(os.tmpdir(), "flat-radar-save-"));
		try {
			const files = await save_images(dir, "example-site:1", [`${base}/broken.jpg`, `${base}/ok.jpg`], "test");
			expect(files).toEqual(["1.jpg"]);
		} finally {
			server.closeAllConnections();
			server.close();
			fs.rmSync(dir, { recursive: true, force: true });
		}
	});
});

describe("delete_unused_images", () => {
	const dir = fs.mkdtempSync(path.join(os.tmpdir(), "flat-radar-images-"));
	afterEach(() => fs.rmSync(dir, { recursive: true, force: true }));

	it("deletes the photo folders of listings that are no longer tracked", () => {
		for (const id of ["example-site:1", "other-site:abc-2"]) {
			fs.mkdirSync(path.join(dir, image_folder(id)), { recursive: true });
			fs.writeFileSync(path.join(dir, image_folder(id), "0.jpg"), "x");
		}
		delete_unused_images(dir, ["example-site:1"]);
		expect(fs.readdirSync(dir)).toEqual(["example-site_1"]);
	});
});
