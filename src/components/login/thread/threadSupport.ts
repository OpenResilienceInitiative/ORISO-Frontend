type Nav = Navigator & {
	deviceMemory?: number;
	connection?: { saveData?: boolean };
};

/** `reduced` and `weak` devices get the calm button instead of the thread. */
export type ThreadSupport = 'thread' | 'reduced' | 'weak';

const preference = () =>
	window.matchMedia?.('(prefers-reduced-motion: reduce)');

/** Whether this device should draw the thread at all. */
export function loginThreadSupport(): ThreadSupport {
	if (preference()?.matches) return 'reduced';
	// SAFETY: both extra fields are optional and read with a fallback.
	const nav = navigator as Nav;
	if (
		typeof Worker === 'undefined' ||
		typeof OffscreenCanvas === 'undefined' ||
		!('transferControlToOffscreen' in HTMLCanvasElement.prototype) ||
		(nav.hardwareConcurrency ?? 8) < 4 ||
		(nav.deviceMemory ?? 8) < 4 ||
		nav.connection?.saveData
	)
		return 'weak';
	return 'thread';
}

/** Calls `notify` when the person switches "reduce motion" on or off. */
export function watchThreadSupport(notify: () => void) {
	const query = preference();
	query?.addEventListener?.('change', notify);
	return () => query?.removeEventListener?.('change', notify);
}
