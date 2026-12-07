import { RefObject, useCallback, useEffect, useRef } from 'react';
import type { SessionChannel } from '../../utils/channelRoute';

/** Return to the actual answers opener only when its thread closes to this session. */
export const useThreadFocusReturn = ({
	channel,
	sessionId,
	timelineRef
}: {
	channel: SessionChannel | null;
	sessionId: string | number;
	timelineRef: RefObject<HTMLElement | null>;
}) => {
	const channelKey =
		channel?.kind === 'thread'
			? `thread:${channel.rootId}`
			: (channel?.kind ?? '');
	const previous = useRef({ channelKey, sessionId });
	const opener = useRef<{
		rootId: string;
		sessionId: string | number;
		node: HTMLElement;
		/** Opened from the header pennant row. Recorded while the node is
		 * still connected: a pennant that later moves into "+n" unmounts. */
		fromPennants: boolean;
	} | null>(null);
	const rememberOpener = useCallback(
		(rootId: string, node?: HTMLElement) => {
			opener.current = node
				? {
						rootId,
						sessionId,
						node,
						fromPennants:
							node.closest('.roomThreadPennants') !== null
					}
				: null;
		},
		[sessionId]
	);
	useEffect(() => {
		const before = previous.current;
		previous.current = { channelKey, sessionId };
		const remembered = opener.current;
		if (!remembered) return;
		if (
			before.sessionId !== sessionId ||
			remembered.sessionId !== sessionId
		) {
			opener.current = null;
			return;
		}
		if (channelKey) {
			if (channelKey !== `thread:${remembered.rootId}`)
				opener.current = null;
			return;
		}
		if (before.channelKey !== `thread:${remembered.rootId}`) return;
		opener.current = null;
		// Phone navigation can remount the main timeline. Wait until its DOM
		// and normal mount effects have settled, then find this exact root.
		const frame = requestAnimationFrame(() => {
			// Opened from a header pennant (or its "+n" menu): back to that
			// pennant, else to "+n" if the pennant went into the menu.
			if (remembered.fromPennants) {
				const ownRow = remembered.node.closest('.roomThreadPennants');
				const row = ownRow?.isConnected
					? ownRow
					: document.querySelector('.roomThreadPennants');
				const target =
					(remembered.node.isConnected && remembered.node) ||
					Array.from(
						row?.querySelectorAll<HTMLElement>(
							'[data-thread-root]'
						) ?? []
					).find(
						(pennant) =>
							pennant.dataset.threadRoot === remembered.rootId
					) ||
					row?.querySelector<HTMLElement>(
						'[data-cy="session-header-thread-more"]'
					);
				target?.focus();
				return;
			}
			const timeline = timelineRef.current;
			if (!timeline) return;
			const node =
				remembered.node.isConnected &&
				timeline.contains(remembered.node)
					? remembered.node
					: Array.from(
							timeline.querySelectorAll<HTMLElement>(
								'[data-message-id]'
							)
						)
							.find(
								(message) =>
									message.dataset.messageId ===
									remembered.rootId
							)
							?.querySelector<HTMLElement>(
								'[data-cy="thread-entry"]'
							);
			node?.focus();
		});
		return () => cancelAnimationFrame(frame);
	}, [channelKey, sessionId, timelineRef]);
	return rememberOpener;
};
