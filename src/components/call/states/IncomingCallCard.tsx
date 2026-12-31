import * as React from 'react';
import { useTranslation } from 'react-i18next';
import { UserAvatar } from '../../message/UserAvatar';
import type { CallParty } from '../callParty';
import { ReactComponent as VideoIcon } from '../../../resources/img/icons/modality-video.svg';
import { ReactComponent as AudioIcon } from '../../../resources/img/icons/modality-audio.svg';
import LockIcon from '@mui/icons-material/Lock';
import PersonIcon from '@mui/icons-material/Person';
import { CallSurfaceLayer } from './CallSurfaceLayer';
import { CallFab } from '../callFab/CallFab';
import { useRegisterFloatingSurface } from '../../floatingSurfaces/floatingSurfaces';
import { DeclineReplyPicker } from '../declineReply/DeclineReplyPicker';
import type { DeclineReply } from '../declineReply/declineReply';
import './callStates.scss';

export interface OngoingCall {
	/** The other person's name, or the group's; empty when unknown. */
	name: string;
	/** One avatar for a one-to-one call, several (stacked) for a group. */
	avatars: CallParty['avatar'][];
}

export interface IncomingCallCardProps {
	/** From `callPartyOf`; `null` when the caller is not a party we can name. */
	caller: CallParty | null;
	/**
	 * The caller's own name from the call room (`callerNameOf`), for a caller
	 * that is not a party of the conversation. Read only when `caller` is
	 * `null`; without it the card says "Jemand ruft an…".
	 */
	callerName?: string;
	isVideo: boolean;
	/**
	 * The call already running. Answering ends it, and the card says so — and
	 * shows whom it ends for, struck through — before anybody presses anything.
	 */
	ongoingCall?: OngoingCall | null;
	onAnswer: () => void;
	/** With `quickReplies`, the reply chosen there, if any. */
	onDecline: (reply?: DeclineReply) => void;
	/** FE#2584: offer ready-made replies to the caller. Counsellors only. */
	quickReplies?: boolean;
	/**
	 * Draw the card where it is mounted instead of in the body-level call
	 * layer, and leave the floating-surface registry alone: the practice
	 * preview shows it inside a phone frame (P0 Übungen), where it must not
	 * move the real app's snackbars.
	 */
	inline?: boolean;
}

/**
 * The incoming call, in the call stage's own language (FE#1904): the caller
 * drawn by the stage's identity rules, the modality and the encryption as one
 * quiet line, and the two decisions as the call's own round buttons.
 *
 * A dialog for assistive technology, but not a modal one: the app behind it
 * stays usable, which is why there is no backdrop.
 */
export const IncomingCallCard: React.FC<IncomingCallCardProps> = ({
	caller,
	callerName,
	isVideo,
	ongoingCall,
	onAnswer,
	onDecline,
	quickReplies = false,
	inline = false
}) => {
	const { t } = useTranslation();
	useRegisterFloatingSurface('call-incoming', !inline);
	const Layer = inline ? React.Fragment : CallSurfaceLayer;
	const [replyOpen, setReplyOpen] = React.useState(false);
	const [reply, setReply] = React.useState<DeclineReply | null>(null);
	const titleId = React.useId();
	const metaId = React.useId();
	const modality = isVideo ? t('calls.videoCall') : t('calls.audioCall');
	const ModalityIcon = isVideo ? VideoIcon : AudioIcon;
	const declineLabel = reply
		? t('calls.declineReply.declineAndSend')
		: t('calls.decline');

	return (
		<Layer>
			<section
				className="incoming-call-card"
				role="alertdialog"
				aria-labelledby={titleId}
				aria-describedby={metaId}
				data-busy={ongoingCall ? 'true' : undefined}
			>
				<div className="incoming-call-card__ring" aria-hidden="true">
					<span className="incoming-call-card__pulse" />
					<span className="incoming-call-card__pulse incoming-call-card__pulse--late" />
					{caller ? (
						<UserAvatar {...caller.avatar} size={88} />
					) : (
						<span className="incoming-call-card__unknown">
							<PersonIcon />
						</span>
					)}
				</div>

				<h2 id={titleId} className="incoming-call-card__name">
					{caller
						? caller.name
						: callerName
							? t('calls.group.incomingFrom', {
									name: callerName
								})
							: t('calls.group.incomingDescription')}
				</h2>
				<p id={metaId} className="incoming-call-card__meta">
					<ModalityIcon aria-hidden="true" />
					<span>{modality}</span>
					<span aria-hidden="true">·</span>
					<LockIcon aria-hidden="true" />
					<span>{t('calls.states.encrypted')}</span>
				</p>

				{ongoingCall && (
					<div className="incoming-call-card__busy">
						{ongoingCall.avatars.length > 0 && (
							<span
								className="incoming-call-card__ending"
								aria-hidden="true"
							>
								{ongoingCall.avatars
									.slice(0, 3)
									.map((avatar) => (
										<UserAvatar
											key={avatar.userId}
											{...avatar}
											size={32}
										/>
									))}
							</span>
						)}
						<p>
							{ongoingCall.name
								? t('calls.states.endsCurrent', {
										name: ongoingCall.name
									})
								: t('calls.states.endsCurrentUnnamed')}
						</p>
					</div>
				)}

				{quickReplies && (
					<div className="incoming-call-card__reply">
						<button
							type="button"
							className="incoming-call-card__reply-toggle"
							aria-expanded={replyOpen}
							onClick={() => {
								setReply(null);
								setReplyOpen(!replyOpen);
							}}
							data-testid="incoming-call-quick-reply"
						>
							{t('calls.declineReply.label')}
						</button>
						{replyOpen && (
							<DeclineReplyPicker
								value={reply}
								onChange={setReply}
							/>
						)}
					</div>
				)}

				<div className="incoming-call-card__actions">
					<div className="call-action">
						<CallFab
							kind="hangup"
							size="large"
							onClick={() =>
								reply ? onDecline(reply) : onDecline()
							}
							label={declineLabel}
						/>
						<span className="call-action__label" aria-hidden="true">
							{declineLabel}
						</span>
					</div>
					<div className="call-action">
						<CallFab
							kind="answer"
							size="large"
							onClick={onAnswer}
							label={
								ongoingCall
									? t('calls.states.answerAndEnd')
									: t('calls.answer')
							}
							icon={
								isVideo ? (
									<VideoIcon
										aria-hidden="true"
										focusable="false"
									/>
								) : undefined
							}
						/>
						<span className="call-action__label" aria-hidden="true">
							{ongoingCall
								? t('calls.states.answerAndEnd')
								: t('calls.answer')}
						</span>
					</div>
				</div>
			</section>
		</Layer>
	);
};
