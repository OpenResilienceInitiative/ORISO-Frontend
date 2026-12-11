import { useCallback, useEffect, useState } from 'react';

/** How long a "copied" (or "failed") mark stays before it fades. */
export const COPIED_FEEDBACK_MS = 2500;

/**
 * The shared "Kopiert" feedback of every copy control (`CopyLinkField`,
 * `GuestCredentials`): which value was copied last — or that copying failed —
 * for a moment, then nothing. `copy` awaits the caller's write and marks
 * `key` only when the browser really copied, otherwise `failed`.
 */
export const useCopiedFeedback = <K extends string>(
	ms: number = COPIED_FEEDBACK_MS
) => {
	const [copied, setCopied] = useState<K | 'failed' | null>(null);

	useEffect(() => {
		if (!copied) return undefined;
		const timer = window.setTimeout(() => setCopied(null), ms);
		return () => window.clearTimeout(timer);
	}, [copied, ms]);

	const copy = useCallback(
		async (key: K, write: () => Promise<void>): Promise<boolean> => {
			try {
				await write();
				setCopied(key);
				return true;
			} catch {
				setCopied('failed');
				return false;
			}
		},
		[]
	);

	return { copied, copy };
};
