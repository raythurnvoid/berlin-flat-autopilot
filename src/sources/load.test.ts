import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { load_sources } from "./load.ts";

const dir = fs.mkdtempSync(path.join(os.tmpdir(), "radar-sources-"));
const write = (file: string, text: string) => fs.writeFileSync(path.join(dir, file), text);

// Made-up source files, as the user's agent writes them in <personal>/sources/.
write("one.ts", `export default { name: "site-one", url: "https://one.test/search", enabled: true, read: async () => [] };`);
write(
	"two.ts",
	`export default [
		{ name: "site-two-flats", url: "https://two.test/flats", enabled: true, read: async () => [] },
		{ name: "site-two-rooms", url: "https://two.test/rooms", enabled: false, read: async () => [] },
	];`,
);
write("broken.ts", `export default {`);
write("wrong.ts", `export default { name: "bad name!", url: "https://x.test", enabled: true, read: async () => [] };`);
write("one.test.ts", `throw new Error("a test file is not a source");`);
write("notes.md", "# not code");
fs.mkdirSync(path.join(dir, "helpers"));
write("helpers/parse.ts", `throw new Error("a helper is not a source");`);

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
});
