import { M3Dialog } from '../m3Dialog/M3Dialog';
import dayjs from 'dayjs';
import * as React from 'react';
import {
	useCallback,
	useContext,
	useEffect,
	useMemo,
	useRef,
	useState
} from 'react';
import {
	Navigate,
	useLocation,
	useNavigate,
	useParams
} from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import {
	desktopView,
	mobileDetailView,
	mobileListView
} from '../app/navigationHandler';
import { UserDataContext, useTenant, useTenantState } from '../../globalState';
import type { ExtendedSessionInterface } from '../../globalState/helpers/stateHelpers';
import { useResponsive } from '../../hooks/useResponsive';
import { Loading } from '../app/Loading';
import { ReactComponent as CircleIcon } from '../../resources/img/icons/self-help-group.svg';
import { ReactComponent as InternalIcon } from '../../resources/img/icons/internal-conversation.svg';
import { TopicIcon } from './TopicIcon';
import {
	getTopicCardArtwork,
	INTERNAL_CHAT_ARTWORK
} from '../../resources/img/topics';
import {
	apiGetTenantConsultantList,
	Consultant
} from '../../api/apiGetAgencyConsultantList';
import {
	apiGetTenantAgenciesTopics,
	TenantAgenciesTopicsInterface
} from '../../api/apiGetTenantAgenciesTopics';
import {
	buildGroupChatEditDraft,
	buildOneOffDuplicateFields,
	GroupChatEditSource
} from '../groupChat/createChatHelpers';
import { GroupChatSeriesFieldsValue } from '../groupChat/GroupChatSeriesFields';
import { normalizeGroupChatLanguages } from '../groupChat/groupChatAuthorContent';
import { useSession } from '../../hooks/useSession';
import { canEditGroupChatSettings } from '../groupChat/groupChatHelpers';
import {
	consultantGroupChatPath,
	isGroupChatId
} from '../groupChat/consultantGroupChatPath';
import { useCounsellorAgencyFormats } from '../../hooks/useCounsellorAgencyFormats';
import {
	AgencyFormatSource,
	ConversationFormat,
	CreateStep,
	getAgenciesOfferingFormat,
	getAvailableFormats,
	getConversationFormatAvailability,
	isGroupChatTranslationAvailable,
	resolveInitialStep
} from './formatAvailability';
import { filterTopicsForAgencies, getAgencyTopicIds } from './agencyTopics';
import LinkOutlinedIcon from '@mui/icons-material/LinkOutlined';
import { FORMAT_ARTWORK } from '../../resources/img/formats';
import {
	DirectLinkCreateCard,
	useDirectInvitationSetup
} from './directLink/DirectLinkCreateCard';
import { DirectLinkShareDialog } from './directLink/DirectLinkShareDialog';
import {
	formatPresetRange,
	fromInvitationPresetState,
	fromCirclePresetState,
	fromOpenLinkPresetState,
	readPresetRouterState,
	MEDIUM_FOR_KIND
} from '../directInvitation/invitationModel';
import { DirectLink } from './directLink/directLink';
import { getDirectLinkMedia } from './directLink/directLinkAvailability';
import { RowMenu } from './RowMenu';
import { CircleAgencyPicker } from './circle/CircleAgencyPicker';
import { FormatCard } from './FormatCard';
import { FormatCardCarousel } from './FormatCardCarousel';
import { PanelHeader } from './PanelHeader';
import { ScreenIntro } from './ScreenIntro';
import { BackPill } from './BackPill';
import { TopicMedia } from './TopicMedia';
import { FormatPickerCard } from './FormatPickerCard';
import { CardInfoButton } from './CardInfoButton';
import { recipientScopeHintKey } from './internal/internalSubsetMessages';
import { SplitButton } from '../splitButton/SplitButton';
import { useCreateViewExit } from './useCreateViewExit';
import {
	InternalChatCreateCard,
	InternalChatDraft
} from './internal/InternalChatCreateCard';
import {
	CircleSettingsView,
	CircleSettingsPrefill
} from './circle/CircleSettingsView';
import { useInternalSubsetChatSubmit } from './useInternalSubsetChatSubmit';
import { resolveRecipientScope } from './internal/recipientScope';
import {
	InternalChatColleague,
	loadInternalChatColleagues
} from './internal/loadInternalChatColleagues';
import { internalSubsetErrorKey } from './internal/internalSubsetMessages';
import { peopleForInternalChatPicker } from './internal/peopleForInternalChatPicker';
import { isPracticeMode } from '../../practice';
import { isPracticeId } from '../../practice/practiceIds';
import './conversationCreate.styles.scss';

type PickedFormat = Exclude<CreateStep, 'picker'>;

/** How long the picked card flips while the others slide away. */
const FORMAT_LEAVE_MS = 420;

const prefersReducedMotion = () =>
	window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false;

/**
 * Create-conversation flow (Figma "Flow Self Help Group", node 8482-30552).
 *
 * Step 1 "Gesprächsformat wählen" offers the formats the Träger allows and
 * at least one of the counsellor's Beratungsstellen allows (#1440); with a
 * single available format the picker is skipped. Inside a format, the agency
 * choice lists only the Beratungsstellen that offer that format. Edit
 * mode also keeps the persisted agency so the existing assignment stays
 * selectable. "Interna besprechen" is completed entirely inside its card;
 * "Gesprächskreis" continues to the settings screen after a topic was
 * chosen on its card.
 */

const consultantConversationList = '/sessions/consultant/sessionView';

export type CalendarCircleDraft = {
	names: string[];
	slot?: { start: Date; end: Date };
};
export function CalendarCircleSettings({
	agencies,
	draft,
	close,
	back,
	onSubmittingChange
}: {
	agencies: AgencyFormatSource[];
	draft: CalendarCircleDraft;
	close: () => void;
	back: () => void;
	onSubmittingChange: (pending: boolean) => void;
}) {
	return (
		<CreateConversationFlow
			agencyFormats={agencies}
			calendar={{ ...draft, close, back, onSubmittingChange }}
		/>
	);
}
export function CalendarCircle({
	agencies,
	draft,
	close
}: {
	agencies: AgencyFormatSource[];
	draft: CalendarCircleDraft;
	close: () => void;
}) {
	const { t } = useTranslation();
	const { untilM } = useResponsive();
	const [submitting, setSubmitting] = useState(false);
	return (
		<M3Dialog
			open
			title={t('groupChat.circle.title')}
			closeLabel={t('app.close')}
			width={680}
			onClose={() => {
				if (!submitting) close();
			}}
			{...(untilM
				? { motion: 'bottom-sheet' as const, bottomSheet: true }
				: {})}
		>
			<CreateConversationFlow
				agencyFormats={agencies}
				calendar={{
					...draft,
					close,
					onSubmittingChange: setSubmitting
				}}
			/>
		</M3Dialog>
	);
}
interface CreateConversationFlowProps {
	calendar?: CalendarCircleDraft & {
		close: () => void;
		/** Back to the "Neu" choice; the dialog's own close is enough else. */
		back?: () => void;
		onSubmittingChange: (pending: boolean) => void;
	};
	/** The counsellor's agencies with their effective group-chat settings. */
	agencyFormats: AgencyFormatSource[];
	/** The route passes an edit session only after checking its scope and owner. */
	editSession?: ExtendedSessionInterface;
}

const CreateConversationFlow = ({
	calendar,
	agencyFormats,
	editSession
}: CreateConversationFlowProps) => {
	const { t: translate, i18n } = useTranslation();
	const navigate = useNavigate();
	const location = useLocation();
	const tenantData = useTenant();
	const { userData } = useContext(UserDataContext);
	// #2523: the backend sends `agencies: null` for advice seekers.
	const agencies = useMemo(() => userData?.agencies ?? [], [userData]);
	const { fromL } = useResponsive();
	const { submit, isSubmitting, errorReason, clearError } =
		useInternalSubsetChatSubmit();
	const recipientScope = resolveRecipientScope(tenantData);

	const editChatId = editSession?.item?.id ?? null;
	const isEditMode = editChatId !== null;

	const duplicateOccurrence = (
		location.state as {
			duplicateOccurrence?: {
				topic: string;
				start: string;
				duration: number;
				modality: GroupChatSeriesFieldsValue['modality'];
			};
		} | null
	)?.duplicateOccurrence;
	/* The calendar's "Neue Person per Direkteinladung …" hands over its slot
	   and Art: the Direkteinladung opens with that appointment (one
	   invitation flow, door A from the calendar). */
	const invitationPreset = useMemo(
		() => fromInvitationPresetState(readPresetRouterState(location.state)),
		[location.state]
	);
	/* FE#2510 *2: "Neuer Eintrag" without a date — the open invitation
	   link, with the calendar's Art as the medium. */
	const openLinkPreset = useMemo(
		() =>
			invitationPreset
				? undefined
				: fromOpenLinkPresetState(
						readPresetRouterState(location.state)
					),
		[invitationPreset, location.state]
	);
	const presetKind = invitationPreset?.kind ?? openLinkPreset?.kind;
	/* FE#2744 *6: several advice seekers picked in the calendar's phone
	   search — the Gesprächskreis opens with their names as a hint. */
	const circlePreset = useMemo(
		() => fromCirclePresetState(readPresetRouterState(location.state)),
		[location.state]
	);

	const availability = getConversationFormatAvailability(
		tenantData,
		agencyFormats
	);
	const availableFormats = getAvailableFormats(availability);
	/* #1795: the direct link is a format of its own, offered where
	   "Direkteinladung erlauben" allows at least one medium. Never in edit
	   mode, which only edits a circle. */
	const directLinkMedia = useMemo(
		() => getDirectLinkMedia(tenantData, agencyFormats),
		[tenantData, agencyFormats]
	);
	const directLinkOffered = !isEditMode && directLinkMedia.length > 0;
	const formatCount = availableFormats.length + (directLinkOffered ? 1 : 0);
	/* The group formats decide as before; a direct link next to a single
	   one keeps the picker, and alone it opens straight on its card. */
	const withDirectLink = (
		base: CreateStep,
		formats: ConversationFormat[],
		forcedByDuplicate: boolean
	): CreateStep => {
		if (!directLinkOffered || forcedByDuplicate) return base;
		return formats.length === 0 ? 'directLink' : 'picker';
	};
	const agencyIdsOffering = useMemo(
		() => ({
			internal: getAgenciesOfferingFormat(
				tenantData,
				agencyFormats,
				'internal'
			),
			circle: getAgenciesOfferingFormat(
				tenantData,
				agencyFormats,
				'circle'
			)
		}),
		[tenantData, agencyFormats]
	);

	// Turn the loaded series into a fully-populated prefill. Prefilling every
	// field (schedule AND author content) is the overwrite guard: the backend
	// updateChat rewrites all of them from the payload, so a schedule-only edit
	// must resubmit the existing content verbatim.
	const editPrefill = useMemo<CircleSettingsPrefill | undefined>(() => {
		const item = editSession?.item;
		if (!item) {
			return undefined;
		}
		try {
			const draft = buildGroupChatEditDraft(
				item as unknown as GroupChatEditSource
			);
			return {
				topic: draft.topic,
				startDate: draft.seriesFields.startDate,
				startTime: draft.seriesFields.startTime,
				timezone: draft.timezone,
				duration: draft.seriesFields.duration,
				repeatCount: draft.seriesFields.repeatCount,
				interval: draft.seriesFields.interval,
				modality: draft.seriesFields.modality,
				authorContent: draft.authorContent,
				// The API returns the OWNER in the participant list as well. The
				// co-moderator picker must never render or submit the current owner.
				consultantIds: draft.consultantIds.filter(
					(consultantId) => consultantId !== userData?.userId
				),
				agencyId: draft.agencyId,
				guestAccountMode: draft.guestAccountMode
			};
		} catch {
			// Invalid persisted start etc. — keep the form gated (no prefill).
			return undefined;
		}
	}, [editSession, userData?.userId]);

	const [step, setStep] = useState<CreateStep>(() =>
		calendar || isEditMode || (circlePreset && availability.circle)
			? 'circle'
			: (invitationPreset || openLinkPreset) && directLinkOffered
				? 'directLink'
				: withDirectLink(
						resolveInitialStep(
							availability,
							availableFormats,
							Boolean(duplicateOccurrence)
						),
						availableFormats,
						Boolean(duplicateOccurrence) && availability.circle
					)
	);

	useEffect(() => {
		if (isEditMode) {
			return;
		}
		const nextAvailability = {
			internal: availability.internal,
			circle: availability.circle
		};
		setStep((current) => {
			const nextFormats = getAvailableFormats(nextAvailability);
			const stillValid =
				(current === 'internal' && nextAvailability.internal) ||
				(current === 'circle' && nextAvailability.circle) ||
				(current === 'directLink' && directLinkOffered) ||
				(current === 'picker' &&
					nextFormats.length + (directLinkOffered ? 1 : 0) > 1);
			if (stillValid) {
				return current;
			}
			return withDirectLink(
				resolveInitialStep(
					nextAvailability,
					nextFormats,
					Boolean(duplicateOccurrence)
				),
				nextFormats,
				Boolean(duplicateOccurrence) && nextAvailability.circle
			);
		});
		// eslint-disable-next-line react-hooks/exhaustive-deps -- withDirectLink only reads directLinkOffered
	}, [
		availability.circle,
		availability.internal,
		directLinkOffered,
		duplicateOccurrence,
		isEditMode
	]);
	/* Picking a format (Frank, 2026-11-21): the other cards slide out to
	   the right, the chosen one flips, then the next step comes in from
	   below. Skipped entirely under prefers-reduced-motion. */
	const [leaving, setLeaving] = useState<PickedFormat | null>(null);
	const [stepEnters, setStepEnters] = useState(false);
	const leaveTimer = useRef<number | undefined>(undefined);
	useEffect(() => () => window.clearTimeout(leaveTimer.current), []);
	const chooseFormat = useCallback(
		(next: PickedFormat) => {
			if (leaving) {
				return;
			}
			if (prefersReducedMotion()) {
				setStep(next);
				return;
			}
			setLeaving(next);
			leaveTimer.current = window.setTimeout(() => {
				setLeaving(null);
				setStepEnters(true);
				setStep(next);
			}, FORMAT_LEAVE_MS);
		},
		[leaving]
	);
	const stepEnterClass =
		stepEnters && step !== 'picker' ? ' conversationCreate__stepEnter' : '';

	const [circlePrefill, setCirclePrefill] = useState<
		CircleSettingsPrefill | undefined
	>(() =>
		duplicateOccurrence && availability.circle
			? {
					topic: duplicateOccurrence.topic,
					...buildOneOffDuplicateFields(duplicateOccurrence)
				}
			: undefined
	);
	/* Lives here, not in the card: the card is remounted when the window
	   crosses the phone breakpoint, and the link just made must stay up. */
	const [createdDirectLink, setCreatedDirectLink] = useState<DirectLink>();
	const [requestedTopic, setPickerTopic] = useState('');
	const [pickerTopicMenuOpen, setPickerTopicMenuOpen] = useState(false);
	const [topics, setTopics] = useState<TenantAgenciesTopicsInterface[]>([]);
	const [topicsLoadFailed, setTopicsLoadFailed] = useState(false);
	const [circleChoice, setCircleChoice] = useState<number | null>(null);
	const [pickedOnCard, setPickedOnCard] = useState(false);
	const circleIds = agencyIdsOffering.circle;
	const circleAgency =
		circleChoice !== null &&
		(isEditMode || circleIds.includes(circleChoice))
			? circleChoice
			: circleIds.length === 1
				? circleIds[0]
				: null;
	const [selectedAgency, setSelectedAgency] = useState<number | null>(
		agencies.length === 1 ? agencies[0].id : null
	);
	const [internalDraft, setInternalDraft] = useState<InternalChatDraft>({
		name: '',
		selectedIds: []
	});
	// Co-moderator candidates of the Gesprächskreis: the Träger's directory.
	const [availableConsultants, setAvailableConsultants] = useState<
		Consultant[]
	>([]);
	// The colleagues the Interna picker may offer, narrowed to the recipient
	// scope (#1772).
	const [internalColleagues, setInternalColleagues] = useState<
		InternalChatColleague[]
	>([]);
	const [consultantsLoadFailed, setConsultantsLoadFailed] = useState(false);

	// Once the edited series has loaded, preselect its agency so the settings
	// form and the per-agency defaults line up with the persisted chat.
	const editAgencyAppliedRef = useRef(false);
	useEffect(() => {
		if (
			isEditMode &&
			!editAgencyAppliedRef.current &&
			editPrefill?.agencyId != null
		) {
			editAgencyAppliedRef.current = true;
			setCircleChoice(editPrefill.agencyId);
		}
	}, [isEditMode, editPrefill]);

	const activeLanguages = useMemo(
		() =>
			normalizeGroupChatLanguages(
				tenantData?.settings?.activeLanguages?.length
					? tenantData.settings.activeLanguages
					: [i18n.resolvedLanguage || i18n.language || 'de']
			),
		[
			i18n.language,
			i18n.resolvedLanguage,
			tenantData?.settings?.activeLanguages
		]
	);

	// Mobile: this flow lives in the detail view; the back button stays
	// visible until the counsellor can write again (Figma annotation).
	useEffect(() => {
		if (!fromL) {
			mobileDetailView();
			return () => {
				mobileListView();
			};
		}
		desktopView();
	}, [fromL]);

	// The vertical navigation is disabled while the creation flow is open
	// (Figma annotation "set this more vertical menu to disabled"). `inert`
	// takes it out of the tab order and the accessibility tree entirely, so it
	// is not keyboard-operable while dimmed; the CSS keeps the visual state.
	useEffect(() => {
		document.body.classList.add('conversationCreate--active');
		const navigation = document.querySelector<HTMLElement>(
			'.navigation__wrapper'
		);
		navigation?.setAttribute('inert', '');
		return () => {
			document.body.classList.remove('conversationCreate--active');
			navigation?.removeAttribute('inert');
		};
	}, []);

	// Internal and circle cards have independent scopes and can be visible together.
	const offeringAgencyIds = agencyIdsOffering.internal;
	useEffect(() => {
		if (isEditMode) {
			return;
		}
		setSelectedAgency((current) => {
			const next =
				current !== null && offeringAgencyIds.includes(current)
					? current
					: offeringAgencyIds.length === 1
						? offeringAgencyIds[0]
						: null;
			if (next !== current) {
				setInternalDraft((draft) =>
					draft.selectedIds.length === 0
						? draft
						: { ...draft, selectedIds: [] }
				);
			}
			return next;
		});
	}, [isEditMode, offeringAgencyIds]);

	// Co-moderator candidates for the Gesprächskreis: the Träger's other active
	// consultants without the current user, deduplicated by consultantId.
	useEffect(() => {
		if (
			step !== 'circle' ||
			circleAgency === null ||
			!availability.circle
		) {
			setAvailableConsultants([]);
			return;
		}
		let cancelled = false;
		setAvailableConsultants([]);
		apiGetTenantConsultantList()
			.then((consultants) => {
				if (cancelled) return;
				const currentUserId = userData?.userId;
				// #2783: only colleagues of the circle's Beratungsstelle. A
				// consultant without agency data is kept (older backend).
				const ofAgency = consultants.filter(
					(consultant) =>
						!consultant.agencies?.length ||
						consultant.agencies.some(
							(agency) => agency.id === circleAgency
						)
				);
				const unique = ofAgency.reduce((acc, consultant) => {
					if (
						consultant.consultantId === currentUserId ||
						acc.some(
							(existing) =>
								existing.consultantId ===
								consultant.consultantId
						)
					) {
						return acc;
					}
					return [...acc, consultant];
				}, [] as Consultant[]);
				setAvailableConsultants(unique);
			})
			.catch(() => {
				if (!cancelled) setAvailableConsultants([]);
			});
		return () => {
			cancelled = true;
		};
	}, [availability.circle, circleAgency, step, userData?.userId]);

	// People for the internal card: only colleagues inside the recipient scope
	// of the Träger (#1772), without the current user. Every load gets a
	// number; an answer that is not for the latest load (another centre was
	// chosen meanwhile, the view went away) is dropped, and the previous list
	// is cleared when a load starts so it can never be picked from.
	const colleaguesLoadRef = useRef(0);
	const invalidateColleaguesLoad = useCallback(() => {
		colleaguesLoadRef.current += 1;
	}, []);
	const loadInternalColleagues = useCallback(() => {
		const load = ++colleaguesLoadRef.current;
		setInternalColleagues([]);
		setConsultantsLoadFailed(false);
		if (selectedAgency === null || !availability.internal) {
			return;
		}
		const isCurrent = () => colleaguesLoadRef.current === load;
		loadInternalChatColleagues(selectedAgency)
			.then((colleagues) => {
				if (isCurrent()) {
					setInternalColleagues(colleagues);
				}
			})
			.catch(() => {
				if (isCurrent()) {
					setConsultantsLoadFailed(true);
				}
			});
	}, [availability.internal, selectedAgency]);

	useEffect(() => {
		loadInternalColleagues();
		return invalidateColleaguesLoad;
	}, [
		invalidateColleaguesLoad,
		loadInternalColleagues,
		recipientScope,
		userData?.userId
	]);

	const loadTopics = useCallback(() => {
		if (!availability.circle && !directLinkOffered) {
			return;
		}
		setTopicsLoadFailed(false);
		apiGetTenantAgenciesTopics()
			.then((result) => setTopics(result || []))
			.catch(() => {
				setTopics([]);
				setTopicsLoadFailed(true);
			});
	}, [availability.circle, directLinkOffered]);

	useEffect(() => {
		loadTopics();
	}, [loadTopics]);

	const agencyOptionsFor = useCallback(
		(format: ConversationFormat) =>
			agencies
				.filter(
					({ id }) =>
						agencyIdsOffering[format].includes(id) ||
						(isEditMode && id === editPrefill?.agencyId)
				)
				.map(({ id, name }) => ({
					value: id.toString(),
					label: name
				})),
		[agencies, agencyIdsOffering, editPrefill?.agencyId, isEditMode]
	);

	const toPeople = (consultants: Consultant[]) =>
		consultants.map((consultant) => ({
			id: consultant.consultantId,
			label: `${consultant.firstName} ${consultant.lastName}`.trim()
		}));
	const people = useMemo(
		() => toPeople(availableConsultants),
		[availableConsultants]
	);
	const internalPeople = useMemo(
		() => peopleForInternalChatPicker(internalColleagues),
		[internalColleagues]
	);

	// Only the topics this counselling centre offers (see agencyTopics).
	const topicOptions = useMemo(
		() =>
			filterTopicsForAgencies(topics, agencies, circleAgency).map(
				(topic) => ({
					value: topic.name,
					label: topic.name
				})
			),
		[agencies, circleAgency, topics]
	);

	const pickerTopic = topicOptions.some(
		({ value }) => value === requestedTopic
	)
		? requestedTopic
		: '';
	useEffect(() => {
		if (!pickerTopic && requestedTopic) setPickerTopic('');
	}, [pickerTopic, requestedTopic]);

	const { surfaceRef, onInput, discardDialog } = useCreateViewExit({
		hasExtraInput: () =>
			internalDraft.selectedIds.length > 0 ||
			internalDraft.name.trim() !== '',
		isBlocked: () => isSubmitting,
		onLeave: () =>
			navigate(
				editChatId !== null
					? consultantGroupChatPath(editChatId)
					: consultantConversationList
			)
	});

	const handleBackButton = useCallback(() => {
		// A running create request cannot be cancelled: stay on the view.
		if (isSubmitting) {
			return;
		}
		if (step !== 'picker' && formatCount > 1) {
			setStep('picker');
			clearError();
			return;
		}
		navigate(consultantConversationList);
	}, [formatCount, clearError, navigate, step, isSubmitting]);

	/* The direct link offers every topic of the counsellor's
	   Beratungsstellen; the id goes to the backend, the name is shown. */
	const directLinkTopics = useMemo(
		() =>
			filterTopicsForAgencies(topics, agencies, null)
				.filter((topic) => topic.id !== undefined)
				.map((topic) => ({
					value: String(topic.id),
					label: topic.name
				})),
		[agencies, topics]
	);
	const directLinkAgencies = useMemo(
		() =>
			agencies.map((agency) => ({
				id: agency.id,
				name: agency.name,
				topicIds: getAgencyTopicIds([agency], agency.id) ?? []
			})),
		[agencies]
	);
	/* #2252: the Direkteinladung dialog lives here, beside the share
	   dialog, so a layout switch that remounts the card keeps it open. */
	const directInvitationSetup = useDirectInvitationSetup({
		topics: directLinkTopics,
		agencies: directLinkAgencies,
		compact: !fromL,
		onCreated: setCreatedDirectLink,
		preset: invitationPreset,
		media: directLinkMedia
	});
	const renderDirectLinkCard = () => (
		<DirectLinkCreateCard
			onCreated={setCreatedDirectLink}
			onDraft={directInvitationSetup.start}
			topics={directLinkTopics}
			agencies={directLinkAgencies}
			media={directLinkMedia}
			compact={!fromL}
			topicsLoadFailed={topicsLoadFailed}
			onRetryTopics={loadTopics}
			initialMedium={presetKind ? MEDIUM_FOR_KIND[presetKind] : undefined}
			/* "Fertig": the link now lives in "Gespräche". */
			onDone={() => navigate(consultantConversationList)}
		/>
	);

	const handleInternalCreate = () => {
		if (selectedAgency === null) {
			return;
		}
		// The selection is the recipient list: no moderators, groups or
		// "everyone" are added, and a refusal never falls back to a broader
		// room. The UserService creates (or reuses) a members-only room.
		submit({
			selectedIds: internalDraft.selectedIds,
			agencyId: selectedAgency,
			name: internalDraft.name
		});
	};

	// Switching agency must drop the previously picked colleagues: they belong
	// to the old agency and would otherwise leak across agencies into the new
	// internal chat (the consultant list reloads for the new agency). A refusal
	// belongs to the previous centre's request and goes with it.
	const handleInternalAgencyChange = (value: string) => {
		setSelectedAgency(parseInt(value));
		setInternalDraft((draft) => ({ ...draft, selectedIds: [] }));
		clearError();
	};

	const openCircleSettings = () => {
		setPickedOnCard(true);
		setCirclePrefill(pickerTopic ? { topic: pickerTopic } : undefined);
		chooseFormat('circle');
	};

	// Topic listbox keyboard contract (WCAG combobox/listbox): focus moves into
	// the popup on open, Arrow/Home/End roam the options and Escape returns
	// focus to the trigger.
	const pickerSplitButtonRef = useRef<HTMLDivElement | null>(null);

	const closeTopicMenu = (returnFocus: boolean) => {
		setPickerTopicMenuOpen(false);
		if (returnFocus) {
			pickerSplitButtonRef.current
				?.querySelector<HTMLButtonElement>('button')
				?.focus();
		}
	};

	const renderInternalCard = () => (
		<>
			{consultantsLoadFailed && (
				<p role="alert" className="conversationCreate__error">
					{translate('groupChat.loadError.consultants')}
					<button type="button" onClick={loadInternalColleagues}>
						{translate('groupChat.loadError.retry')}
					</button>
				</p>
			)}
			<InternalChatCreateCard
				people={internalPeople}
				draft={internalDraft}
				onDraftChange={(draft) => {
					// A refusal stays while the name is typed (a screen reader
					// may still be reading it); it goes with a new selection.
					if (draft.selectedIds !== internalDraft.selectedIds) {
						clearError();
					}
					setInternalDraft(draft);
				}}
				onCreate={handleInternalCreate}
				scope={recipientScope}
				errorMessage={
					errorReason
						? translate(internalSubsetErrorKey(errorReason))
						: undefined
				}
				isSubmitting={isSubmitting}
				agencyOptions={agencyOptionsFor('internal')}
				selectedAgency={selectedAgency?.toString()}
				onAgencyChange={handleInternalAgencyChange}
			/>
		</>
	);

	const circleCard = (
		<FormatCard
			className="conversationCreate__formatCard"
			tourTarget="groupchat-format-circle"
			title={translate('groupChat.circle.title')}
			subtitle={translate('groupChat.circle.subtitle')}
			avatar={<CircleIcon />}
			media={
				<TopicMedia
					topic={pickerTopic}
					alt={translate('groupChat.circle.title')}
				/>
			}
		>
			<p className="conversationCreate__cardText">
				<strong>{translate('groupChat.circle.cardHeadline')}</strong>
				<br />
				{translate('groupChat.circle.cardText')}
			</p>
			<div
				data-tour-target="groupchat-topic-picker"
				className="conversationCreate__cardActions conversationCreate__cardActions--circle"
			>
				<CircleAgencyPicker
					id="pickerAgencyButton"
					agencyOptions={agencyOptionsFor('circle')}
					selectedAgency={circleAgency}
					onAgencyChange={setCircleChoice}
					onOpen={() => closeTopicMenu(false)}
				/>
				{topicsLoadFailed ? (
					<p role="alert" className="conversationCreate__error">
						{translate('groupChat.loadError.topics')}
						<button type="button" onClick={loadTopics}>
							{translate('groupChat.loadError.retry')}
						</button>
					</p>
				) : (
					<>
						<SplitButton
							ref={pickerSplitButtonRef}
							fullWidth
							icon={<TopicIcon filled={Boolean(pickerTopic)} />}
							label={
								pickerTopic ||
								translate('groupChat.circle.topicLabel')
							}
							id="pickerTopicButton"
							disabled={circleAgency === null}
							variant={
								pickerTopicMenuOpen
									? 'elevated'
									: pickerTopic
										? 'primary'
										: 'outlined'
							}
							open={pickerTopicMenuOpen}
							mainOpensMenu={!pickerTopic}
							onClick={() => {
								if (pickerTopic) {
									openCircleSettings();
								} else {
									setPickerTopicMenuOpen((prev) => !prev);
								}
							}}
							onToggleMenu={() =>
								setPickerTopicMenuOpen((prev) => !prev)
							}
							menuLabel={translate(
								'groupChat.circle.toggleTopicList'
							)}
						/>
						{pickerTopicMenuOpen && (
							<RowMenu
								options={
									topicOptions.length
										? topicOptions
										: [
												{
													value: '',
													label: translate(
														'groupChat.circle.noTopics'
													)
												}
											]
								}
								value={pickerTopic}
								onSelect={(next) => {
									if (!next) {
										return;
									}
									setPickerTopic(next);
									closeTopicMenu(true);
								}}
								anchorRef={pickerSplitButtonRef}
								onClose={() => closeTopicMenu(false)}
								labelledBy="pickerTopicButton"
							/>
						)}
					</>
				)}
			</div>
		</FormatCard>
	);

	const slide = (format: PickedFormat, card: React.ReactNode) => (
		<div
			key={format}
			className="formatCardCarousel__slide"
			data-format={format}
			data-chosen={leaving === format || undefined}
		>
			{card}
		</div>
	);

	const internalInfo = (
		<CardInfoButton
			label={translate('groupChat.internal.infoLabel')}
			data-cy="internal-card-info"
		>
			<p>{translate('groupChat.internal.supportText')}</p>
			<p>
				{translate(recipientScopeHintKey(recipientScope))}{' '}
				{translate('groupChat.internal.privateRoomHint')}
			</p>
		</CardInfoButton>
	);

	const renderPicker = () => (
		<div
			className={`conversationCreate__picker${
				fromL ? '' : ' conversationCreate__picker--compact'
			}`}
			data-leaving={leaving || undefined}
		>
			<ScreenIntro
				title={translate('groupChat.format.title')}
				subtitle={translate('groupChat.format.subtitle')}
			/>
			<div className="conversationCreate__selection">
				{fromL ? (
					<FormatCardCarousel>
						{availability.circle && slide('circle', circleCard)}
						{availability.internal &&
							slide('internal', renderInternalCard())}
						{directLinkOffered &&
							slide('directLink', renderDirectLinkCard())}
					</FormatCardCarousel>
				) : (
					<FormatCardCarousel className="formatCardCarousel--compact">
						{availability.internal &&
							slide(
								'internal',
								<FormatPickerCard
									icon={<InternalIcon />}
									title={translate(
										'groupChat.internal.title'
									)}
									subtitle={translate(
										'groupChat.internal.subtitle'
									)}
									text={translate(
										'groupChat.internal.cardShort'
									)}
									image={INTERNAL_CHAT_ARTWORK}
									headerAction={internalInfo}
									onSelect={() => chooseFormat('internal')}
									data-cy="format-choose-internal"
								/>
							)}
						{availability.circle &&
							slide(
								'circle',
								<FormatPickerCard
									icon={<CircleIcon />}
									title={translate('groupChat.circle.title')}
									subtitle={translate(
										'groupChat.circle.subtitle'
									)}
									text={translate(
										'groupChat.circle.cardHeadline'
									)}
									image={getTopicCardArtwork(null)}
									onSelect={() => {
										setPickedOnCard(false);
										setCirclePrefill(undefined);
										chooseFormat('circle');
									}}
									data-cy="format-choose-circle"
								/>
							)}
						{directLinkOffered &&
							slide(
								'directLink',
								<FormatPickerCard
									icon={<LinkOutlinedIcon />}
									title={translate('directLink.card.title')}
									subtitle={translate(
										'directLink.card.subtitle'
									)}
									text={translate('directLink.card.headline')}
									image={FORMAT_ARTWORK.VIDEO}
									onSelect={() => chooseFormat('directLink')}
									data-cy="format-choose-directLink"
								/>
							)}
					</FormatCardCarousel>
				)}
			</div>
		</div>
	);

	if (editChatId !== null && !editPrefill) {
		return <Navigate to={consultantGroupChatPath(editChatId)} replace />;
	}

	const circleForm = (
		<CircleSettingsView
			agencyOptions={
				pickedOnCard && circleAgency !== null
					? []
					: agencyOptionsFor('circle')
			}
			selectedAgency={circleAgency}
			onAgencyChange={setCircleChoice}
			activeLanguages={activeLanguages}
			translationAvailable={isGroupChatTranslationAvailable(tenantData)}
			prefill={
				isEditMode
					? editPrefill
					: calendar?.slot
						? {
								startDate: dayjs(calendar.slot.start).format(
									'YYYY-MM-DD'
								),
								startTime: dayjs(calendar.slot.start).format(
									'HH:mm'
								),
								duration: dayjs(calendar.slot.end).diff(
									calendar.slot.start,
									'minute'
								),
								repeatCount: 1
							}
						: circlePrefill
			}
			topicOptions={topicOptions.length ? topicOptions : undefined}
			editChatId={editChatId}
			people={people}
			compact={Boolean(calendar) || !fromL}
			calendarDone={calendar?.close}
			calendarBack={calendar?.back}
			onSubmittingChange={calendar?.onSubmittingChange}
			className={stepEnterClass.trim() || undefined}
		/>
	);
	if (calendar)
		return (
			<div className="conversationCreate" style={{ height: 'auto' }}>
				{calendar.names.length > 0 && (
					<p>
						{translate('groupChat.format.fromCalendarCircle', {
							names: calendar.names.join(', ')
						})}
					</p>
				)}
				{circleForm}
			</div>
		);
	return (
		<div className="conversationCreate" ref={surfaceRef} onInput={onInput}>
			<PanelHeader
				title={translate('groupChat.format.panelTitle')}
				menuLabel={translate('groupChat.format.panelMenu')}
				menuDisabled
			/>
			{step === 'circle' && circlePreset && !isEditMode && (
				<p
					className="conversationCreate__cardText"
					aria-live="polite"
					data-testid="circle-preset-note"
				>
					{translate('groupChat.format.fromCalendarCircle', {
						names: circlePreset.names.join(', ')
					})}
				</p>
			)}
			{step === 'circle' ? (
				circleForm
			) : step === 'directLink' ? (
				<div
					className={`conversationCreate__single${
						fromL ? '' : ' conversationCreate__single--compact'
					}${stepEnterClass}`}
				>
					{openLinkPreset && (
						<p
							className="conversationCreate__cardText"
							aria-live="polite"
							data-testid="invitation-preset-note"
						>
							{translate('directInvitation.fromCalendarOpenLink')}
						</p>
					)}
					{invitationPreset && (
						<p
							className="conversationCreate__cardText"
							role="status"
							data-testid="invitation-preset-note"
						>
							{translate('directInvitation.fromCalendar', {
								range: formatPresetRange(
									invitationPreset,
									i18n.language
								)
							})}
						</p>
					)}
					{renderDirectLinkCard()}
				</div>
			) : step === 'internal' ? (
				<div
					className={`conversationCreate__single${
						fromL ? '' : ' conversationCreate__single--compact'
					}${stepEnterClass}`}
				>
					{renderInternalCard()}
				</div>
			) : (
				renderPicker()
			)}
			{directInvitationSetup.dialog}
			{discardDialog}
			{createdDirectLink && (
				<DirectLinkShareDialog
					open
					link={createdDirectLink}
					fullScreen={!fromL}
					onClose={() => {
						setCreatedDirectLink(undefined);
						navigate(consultantConversationList);
					}}
				/>
			)}
			{/* Figma: the back control is a mobile-only affordance. */}
			{!fromL && (
				<BackPill
					label={translate('groupChat.format.back')}
					onClick={handleBackButton}
				/>
			)}
		</div>
	);
};

const EditConversationRoute = ({
	agencyFormats,
	roomId,
	chatId
}: {
	agencyFormats: AgencyFormatSource[];
	roomId: string;
	chatId: number;
}) => {
	const { userData } = useContext(UserDataContext);
	// The group lookup carries the current chat owner. Omitting the
	// individual session ID also rules out its numeric and handover fallbacks.
	const { session, ready } = useSession(roomId, undefined, chatId);
	if (!ready) return <Loading />;
	if (
		!session?.isGroup ||
		session.item?.id !== chatId ||
		session.item.matrixRoomId !== roomId
	) {
		return <Navigate to={consultantConversationList} replace />;
	}
	if (!canEditGroupChatSettings(session, userData)) {
		return <Navigate to={consultantGroupChatPath(chatId)} replace />;
	}
	return (
		<CreateConversationFlow
			agencyFormats={agencyFormats}
			editSession={session}
		/>
	);
};

export const CreateConversationView = () => {
	const { groupId, sessionId } = useParams<{
		groupId: string;
		sessionId: string;
	}>();
	const { tenant: tenantData, isLoading } = useTenantState();
	const { agencies: agencyFormats, isLoading: agencyFormatsLoading } =
		useCounsellorAgencyFormats();
	// Wait for the current agency-id set. A later refresh of the same set
	// (e.g. the session list mounting) must not unmount a flow with a draft.
	const agencyFormatsKey = agencyFormats.map(({ id }) => id).join(',');
	const agencyFormatsReadyFor = useRef<string | null>(null);
	if (!agencyFormatsLoading) {
		agencyFormatsReadyFor.current = agencyFormatsKey;
	}

	if (isLoading || agencyFormatsReadyFor.current !== agencyFormatsKey) {
		return <Loading />;
	}

	const availability = getConversationFormatAvailability(
		tenantData,
		agencyFormats
	);
	if (
		!availability.internal &&
		!availability.circle &&
		getDirectLinkMedia(tenantData, agencyFormats).length === 0
	) {
		return <Navigate to={consultantConversationList} replace />;
	}

	if (sessionId !== undefined) {
		// The practice circle (FE#2545) has a practice id, which is negative:
		// its "Chat-Einstellungen" open only while practising.
		const editableId =
			isGroupChatId(sessionId) ||
			(isPracticeMode() && isPracticeId(sessionId));
		if (!groupId || !editableId) {
			return <Navigate to={consultantConversationList} replace />;
		}
		return (
			<EditConversationRoute
				key={`${groupId}/${sessionId}`}
				agencyFormats={agencyFormats}
				roomId={groupId}
				chatId={Number(sessionId)}
			/>
		);
	}
	return <CreateConversationFlow agencyFormats={agencyFormats} />;
};
