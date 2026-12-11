/**
 * Each thread of a conversation as its own pennant in the header row, beside
 * the topic, the team chat and the appointment pennants (Frank, 2026-12-04:
 * "das mal mit den Threads viel schlauer löst, die auch einfach zu Wimpeln
 * machst … die sollten einfach in die Reihe lang gehen … sobald sie
 * irgendwie eine Wand haben, kommen die halt als Menü an").
 *
 * It replaces the single "Threads (n)" button below the header. A press opens
 * that thread in the side panel; the open thread's pennant is pressed, so the
 * counsellor switches between threads with one click. Pennants that do not
 * fit go into a "+n" pennant that opens the familiar thread list. The open
 * thread always keeps its pennant in the row.
 */
import * as React from 'react';
import { useEffect, useId, useMemo, useRef, useState } from 'react';
import clsx from 'clsx';
import { useTranslation } from 'react-i18next';
import type { ThreadSummary } from '../../utils/threadSummaries';
import { ThreadListPanel } from '../session/ThreadListPanel';
import { useMeasuredOverflow } from './useMeasuredOverflow';
import {
	clippingBoundsOf,
	menuPlacementWithin,
	menuWidthFor
} from './menuPlacement';
import { ReactComponent as ThreadGlyph } from '../../resources/img/icons/fab-menu-thread.svg';
import '../sessionsList/timeline/appointmentPennant.styles.scss';
import './threadPennants.styles.scss';

export interface ThreadPennantItem {
	summary: ThreadSummary;
	/** Stable 1-based number by root creation order (as in the panel). */
	number: number;
	unread: boolean;
}

export interface ThreadPennantsProps {
	/** In row order (creation order of the root, so nothing jumps). */
	threads: ThreadPennantItem[];
	/** Root id of the thread open in the side panel, if any. */
	activeRootId?: string | null;
	onOpen: (rootId: string, opener?: HTMLElement) => void;
}

/** Widest the menu gets (see threadPennants.styles.scss). */
/** Long previews are cut in the accessible name and tooltip. */
const NAME_PREVIEW_MAX = 60;

const clip = (text: string) =>
	text.length > NAME_PREVIEW_MAX
		? `${text.slice(0, NAME_PREVIEW_MAX - 1).trimEnd()}…`
		: text;

export const ThreadPennants = ({
	threads,
	activeRootId,
	onOpen
}: ThreadPennantsProps) => {
	const { t } = useTranslation();
	const rowRef = useRef<HTMLDivElement | null>(null);
	const measureRef = useRef<HTMLDivElement | null>(null);
	const compactMeasureRef = useRef<HTMLDivElement | null>(null);
	const moreRef = useRef<HTMLSpanElement | null>(null);
	const [menuOpen, setMenuOpen] = useState(false);

	const pinnedIndex = useMemo(() => {
		const index = threads.findIndex(
			(thread) => thread.summary.rootId === activeRootId
		);
		return index >= 0 ? index : undefined;
	}, [threads, activeRootId]);

	const contentKey = threads
		.map(
			(thread) =>
				`${thread.summary.rootId}:${thread.summary.replyCount}:${
					thread.unread ? 1 : 0
				}:${thread.summary.rootPreview}`
		)
		.join('|');

	const { visible, hidden, compact, minWidth } = useMeasuredOverflow({
		rowRef,
		measureRef,
		compactMeasureRef,
		count: threads.length,
		contentKey,
		pinnedIndex
	});

	// The menu closes once nothing overflows any more. Adjusting state while
	// rendering avoids an extra effect pass (React "you might not need an effect").
	if (menuOpen && hidden.length === 0) setMenuOpen(false);

	const menuId = useId();
	// Left edge of the menu relative to the "+n" wrapper, in px.
	const [menuLeft, setMenuLeft] = useState(0);
	// Set inline only when a narrow clipping box needs it; otherwise the
	// stylesheet's responsive width applies.
	const [menuWidth, setMenuWidth] = useState<number | undefined>(undefined);
	const moreButton = () =>
		moreRef.current?.querySelector<HTMLButtonElement>(
			'[data-cy="session-header-thread-more"]'
		) ?? null;
	const menuItems = () =>
		Array.from(
			moreRef.current?.querySelectorAll<HTMLElement>(
				'[role="menuitem"]'
			) ?? []
		);

	useEffect(() => {
		if (!menuOpen) return;
		// Menu button pattern: focus moves to the first entry on open.
		menuItems()[0]?.focus();
		const closeMenu = (returnFocus: boolean) => {
			setMenuOpen(false);
			if (returnFocus) moreButton()?.focus();
		};
		const onPointer = (event: PointerEvent) => {
			const target = event.target;
			if (
				!(target instanceof Node) ||
				!moreRef.current?.contains(target)
			) {
				setMenuOpen(false);
			}
		};
		// Keyboard handling for the button and its menu lives on their shared
		// wrapper, attached natively so the wrapper stays a plain <span>.
		const onKeyDown = (event: KeyboardEvent) => {
			if (event.key === 'Escape') {
				event.preventDefault();
				event.stopPropagation();
				closeMenu(true);
				return;
			}
			if (event.key === 'Tab') {
				closeMenu(false);
				return;
			}
			const items = menuItems();
			if (items.length === 0) return;
			const current = items.findIndex(
				(item) => item === document.activeElement
			);
			const next =
				event.key === 'ArrowDown'
					? (current + 1) % items.length
					: event.key === 'ArrowUp'
						? (current - 1 + items.length) % items.length
						: event.key === 'Home'
							? 0
							: event.key === 'End'
								? items.length - 1
								: null;
			if (next === null) return;
			event.preventDefault();
			items[next]?.focus();
		};
		const wrap = moreRef.current;
		wrap?.addEventListener('keydown', onKeyDown);
		document.addEventListener('pointerdown', onPointer);
		return () => {
			wrap?.removeEventListener('keydown', onKeyDown);
			document.removeEventListener('pointerdown', onPointer);
		};
	}, [menuOpen]);

	const toggleMenu = () => {
		if (!menuOpen) {
			const wrap = moreRef.current;
			if (wrap) {
				const viewportWidth = document.documentElement.clientWidth;
				const placement = menuPlacementWithin(
					wrap.getBoundingClientRect(),
					clippingBoundsOf(wrap),
					viewportWidth
				);
				setMenuLeft(placement.left);
				setMenuWidth(
					placement.width < menuWidthFor(viewportWidth)
						? placement.width
						: undefined
				);
			} else {
				setMenuLeft(0);
				setMenuWidth(undefined);
			}
		}
		setMenuOpen((open) => !open);
	};

	if (threads.length === 0) return null;

	const unknownRoot = t('message.thread.unknownRoot');
	const repliesOf = (count: number) => t('message.thread.replies', { count });

	const renderPennant = (thread: ThreadPennantItem, measuring: boolean) => {
		const { summary, number, unread } = thread;
		const preview = summary.rootPreview || unknownRoot;
		const active = summary.rootId === activeRootId;
		const name = t('message.thread.pennant', { n: number });
		// The visible text (excerpt, count) leads the name (WCAG 2.5.3).
		const accessibleName = [
			t('message.thread.pennantLabel', {
				n: number,
				preview: clip(preview),
				replies: repliesOf(summary.replyCount)
			}),
			unread ? t('message.thread.pennantUnread') : ''
		]
			.filter(Boolean)
			.join(', ');
		return (
			<button
				key={summary.rootId}
				type="button"
				className={clsx(
					'appointmentPennant',
					'appointmentPennant--thread',
					active && 'appointmentPennant--pressed'
				)}
				aria-label={accessibleName}
				aria-pressed={active}
				title={`${name}: ${clip(preview)}`}
				tabIndex={measuring ? -1 : undefined}
				onClick={
					measuring
						? undefined
						: (event) => onOpen(summary.rootId, event.currentTarget)
				}
				data-cy={
					measuring ? undefined : 'session-header-thread-pennant'
				}
				data-thread-root={measuring ? undefined : summary.rootId}
			>
				<span className="appointmentPennant__bubble" aria-hidden>
					<ThreadGlyph focusable="false" />
					{unread && <span className="threadPennant__unread" />}
				</span>
				{/* Frank, 2026-12-04, variant A: the start of the root message
				    and the reply count; the phone keeps the count only. */}
				<span className="threadPennant__label" aria-hidden>
					<span className="threadPennant__excerpt">{preview}</span>
					<span className="threadPennant__count">
						{summary.replyCount}
					</span>
				</span>
			</button>
		);
	};

	const hiddenHasNews = hidden.some((index) => threads[index]?.unread);
	const moreLabel = (count: number) =>
		[
			t('message.thread.more', { count }),
			hiddenHasNews ? t('message.thread.pennantUnread') : ''
		]
			.filter(Boolean)
			.join(', ');

	const renderMore = (count: number, measuring: boolean) => (
		<button
			type="button"
			className="appointmentPennant appointmentPennant--thread threadPennant--more"
			aria-label={moreLabel(count)}
			aria-haspopup="menu"
			aria-expanded={measuring ? undefined : menuOpen}
			aria-controls={measuring || !menuOpen ? undefined : menuId}
			title={moreLabel(count)}
			tabIndex={measuring ? -1 : undefined}
			onClick={measuring ? undefined : toggleMenu}
			data-cy={measuring ? undefined : 'session-header-thread-more'}
		>
			<span className="threadPennant__label" aria-hidden>
				{t('message.thread.moreShort', { count })}
				{/* The measured copy always carries the dot: worst case. */}
				{(measuring || hiddenHasNews) && (
					<span className="threadPennant__unread threadPennant__unread--inline" />
				)}
			</span>
		</button>
	);

	const hiddenThreads = hidden.map((index) => threads[index]);

	return (
		<div
			className={clsx(
				'roomThreadPennants',
				compact && 'roomThreadPennants--compact'
			)}
			ref={rowRef}
			// Room for the open pennant and "+n" even beside a long centre name.
			style={minWidth > 0 ? { minInlineSize: minWidth } : undefined}
			data-cy="session-header-thread-pennants"
		>
			{visible.map((index) => renderPennant(threads[index], false))}
			{hiddenThreads.length > 0 && (
				<span className="roomThreadPennants__moreWrap" ref={moreRef}>
					{renderMore(hiddenThreads.length, false)}
					{menuOpen && (
						<ThreadListPanel
							id={menuId}
							className="roomThreadPennants__menu"
							style={{ left: menuLeft, width: menuWidth }}
							summaries={hiddenThreads.map(
								(thread) => thread.summary
							)}
							unreadRootIds={
								new Set(
									hiddenThreads
										.filter((thread) => thread.unread)
										.map((thread) => thread.summary.rootId)
								)
							}
							onSelectRoot={(rootId) => {
								setMenuOpen(false);
								onOpen(rootId, moreButton() ?? undefined);
							}}
						/>
					)}
				</span>
			)}
			{/* Invisible copy of every pennant (and the "+n" last): their
			    widths decide which pennants fit. Never read, never focused. */}
			<div className="roomThreadPennants__measureBox" aria-hidden inert>
				<div className="roomThreadPennants__measure" ref={measureRef}>
					{threads.map((thread) => renderPennant(thread, true))}
					{renderMore(Math.max(threads.length, 9), true)}
				</div>
				{/* The same copy in compact form (bubble and count): used when
				    the open pennant and "+n" do not fit with excerpts (#2848). */}
				<div
					className="roomThreadPennants__measure roomThreadPennants__measure--compact"
					ref={compactMeasureRef}
				>
					{threads.map((thread) => renderPennant(thread, true))}
					{renderMore(Math.max(threads.length, 9), true)}
				</div>
			</div>
		</div>
	);
};
