import { useCallback, useMemo, useState } from 'react';

/** At most this many messages go into one forward. */
export const MAX_FORWARD_SELECTION = 30;

/**
 * WhatsApp-like picking of messages to forward (P1 v2.0.21, Frank F2: A):
 * "Nachricht weiterleiten" on one message starts the selection with it,
 * further rows are ticked or unticked, the bar forwards or ends it.
 */
export const useForwardSelection = () => {
	const [selectedIds, setSelectedIds] = useState<string[]>([]);
	const [active, setActive] = useState(false);

	const start = useCallback((messageId: string) => {
		setActive(true);
		setSelectedIds([messageId]);
	}, []);

	const toggle = useCallback((messageId: string) => {
		setSelectedIds((current) => {
			if (current.includes(messageId)) {
				return current.filter((id) => id !== messageId);
			}
			if (current.length >= MAX_FORWARD_SELECTION) {
				return current;
			}
			return [...current, messageId];
		});
	}, []);

	const clear = useCallback(() => {
		setActive(false);
		setSelectedIds([]);
	}, []);

	const selected = useMemo(() => new Set(selectedIds), [selectedIds]);

	return { active, selectedIds, selected, start, toggle, clear };
};

export type ForwardSelection = ReturnType<typeof useForwardSelection>;
