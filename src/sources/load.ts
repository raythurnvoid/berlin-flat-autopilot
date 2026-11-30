import fs from "node:fs";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { fetch_html, USER_AGENT } from "../fetch-html.ts";
import type { Source } from "../listing.ts";
import { PERSONAL_DIR, settings } from "../settings.ts";
import { check_example_site_ad, example_site_url, parse_example_site } from "./example-site.ts";

// The name is the first part of each listing id, the prompts and the photo folder path, so keep it plain: a name like
// "../x" could leave the folder.
const PLAIN = /^[\w-]+$/;
// The name of the built-in demo source (all_sources).
const DEMO_SOURCE = "example-site";

function is_source(value: unknown): value is Source {
	const source = value as Source | null;
	return (
		typeof source === "object" &&
		source !== null &&
		typeof source.name === "string" &&
		PLAIN.test(source.name) &&
		typeof source.url === "string" &&
		typeof source.enabled === "boolean" &&
		typeof source.read === "function"
	);
}

// A source in error: the dashboard shows the reason, and the other sources still run. No url: the doctor
// (src/doctor.ts) reports it as a source that does not load.
function error_source(name: string, message: string): Source {
	return {
		name,
		url: "",
		enabled: true,
		read: async () => {
			throw new Error(message);
		},
	};
}

// Each ad's source and id go into its listing id and photo folder path too, so they must be plain as well.
function with_plain_ads(source: Source): Source {
	return {
		...source,
		read: async () => {
			const ads = await source.read();
			const bad = ads.find((ad) => !PLAIN.test(ad.source) || !PLAIN.test(ad.sourceId));
			if (bad) throw new Error(`An ad has the source "${bad.source}" and the id "${bad.sourceId}": both may use only letters, digits, "_" and "-".`);
			return ads;
		},
	};
}

// Loads the user's own sources from a folder (<personal>/sources/), so site code never enters the repo. Each
// `<name>.ts` file default-exports one Source or a list of them. Test files and subfolders are skipped (put shared
// helpers in a subfolder). A file that fails to load becomes a source in error.
export async function load_sources(dir: string): Promise<Source[]> {
	if (!fs.existsSync(dir)) return [];
	const files = fs
		.readdirSync(dir)
		.filter((file) => file.endsWith(".ts") && !file.endsWith(".test.ts"))
		.sort();
	const loaded: { file: string; source: Source }[] = [];
	for (const file of files) {
		try {
			const module = (await import(pathToFileURL(path.join(dir, file)).href)) as { default?: unknown };
			const list = [module.default].flat();
			if (!list.every(is_source)) throw new Error("its default export is not a source (name, url, enabled, read)");
			loaded.push(...list.map((source) => ({ file, source: with_plain_ads(source) })));
		} catch (error) {
			const message = error instanceof Error ? error.message : String(error);
			const name = path.basename(file, ".ts").replace(/[^\w-]/g, "_");
			loaded.push({ file, source: error_source(name, `Could not load sources/${file}: ${message}`) });
		}
	}
	// Two sources with one name would share listing ids and one status line. Every source that is on and has a name
	// that another source that is on uses, or the demo source's name, becomes a source in error, so the user sees it
	// and renames one. A source that is off reads nothing, so it may keep an old name.
	const files_of = (name: string) => [
		...(name === DEMO_SOURCE ? ["the built-in demo source"] : []),
		...loaded.filter((item) => item.source.enabled && item.source.name === name).map((item) => `sources/${item.file}`),
	];
	return loaded.map(({ source }) => {
		const users = files_of(source.name);
		if (!source.enabled || users.length < 2) return source;
		return error_source(source.name, `The source name "${source.name}" is used more than once (${users.join(", ")}). Give each source its own name.`);
	});
}

// Every source the radar knows: the built-in demo source, then the user's own.
export async function all_sources(): Promise<Source[]> {
	const demoUrl = example_site_url(settings.demoSite.port);
	return [
		{
			// The demo site (`pnpm run demo-site`), a fake rental site on this PC. On only in demo mode (demoSite in
			// config.json).
			name: DEMO_SOURCE,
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
