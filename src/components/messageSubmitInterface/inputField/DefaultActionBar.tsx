import * as React from 'react';
import { useRef, useState } from 'react';
import clsx from 'clsx';
import type { TFunction } from 'i18next';
import MicIcon from '@mui/icons-material/Mic';
import AddReactionOutlinedIcon from '@mui/icons-material/AddReactionOutlined';
import AlternateEmailIcon from '@mui/icons-material/AlternateEmail';
import AddIcon from '@mui/icons-material/Add';
import ArrowBackIcon from '@mui/icons-material/ArrowBack';
import ArrowDownwardIcon from '@mui/icons-material/ArrowDownward';
import OpenInFullIcon from '@mui/icons-material/OpenInFull';
import CloseFullscreenIcon from '@mui/icons-material/CloseFullscreen';
import { ToolbarButton } from './ToolbarButton';
import { ToolbarMenu, ToolbarMenuItem } from './ToolbarMenu';
import { useScrollableBar } from './useScrollableBar';
import type { MenuDirection } from './menuDirection';
import './composerToolbar.styles.scss';

/** Figma "SVG - Text formatieren": T glyph with pen, opens the full tools. */
const TextFormatIcon = () => (
	<span className="composerToolbar__textFormatIcon" aria-hidden="true">
		<svg width="11" height="10" viewBox="0 0 11 10" fill="none">
			<path
				d="M0 1.2V0.800001C0 0.358173 0.358173 0 0.8 0H10.1474C10.5892 0 10.9474 0.358172 10.9474 0.800001V1.35103C10.9474 1.79286 10.5892 2 10.1474 2H6.4V7.6C6.4 7.2 6.4 7.73624 6.4 7.6L4.21052 10V2H2.4H0.8C0.358172 2 0 2 0 1.2Z"
				fill="currentColor"
			/>
		</svg>
		<svg width="9" height="10" viewBox="0 0 9 10" fill="none">
			<path
				fillRule="evenodd"
				clipRule="evenodd"
				d="M0 9.68V7.10875L6.16 0.347875C6.26083 0.236958 6.37771 0.15125 6.51063 0.09075C6.64354 0.03025 6.78333 0 6.93 0C7.07667 0 7.21875 0.03025 7.35625 0.09075C7.49375 0.15125 7.6175 0.242 7.7275 0.363L8.48375 1.21C8.59375 1.32092 8.67396 1.452 8.72438 1.60325C8.77479 1.7545 8.8 1.91079 8.8 2.07213C8.8 2.22338 8.77479 2.3721 8.72438 2.51831C8.67396 2.66452 8.59375 2.79813 8.48375 2.91913L2.3375 9.68H0ZM1.87 8.47H1.1V7.623L5.37625 2.904L6.16 3.76613L1.87 8.47Z"
				fill="currentColor"
			/>
		</svg>
	</span>
);

export interface DefaultActionBarProps {
	/**
	 * T16: phone only — the back arrow at the very start of the row leaves
	 * the chat (to the list) or the secondary view (to the main chat).
	 */
	showBack?: boolean;
	onBack?: () => void;
	/** T16: scroll the timeline to its newest message (every width). */
	onScrollToNewest: () => void;
	/** Unread messages below the fold, badged on the scroll arrow. */
	unreadCount?: number;
	onOpenTools: () => void;
	/** Phone: the format box above the composer is open, the T-pen stays lit. */
	isToolsOpen?: boolean;
	/**
	 * Phone (Frank, 03.11.): five buttons with room between them. Emoji,
	 * mention, attachment and maximize move into the plus menu; `false` shows
	 * every button in the row.
	 */
	isMobile?: boolean;
	/** Which way the phone's plus menu opens. */
	menuDirection?: MenuDirection;
	/** Mic is hidden entirely when voice messages are disabled for this chat. */
	showMic: boolean;
	/**
	 * Why the mic cannot be used right now (e.g. while editing a message).
	 * The mic then stays visible, greyed out and focusable, and explains itself.
	 */
	micUnavailableReason?: string;
	isRecording: boolean;
	onMicClick: () => void;
	isEmojiOpen: boolean;
	onEmojiClick: () => void;
	onMentionClick: () => void;
	showAttachment: boolean;
	onAttachmentClick: () => void;
	isExpanded: boolean;
	onExpandToggle: () => void;
	translate: TFunction;
}

/**
 * Default (editor closed) action bar — Figma "Standard Tool…" strip:
 * [back (phone)] [scroll to newest] text-format toggle, mic*, emoji,
 * mention, add, maximize. The mic icon disappears automatically when audio
 * messages are disabled (Figma note on node 7104:34790). T16: the two
 * navigation arrows replaced the phone's separate navigator row; T23: the
 * scroll arrow is a real arrow-down glyph (Material `arrow_downward`), not
 * the chevron.
 */
export const DefaultActionBar = ({
	showBack = false,
	onBack,
	onScrollToNewest,
	unreadCount = 0,
	onOpenTools,
	isToolsOpen = false,
	isMobile = false,
	menuDirection = 'up',
	showMic,
	micUnavailableReason,
	isRecording,
	onMicClick,
	isEmojiOpen,
	onEmojiClick,
	onMentionClick,
	showAttachment,
	onAttachmentClick,
	isExpanded,
	onExpandToggle,
	translate
}: DefaultActionBarProps) => {
	const scrollLabel = translate('message.mobileNav.scrollToBottom');
	const unread = Math.max(0, Math.round(unreadCount));
	// Review v6 (T22): the bar scrolls sideways — fade the hidden edge and
	// let a mouse wheel travel along it.
	const barRef = useRef<HTMLDivElement | null>(null);
	useScrollableBar(barRef);
	const [isPlusMenuOpen, setIsPlusMenuOpen] = useState(false);
	const plusAnchorRef = useRef<HTMLSpanElement | null>(null);
	const emojiLabel = translate('message.submit.toolbar.emoji');
	const mentionLabel = translate('message.submit.toolbar.mention');
	const attachmentLabel = translate('message.submit.toolbar.attachment');
	const expandLabel = translate(
		isExpanded
			? 'message.submit.toolbar.minimize'
			: 'message.submit.toolbar.maximize'
	);
	const expandIcon = isExpanded ? (
		<CloseFullscreenIcon fontSize="inherit" />
	) : (
		<OpenInFullIcon fontSize="inherit" />
	);
	const plusItems: ToolbarMenuItem[] = [
		...(showAttachment
			? [
					{
						key: 'attachment',
						label: attachmentLabel,
						glyph: <AddIcon fontSize="inherit" />,
						onSelect: onAttachmentClick
					}
				]
			: []),
		{
			key: 'emoji',
			label: emojiLabel,
			glyph: <AddReactionOutlinedIcon fontSize="inherit" />,
			onSelect: onEmojiClick
		},
		{
			key: 'mention',
			label: mentionLabel,
			glyph: <AlternateEmailIcon fontSize="inherit" />,
			onSelect: onMentionClick
		},
		{
			key: 'expand',
			label: expandLabel,
			glyph: expandIcon,
			onSelect: onExpandToggle
		}
	];
	return (
		<div
			className="composerToolbar composerToolbar--default"
			ref={barRef}
			data-cy="composer-action-bar"
		>
			<div className="composerToolbar__group">
				{showBack && (
					<ToolbarButton
						label={translate('message.mobileNav.back')}
						onClick={onBack}
						className="composerToolbar__button--back"
						data-cy="composer-back"
					>
						<ArrowBackIcon fontSize="inherit" />
					</ToolbarButton>
				)}
				<ToolbarButton
					label={
						unread > 0 ? `${scrollLabel} – ${unread}` : scrollLabel
					}
					onClick={onScrollToNewest}
					className={clsx(
						'composerToolbar__button--scrollToNewest',
						unread > 0 &&
							'composerToolbar__button--scrollToNewest--unread'
					)}
					data-cy="composer-scroll-to-newest"
				>
					<ArrowDownwardIcon fontSize="inherit" />
					{unread > 0 && (
						<span
							className="composerToolbar__badge"
							aria-hidden="true"
						>
							{unread > 99 ? '99+' : unread}
						</span>
					)}
				</ToolbarButton>
			</div>
			<div className="composerToolbar__group">
				<ToolbarButton
					label={translate('message.submit.toolbar.openTools')}
					onClick={onOpenTools}
					selected={isToolsOpen}
					expanded={isMobile ? isToolsOpen : undefined}
				>
					<TextFormatIcon />
				</ToolbarButton>
				{showMic && (
					<ToolbarButton
						label={translate(
							'message.submit.toolbar.voiceRecording.label'
						)}
						title={translate(
							'message.submit.toolbar.voiceRecording.tooltip'
						)}
						unavailableReason={micUnavailableReason}
						onClick={onMicClick}
						selected={isRecording}
						className={clsx(
							isRecording && 'composerToolbar__button--recording'
						)}
					>
						<MicIcon fontSize="inherit" />
					</ToolbarButton>
				)}
				{isMobile ? (
					<span
						className="composerToolbar__menuAnchor"
						ref={plusAnchorRef}
					>
						<ToolbarButton
							label={translate('message.submit.toolbar.more')}
							onClick={() => setIsPlusMenuOpen((open) => !open)}
							selected={isPlusMenuOpen || isEmojiOpen}
							expanded={isPlusMenuOpen}
							data-emoji-picker-toggle=""
						>
							<AddIcon fontSize="inherit" />
						</ToolbarButton>
						{isPlusMenuOpen && (
							<ToolbarMenu
								items={plusItems}
								direction={menuDirection}
								onClose={() => setIsPlusMenuOpen(false)}
								ariaLabel={translate(
									'message.submit.toolbar.more'
								)}
								anchorEl={plusAnchorRef.current}
								overExpandedComposer={isExpanded}
							/>
						)}
					</span>
				) : (
					<>
						<ToolbarButton
							label={emojiLabel}
							onClick={onEmojiClick}
							selected={isEmojiOpen}
							expanded={isEmojiOpen}
							data-emoji-picker-toggle=""
						>
							<AddReactionOutlinedIcon fontSize="inherit" />
						</ToolbarButton>
						<ToolbarButton
							label={mentionLabel}
							onClick={onMentionClick}
						>
							<AlternateEmailIcon fontSize="inherit" />
						</ToolbarButton>
						{showAttachment && (
							<ToolbarButton
								label={attachmentLabel}
								onClick={onAttachmentClick}
							>
								<AddIcon fontSize="inherit" />
							</ToolbarButton>
						)}
						<ToolbarButton
							label={expandLabel}
							onClick={onExpandToggle}
						>
							{expandIcon}
						</ToolbarButton>
					</>
				)}
			</div>
		</div>
	);
};
