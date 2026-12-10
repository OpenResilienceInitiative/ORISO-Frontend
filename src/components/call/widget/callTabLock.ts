/**
 * Dev, 4 Dec 2026: the same person in one call from two tabs of one browser
 * shares one Matrix device and its key store, so the call's encryption never
 * gets ready ("Call encryption is unavailable"). One Web Lock per device: the
 * tab that holds it may be in a call, another tab of that device is refused.
 *
 * Counted inside the tab: the widget prepares again on a client refresh of a
 * running call, and that must keep the lock it already holds. A release waits
 * one task, so the preparation that follows in the same commit takes it over.
 */

type Entry = {
	count: number;
	granted: Promise<boolean>;
	release?: () => void;
	timer?: ReturnType<typeof setTimeout>;
};

const entries = new Map<string, Entry>();

/** `granted`: whether this tab may hold a call for the device. */
export type CallLock = { granted: Promise<boolean>; release: () => void };

export const callLockName = (userId: string, deviceId: string) =>
	`oriso-call:${userId}:${deviceId}`;

const acquire = (name: string): Entry => {
	const entry: Entry = { count: 0, granted: Promise.resolve(true) };
	const locks = navigator.locks;
	// ponytail: without Web Locks (very old browsers) the call opens as before.
	if (locks) {
		entry.granted = new Promise<boolean>((granted) => {
			void locks.request(name, { ifAvailable: true }, (lock) => {
				if (!lock) {
					granted(false);
					return undefined;
				}
				return new Promise<void>((release) => {
					entry.release = release;
					granted(true);
				});
			});
		});
		void entry.granted.then((held) => {
			// Refused: ask again on the next try, the other tab may be done.
			if (!held && entries.get(name) === entry) entries.delete(name);
		});
	}
	entries.set(name, entry);
	return entry;
};

/** Whether this tab may hold a call for the device; `release` once, on cleanup. */
export const holdCallLock = (name: string): CallLock => {
	const entry = entries.get(name) ?? acquire(name);
	clearTimeout(entry.timer);
	entry.count += 1;
	let released = false;
	return {
		granted: entry.granted,
		release: () => {
			if (released) return;
			released = true;
			entry.count -= 1;
			if (entry.count > 0) return;
			entry.timer = setTimeout(() => {
				if (entry.count > 0) return;
				if (entries.get(name) === entry) entries.delete(name);
				entry.release?.();
			}, 0);
		}
	};
};
