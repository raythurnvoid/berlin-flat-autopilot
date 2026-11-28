import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { read_settings, REPO_DIR, settings } from "./settings.ts";

const dir = fs.mkdtempSync(path.join(os.tmpdir(), "radar-settings-"));
const config = (name: string, text: string) => {
	const file = path.join(dir, name);
	fs.writeFileSync(file, text);
	return file;
};

describe("read_settings", () => {
	it("reads the template, which shows the defaults", () => {
		const template = read_settings(path.join(REPO_DIR, "personal-template", "config.json"));
		expect(template).toEqual({ ...settings, browserId: "" });
	});

	it("takes the defaults for missing values, also from a file with a BOM", () => {
		expect(read_settings(config("empty.json", "{}"))).toEqual(settings);
		expect(settings.ideal.householdBlocks).toEqual(["women only", "two persons only"]);
		expect(read_settings(config("bom.json", '\uFEFF{ "port": 5000 }')).port).toBe(5000);
	});

	it("stops with an error that names the file", () => {
		const typo = config("typo.json", '{ "prot": 5000 }');
		expect(() => read_settings(typo)).toThrow(typo);
		expect(() => read_settings(typo)).toThrow(/prot/);
		expect(() => read_settings(config("bad.json", "{ port: 5000 }"))).toThrow(/bad\.json is not valid JSON/);
		expect(() => read_settings(path.join(dir, "none.json"))).toThrow(/^Missing .*none\.json/);
	});

	it("needs a YYYY-MM-DD move-in date and whole numbers", () => {
		expect(() => read_settings(config("date.json", '{ "ideal": { "moveInLatest": "1.4.2027" } }'))).toThrow(/moveInLatest/);
		expect(() => read_settings(config("rent.json", '{ "keepMaxRentWarm": 1500.5 }'))).toThrow(/keepMaxRentWarm/);
	});
});
