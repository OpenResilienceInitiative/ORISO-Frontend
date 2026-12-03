import * as React from 'react';
import { useTranslation } from 'react-i18next';
import { ReactComponent as StackVerticalIcon } from '../../resources/img/icons/stack-vertical.svg';
import { ReactComponent as DeliverySentIcon } from '../../resources/img/icons/delivery-sent.svg';
// Figma App.Oriso "Important notification": filled circle on the left
// (9895:31375), outlined on the right for my own notice (8606:42438).
import { ReactComponent as NoticeFilledIcon } from '../../resources/img/icons/notice_important_filled_400_48.svg';
import { ReactComponent as NoticeOutlineIcon } from '../../resources/img/icons/notice_important_outline_400_48.svg';
import './message.styles.scss';

export interface ChatSystemMessageCardProps {
	title: string;
	subtitle?: string;
	children?: React.ReactNode;
	timestamp?: string;
	onOpenMenu?: (event: React.MouseEvent<HTMLButtonElement>) => void;
	dataCy?: string;
	/** `data-testid` on the card root. */
	testId?: string;
	/**
	 * #2494 (Figma App.Oriso 8606:42438): a notice I triggered sits on my
	 * side, avatar right, like every message of mine. Default: someone else
	 * or the platform (Figma 9895:31375), avatar left.
	 */
	isMyMessage?: boolean;
	/**
	 * #2733: a card a person wrote (an appointment the counsellor set) wears
	 * that person's avatar instead of the platform's info icon. Without it
	 * the card is a platform notice.
	 */
	avatar?: React.ReactNode;
}

/**
 * Reuses the ordinary message anatomy for a system entry.
 *
 * The avatar is the system-notice info icon from `SystemMessage` (Storybook:
 * Chat/System messages/General notices) in the same 60px avatar frame as a
 * person, not the Carimat robot: this card is written by the platform (a call
 * started or ended, an appointment, a redaction removed), not by the chatbot
 * (#2237, checkpoint 4). Same component, so same glyph, size and colour.
 */
export const ChatSystemMessageCard = ({
	title,
	subtitle,
	children,
	timestamp,
	onOpenMenu,
	dataCy = 'chat-system-message',
	testId,
	isMyMessage = false,
	avatar: authorAvatar
}: ChatSystemMessageCardProps) => {
	const { t: translate } = useTranslation();
	const side = isMyMessage ? 'right' : 'left';

	const kebab = onOpenMenu ? (
		<button
			type="button"
			className={`messageItem__kebabButton messageItem__kebabButton--${side}`}
			aria-label={translate('message.menu.open', 'More options')}
			onClick={onOpenMenu}
		>
			<StackVerticalIcon className="messageItem__kebabIconDefault" />
		</button>
	) : (
		// Frank, 01.12.2026 (B): a notice without actions keeps the ⋮ in its
		// place but drawn as off — the disabled on-surface colour, marked
		// `aria-disabled`. Still no control: assistive tech skips it, and the
		// card offers no button that does nothing.
		<span
			className={`messageItem__kebabButton messageItem__kebabButton--${side} messageItem__kebabButton--static`}
			aria-hidden
			aria-disabled="true"
			data-testid="chat-system-message-menu-disabled"
		>
			<StackVerticalIcon className="messageItem__kebabIconDefault" />
		</span>
	);

	const avatar = authorAvatar ? (
		<div
			className="messageItem__avatar"
			data-testid="chat-system-message-author-avatar"
		>
			{authorAvatar}
		</div>
	) : (
		<div
			className="messageItem__avatar messageItem__avatar--system"
			data-testid="chat-system-message-avatar"
		>
			{isMyMessage ? (
				<NoticeOutlineIcon
					className="systemMessage__icon"
					title={translate('notifications.info')}
					aria-label={translate('notifications.info')}
				/>
			) : (
				<NoticeFilledIcon
					className="systemMessage__icon"
					title={translate('notifications.info')}
					aria-label={translate('notifications.info')}
				/>
			)}
		</div>
	);

	const sideColumn = (
		<div
			className={`messageItem__sideColumn messageItem__sideColumn--${side}`}
		>
			<div
				className={`messageItem__sideColumnGroup messageItem__sideColumnGroup--${side}`}
			>
				{isMyMessage ? (
					<>
						{kebab}
						{avatar}
					</>
				) : (
					<>
						{avatar}
						{kebab}
					</>
				)}
			</div>
		</div>
	);

	return (
		<div
			className={`messageItem messageItem--caseHandoverNotice${
				isMyMessage ? ' messageItem--right' : ''
			}`}
			data-cy={dataCy}
			data-testid={testId}
		>
			<div
				className={`messageItem__messageWrap messageItem__messageWrap--${side}`}
			>
				{/* First in the DOM on both sides: `--right` is row-reverse,
				   like an own message in MessageItemComponent. */}
				{sideColumn}
				<div className="messageItem__content">
					<div className="messageItem__header">
						<div className="messageItem__sendFailedHeaderText messageItem__systemNotificationHeaderText">
							<div className="messageItem__sendFailedTitle">
								{title}
							</div>
							{subtitle && (
								<div className="messageItem__sendFailedSubtitle">
									{subtitle}
								</div>
							)}
						</div>
					</div>
					<div
						className={`messageItem__message messageItem__message--systemNotification${
							isMyMessage
								? ' messageItem__message--myMessage'
								: ''
						}`}
					>
						{children}
						{timestamp && (
							<div className="messageItem__timeRail">
								<span className="messageItem__messageTime">
									{timestamp}
									<span
										className="messageItem__deliveryStatus messageItem__deliveryStatus--sent"
										role="img"
										aria-label={translate(
											'message.deliveryStatus.sent',
											'sent'
										)}
									>
										<DeliverySentIcon
											aria-hidden
											focusable="false"
										/>
									</span>
								</span>
							</div>
						)}
					</div>
				</div>
			</div>
		</div>
	);
};

export default ChatSystemMessageCard;
