import { ReactComponent as CaseHandoverTopicIcon } from '../../resources/img/icons/case-handover/case-handover.svg';
import { useAssistantIdentity } from '../carimat/AssistantIdentity';
import {
	SurveillanceConsentIcon,
	ProtectedAccessIcon,
	UserConsentIcon,
	WhenUsefulIcon
} from '../../resources/img/icons';
import {
	isPendingCaseHandoverStatus,
	isWithdrawnAccessRequest
} from '../../api/apiCaseHandover';
import * as React from 'react';
import { useTranslation } from 'react-i18next';
import clsx from 'clsx';
import { ReactComponent as CaseAcceptedIcon } from '../../resources/img/icons/case-handover/case-accepted.svg';
import { ReactComponent as StackVerticalIcon } from '../../resources/img/icons/stack-vertical.svg';
import { ReactComponent as DeliverySentIcon } from '../../resources/img/icons/delivery-sent.svg';
import { ReactComponent as CheckIcon } from '../../resources/img/icons/check.svg';
import { ReactComponent as CloseIcon } from '../../resources/img/icons/close.svg';
import { ButtonGroup } from '../buttonGroup/ButtonGroup';
import {
	CarimatMessageFrame,
	CarimatMessageBubble
} from '../carimat/CarimatMessageFrame';
import { M3Dialog } from '../m3Dialog/M3Dialog';
import { ChatSystemMessageCard } from '../message/ChatSystemMessageCard';
import { Switch } from '../Switch';
import { CaseHandoverAlwaysAskConfirmDialog } from './CaseHandoverAlwaysAskConfirmDialog';
import '../message/message.styles.scss';
import './caseHandoverClientCards.styles';

/**
 * Client-facing case-handover surfaces (Figma "App.Oriso" node 8498-32373,
 * "Chat Room Desktop"):
 *
 * - CaseHandoverAcceptedCard — "Your inquiry has been accepted by a
 *   consultant." with the View-conversation action (desktop + mobile).
 * - CaseHandoverSystemMessageCard — an ordinary Carimat system message in the
 *   chat stream: bot avatar and kebab on the left, bold title with a quiet
 *   qualifier beside it, and the payload inside the standard grey incoming
 *   bubble. It is deliberately NOT a standalone card — a handover notice is a
 *   message like any other, so it reuses `.messageItem*` markup, spacing and
 *   tokens rather than inventing a second chat surface. See ORISO-Frontend#491.
 */

const IconOpenConversation = () => (
	<svg width="20" height="20" viewBox="0 0 24 24" fill="none" aria-hidden>
		<path
			d="M4 20V15H6V16.6L9.6 13L11 14.4L7.4 18H9V20H4ZM15 20V18H16.6L13 14.4L14.4 13L18 16.6V15H20V20H15ZM9 11L5.4 7.4V9H3.4V4H8.4V6H6.8L10.4 9.6L9 11ZM14.4 11L13 9.6L16.6 6H15V4H20V9H18V7.4L14.4 11Z"
			fill="currentColor"
		/>
	</svg>
);

interface CaseHandoverAcceptedCardProps {
	/** Counsellor display name for the body copy. */
	advisorName?: string;
	organisationName?: string;
	onViewConversation: () => void;
	/** Compact layout (mobile card, Screen 01 right variant). */
	compact?: boolean;
}

export const CaseHandoverAcceptedCard = ({
	advisorName,
	organisationName,
	onViewConversation,
	compact = false
}: CaseHandoverAcceptedCardProps) => {
	const { t: translate } = useTranslation();
	return (
		<div
			className={clsx(
				'caseHandoverAccepted',
				compact && 'caseHandoverAccepted--compact'
			)}
			data-cy="case-handover-accepted-card"
		>
			<div className="caseHandoverAccepted__hero">
				<CaseAcceptedIcon
					className="caseHandoverAccepted__icon"
					aria-hidden
				/>
				<h2 className="caseHandoverAccepted__title">
					{translate('caseHandover.accepted.title')}
				</h2>
			</div>
			<p className="caseHandoverAccepted__copy">
				{translate('caseHandover.accepted.copy', {
					advisor:
						advisorName ||
						translate('caseHandover.accepted.advisorFallback'),
					organisation:
						organisationName ||
						translate('caseHandover.accepted.organisationFallback')
				})}
			</p>
			<div className="caseHandoverAccepted__actions">
				<button
					type="button"
					className="caseHandoverAccepted__cta"
					onClick={onViewConversation}
					data-cy="case-handover-accepted-view-conversation"
				>
					<IconOpenConversation />
					{translate('caseHandover.accepted.cta')}
				</button>
			</div>
		</div>
	);
};

interface CaseHandoverSystemMessageBodyProps {
	/** Reason label ("Selected reason: …"). */
	reasonLabel?: string;
	explanation?: string;
	children?: React.ReactNode;
}

/**
 * Bubble payload only. `MessageItemComponent` already renders the avatar,
 * the two-line header and the grey bubble for every system notification, so
 * inside the chat stream only this part is needed — nesting a second card in
 * there is what produced the rejected "card inside a bubble" look.
 */
export const CaseHandoverSystemMessageBody = ({
	reasonLabel,
	explanation,
	children
}: CaseHandoverSystemMessageBodyProps) => {
	const { t: translate } = useTranslation();

	if (!reasonLabel && !explanation && !children) {
		return null;
	}

	return (
		<div
			className="caseHandoverMessage__body"
			data-cy="case-handover-system-message-body"
		>
			{reasonLabel && (
				<p className="caseHandoverMessage__reason">
					{translate('caseHandover.systemMessage.selectedReason', {
						reason: reasonLabel
					})}
				</p>
			)}
			{explanation && (
				<p className="caseHandoverMessage__explanation">
					{translate('caseHandover.systemMessage.explanation', {
						explanation
					})}
				</p>
			)}
			{children}
		</div>
	);
};

interface CaseHandoverSystemMessageCardProps {
	title: string;
	/** Quiet qualifier under the title, e.g. "You don't need to take any action". */
	subtitle?: string;
	children?: React.ReactNode;
	/** Reason label ("Selected reason: …"). */
	reasonLabel?: string;
	explanation?: string;
	timestamp?: string;
	/** Opens the message action menu; the kebab is decorative without it. */
	onOpenMenu?: () => void;
	topic?: React.ReactNode;
	topicIcon?: React.ReactNode;
	className?: string;
	testingAttribute?: string;
}

/**
 * Stand-alone Carimat system message for surfaces that render outside the
 * message list (e.g. the inline consent prompt in `SessionStream`). Same
 * markup an incoming message uses, so it lines up with the stream around it.
 */
export const CaseHandoverSystemMessageCard = ({
	title,
	subtitle,
	children,
	reasonLabel,
	explanation,
	timestamp,
	onOpenMenu,
	topic,
	topicIcon,
	className,
	testingAttribute
}: CaseHandoverSystemMessageCardProps) => {
	const { t: translate } = useTranslation();
	return (
		<CarimatMessageFrame
			authorName={title}
			subtitle={subtitle}
			className={className}
			data-testid={testingAttribute}
			data-cy="case-handover-system-message"
			menu={
				onOpenMenu ? (
					<button
						type="button"
						className="messageItem__kebabButton messageItem__kebabButton--left"
						aria-label={translate('message.menu.open')}
						onClick={onOpenMenu}
					>
						<StackVerticalIcon aria-hidden />
					</button>
				) : undefined
			}
		>
			<CarimatMessageBubble
				topic={topic}
				topicIcon={topicIcon}
				footer={
					timestamp ? (
						<div className="messageItem__timeRail">
							<span className="messageItem__messageTime">
								{timestamp}
								<span
									className="messageItem__deliveryStatus messageItem__deliveryStatus--sent"
									role="img"
									aria-label={translate(
										'message.deliveryStatus.sent'
									)}
								>
									<DeliverySentIcon
										aria-hidden
										focusable="false"
									/>
								</span>
							</span>
						</div>
					) : undefined
				}
			>
				<CaseHandoverSystemMessageBody
					reasonLabel={reasonLabel}
					explanation={explanation}
				>
					{children}
				</CaseHandoverSystemMessageBody>
			</CarimatMessageBubble>
		</CarimatMessageFrame>
	);
};

interface CaseHandoverConsentCardProps {
	/** Reuses this system-message surface before access (OPT_IN) or after access starts (OPT_OUT). */
	mode?: 'OPT_IN' | 'OPT_OUT' | 'NONE';
	/** Server-confirmed terminal outcome, never an optimistic client decision. */
	status?: string;
	auditOutcome?: string;
	onSetupNotifications?: () => void;
	futurePreference?: React.ReactNode;
	futurePreferenceInDialog?: React.ReactNode;
	isSubmitting?: boolean;
	error?: string;
	onApprove: () => void;
	onDecline: () => void;
	/**
	 * Optional time for the bubble's bottom-right rail (Figma 9564-86125).
	 * `SessionStream` has no timestamp for a still-pending consent request, so
	 * it omits it — and the card renders no rail at all rather than a lone
	 * delivery tick in an empty one.
	 */
	timestamp?: string;
	/**
	 * Which request this card decides. A confirmation belongs to the request
	 * it was opened for; when a newer request takes the card, it closes
	 * instead of declining the newer one (Codex on #2708).
	 */
	requestId?: string;
	/**
	 * Current state of the OPT_OUT consent switch. Pass it to let the caller own
	 * the truth (e.g. after the server confirmed the decision); omit it and the
	 * card tracks the client's own choice, starting from granted — the opt-out
	 * default. Either way the switch must follow the click, never snap back.
	 */
	consentGranted?: boolean;
	/**
	 * FE#2494 *4 (Frank, 30.11.2026): a Teamberatung colleague asks to take
	 * the case over: "Neue:r Berater:in möchte Ihren Fall übernehmen".
	 */
	takeover?: boolean;
	/**
	 * OPT_OUT: saves the standing rule "ask before every access". When given,
	 * the objection popup offers it as an unticked option and calls this only
	 * when it was ticked and the objection confirmed (product owner, 2 Dec
	 * 2026). Omit it when there is no rule to save.
	 */
	onAlwaysAskInFuture?: () => void;
}

/** Client-side continuation for a handover request that requires explicit consent. */
export const CaseHandoverConsentCard = ({
	mode = 'OPT_IN',
	isSubmitting = false,
	error,
	onApprove,
	onDecline,
	timestamp,
	consentGranted,
	requestId,
	status,
	auditOutcome,
	futurePreference,
	futurePreferenceInDialog,
	onSetupNotifications,
	takeover = false,
	onAlwaysAskInFuture
}: CaseHandoverConsentCardProps) => {
	const { t: translate } = useTranslation();
	const isOptOut = mode === 'OPT_OUT';
	const isInformational = mode === 'NONE';
	const isResolved = !!status && !isPendingCaseHandoverStatus(status);
	const [infoOpen, setInfoOpen] = React.useState(false);
	/*
	 * `Switch` is fully controlled — its `<input>` renders whatever `checked`
	 * says, so a hard-coded `checked` made every toggle snap straight back and
	 * the client could never see their withdrawal take effect (ORISO-Frontend#1329).
	 * Standard controlled/uncontrolled pattern: the prop wins when given.
	 */
	const isConsentControlled = consentGranted !== undefined;
	const [ownConsentGranted, setOwnConsentGranted] = React.useState(true);
	const isConsentGranted = isConsentControlled
		? consentGranted
		: ownConsentGranted;

	const applyConsentChange = (checked: boolean) => {
		if (!isConsentControlled) {
			setOwnConsentGranted(checked);
		}
		if (checked) {
			onApprove();
		} else {
			onDecline();
		}
	};
	/* Switching the opt-out off asks first (product owner, 2 Dec 2026); the
	   switch stays on until the advice seeker confirms. The question is tied
	   to the request it was asked for. */
	const [confirmingOffFor, setConfirmingOffFor] = React.useState<
		{ requestId?: string } | undefined
	>(undefined);
	const confirmingOff =
		!!confirmingOffFor && confirmingOffFor.requestId === requestId;
	const handleConsentChange = (checked: boolean) => {
		if (checked) {
			applyConsentChange(true);
		} else {
			setConfirmingOffFor({ requestId });
		}
	};
	const messageTitle = isInformational
		? translate('caseHandover.consent.info.noticeTitle')
		: isOptOut
			? translate('caseHandover.consent.optOut.title')
			: takeover
				? translate('caseHandover.consent.takeover.title')
				: translate('caseHandover.consent.title');
	const messageCopy = isInformational
		? translate('caseHandover.consent.info.noticeCopy')
		: isOptOut
			? translate('caseHandover.consent.optOut.prompt')
			: takeover
				? translate('caseHandover.consent.takeover.copy')
				: translate('caseHandover.consent.copy');

	const assistant = useAssistantIdentity();
	const messageBody = (
		<>
			<div className="caseHandoverMessage__intro">
				<p className="caseHandoverMessage__introCopy">{messageCopy}</p>
			</div>
			{isResolved ? (
				<p role="status">
					{translate(
						auditOutcome === 'CLIENT_OPTOUT_DECLINED_AFTER_TAKEOVER'
							? 'caseHandover.consent.info.takeoverContinues'
							: status === 'GRANTED'
								? 'caseHandover.consent.info.granted'
								: isWithdrawnAccessRequest({
											status,
											auditOutcome
									  })
									? 'caseHandover.consent.info.requestWithdrawn'
									: 'caseHandover.consent.info.closed'
					)}
				</p>
			) : isInformational ? null : isOptOut ? (
				<>
					<div className="caseHandoverMessage__optOutSwitch">
						<span>
							{translate(
								'caseHandover.consent.optOut.switchLabel'
							)}
						</span>
						<Switch
							checked={isConsentGranted}
							disabled={isSubmitting}
							aria-label={translate(
								'caseHandover.consent.optOut.switchLabel'
							)}
							onChange={handleConsentChange}
						/>
					</div>
				</>
			) : (
				<>
					{/*
					 * The pair is the shared design-system button group (Figma
					 * 9596-35524), not two loose controls. Wide messages use the
					 * primary/secondary event colours; narrow messages keep the same
					 * controls and switch them to the stacked outline presentation.
					 *
					 * `ButtonGroup` puts the native `disabled` attribute on each
					 * item, so while the decision is in flight both controls really
					 * do leave the tab order instead of only looking greyed out.
					 */}
					<ButtonGroup
						className="caseHandoverMessage__actions"
						alignment="horizontal-flex"
						ariaLabel={messageTitle}
						testingAttribute="case-handover-consent-actions"
						items={[
							{
								id: 'caseHandoverConsentApprove',
								label: translate(
									takeover
										? 'caseHandover.consent.takeover.approve'
										: 'caseHandover.consent.approve'
								),
								variant: 'primary',
								icon: <CheckIcon />,
								disabled: isSubmitting,
								onClick: onApprove,
								testingAttribute:
									'case-handover-consent-approve'
							},
							{
								id: 'caseHandoverConsentDecline',
								label: translate(
									takeover
										? 'caseHandover.consent.takeover.decline'
										: 'caseHandover.consent.decline'
								),
								variant: 'tonal',
								icon: <CloseIcon />,
								disabled: isSubmitting,
								onClick: onDecline,
								testingAttribute:
									'case-handover-consent-decline'
							}
						]}
					/>
				</>
			)}
			{/* Opt-out: one switch only; the standing rule is offered in
				    the objection popup (product owner, 2 Dec 2026). */}
			{!isOptOut && futurePreference}
			<button
				type="button"
				className="caseHandoverMessage__more"
				onClick={() => setInfoOpen(true)}
				aria-haspopup="dialog"
			>
				{translate('caseHandover.consent.info.more')}
			</button>
			{error && (
				<p className="caseHandoverMessage__error" role="alert">
					{error}
				</p>
			)}
		</>
	);
	return (
		<>
			{isOptOut ? (
				/* A platform notice, not the chatbot (AGENTS.md "Notices in a
				   chat"; product owner, 2 Dec 2026): the round-info-icon card,
				   title = what happened, the payload in the bubble. */
				<ChatSystemMessageCard
					title={messageTitle}
					timestamp={timestamp}
					testId="case-handover-inline-consent"
				>
					<CaseHandoverSystemMessageBody>
						{messageBody}
					</CaseHandoverSystemMessageBody>
				</ChatSystemMessageCard>
			) : (
				<CaseHandoverSystemMessageCard
					topic={messageTitle}
					topicIcon={
						<CaseHandoverTopicIcon aria-hidden focusable="false" />
					}
					className="caseHandoverInlineConsent caseHandoverInlineConsent--choice"
					testingAttribute="case-handover-inline-consent"
					title={assistant.name}
					subtitle={translate('caseHandover.consent.senderRole')}
					timestamp={timestamp}
				>
					{messageBody}
				</CaseHandoverSystemMessageCard>
			)}
			<CaseHandoverInfoDialog
				open={infoOpen}
				mode={mode}
				takeover={takeover}
				onClose={() => setInfoOpen(false)}
				onSetupNotifications={onSetupNotifications}
			>
				{futurePreferenceInDialog}
				{error && <p role="alert">{error}</p>}
			</CaseHandoverInfoDialog>
			{isOptOut && (
				<CaseHandoverAlwaysAskConfirmDialog
					scope="thisRequest"
					// A request settled meanwhile needs no decision (no false error).
					open={confirmingOff && !isResolved}
					offerAlwaysAsk={!!onAlwaysAskInFuture}
					onCancel={() => setConfirmingOffFor(undefined)}
					onConfirm={({ alwaysAsk }) => {
						setConfirmingOffFor(undefined);
						if (confirmingOff && !isResolved) {
							applyConsentChange(false);
							if (alwaysAsk) onAlwaysAskInFuture?.();
						}
					}}
				/>
			)}
		</>
	);
};

/** Shared optional explanation; children supply only still-applicable request controls. */
export const CaseHandoverInfoDialog = ({
	open,
	mode,
	takeover = false,
	onClose,
	onSetupNotifications,
	children
}: {
	open: boolean;
	/** Omit when no individual request is meant (acceptance notice). */
	mode?: 'OPT_IN' | 'OPT_OUT' | 'NONE';
	takeover?: boolean;
	onClose: () => void;
	onSetupNotifications?: () => void;
	children?: React.ReactNode;
}) => {
	const { t: translate } = useTranslation();
	return (
		<M3Dialog
			open={open}
			className="caseHandoverConsentInfo"
			onClose={onClose}
			closeLabel={translate('app.close')}
			title={translate('caseHandover.consent.info.title')}
			description={translate('caseHandover.consent.info.description')}
			icon={<SurveillanceConsentIcon aria-hidden focusable="false" />}
			width={880}
			actions={[
				{
					label: translate('app.close'),
					onClick: onClose
				},
				...(onSetupNotifications
					? [
							{
								label: translate(
									'caseHandover.consent.info.notificationsAction'
								),
								primary: false,
								onClick: () => {
									onClose();
									onSetupNotifications();
								}
							}
						]
					: [])
			]}
		>
			<div className="caseHandoverConsentInfo__sections">
				<section>
					<WhenUsefulIcon aria-hidden focusable="false" />
					<h3>{translate('caseHandover.consent.info.needTitle')}</h3>
					<p>{translate('caseHandover.consent.info.needCopy')}</p>
				</section>
				{mode && (
					<section>
						<UserConsentIcon aria-hidden focusable="false" />
						<h3>
							{translate('caseHandover.consent.info.choiceTitle')}
						</h3>
						<p>
							{translate(
								takeover
									? 'caseHandover.consent.info.takeover'
									: `caseHandover.consent.info.${mode}`
							)}
						</p>
					</section>
				)}
				<section>
					<ProtectedAccessIcon aria-hidden focusable="false" />
					<h3>
						{translate('caseHandover.consent.info.accessTitle')}
					</h3>
					<p>{translate('caseHandover.consent.info.accessCopy')}</p>
				</section>
			</div>
			{children}
			{mode === 'OPT_IN' && onSetupNotifications && (
				<p className="caseHandoverConsentInfo__recommendation">
					{translate('caseHandover.consent.info.notificationsCopy')}
				</p>
			)}
		</M3Dialog>
	);
};
