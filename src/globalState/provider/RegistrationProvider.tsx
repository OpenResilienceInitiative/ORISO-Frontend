import {
	createContext,
	Dispatch,
	PropsWithChildren,
	SetStateAction,
	useCallback,
	useContext,
	useEffect,
	useMemo,
	useRef,
	useState
} from 'react';
import * as React from 'react';
import { useSearchParams } from 'react-router-dom';
import { AgencyDataInterface, TopicsDataInterface } from '../interfaces';
import { ConsultingTypeInterface } from '../interfaces/ConsultingTypeInterface';
import { UrlParamsContext } from './UrlParamsProvider';
import { getUrlParameter } from '../../utils/getUrlParameter';
import { apiGetTopicById } from '../../api/apiGetTopicId';
import { apiGetAgencyById, apiGetConsultingType } from '../../api';
import { TopicSelection } from '../../components/registration/topicSelection/TopicSelection';
import { ZipcodeInput } from '../../components/registration/zipcodeInput/ZipcodeInput';
import { AgencySelection } from '../../components/registration/agencySelection/AgencySelection';
import { AccountData } from '../../components/registration/accountData/AccountData';
import {
	mergeRegistrationSteps,
	RegistrationStep,
	filterRegistrationStepsForDirectLink,
	getConsultantDirectLinkTopicIds,
	resolveDirectLinkZipcode
} from '../../components/registration/registrationSteps';
import { getGroupInviteTopicId } from '../../components/registration/groupInviteEntry/groupInviteEntryState';
import { agencyExcludesTopic } from '../../components/registration/agencyTopicMatch';
import {
	apiGetLinkJourney,
	apiGetRegistrationJourney
} from '../../api/apiGetJourney';
import {
	SINGLE_TOPIC_ENTRY,
	type Journey,
	type RegistrationTopicEntry,
	type StepAnswers
} from '../../components/journey/journeyModel';
import {
	asksAddon,
	checkInSteps,
	hasCheckIn,
	withMultipleTopicSteps
} from '../../components/registration/process/checkInSteps';

export const RegistrationContext = createContext<RegistrationContextInterface>(
	{}
);

interface SessionStorageData {
	username: string;
	displayName?: string;
	password: string;
	email?: string;
	agencyId: number;
	/** A registration add-on can choose another consulting type than the agency's default. */
	agencyConsultingType?: number;
	mainTopicId: number;
	topicGroupId?: number;
	topicId?: number;
	zipcode: string;
	age?: string;
	state?: string;
	/** Set by a registration add-on (`registration.agency-finder`), sent with the registration. */
	registrationRef?: string;
	/** Answers to the check-in's own questions (ADR-040), per step id. */
	processAnswers?: Record<string, StepAnswers>;
	/** The add-on "Sprache": the language of the counselling, or `any`. */
	counsellingLanguage?: string;
	/** The add-on "Geschlecht": female, male, diverse or notStated. */
	gender?: string;
	/** Every topic ticked, by the add-on "Weitere Themen" or the topic screen. */
	topicIds?: number[];
	/** The person typed the postcode; a centre's postcode never stands in for it. */
	postcodeTyped?: boolean;
}

export interface RegistrationData extends SessionStorageData {
	agency: AgencyDataInterface;
	mainTopic: TopicsDataInterface;
	topic?: TopicsDataInterface;
	/** The picture the chosen placement showed, so the summary keeps the category-specific one. */
	topicIcon?: string;
}

interface RegistrationContextInterface {
	disabledNextButton?: boolean;
	setDisabledNextButton?: Dispatch<SetStateAction<boolean>>;
	registrationData?: RegistrationData;
	updateRegistrationData?: (data: Partial<RegistrationData>) => void;
	registrationConsultingType?: ConsultingTypeInterface | null;
	availableSteps?: RegistrationStep[];
	/** The journey whose check-in runs the registration; none keeps today's form. */
	checkInJourney?: Journey | null;
	/** Whether `availableSteps` belong to the topic chosen now, not to an earlier one. */
	stepsMatchTopic?: boolean;
	/** How the platform asks the topic (ADR-040). */
	topicEntry?: RegistrationTopicEntry;
	/** The topic screen ticks several topics, then asks the main one out of them. */
	multipleTopics?: boolean;
	hasConsultantError?: boolean;
	hasAgencyError?: boolean;
	hasTopicError?: boolean;
	hasRegistrationDataError?: boolean;
	retryRegistrationData?: () => void;
}

export const registrationSessionStorageKey = 'registrationData';

export function RegistrationProvider({ children }: PropsWithChildren<{}>) {
	const getSessionStorageData = (): SessionStorageData =>
		JSON.parse(
			sessionStorage.getItem(registrationSessionStorageKey) || '{}'
		);
	const setSessionStorageData = (data: Partial<SessionStorageData>) =>
		sessionStorage.setItem(
			registrationSessionStorageKey,
			JSON.stringify(data)
		);

	const [loading, setLoading] = useState<boolean>(true);
	// A stored choice whose lookup failed (network, 5xx) is not a choice that is
	// gone: its ids stay in the saved draft until that choice changes, so a
	// reload after the outage restores it (#2588).
	const unresolvedIds = useRef<
		Partial<
			Pick<
				SessionStorageData,
				'mainTopicId' | 'topicId' | 'agencyId' | 'agencyConsultingType'
			>
		>
	>({});
	const [disabledNextButton, setDisabledNextButton] = useState<boolean>(true);
	const [hasTopicError, setHasTopicError] = useState<boolean>(false);
	const [hasAgencyError, setHasAgencyError] = useState<boolean>(false);
	const [hasConsultantError, setHasConsultantError] =
		useState<boolean>(false);
	const [registrationData, setRegistrationData] =
		useState<RegistrationData>();
	const [registrationConsultingType, setRegistrationConsultingType] =
		useState<ConsultingTypeInterface | null>(null);
	const previousAgencyIdRef = useRef<number | undefined>(undefined);
	const [consultingTypeFailed, setConsultingTypeFailed] =
		useState<boolean>(false);
	const [inviteTopicFailed, setInviteTopicFailed] = useState<boolean>(false);
	const [loadAttempt, setLoadAttempt] = useState<number>(0);
	const retryRegistrationData = useCallback(() => {
		setConsultingTypeFailed(false);
		setInviteTopicFailed(false);
		setLoadAttempt((attempt) => attempt + 1);
	}, []);

	const preselectedTopicId = getUrlParameter('tid');
	const preselectedAgencyId = getUrlParameter('aid');
	const preselectedConsultantId = getUrlParameter('cid');
	const {
		loaded,
		agency: preselectedAgency,
		topic: preselectedTopic,
		zipcode: preselectedZipcode,
		consultant: preselectedConsultant
	} = useContext(UrlParamsContext);

	const getDirectLinkAgency = useCallback(
		(topic?: TopicsDataInterface) => {
			if (!preselectedConsultant) {
				return undefined;
			}

			return (
				preselectedConsultant.agencies.find(
					(agency) => topic?.id && agency.topicIds?.includes(topic.id)
				) || preselectedConsultant.agencies[0]
			);
		},
		[preselectedConsultant]
	);

	// Step URLs are now derived from the route `:step` param in Registration.tsx
	// (react-router v7 removed useRouteMatch), so steps no longer carry a `route`.
	const defaultSteps = useMemo<RegistrationStep[]>(
		() => [
			{
				component: TopicSelection,
				name: 'topic-selection',
				mandatoryFields: ['mainTopic'],
				condition: ({ topic }) => !!topic
			},
			{
				component: ZipcodeInput,
				name: 'zipcode',
				mandatoryFields: ['zipcode'],
				condition: ({ zipcode }) => !!zipcode
			},
			{
				component: AgencySelection,
				name: 'agency-selection',
				mandatoryFields: ['agency'],
				condition: ({ agency }) => !!agency
			},
			{
				component: AccountData,
				name: 'account-data',
				mandatoryFields: ['username', 'password']
			}
		],
		[]
	);
	const [preselectedSteps, setPreselectedSteps] = useState(defaultSteps);
	const [availableSteps, setAvailableSteps] = useState(defaultSteps);

	useEffect(() => {
		const consultingTypeId = registrationData?.agency?.consultingType;

		if (!consultingTypeId) {
			setRegistrationConsultingType(null);
			setConsultingTypeFailed(false);
			return;
		}

		let cancelled = false;

		// An invite link waits on this value; a silent failure left it blank.
		apiGetConsultingType({ consultingTypeId })
			.then((consultingType) => {
				if (cancelled) return;
				setRegistrationConsultingType(consultingType ?? null);
				setConsultingTypeFailed(!consultingType);
			})
			.catch(() => {
				if (!cancelled) setConsultingTypeFailed(true);
			});

		return () => {
			cancelled = true;
		};
	}, [registrationData?.agency?.consultingType, loadAttempt]);

	/* The journey of the check-in (ORISO-Frontend#2333), picked by the topic chosen first. */
	const journeyLink = getUrlParameter('link');
	const journeyGroupInvite = Boolean(getUrlParameter('gcid')?.trim());
	const journeyTopicId = registrationData?.mainTopic?.id;
	const journeyAgencyId = preselectedAgency?.id;
	const [journey, setJourney] = useState<Journey | null>(null);
	const [topicEntry, setTopicEntry] = useState<RegistrationTopicEntry>();
	const [journeyReady, setJourneyReady] = useState(false);
	const journeyKey = journeyLink
		? `link:${journeyLink}`
		: `topic:${journeyTopicId ?? ''}`;
	const [loadedJourneyKey, setLoadedJourneyKey] = useState<string>();
	const [stepsJourneyKey, setStepsJourneyKey] = useState<string>();
	useEffect(() => {
		if (loading) return undefined;
		if (journeyGroupInvite) return undefined;
		let cancelled = false;
		(journeyLink
			? apiGetLinkJourney(journeyLink, journeyAgencyId)
			: apiGetRegistrationJourney(journeyTopicId, journeyAgencyId)
		).then((answer) => {
			if (cancelled) return;
			setJourney(answer.journey);
			if (!journeyLink) {
				setTopicEntry(
					(known) => answer.entry ?? known ?? SINGLE_TOPIC_ENTRY
				);
			}
			setLoadedJourneyKey(journeyKey);
			setJourneyReady(true);
		});
		return () => {
			cancelled = true;
		};
	}, [
		loading,
		journeyGroupInvite,
		journeyLink,
		journeyTopicId,
		journeyAgencyId,
		journeyKey
	]);
	const checkInJourney = hasCheckIn(journey) ? journey : null;
	const multipleTopics =
		topicEntry?.topicSelection === 'multiple' &&
		!journeyLink &&
		!journeyGroupInvite &&
		!preselectedTopicId &&
		preselectedSteps.some((step) => step.name === 'topic-selection');

	useEffect(() => {
		const platformSteps = mergeRegistrationSteps(
			preselectedSteps,
			registrationConsultingType
		);
		const steps = checkInJourney
			? checkInSteps(checkInJourney, platformSteps, { multipleTopics })
			: platformSteps;
		setAvailableSteps(
			multipleTopics ? withMultipleTopicSteps(steps) : steps
		);
		setStepsJourneyKey(loadedJourneyKey);
	}, [
		preselectedSteps,
		registrationConsultingType,
		checkInJourney,
		loadedJourneyKey,
		multipleTopics
	]);
	const stepsMatchTopic =
		journeyGroupInvite || stepsJourneyKey === journeyKey;

	/* Age and state asked by the check-in's add-ons belong to the person, not to a centre: a new
	   centre keeps them. */
	const checkInOwnsAge = asksAddon(checkInJourney, 'age');
	const checkInOwnsState = asksAddon(checkInJourney, 'state');

	// Init already stored data from session storage
	useEffect(() => {
		(async () => {
			const registrationData =
				getSessionStorageData() as RegistrationData;
			const lookUp = async <T,>(
				load: () => Promise<T>,
				ids: typeof unresolvedIds.current
			): Promise<T | undefined> => {
				try {
					return await load();
				} catch {
					Object.assign(unresolvedIds.current, ids);
					return undefined;
				}
			};

			if (registrationData.mainTopicId) {
				registrationData.mainTopic = await lookUp(
					() => apiGetTopicById(registrationData.mainTopicId),
					{ mainTopicId: registrationData.mainTopicId }
				);
			}
			if (registrationData.agencyId) {
				// Load agency
				const agency = await lookUp(
					() =>
						apiGetAgencyById(
							registrationData.agencyId,
							false,
							true
						),
					{
						agencyId: registrationData.agencyId,
						agencyConsultingType:
							registrationData.agencyConsultingType
					}
				);
				registrationData.agency =
					agency && registrationData.agencyConsultingType != null
						? {
								...agency,
								consultingType:
									registrationData.agencyConsultingType
							}
						: agency;
			}
			if (registrationData.topicId) {
				registrationData.topic = await lookUp(
					() => apiGetTopicById(registrationData.topicId),
					{ topicId: registrationData.topicId }
				);
			}

			/* A subject area belongs to the counselling centre it was chosen
			   for. Restoring both by id alone is how a pick made at one centre
			   reached the registration of another (#1524) — and it does not
			   fail loudly: the (centre x subject area) legal lookup answers 404,
			   which legitimately reads as "this centre has no own wording, the
			   platform wording applies", so the advice seeker would consent to
			   the fallback text with nothing on screen saying so.

			   Which side is stale depends on who asked. A `tid` in the URL is
			   the caller's explicit choice, so there the restored CENTRE gives
			   way; otherwise the restored subject area does. It is read here
			   rather than closed over because this effect deliberately runs
			   once, and the URL at that moment is the question being asked. */
			const urlNamesTopic = !!getUrlParameter('tid');
			// Every one of these keys is absent on a first visit, so the stored
			// object is a partial however it is typed. Saying so is what lets a
			// stale entry be REMOVED rather than overwritten with a value that
			// would read back as a deliberate choice.
			const restored: Partial<RegistrationData> = registrationData;

			if (urlNamesTopic) {
				// The stored mainTopic is about to be replaced by the URL one, so
				// it is no reason to drop the centre; the clearing effect below
				// checks the centre against the URL topic once it is resolved.
				if (agencyExcludesTopic(restored.agency, restored.topic)) {
					delete restored.agency;
					delete restored.agencyId;
				}
			} else {
				if (agencyExcludesTopic(restored.agency, restored.mainTopic)) {
					delete restored.mainTopic;
					delete restored.mainTopicId;
				}
				if (agencyExcludesTopic(restored.agency, restored.topic)) {
					delete restored.topic;
					delete restored.topicId;
				}
			}

			setRegistrationData(registrationData);
			setLoading(false);
		})();
	}, []);

	const updateRegistrationData = useCallback(
		(data?: Partial<RegistrationData>) => {
			// A new choice replaces a stored one that could not be looked up.
			const unresolved = unresolvedIds.current;
			if (data && 'mainTopic' in data) delete unresolved.mainTopicId;
			if (data && 'topic' in data) delete unresolved.topicId;
			if (data && 'agency' in data) {
				delete unresolved.agencyId;
				delete unresolved.agencyConsultingType;
			}
			setRegistrationData((registrationData) => {
				const next = { ...registrationData, ...data };
				// A registration add-on's ref belongs to the agency it came with: it
				// goes when that agency is cleared or replaced without a new ref.
				if (
					!(data && 'registrationRef' in data) &&
					next.agency?.id !== registrationData?.agency?.id
				) {
					next.registrationRef = undefined;
				}
				return next;
			});
		},
		[]
	);

	useEffect(() => {
		// Keep the saved draft intact while its agency and topic data load.
		if (loading) return;

		// The password stays in memory only — with free stepper navigation the
		// account step's values are committed on back-navigation too, and a
		// plaintext password must never be written to sessionStorage.
		const { topic, mainTopic, agency, password, ...sessionStorageData } =
			registrationData || {};

		const unresolved = unresolvedIds.current;
		setSessionStorageData({
			...sessionStorageData,
			topicId: topic?.id ?? unresolved.topicId,
			mainTopicId: mainTopic?.id ?? unresolved.mainTopicId,
			agencyId: agency?.id ?? unresolved.agencyId,
			agencyConsultingType: agency
				? agency.consultingType
				: unresolved.agencyConsultingType
		});
	}, [loading, registrationData]);

	useEffect(() => {
		// Check if agency matches preselected topic
		const hasTopicError = preselectedTopicId && !preselectedTopic;

		// Check if agency matches preselected topic
		const hasAgencyError =
			preselectedAgencyId && preselectedTopic && !preselectedAgency;

		setHasConsultantError(
			preselectedConsultantId && !preselectedConsultant
		);
		setHasTopicError(hasTopicError);
		setHasAgencyError(hasAgencyError);

		const directLinkAgency =
			preselectedAgency ||
			getDirectLinkAgency(
				registrationData?.mainTopic || preselectedTopic
			);
		const directLinkZipcode = resolveDirectLinkZipcode({
			urlZipcode: preselectedZipcode,
			directLinkAgency,
			consultantAgencies: preselectedConsultant?.agencies
		});

		updateRegistrationData({
			...(directLinkZipcode ? { zipcode: directLinkZipcode } : {}),
			...(directLinkAgency ? { agency: directLinkAgency } : {}),
			// The same topic in another language (refreshed after a language
			// switch) stays; only a different topic is replaced by the link's.
			...(preselectedTopic &&
			registrationData?.mainTopic?.id !== preselectedTopic.id
				? // A picture from an earlier pick belongs to that other topic.
					{ mainTopic: preselectedTopic, topicIcon: undefined }
				: {})
		});

		setPreselectedSteps(
			filterRegistrationStepsForDirectLink(defaultSteps, {
				preselectedConsultantId,
				preselectedConsultant,
				preselectedTopic,
				directLinkAgency,
				directLinkZipcode
			})
		);
	}, [
		updateRegistrationData,
		preselectedAgencyId,
		preselectedConsultantId,
		preselectedTopicId,
		defaultSteps,
		preselectedTopic,
		preselectedAgency,
		preselectedZipcode,
		preselectedConsultant,
		getDirectLinkAgency,
		registrationData?.mainTopic,
		registrationData?.agency
	]);

	useEffect(() => {
		const agencyId = registrationData?.agency?.id;

		const resetsAge =
			!checkInOwnsAge && registrationData?.age !== undefined;
		const resetsState =
			!checkInOwnsState && registrationData?.state !== undefined;
		if (
			previousAgencyIdRef.current !== undefined &&
			previousAgencyIdRef.current !== agencyId &&
			(resetsAge || resetsState)
		) {
			const reset: Partial<RegistrationData> = {};
			if (resetsAge) reset.age = undefined;
			if (resetsState) reset.state = undefined;
			updateRegistrationData(reset);
		}

		previousAgencyIdRef.current = agencyId;
	}, [
		registrationData?.agency?.id,
		registrationData?.age,
		registrationData?.state,
		checkInOwnsAge,
		checkInOwnsState,
		updateRegistrationData
	]);

	/* The same rule as the age/state reset above, for the subject area: a pick
	   is void once the centre it was made for is gone. Only a PROVEN mismatch
	   acts on it (see `agencyExcludesTopic`) — a centre whose topic list we could
	   not read never costs the advice seeker a valid selection.

	   Which of the two gives way is the same question the restore effect above
	   answers, and it has to be answered here too: the URL topic is not resolved
	   yet while that effect runs, so a centre restored from storage meets its
	   `tid` topic only now. A topic the caller named in the URL therefore clears
	   the CENTRE; any other topic clears itself. Exempting the URL topic without
	   touching the centre — as this effect first did — left exactly the pair
	   this whole change exists to prevent. */
	useEffect(() => {
		const agency = registrationData?.agency;
		const mainTopic = registrationData?.mainTopic;
		const topic = registrationData?.topic;
		const urlNamedConflict =
			(preselectedTopic?.id === mainTopic?.id &&
				agencyExcludesTopic(agency, mainTopic)) ||
			(preselectedTopic?.id === topic?.id &&
				agencyExcludesTopic(agency, topic));

		if (urlNamedConflict) {
			updateRegistrationData({ agency: undefined, agencyId: undefined });
			return;
		}

		// With a URL topic the mainTopic slot is the URL's: a different value
		// there is the stale stored one, about to be replaced by the direct-link
		// effect. Clearing it would also retire its step and topic group, which
		// the URL topic never gets back.
		const clearMainTopic =
			!preselectedTopic?.id && agencyExcludesTopic(agency, mainTopic);
		const clearTopic =
			preselectedTopic?.id !== topic?.id &&
			agencyExcludesTopic(agency, topic);

		if (!clearMainTopic && !clearTopic) {
			return;
		}

		/* Clearing the pick also retires the step it belonged to — the same set
		   the chip's own ✕ clears (`onClearSelection`, Registration.tsx). Leaving
		   `topicGroupId` behind would still steer the placement preselect, and
		   leaving the Next button enabled would let the advice seeker walk past a
		   step that no longer has an answer. */
		setDisabledNextButton(true);
		updateRegistrationData({
			...(clearMainTopic
				? {
						mainTopic: undefined,
						mainTopicId: undefined,
						topicGroupId: undefined,
						topicIcon: undefined
					}
				: {}),
			...(clearTopic ? { topic: undefined, topicId: undefined } : {})
		});
	}, [
		preselectedTopic?.id,
		registrationData?.agency,
		registrationData?.mainTopic,
		registrationData?.topic,
		updateRegistrationData
	]);

	useEffect(() => {
		if (!preselectedConsultant || preselectedTopic) {
			return;
		}

		const topicIds = getConsultantDirectLinkTopicIds(
			preselectedConsultant,
			registrationData?.agency
		);
		if (topicIds.length !== 1) {
			return;
		}

		if (registrationData?.mainTopic?.id === topicIds[0]) {
			return;
		}

		let cancelled = false;

		apiGetTopicById(topicIds[0]).then((mainTopic) => {
			if (!cancelled && mainTopic) {
				updateRegistrationData({ mainTopic });
			}
		});

		return () => {
			cancelled = true;
		};
	}, [
		preselectedConsultant,
		preselectedTopic,
		registrationData?.agency,
		registrationData?.mainTopic?.id,
		updateRegistrationData
	]);

	/* A self-help group link (#1499) skips the topic step: the group's agency
	   has one topic, and that is the group's. Several topics → steps as before. */
	const [searchParams] = useSearchParams();
	const inviteGroupChatId = searchParams.get('gcid');
	useEffect(() => {
		if (!inviteGroupChatId?.trim() || !preselectedAgency) {
			return;
		}
		const topicId = getGroupInviteTopicId(preselectedAgency);
		if (topicId == null || registrationData?.mainTopic?.id === topicId) {
			return;
		}

		let cancelled = false;

		apiGetTopicById(topicId)
			.then((mainTopic) => {
				if (cancelled) return;
				if (mainTopic) {
					updateRegistrationData({ mainTopic });
				}
				setInviteTopicFailed(!mainTopic);
			})
			.catch(() => {
				if (!cancelled) setInviteTopicFailed(true);
			});

		return () => {
			cancelled = true;
		};
	}, [
		inviteGroupChatId,
		preselectedAgency,
		registrationData?.mainTopic?.id,
		updateRegistrationData,
		loadAttempt
	]);

	const context = useMemo(
		() => ({
			disabledNextButton,
			setDisabledNextButton,
			registrationData,
			updateRegistrationData: updateRegistrationData,
			registrationConsultingType,
			availableSteps,
			checkInJourney,
			stepsMatchTopic,
			topicEntry,
			multipleTopics,
			hasConsultantError,
			hasAgencyError,
			hasTopicError,
			hasRegistrationDataError: consultingTypeFailed || inviteTopicFailed,
			retryRegistrationData
		}),
		[
			consultingTypeFailed,
			inviteTopicFailed,
			retryRegistrationData,
			availableSteps,
			checkInJourney,
			stepsMatchTopic,
			topicEntry,
			multipleTopics,
			disabledNextButton,
			hasAgencyError,
			hasConsultantError,
			hasTopicError,
			registrationConsultingType,
			registrationData,
			updateRegistrationData
		]
	);

	if (!loaded || loading || !(journeyReady || journeyGroupInvite)) {
		return null;
	}

	return (
		<RegistrationContext.Provider value={context}>
			{children}
		</RegistrationContext.Provider>
	);
}
