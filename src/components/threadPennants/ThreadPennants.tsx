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
import { useEffect, useMemo, useRef, useState } from 'react';
import clsx from 'clsx';
import { useTranslation } from 'react-i18next';
import type { ThreadSummary } from '../../utils/threadSummaries';
import { ThreadListPanel } from '../session/ThreadListPanel';
import { useMeasuredOverflow } from './useMeasuredOverflow';
import { ReactComponent as ThreadGlyph } from '../../resources/img/icons/fab-menu-thread.svg';
import '../sessionsList/timeline/appointmentPennant.styles.scss';
import './threadPennants.styles.scss';

/**
 * What a pennant says beside its bubble (Frank chooses, 2026-12-04):
 * - `excerpt`: the start of the root message and the reply count,
 * - `number`: "Thread 2" and the reply count,
 * - `compact`: the reply count only; the excerpt is in the tooltip.
 */
export type ThreadPennantLabelStyle = 'excerpt' | 'number' | 'compact';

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
	labelStyle?: ThreadPennantLabelStyle;
}

const GAP = 8;

export const ThreadPennants = ({
	threads,
	activeRootId,
	onOpen,
	labelStyle = 'excerpt'
}: ThreadPennantsProps) => {
	const { t } = useTranslation();
	const rowRef = useRef<HTMLDivElement | null>(null);
	const measureRef = useRef<HTMLDivElement | null>(null);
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
				}:${thread.summary.rootPreview.length}`
		)
		.join('|');

	const { visible, hidden } = useMeasuredOverflow({
		rowRef,
		measureRef,
		count: threads.length,
		contentKey: `${labelStyle}|${contentKey}`,
		pinnedIndex,
		gap: GAP
	});

	useEffect(() => {
		if (hidden.length === 0) setMenuOpen(false);
	}, [hidden.length]);

	useEffect(() => {
		if (!menuOpen) return;
		const onPointer = (event: PointerEvent) => {
			if (!moreRef.current?.contains(event.target as Node)) {
				setMenuOpen(false);
			}
		};
		const onKey = (event: KeyboardEvent) => {
			if (event.key === 'Escape') {
				setMenuOpen(false);
				moreRef.current?.querySelector('button')?.focus();
			}
		};
		document.addEventListener('pointerdown', onPointer);
		document.addEventListener('keydown', onKey);
		return () => {
			document.removeEventListener('pointerdown', onPointer);
			document.removeEventListener('keydown', onKey);
		};
	}, [menuOpen]);

	if (threads.length === 0) return null;

	const unknownRoot = t('message.thread.unknownRoot');
	const repliesOf = (count: number) =>
		t('message.thread.replies', { count });

	const renderPennant = (thread: ThreadPennantItem, measuring: boolean) => {
		const { summary, number, unread } = thread;
		const preview = summary.rootPreview || unknownRoot;
		const active = summary.rootId === activeRootId;
		const name = t('message.thread.pennant', { n: number });
		const accessibleName = [
			t('message.thread.pennantLabel', {
				n: number,
				preview,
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
				title={`${name}: ${preview}`}
				tabIndex={measuring ? -1 : undefined}
				onClick={
					measuring
						? undefined
						: (event) => onOpen(summary.rootId, event.currentTarget)
				}
				data-cy={measuring ? undefined : 'session-header-thread-pennant'}
				data-thread-root={measuring ? undefined : summary.rootId}
			>
				<span className="appointmentPennant__bubble" aria-hidden>
					<ThreadGlyph focusable="false" />
					{unread && <span className="threadPennant__unread" />}
				</span>
				<span className="threadPennant__label" aria-hidden>
					{labelStyle === 'excerpt' && (
						<span className="threadPennant__excerpt">{preview}</span>
					)}
					{labelStyle === 'number' && (
						<span className="threadPennant__name">{name}</span>
					)}
					<span className="threadPennant__count">
						{summary.replyCount}
					</span>
				</span>
			</button>
		);
	};

	const renderMore = (count: number, measuring: boolean) => (
		<button
			type="button"
			className="appointmentPennant appointmentPennant--thread threadPennant--more"
			aria-label={t('message.thread.more', { count })}
			aria-haspopup="menu"
			aria-expanded={measuring ? undefined : menuOpen}
			title={t('message.thread.more', { count })}
			tabIndex={measuring ? -1 : undefined}
			onClick={measuring ? undefined : () => setMenuOpen((open) => !open)}
			data-cy={measuring ? undefined : 'session-header-thread-more'}
		>
			<span className="threadPennant__label" aria-hidden>
				{t('message.thread.moreShort', { count })}
				{!measuring &&
					hidden.some((index) => threads[index]?.unread) && (
						<span className="threadPennant__unread threadPennant__unread--inline" />
					)}
			</span>
		</button>
	);

	const hiddenThreads = hidden.map((index) => threads[index]);

	return (
		<div
			className="roomThreadPennants"
			ref={rowRef}
			data-cy="session-header-thread-pennants"
		>
			{visible.map((index) => renderPennant(threads[index], false))}
			{hiddenThreads.length > 0 && (
				<span className="roomThreadPennants__moreWrap" ref={moreRef}>
					{renderMore(hiddenThreads.length, false)}
					{menuOpen && (
						<ThreadListPanel
							className="roomThreadPennants__menu"
							summaries={hiddenThreads.map((thread) => thread.summary)}
							unreadRootIds={
								new Set(
									hiddenThreads
										.filter((thread) => thread.unread)
										.map((thread) => thread.summary.rootId)
								)
							}
							onSelectRoot={(rootId) => {
								setMenuOpen(false);
								onOpen(
									rootId,
									moreRef.current?.querySelector('button') ??
										undefined
								);
							}}
						/>
					)}
				</span>
			)}
			{/* Invisible copy of every pennant (and the "+n" last): their
			    widths decide which pennants fit. Never read, never focused. */}
			<div
				className="roomThreadPennants__measure"
				ref={measureRef}
				aria-hidden
				inert
			>
				{threads.map((thread) => renderPennant(thread, true))}
				{renderMore(Math.max(threads.length, 9), true)}
			</div>
		</div>
	);
};
