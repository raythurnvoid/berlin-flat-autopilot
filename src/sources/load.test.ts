import { spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { afterAll, describe, expect, it } from "vitest";
import { load_sources } from "./load.ts";

const root = fs.mkdtempSync(path.join(os.tmpdir(), "radar-sources-"));
afterAll(() => fs.rmSync(root, { recursive: true, force: true }));
// One folder of source files per test, as the user's agent writes them in <personal>/sources/.
const folder = (name: string, files: Record<string, string>) => {
	const dir = path.join(root, name);
	for (const [file, text] of Object.entries(files)) {
		fs.mkdirSync(path.dirname(path.join(dir, file)), { recursive: true });
		fs.writeFileSync(path.join(dir, file), text);
	}
	return dir;
};
const source = (name: string, extra = "") => `export default { name: "${name}", url: "https://x.test/", enabled: true, read: async () => []${extra} };`;

const dir = folder("main", {
	"one.ts": `export default { name: "site-one", url: "https://one.test/search", enabled: true, read: async () => [] };`,
	"two.ts": `export default [
		{ name: "site-two-flats", url: "https://two.test/flats", enabled: true, read: async () => [] },
		{ name: "site-two-rooms", url: "https://two.test/rooms", enabled: false, read: async () => [] },
	];`,
	"broken.ts": `export default {`,
	"wrong.ts": source("bad name!"),
	"one.test.ts": `throw new Error("a test file is not a source");`,
	"notes.md": "# not code",
	"helpers/parse.ts": `throw new Error("a helper is not a source");`,
});

describe("load_sources", () => {
	it("loads each source file, and turns a broken file into a source in error", async () => {
		const sources = await load_sources(dir);
		expect(sources.map((source) => [source.name, source.enabled])).toEqual([
			["broken", true],
			["site-one", true],
			["site-two-flats", true],
			["site-two-rooms", false],
			["wrong", true],
		]);
		expect(await sources[1]!.read()).toEqual([]);
		await expect(sources[0]!.read()).rejects.toThrow(/^Could not load sources\/broken\.ts: /);
		await expect(sources[4]!.read()).rejects.toThrow("its default export is not a source");
	});

	it("gives no sources when the folder does not exist", async () => {
		expect(await load_sources(path.join(dir, "none"))).toEqual([]);
	});

	it("needs plain names and ids, which go into listing ids and the photo folder path", async () => {
		const ad = (fields: string) =>
			`, read: async () => [{ source: "site-c", sourceId: "1", ${fields} url: "https://x.test/1", title: "x", kind: "flat" }]`;
		const sources = await load_sources(
			folder("names", {
				"a.ts": source("../a"),
				"b.ts": source("site-b", ad(`sourceId: "../b",`)),
				"c.ts": source("site-c", ad("")),
			}),
		);
		expect(sources.map((item) => item.name)).toEqual(["a", "site-b", "site-c"]);
		await expect(sources[0]!.read()).rejects.toThrow("its default export is not a source");
		await expect(sources[1]!.read()).rejects.toThrow(`An ad has the source "site-c" and the id "../b"`);
		expect(await sources[2]!.read()).toHaveLength(1);
	});

	it("turns every source with a name used twice, or the demo source's name, into a source in error", async () => {
		const sources = await load_sources(
			folder("twice", {
				"dup.ts": source("site-a"),
				"site-a.ts": source("site-a"),
				"demo.ts": source("example-site"),
				"ok.ts": source("site-ok"),
				// Off: it reads nothing, so its name is no problem.
				"old.ts": source("site-ok").replace("enabled: true", "enabled: false"),
			}),
		);
		expect(sources.map((item) => [item.name, item.url])).toEqual([
			["example-site", ""],
			["site-a", ""],
			["site-ok", "https://x.test/"],
			["site-ok", "https://x.test/"],
			["site-a", ""],
		]);
		await expect(sources[0]!.read()).rejects.toThrow('"example-site" is used more than once (the built-in demo source, sources/demo.ts)');
		await expect(sources[1]!.read()).rejects.toThrow('"site-a" is used more than once (sources/dup.ts, sources/site-a.ts)');
	});

	it("loads with Node itself, so code that Node's type stripping refuses (an enum) becomes a source in error", () => {
		// Vitest compiles TypeScript itself and accepts an enum; the radar runs on Node, which does not.
		const enums = folder("node", { "enum.ts": `enum Kind { A }\n${source("site-enum")}`, "ok.ts": source("site-ok") });
		const script = `const { load_sources } = await import(process.argv[1]);
const result = [];
for (const source of await load_sources(process.argv[2])) result.push([source.name, await source.read().then(() => "ok", (error) => error.message)]);
console.log(JSON.stringify(result));`;
		const child = spawnSync(process.execPath, ["--input-type=module", "-e", script, pathToFileURL(path.join(import.meta.dirname, "load.ts")).href, enums], {
			encoding: "utf8",
		});
		expect(child.status, child.stderr).toBe(0);
		const result = JSON.parse(child.stdout) as [string, string][];
		expect(result[0]).toEqual(["enum", expect.stringMatching(/^Could not load sources\/enum\.ts: .*enum/i)]);
		expect(result[1]).toEqual(["site-ok", "ok"]);
	});
});
