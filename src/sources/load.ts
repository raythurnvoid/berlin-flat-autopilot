import fs from "node:fs";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { fetch_html, USER_AGENT } from "../fetch-html.ts";
import type { Source } from "../listing.ts";
import { PERSONAL_DIR, settings } from "../settings.ts";
import { check_example_site_ad, example_site_url, parse_example_site } from "./example-site.ts";

// The name is the first part of each listing id and the photo folder name, so keep it plain.
function is_source(value: unknown): value is Source {
	const source = value as Source | null;
	return (
		typeof source === "object" &&
		source !== null &&
		typeof source.name === "string" &&
		/^[\w-]+$/.test(source.name) &&
		typeof source.url === "string" &&
		typeof source.enabled === "boolean" &&
		typeof source.read === "function"
	);
}

// Loads the user's own sources from a folder (<personal>/sources/), so site code never enters the repo. Each
// `<name>.ts` file default-exports one Source or a list of them. Test files and subfolders are skipped (put shared
// helpers in a subfolder). A file that fails to load becomes a source in error: the dashboard shows the reason, and
// the other sources still run.
export async function load_sources(dir: string): Promise<Source[]> {
	if (!fs.existsSync(dir)) return [];
	const files = fs
		.readdirSync(dir)
		.filter((file) => file.endsWith(".ts") && !file.endsWith(".test.ts"))
		.sort();
	const sources: Source[] = [];
	for (const file of files) {
		try {
			const module = (await import(pathToFileURL(path.join(dir, file)).href)) as { default?: unknown };
			const list = [module.default].flat();
			if (!list.every(is_source)) throw new Error("its default export is not a source (name, url, enabled, read)");
			sources.push(...list);
		} catch (error) {
			const message = error instanceof Error ? error.message : String(error);
			sources.push({
				name: path.basename(file, ".ts").replace(/[^\w-]/g, "_"),
				// No url: the doctor (src/doctor.ts) reports it as a file that does not load.
				url: "",
				enabled: true,
				read: async () => {
					throw new Error(`Could not load sources/${file}: ${message}`);
				},
			});
		}
	}
	return sources;
}

// Every source the radar knows: the built-in demo source, then the user's own.
export async function all_sources(): Promise<Source[]> {
	const demoUrl = example_site_url(settings.demoSite.port);
	return [
		{
			// The demo site (`pnpm run demo-site`), a fake rental site on this PC. On only in demo mode (demoSite in
			// config.json).
			name: "example-site",
			url: demoUrl,
			enabled: settings.demoSite.enabled,
			read: async () => parse_example_site(await fetch_html(demoUrl), demoUrl),
			check_ad: async (url) => {
				const response = await fetch(url, { headers: { "User-Agent": USER_AGENT }, signal: AbortSignal.timeout(30_000) });
				return check_example_site_ad(response.status, await response.text());
			},
		},
		...(await load_sources(path.join(PERSONAL_DIR, "sources"))),
	];
}
