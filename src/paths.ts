import path from "node:path";

// The folders, apart from settings.ts: settings.ts stops when config.json is wrong, and radar:stop must still work then.
export const REPO_DIR = path.resolve(import.meta.dirname, "..");
// Personal files (config, data, logs) live in a folder next to the repo, never inside it, so no commit can take
// them. For a repo in "berlin-flat-autopilot" it is "berlin-flat-autopilot-personal".
export const PERSONAL_DIR = path.resolve(REPO_DIR, "..", `${path.basename(REPO_DIR)}-personal`);
export const CONFIG_FILE = path.join(PERSONAL_DIR, "config.json");
