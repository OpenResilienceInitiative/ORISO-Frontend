import * as React from 'react';
import './knockWaitDialog.styles.scss';
import {
	ReactNode,
	useCallback,
	useId,
	useLayoutEffect,
	useRef,
	useState
} from 'react';
import { useTranslation } from 'react-i18next';
import { CircularProgress, useMediaQuery } from '@mui/material';
import { Button, BUTTON_TYPES } from '../button/Button';
import ChatBubbleOutlineRoundedIcon from '@mui/icons-material/ChatBubbleOutlineRounded';
import EventBusyRoundedIcon from '@mui/icons-material/EventBusyRounded';
import CheckCircleRoundedIcon from '@mui/icons-material/CheckCircleRounded';
import { M3Dialog, M3DialogAction } from '../m3Dialog/M3Dialog';
import { GdprIcon } from '../../resources/img/icons';
import {
	CallDeviceCheck,
	CallDeviceCheckProps
} from '../waitingRoom/callEntry/CallDeviceCheck';
import {
	DeclineReply,
	declineReplyText
} from '../call/declineReply/declineReply';
import { KnockWaitPhase, KnockWaitVariant } from './knockWaitPhase';

/**
 * Mic and camera of the call variant; the caller owns the real stream. The
 * waiting room's shared device check (`CallDeviceCheck`).
 */
export type KnockWaitMedia = CallDeviceCheckProps;

export interface KnockWaitDialogProps {
	open?: boolean;
	/** `call`: a running call in the chat. `group`: the time-limited group chat. */
	variant: KnockWaitVariant;
	phase: KnockWaitPhase;
	/** Call variant only: preview and switches. Without it, none are shown. */
	media?: KnockWaitMedia;
	/** Group consent: the Beratungsstelle's sentence, already sanitized. */
	consentSentence?: ReactNode;
	/** Group consent: names the Beratungsstelle in the description. */
	agencyName?: string;
	/** Group variant: closing time, already formatted, e.g. "19:30". */
	openUntil?: string;
	/**
	 * Records the agreement; the caller then sends `consentAccepted`. A
	 * rejected promise keeps the consent step and says it was not saved.
	 */
	onAcceptConsent?: () => Promise<void> | void;
	/**
	 * "Nicht mehr warten" (and Escape while waiting): withdraws the knock;
	 * the caller closes the dialog. There is no "cancelled" screen.
	 */
	onCancel: () => void;
	/**
	 * "Erneut anklopfen" after a refusal. Without it there is no way to knock
	 * again from here (FE#1893: a knock needs the direct link, and this device
	 * may not have it), so the refusal offers only "Schließen".
	 */
	onKnockAgain?: () => void;
	onClose: () => void;
	/**
	 * `ready` only (#2016): "Jetzt beitreten". The caller closes the dialog
	 * first, so its preview lets go of the camera, then joins.
	 */
	onJoin?: () => void;
	/**
	 * `ready` only. `join` (default): the check right before the call.
	 * `check`: the circle pre-lobby's option, kept for the group's next call;
	 * the action says "Fertig".
	 */
	purpose?: 'join' | 'check';
	/**
	 * `ready`, and `waiting` with a call's check: the check could not run,
	 * ask the browser again.
	 */
	onRetry?: () => void;
	/**
	 * `ready` only (#2016, product owner 2026-11-03): the knock is out and
	 * this same window waits. The preview and switches stay; the main button
	 * says so with a spinner, "Nicht mehr warten" (`onCancel`) withdraws.
	 */
	knocking?: boolean;
	/** `ready` only: the join is being looked up, the main button waits. */
	joining?: boolean;
	/**
	 * Bottom sheet instead of a centred dialog. Defaults to phones (< 600px);
	 * stories may force either.
	 */
	sheet?: boolean;
	/**
	 * Call variant, `waiting` only (B14, Frank 8 Dec 2026): `waiting` offers
	 * "Nachricht hinterlassen" from the first second, as a quiet second way
	 * beside waiting. The host decides with `messageOffer` (`knockFallback`).
	 */
	messageOffer?: 'waiting' | null;
	/**
	 * Call variant, `declined` only: the counsellor blocked knocks until this
	 * time ("14:30"). The refusal says so and offers no knocking again.
	 */
	blockedUntil?: string;
	/**
	 * Call variant, `declined` only (FE#2584): the counsellor's ready-made
	 * reply, said instead of the general refusal.
	 */
	reply?: DeclineReply | null;
	/**
	 * Call variant (B14): "Nachricht hinterlassen". Given, a refusal offers
	 * it as the main button, and `messageOffer` offers it while waiting. The
	 * host withdraws a pending knock and opens the conversation's composer.
	 */
	onLeaveMessage?: () => void;
}

const HERO: Partial<Record<KnockWaitPhase, ReactNode>> = {
	consent: <GdprIcon />,
	admitted: <CheckCircleRoundedIcon />,
	/* Every pop-up carries its hero icon (Frank, 9 Dec 2026). */
	declined: <EventBusyRoundedIcon />
};

/**
 * The small dialog over the chat before a signed-in person enters a call.
 *
 * `ready` (#2016): the device check before joining from the call message,
 * and the circle pre-lobby's device option.
 *
 * The other phases: the "wait until you are let in" dialog (Frank,
 * 2026-10-21): a signed-in person clicks the call message, or opens a
 * time-limited self-help group chat that needs the lead's admission.
 *
 * Deliberately not a waiting room: no frame, no bar, no gate button. It is
 * the house `M3Dialog` with the call entry's own preview and switches, a
 * status line and one way out. In the group chat it asks the Beratungsstelle's
 * consent first when the account has none (same copy as `GroupConsentGate`).
 */
export const KnockWaitDialog = ({
	open = true,
	variant,
	phase,
	media,
	consentSentence,
	agencyName,
	openUntil,
	onAcceptConsent,
	onCancel,
	onKnockAgain,
	onClose,
	onJoin,
	purpose = 'join',
	onRetry,
	knocking = false,
	joining = false,
	sheet,
	messageOffer = null,
	onLeaveMessage,
	blockedUntil,
	reply = null
}: KnockWaitDialogProps) => {
	const { t, i18n } = useTranslation();
	const phone = useMediaQuery('(max-width: 599.95px)');
	const asSheet = sheet ?? phone;
	const [busy, setBusy] = useState(false);
	const [saveFailed, setSaveFailed] = useState(false);
	const [rejected, setRejected] = useState(false);
	const isCall = variant === 'call';
	const of = (call: string, group: string) => (isCall ? call : group);
	const surfaceId = useId();

	/* "Nicht mehr warten" goes away with the wait it ends. Focus that went
	   with it lands on "Jetzt beitreten", not on the page behind the dialog,
	   where Escape and Tab would do nothing until the focus trap noticed. */
	const wasKnocking = useRef(knocking);
	useLayoutEffect(() => {
		const ended = wasKnocking.current && !knocking;
		wasKnocking.current = knocking;
		if (!ended || phase !== 'ready') return;
		const active = document.activeElement;
		if (active && active !== document.body) return;
		document
			.getElementById(surfaceId)
			?.querySelector<HTMLButtonElement>('.m3Dialog__action--primary')
			?.focus();
	}, [knocking, phase, surfaceId]);

	const acceptConsent = useCallback(() => {
		if (busy || !onAcceptConsent) return;
		setBusy(true);
		setSaveFailed(false);
		setRejected(false);
		Promise.resolve()
			.then(onAcceptConsent)
			.catch(() => setSaveFailed(true))
			.finally(() => setBusy(false));
	}, [busy, onAcceptConsent]);

	/* While waiting, every way out (✕ is hidden, Escape, backdrop) stops the
	   knock, so nobody keeps waiting unseen. Once admitted there is none. */
	const handleClose = () => {
		if (phase === 'waiting' || (phase === 'ready' && knocking)) onCancel();
		else if (phase !== 'admitted') onClose();
	};

	const close: M3DialogAction = {
		label: t('app.close'),
		onClick: onClose,
		testId: 'knock-wait-close'
	};
	const knockAgain: M3DialogAction | null = onKnockAgain
		? {
				label: t('knockWait.knockAgain'),
				onClick: onKnockAgain,
				primary: true,
				call: 'answer',
				testId: 'knock-wait-again'
			}
		: null;

	/* B14: the way forward when nobody can talk now. Call variant only. */
	const leaveMessage: M3DialogAction | null =
		isCall && onLeaveMessage
			? {
					label: t('knockWait.leaveMessage'),
					onClick: onLeaveMessage,
					primary: true,
					testId: 'knock-wait-leave-message'
				}
			: null;
	/* B14 (Frank, 8 Dec 2026): one clear button instead of a sentence. */
	const leaveInstead =
		leaveMessage && messageOffer && onLeaveMessage ? (
			<Button
				item={{
					type: BUTTON_TYPES.SECONDARY,
					label: t('knockWait.leaveMessageInstead')
				}}
				className="knockWaitDialog__leave"
				customIcon={<ChatBubbleOutlineRoundedIcon aria-hidden />}
				buttonHandle={onLeaveMessage}
				testingAttribute="knock-wait-leave-message"
			>
				{t('knockWait.leaveMessageInstead')}
			</Button>
		) : null;

	let title: ReactNode;
	let description: ReactNode;
	let body: ReactNode = null;
	/* What the live region says: the knock's state and the host's answer. */
	let announcement = '';
	let actions: M3DialogAction[] = [];
	let replyText = '';

	switch (phase) {
		case 'ready':
			title = t('knockWait.ready.title');
			description =
				purpose === 'check'
					? t('knockWait.ready.descriptionCheck')
					: t('knockWait.ready.description');
			body = media ? <CallDeviceCheck {...media} /> : null;
			if (knocking) {
				announcement = t('knockWait.waiting.statusCall');
				/* "Beitreten" on a call message: the offer from the first
				   second, as on the link (FE#2904). */
				body = (
					<>
						{body}
						{leaveInstead}
					</>
				);
				actions = [
					{
						label: t('knockWait.waiting.cancel'),
						onClick: onCancel,
						call: 'hangup',
						testId: 'knock-wait-cancel'
					},
					{
						label: t('knockWait.ready.knocking'),
						onClick: () => undefined,
						primary: true,
						disabled: true,
						busy: true,
						testId: 'knock-wait-join'
					}
				];
				break;
			}
			actions = [
				...(media?.blocker && onRetry
					? [
							{
								label: t('knockWait.ready.retry'),
								onClick: onRetry,
								testId: 'knock-wait-retry'
							}
						]
					: []),
				...(onJoin
					? [
							{
								label:
									purpose === 'check'
										? t('knockWait.ready.done')
										: t('knockWait.ready.join'),
								onClick: onJoin,
								primary: true,
								disabled: joining,
								busy: joining,
								testId: 'knock-wait-join'
							}
						]
					: [])
			];
			break;
		case 'consent':
			title = t('groupChat.consent.headline');
			description = agencyName
				? t('groupChat.consent.descriptionNamed', {
						agency: agencyName
					})
				: t('groupChat.consent.description');
			body = (
				<>
					{consentSentence && (
						<p className="knockWaitDialog__sentence">
							{consentSentence}
						</p>
					)}
					{saveFailed && (
						<p className="knockWaitDialog__alert" role="alert">
							{t('groupChat.consent.saveFailed')}
						</p>
					)}
					{rejected && (
						<p className="knockWaitDialog__alert" role="alert">
							{t('groupChat.consent.rejected')}
						</p>
					)}
				</>
			);
			actions = [
				{
					label: t('groupChat.consent.reject'),
					onClick: () => setRejected(true),
					disabled: busy,
					testId: 'knock-wait-consent-reject'
				},
				{
					label: t('groupChat.consent.accept'),
					onClick: acceptConsent,
					primary: true,
					disabled: busy || !consentSentence || !onAcceptConsent,
					testId: 'knock-wait-consent-accept'
				}
			];
			break;
		case 'waiting':
			title = t('knockWait.waiting.title');
			/* A call says no more than the status line: people know their
			   camera and microphone (Frank, 8 Dec 2026). */
			description = isCall
				? undefined
				: t('knockWait.waiting.descriptionGroup');
			announcement = of(
				t('knockWait.waiting.statusCall'),
				t('knockWait.waiting.statusGroup')
			);
			body = (
				<>
					{isCall && media && <CallDeviceCheck {...media} />}
					<Status text={announcement} />
					{leaveInstead}
					{!isCall && openUntil && (
						<p className="knockWaitDialog__quiet">
							{t('knockWait.waiting.openUntil', {
								time: openUntil
							})}
						</p>
					)}
				</>
			);
			actions = [
				...(isCall && media?.blocker && onRetry
					? [
							{
								label: t('knockWait.ready.retry'),
								onClick: onRetry,
								testId: 'knock-wait-retry'
							}
						]
					: []),
				{
					label: t('knockWait.waiting.cancel'),
					onClick: onCancel,
					call: 'hangup',
					testId: 'knock-wait-cancel'
				}
			];
			break;
		case 'admitted':
			title = t('knockWait.admitted.title');
			announcement = of(
				t('knockWait.admitted.statusCall'),
				t('knockWait.admitted.statusGroup')
			);
			body = <Status text={announcement} />;
			break;
		case 'declined':
			title = t('knockWait.declined.title');
			replyText =
				isCall && reply
					? declineReplyText(t, i18n?.language, reply)
					: '';
			if (blockedUntil) {
				/* B14: blocked for a while — no knocking again. The message is
				   the one way left where it is offered; a guest who may not
				   keep the account still learns until when (CodeRabbit). */
				title = t('knockWait.blocked.title', { time: blockedUntil });
				announcement = t('knockWait.blocked.title', {
					time: blockedUntil
				});
				if (leaveMessage) {
					description = announcement =
						replyText || t('knockWait.blocked.description');
					actions = [leaveMessage];
				} else {
					if (replyText) description = announcement = replyText;
					actions = [{ ...close, primary: true }];
				}
				break;
			}
			if (leaveMessage) {
				/* B14: the message is the way forward; closing and knocking
				   again stay possible. */
				description = announcement =
					replyText || t('knockWait.declined.descriptionCallMessage');
				/* The ✕ closes (Frank, 9 Dec 2026): two decisions, in one
				   row on a desktop, stacked on a phone. */
				actions = knockAgain
					? [{ ...knockAgain, primary: false }, leaveMessage]
					: [leaveMessage];
				break;
			}
			description = announcement =
				replyText ||
				of(
					t('knockWait.declined.descriptionCall'),
					t('knockWait.declined.descriptionGroup')
				);
			actions = knockAgain
				? [close, knockAgain]
				: [{ ...close, primary: true }];
			break;
	}

	return (
		<M3Dialog
			open={open}
			onClose={handleClose}
			/* While a knock is out the ✕ would withdraw it, not "close": no ✕
			   then (Escape and "Nicht mehr warten" still withdraw). */
			closable={
				phase !== 'waiting' &&
				phase !== 'admitted' &&
				!(phase === 'ready' && knocking)
			}
			closeLabel={t('app.close')}
			width={480}
			icon={HERO[phase]}
			title={title}
			description={description}
			actions={actions}
			footerContent={
				/* One live region for the dialog's whole life, so a screen
				   reader hears every change, the host's answer included. It sits
				   in the footer, which every phase renders, not in the body:
				   an empty body would still be a tab stop. */
				<p
					className="sr-only"
					role="status"
					aria-live="polite"
					data-testid="knock-wait-live"
				>
					{announcement}
				</p>
			}
			showDivider={false}
			/* The house bottom sheet on phones: grab handle, pull down to
			   close (Frank, 8 Dec 2026). Closing while waiting withdraws. */
			bottomSheet={asSheet}
			className="knockWaitDialog"
			id={surfaceId}
			data-testid="knock-wait-dialog"
		>
			{body}
		</M3Dialog>
	);
};

/** The visible line of what is happening; the live region announces it. */
const Status = ({ text }: { text: string }) => (
	<p
		className="knockWaitDialog__status"
		aria-hidden="true"
		data-testid="knock-wait-status"
	>
		<CircularProgress size={16} thickness={5} color="inherit" aria-hidden />
		<span>{text}</span>
	</p>
);
