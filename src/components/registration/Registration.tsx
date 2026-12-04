import { isContextEmailCollectionAllowed } from '../../utils/askerAccountPolicy';
import { getCounsellingDpaNotification } from '../../utils/counsellingDpaNotification';
import { Avatar, Box, Button, Chip, Link, Typography } from '@mui/material';
import * as React from 'react';
import {
	useState,
	useEffect,
	useContext,
	useCallback,
	useMemo,
	useSyncExternalStore,
	FormEvent
} from 'react';
import {
	Navigate,
	useNavigate,
	useLocation,
	useParams,
	Link as RouterLink
} from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { Helmet } from 'react-helmet';
import { StageLayout } from '../../components/stageLayout/StageLayout';
import { RegistrationHandover } from '../app/registrationLoader/RegistrationHandover';
import { StepTransition } from '../transition/StepTransition';
import {
	HandoverDepartment,
	rememberHandoverDepartment,
	rememberHandoverGroupJoin,
	toHandoverDepartment
} from '../app/registrationLoader/handoverDepartment';
import {
	rememberJourneyHandover,
	useJourneyHandoverCopy
} from '../app/registrationLoader/journeyHandover';
import {
	markHandoverMilestone,
	resetHandoverProgress
} from '../app/registrationLoader/handoverProgress';
import { warmAppChunks, warmWhenIdle } from '../app/appChunks';
import useIsFirstVisit from '../../utils/useIsFirstVisit';
import {
	RegistrationContext,
	TenantContext,
	registrationSessionStorageKey,
	RegistrationData,
	NotificationsContext,
	NOTIFICATION_TYPE_ERROR,
	LocaleContext
} from '../../globalState';
import { GlobalComponentContext } from '../../globalState/provider/GlobalComponentContext';
import {
	redirectToApp,
	redirectToLogin,
	getPostRegistrationGroupChatId,
	getPostRegistrationSessionId,
	POST_REGISTRATION_LOADER_KEY
} from '../../components/registration/autoLogin';
import { PreselectionBox } from './preselectionBox/PreselectionBox';
import { endpoints } from '../../resources/scripts/endpoints';
import { apiGetTopicsData } from '../../api/apiGetTopicsData';
import {
	accountExistsAfterTimeout,
	apiGetAskerSessionList,
	apiPostRegistration,
	autoLoginWithDeadline
} from '../../api';
import { useAppConfig } from '../../hooks/useAppConfig';
import { toSameOriginRoute } from '../stageLayout/stageLayoutRoutes';
import { routePathNames } from '../../resources/scripts/config';
import { REGISTRATION_DATA_VALIDATION } from './registrationDataValidation';
import {
	getRegistrationValidationFields,
	getConsultantDirectLinkTopicIds,
	getPreviousStepUrl
} from './registrationSteps';
import { getUrlParameter } from '../../utils/getUrlParameter';
import { withAgencyLinkReferer } from '../sessionsList/agencyLinkLabel';
import { resolveRegistrationConsultingType } from './resolveRegistrationConsultingType';
import { UrlParamsContext } from '../../globalState/provider/UrlParamsProvider';
import { RegistrationHeader } from './registrationHeader/RegistrationHeader';
import { RegistrationTopicSearch } from './topicSearch/RegistrationTopicSearch';
import {
	RegistrationTopicSearchApi,
	RegistrationTopicSearchContext
} from './topicSearch/RegistrationTopicSearchContext';
import { RegistrationStepNav } from './registrationStepNav/RegistrationStepNav';
import { RegistrationFooter } from '../registrationFooter/RegistrationFooter';
import { RegistrationCompletionProvider } from './consentCompletion/RegistrationCompletionContext';
import { HandoverGateButton } from '../app/registrationLoader/HandoverGateButton';
import {
	getRegistrationTopicDisplay,
	getRegistrationTopicIconForGroup,
	registrationDisabledButtonSx,
	registrationMd3
} from './registrationDesign/registrationDesign';
import { clearAccountDataDraft } from './accountData/accountDataDraft';
import { stageAccountCreatedLogin } from './accountCreatedLogin';
import {
	clearRegistrationSubmitting,
	getTemporaryAccountAwaitingLogin,
	isRegistrationSubmitting,
	markRegistrationSubmitting,
	setTemporaryAccountAwaitingLogin,
	subscribeRegistrationSubmitting
} from './registrationSubmission';
import ArrowBackRoundedIcon from '@mui/icons-material/ArrowBackRounded';
import ArrowForwardRoundedIcon from '@mui/icons-material/ArrowForwardRounded';
import CloseRoundedIcon from '@mui/icons-material/CloseRounded';
import PlaceRoundedIcon from '@mui/icons-material/PlaceRounded';
import { GroupInviteEntry } from './groupInviteEntry/GroupInviteEntry';
import { useGroupInviteGuestAccountMode } from './groupInviteEntry/useGroupInviteGuestAccountMode';
import { useGroupJoinHandoverCopy } from '../groupChat/groupJoinHandoverCopy';
import {
	GroupInviteInvalid,
	GroupInviteLoadError,
	GroupInviteLoading
} from './groupInviteEntry/GroupInviteLoadError';
import {
	getGroupInviteLoginProps,
	getGroupJoin,
	isGroupInviteRefusal,
	resolveGroupInviteEntry
} from './groupInviteEntry/groupInviteEntryState';
import { parseGroupChatInviteId } from '../groupChat/groupChatInviteLink';
import { TemporaryJoinToggle } from './TemporaryJoinToggle';
import { textIn } from '../journey/journeyModel';
import {
	nextShownStepName,
	successorOfVisited,
	useShownSteps
} from './process/useShownSteps';
import { checkInPayload } from './process/checkInRequest';
import { journeyStepsOf } from './process/stepConditions';
import { CENTRE_REFUSED_STATE, isCentreRefusal } from './process/centreRefusal';
import { registrationEntry } from './process/registrationEntry';
import { centreBoundDemographics } from './process/checkInSteps';
import { AGENCY_STEP, POSTCODE_STEP } from './process/checkInPlan';

/**
 * This type of registration is currently not supporting:
 * - autoSelectPostcode because its loaded over the consultingType and
 *
 * MultiTenancy:
 * Each consultingType in mongodb has stored the tenant id (One to One Relation) -> Tenant URL could load by consultingType by tenant alternative only one consultingType exits
 * MultiTenancyWithSingleDomain:
 * Each consultintType in mongodb has stored the tenant id but this relation could not be loaded because no idea which consultingType settings to load before agency is selected
 * For Caritas there is no consultingType tenant relation and every tenant could have different consultingType depending on agency. So before agency is selected no idea which consultingType settings to load before agency is selected
 * @constructor
 */

const registrationMaxStepSessionStorageKey = 'registrationMaxStepReached';

/** Steps the stepper names and draws itself. */
const PLATFORM_STEPPER_NAMES = new Set([
	'topic-selection',
	'zipcode',
	'agency-selection',
	'age',
	'state',
	'account-data'
]);

/**
 * Clears what the finished registration left behind and asks the app for the
 * welcome animation. Every write is best-effort: Web Storage throws when it is
 * disabled or full, and the account exists either way — a person must not be
 * held back from their counselling session because a browser refused to forget
 * a draft. The in-memory draft is cleared outside the guard; it cannot throw.
 */
const forgetRegistrationDraft = () => {
	clearAccountDataDraft();
	try {
		sessionStorage.removeItem(registrationSessionStorageKey);
		sessionStorage.removeItem(registrationMaxStepSessionStorageKey);
		// Skip the manual "registration successful" overlay: flag the app to
		// play the welcome loading animation and go straight into the chat
		// room (autoLogin already ran inside apiPostRegistration).
		sessionStorage.setItem(POST_REGISTRATION_LOADER_KEY, 'true');
	} catch {
		/* non-fatal — the app still opens, just without the animation */
	}
};

export const Registration = () => {
	const { t, i18n } = useTranslation([
		'common',
		'consultingTypes',
		'agencies'
	]);
	const settings = useAppConfig();
	const isFirstVisit = useIsFirstVisit();
	const location = useLocation();
	const navigate = useNavigate();
	const { step, topicSlug } = useParams<{
		step?: string;
		topicSlug?: string;
	}>();

	// Build an absolute step URL from the route params (replaces v5's
	// generatePath(useRouteMatch().path, …)). No/`welcome` step → the bare
	// registration path (which then redirects to the first step).
	const makeStepUrl = useCallback(
		(stepName?: string | null) => {
			const base = topicSlug
				? `/${topicSlug}/registration`
				: '/registration';
			return stepName && stepName !== 'welcome'
				? `${base}/${stepName}${location.search}`
				: `${base}${location.search}`;
		},
		[topicSlug, location.search]
	);

	const { Stage } = useContext(GlobalComponentContext);
	const { addNotification } = useContext(NotificationsContext);
	const {
		disabledNextButton,
		setDisabledNextButton,
		updateRegistrationData,
		registrationData,
		availableSteps: allSteps,
		checkInJourney,
		stepsMatchTopic,
		registrationConsultingType,
		hasRegistrationDataError,
		retryRegistrationData
	} = useContext(RegistrationContext);
	const { consultant: preselectedConsultant, agency: urlParamsAgency } =
		useContext(UrlParamsContext);
	const { tenant } = useContext(TenantContext);
	const { locale } = useContext(LocaleContext);

	const [stepData, setStepData] = useState<Partial<RegistrationData>>({});
	/* A check-in step shows only while its condition holds (ADR-040). What the current step holds
	   counts already, so "Weiter" goes to the right step. */
	const availableSteps = useShownSteps(allSteps, {
		mainTopicId: (stepData.mainTopic ?? registrationData?.mainTopic)?.id,
		topicIds: stepData.topicIds ?? registrationData?.topicIds,
		processAnswers:
			stepData.processAnswers ?? registrationData?.processAnswers
	});
	/* Read from the submission module, not held here: this screen is remounted
	   while the account is being created (see `registrationSubmission`), and
	   local state starts over at `false` — putting the account form, password
	   and all, back in front of someone who has already registered.

	   Subscribed rather than sampled once, because the submit can also *fail*
	   after such a remount: the `catch` then runs in the closure of the screen
	   that is gone, and a screen holding a stale `true` would keep the handover
	   up with no way back to the form. */
	const isRegistering = useSyncExternalStore(
		subscribeRegistrationSubmitting,
		isRegistrationSubmitting,
		isRegistrationSubmitting
	);
	// Set by the topic step while mounted; the header shows the search only then.
	const [topicSearch, setTopicSearch] =
		useState<RegistrationTopicSearchApi | null>(null);
	const [clearSelectionVersion, setClearSelectionVersion] =
		useState<number>(0);

	/* Temporary join (ORISO-Frontend#1289).

	   A `gcid` in the URL means an invitation link brought this person to a
	   group chat, and for that entry there is a second, equal way on: join now
	   without ever choosing a password. The choice only exists on the account
	   step — that is where the password lives — and only for a link entry, so
	   nothing about the ordinary four-step registration changes.

	   Kept in component state rather than in the registration session storage:
	   it is a decision about *this* screen, not a value that is registered, and
	   the account draft already carries the minted password across steps. */
	const groupChatId = getPostRegistrationGroupChatId(location.search);
	const inviteAgencyId = new URLSearchParams(location.search).get('aid');
	const isAccountDataStep = step === 'account-data';
	/* UserService#1662: the circle's guest account mode decides which way in
	   is offered: TEMPORARY only without an account, PERMANENT only with
	   one, GUEST_CHOOSES both. `undefined` while it loads. */
	const circleGuestAccountMode = useGroupInviteGuestAccountMode(
		groupChatId,
		inviteAgencyId
	);
	const circleGuestChooses = circleGuestAccountMode === 'GUEST_CHOOSES';
	/* The backend accepts `temporary` only with a valid group invite
	   (UserService#1247): no `aid`, or another agency, is an ordinary
	   registration without this way on. */
	const canJoinTemporarily =
		isAccountDataStep &&
		circleGuestAccountMode !== undefined &&
		circleGuestAccountMode !== 'PERMANENT' &&
		Boolean(
			getGroupJoin({
				gcid: groupChatId,
				aid: inviteAgencyId,
				agencyId: registrationData?.agency?.id
			})
		);
	/* A group link without the Beratungsstelle id (`aid`) cannot be joined
	   without an account: the backend refuses `temporary` then. The toggle
	   stays visible but disabled, with the reason beside it, so the person
	   is not left wondering why the option from the invite is missing. */
	const inviteLinkIncomplete =
		isAccountDataStep &&
		Boolean(parseGroupChatInviteId(groupChatId)) &&
		!inviteAgencyId?.trim();
	const showTemporaryToggle =
		(canJoinTemporarily && circleGuestChooses) || inviteLinkIncomplete;
	const [temporaryJoinChosen, setTemporaryJoinChosen] =
		useState<boolean>(false);
	const temporaryJoin =
		canJoinTemporarily &&
		!inviteLinkIncomplete &&
		(circleGuestAccountMode === 'TEMPORARY' || temporaryJoinChosen);
	const temporaryToggleLabel = temporaryJoin
		? t('registration.account.temporary.toggleOff')
		: t('registration.account.temporary.toggleOn');
	const temporaryToggleHint = inviteLinkIncomplete
		? t('registration.account.temporary.incompleteLink')
		: undefined;
	/* The way on is the same action either way — only what it is called
	   changes, because "Registrieren" would name something that is not
	   happening. */
	const primaryActionLabel = temporaryJoin
		? t('registration.account.temporary.join')
		: t('registration.register');
	const toggleTemporaryJoin = useCallback(
		() => setTemporaryJoinChosen((chosen) => !chosen),
		[]
	);

	/* Correction (#1499): the comment above describes the fallback only. The
	   #1289 link variant — no stepper, no chips — is `GroupInviteEntry`, shown
	   when the link also names the agency (`aid`) and the topic follows from
	   it. Without that the four steps below still run, with this toggle. */
	const inviteEntry = resolveGroupInviteEntry({
		gcid: groupChatId,
		aid: inviteAgencyId,
		agency:
			urlParamsAgency &&
			String(urlParamsAgency.id) === inviteAgencyId?.trim()
				? urlParamsAgency
				: null,
		mainTopic: registrationData?.mainTopic,
		stepNames: availableSteps.map(({ name }) => name),
		consultingTypeReady:
			!urlParamsAgency?.consultingType ||
			registrationConsultingType != null
	});
	/* Someone joining the group through the steps sees the group's words
	   while the registration runs, not the counselling enquiry's (#1499). */
	const groupJoinHandoverCopy = useGroupJoinHandoverCopy();
	const journeyHandoverCopy = useJourneyHandoverCopy(
		checkInJourney?.handover
	);
	/* The entry opens on 0a (temporary join); "Konto anlegen" leads to 0b. */
	const [inviteWithAccount, setInviteWithAccount] = useState<boolean>(false);
	const [inviteRefused, setInviteRefused] = useState<boolean>(false);
	/* The minted password is never shown, so nobody can log in again once the
	   browser is closed; the backend deletes such an account later
	   (ORISO-UserService#1001). */
	const entryTemporary =
		circleGuestAccountMode === 'TEMPORARY' ||
		(circleGuestChooses && !inviteWithAccount);
	const joinsTemporarily =
		inviteEntry === 'entry' ? entryTemporary : temporaryJoin;
	const toggleInviteWithAccount = useCallback(
		() => setInviteWithAccount((withAccount) => !withAccount),
		[]
	);

	const checkForStepsWithMissingMandatoryFields =
		useCallback((): number[] => {
			return availableSteps.reduce<number[]>(
				(missingSteps, step, currentIndex) => {
					if (
						step?.mandatoryFields?.some(
							(mandatoryField) =>
								registrationData?.[mandatoryField] === undefined
						)
					) {
						return [...missingSteps, currentIndex];
					}
					return missingSteps;
				},
				[]
			);
		}, [availableSteps, registrationData]);

	const currStepIndex = useMemo(
		() => availableSteps.findIndex(({ name }) => name === step),
		[availableSteps, step]
	);

	/* Highest step the user has reached so far (prototype parity): the stepper
	   is clickable back AND forth up to this step, so users can freely move
	   between steps without losing anything. Persisted per tab so a reload
	   within the registration keeps the reached range. */
	const [maxReachedStepName, setMaxReachedStepName] = useState<string | null>(
		() => {
			try {
				return sessionStorage.getItem(
					registrationMaxStepSessionStorageKey
				);
			} catch {
				return null;
			}
		}
	);

	const persistMaxReachedStepName = useCallback((name: string | null) => {
		setMaxReachedStepName(name);
		try {
			if (name) {
				sessionStorage.setItem(
					registrationMaxStepSessionStorageKey,
					name
				);
			} else {
				sessionStorage.removeItem(registrationMaxStepSessionStorageKey);
			}
		} catch {
			/* non-fatal — navigation still works, just not across reloads */
		}
	}, []);

	const maxReachedStepIndex = useMemo(() => {
		const storedIndex = availableSteps.findIndex(
			({ name }) => name === maxReachedStepName
		);
		return Math.max(storedIndex, currStepIndex);
	}, [availableSteps, maxReachedStepName, currStepIndex]);

	useEffect(() => {
		if (currStepIndex < 0) {
			return;
		}
		const storedIndex = availableSteps.findIndex(
			({ name }) => name === maxReachedStepName
		);
		if (currStepIndex > storedIndex) {
			persistMaxReachedStepName(availableSteps[currStepIndex].name);
		}
	}, [
		availableSteps,
		currStepIndex,
		maxReachedStepName,
		persistMaxReachedStepName
	]);

	// The step form renders only for a real step; bare /registration (no/unknown
	// :step) redirects to the first step — dev's stabilized entry, no separate
	// welcome screen.
	const activeStep = availableSteps[currStepIndex];

	const [visitedSteps, setVisitedSteps] = useState<string[]>([]);
	if (activeStep && visitedSteps.at(-1) !== activeStep.name) {
		setVisitedSteps([...visitedSteps, activeStep.name]);
	}
	const hiddenStepSuccessor =
		nextShownStepName(allSteps, availableSteps, step) ??
		successorOfVisited(availableSteps, visitedSteps);

	const checkInStepperLabels = useMemo(
		() =>
			availableSteps.flatMap(({ name, journeyStep }) => {
				const label =
					textIn(journeyStep?.title, i18n.language || 'de') ||
					textIn(
						journeyStep?.questions?.[0]?.label,
						i18n.language || 'de'
					);
				return journeyStep && label && !PLATFORM_STEPPER_NAMES.has(name)
					? [
							{
								name,
								label,
								kind:
									journeyStep.kind === 'rating'
										? ('rating' as const)
										: journeyStep.kind === 'panel'
											? ('panel' as const)
											: ('question' as const)
							}
						]
					: [];
			}),
		[availableSteps, i18n.language]
	);

	const firstStepUrl = useMemo(
		() => makeStepUrl(availableSteps[0]?.name || 'topic-selection'),
		[availableSteps, makeStepUrl]
	);

	const toLogin = settings.urls?.toLogin;
	const loginRoute =
		(toLogin && toSameOriginRoute(toLogin)) || routePathNames.login;
	const [prevStepUrl, nextStepUrl] = useMemo(() => {
		const nextStepName = availableSteps[currStepIndex + 1]?.name;
		return [
			getPreviousStepUrl(
				availableSteps,
				currStepIndex,
				makeStepUrl,
				loginRoute
			),
			nextStepName ? makeStepUrl(nextStepName) : null
		];
	}, [availableSteps, currStepIndex, makeStepUrl, loginRoute]);

	/* On the step that ends in "Registrieren", fetch the app's code while the
	   person types, so the waiting room after the document load is not held
	   up by downloads (#1219). Idle time only: the form comes first. */
	const onLastStep = inviteEntry === 'entry' || !nextStepUrl;
	useEffect(
		() => (onLastStep ? warmWhenIdle(warmAppChunks) : undefined),
		[onLastStep]
	);

	const mergedRegistrationData = useMemo(
		() => ({
			...registrationData,
			...stepData
		}),
		[registrationData, stepData]
	);

	/* A catalogue topic (one with an `icon`) arrives in the language it was
	   fetched in. When the visitor switches language, fetch it again so the
	   summary follows the switch. Only a fetched match counts as done; a failed
	   fetch keeps the old copy and is tried again on the next step. */
	const catalogueTopicId = mergedRegistrationData.mainTopic?.icon
		? mergedRegistrationData.mainTopic.id
		: undefined;
	const [topicCopyLocale, setTopicCopyLocale] = useState(locale);
	useEffect(() => {
		if (catalogueTopicId === undefined || topicCopyLocale === locale) {
			return undefined;
		}
		let cancelled = false;
		(async () => {
			// LocaleProvider writes the `lang` cookie in its own effect, after this one.
			await Promise.resolve();
			const topics = await apiGetTopicsData().catch(() => undefined);
			const fresh = topics?.find(
				(topic) => topic.id === catalogueTopicId
			);
			if (cancelled || !fresh) return;
			setTopicCopyLocale(locale);
			updateRegistrationData?.({ mainTopic: fresh });
			// A pick not yet committed lives in stepData, which wins the merge.
			setStepData((pending) =>
				pending.mainTopic?.id === fresh.id
					? { ...pending, mainTopic: fresh }
					: pending
			);
		})();
		return () => {
			cancelled = true;
		};
	}, [
		catalogueTopicId,
		currStepIndex,
		locale,
		topicCopyLocale,
		updateRegistrationData
	]);
	// Same data the payload reads, so the copy and the request agree.
	const joinsTheGroup =
		getGroupJoin({
			gcid: groupChatId,
			aid: inviteAgencyId,
			agencyId: mergedRegistrationData.agency?.id
		}) !== undefined;

	const selectedTopic = mergedRegistrationData.mainTopic;
	const selectedAgency = mergedRegistrationData.agency;
	/* The waiting room's legal links open the chosen counselling centre's
	   documents, before and after the document load (ADR-022). */
	const handoverDepartment: HandoverDepartment | null = toHandoverDepartment(
		mergedRegistrationData
	);
	const selectedTopicLabel =
		(selectedTopic
			? getRegistrationTopicDisplay(selectedTopic, locale).title
			: null) ||
		selectedTopic?.name ||
		null;
	const selectedTopicIcon = selectedTopic
		? mergedRegistrationData.topicIcon ||
			getRegistrationTopicIconForGroup(
				selectedTopic,
				mergedRegistrationData.topicGroupId
			)
		: undefined;
	const selectedPrefix = t('registration.selectedLabel');
	const noneSelectedLabel = t('registration.noneSelected');
	const footerEmptyLabel =
		step === 'topic-selection'
			? t('registration.topicInstruction')
			: noneSelectedLabel;

	/* Navigating between steps must never discard what was entered: merge the
	   current step's data into the registration context instead of throwing it
	   away (prototype parity — moving back and forth keeps every value). */
	const commitStepData = useCallback(() => {
		updateRegistrationData(stepData);
		setStepData({});
	}, [updateRegistrationData, stepData]);

	/* The chosen topic picks the journey, whose steps load after "Weiter": wait for them, or the
	   person would skip the steps the new journey asks right after the topic. */
	const [advanceFromTopic, setAdvanceFromTopic] = useState(false);
	const onNextClick = useCallback(() => {
		commitStepData();
		if (step === 'topic-selection') {
			setAdvanceFromTopic(true);
			return;
		}
		if (nextStepUrl) {
			navigate(nextStepUrl);
		}
	}, [commitStepData, navigate, nextStepUrl, step]);

	useEffect(() => {
		if (!advanceFromTopic || stepsMatchTopic === false) return;
		setAdvanceFromTopic(false);
		const at = availableSteps.findIndex(
			(candidate) => candidate.name === 'topic-selection'
		);
		const next = at < 0 ? undefined : availableSteps[at + 1]?.name;
		if (next) navigate(makeStepUrl(next));
	}, [
		advanceFromTopic,
		stepsMatchTopic,
		availableSteps,
		navigate,
		makeStepUrl
	]);

	const onPrevClick = useCallback(() => {
		commitStepData();
	}, [commitStepData]);

	const onClearSelection = useCallback(() => {
		setStepData({});
		setClearSelectionVersion((version) => version + 1);
		setDisabledNextButton?.(true);
		updateRegistrationData({
			mainTopic: undefined,
			mainTopicId: undefined,
			topic: undefined,
			topicId: undefined,
			topicGroupId: undefined,
			topicIcon: undefined,
			agency: undefined,
			agencyId: undefined,
			registrationRef: undefined,
			...centreBoundDemographics(checkInJourney)
		});
		navigate(makeStepUrl('topic-selection'));
	}, [
		navigate,
		makeStepUrl,
		setDisabledNextButton,
		updateRegistrationData,
		checkInJourney
	]);

	const onClearPostcodeSelection = useCallback(() => {
		setStepData({});
		setDisabledNextButton?.(true);
		updateRegistrationData({
			zipcode: undefined,
			agency: undefined,
			agencyId: undefined,
			registrationRef: undefined,
			...centreBoundDemographics(checkInJourney)
		});
		const postcodeScreen = availableSteps.find(
			({ name, members }) =>
				name === POSTCODE_STEP ||
				members?.some((member) => member.name === POSTCODE_STEP)
		);
		navigate(makeStepUrl(postcodeScreen?.name ?? POSTCODE_STEP));
	}, [
		availableSteps,
		navigate,
		makeStepUrl,
		setDisabledNextButton,
		updateRegistrationData,
		checkInJourney
	]);

	const footerChips = useMemo<RegistrationFooterChipItem[]>(() => {
		const chips: RegistrationFooterChipItem[] = [];

		if (selectedTopicLabel) {
			chips.push({
				key: 'topic',
				label: selectedTopicLabel,
				icon: selectedTopicIcon,
				onDelete: onClearSelection
			});
		} else if (selectedAgency?.name) {
			chips.push({
				key: 'agency',
				label: selectedAgency.name,
				onDelete: onClearSelection
			});
		}

		if (
			REGISTRATION_DATA_VALIDATION.zipcode.validation(
				mergedRegistrationData.zipcode
			)
		) {
			chips.push({
				key: 'zipcode',
				label: mergedRegistrationData.zipcode,
				iconNode: <PlaceRoundedIcon />,
				fixed: true,
				onDelete: onClearPostcodeSelection
			});
		}

		return chips;
	}, [
		mergedRegistrationData.zipcode,
		onClearPostcodeSelection,
		onClearSelection,
		selectedAgency?.name,
		selectedTopicIcon,
		selectedTopicLabel
	]);

	/** Header chips are the same picks, plus the a11y label the chip row needs. */
	const headerChips = useMemo(
		() =>
			footerChips.map((chip) => ({
				...chip,
				deleteAriaLabel: t('registration.selection.remove', {
					label: chip.label
				})
			})),
		[footerChips, t]
	);

	/* Forward navigation is additionally capped by data validity: once an
	   earlier step's mandatory value was cleared (chip ✕), later steps stop
	   being clickable until the flow is completed again. The missing step
	   itself stays clickable so it can be fixed directly. */
	const maxNavigableStepIndex = useMemo(() => {
		const firstMissingIndex = availableSteps.findIndex(
			({ mandatoryFields }, index) =>
				index < maxReachedStepIndex &&
				mandatoryFields?.some(
					(field) => mergedRegistrationData?.[field] === undefined
				)
		);
		return firstMissingIndex >= 0
			? Math.min(maxReachedStepIndex, firstMissingIndex)
			: maxReachedStepIndex;
	}, [availableSteps, maxReachedStepIndex, mergedRegistrationData]);

	/* Every step already reached is clickable — back AND forth (prototype
	   parity). The missing-mandatory-fields effect below still bounces the
	   user back if an earlier step was cleared in the meantime. */
	const clickableStepperStepNames = useMemo(
		() =>
			availableSteps
				.filter(
					(_, index) =>
						index <= maxNavigableStepIndex &&
						index !== currStepIndex
				)
				.map(({ name }) => name),
		[availableSteps, maxNavigableStepIndex, currStepIndex]
	);

	const onStepperClick = useCallback(
		(targetStepName: string) => {
			const targetStepIndex = availableSteps.findIndex(
				({ name }) => name === targetStepName
			);

			if (
				targetStepIndex < 0 ||
				targetStepIndex > maxNavigableStepIndex
			) {
				return;
			}

			commitStepData();
			navigate(makeStepUrl(targetStepName));
		},
		[
			availableSteps,
			maxNavigableStepIndex,
			commitStepData,
			navigate,
			makeStepUrl
		]
	);

	useEffect(() => {
		// The invite entry asks for nothing the steps would bounce back to.
		if (inviteEntry === 'entry' || inviteEntry === 'pending') {
			return;
		}
		// Check if mandatory fields from previous steps are missing
		const missingPreviousSteps = checkForStepsWithMissingMandatoryFields()
			.sort()
			.filter((missingStep) => missingStep < currStepIndex);

		if (missingPreviousSteps.length > 0) {
			navigate(
				makeStepUrl(availableSteps[missingPreviousSteps[0]]?.name)
			);
		}
	}, [
		availableSteps,
		checkForStepsWithMissingMandatoryFields,
		navigate,
		makeStepUrl,
		currStepIndex,
		inviteEntry
	]);

	useEffect(() => {
		if (
			!getUrlParameter('cid') ||
			step !== 'topic-selection' ||
			!nextStepUrl
		) {
			return;
		}

		const topicIds = getConsultantDirectLinkTopicIds(
			preselectedConsultant,
			registrationData?.agency
		);
		if (
			topicIds.length === 1 &&
			registrationData?.mainTopic?.id === topicIds[0]
		) {
			navigate(nextStepUrl, { replace: true });
		}
	}, [
		step,
		nextStepUrl,
		navigate,
		preselectedConsultant,
		registrationData?.agency,
		registrationData?.mainTopic?.id
	]);

	const onRegisterClick = useCallback(() => {
		// Prevent multiple clicks
		if (isRegistering) {
			return;
		}

		const mergedData = {
			...registrationData,
			...stepData
		};
		const selectedTopic = mergedData.topic || mergedData.mainTopic;
		rememberHandoverDepartment(toHandoverDepartment(mergedData));
		const groupJoin = getGroupJoin({
			gcid: groupChatId,
			aid: inviteAgencyId,
			agencyId: mergedData.agency?.id
		});
		/* The app after the load shows the same words as this frame (#1219). */
		rememberHandoverGroupJoin(Boolean(groupJoin));
		rememberJourneyHandover(groupJoin ? null : checkInJourney?.handover);
		/* Everything after a login that worked — the first one after the
		   registration or a repeated one (#1941). */
		const enterApp = async () => {
			markHandoverMilestone('signedIn');
			/* Best-effort, every one of them: Web Storage throws when
			   it is disabled or full (Safari's private mode is the
			   classic), and none of this is worth not arriving in the
			   app for. The welcome animation is the only thing lost,
			   and only if its key is the one that failed. */
			forgetRegistrationDraft();
			let sessionId: string | undefined;
			try {
				sessionId = getPostRegistrationSessionId(
					await apiGetAskerSessionList()
				);
			} catch {
				sessionId = undefined;
			}
			markHandoverMilestone('sessions');
			/* Keep a document load for both registration handover and
			   the browser's password-save signal (#1208, #1402).
			   A client-side transition can leave the submitted form
			   painted while the app URL already shows. The welcome
			   animation survives via POST_REGISTRATION_LOADER_KEY. */
			/* A link the registration did not accept (another agency)
			   joins no group afterwards either: no `gcid` for the app,
			   so assignment and copy agree. */
			redirectToApp(
				groupJoin
					? getPostRegistrationGroupChatId(location.search)
					: undefined,
				{ sessionId }
			);
		};
		/* A temporary join whose account exists and whose login failed
		   (#1941): only the login is tried again, with the credentials the
		   account was created with. Registering again would make a second
		   account for the same person. */
		const awaitingLogin = getTemporaryAccountAwaitingLogin();
		if (awaitingLogin) {
			resetHandoverProgress();
			markRegistrationSubmitting();
			markHandoverMilestone('account');
			autoLoginWithDeadline({
				...awaitingLogin,
				tenantData: tenant
			}).then(
				() => {
					setTemporaryAccountAwaitingLogin(null);
					return enterApp();
				},
				() => {
					clearRegistrationSubmitting();
					resetHandoverProgress();
				}
			);
			return;
		}
		/* A check-in sends only what its shown steps give to the counsellor or the statistics
		   (ADR-040 decision 5); what only matched a centre stays here. */
		const checkInRegistrationFields = () =>
			checkInJourney
				? checkInPayload(
						checkInJourney,
						availableSteps.flatMap((shown) =>
							journeyStepsOf(shown)
						),
						{ ...mergedData, mainTopicId: selectedTopic?.id },
						registrationEntry(location.search, {
							agencyId: mergedData.agency?.id,
							viaConsultantLink: Boolean(preselectedConsultant)
						})
					)
				: {};
		/* Registration asks for no display name (#2210, ADR-018: it is offered
		   in the chat). A draft restored from an older version can still carry
		   one, possibly a password typed into the wrong field (#2073), so it is
		   dropped here rather than sent unseen. */
		const {
			displayName: _restoredDisplayName,
			processAnswers: _processAnswers,
			counsellingLanguage: _counsellingLanguage,
			gender: _gender,
			topicIds: _tickedTopicIds,
			postcodeTyped: _postcodeTyped,
			...submittable
		} = mergedData;
		const data = {
			...submittable,
			email: isContextEmailCollectionAllowed(
				tenant?.settings,
				groupJoin ? 'SELF_HELP' : 'AGENCY_COUNSELLING'
			)
				? mergedData.email
				: undefined,
			mainTopicId: selectedTopic?.id?.toString(),
			topicId: selectedTopic?.id?.toString(),
			topicIds: selectedTopic?.id ? [selectedTopic.id] : [],
			agencyId: mergedData.agency?.id?.toString(),
			postcode: mergedData.zipcode,
			termsAccepted: 'true',
			preferredLanguage: locale,
			...checkInRegistrationFields(),
			consultingType: resolveRegistrationConsultingType(
				mergedData.agency,
				registrationConsultingType,
				preselectedConsultant?.agencies
			),
			...(preselectedConsultant && !preselectedConsultant.absent
				? { consultantId: preselectedConsultant?.consultantId }
				: {}),
			/* FE#1870: remember that the person came through the agency link,
			   so the Erstanfrage can be labelled. Only the channel travels. */
			...withAgencyLinkReferer({
				aid: inviteAgencyId,
				agencyId: mergedData.agency?.id,
				viaConsultantLink: Boolean(preselectedConsultant),
				viaGroupJoin: Boolean(groupJoin)
			}),
			/* Joining a self-help group is not a request for counselling: the
			   backend assigns the group and opens no enquiry. */
			...(groupJoin
				? {
						groupChatId: groupJoin.chatId,
						...(groupJoin.inviteToken
							? { groupChatInviteToken: groupJoin.inviteToken }
							: {})
					}
				: {}),
			// Never temporary without the group: the backend answers 400.
			temporary:
				Boolean(groupJoin) && joinsTemporarily && !inviteLinkIncomplete
		};

		const checked = {
			...data,
			zipcode: mergedData.zipcode,
			age: mergedData.age
		};
		if (
			getRegistrationValidationFields(availableSteps, {
				postcodeAlways: !checkInJourney
			}).every((item) =>
				REGISTRATION_DATA_VALIDATION[item].validation(checked[item])
			)
		) {
			resetHandoverProgress();
			markRegistrationSubmitting();
			/* The account either exists or it does not, and only the request
			   below decides that. Everything after it is tidying up and
			   leaving; a failure there must never be reported as a failed
			   registration, or the form comes back and invites a second
			   account for a person who already has one (CodeRabbit on #1514).
			   The automatic login is part of that "everything after": it runs
			   inside `apiPostRegistration`, after the account was created, and
			   shares its promise — which is why the account is marked through
			   the callback rather than in `then`, one step too late. */
			let accountCreated = false;
			apiPostRegistration(
				endpoints.registerAsker,
				data,
				settings.multitenancyWithSingleDomainEnabled,
				tenant,
				() => {
					accountCreated = true;
					markHandoverMilestone('account');
				}
			)
				.then(enterApp)
				.catch(async (error) => {
					// console.error('Registration failed:', error);
					if (
						accountCreated ||
						(await accountExistsAfterTimeout(error, data.username))
					) {
						/* The account is real; what failed is the automatic
						   login or the way into the app. Putting the form back
						   would offer a second registration to someone who
						   already has one, and keeping the handover up would
						   leave them on "Fast geschafft." for good — nothing
						   else ends it. The login is the step that can still
						   work, and the flag stays set until that load. The
						   login page is told why the person is there and which
						   User-ID they chose — never the password (#1533). */
						if (data.temporary) {
							/* …except for a temporary join: its password was
							   minted and never shown, so the login page cannot
							   let this person in (#1941). The screen offers the
							   login again instead. */
							setTemporaryAccountAwaitingLogin({
								username: data.username || '',
								password: data.password || ''
							});
							clearRegistrationSubmitting();
							resetHandoverProgress();
							return;
						}
						stageAccountCreatedLogin(data.username || '');
						redirectToLogin();
						return;
					}
					clearRegistrationSubmitting();
					resetHandoverProgress();
					const dpaNotice = getCounsellingDpaNotification(error, t);
					if (dpaNotice) {
						addNotification(dpaNotice);
						return;
					}
					if (groupJoin && isGroupInviteRefusal(error)) {
						setInviteRefused(true);
						return;
					}
					if (
						checkInJourney &&
						availableSteps.some(
							({ name }) => name === AGENCY_STEP
						) &&
						(await isCentreRefusal(error))
					) {
						updateRegistrationData({
							...stepData,
							agency: undefined,
							...centreBoundDemographics(checkInJourney)
						});
						setStepData({});
						navigate(makeStepUrl(AGENCY_STEP), {
							state: CENTRE_REFUSED_STATE
						});
						return;
					}
					addNotification({
						notificationType: NOTIFICATION_TYPE_ERROR,
						title: t('registration.errors.ups.title'),
						text: t('registration.errors.ups.text'),
						closeable: true,
						timeout: 3000
					});
				});
		} else {
			clearRegistrationSubmitting();
			addNotification({
				notificationType: NOTIFICATION_TYPE_ERROR,
				title: t('registration.errors.ups.title'),
				text: t('registration.errors.ups.text'),
				closeable: true,
				timeout: 3000
			});
		}
	}, [
		registrationData,
		stepData,
		preselectedConsultant,
		settings.multitenancyWithSingleDomainEnabled,
		tenant,
		addNotification,
		t,
		locale,
		isRegistering,
		availableSteps,
		checkInJourney,
		registrationConsultingType,
		location.search,
		groupChatId,
		inviteAgencyId,
		joinsTemporarily,
		inviteLinkIncomplete,
		updateRegistrationData,
		navigate,
		makeStepUrl
	]);

	const handleSubmit = useCallback(
		(e: FormEvent<HTMLFormElement>) => {
			e.preventDefault();
			if (disabledNextButton || isRegistering) return;

			if (nextStepUrl) {
				onNextClick();
				return;
			}

			onRegisterClick();
		},
		[
			disabledNextButton,
			isRegistering,
			nextStepUrl,
			onNextClick,
			onRegisterClick
		]
	);

	/* From the click on, the waiting room replaces the whole page, frame
	   included: `RegistrationHandover` brings its own `WaitingRoomFrame` and is
	   the same component `AuthenticatedApp` mounts after the document load, so both sides of that load paint the
	   same screen (#1219). `forcedState` keeps the gate shut — there is no app
	   behind it yet. The `catch` in `onRegisterClick` clears `isRegistering`,
	   which puts the form back with its error. */
	if (isRegistering) {
		return (
			<RegistrationHandover
				ready={false}
				forcedState="preparing"
				onEnter={() => undefined}
				department={handoverDepartment}
				copy={
					joinsTheGroup ? groupJoinHandoverCopy : journeyHandoverCopy
				}
				closing={joinsTheGroup ? null : undefined}
			/>
		);
	}

	/* Read during render: the failure that sets it also clears the submit,
	   and that clear re-renders whichever mount is on screen. Not the account
	   form — its User-ID is taken by now, by this very account (#1941). */
	if (getTemporaryAccountAwaitingLogin()) {
		return (
			<GroupInviteEntry
				stage={<Stage hasAnimation={isFirstVisit} />}
				gcid={groupChatId}
				aid={inviteAgencyId}
				temporary={true}
				loginRetry={true}
				onToggleTemporary={toggleInviteWithAccount}
				onChange={setStepData}
				onJoin={onRegisterClick}
				joinDisabled={false}
				busy={isRegistering}
				agencyName={urlParamsAgency?.name}
			/>
		);
	}

	if (inviteEntry === 'invalid' || inviteRefused) {
		return (
			<GroupInviteInvalid
				stage={<Stage hasAnimation={isFirstVisit} />}
				gcid={groupChatId}
				aid={inviteAgencyId}
			/>
		);
	}

	if (
		inviteEntry === 'pending' ||
		(inviteEntry === 'entry' && circleGuestAccountMode === undefined)
	) {
		return inviteEntry === 'pending' &&
			hasRegistrationDataError &&
			retryRegistrationData ? (
			<GroupInviteLoadError
				stage={<Stage hasAnimation={isFirstVisit} />}
				gcid={groupChatId}
				aid={inviteAgencyId}
				onRetry={retryRegistrationData}
			/>
		) : (
			<GroupInviteLoading
				stage={<Stage hasAnimation={isFirstVisit} />}
				gcid={groupChatId}
				aid={inviteAgencyId}
			/>
		);
	}

	if (inviteEntry === 'entry') {
		return (
			<GroupInviteEntry
				stage={<Stage hasAnimation={isFirstVisit} />}
				gcid={groupChatId}
				aid={inviteAgencyId}
				temporary={entryTemporary}
				onToggleTemporary={
					circleGuestChooses ? toggleInviteWithAccount : undefined
				}
				onChange={setStepData}
				onJoin={onRegisterClick}
				joinDisabled={Boolean(disabledNextButton) || isRegistering}
				busy={isRegistering}
				agencyName={urlParamsAgency?.name}
			/>
		);
	}

	return (
		<>
			<StageLayout
				className="stageLayout--registration"
				showLegalLinks={true}
				showLoginLink={true}
				{...getGroupInviteLoginProps(groupChatId, inviteAgencyId)}
				stage={<Stage hasAnimation={isFirstVisit} />}
				showRegistrationInfoDrawer={true}
				mobileHero="bar"
				renderHeaderAction={
					topicSearch
						? (tone) => (
								<RegistrationTopicSearch
									tone={tone}
									entries={topicSearch.entries}
									index={topicSearch.index}
									onSelect={topicSearch.select}
								/>
							)
						: undefined
				}
			>
				<RegistrationTopicSearchContext.Provider value={setTopicSearch}>
					<Box
						sx={{
							// Top of the chain: `.stageLayout__content` is already a
							// flex column filling the viewport, so the growth starts
							// being passed on here.
							flex: 1,
							minHeight: 0,
							display: 'flex',
							flexDirection: 'column',
							boxSizing: 'border-box',
							width: '100%',
							maxWidth: '100%'
						}}
					>
						{activeStep && (
							<>
								<PreselectionBox hasDrawer={false} />
								<RegistrationHeader
									currentStepName={step}
									visibleStepNames={availableSteps.map(
										({ name }) => name
									)}
									customSteps={checkInStepperLabels}
									clickableStepNames={
										clickableStepperStepNames
									}
									onStepClick={onStepperClick}
									chips={headerChips}
									fullBleed
								/>
							</>
						)}
						{activeStep ? (
							<>
								<Helmet>
									<meta
										name="robots"
										content="noindex"
									></meta>
								</Helmet>
								<RegistrationCompletionProvider>
									<form
										onSubmit={handleSubmit}
										// Part of the same chain: a plain block form
										// would swallow the growth again.
										style={{
											flex: 1,
											minHeight: 0,
											display: 'flex',
											flexDirection: 'column'
										}}
										data-cy="registration-form"
										data-cy-step={step}
										data-cy-steps={availableSteps
											.map(({ name }) => name)
											.join(',')}
									>
										<Box
											sx={{
												// The stage column is a flex column that
												// fills the viewport, but every box below
												// it defaulted to `flex: 0 1 auto`, so the
												// step body stopped at its own height and
												// the leftover space was dead. Passing the
												// growth down lets a step centre itself in
												// what is actually left (see the postcode
												// step) without anyone computing a height.
												flex: 1,
												minHeight: 0,
												display: 'flex',
												flexDirection: 'column',
												marginBottom: {
													xs: '144px',
													sm: '112px'
												}
											}}
										>
											<Box
												sx={{
													'flex': 1,
													'minHeight': 0,
													'display': 'flex',
													'flexDirection': 'column',
													'width': '100%',
													'maxWidth': '780px',
													'mx': 'auto',
													'px': {
														xs: 2,
														sm: 3,
														lg: 4
													},
													// The band above is opaque and sits
													// flush; without this the first line of
													// every step starts hard against its
													// lower edge.
													'pt': 1.5,
													'& > *': { minHeight: 0 }
												}}
											>
												{(() => {
													const StepComponent =
														activeStep.component;
													return (
														<StepTransition
															viewKey={
																activeStep.name
															}
															order={
																currStepIndex
															}
														>
															<StepComponent
																key={`${activeStep.name}-${clearSelectionVersion}`}
																onChange={
																	setStepData
																}
																onNextClick={
																	onNextClick
																}
																nextStepUrl={
																	nextStepUrl
																}
																prevStepUrl={
																	currStepIndex >
																	0
																		? prevStepUrl
																		: null
																}
																conversationType={
																	getGroupJoin(
																		{
																			gcid: groupChatId,
																			aid: inviteAgencyId,
																			agencyId:
																				registrationData
																					?.agency
																					?.id
																		}
																	)
																		? 'SELF_HELP'
																		: 'AGENCY_COUNSELLING'
																}
																temporary={
																	temporaryJoin
																}
																journeyStep={
																	activeStep.journeyStep
																}
																members={
																	activeStep.members
																}
															/>
														</StepTransition>
													);
												})()}
											</Box>
										</Box>
										{/* The bar itself — fixed, translucent, hairline,
								    safe-area — is `RegistrationFooter`. This
								    screen hands in its whole navigation as
								    children and takes no `primary`: the wide
								    layout's next button and the compact step
								    nav below already are the way on. */}
										<RegistrationFooter animateIn>
											<Box
												sx={{
													width: '100%',
													maxWidth: isAccountDataStep
														? 'none'
														: '780px',
													minWidth: 0,
													// The bar spans the content column;
													// auto margins keep this centred in
													// it, as the bar's own
													// `justifyContent` used to.
													mx: 'auto'
												}}
											>
												<Box
													sx={{
														display: {
															xs: 'none',
															sm: 'grid'
														},
														gridTemplateColumns:
															isAccountDataStep
																? 'minmax(0, 1fr)'
																: 'auto minmax(0, 1fr) auto',
														alignItems: 'center',
														columnGap: {
															sm: 2.5,
															md: 3
														},
														rowGap: 1
													}}
												>
													{!isAccountDataStep && (
														<RegistrationFooterBackLink
															to={prevStepUrl}
															onClick={
																onPrevClick
															}
															label={t(
																'registration.back'
															)}
														/>
													)}
													{!isAccountDataStep && (
														<RegistrationFooterChips
															chips={footerChips}
															selectedPrefix={
																selectedPrefix
															}
															emptyLabel={
																footerEmptyLabel
															}
														/>
													)}
													<Box
														sx={{
															display: 'flex',
															flexDirection:
																isAccountDataStep
																	? 'column'
																	: 'row',
															alignItems:
																isAccountDataStep
																	? 'stretch'
																	: 'center',
															gap: 2,
															minWidth: 0
														}}
													>
														{showTemporaryToggle && (
															<TemporaryJoinToggle
																label={
																	temporaryToggleLabel
																}
																onClick={
																	toggleTemporaryJoin
																}
																disabled={
																	isRegistering ||
																	inviteLinkIncomplete
																}
																hint={
																	temporaryToggleHint
																}
															/>
														)}
														{isAccountDataStep ? (
															<RegistrationStepNav
																prevStepUrl={
																	prevStepUrl
																}
																onPrevClick={
																	onPrevClick
																}
																backLabel={t(
																	'registration.back'
																)}
																nextStepUrl={
																	nextStepUrl
																}
																nextLabel={t(
																	'registration.next'
																)}
																registerLabel={
																	primaryActionLabel
																}
																registeringLabel={t(
																	'registration.registering'
																)}
																disabledNext={
																	disabledNextButton
																}
																isRegistering={
																	isRegistering
																}
																testingAttribute="button-register"
															/>
														) : (
															<RegistrationFooterPrimaryButton
																nextStepUrl={
																	nextStepUrl
																}
																disabledNextButton={
																	disabledNextButton
																}
																isRegistering={
																	isRegistering
																}
																registerLabel={
																	primaryActionLabel
																}
																registeringLabel={t(
																	'registration.registering'
																)}
																nextLabel={t(
																	'registration.next'
																)}
															/>
														)}
													</Box>
												</Box>
												<Box
													sx={{
														display: {
															xs: 'block',
															sm: 'none'
														}
													}}
												>
													{/* F3: the picks live in the
											    header chip row on mobile, so
											    the footer is navigation only. */}
													{showTemporaryToggle && (
														<Box sx={{ mb: 1.25 }}>
															<TemporaryJoinToggle
																label={
																	temporaryToggleLabel
																}
																onClick={
																	toggleTemporaryJoin
																}
																disabled={
																	isRegistering ||
																	inviteLinkIncomplete
																}
																hint={
																	temporaryToggleHint
																}
																fullWidth
															/>
														</Box>
													)}
													<RegistrationStepNav
														prevStepUrl={
															prevStepUrl
														}
														onPrevClick={
															onPrevClick
														}
														backLabel={t(
															'registration.back'
														)}
														nextStepUrl={
															nextStepUrl
														}
														nextLabel={t(
															'registration.next'
														)}
														registerLabel={
															primaryActionLabel
														}
														registeringLabel={t(
															'registration.registering'
														)}
														disabledNext={
															disabledNextButton
														}
														isRegistering={
															isRegistering
														}
													/>
												</Box>
											</Box>
										</RegistrationFooter>
									</form>
								</RegistrationCompletionProvider>
							</>
						) : (
							<Navigate
								to={
									hiddenStepSuccessor
										? makeStepUrl(hiddenStepSuccessor)
										: firstStepUrl
								}
								replace
							/>
						)}
					</Box>
				</RegistrationTopicSearchContext.Provider>
			</StageLayout>
		</>
	);
};

const RegistrationFooterBackLink = ({
	to,
	onClick,
	label
}: {
	to: string;
	onClick: () => void;
	label: string;
}) => (
	<Link
		sx={{
			'textDecoration': 'none',
			'color': registrationMd3.onSurfaceVariant,
			'fontWeight': '700',
			'display': 'inline-flex',
			'alignItems': 'center',
			'gap': '8px',
			'whiteSpace': 'nowrap',
			'px': { xs: 0.5, sm: 1, md: 1.25 },
			'py': { xs: 0.75, sm: 1 },
			'mx': { xs: -0.5, sm: 0 },
			'borderRadius': '999px',
			'&:hover': {
				backgroundColor: registrationMd3.hoverLayer
			},
			'&:focus-visible': {
				outline: `2px solid ${registrationMd3.focus}`,
				outlineOffset: 2
			}
		}}
		component={RouterLink}
		onClick={onClick}
		to={to}
	>
		<ArrowBackRoundedIcon fontSize="small" />
		{label}
	</Link>
);

interface RegistrationFooterChipItem {
	key: string;
	label: string;
	icon?: string;
	iconNode?: React.ReactElement;
	fixed?: boolean;
	onDelete: () => void;
}

const RegistrationFooterChips = ({
	chips,
	selectedPrefix,
	emptyLabel,
	mobile = false
}: {
	chips: RegistrationFooterChipItem[];
	selectedPrefix: string;
	emptyLabel: string;
	mobile?: boolean;
}) => {
	if (chips.length === 0) {
		return (
			<Typography
				data-cy="registration-footer-empty-selection"
				sx={{
					fontSize: mobile ? 13 : 13,
					fontWeight: mobile ? 600 : 400,
					color: registrationMd3.outline,
					textAlign: 'center',
					lineHeight: 1.4,
					px: mobile ? 1 : 0,
					mb: mobile ? 1.25 : 0
				}}
			>
				{emptyLabel}
			</Typography>
		);
	}

	const renderChip = (chip: RegistrationFooterChipItem) => (
		<Chip
			key={chip.key}
			avatar={
				chip.icon ? (
					<Avatar
						alt=""
						src={chip.icon}
						sx={{ bgcolor: 'transparent' }}
					/>
				) : undefined
			}
			icon={chip.iconNode}
			label={chip.label}
			onDelete={chip.onDelete}
			deleteIcon={<CloseRoundedIcon />}
			variant="outlined"
			aria-label={`${selectedPrefix}: ${chip.label}`}
			sx={{
				'maxWidth': '100%',
				'minWidth': chip.fixed ? 0 : 96,
				'flexShrink': chip.fixed ? 0 : 1,
				'height': '38px',
				'borderRadius': '999px',
				'bgcolor': registrationMd3.surfaceContainerHigh,
				'color': registrationMd3.onSurface,
				'fontWeight': 600,
				'fontSize': 14,
				'borderColor': registrationMd3.outlineVariant,
				'& .MuiChip-label': {
					overflow: 'hidden',
					textOverflow: 'ellipsis',
					whiteSpace: 'nowrap'
				},
				'& .MuiChip-avatar': {
					'width': 22,
					'height': 22,
					'& img': { objectFit: 'contain' }
				},
				'& .MuiChip-icon': {
					color: registrationMd3.onSurfaceVariant,
					ml: 1,
					fontSize: 20
				},
				'& .MuiChip-deleteIcon': {
					color: registrationMd3.onSurfaceVariant,
					fontSize: 20
				}
			}}
		/>
	);

	return (
		<Box
			sx={{
				minWidth: 0,
				overflow: 'hidden',
				display: 'flex',
				flexDirection: mobile ? 'column' : 'row',
				flexWrap: mobile ? 'wrap' : 'nowrap',
				justifyContent: 'center',
				alignItems: 'center',
				textAlign: mobile ? 'center' : 'left',
				gap: mobile ? 1 : 1,
				mb: mobile ? 1.5 : 0,
				containerType: mobile ? undefined : 'inline-size'
			}}
		>
			<Typography
				sx={{
					'fontSize': mobile ? 11 : 13,
					'fontWeight': mobile ? 700 : 400,
					'letterSpacing': mobile ? 1 : 0,
					'textTransform': mobile ? 'uppercase' : 'none',
					'color': registrationMd3.onSurfaceVariant,
					'flexShrink': 0,
					'whiteSpace': 'nowrap',
					'mb': mobile ? -0.25 : 0,
					'@container (max-width: 360px)': {
						display: 'none'
					}
				}}
			>
				{selectedPrefix}
				{mobile ? '' : ':'}
			</Typography>
			<Box
				sx={{
					minWidth: 0,
					maxWidth: '100%',
					display: 'flex',
					flexWrap: mobile ? 'wrap' : 'nowrap',
					gap: 1,
					justifyContent: 'center'
				}}
			>
				{chips.map(renderChip)}
			</Box>
		</Box>
	);
};

const RegistrationFooterPrimaryButton = ({
	nextStepUrl,
	disabledNextButton,
	isRegistering,
	registerLabel,
	registeringLabel,
	nextLabel
}: {
	nextStepUrl: string | null;
	disabledNextButton?: boolean;
	isRegistering: boolean;
	registerLabel: string;
	registeringLabel: string;
	nextLabel: string;
}) => {
	const disabled = Boolean(disabledNextButton || isRegistering);
	const buttonSx = {
		'borderRadius': '999px',
		'px': { xs: 3, sm: 4.5, md: 5 },
		'py': 1.35,
		'fontSize': 17,
		'fontWeight': 700,
		'minWidth': { xs: 150, sm: 188, md: 196 },
		'boxShadow': disabled ? 'none' : '0 6px 18px rgba(164, 38, 46, 0.30)',
		'&:hover': {
			boxShadow: disabled ? 'none' : '0 8px 22px rgba(164, 38, 46, 0.40)'
		},
		...registrationDisabledButtonSx
	};

	return nextStepUrl ? (
		<Button
			data-cy="button-next"
			disabled={disabledNextButton}
			variant="contained"
			endIcon={<ArrowForwardRoundedIcon />}
			sx={{ width: 'unset', ...buttonSx }}
			type={disabledNextButton ? 'button' : 'submit'}
		>
			{nextLabel}
		</Button>
	) : (
		<Box sx={{ width: '100%', flex: 1, minWidth: 0 }}>
			<HandoverGateButton
				state={
					isRegistering
						? 'entering'
						: disabled
							? 'preparing'
							: 'ready'
				}
				type={disabled ? 'button' : 'submit'}
				label={isRegistering ? registeringLabel : registerLabel}
				testingAttribute="button-register"
				status=""
				indeterminate={isRegistering}
			/>
		</Box>
	);
};
