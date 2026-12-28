/**
 * Channel menu card — the app's chat menu organism (`ChatMenuDropdown`,
 * Figma "Chatraum Einstellungen" 7086:57446) filled with the session's
 * secondary channels (T20, Figma "Menu" 9763:62964; T27: same rows, same
 * hover as the real menu):
 *
 *   Weitere Gespräche                       ← eyebrow (Body Small, grey; D4)
 *   Threads und Supervision                ← title (Body Strong)
 *   ──────────────────────────────────     ← hairline
 *   [icon] Supervisionschat   ⇧S           ← always first (T36: a plain
 *          Elena P.: ich kann nicht …         row again — no on/off switch)
 *   [icon] Teamberatung       ⇧T           ← the second side room (09.09.)
 *          Jonas K.: ich würde …
 *   [icon] Thread #1          ⇧1           ← threads by most recent message
 *          baer-mika-343: wissen sie …        preview: two lines, then … (T28)
 *
 * One list for both hosts: the side-panel header (anchored below the
 * header) and the FAB (anchored above it). The order, numbering,
 * shortcuts and previews come from `channelMenuModel.ts`; this file only
 * renders and moves focus: arrow keys, Home/End, Escape, ⇧S / ⇧1 … and
 * `aria-current` on the channel that is on screen.
 */
import * as React from 'react';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { ReactComponent as ThreadGlyph } from '../../resources/img/icons/fab-menu-thread.svg';
import { ReactComponent as SupervisionGlyph } from '../../resources/img/icons/supervision_nocirc_400_24px.svg';
// Reused, not invented: the Notification Center already marks a
// Team-Besprechung with this glyph (`notificationsCenter/eventDescriptors/icons.tsx`).
import { ReactComponent as TeamGlyph } from '../../resources/img/icons/team-chat-3p.svg';
import { ReactComponent as MainChatGlyph } from '../../resources/img/icons/speech-bubble.svg';
import {
	ChatMenuDropdown,
	ChatMenuDropdownDivider,
	ChatMenuDropdownHeader,
	ChatMenuDropdownItemContent
} from '../chatMenuDropdown/ChatMenuDropdown';
import {
	buildChannelMenu,
	moveMenuFocus,
	resolveMenuShortcut,
	type ChannelMenuRow
} from './channelMenuModel';
import type { SecondaryChannel } from './channelSwitcherState';
import { teamCopy } from './teamChannelCopy';
import './channelMenu.styles.scss';

export interface ChannelMenuProps {
	'id'?: string;
	/** Every channel to list (the host decides whether the shown one is in). */
	'channels': SecondaryChannel[];
	/** The channel on screen — marked with `aria-current`. */
	'activeChannelId'?: string;
	'onSelect': (channelId: string) => void;
	/** Escape (and after a pick) — the host closes and restores focus. */
	'onClose': () => void;
	/** Phone: an extra last row that leads back to the main chat. */
	'onBack'?: () => void;
	/** Focus the current (else first) row on mount. Default true. */
	'autoFocus'?: boolean;
	/** Id of a note that describes the menu (the supervision reason, FE#2843). */
	'describedBy'?: string;
	/**
	 * Host-measured ceiling in px (review v6): the card never grows past it
	 * — the row list scrolls inside. The organism also caps it at 520 px.
	 */
	'maxHeight'?: number;
	'className'?: string;
	'data-cy'?: string;
}

const UnreadBadge = ({ count }: { count: number }) =>
	count > 0 ? (
		<span className="channelMenu__badge" aria-hidden="true">
			{count > 99 ? '99+' : count}
		</span>
	) : null;

export const ChannelMenu = ({
	id,
	channels,
	activeChannelId,
	onSelect,
	onClose,
	onBack,
	autoFocus = true,
	describedBy,
	maxHeight,
	className,
	'data-cy': dataCy = 'channel-menu'
}: ChannelMenuProps) => {
	const { t: translate } = useTranslation();
	const copy = teamCopy(translate);
	const rows = useMemo(
		() => buildChannelMenu(channels, activeChannelId),
		[channels, activeChannelId]
	);
	// The card names what is in it. With a team room listed the catalogue's
	// "Threads und Supervision" is simply wrong, so the copy map takes over
	// for that case and leaves the two-kind card exactly as it was.
	const title = rows.some((row) => row.kind === 'team')
		? copy('chatStage.menu.titleWithTeam')
		: translate('chatStage.menu.title');
	// Rows plus the optional "main chat" row share one roving focus.
	const focusCount = rows.length + (onBack ? 1 : 0);
	const [focused, setFocused] = useState(() => {
		const active = rows.findIndex((row) => row.active);
		return active >= 0 ? active : 0;
	});
	const buttonRefs = useRef<Array<HTMLButtonElement | null>>([]);
	const rootRef = useRef<HTMLDivElement | null>(null);
	// Mirrors `focused` for the deferred focus check below.
	const focusedRef = useRef(focused);
	focusedRef.current = focused;
	// Set the moment the host is told to close: from then on focus may
	// leave — the host puts it on its button (or wherever it likes).
	const closingRef = useRef(false);
	const mountedRef = useRef(false);

	useEffect(() => {
		mountedRef.current = true;
		if (autoFocus) {
			buttonRefs.current[focused]?.focus();
		}
		return () => {
			mountedRef.current = false;
		};
		// Only on mount: later focus moves are driven by the keyboard.
		// eslint-disable-next-line react-hooks/exhaustive-deps
	}, []);

	// Review v6: the host may re-clamp the card after it opened (the docked
	// composer settles late) — a focused row near the edge would be cut.
	// Keep it in view whenever the ceiling changes.
	useEffect(() => {
		buttonRefs.current[focusedRef.current]?.scrollIntoView?.({
			block: 'nearest'
		});
	}, [maxHeight]);

	const focusIndex = useCallback((index: number) => {
		setFocused(index);
		buttonRefs.current[index]?.focus();
	}, []);

	const close = useCallback(() => {
		closingRef.current = true;
		onClose();
	}, [onClose]);

	/**
	 * Review v6: the card owns focus while it is open. The composer's
	 * deferred autofocus (a `setTimeout(0)` after the draft loads) used to
	 * pull focus off the card a tick after it opened, leaving ↓/↑ dead. When
	 * focus leaves for somewhere outside the card, wait a tick — the host
	 * may be closing us (Escape, a pick, a click elsewhere) — and, if the
	 * card is still open, take the current row back.
	 */
	// The details card that describes the menu (the supervision reason)
	// belongs to it: focus may move there to scroll a long reason.
	const ownsFocus = (target: Node | null) =>
		!!target &&
		(!!rootRef.current?.contains(target) ||
			(!!describedBy &&
				!!document.getElementById(describedBy)?.contains(target)));
	const onFocusOut = (event: React.FocusEvent<HTMLDivElement>) => {
		if (ownsFocus(event.relatedTarget as Node | null)) {
			return;
		}
		window.setTimeout(() => {
			if (!mountedRef.current || closingRef.current) {
				return;
			}
			if (ownsFocus(document.activeElement)) {
				return;
			}
			buttonRefs.current[focusedRef.current]?.focus();
		}, 0);
	};

	const pick = useCallback(
		(row: ChannelMenuRow) => {
			onSelect(row.id);
			close();
		},
		[onSelect, close]
	);

	const onKeyDown = (event: React.KeyboardEvent<HTMLUListElement>) => {
		if (event.key === 'Escape') {
			event.preventDefault();
			event.stopPropagation();
			close();
			return;
		}
		const shortcut = resolveMenuShortcut(event, rows);
		if (shortcut) {
			event.preventDefault();
			pick(shortcut);
			return;
		}
		const next = moveMenuFocus(focused, event.key, focusCount);
		if (next !== focused || ['Home', 'End'].includes(event.key)) {
			event.preventDefault();
			focusIndex(next);
		}
	};

	const rowLabel = (row: ChannelMenuRow) => {
		switch (row.kind) {
			case 'supervision':
				return translate('chatStage.menu.supervisionChat');
			case 'supervision-history':
				return translate('supervision.history.title');
			case 'team':
				return copy('chatStage.menu.teamChat');
			default:
				return translate('chatStage.menu.thread', {
					n: row.threadNumber
				});
		}
	};
	const unreadLabel = (count: number) =>
		count > 0 ? translate('supervision.panel.unread', { count }) : '';
	// The model already owns the shortcut ("⇧S" / "⇧T" / "⇧2"); the aria
	// spelling is that same shortcut with the glyph swapped for the word, so
	// a new side room never needs a second place to be taught its letter.
	const keyshortcuts = (row: ChannelMenuRow) =>
		row.shortcut ? `Shift+${row.shortcut.replace('⇧', '')}` : undefined;

	return (
		<ChatMenuDropdown
			ref={rootRef}
			className={['channelMenu', className].filter(Boolean).join(' ')}
			role="presentation"
			data-cy={dataCy}
			style={
				maxHeight !== undefined
					? ({
							'--channel-menu-max-height': `${Math.round(maxHeight)}px`
						} as React.CSSProperties)
					: undefined
			}
			onBlur={onFocusOut}
		>
			<ChatMenuDropdownHeader
				subtitle={translate('chatStage.menu.eyebrow')}
				title={title}
			/>
			<ChatMenuDropdownDivider />
			<ul
				className="chatMenuDropdown__section channelMenu__list"
				role="menu"
				id={id}
				aria-label={title}
				aria-describedby={describedBy}
				onKeyDown={onKeyDown}
			>
				{rows.map((row, index) => {
					const Glyph =
						row.kind === 'thread'
							? ThreadGlyph
							: row.kind === 'team'
								? TeamGlyph
								: SupervisionGlyph;
					const label = rowLabel(row);
					return (
						<li
							key={row.id}
							role="none"
							className="channelMenu__row"
						>
							<button
								ref={(element) => {
									buttonRefs.current[index] = element;
								}}
								type="button"
								role="menuitem"
								tabIndex={index === focused ? 0 : -1}
								className={[
									'chatMenuDropdown__item',
									'channelMenu__item',
									`channelMenu__item--${row.kind}`,
									row.active &&
										'chatMenuDropdown__item--active',
									row.active && 'channelMenu__item--active'
								]
									.filter(Boolean)
									.join(' ')}
								data-cy={`channel-switcher-item-${row.kind}`}
								data-channel-id={row.id}
								data-active={row.active ? 'true' : 'false'}
								data-shortcut={row.shortcut}
								aria-current={row.active ? 'true' : undefined}
								aria-keyshortcuts={keyshortcuts(row)}
								aria-label={[
									translate(
										'chatStage.switcher.openChannel',
										{
											label
										}
									),
									row.preview
										? `${row.preview.author}: ${row.preview.text}`
										: '',
									unreadLabel(row.unread)
								]
									.filter(Boolean)
									.join(' – ')}
								onFocus={() => setFocused(index)}
								onClick={() => pick(row)}
							>
								<ChatMenuDropdownItemContent
									icon={<Glyph aria-hidden="true" />}
									title={
										<span className="channelMenu__label">
											{label}
											<UnreadBadge count={row.unread} />
										</span>
									}
									shortcut={row.shortcut || undefined}
									description={
										row.preview ? (
											<span
												className="channelMenu__preview"
												data-cy="channel-menu-preview"
											>
												{row.preview.author && (
													<strong className="channelMenu__author">
														{row.preview.author}:
													</strong>
												)}{' '}
												{row.preview.text}
											</span>
										) : undefined
									}
								/>
							</button>
						</li>
					);
				})}
				{onBack && (
					<li role="none" className="channelMenu__row">
						<button
							ref={(element) => {
								buttonRefs.current[rows.length] = element;
							}}
							type="button"
							role="menuitem"
							tabIndex={rows.length === focused ? 0 : -1}
							className="chatMenuDropdown__item channelMenu__item channelMenu__item--main"
							data-cy="channel-switcher-item-main"
							aria-label={translate(
								'chatStage.switcher.backToMain'
							)}
							onFocus={() => setFocused(rows.length)}
							onClick={() => {
								onBack();
								close();
							}}
						>
							<ChatMenuDropdownItemContent
								icon={<MainChatGlyph aria-hidden="true" />}
								title={translate('chatStage.switcher.mainChat')}
							/>
						</button>
					</li>
				)}
			</ul>
		</ChatMenuDropdown>
	);
};

export default ChannelMenu;
