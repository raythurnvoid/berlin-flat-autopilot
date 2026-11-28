import fs from "node:fs";

// Many scan agents write the same personal files at the same time, so a plain read and write loses entries. This
// runs `work` while holding a lock file next to `file`, and returns its result.
export function with_file_lock<T>(file: string, work: () => T): T {
	const lock = `${file}.lock`;
	const token = `${process.pid}-${Math.random()}`;
	const start = Date.now();
	for (;;) {
		try {
			fs.writeFileSync(lock, token, { flag: "wx" });
			break;
		} catch (error) {
			// Windows gives EPERM while another agent is deleting the lock: wait as for a held lock.
			if (!["EEXIST", "EPERM"].includes((error as NodeJS.ErrnoException).code ?? "")) throw error;
			// A lock older than 30 s is left by a crashed agent. Rename it away first: only one waiter can win the
			// rename, so two waiters never both delete it and both take the lock.
			const lockedAt = fs.statSync(lock, { throwIfNoEntry: false })?.mtimeMs ?? Date.now();
			if (Date.now() - lockedAt > 30_000) {
				try {
					fs.renameSync(lock, `${lock}.${token}.stale`);
					fs.rmSync(`${lock}.${token}.stale`, { force: true });
				} catch {}
				continue;
			}
			if (Date.now() - start > 60_000) throw new Error(`Could not get the lock ${lock}`);
			Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 100);
		}
	}
	try {
		return work();
	} finally {
		// Remove only our own lock: after a slow run another agent may hold a new one.
		let owner = "";
		try {
			owner = fs.readFileSync(lock, "utf8");
		} catch {}
		if (owner === token) fs.rmSync(lock, { force: true });
	}
}

// Write a temp file and rename it, so a reader or a crash never sees half a file.
export function write_file_safely(file: string, text: string) {
	const tmp = `${file}.${process.pid}-${Math.random()}.tmp`;
	fs.writeFileSync(tmp, text);
	// On Windows the rename fails with EPERM while a reader (the dashboard) has the file open. Try again shortly.
	for (let attempt = 1; ; attempt++) {
		try {
			fs.renameSync(tmp, file);
			return;
		} catch (error) {
			if (attempt >= 50 || !["EPERM", "EBUSY", "EACCES"].includes((error as NodeJS.ErrnoException).code ?? "")) throw error;
			Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 50);
		}
	}
}
