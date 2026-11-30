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

	it("needs sender hours from 0 to 24, with fromHour before toHour", () => {
		const hours = (fromHour: number, toHour: number) =>
			read_settings(config("hours.json", JSON.stringify({ instantSender: { fromHour, toHour } })));
		expect(hours(0, 24).instantSender).toMatchObject({ fromHour: 0, toHour: 24 });
		expect(() => hours(8.5, 23)).toThrow(/fromHour/);
		expect(() => hours(8, 25)).toThrow(/toHour/);
		expect(() => hours(-1, 23)).toThrow(/fromHour/);
		expect(() => hours(23, 8)).toThrow("fromHour must be smaller than toHour");
		expect(() => hours(8, 8)).toThrow("fromHour must be smaller than toHour");
	});

	it("needs ports from 1 to 65535, and another port for the demo site", () => {
		expect(() => read_settings(config("port0.json", '{ "port": 0 }'))).toThrow(/port/);
		expect(() => read_settings(config("port-big.json", '{ "port": 70000 }'))).toThrow(/port/);
		expect(() => read_settings(config("demo-port.json", '{ "demoSite": { "port": 4477.5 } }'))).toThrow(/demoSite\.port/);
		expect(() => read_settings(config("same-port.json", '{ "port": 4480 }'))).toThrow("demoSite.port must differ from port");
	});

	it("needs moveInEarliest on or before moveInLatest", () => {
		const dates = (moveInEarliest: string, moveInLatest: string) =>
			read_settings(config("dates.json", JSON.stringify({ ideal: { moveInEarliest, moveInLatest } })));
		expect(dates("2027-04-01", "2027-04-01").ideal.moveInLatest).toBe("2027-04-01");
		expect(() => dates("2027-04-02", "2027-04-01")).toThrow("moveInEarliest must be on or before moveInLatest");
	});
});
