import {
	Alert,
	Box,
	Checkbox,
	FormControlLabel,
	FormGroup,
	IconButton,
	InputAdornment,
	Typography
} from '@mui/material';
import * as React from 'react';
import {
	Dispatch,
	FC,
	SetStateAction,
	useCallback,
	useContext,
	useEffect,
	useMemo,
	useRef,
	useState
} from 'react';
import { useTranslation } from 'react-i18next';
import EmailOutlinedIcon from '@mui/icons-material/EmailOutlined';
import ErrorOutlineIcon from '@mui/icons-material/ErrorOutline';
import PersonOutlineIcon from '@mui/icons-material/PersonOutline';
import VisibilityIcon from '@mui/icons-material/Visibility';
import VisibilityOffIcon from '@mui/icons-material/VisibilityOff';
import VpnKeyOutlinedIcon from '@mui/icons-material/VpnKeyOutlined';
import { LocaleContext } from '../../../globalState/context/LocaleContext';
import {
	RegistrationContext,
	RegistrationData
} from '../../../globalState/provider/RegistrationProvider';
import { LegalLinksContext } from '../../../globalState/provider/LegalLinksProvider';
import { TenantContext } from '../../../globalState/provider/TenantProvider';
import { useUsernameAvailability } from './useUsernameAvailability';
import { REGISTRATION_DATA_VALIDATION } from '../registrationDataValidation';
import { getEmailFeedback } from './emailFeedback';
import {
	registrationMd3,
	registrationScreenIntroSx,
	registrationScreenKickerSx,
	registrationScreenTitleSx
} from '../registrationDesign/registrationDesign';
import { OrisoTextField } from '../../form/OrisoTextField';
import { orisoSuccessFieldSx } from '../../form/orisoInputDesign';
import { AnimalAvatar } from '../../pseudonym/AnimalAvatar';
import { IdentitySuggestButton } from './IdentitySuggestButton';
import {
	generatePassword,
	type Pseudonym
} from '../../../utils/pseudonymGenerator';
import {
	askerIdentityInSet,
	namingSetOf,
	askerPictureToStore,
	newAskerIdentity,
	nextAskerIdentity,
	askerPictureCanChange,
	nextAskerPicture,
	withTypedAskerName
} from '../../../utils/askerSetPicture';
import { PasswordRuleChips } from './PasswordRuleChips';
import { getAccountDataDraft, setAccountDataDraft } from './accountDataDraft';
import {
	ConsentResolution,
	consentBindingKey,
	consentInputKey,
	departmentMayHaveConsentText,
	effectiveConsentResolution,
	mayAcceptConsent
} from './consentAcceptance';
import {
	groupInviteConsent,
	type GroupInviteConsent
} from '../../groupChat/waitingAdmission/groupInviteJoinIntent';
import { useTraegerSentenceHtml } from './useTraegerSentenceHtml';
import { allPasswordCriteriaPass } from './passwordRules';
import { getUsernameFeedback } from './usernameFeedback';
import genUserIcon from '../../../resources/img/registration-md3/icons/gen-user.svg';
import genKeyIcon from '../../../resources/img/registration-md3/icons/gen-key.svg';
import genAvatarIcon from '../../../resources/img/registration-md3/icons/gen-avatar.svg';
import genDiceIcon from '../../../resources/img/registration-md3/icons/gen-dice.svg';
import { DataProtectionConsentLabel } from './DataProtectionConsentLabel';
import { DataProtectionSnackbar } from './DataProtectionSnackbar';
import { toRegistrationUsername } from './registrationUsername';
import {
	isAskerDisplayNameTypingAllowed,
	isContextEmailCollectionAllowed
} from '../../../utils/askerAccountPolicy';
import { ConsentCompletionPanel } from '../consentCompletion/ConsentCompletionPanel';
import { usePrivacyNoticeGuard } from '../privacyNotice/usePrivacyNoticeGuard';
import { useRegistrationCompletion } from '../consentCompletion/RegistrationCompletionContext';

export const AccountData: FC<{
	onChange: Dispatch<SetStateAction<Partial<RegistrationData>>>;
	/**
	 * Where the person came from. `registration` is the four-step flow and stays
	 * exactly as it was. `link` is the entry composition of ORISO-Frontend#1052:
	 * an invitation already carries topic and agency, so the screen asks only
	 * what is still missing.
	 *
	 * Nothing here decides *which* fields a conversation type needs — that
	 * belongs to the modality (ADR-006). This prop only says "a link brought
	 * them", so the shape can be judged in Storybook before it is wired.
	 */
	entry?: 'registration' | 'link';
	conversationType?: 'AGENCY_COUNSELLING' | 'SELF_HELP';
	/**
	 * Link entry only: join without ever choosing — or seeing — a password.
	 *
	 * Frank, 2026-09-03: the password is generated for the person, as if the
	 * suggest button had been pressed once, unseen. The consequence is real and
	 * must be said out loud on screen: without a password there is no way back
	 * into this conversation from another device or after closing the browser.
	 * The live-chat invite path does this today by accident and says nothing —
	 * that is exactly the defect this variant must not repeat.
	 */
	temporary?: boolean;
	onConsentVisibleChange?: (visible: boolean) => void;
	/**
	 * Tighten the screen for a container that already has its own chrome.
	 *
	 * Frank, 2026-09-04: inside the dialog the headline is said twice and the
	 * page rhythm scrolls far too much — "das ist so viel gescrollt, dass es
	 * peinlich ist, dass man für ein Anmelden so viel braucht". Compact drops
	 * the duplicated headline, keeps the avatar (the anonymity signal is the
	 * point of this screen) and halves the vertical rhythm.
	 */
	compact?: boolean;
	/**
	 * How the data-protection promise is made on this screen.
	 *
	 * `'checkbox'` (default) is every flow that has always been here: the
	 * consent box, its Fachbereich-resolved sentence and the gate that will not
	 * let the step be left until it is ticked.
	 *
	 * `'snackbar'` is the **live-chat link entry alone**
	 * (ORISO-Frontend#1341, item 5): the note is stated, not agreed to, because
	 * the real consent moved to the waiting room where an agency is finally
	 * known (item 2). Asking here as well would take an agreement that binds to
	 * nobody.
	 *
	 * It is a prop and not a reading of `entry`, deliberately. `entry="link"`
	 * is shared with the self-help group entry, which keeps its checkbox; there
	 * was no existing signal that separates the live chat from it, so the
	 * caller that knows says so. Nothing here decides *which* modality this is
	 * — that stays with the composition (ADR-006).
	 */
	dataProtection?: 'checkbox' | 'snackbar';
	/** The exact department policy accepted for continuing through a circle invite. */
	onGroupConsent?: (consent: GroupInviteConsent | null) => void;
}> = ({
	onChange,
	entry = 'registration',
	conversationType = 'AGENCY_COUNSELLING',
	temporary = false,
	onConsentVisibleChange,
	compact = false,
	dataProtection = 'checkbox',
	onGroupConsent
}) => {
	const { locale } = useContext(LocaleContext);
	const { t, i18n } = useTranslation();
	/* Restore the in-memory draft (if any) so navigating away and back in the
	   stepper keeps everything typed — identity, username, passwords and the
	   privacy checkbox. The draft never touches session/localStorage. */
	const [restoredDraft] = useState(() => getAccountDataDraft());
	/* A typed User-ID (one that differs from the generated one) is kept, and
	   the picture follows it again, as it did while typing. */
	const restoredTyped =
		restoredDraft?.username &&
		restoredDraft.username !== restoredDraft.generatedUsername
			? restoredDraft.username
			: undefined;
	const [identity, setIdentity] = useState<Pseudonym>(() => {
		if (!restoredDraft?.identity) return newAskerIdentity(locale);
		const restored = askerIdentityInSet(
			restoredDraft.identity,
			undefined,
			locale
		);
		return restoredTyped
			? withTypedAskerName(restored, restoredTyped)
			: restored;
	});
	const [password, setPassword] = useState<string>(
		restoredDraft?.password ?? ''
	);
	const [repeatPassword, setRepeatPassword] = useState<string>(
		restoredDraft?.repeatPassword ?? ''
	);
	const [isPasswordVisible, setIsPasswordVisible] = useState<boolean>(false);
	const [acceptedConsentBinding, setAcceptedConsentBinding] = useState<
		string | null
	>(restoredDraft?.acceptedConsentBinding ?? null);
	const [isRepeatPasswordVisible, setIsRepeatPasswordVisible] =
		useState<boolean>(false);
	/* A draft rolled under another set is renamed above once the set is
	   geometry (colour + shape) or persons (colour + given name,
	   ORISO-Admin#1527): its generated User-ID belongs to the old name. A
	   typed User-ID stays. */
	const [draftNameKept] = useState(
		() =>
			Boolean(restoredDraft) &&
			restoredDraft?.identity !== undefined &&
			namingSetOf(identity) === namingSetOf(restoredDraft.identity)
	);
	const [generatedUsername, setGeneratedUsername] = useState(
		() =>
			(draftNameKept ? restoredDraft?.generatedUsername : undefined) ??
			toRegistrationUsername(identity)
	);
	const [typedUsername, setUsername] = useState<string>(
		restoredTyped ??
			(draftNameKept ? restoredDraft?.username : undefined) ??
			generatedUsername
	);
	const currentUsername = useRef(typedUsername);
	const { tenant } = useContext(TenantContext);
	const legalLinks = useContext(LegalLinksContext);
	const aliasEditable = isAskerDisplayNameTypingAllowed(
		tenant?.settings,
		conversationType
	);
	const username = aliasEditable ? typedUsername : generatedUsername;

	const emailVisible =
		isContextEmailCollectionAllowed(tenant?.settings, conversationType) &&
		(tenant?.settings?.emailVisible ?? false);
	const emailRequired =
		emailVisible && (tenant?.settings?.emailRequired ?? false);
	const [email, setEmail] = useState<string>(restoredDraft?.email ?? '');
	const [emailWasBlurred, setEmailWasBlurred] = useState<boolean>(false);
	/* The password was minted for a temporary join and never shown. The flag
	   travels in the draft, because the step can unmount between the two
	   modes (review on ORISO-Frontend#1333). */
	const [passwordMinted, setPasswordMinted] = useState<boolean>(
		restoredDraft?.passwordMinted ?? false
	);
	const [twoFactorAuthEnabled, setTwoFactorAuthEnabled] = useState<boolean>(
		restoredDraft?.twoFactorAuthEnabled ?? false
	);
	// A confirmable email is 2FA's second channel — requiring it here is a
	// frontend-only guard until the backend module (email confirmation,
	// persisted preference) lands; see #260.
	const effectiveEmailRequired =
		emailVisible && (emailRequired || twoFactorAuthEnabled);
	const [usernameWasBlurred, setUsernameWasBlurred] =
		useState<boolean>(false);
	const { setDisabledNextButton, registrationData } =
		useContext(RegistrationContext);
	const agency = registrationData?.agency;
	const mainTopic = registrationData?.mainTopic;

	/* While the consent sentence is being fetched there is no wording next to
	   the checkbox, and agreement to wording nobody has seen is not agreement.
	   The label reports its resolution here so the control can stay inert until
	   there is something to consent to. Seeded from the same predicate the
	   label uses, so the far more common unconfigured case — which issues no
	   request at all — is never disabled, not even for one frame. */
	/* A centre with no stored privacy notice gets a warning dialog before the
	   box is ticked (ORISO-AgencyService#366). */
	const {
		guardToggle: guardPrivacyNoticeToggle,
		dialog: privacyNoticeDialog
	} = usePrivacyNoticeGuard(agency?.id, mainTopic?.id);

	/* The complete input state the label's answer must match — derived during
	   render, in the same one place the label derives it, so the two cannot
	   drift and no input can be forgotten from the comparison. */
	const consentInputs = consentInputKey(agency, mainTopic);
	const [consentResolution, setConsentResolution] =
		useState<ConsentResolution>(() =>
			departmentMayHaveConsentText(agency, mainTopic)
				? { status: 'pending' }
				: {
						status: 'resolved',
						consentText: null,
						inputKey: consentInputs
					}
		);
	/* A resolution answers the selection that produced it and no other. The
	   label applies the same check, but this component holds its own copy of
	   the state, so between an agency/topic change and the label's effect
	   reporting the new `pending` it would otherwise still be holding the
	   previous Beratungsstelle's answer — enabling acceptance of the old
	   sentence while writing a binding under the new identity. Checking here
	   too makes that independent of effect ordering. */
	/* The same derivation the label uses, so the sentence on screen and the
	   gate that lets it be accepted can never disagree — including for an
	   unconfigured Fachbereich, which resolves synchronously because nothing is
	   loading for it. */
	const effectiveConsent = effectiveConsentResolution(
		consentResolution,
		agency,
		mainTopic
	);
	/* The sentence exactly as it reaches the DOM — the same hook `ConsentSentence`
	   renders from, so the gate cannot believe a sentence is on screen that is
	   not. Null here means either "no Träger text configured" (platform wording
	   applies, acceptance is fine) or "configured but unrenderable", which the
	   next line separates. */
	const traegerSentence = useTraegerSentenceHtml(
		effectiveConsent.status === 'resolved'
			? effectiveConsent.consentText
			: null,
		{ agencyName: agency?.name, topicName: mainTopic?.name }
	);
	/* A configured Träger text that cannot be rendered must block acceptance.
	   Otherwise the platform sentence would be on screen while the acceptance
	   binds to the Träger versionId, and the help-seeker consents to wording
	   they never saw (ORISO-Frontend#1110). */
	const traegerSentenceUnrenderable =
		effectiveConsent.status === 'resolved' &&
		!!effectiveConsent.consentText &&
		!traegerSentence;
	const platformSentenceUnavailable =
		effectiveConsent.status === 'resolved' &&
		!effectiveConsent.consentText &&
		!legalLinks.some((link) => link.registration);
	const isConsentSentenceResolved =
		mayAcceptConsent(effectiveConsent, consentInputs) &&
		!traegerSentenceUnrenderable &&
		!platformSentenceUnavailable;
	/* Which consent is on offer right now. Null while the sentence is unknown —
	   there is nothing to accept yet. */
	const currentConsentBinding =
		isConsentSentenceResolved && effectiveConsent.status === 'resolved'
			? consentBindingKey(
					agency?.id,
					mainTopic?.id,
					effectiveConsent.consentText?.versionId,
					/* The locale is part of every binding, Träger sentence or
					   platform fallback.
					
					   The fallback has no wording of its own to fingerprint. And
					   a Träger sentence in the supported plain-HTML shape does
					   not vary by language either — `resolveLegalContent`
					   returns it unchanged — while the links and the cookie
					   notice around it are translated. Either way, switching the
					   locale changes what a person reads, so it must change the
					   binding (ORISO-Frontend#1110). */
					`${locale}:${traegerSentence?.authored ?? 'platform'}`
				)
			: null;
	/* Ticked only while the acceptance on record is the acceptance of *this*
	   wording. Change the Beratungsstelle, the topic, or publish a new version,
	   and the box unticks itself because the agreement no longer matches what is
	   being asked. Come back to the same one and it is still ticked. */
	const dataProtectionChecked =
		currentConsentBinding !== null &&
		acceptedConsentBinding === currentConsentBinding;
	/* What this screen needs before it may be left. With the checkbox that is
	   the acceptance, and only once the sentence it belongs to is on screen.
	   With the snackbar there is nothing to accept here at all — the note
	   states what applies and the consent is taken in the waiting room, so
	   waiting for a tick nobody can give would lock the step shut forever
	   (ORISO-Frontend#1341, items 2 and 5). */
	const consentSatisfied =
		dataProtection === 'snackbar' ||
		(isConsentSentenceResolved && dataProtectionChecked);

	const resolvedConsentText =
		effectiveConsent.status === 'resolved'
			? effectiveConsent.consentText
			: null;
	/* Both the account and the circle use this department's privacy policy.
	   Keep the account's existing consent UI, including its missing-policy
	   warning, and carry the acceptance to the circle's separate recording step. */
	useEffect(() => {
		if (!onGroupConsent) return;
		onGroupConsent(
			dataProtectionChecked &&
				agency?.id &&
				mainTopic?.id &&
				effectiveConsent.status === 'resolved'
				? groupInviteConsent(
						agency.id,
						mainTopic.id,
						i18n?.language || 'de',
						resolvedConsentText
					)
				: null
		);
	}, [
		onGroupConsent,
		dataProtectionChecked,
		agency?.id,
		mainTopic?.id,
		i18n?.language,
		effectiveConsent.status,
		resolvedConsentText
	]);

	const resetUsernameAvailability = useCallback(() => {
		setUsernameWasBlurred(false);
	}, []);

	const applyGeneratedUsername = useCallback(
		(nextIdentity: Pseudonym) => {
			setIdentity(nextIdentity);
			const nextUsername = toRegistrationUsername(nextIdentity);
			setGeneratedUsername(nextUsername);
			if (nextUsername !== currentUsername.current) {
				currentUsername.current = nextUsername;
				setUsername(nextUsername);
				resetUsernameAvailability();
			}
		},
		[resetUsernameAvailability]
	);

	/* Keep the draft current on every change so stepper navigation is lossless. */
	useEffect(() => {
		setAccountDataDraft({
			generatedUsername,
			identity,
			username: typedUsername,
			password,
			repeatPassword,
			acceptedConsentBinding,
			email,
			twoFactorAuthEnabled,
			passwordMinted
		});
	}, [
		generatedUsername,
		identity,
		typedUsername,
		password,
		repeatPassword,
		acceptedConsentBinding,
		email,
		twoFactorAuthEnabled,
		passwordMinted
	]);

	const isUsernameLongEnough =
		REGISTRATION_DATA_VALIDATION.username.validation(username);
	const {
		isAvailable: isUsernameAvailable,
		checked: usernameAvailabilityChecked,
		failed: usernameAvailabilityFailed
	} = useUsernameAvailability(username, isUsernameLongEnough);
	const isPasswordValid = allPasswordCriteriaPass(password);
	const repeatPasswordMismatch =
		repeatPassword.length > 0 && repeatPassword !== password;
	const repeatPasswordMatches =
		repeatPassword.length > 0 && repeatPassword === password;
	const emailFeedback = getEmailFeedback({
		visible: emailVisible,
		required: effectiveEmailRequired,
		wasBlurred: emailWasBlurred,
		email
	});
	const otherAnswersReady =
		Boolean(identity.avatar) &&
		usernameAvailabilityChecked &&
		!usernameAvailabilityFailed &&
		isUsernameAvailable &&
		isUsernameLongEnough &&
		isPasswordValid &&
		password === repeatPassword &&
		emailFeedback.isSatisfied;

	useEffect(() => {
		if (
			otherAnswersReady &&
			// Not merely "the box is ticked": the box may only count once the
			// sentence it sits next to is actually on screen. With the
			// snackbar there is no box and nothing to wait for — the note is
			// stated here and the consent is taken later, in the waiting room.
			consentSatisfied
		) {
			const trimmedEmail = email.trim();
			setDisabledNextButton(false);
			onChange({
				username,
				password,
				// Clear an address previously committed by this step, rather than
				// leaving it in Registration's merged data when permission changes.
				email: emailVisible && trimmedEmail ? trimmedEmail : undefined,
				// ORISO-Admin#1527: a picture the User-ID does not name is
				// stored on the account once it exists.
				avatarId: askerPictureToStore(identity.avatar) ?? undefined
			});
		} else {
			setDisabledNextButton(true);
		}
	}, [
		username,
		identity.avatar,
		password,
		repeatPassword,
		consentSatisfied,
		otherAnswersReady,
		isUsernameAvailable,
		usernameAvailabilityChecked,
		usernameAvailabilityFailed,
		isUsernameLongEnough,
		isPasswordValid,
		emailFeedback.isSatisfied,
		email,
		emailVisible,
		setDisabledNextButton,
		onChange
	]);

	const { hasError: usernameHasError, helperTextKey } = getUsernameFeedback({
		wasBlurred: usernameWasBlurred,
		isLongEnough: isUsernameLongEnough,
		isAvailable: isUsernameAvailable,
		availabilityChecked: usernameAvailabilityChecked,
		availabilityCheckFailed: usernameAvailabilityFailed
	});

	const usernameHelperText = t(helperTextKey);
	const emailHelperText = emailFeedback.helperTextKey
		? t(emailFeedback.helperTextKey)
		: undefined;

	const visibilityButtonSx = {
		'color': registrationMd3.onSurfaceVariant,
		'&:hover': {
			color: registrationMd3.onSurfaceVariant,
			backgroundColor: registrationMd3.focusLayer
		},
		'&:focus-visible': {
			outline: `2px solid ${registrationMd3.focus}`,
			outlineOffset: 2
		}
	} as const;

	/*
	 * One name (ADR "One name for the advice seeker", Frank 1 Dec 2026): the
	 * User-ID is the advice seeker's only name and the animal is read from
	 * it. A new User-ID brings the animal it names; "Avatar" changes only the
	 * colours. It used to roll a second, unrelated animal (FE#1025), which is
	 * how `wolf_…` ended up as a Yak. Under another admin-chosen set
	 * (ORISO-Admin#1527) the name does not decide the picture: "Avatar" shows
	 * another picture of that set.
	 */
	const suggestUsername = () =>
		applyGeneratedUsername(nextAskerIdentity(identity, locale));
	const suggestAvatar = () =>
		setIdentity((currentIdentity) => ({
			...currentIdentity,
			avatar: nextAskerPicture(currentIdentity.avatar)
		}));
	const suggestPassword = () => {
		const generatedPassword = generatePassword();
		setPassword(generatedPassword);
		setRepeatPassword(generatedPassword);
		// #2783: stays masked; the eye button shows it on purpose.
	};
	const suggestAll = () => {
		applyGeneratedUsername(nextAskerIdentity(identity, locale));
		suggestPassword();
	};

	/* Temporary join: mint the password once, keep it out of sight, and never
	   re-mint it on a re-render — a second password would silently invalidate
	   the account the person is already holding. `suggestPassword` is not
	   reused here because it also reveals both fields, which is the one thing
	   this path must not do. */
	useEffect(() => {
		if (!temporary) {
			/* Leaving the temporary path takes the minted password with it.
			   It used to stay in both fields, masked: the person then created
			   a permanent account with a password they had never seen and
			   could not recover, and the sentence warning them about that was
			   gone with the temporary mode (review on #1333, 2026-09-07). */
			if (passwordMinted) {
				setPassword('');
				setRepeatPassword('');
				setPasswordMinted(false);
			}
			return;
		}
		if (password) {
			return;
		}
		const generated = generatePassword();
		setPasswordMinted(true);
		setPassword(generated);
		setRepeatPassword(generated);
		setIsPasswordVisible(false);
		setIsRepeatPasswordVisible(false);
	}, [temporary, password, passwordMinted]);

	/* The password block is the only thing a temporary join hides. The identity
	   fields stay: the person still picks how they are called. */
	const showPasswordFields = !temporary;

	/* Fields take the surface they stand on instead of painting their own.
	   `orisoInputDesign` fills every input with `surfaceContainerLowest`, which
	   is white — right on a white page, a white box everywhere else: on the grey
	   M3 dialog and on the cream registration surface alike. Frank asked for it
	   in the dialog first and then explicitly for the empty password field too
	   (2026-09-04: "ändere es auch bitte in einem leeren Passwortfeld, weil da
	   hast du es nämlich nicht geändert"), so it applies to every field of this
	   screen, not only the compact one. */
	const surfaceSx = {
		'& .MuiOutlinedInput-root': { backgroundColor: 'transparent' }
	};
	const gap = (full: string) =>
		compact ? `${parseInt(full, 10) / 2}px` : full;
	const consentVisible = otherAnswersReady && isConsentSentenceResolved;
	useEffect(() => {
		onConsentVisibleChange?.(consentVisible);
	}, [consentVisible, onConsentVisibleChange]);
	const completionContent = useMemo(
		() =>
			dataProtection === 'checkbox' ? (
				<>
					<ConsentCompletionPanel
						visible={consentVisible}
						ariaLabel={t('chatFlyout.dataProtection')}
						checked={dataProtectionChecked}
						disabled={!isConsentSentenceResolved}
						onChange={() =>
							guardPrivacyNoticeToggle(
								() =>
									setAcceptedConsentBinding(
										dataProtectionChecked
											? null
											: currentConsentBinding
									),
								dataProtectionChecked
							)
						}
						label={
							<DataProtectionConsentLabel
								agency={agency}
								topic={mainTopic}
								onResolutionChange={setConsentResolution}
							/>
						}
					/>
					{otherAnswersReady &&
						(effectiveConsent.status === 'unavailable' ||
							platformSentenceUnavailable ||
							traegerSentenceUnrenderable) && (
							<Alert severity="error" sx={{ my: 1 }}>
								{t(
									traegerSentenceUnrenderable
										? 'registration.dataProtection.unrenderable'
										: 'registration.agency.legal.unavailable'
								)}
							</Alert>
						)}
				</>
			) : null,
		[
			effectiveConsent.status,
			traegerSentenceUnrenderable,
			platformSentenceUnavailable,
			dataProtection,
			otherAnswersReady,
			t,
			dataProtectionChecked,
			consentVisible,
			isConsentSentenceResolved,
			currentConsentBinding,
			guardPrivacyNoticeToggle,
			agency,
			mainTopic
		]
	);
	const inlineCompletion = useRegistrationCompletion(completionContent);

	return (
		<Box sx={{ maxWidth: 540, width: '100%', mx: 'auto', ...surfaceSx }}>
			{privacyNoticeDialog}
			<Box
				sx={{
					display: 'flex',
					gap: 2,
					alignItems: 'flex-start',
					justifyContent: 'space-between'
				}}
			>
				<Box sx={{ flex: 1, minWidth: 0 }}>
					{!compact && (
						<Typography
							component="h1"
							variant="h3"
							sx={registrationScreenTitleSx}
						>
							{t('registration.account.headline')}
						</Typography>
					)}
					{/* Compact: the container's own description already says why
					    the person is here, and the two sentences collided
					    (Frank, 2026-09-04: "cut off looks bad"). */}
					{!compact && (
						<Typography
							sx={{
								mt: '12px',
								...registrationScreenIntroSx
							}}
						>
							{t('registration.account.subline')}
						</Typography>
					)}
				</Box>
				<Box
					sx={{
						'flexShrink': 0,
						'mt': { xs: '8px', md: '4px' },
						'& > div': {
							width: { xs: 88, sm: 104 },
							height: { xs: 88, sm: 104 }
						}
					}}
				>
					<AnimalAvatar avatar={identity.avatar} size={104} />
				</Box>
			</Box>

			<Typography
				sx={{
					mt: gap('24px'),
					mb: '8px',
					...registrationScreenKickerSx
				}}
			>
				{t('registration.account.autoSuggest')}
			</Typography>
			<Box
				sx={{
					display: 'flex',
					flexWrap: 'nowrap',
					gap: 0.75,
					mb: gap('24px'),
					overflow: 'hidden',
					containerType: 'inline-size'
				}}
			>
				<IdentitySuggestButton
					icon={genUserIcon}
					label={t('registration.account.suggest.username')}
					onClick={suggestUsername}
				/>
				{/* A "suggest password" button next to no password field is an
				    offer that leads nowhere. Same for "all three" — it would
				    silently re-mint the hidden password the person already
				    holds. Only identity stays adjustable on a temporary join. */}
				{showPasswordFields && (
					<IdentitySuggestButton
						icon={genKeyIcon}
						label={t('registration.account.suggest.password')}
						onClick={suggestPassword}
					/>
				)}
				{askerPictureCanChange(identity.avatar) && (
					<IdentitySuggestButton
						icon={genAvatarIcon}
						label={t('registration.account.suggest.avatar')}
						onClick={suggestAvatar}
					/>
				)}
				{showPasswordFields && (
					<IdentitySuggestButton
						icon={genDiceIcon}
						label={
							<>
								<Box
									component="span"
									sx={{
										'display': 'none',
										'@container (min-width: 520px)': {
											display: 'inline'
										}
									}}
								>
									{t('registration.account.suggest.all')}
								</Box>
								<Box
									component="span"
									sx={{
										'display': 'inline',
										'@container (min-width: 520px)': {
											display: 'none'
										}
									}}
								>
									{t('registration.account.suggest.allShort')}
								</Box>
							</>
						}
						onClick={suggestAll}
					/>
				)}
			</Box>

			<OrisoTextField
				value={username}
				onChange={(event) => {
					if (!aliasEditable) return;
					const normalizedVal = event.target.value
						.toLowerCase()
						.replace(/[^a-z0-9_-]/g, '');
					if (normalizedVal === currentUsername.current) return;
					currentUsername.current = normalizedVal;
					setUsername(normalizedVal);
					setIdentity((current) =>
						withTypedAskerName(current, normalizedVal)
					);
				}}
				onBlur={() => setUsernameWasBlurred(true)}
				placeholder={t('registration.account.username.label')}
				helperText={usernameHelperText}
				error={usernameHasError}
				fullWidth
				autoComplete="username"
				inputProps={{
					'aria-label': t('registration.account.username.label'),
					'readOnly': !aliasEditable
				}}
				InputProps={{
					startAdornment: (
						<InputAdornment position="start">
							<PersonOutlineIcon
								sx={{ color: registrationMd3.onSurfaceVariant }}
							/>
						</InputAdornment>
					)
				}}
			/>
			{emailVisible && (
				<OrisoTextField
					value={email}
					onChange={(event) => setEmail(event.target.value)}
					onBlur={() => setEmailWasBlurred(true)}
					placeholder={t('registration.account.email.label')}
					helperText={emailHelperText}
					error={emailFeedback.hasError}
					type="email"
					fullWidth
					autoComplete="email"
					inputProps={{
						'aria-label': t('registration.account.email.label'),
						'aria-required': effectiveEmailRequired
					}}
					InputProps={{
						startAdornment: (
							<InputAdornment position="start">
								<EmailOutlinedIcon
									sx={{
										color: registrationMd3.onSurfaceVariant
									}}
								/>
							</InputAdornment>
						)
					}}
					sx={{ mt: gap('20px') }}
				/>
			)}
			{emailVisible && (
				<FormGroup sx={{ mt: '4px' }}>
					<FormControlLabel
						sx={{ alignItems: 'flex-start' }}
						control={
							<Checkbox
								checked={twoFactorAuthEnabled}
								onClick={() =>
									setTwoFactorAuthEnabled(
										!twoFactorAuthEnabled
									)
								}
								inputProps={{
									'aria-label': t(
										'registration.account.twoFactorAuth.label'
									)
								}}
								sx={{ mt: '-9px' }}
							/>
						}
						label={
							<Typography>
								{t('registration.account.twoFactorAuth.label')}
							</Typography>
						}
					/>
				</FormGroup>
			)}
			{showPasswordFields ? (
				<>
					<OrisoTextField
						value={password}
						onChange={(event) => setPassword(event.target.value)}
						placeholder={t('registration.account.password.label')}
						type={isPasswordVisible ? 'text' : 'password'}
						fullWidth
						autoComplete="new-password"
						inputProps={{
							'aria-label': t(
								'registration.account.password.label'
							)
						}}
						InputProps={{
							startAdornment: (
								<InputAdornment position="start">
									<VpnKeyOutlinedIcon
										sx={{
											color: registrationMd3.onSurfaceVariant
										}}
									/>
								</InputAdornment>
							),
							endAdornment: (
								<InputAdornment position="end">
									<IconButton
										onClick={() =>
											setIsPasswordVisible(
												!isPasswordVisible
											)
										}
										edge="end"
										aria-label={t(
											isPasswordVisible
												? 'login.password.hide'
												: 'login.password.show'
										)}
										title={t(
											isPasswordVisible
												? 'login.password.hide'
												: 'login.password.show'
										)}
										sx={visibilityButtonSx}
									>
										{isPasswordVisible ? (
											<VisibilityOffIcon />
										) : (
											<VisibilityIcon />
										)}
									</IconButton>
								</InputAdornment>
							)
						}}
						sx={{ mt: gap('24px') }}
					/>
					<PasswordRuleChips password={password} />
					<OrisoTextField
						value={repeatPassword}
						onChange={(event) =>
							setRepeatPassword(event.target.value)
						}
						placeholder={t(
							'registration.account.repeatPassword.label'
						)}
						type={isRepeatPasswordVisible ? 'text' : 'password'}
						error={repeatPasswordMismatch}
						helperText={
							repeatPasswordMismatch
								? t('registration.account.repeatPassword.error')
								: repeatPasswordMatches
									? t(
											'registration.account.repeatPassword.success'
										)
									: undefined
						}
						FormHelperTextProps={
							repeatPasswordMatches
								? { className: 'orisoFieldFeedback--success' }
								: undefined
						}
						fullWidth
						autoComplete="new-password"
						inputProps={{
							'aria-label': t(
								'registration.account.repeatPassword.label'
							)
						}}
						InputProps={{
							startAdornment: (
								<InputAdornment position="start">
									<VpnKeyOutlinedIcon
										sx={{
											color: registrationMd3.onSurfaceVariant
										}}
									/>
								</InputAdornment>
							),
							endAdornment: (
								<InputAdornment position="end">
									<IconButton
										onClick={() =>
											setIsRepeatPasswordVisible(
												!isRepeatPasswordVisible
											)
										}
										edge="end"
										aria-label={t(
											isRepeatPasswordVisible
												? 'login.password.hide'
												: 'login.password.show'
										)}
										title={t(
											isRepeatPasswordVisible
												? 'login.password.hide'
												: 'login.password.show'
										)}
										sx={visibilityButtonSx}
									>
										{isRepeatPasswordVisible ? (
											<VisibilityOffIcon />
										) : (
											<VisibilityIcon />
										)}
									</IconButton>
								</InputAdornment>
							)
						}}
						sx={[
							{ mt: gap('20px') },
							repeatPasswordMatches ? orisoSuccessFieldSx : {}
						]}
					/>
				</>
			) : (
				/* Temporary join: no password block, and one thing said clearly.

				   Frank corrected the first wording, 2026-09-04: a temporary
				   guest is not crippled. A password IS minted in the background,
				   the chat session is real, they write normally and their
				   messages stay for everyone else. The single consequence is
				   that the session is dropped when the browser closes.

				   That is worth an attention treatment rather than a quiet grey
				   note — it is the one fact the person cannot discover later,
				   and today's live-chat invite path never states it at all. */
				<Box
					role="note"
					sx={{
						mt: gap('20px'),
						p: '14px 16px',
						borderRadius: '12px',
						display: 'flex',
						gap: 1.5,
						alignItems: 'flex-start',
						bgcolor: registrationMd3.surfaceContainerLow,
						color: registrationMd3.onSurface,
						border: `1px solid ${registrationMd3.error}`,
						borderLeftWidth: 4
					}}
				>
					<ErrorOutlineIcon
						sx={{
							color: registrationMd3.error,
							fontSize: 22,
							flexShrink: 0,
							mt: '1px'
						}}
					/>
					<Box>
						<Typography
							sx={{
								fontSize: 14,
								lineHeight: 1.45,
								fontWeight: 700,
								mb: '2px'
							}}
						>
							{t(
								'registration.account.temporary.title',
								'Diese Sitzung endet, wenn Sie den Browser schließen.'
							)}
						</Typography>
						<Typography sx={{ fontSize: 14, lineHeight: 1.5 }}>
							{t(
								'registration.account.temporary.note',
								'Bis dahin schreiben Sie ganz normal, und Ihre Nachrichten bleiben für die anderen erhalten. Sie selbst können danach nicht mehr in dieses Gespräch zurück.'
							)}
						</Typography>
					</Box>
				</Box>
			)}
			{dataProtection === 'snackbar' ? (
				/* Live chat only. Same spot in the column the checkbox holds,
				   because that is where a reader looks for it — the box is
				   gone, the statement is not (ORISO-Frontend#1341, item 5). */
				<DataProtectionSnackbar sx={{ mt: gap('20px') }} />
			) : (
				inlineCompletion
			)}
		</Box>
	);
};
