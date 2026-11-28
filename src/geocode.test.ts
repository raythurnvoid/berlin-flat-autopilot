import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import { create_geocoder } from "./geocode.ts";

describe("create_geocoder", () => {
	const dir = fs.mkdtempSync(path.join(os.tmpdir(), "flat-radar-geocode-"));
	afterEach(() => {
		vi.unstubAllGlobals();
		fs.rmSync(dir, { recursive: true, force: true });
	});

	it("returns null on a timeout and does not cache it", async () => {
		// Acts like a request that hit its time limit.
		const fetchMock = vi.fn(async (_url: string, init: RequestInit) => {
			expect(init.signal).toBeInstanceOf(AbortSignal);
			throw new DOMException("The operation was aborted due to timeout", "TimeoutError");
		});
		vi.stubGlobal("fetch", fetchMock);
		const geocode = create_geocoder(path.join(dir, "cache.json"));

		expect(await geocode("Teststraße 1, 10115, Berlin")).toBeNull();
		expect(await geocode("Teststraße 1, 10115, Berlin")).toBeNull();
		expect(fetchMock).toHaveBeenCalledTimes(2);
	});
});
