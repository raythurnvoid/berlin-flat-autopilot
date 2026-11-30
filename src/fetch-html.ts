// Says honestly what makes the requests.
export const USER_AGENT = "berlin-flat-autopilot/0.1 (personal flat search)";

// Loads a page with a plain request. Sources use it (the built-in one and yours in <personal>/sources/).
export async function fetch_html(url: string) {
	const response = await fetch(url, {
		headers: { "User-Agent": USER_AGENT, "Accept-Language": "de-DE,de;q=0.9" },
		// A server that never answers would stop every later run.
		signal: AbortSignal.timeout(60_000),
	});
	if (!response.ok) throw new Error(`HTTP ${response.status} from ${new URL(url).host}`);
	return await response.text();
}
