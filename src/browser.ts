import { connectViaExtension, type ExtensionBrowser, type Page } from "playwriter";

const TIME_LIMIT_MS = 2 * 60_000;

export type BrowserProfile = { browserEmail: string; browserId?: string | undefined };

// Playwriter sometimes reports the right browser profile as "not signed in" (email null), so the saved id is the fallback.
export function pick_browser(browsers: ExtensionBrowser[], profile: BrowserProfile) {
	return (
		browsers.find((browser) => browser.email?.toLowerCase() === profile.browserEmail.toLowerCase()) ??
		browsers.find((browser) => browser.id === profile.browserId)
	);
}

// Rejects when promise takes longer than ms. The work itself keeps going in the background.
export function with_time_limit<T>(promise: Promise<T>, ms: number, message: string) {
	let timer: NodeJS.Timeout | undefined;
	const limit = new Promise<never>((_, reject) => {
		timer = setTimeout(() => reject(new Error(message)), ms);
	});
	return Promise.race([promise, limit]).finally(() => clearTimeout(timer));
}

// Connects to the user's browser profile (Chrome or Edge). The "flats" group is for tabs this connection creates.
async function connect(profile: BrowserProfile) {
	return await connectViaExtension({
		tabGroup: "flats",
		selectBrowser: (browsers) => pick_browser(browsers, profile),
	}).catch((error: unknown) => {
		// Playwriter's own text says to install the extension. It is installed (in Chrome or Edge); it only lost its link.
		if (error instanceof Error && error.message.includes("extension is not connected")) {
			throw new Error(
				'The Playwriter extension is not connected. Click its icon in a tab of the flats profile (Chrome or Edge), then press "Check now".',
			);
		}
		throw error;
	});
}

// For a source that needs the user's own browser (a login, or a page built by scripts). Opens url in a new tab of
// the user's browser, waits for the result cards, runs read, and closes the tab.
export async function read_in_browser<T>(
	profile: BrowserProfile,
	url: string,
	cardSelector: string,
	read: (page: Page) => Promise<T>,
) {
	// A stuck relay or tab would keep the run going forever and stop every later run.
	return await with_time_limit(
		(async () => {
			const connection = await connect(profile);
			try {
				const page = await connection.browser.contexts()[0]!.newPage();
				try {
					await page.goto(url, { waitUntil: "domcontentloaded", timeout: 30_000 });
					const found = await page.waitForSelector(cardSelector, { state: "attached", timeout: 20_000 }).then(
						() => true,
						() => false,
					);
					if (!found) throw new Error(`No result cards on ${new URL(url).host} after 20 s.`);
					return await read(page);
				} finally {
					await page.close().catch(() => {});
				}
			} finally {
				await connection.close();
			}
		})(),
		TIME_LIMIT_MS,
		`No answer from the browser in ${TIME_LIMIT_MS / 60_000} minutes. The Playwriter relay or the browser tab may be stuck.`,
	);
}
