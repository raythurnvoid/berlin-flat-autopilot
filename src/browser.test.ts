import { connectViaExtension } from "playwriter";
import { describe, expect, it, vi } from "vitest";
import { pick_browser, read_in_browser, with_time_limit } from "./browser.ts";

vi.mock("playwriter", () => ({ connectViaExtension: vi.fn() }));

const browser = (id: string, email: string | null) => ({ id, browser: "Edge", email, activeTabs: 0, playwriterVersion: null });

describe("pick_browser", () => {
	const profile = { browserEmail: "Flats@Example.com", browserId: "install:Edge:flats" };

	it("picks the profile by email", () => {
		const browsers = [browser("install:Edge:other", null), browser("install:Edge:new", "flats@example.com")];
		expect(pick_browser(browsers, profile)?.id).toBe("install:Edge:new");
	});

	it("falls back to the saved id when Playwriter shows no email", () => {
		const browsers = [browser("install:Edge:other", null), browser("install:Edge:flats", null)];
		expect(pick_browser(browsers, profile)?.id).toBe("install:Edge:flats");
	});

	it("picks nothing without a match", () => {
		expect(pick_browser([browser("install:Edge:other", null)], { browserEmail: "flats@example.com" })).toBeUndefined();
	});
});

describe("with_time_limit", () => {
	it("rejects when the work never ends", async () => {
		vi.useFakeTimers();
		const check = expect(with_time_limit(new Promise(() => {}), 1000, "too slow")).rejects.toThrow("too slow");
		vi.advanceTimersByTime(1000);
		await check;
		vi.useRealTimers();
	});

	it("returns the result in time", async () => {
		expect(await with_time_limit(Promise.resolve(3), 1000, "too slow")).toBe(3);
	});
});

describe("read_in_browser", () => {
	function setup(found: boolean) {
		const page = {
			goto: vi.fn(async () => null),
			waitForSelector: vi.fn(async () => (found ? null : Promise.reject(new Error("timeout")))),
			close: vi.fn(async () => {}),
		};
		const userTab = { close: vi.fn(async () => {}) };
		const context = { pages: () => [userTab], newPage: vi.fn(async () => page) };
		const close = vi.fn(async () => {});
		vi.mocked(connectViaExtension).mockResolvedValue({
			browser: { contexts: () => [context] }, close,
		} as unknown as Awaited<ReturnType<typeof connectViaExtension>>);
		return { page, userTab, close };
	}

	it("tells the user to click the extension in Edge, not to install it in Chrome", async () => {
		vi.mocked(connectViaExtension).mockRejectedValue(new Error("The Playwriter Chrome extension is not connected.\nTell the user to: ..."));
		const read = read_in_browser({ browserEmail: "flats@example.com" }, "https://example.com/search?q=1", ".card", async () => 1);
		await expect(read).rejects.toThrow("The Playwriter extension in Edge is not connected.");
	});

	it("reads the search in its own tab, then closes only that tab", async () => {
		const { page, userTab, close } = setup(true);
		const read = vi.fn(async () => 1);
		expect(await read_in_browser({ browserEmail: "flats@example.com" }, "https://example.com/search?q=1", ".card", read)).toBe(1);
		expect(page.goto).toHaveBeenCalledWith("https://example.com/search?q=1", expect.anything());
		expect(read).toHaveBeenCalledWith(page);
		expect(page.close).toHaveBeenCalledOnce();
		expect(userTab.close).not.toHaveBeenCalled();
		expect(close).toHaveBeenCalledOnce();
	});

	it("fails with a clear error when no result card shows, and still closes its tab", async () => {
		const { page, close } = setup(false);
		const read = vi.fn(async () => 1);
		await expect(read_in_browser({ browserEmail: "flats@example.com" }, "https://example.com/search?q=1", ".card", read)).rejects.toThrow(
			"No result cards on example.com",
		);
		expect(read).not.toHaveBeenCalled();
		expect(page.close).toHaveBeenCalledOnce();
		expect(close).toHaveBeenCalledOnce();
	});
});
