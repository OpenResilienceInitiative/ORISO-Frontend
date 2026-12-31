import * as React from 'react';
import { useCallback, useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Box, Button, Typography } from '@mui/material';
import { EntryRoomShell } from '../../anonymousChat/entryRoom/EntryRoomShell';
import { WaitingRoomBar } from '../WaitingRoomBar';
import { HandoverGateButton } from '../../app/registrationLoader/HandoverGateButton';
import {
	DeclineReply,
	declineReplyText
} from '../../call/declineReply/declineReply';
import { CallFab } from '../../call/callFab/CallFab';
import { ClosingFocal } from '../../transition/closing/closingFocal';
import { ClosingSwapResult } from '../../transition/closing/playClosingAnimation';
import { allPasswordCriteriaPass } from '../../registration/accountData/passwordRules';
import { generatePassword } from '../../../utils/pseudonymGenerator';
import { useUsernameAvailability } from '../../registration/accountData/useUsernameAvailability';
import { getUsernameFeedback } from '../../registration/accountData/usernameFeedback';
import { REGISTRATION_DATA_VALIDATION } from '../../registration/registrationDataValidation';
import {
	registrationMd3,
	registrationScreenIntroSx
} from '../../registration/registrationDesign/registrationDesign';
import { CallEntryIdentity, SuggestTarget } from './CallEntryIdentity';
import { isDirectLinkPostcodeMissing } from '../../directLinkEntry/directLinkPostcode';
import {
	useWaitingRoomConsent,
	WaitingRoomConsentPanel
} from '../WaitingRoomConsent';
import { useConsentSentences } from '../useConsentSentences';
import {
	isRegistrationUsernameOf,
	toRegistrationUsername
} from '../../registration/accountData/registrationUsername';
import { type Pseudonym } from '../../../utils/pseudonymGenerator';
import { newAskerIdentity } from '../../../utils/askerSetPicture';
import { CallNotice, canRetryDeviceCheck } from './CallNotice';
import { DeviceSwitcher } from './DeviceSwitcher';
import { SpeakerTest, SpeakerTestState } from './SpeakerTest';
import { FIRST_SEGMENT_LEVEL } from './MicLevelMeter';
import { VideoCheck } from './VideoCheck';
import { VoiceCheck } from './VoiceCheck';
import { useCallEntryCopy } from './callEntryCopy';
import {
	CallDeviceControls,
	CallDeviceKind,
	CallDevices,
	CallDeviceSelection,
	CallEntryBlocker,
	CallModality
} from './callEntryTypes';

/** What the person chose at the door; the caller creates the account from it. */
export interface CallEntryAccount {
	username: string;
	password: string;
	identity: Pseudonym;
	/** Only when the room asked for it (`askPostcode`, #1795). */
	postcode?: string;
}

/** Read by screen readers, not shown: the status line above says it. */
const visuallyHiddenSx = {
	position: 'absolute',
	width: 1,
	height: 1,
	margin: -1,
	padding: 0,
	overflow: 'hidden',
	clip: 'rect(0 0 0 0)',
	whiteSpace: 'nowrap',
	border: 0
} as const;

/** A level above this once means the microphone demonstrably hears. */
const HEARD_LEVEL = FIRST_SEGMENT_LEVEL;

export interface CallEntryRoomProps {
	modality: CallModality;
	devices: CallDevices;
	/** 0–1, from the microphone's analyser (fixture in stories). */
	micLevel: number;
	stream?: MediaStream | null;
	blocker?: CallEntryBlocker;
	/** Who the call is with, shown in the kicker, e.g. "Schuldnerberatung". */
	topic?: string;
	/** Animal and name to start from; a fresh one is rolled otherwise. */
	initialIdentity?: Pseudonym;
	/** Default: derived from the identity, like the registration. */
	initialUsername?: string;
	initialPassword?: string;
	initialMicOn?: boolean;
	initialCameraOn?: boolean;
	initialSpeakerTest?: SpeakerTestState;
	initialMicHeard?: boolean;
	initialSelection?: CallDeviceSelection;
	/** `false` when there is no webcam: the camera stays off. */
	cameraAvailable?: boolean;
	/** Ask for an unavailable camera again (busy, unplugged). */
	onCameraRetry?: () => void;
	/** Switches and picker choices, for whoever owns the real stream. */
	onDeviceStateChange?: (controls: CallDeviceControls) => void;
	joining?: boolean;
	/**
	 * The consent asked on "Beitreten", with the live chat's sheet (Frank,
	 * 2026-10-16: "per Default ja"). Omitted: the platform sentence. Once the
	 * room is wired, the caller resolves the sentence exactly as the live chat
	 * does (`resolveEntryRoomConsent`: the department's own wording, else the
	 * fixed warning, else the platform's) and passes the department, so the
	 * legal links open its documents. `false` switches the question off.
	 */
	consent?:
		| false
		| {
				html: string;
				department?: { agencyId: number; topicId: number } | null;
		  };
	/** Starts with the consent sheet open, as after a click on "Beitreten". */
	initialConsentOpen?: boolean;
	/**
	 * Runs once the screen is covered (the platform's closing animation plays
	 * on the way, ORISO-Frontend#1737). `false`, or a promise of it, says the
	 * join failed and the person stays.
	 */
	onJoin?: (account: CallEntryAccount) => ClosingSwapResult;
	/**
	 * Where the person arrives: the call's main area, which the room that
	 * swaps in marks with `data-closing-focal="call"`. `null` plays no closing
	 * animation.
	 */
	closing?: ClosingFocal | null;
	/**
	 * FE#2542: the person knocked and waits here until the counsellor lets
	 * them in. The button says so and glows; it cannot be pressed.
	 */
	waiting?: boolean;
	/** "Nicht mehr warten": withdraws the knock; the person stays here. */
	onStopWaiting?: () => void;
	/** The counsellor turned the knock down; "Beitreten" knocks again. */
	turnedDown?: boolean;
	/** FE#2584: what the counsellor answered instead, with `turnedDown`. */
	declineReply?: DeclineReply | null;
	/** The wait ended without an answer (session over or waited too long). */
	waitEnded?: boolean;
	onBlockerAction?: () => void;
	playTone?: (sinkId?: string) => Promise<void>;
	/** Default: the backend, as in the registration. Stories pass a fake. */
	checkUsername?: (username: string) => Promise<boolean>;
	/**
	 * Temporary direct-link guests where the platform hides the password
	 * (ORISO-UserService#1486): the account still gets one, generated here,
	 * but the field and its suggest button are not shown.
	 */
	hidePassword?: boolean;
	/**
	 * A guest without an account (temporary) whose password field is shown:
	 * it starts filled with a generated password, so nobody has to type one
	 * to get in (Dev, 2026-12-03). They may still change it.
	 */
	prefillPassword?: boolean;
	/**
	 * `false` when the Träger allows no typed names: the account creation
	 * accepts only a generated User-ID then (ORISO-UserService#1494).
	 */
	usernameEditable?: boolean;
	/**
	 * A registered direct-link account enters a postcode for statistics
	 * (ORISO-Frontend#1795); the gate waits for five digits.
	 */
	askPostcode?: boolean;
	/** An existing account only needs the device and consent checks. */
	signedIn?: boolean;
	loginLink?: React.ReactNode;
	/**
	 * UserService#1662: the link lets the guest choose between joining
	 * without an account (temporary) and creating one. The caller owns the
	 * choice; password field and postcode follow it.
	 */
	accountChoice?: { temporary: boolean; onToggle: () => void };
}

/**
 * The call entry (ORISO-Frontend#1386), built from the shared waiting-room
 * parts: `EntryRoomShell` → `WaitingRoomFrame`, `WaitingRoomBar`,
 * `HandoverGateButton`. Prototype in Storybook only; nothing calls Element
 * Call yet.
 *
 * The gate fills with what is really done — User-ID, password, a microphone
 * that has been heard (or is muted on purpose) — and opens when all three
 * are. Nothing else blocks: the camera may stay off, and the speaker test is
 * offered, not required.
 */
export const CallEntryRoom = ({
	modality,
	devices,
	micLevel,
	stream,
	blocker,
	topic,
	initialIdentity,
	initialUsername,
	initialPassword = '',
	initialMicOn = true,
	initialCameraOn = true,
	initialSpeakerTest = 'idle',
	initialMicHeard = false,
	initialSelection = {},
	cameraAvailable = true,
	onCameraRetry,
	onDeviceStateChange,
	joining = false,
	consent: consentOption,
	initialConsentOpen = false,
	onJoin,
	closing = 'call',
	waiting = false,
	onStopWaiting,
	turnedDown = false,
	declineReply = null,
	waitEnded = false,
	onBlockerAction,
	playTone,
	checkUsername,
	hidePassword = false,
	prefillPassword = false,
	usernameEditable = true,
	askPostcode = false,
	signedIn = false,
	loginLink,
	accountChoice
}: CallEntryRoomProps) => {
	const { t, i18n } = useTranslation();
	const copy = useCallEntryCopy();
	const [identity, setIdentity] = useState<Pseudonym>(
		() => initialIdentity ?? newAskerIdentity(i18n.resolvedLanguage ?? 'de')
	);
	const [username, setUsername] = useState(
		() => initialUsername ?? toRegistrationUsername(identity)
	);
	const [password, setPassword] = useState(() =>
		(hidePassword || prefillPassword) && !initialPassword
			? generatePassword()
			: initialPassword
	);
	/* The guest switches to "without an account": an empty field fills, a
	   typed password stays. Adjusted while rendering, not in an effect. */
	const [prefilledFor, setPrefilledFor] = useState(prefillPassword);
	if (prefilledFor !== prefillPassword) {
		setPrefilledFor(prefillPassword);
		if (prefillPassword && !password) setPassword(generatePassword());
	}
	/* A press on the closed gate shows what is missing at its place: the
	   password field turns red and its suggest button lights up. */
	const [gatePressed, setGatePressed] = useState(false);
	/* Presses on the closed gate while the User-ID or password is missing
	   (Frank, 2026-12-08); each one scrolls and pulses `pressTarget`. */
	const [suggestPresses, setSuggestPresses] = useState(0);
	/* The button a press pointed at. Only that one pulses, so nothing
	   starts pulsing later while the person types (#2842 review). */
	const [pressTarget, setPressTarget] = useState<SuggestTarget>('none');
	const [postcode, setPostcode] = useState('');
	/* UserService#1662: when the guest switches to "without an account" and
	   the platform hides that password, the account still needs one that
	   meets the rules; a typed-but-weak one would block the gate unseen. */
	useEffect(() => {
		if (hidePassword && !allPasswordCriteriaPass(password)) {
			setPassword(generatePassword());
		}
	}, [hidePassword, password]);
	const [micOn, setMicOn] = useState(initialMicOn);
	const [cameraOn, setCameraOn] = useState(initialCameraOn);
	const [speakerTest, setSpeakerTest] = useState(initialSpeakerTest);
	const [micHeard, setMicHeard] = useState(initialMicHeard);
	const [selection, setSelection] = useState(initialSelection);
	/* The open kind of the device row: the camera for video, else the
	   microphone. */
	const [openKind, setOpenKind] = useState<CallDeviceKind>(
		modality === 'video' ? 'camera' : 'microphone'
	);
	const { platformHtml } = useConsentSentences();
	const askConsent = consentOption !== false;
	const consent = useWaitingRoomConsent({
		consentHtml: (consentOption && consentOption.html) || platformHtml,
		department: (consentOption && consentOption.department) || null
	});
	const [consentOpen, setConsentOpen] = useState(
		askConsent && initialConsentOpen
	);

	useEffect(() => {
		if (micOn && micLevel >= HEARD_LEVEL) setMicHeard(true);
	}, [micLevel, micOn]);

	// The stream that was heard is gone (the microphone was unplugged) or
	// replaced: the next one has not been heard yet.
	const heardStream = useRef(stream);
	useEffect(() => {
		const previous = heardStream.current;
		heardStream.current = stream;
		if (previous && previous !== stream) setMicHeard(false);
	}, [stream]);

	useEffect(() => {
		onDeviceStateChange?.({ micOn, cameraOn, selection });
	}, [onDeviceStateChange, micOn, cameraOn, selection]);

	// Typing closed while the room is open: a typed User-ID would be refused
	// at the end, and the field can no longer correct it.
	const wasEditable = useRef(usernameEditable);
	useEffect(() => {
		/* Not once the account exists (joining, or signed in): the name on
		   screen is the account's, and a new one would be a wrong one. Nor a
		   suggestion, which is valid anyway: the tenant drops for a moment
		   whenever the session changes, and a new number would give the
		   account another name than the one the person saw. */
		if (
			wasEditable.current &&
			!usernameEditable &&
			!joining &&
			!signedIn &&
			!isRegistrationUsernameOf(identity, username)
		) {
			setUsername(toRegistrationUsername(identity));
		}
		wasEditable.current = usernameEditable;
	}, [usernameEditable, identity, username, joining, signedIn]);

	const select = (kind: CallDeviceKind, id: string) => {
		setSelection((current) => ({ ...current, [kind]: id }));
		// A different microphone has not been heard yet.
		if (kind === 'microphone') setMicHeard(false);
		if (kind === 'speaker') setSpeakerTest('idle');
	};

	/* Closing the speaker panel mid-tone unmounts the test, whose end is then
	   never reported: the tone attempt ends with the panel, so the play
	   button is ready again on return (#2842 review). */
	const openDeviceKind = (kind: CallDeviceKind) => {
		setOpenKind(kind);
		if (kind !== 'speaker') {
			setSpeakerTest((state) => (state === 'playing' ? 'idle' : state));
		}
	};

	// The registration's own rule and its backend check, so the gate never
	// opens on a User-ID the account creation would reject.
	const usernameValid =
		REGISTRATION_DATA_VALIDATION.username.validation(username);
	const availability = useUsernameAvailability(
		username,
		usernameValid && !signedIn,
		checkUsername
	);
	const [usernameBlurred, setUsernameBlurred] = useState(false);
	const usernameFeedback = getUsernameFeedback({
		wasBlurred: usernameBlurred,
		isLongEnough: usernameValid,
		isAvailable: availability.isAvailable,
		availabilityChecked: availability.checked,
		availabilityCheckFailed: availability.failed
	});

	const accountConditions = [
		{
			done:
				usernameValid &&
				availability.checked &&
				availability.isAvailable,
			missing: copy.missingName
		},
		{
			done: allPasswordCriteriaPass(password),
			missing: copy.missingPassword
		},
		...(askPostcode
			? [
					{
						done: !isDirectLinkPostcodeMissing(true, postcode),
						missing: copy.missingPostcode
					}
				]
			: [])
	];
	const passwordMissing = !signedIn && !allPasswordCriteriaPass(password);
	// User-ID or password: what "Alle 3" fills. Not the postcode.
	const accountMissing =
		!signedIn && accountConditions.slice(0, 2).some((c) => !c.done);
	const conditions = [
		...(signedIn ? [] : accountConditions),
		{ done: micHeard || !micOn, missing: copy.missingMicrophone }
	];
	/* What the closed gate points at never replaces what the person typed
	   (Frank, 9 Dec 2026, #2842 review). What counts is whether a field
	   was typed in, not whether it already passes: a weak password or a
	   short User-ID the person fixes by hand; a press turns the field red
	   and scrolls to it. Only while the password is fine, a taken User-ID
	   or one whose check failed is offered a new one. */
	const usernameDone = accountConditions[0].done;
	const usernameTaken = availability.checked && !availability.isAvailable;
	const usernameTyped = username.length > 0;
	const passwordTyped = password.length > 0;
	const usernamePending =
		usernameValid && !availability.checked && !availability.failed;
	const suggestTarget: SuggestTarget = (() => {
		if (passwordMissing && !usernameDone) {
			if (!usernameTyped && !passwordTyped) return 'all';
			if (!passwordTyped) return 'password';
			return usernameTyped ? 'none' : 'username';
		}
		if (passwordMissing) return passwordTyped ? 'none' : 'password';
		if (usernameDone || usernamePending) return 'none';
		// The password is fine: a taken User-ID, or one that could not be
		// checked, cannot be used as it is, so a new one may be offered.
		const usable = usernameTyped && !usernameTaken && !availability.failed;
		return usable ? 'none' : 'username';
	})();
	/* After "Ja" the keyboard goes to the speaker's own pill, which now
	   carries the check, instead of the clipped sentence (#2842 review). */
	const focusSpeakerPicker = useCallback((from: HTMLElement | null) => {
		// This room's own row, not the first one on the page; a single
		// speaker's pill is shut, its named group takes the focus then.
		const speaker = from
			?.closest('[data-testid="call-entry-device-switcher"]')
			?.querySelector<HTMLElement>('[data-kind="speaker"]');
		return (
			speaker?.querySelector<HTMLElement>('button:not([disabled])') ??
			(speaker?.hasAttribute('tabindex') ? speaker : null)
		);
	}, []);
	/* Presses count until the account is complete; typing afterwards must
	   neither scroll nor pulse again. Adjusted while rendering. */
	if (!accountMissing && suggestPresses) setSuggestPresses(0);
	/* Once the state moves away from what the press pointed at, that pulse
	   is over for good: coming back while typing does not restart it. */
	if (
		pressTarget !== 'none' &&
		(!accountMissing || suggestTarget !== pressTarget)
	) {
		setPressTarget('none');
	}
	const doneCount = conditions.filter((condition) => condition.done).length;
	const ready = doneCount === conditions.length;
	const needsConsent = askConsent && consentOpen && !consent.accepted;
	const micOnly = micOn && !micHeard && doneCount === conditions.length - 1;
	const missing = conditions
		.filter((condition) => !condition.done)
		.map((condition) => condition.missing)
		.join(', ');

	/* "Beitreten" first opens the consent; with the sheet open it joins once
	   the box is ticked (the live chat's flow). Asked before anything starts,
	   so the screen never closes on a "no". */
	const mayJoin = () => {
		if (!askConsent) {
			return true;
		}
		if (!consentOpen) {
			setConsentOpen(true);
			return false;
		}
		return consent.check();
	};

	const kicker = topic
		? `${copy.kicker[modality]} · ${topic}`
		: copy.kicker[modality];

	if (blocker) {
		const text = copy.blocker[blocker];
		const waiting = blocker === 'notOpenYet';
		const retry = canRetryDeviceCheck(blocker);
		return (
			<EntryRoomShell
				kicker={kicker}
				statusLine={retry ? undefined : text.title}
			>
				<CallNotice blocker={blocker} />
				<WaitingRoomBar>
					<Box sx={{ width: '100%' }}>
						<HandoverGateButton
							state={
								waiting ? 'waiting' : retry ? 'retry' : 'ready'
							}
							onEnter={onBlockerAction}
							label={text.action}
							status=""
							testingAttribute="call-entry-gate"
						/>
					</Box>
				</WaitingRoomBar>
			</EntryRoomShell>
		);
	}

	const pickerKinds: CallDeviceKind[] =
		modality === 'video'
			? ['camera', 'microphone', 'speaker']
			: ['microphone', 'speaker'];

	return (
		<EntryRoomShell kicker={kicker} statusLine={copy.statusLine[modality]}>
			<Box
				data-testid="call-entry-room"
				data-modality={modality}
				sx={{
					/* Tablet: one centred column rather than controls stretched
					   over the whole width (Frank, 2026-12-08: "das andere
					   eher enger machen"). Phone fills, desktop has two. */
					width: '100%',
					maxWidth: { sm: 560, lg: 'none' },
					mx: 'auto',
					/* and in the middle of the free height, not stuck to the
					   top with empty space below it. */
					my: { sm: 'auto', lg: 0 }
				}}
			>
				{/* Frank, 2026-12-05: the status line above already says it, so
				    the heading is for screen readers only and the preview starts
				    right under the status line. */}
				<Typography component="h1" sx={visuallyHiddenSx}>
					{copy.title[modality]}. {copy.intro[modality]}
				</Typography>
				<Box
					sx={{
						mt: { xs: 1, sm: 2 },
						display: 'grid',
						gap: { xs: 3, lg: 4 },
						alignItems: 'start',
						gridTemplateColumns: {
							xs: 'minmax(0, 1fr)',
							lg: signedIn
								? 'minmax(0, 1fr)'
								: 'minmax(0, 1.3fr) minmax(0, 1fr)'
						}
					}}
				>
					{/* Picture or voice, then the devices right under it. First in
					    the page and for screen readers; the left column on a desktop. */}
					<Box
						data-testid="call-entry-media-column"
						sx={{ gridColumn: { lg: 1 }, gridRow: { lg: 1 } }}
					>
						{modality === 'video' ? (
							<VideoCheck
								name={username}
								avatar={identity.avatar}
								stream={stream}
								cameraOn={cameraOn && cameraAvailable}
								cameraAvailable={cameraAvailable}
								micOn={micOn}
								micLevel={micLevel}
								onToggleCamera={() => setCameraOn(!cameraOn)}
								onCameraRetry={
									onCameraRetry &&
									(() => {
										setCameraOn(true);
										onCameraRetry();
									})
								}
								onToggleMic={() => setMicOn(!micOn)}
							/>
						) : (
							<VoiceCheck
								name={username}
								avatar={identity.avatar}
								micOn={micOn}
								micLevel={micLevel}
								micHeard={micHeard}
								onToggleMic={() => setMicOn(!micOn)}
							/>
						)}
						{/* One row: the open kind shows its device, the others are
						    icons (Frank, 2026-12-05). The speaker's test tone opens
						    with the speaker; a check on a button says it works
						    (Frank, 2026-12-07: no cards repeating it). */}
						<Box sx={{ mt: 1.5 }}>
							<DeviceSwitcher
								kinds={pickerKinds}
								kindLabels={copy.devices}
								label={pickerKinds
									.map((kind) => copy.devices[kind])
									.join(', ')}
								devices={devices}
								selection={selection}
								onSelect={select}
								active={openKind}
								onActiveChange={openDeviceKind}
								off={{
									camera: !(cameraOn && cameraAvailable),
									microphone: !micOn
								}}
								done={{
									microphone: micOn && micHeard,
									speaker: speakerTest === 'heard'
								}}
								extra={{
									speaker: (
										<SpeakerTest
											compact
											heardShownElsewhere
											focusAfterHeard={focusSpeakerPicker}
											state={speakerTest}
											onChange={setSpeakerTest}
											sinkId={selection.speaker}
											playTone={playTone}
										/>
									)
								}}
							/>
						</Box>
					</Box>
					{/* #2792: on a phone the picture and the device checks come
					    first, where the person sees them without scrolling; the
					    identity follows, compact. The right column on a desktop. */}
					{!signedIn && (
						<Box
							data-testid="call-entry-identity-column"
							sx={{ gridColumn: { lg: 2 }, gridRow: { lg: 1 } }}
						>
							{/* UserService#1662: the choice comes first, so the fields it
							    adds or removes appear below it and the button stays put. */}
							{accountChoice && (
								<Box
									data-testid="call-entry-account-choice"
									sx={{ mb: 2 }}
								>
									<Typography
										sx={{
											...registrationScreenIntroSx,
											fontSize: 14
										}}
									>
										{t(
											accountChoice.temporary
												? 'guestAccountMode.entry.temporaryNote'
												: 'guestAccountMode.entry.accountNote'
										)}
									</Typography>
									<Button
										onClick={accountChoice.onToggle}
										sx={{
											mt: 0.5,
											px: 0,
											textTransform: 'none',
											color: registrationMd3.primaryText
										}}
									>
										{t(
											accountChoice.temporary
												? 'guestAccountMode.entry.withAccount'
												: 'guestAccountMode.entry.withoutAccount'
										)}
									</Button>
								</Box>
							)}
							<CallEntryIdentity
								modality={modality}
								identity={identity}
								onIdentityChange={setIdentity}
								username={username}
								onUsernameChange={setUsername}
								password={password}
								onPasswordChange={setPassword}
								hidePassword={hidePassword}
								passwordAttention={
									gatePressed && passwordMissing
								}
								suggestAttention={
									accountMissing ? suggestPresses : 0
								}
								suggestTarget={suggestTarget}
								pulseTarget={pressTarget}
								usernameFeedback={usernameFeedback}
								onUsernameBlur={() => setUsernameBlurred(true)}
								usernameEditable={usernameEditable}
								askPostcode={askPostcode}
								postcode={postcode}
								onPostcodeChange={setPostcode}
							/>
							{loginLink}
						</Box>
					)}
				</Box>
			</Box>
			<WaitingRoomBar
				consent={
					consentOpen && !waiting ? (
						<WaitingRoomConsentPanel
							consent={consent}
							heading={copy.consent.heading}
							subtitle={copy.consent.subtitle}
							declineLabel={copy.consent.decline}
							onDecline={() => setConsentOpen(false)}
							missingText={copy.consent.missing}
							errorId="callEntryConsentError"
							disabled={joining}
						/>
					) : undefined
				}
			>
				<Box sx={{ width: '100%' }}>
					{/* Waiting, the handset turned down sits beside the bar: one
					    tap to stop waiting, no text link under it (FE#2926). */}
					<Box
						sx={{ display: 'flex', alignItems: 'center', gap: 1.5 }}
					>
						<Box
							sx={{ flex: 1, minWidth: 0 }}
							data-cy-progress={Math.round(
								(doneCount / conditions.length) * 100
							)}
						>
							<HandoverGateButton
								state={
									waiting
										? 'queued'
										: joining
											? 'entering'
											: ready && needsConsent
												? 'incomplete'
												: ready
													? 'ready'
													: 'preparing'
								}
								indeterminate={joining && !waiting}
								glow={waiting}
								progress={
									joining || waiting || needsConsent
										? undefined
										: (doneCount / conditions.length) * 100
								}
								beforeEnter={mayJoin}
								/* A press on the closed gate, by click or key, points
						   at what is missing (#2842 review). Waiting or
						   entering, there is nothing to point at: the gate is
						   simply shut. */
								promptFor={
									micOnly
										? 'microphone'
										: ready && needsConsent
											? 'consent'
											: undefined
								}
								onClosedPress={
									ready &&
									needsConsent &&
									!joining &&
									!waiting
										? consent.check
										: ready || joining || waiting
											? undefined
											: () => {
													if (micOnly) return;
													setGatePressed(true);
													// The User-ID field says what is wrong
													// at once, not only after a blur.
													setUsernameBlurred(true);
													if (accountMissing) {
														setPressTarget(
															suggestTarget
														);
														setSuggestPresses(
															(presses) =>
																presses + 1
														);
													}
												}
								}
								onEnter={() =>
									onJoin?.({
										username,
										password,
										identity,
										...(askPostcode ? { postcode } : {})
									})
								}
								closing={closing ?? undefined}
								label={
									waiting
										? copy.waiting.label
										: copy.join[modality]
								}
								status={
									waiting
										? copy.waiting.status
										: joining
											? copy.joining
											: !ready
												? copy.missing(missing)
												: needsConsent
													? t(
															'registration.handover.confirmConsent',
															'Bitte oben zustimmen.'
														)
													: turnedDown
														? declineReply
															? declineReplyText(
																	t,
																	i18n.language,
																	declineReply
																)
															: copy.turnedDown
														: waitEnded
															? copy.waitEnded
															: copy.allSet
								}
								testingAttribute="call-entry-gate"
							/>
						</Box>
						{waiting && onStopWaiting && (
							<CallFab
								kind="hangup"
								size="large"
								label={copy.waiting.stop}
								onClick={onStopWaiting}
								data-cy="call-entry-stop-waiting"
							/>
						)}
					</Box>
				</Box>
			</WaitingRoomBar>
		</EntryRoomShell>
	);
};
