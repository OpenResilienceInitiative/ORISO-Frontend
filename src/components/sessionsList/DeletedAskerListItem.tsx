import * as React from 'react';
import { useCallback, useEffect, useRef, useState } from 'react';
import clsx from 'clsx';
import { SessionListItemMenu } from '../sessionsListItem/SessionListItemMenu';
import type { ChatroomSettingsMenuVisibility } from '../sessionsListItem/chatroomSettingsMenu';
import { SessionCardBody } from '../sessionsListItem/SessionCardBody/SessionCardBody';
import { TopicTag } from '../topicTag/TopicTag';
import { DeletedAskerAvatar } from './DeletedAskerAvatar';
import '../sessionsListItem/sessionsListItem.styles';
import type { DeletedAskerRow } from './deletedAskerRows';
import { ListCard } from './ListCard';
import type { ListGroupEdges } from './listRows';

/**
 * ORISO-Frontend#1159: where a deleted advice-seeker chat used to be. The same
 * card as every conversation — chip row with the date, neutral avatar, title,
 * one muted line — so the list keeps its rhythm. Opening it shows the deletion
 * notice, from where the counsellor moves it into the archive; the card's ⋮
 * menu archives it straight from the list (Frank, 2026-12-01).
 */
const ARCHIVE_ONLY_MENU: ChatroomSettingsMenuVisibility = {
	showArchive: true,
	showDearchive: false,
	showRequestHelp: false,
	showChatSettings: false,
	showGroupInfo: false,
	showLeaveGroup: false,
	showStopGroup: false
};

export const DeletedAskerListItem = ({
	row,
	locale,
	translate,
	isActive = false,
	grouped = false,
	edges,
	onOpen,
	onArchive
}: {
	row: DeletedAskerRow;
	locale: string;
	translate: (key: string, options?: Record<string, unknown>) => string;
	isActive?: boolean;
	/**
	 * In the grouped list (`SessionsList`) the card joins the conversations'
	 * one outline like every other card, instead of standing apart with its
	 * own gap and corners (Frank, 2026-11-25).
	 */
	grouped?: boolean;
	edges?: ListGroupEdges;
	onOpen?: (row: DeletedAskerRow) => void;
	/**
	 * Moves the card into the archive. Resolves once the server accepted;
	 * a rejection keeps the card and shows the error on it.
	 */
	onArchive?: (row: DeletedAskerRow) => Promise<void>;
}) => {
	const [menuOpen, setMenuOpen] = useState(false);
	const [archiveState, setArchiveState] = useState<
		'idle' | 'busy' | 'failed'
	>('idle');
	const cardRef = useRef<HTMLDivElement>(null);
	const menuIconRef = useRef<HTMLButtonElement>(null);
	const dropdownRef = useRef<HTMLDivElement>(null);
	const canArchive = !!onArchive && !row.archived;
	const closeMenu = useCallback(() => {
		setMenuOpen(false);
		menuIconRef.current?.focus();
	}, []);
	useEffect(() => {
		if (!menuOpen) return undefined;
		const frame = window.requestAnimationFrame(() =>
			dropdownRef.current
				?.querySelector<HTMLButtonElement>('button:not(:disabled)')
				?.focus()
		);
		const onKey = (event: KeyboardEvent) => {
			if (event.key === 'Escape') closeMenu();
		};
		document.addEventListener('keydown', onKey);
		return () => {
			window.cancelAnimationFrame(frame);
			document.removeEventListener('keydown', onKey);
		};
	}, [closeMenu, menuOpen]);
	const archive = () => {
		setMenuOpen(false);
		if (!onArchive || archiveState === 'busy') return;
		setArchiveState('busy');
		onArchive(row).then(
			() => setArchiveState('idle'),
			() => setArchiveState('failed')
		);
	};

	const title = translate('sessionList.deletedAsker.title');
	const topicLabel =
		row.topic ?? translate('sessionList.deletedAsker.topicUnknown');
	const date = Number.isFinite(row.timestamp)
		? new Date(row.timestamp).toLocaleDateString(locale.split('@')[0])
		: '';
	const open = () => onOpen?.(row);
	return (
		<ListCard
			className={clsx(
				'sessionsListItem--read sessionsListItem--deletedAsker',
				menuOpen && 'sessionsListItem--menuOpen'
			)}
			active={isActive}
			grouped={grouped}
			edges={edges}
			data-cy="sessions-list-deleted-asker-item"
		>
			<div
				ref={cardRef}
				className={clsx(
					'sessionsListItem__content',
					'sessionsListItem__content--flow',
					isActive && 'sessionsListItem__content--active'
				)}
				role="listitem"
				tabIndex={onOpen ? 0 : -1}
				aria-current={isActive ? 'true' : undefined}
				aria-label={`${title}, ${date}`}
				onClick={(event) => {
					// The menu is portalled, but React still bubbles its clicks here.
					const { target } = event;
					if (
						!(target instanceof Node) ||
						!event.currentTarget.contains(target)
					)
						return;
					open();
				}}
				onKeyDown={(event) => {
					if (event.target !== event.currentTarget) return;
					if (event.key === 'Enter' || event.key === ' ') {
						event.preventDefault();
						open();
					}
				}}
			>
				<div className="sessionsListItem__row">
					<div className="sessionsListItem__rowLeft">
						{/* Frank, 2026-11-25: the chip stays where a normal
						    card has it; "gelöscht" only when the topic is gone. */}
						<TopicTag
							className="sessionsListItem__topic"
							title={topicLabel}
						>
							{topicLabel}
						</TopicTag>
					</div>
					<div className="sessionsListItem__rowRight">
						<div className="sessionsListItem__date">{date}</div>
						{canArchive && (
							<SessionListItemMenu
								flyoutOpen={menuOpen}
								menuIconRef={menuIconRef}
								surfaceRef={cardRef}
								dropdownRef={dropdownRef}
								dropdownId={`deleted-asker-menu-${row.formerSessionId}`}
								dropdownLabel={translate(
									'groupChat.info.settings.headline'
								)}
								translate={translate}
								onClose={() => setMenuOpen(false)}
								onMenuClick={(event) => {
									event.stopPropagation();
									setMenuOpen((isOpen) => !isOpen);
								}}
								onMenuKeyDown={(event) =>
									event.stopPropagation()
								}
								onDropdownKeyDown={(event) => {
									if (
										event.key === 'Tab' ||
										event.key === 'Escape'
									) {
										event.preventDefault();
										event.stopPropagation();
										closeMenu();
									}
								}}
								isAsker={false}
								visibility={ARCHIVE_ONLY_MENU}
								onChatSettings={() => undefined}
								onArchive={archive}
								archiveDescriptionKey="sessionList.deletedAsker.archiveDescription"
								onDearchive={() => undefined}
								onRequestHelp={() => undefined}
								legalLinks={[]}
								agencyId={undefined}
								onLegalLinkClick={() => undefined}
							/>
						)}
					</div>
				</div>
				<SessionCardBody
					avatar={<DeletedAskerAvatar />}
					name={
						<div className="sessionsListItem__username sessionsListItem__username--readLabel">
							{title}
						</div>
					}
					preview={
						// A failed archive takes the muted line's place, inside the card.
						archiveState === 'failed' ? (
							<span
								className="sessionsListItem__subject sessionsListItem__deletedAskerError"
								role="alert"
								data-cy="deleted-asker-card-archive-error"
							>
								{translate('deletedAskerSession.archiveFailed')}
							</span>
						) : (
							<span className="sessionsListItem__subject sessionsListItem__deletedAskerPreview">
								{translate(
									row.archived
										? 'sessionList.deletedAsker.previewArchived'
										: 'sessionList.deletedAsker.preview'
								)}
							</span>
						)
					}
				/>
			</div>
		</ListCard>
	);
};
