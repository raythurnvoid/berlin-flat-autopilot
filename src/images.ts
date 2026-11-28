import fs from "node:fs";
import path from "node:path";
import type { Listing, ScrapedListing } from "./listing.ts";

// Enough for a good look. More only costs disk space.
const MAX_IMAGES = 10;

const EXTENSIONS: Record<string, string> = { "image/jpeg": "jpg", "image/webp": "webp", "image/png": "png" };

// Folder name for a listing id like "example-site:123". Windows does not allow ":" in paths.
export function image_folder(id: string) {
	return id.replace(":", "_");
}

// Photos are fetched once, the first time the radar sees photo URLs for a flat, so a photo that failed is not
// fetched again every 15 minutes. Some ads get their photos a few minutes after they go online.
export function needs_images(item: ScrapedListing, previous: Listing | undefined) {
	return item.imageUrls.length > 0 && (!previous || (previous.imageUrls.length === 0 && previous.images.length === 0));
}

// Downloads the photos of one listing and returns the saved file names. A photo that fails is skipped.
export async function save_images(imagesDir: string, id: string, urls: string[], userAgent: string) {
	const folder = path.join(imagesDir, image_folder(id));
	fs.mkdirSync(folder, { recursive: true });
	const files: string[] = [];
	for (const [index, url] of [...new Set(urls)].slice(0, MAX_IMAGES).entries()) {
		const response = await fetch(url, {
			headers: { "User-Agent": userAgent },
			signal: AbortSignal.timeout(30_000),
		}).catch(() => null);
		const extension = EXTENSIONS[response?.headers.get("content-type")?.split(";")[0] ?? ""];
		// The body can also fail (a dropped connection, the timeout). Skip only that photo.
		const body = response?.ok && extension ? await response.arrayBuffer().catch(() => null) : null;
		if (!body) continue;
		const file = `${index}.${extension}`;
		fs.writeFileSync(path.join(folder, file), Buffer.from(body));
		files.push(file);
	}
	return files;
}

// Deletes the photo folders of listings that are no longer tracked, so the disk use does not keep growing.
export function delete_unused_images(imagesDir: string, trackedIds: string[]) {
	if (!fs.existsSync(imagesDir)) return;
	const keep = new Set(trackedIds.map(image_folder));
	for (const folder of fs.readdirSync(imagesDir)) {
		if (!keep.has(folder)) fs.rmSync(path.join(imagesDir, folder), { recursive: true, force: true });
	}
}
