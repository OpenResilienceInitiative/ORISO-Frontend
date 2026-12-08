import * as React from 'react';
import {
	Typography,
	Accordion,
	AccordionDetails,
	AccordionSummary,
	Alert,
	Avatar,
	Box,
	Button,
	Divider,
	List,
	ListItemButton,
	ListItemText,
	Radio,
	Checkbox,
	FormControl
} from '@mui/material';
import {
	FC,
	useContext,
	useState,
	useEffect,
	SetStateAction,
	Dispatch,
	useCallback,
	useRef,
	useMemo
} from 'react';
import ExpandMoreRoundedIcon from '@mui/icons-material/ExpandMoreRounded';
import CheckCircleRoundedIcon from '@mui/icons-material/CheckCircleRounded';
import { useTranslation } from 'react-i18next';
import { LocaleContext } from '../../../globalState/context/LocaleContext';
import {
	RegistrationContext,
	RegistrationData
} from '../../../globalState/provider/RegistrationProvider';
import { apiGetTopicsData } from '../../../api/apiGetTopicsData';
import { apiGetTopicGroups } from '../../../api/apiGetTopicGroups';
import { TopicsDataInterface } from '../../../globalState/interfaces/TopicsDataInterface';
import { Loading } from '../../../components/app/Loading';
import TaskAltIcon from '@mui/icons-material/TaskAlt';
import { UrlParamsContext } from '../../../globalState/provider/UrlParamsProvider';
import {
	buildRegistrationTopicPresentationGroups,
	singleCategoryTopicOrder,
	getRegistrationTopicDisplay,
	getRegistrationTopicKey,
	getRegistrationTopicIcon,
	registrationMd3,
	registrationMotion,
	registrationScreenIntroSx,
	registrationScreenTitleSx,
	RegistrationTopicPresentationGroup
} from '../registrationDesign/registrationDesign';
import { RegistrationTopicSearchContext } from '../topicSearch/RegistrationTopicSearchContext';
import { buildTopicSearchIndex } from '../topicSearch/topicSearchEngine';
import { buildTopicSearchDocuments } from '../topicSearch/topicSearchDocuments';
import { showsTopicIcons, textIn } from '../../journey/journeyModel';

/**
 * `single` picks the main topic out of all; `multiple` ticks every topic that applies; `main`
 * picks the main topic out of the ticked ones.
 */
type TopicSelectionMode = 'single' | 'multiple' | 'main';

type TopicSelectionProps = {
	onChange: Dispatch<SetStateAction<Partial<RegistrationData>>>;
	nextStepUrl: string;
	onNextClick(): void;
};

export const MultipleTopicSelection: FC<TopicSelectionProps> = (props) => (
	<TopicSelection {...props} mode="multiple" />
);

export const MainTopicSelection: FC<TopicSelectionProps> = (props) => (
	<TopicSelection {...props} mode="main" />
);

const TopicSelectionHeading = ({
	title,
	description
}: {
	title: string;
	description?: string;
}) => (
	<Box sx={{ display: 'grid', gap: 1, mb: 3 }}>
		<Typography component="h1" sx={registrationScreenTitleSx}>
			{title}
		</Typography>
		{description && (
			<Typography sx={registrationScreenIntroSx}>
				{description}
			</Typography>
		)}
	</Box>
);

export const TopicSelection: FC<
	TopicSelectionProps & { mode?: TopicSelectionMode }
> = ({ onChange, mode = 'single' }) => {
	const { setDisabledNextButton, registrationData, topicEntry } =
		useContext(RegistrationContext);
	const multiple = mode === 'multiple';
	const showIcons = showsTopicIcons(topicEntry);
	const offeredTopicIds =
		mode === 'main' ? registrationData?.topicIds : undefined;
	const [ticked, setTicked] = useState<number[]>(
		() => registrationData?.topicIds ?? []
	);
	const {
		topic: preselectedTopic,
		agency: preselectedAgency,
		consultant: preselectedConsultant
	} = useContext(UrlParamsContext);
	const { t } = useTranslation();
	const { locale } = useContext(LocaleContext);
	const [value, setValue] = useState<number | undefined>(
		registrationData?.mainTopicId || undefined
	);
	const [topicGroups, setTopicGroups] =
		useState<RegistrationTopicPresentationGroup[]>();
	const [topics, setTopics] = useState<TopicsDataInterface[]>();
	const [topicOrder, setTopicOrder] = useState<number[]>();
	const [listView, setListView] = useState<boolean>(false);
	const [topicGroupId, setTopicGroupId] = useState<number | undefined>(
		registrationData?.topicGroupId || undefined
	);
	const [selectedPlacementId, setSelectedPlacementId] = useState<
		string | undefined
	>();
	const [loadError, setLoadError] = useState<boolean>(false);
	const [reloadKey, setReloadKey] = useState<number>(0);
	const [expandedTopicGroupIds, setExpandedTopicGroupIds] = useState<
		number[]
	>([]);
	const topicGroupRefs = useRef<Record<number, HTMLDivElement | null>>({});
	/* The roving tabindex needs a placement that is actually rendered. With
	   every group closed on first paint and `unmountOnExit`, a fallback to
	   the very first placement pointed into a collapsed group: the open
	   group's radios all got `tabIndex={-1}` and nobody could Tab into the
	   step. So the fallback follows what is open. */
	const firstGroupedPlacementId = useMemo(() => {
		const placements = topicGroups?.flatMap(
			(topicGroup) => topicGroup.topics
		);
		return (
			placements?.find((placement) =>
				expandedTopicGroupIds.includes(placement.topicGroupId)
			)?.placementId ?? placements?.[0]?.placementId
		);
	}, [expandedTopicGroupIds, topicGroups]);
	const activeGroupedPlacementId = useMemo(() => {
		if (selectedPlacementId) {
			return selectedPlacementId;
		}

		if (value == null) {
			return firstGroupedPlacementId;
		}

		return (
			topicGroups
				?.flatMap((topicGroup) => topicGroup.topics)
				.find(
					(placement) =>
						placement.topic.id === value &&
						(!topicGroupId ||
							placement.topicGroupId === topicGroupId)
				)?.placementId || firstGroupedPlacementId
		);
	}, [
		firstGroupedPlacementId,
		selectedPlacementId,
		topicGroupId,
		topicGroups,
		value
	]);
	const compareTopicsByDisplayName = useCallback(
		(a: TopicsDataInterface, b: TopicsDataInterface) =>
			getRegistrationTopicDisplay(a, locale).title.localeCompare(
				getRegistrationTopicDisplay(b, locale).title,
				locale
			),
		[locale]
	);

	const scrollTopicGroupIntoView = useCallback((groupId: number) => {
		window.setTimeout(() => {
			const node = topicGroupRefs.current[groupId];
			if (!node || typeof window === 'undefined') {
				return;
			}

			const prefersReducedMotion =
				typeof window.matchMedia === 'function' &&
				window.matchMedia('(prefers-reduced-motion: reduce)').matches;
			const behavior: ScrollBehavior = prefersReducedMotion
				? 'auto'
				: 'smooth';

			const rect = node.getBoundingClientRect();
			const stickyStepper = document.querySelector<HTMLElement>(
				'.registrationStepperSticky'
			);
			const stickyBottom =
				stickyStepper?.getBoundingClientRect().bottom || 88;
			const targetTop = Math.max(64, stickyBottom + 12);
			const shouldScroll =
				rect.top < targetTop || rect.top > targetTop + 24;
			if (!shouldScroll) {
				return;
			}

			const scrollRoot = node.closest<HTMLElement>(
				'.stageLayout--registration'
			);
			const scrollTop =
				scrollRoot && scrollRoot.scrollHeight > scrollRoot.clientHeight
					? scrollRoot.scrollTop
					: window.scrollY;
			const top = Math.max(0, scrollTop + rect.top - targetTop);

			if (
				scrollRoot &&
				scrollRoot.scrollHeight > scrollRoot.clientHeight
			) {
				scrollRoot.scrollTo({ top, behavior });
				return;
			}

			window.scrollTo({ top, behavior });
		}, 160);
	}, []);

	const toggleTopicGroup = useCallback(
		(groupId: number) => {
			const isExpanded = expandedTopicGroupIds.includes(groupId);
			setExpandedTopicGroupIds((currentIds) => {
				return isExpanded
					? currentIds.filter((id) => id !== groupId)
					: [...currentIds, groupId];
			});
			if (!isExpanded) {
				scrollTopicGroupIntoView(groupId);
			}
		},
		[expandedTopicGroupIds, scrollTopicGroupIntoView]
	);

	// A header-search pick takes the same path as a click on the topic's row.
	const registerTopicSearch = useContext(RegistrationTopicSearchContext);
	const selectTopicFromSearch = useCallback(
		(topicId: number) => {
			const topic = topics?.find(({ id }) => id === topicId);
			if (!topic) {
				return;
			}
			if (multiple) {
				setTicked((current) =>
					current.includes(topicId) ? current : [...current, topicId]
				);
			}

			if (listView || !topicGroups?.length) {
				if (multiple) return;
				setValue(topic.id);
				setTopicGroupId(undefined);
				setSelectedPlacementId(`list/${topic.id}`);
				onChange({
					mainTopic: topic,
					topicGroupId: undefined,
					topicIcon: undefined
				});
				return;
			}

			const placements = topicGroups.flatMap(
				(topicGroup) => topicGroup.topics
			);
			const placement =
				placements.find(
					(candidate) =>
						candidate.topic.id === topicId &&
						expandedTopicGroupIds.includes(candidate.topicGroupId)
				) ||
				placements.find((candidate) => candidate.topic.id === topicId);
			if (!placement) {
				return;
			}

			if (!multiple) {
				setValue(topic.id);
				setTopicGroupId(placement.topicGroupId);
				setSelectedPlacementId(placement.placementId);
				onChange({
					mainTopic: placement.topic,
					topicGroupId: placement.topicGroupId,
					topicIcon: placement.icon
				});
			}
			setExpandedTopicGroupIds((currentIds) =>
				currentIds.includes(placement.topicGroupId)
					? currentIds
					: [...currentIds, placement.topicGroupId]
			);
			scrollTopicGroupIntoView(placement.topicGroupId);
		},
		[
			expandedTopicGroupIds,
			listView,
			multiple,
			onChange,
			scrollTopicGroupIntoView,
			topicGroups,
			topics
		]
	);
	const topicSearchData = useMemo(() => {
		if (!topics || topics.length < 2) {
			return null;
		}

		const groupsByTopicId = new Map<
			number,
			RegistrationTopicPresentationGroup[]
		>();
		(topicGroups || []).forEach((topicGroup) =>
			topicGroup.topicIds.forEach((id) =>
				groupsByTopicId.set(id, [
					...(groupsByTopicId.get(id) || []),
					topicGroup
				])
			)
		);

		// Grouped view: a topic without a placement cannot be selected.
		const searchable =
			listView || !topicGroups?.length
				? topics
				: topics.filter(({ id }) => groupsByTopicId.has(id));

		return {
			entries: searchable.map((topic) => ({
				topicId: topic.id,
				title: getRegistrationTopicDisplay(topic, locale).title,
				category: groupsByTopicId.get(topic.id)?.[0]?.name,
				icon: getRegistrationTopicIcon(topic)
			})),
			index: buildTopicSearchIndex(
				buildTopicSearchDocuments(
					searchable.map((topic) => ({
						id: topic.id,
						key: getRegistrationTopicKey(topic),
						extraTitles: [
							topic.name,
							topic.titles?.long,
							topic.titles?.short
						].filter(Boolean),
						extraDescription: topic.description
					}))
				)
			)
		};
	}, [listView, locale, topicGroups, topics]);
	// Avoids re-registering the search on every group expand.
	const selectTopicFromSearchRef = useRef(selectTopicFromSearch);
	useEffect(() => {
		selectTopicFromSearchRef.current = selectTopicFromSearch;
	}, [selectTopicFromSearch]);
	useEffect(() => {
		if (!topicSearchData) {
			registerTopicSearch(null);
			return;
		}

		registerTopicSearch({
			...topicSearchData,
			select: (topicId) => selectTopicFromSearchRef.current(topicId)
		});
		return () => registerTopicSearch(null);
	}, [registerTopicSearch, topicSearchData]);

	useEffect(() => {
		if (!topicGroups?.length) {
			return;
		}

		setExpandedTopicGroupIds((currentIds) => {
			const existingIds = currentIds.filter((id) =>
				topicGroups.some((topicGroup) => topicGroup.id === id)
			);
			if (existingIds.length > 0) {
				return existingIds;
			}

			const selectedGroupId =
				topicGroupId ||
				(value != null
					? topicGroups.find((topicGroup) =>
							topicGroup.topicIds.includes(value)
						)?.id
					: undefined);

			if (!topicGroupId && selectedGroupId) {
				setTopicGroupId(selectedGroupId);
			}

			// Frank, 2026-09-07: every group starts closed. Only a group that
			// already holds the visitor's choice opens, so a return to this
			// step still shows what was picked. Opening the first group by
			// default made the list look decided before anyone had decided.
			return selectedGroupId ? [selectedGroupId] : [];
		});

		if (!selectedPlacementId && value != null) {
			const selectedPlacement = topicGroups
				.flatMap((topicGroup) => topicGroup.topics)
				.find(
					(placement) =>
						placement.topic.id === value &&
						(!topicGroupId ||
							placement.topicGroupId === topicGroupId)
				);

			if (selectedPlacement) {
				setSelectedPlacementId(selectedPlacement.placementId);
			}
		}
	}, [topicGroups, topicGroupId, value, selectedPlacementId]);

	const tickedOnScreen = useMemo(
		() => ticked.filter((id) => topics?.some((topic) => topic.id === id)),
		[ticked, topics]
	);
	const toggleTicked = useCallback(
		(topicId: number) =>
			setTicked((current) =>
				current.includes(topicId)
					? current.filter((id) => id !== topicId)
					: [...current, topicId]
			),
		[]
	);

	const storedMainTopicId = registrationData?.mainTopic?.id;
	useEffect(() => {
		if (!multiple || !topics) return;
		setDisabledNextButton(tickedOnScreen.length === 0);
		const only =
			tickedOnScreen.length === 1
				? topics.find((topic) => topic.id === tickedOnScreen[0])
				: undefined;
		const keepsMainTopic =
			storedMainTopicId !== undefined &&
			tickedOnScreen.includes(storedMainTopicId);
		const change: Partial<RegistrationData> = { topicIds: tickedOnScreen };
		if (only && only.id !== storedMainTopicId) {
			change.mainTopic = only;
			change.topicGroupId = undefined;
			change.topicIcon = undefined;
		}
		if (!only && !keepsMainTopic && storedMainTopicId !== undefined) {
			change.mainTopic = undefined;
			change.mainTopicId = undefined;
			change.topicGroupId = undefined;
			change.topicIcon = undefined;
		}
		onChange(change);
	}, [
		multiple,
		onChange,
		setDisabledNextButton,
		storedMainTopicId,
		tickedOnScreen,
		topics
	]);

	useEffect(() => {
		if (multiple) return;
		const hasGroupedTopic =
			value != null &&
			topicGroups?.some((topicGroup) =>
				topicGroup.topicIds.includes(value)
			);
		const hasListedTopic =
			value != null &&
			listView &&
			topics?.some((topic) => topic.id === value);

		if (hasGroupedTopic || hasListedTopic) {
			setDisabledNextButton(false);
		} else if (mode === 'main' && topics) {
			setDisabledNextButton(true);
		}
	}, [
		multiple,
		mode,
		setDisabledNextButton,
		value,
		topicGroups,
		listView,
		topics
	]);

	useEffect(() => {
		setListView(
			mode === 'main' || !!(preselectedAgency || preselectedConsultant)
		);
	}, [mode, preselectedConsultant, preselectedAgency]);

	useEffect(() => {
		if (topics?.length === 1 && multiple) {
			setTicked([topics[0].id]);
			return;
		}
		if (topics?.length === 1) {
			setValue(topics[0].id);
			onChange({
				mainTopic: topics[0],
				topicIcon: undefined
			});
		}
	}, [topics, onChange, multiple]);

	useEffect(() => {
		if (!registrationData?.mainTopic?.id) {
			return;
		}

		/* Show the carried-over pick, but do not confirm it here: this effect
		   cannot see the list, so it used to enable Next for a subject area
		   this centre does not offer and never renders (#1524). The effect
		   above already enables Next once the value is in what is on screen,
		   which is the only place that knows. */
		setValue(registrationData.mainTopic.id);
	}, [registrationData?.mainTopic]);

	useEffect(() => {
		const consultantTopicIds = [
			...new Set(
				(preselectedConsultant?.agencies || []).flatMap(
					(agency) => agency.topicIds ?? []
				)
			)
		];
		const effectiveTopicIds =
			consultantTopicIds.length > 0
				? consultantTopicIds
				: registrationData?.agency?.topicIds || [];

		const filterConsultantTopics = (t: TopicsDataInterface) => {
			if (!preselectedConsultant) {
				return true;
			}

			if (effectiveTopicIds.length === 0) {
				return false;
			}

			return effectiveTopicIds.includes(t.id);
		};

		const filterAgencyTopics = (t: TopicsDataInterface) =>
			!preselectedAgency || preselectedAgency.topicIds?.includes(t.id);

		const getFilteredTopics = (topics: TopicsDataInterface[]) =>
			topics
				// Filter topic by preselected topic
				.filter(
					(t) => !preselectedTopic || t.id === preselectedTopic?.id
				)
				// Filter topics by consultant topics
				.filter(filterConsultantTopics)
				// Filter topics by preselected agency
				.filter(filterAgencyTopics)
				.filter(
					(t) => !offeredTopicIds || offeredTopicIds.includes(t.id)
				);
		let cancelled = false;

		(async () => {
			setTopics(undefined);
			setTopicGroups(undefined);
			setLoadError(false);

			try {
				// LocaleProvider writes the `lang` cookie (which picks the topic language)
				// in its own effect, after this one: let it run first.
				await Promise.resolve();
				if (cancelled) return;
				const topicsResponse = await apiGetTopicsData();
				// The categories are optional: without them the built-in clusters apply.
				const topicGroupsResponse = await apiGetTopicGroups().catch(
					() => undefined
				);
				const filteredTopics = getFilteredTopics(topicsResponse);
				const categoryOrder = singleCategoryTopicOrder(
					filteredTopics,
					topicGroupsResponse?.data?.items
				);
				const presentationGroups = categoryOrder
					? []
					: buildRegistrationTopicPresentationGroups(
							filteredTopics,
							locale,
							topicGroupsResponse?.data?.items
						);
				const nextListView =
					mode === 'main' ||
					!!(preselectedAgency || preselectedConsultant) ||
					presentationGroups.length === 0;

				if (cancelled) return;

				setExpandedTopicGroupIds((currentIds) => {
					const existingIds = currentIds.filter((id) =>
						presentationGroups.some(
							(topicGroup) => topicGroup.id === id
						)
					);

					if (existingIds.length > 0) {
						return existingIds;
					}

					// All closed on first paint (see the effect above).
					return [];
				});
				setTopicGroups(presentationGroups);
				setListView(nextListView);
				setTopicOrder(categoryOrder);
				setTopics(filteredTopics);
			} catch (e) {
				if (cancelled) return;

				setTopicGroups([]);
				setListView(true);
				setTopics([]);
				setLoadError(true);
			}
		})();

		return () => {
			cancelled = true;
		};
	}, [
		locale,
		preselectedConsultant,
		preselectedAgency,
		preselectedTopic,
		registrationData?.agency?.topicIds,
		offeredTopicIds,
		mode,
		reloadKey
	]);

	const heading =
		mode === 'multiple'
			? {
					title:
						textIn(topicEntry?.topicsTitle, locale) ||
						t('registration.topicEntry.multipleTitle'),
					description: textIn(topicEntry?.topicsDescription, locale)
				}
			: mode === 'main'
				? {
						title:
							textIn(topicEntry?.mainTitle, locale) ||
							t('registration.topicEntry.mainTitle'),
						description: textIn(topicEntry?.mainDescription, locale)
					}
				: undefined;

	return (
		<>
			{heading && (
				<TopicSelectionHeading
					title={heading.title}
					description={heading.description || undefined}
				/>
			)}
			{topics?.length === 1 && !heading ? (
				<Typography
					component="h1"
					variant="h3"
					sx={{ mb: '24px', ...registrationScreenTitleSx }}
				>
					{t('registration.topic.oneResult')}
				</Typography>
			) : (
				<></>
			)}
			{topics === undefined || topicGroups === undefined ? (
				<Box
					sx={{
						mt: '80px',
						width: '100%',
						display: 'flex',
						justifyContent: 'center'
					}}
				>
					<Loading />
				</Box>
			) : loadError ? (
				<Alert
					severity="error"
					role="alert"
					data-cy="topic-selection-load-error"
					sx={{ mt: '8px', borderRadius: '16px' }}
					action={
						<Button
							color="inherit"
							size="small"
							onClick={() => setReloadKey((key) => key + 1)}
						>
							{t('registration.topic.loadErrorRetry')}
						</Button>
					}
				>
					{t('registration.topic.loadError')}
				</Alert>
			) : topics.length === 0 ? (
				<Typography
					role="status"
					data-cy="topic-selection-empty"
					sx={{ mt: '8px', ...registrationScreenIntroSx }}
				>
					{t('registration.topic.empty')}
				</Typography>
			) : (
				<FormControl sx={{ width: '100%' }}>
					<Box
						role={multiple ? 'group' : 'radiogroup'}
						aria-label={heading?.title ?? 'topic-selection'}
						data-topic-list
						data-cy={
							multiple
								? 'topic-checkbox-group'
								: 'topic-radio-group'
						}
						sx={{
							display: 'grid',
							gap: 1.5,
							pb: { xs: 2, md: 0 }
						}}
					>
						{listView
							? [...(topics || [])]
									.sort(
										topicOrder
											? (a, b) =>
													topicOrder.indexOf(a.id) -
													topicOrder.indexOf(b.id)
											: compareTopicsByDisplayName
									)
									.map((topic, index) => (
										<TopicSelect
											key={`${topic.id}`}
											topics={topics}
											index={index}
											topic={topic}
											topicIcon={getRegistrationTopicIcon(
												topic
											)}
											showIcon={showIcons}
											locale={locale}
											checked={
												multiple
													? ticked.includes(topic.id)
													: value === topic?.id
											}
											multiple={multiple}
											tabIndex={
												multiple ||
												value === topic.id ||
												(value == null && index === 0)
													? 0
													: -1
											}
											singleTopic={
												!multiple && topics.length === 1
											}
											onChange={() => {
												if (multiple) {
													toggleTicked(topic.id);
													return;
												}
												setValue(topic.id);
												setTopicGroupId(undefined);
												setSelectedPlacementId(
													`list/${topic.id}`
												);
												onChange({
													mainTopic: topic,
													topicGroupId: undefined,
													topicIcon: undefined
												});
											}}
										/>
									))
							: (topicGroups || []).map(
									(topicGroup, groupIndex) => {
										const expanded =
											expandedTopicGroupIds.includes(
												topicGroup.id
											);
										const holdsSelection = multiple
											? topicGroup.topicIds.some((id) =>
													ticked.includes(id)
												)
											: topicGroup.id === topicGroupId &&
												value != null;
										const enterDelay =
											130 + groupIndex * 55;

										return (
											<Accordion
												className="registrationTopicGroup"
												data-cy={`topic-group-${topicGroup.id}`}
												key={`topicGroup-${topicGroup.id}`}
												ref={(node) => {
													topicGroupRefs.current[
														topicGroup.id
													] = node;
												}}
												expanded={expanded}
												onChange={() =>
													toggleTopicGroup(
														topicGroup.id
													)
												}
												disableGutters
												elevation={0}
												TransitionProps={{
													unmountOnExit: true,
													timeout: {
														enter: 260,
														exit: 200
													},
													style: {
														transitionTimingFunction:
															registrationMotion.easeOut,
														transitionDelay:
															expanded
																? '0ms'
																: '50ms'
													}
												}}
												sx={{
													'boxShadow': 'none',
													'border': `1px solid ${registrationMd3.outlineVariant}`,
													'borderRadius': '32px',
													'overflow': 'hidden',
													'backgroundColor':
														registrationMd3.surface,
													'position': 'relative',
													'willChange':
														'transform, box-shadow',
													'animation': `registrationTopicGroupEnter ${registrationMotion.slow} ${registrationMotion.easeOut} ${enterDelay}ms both`,
													'transition': `transform ${registrationMotion.standard} ${registrationMotion.softSpring}, box-shadow ${registrationMotion.standard} ${registrationMotion.easeOut}, border-color ${registrationMotion.standard} ${registrationMotion.easeOut}`,
													'&:before': {
														display: 'none'
													},
													'&&, &&:first-of-type, &&:last-of-type':
														{
															borderRadius: '32px'
														},
													'&:hover': {
														transform:
															'translateY(-2px) scale(1.012)',
														boxShadow:
															'0 18px 38px rgba(27, 27, 28, 0.12)',
														borderColor:
															'rgba(45, 111, 123, 0.32)',
														zIndex: 2
													},
													'&:hover + .registrationTopicGroup':
														{
															transform:
																'translateY(2px) scale(0.996)'
														},
													'&:has(+ .registrationTopicGroup:hover)':
														{
															transform:
																'translateY(-1px) scale(0.998)'
														},
													'& .MuiAccordionSummary-root:hover':
														{
															backgroundColor:
																registrationMd3.hoverLayer
														},
													'&&.Mui-expanded': {
														margin: 0,
														borderRadius: '32px'
													},
													'@keyframes registrationTopicGroupEnter':
														{
															'0%': {
																opacity: 0,
																translate:
																	'0 18px',
																scale: 0.985
															},
															'100%': {
																opacity: 1,
																translate:
																	'0 0',
																scale: 1
															}
														},
													'@media (hover: none)': {
														'&:hover': {
															transform: 'none',
															boxShadow: 'none'
														},
														'&:hover + .registrationTopicGroup':
															{
																transform:
																	'none'
															},
														'&:has(+ .registrationTopicGroup:hover)':
															{
																transform:
																	'none'
															}
													},
													'@media (prefers-reduced-motion: reduce)':
														{
															'animation': 'none',
															'transition':
																'none',
															'&:hover': {
																transform:
																	'none'
															}
														}
												}}
											>
												<AccordionSummary
													expandIcon={
														<ExpandMoreRoundedIcon
															sx={{
																color: registrationMd3.onSurfaceVariant,
																width: 32,
																height: 32,
																transition: `transform ${registrationMotion.standard} ${registrationMotion.easeOut}`
															}}
														/>
													}
													aria-controls={`panel-${topicGroup.categoryId}-content`}
													id={`panel-${topicGroup.categoryId}`}
													sx={{
														'minHeight': 68,
														'px': 2,
														'borderRadius': '32px',
														'background': `linear-gradient(100deg, ${registrationMd3.surfaceContainerHigh} 0%, ${registrationMd3.surfaceContainerLow} 90%)`,
														'transition': `background-color ${registrationMotion.standard} ${registrationMotion.easeOut}`,
														'&.Mui-expanded': {
															borderRadius:
																'32px 32px 0 0'
														},
														'& .MuiAccordionSummary-content':
															{
																alignItems:
																	'center',
																gap: 1.5,
																my: 1.25,
																minWidth: 0
															},
														'& .MuiAccordionSummary-content.Mui-expanded':
															{
																m: '10px 0'
															}
													}}
												>
													{showIcons && (
														<Avatar
															src={
																topicGroup.icon
															}
															alt=""
															imgProps={{
																loading: 'lazy',
																decoding:
																	'async'
															}}
															sx={{
																width: 52,
																height: 52,
																bgcolor:
																	'transparent',
																border: `2px solid ${registrationMd3.onSurface}`,
																flexShrink: 0
															}}
														/>
													)}
													<Typography
														variant="h6"
														sx={{
															flex: 1,
															minWidth: 0,
															fontWeight: 700,
															color: registrationMd3.onSurface
														}}
													>
														{topicGroup.name}
													</Typography>
													{holdsSelection &&
														!expanded && (
															<CheckCircleRoundedIcon
																sx={{
																	color: registrationMd3.primaryText,
																	fontSize: 20,
																	mr: 0.5
																}}
																aria-hidden
															/>
														)}
												</AccordionSummary>
												<AccordionDetails
													sx={{ p: 0 }}
													data-cy={`topic-group-${topicGroup.id}-topic-selection-radio-group`}
												>
													{/* The radiogroup above groups the rows; a
													    <ul> of non-<li> rows is not a list (#1338). */}
													<List
														disablePadding
														component="div"
													>
														{topicGroup.topics.map(
															(
																placement,
																index
															) => (
																<TopicSelect
																	key={
																		placement.placementId
																	}
																	topics={
																		topics
																	}
																	index={
																		index
																	}
																	topic={
																		placement.topic
																	}
																	topicIcon={
																		placement.icon
																	}
																	showIcon={
																		showIcons
																	}
																	locale={
																		locale
																	}
																	checked={
																		multiple
																			? ticked.includes(
																					placement
																						.topic
																						.id
																				)
																			: selectedPlacementId ===
																				placement.placementId
																	}
																	multiple={
																		multiple
																	}
																	tabIndex={
																		multiple ||
																		activeGroupedPlacementId ===
																			placement.placementId
																			? 0
																			: -1
																	}
																	onChange={() => {
																		if (
																			multiple
																		) {
																			toggleTicked(
																				placement
																					.topic
																					.id
																			);
																			return;
																		}
																		setValue(
																			placement
																				.topic
																				.id
																		);
																		setTopicGroupId(
																			topicGroup.id
																		);
																		setSelectedPlacementId(
																			placement.placementId
																		);
																		onChange(
																			{
																				mainTopic:
																					placement.topic,
																				topicGroupId:
																					topicGroup.id,
																				topicIcon:
																					placement.icon
																			}
																		);
																	}}
																/>
															)
														)}
													</List>
												</AccordionDetails>
											</Accordion>
										);
									}
								)}
					</Box>
				</FormControl>
			)}
		</>
	);
};

const TopicSelect = ({
	topics,
	topic,
	topicIcon,
	showIcon,
	locale,
	index,
	onChange,
	checked,
	tabIndex,
	singleTopic = false,
	multiple = false
}: {
	topics: TopicsDataInterface[];
	topic: TopicsDataInterface;
	topicIcon: string;
	showIcon: boolean;
	locale?: string;
	index: number;
	onChange: () => void;
	checked: boolean;
	tabIndex: number;
	singleTopic?: boolean;
	multiple?: boolean;
}) => {
	const display = getRegistrationTopicDisplay(topic, locale);
	const handleKeyDown = (event: React.KeyboardEvent<HTMLElement>) => {
		if (event.key === 'Enter' || event.key === ' ') {
			event.preventDefault();
			onChange();
			return;
		}

		if (
			event.key !== 'ArrowDown' &&
			event.key !== 'ArrowRight' &&
			event.key !== 'ArrowUp' &&
			event.key !== 'ArrowLeft'
		) {
			return;
		}

		const group = event.currentTarget.closest('[data-topic-list]');
		const radios = Array.from(
			group?.querySelectorAll<HTMLElement>(
				`[role="${multiple ? 'checkbox' : 'radio'}"]:not([aria-disabled="true"])`
			) || []
		);
		const currentIndex = radios.indexOf(event.currentTarget);

		if (currentIndex < 0 || radios.length === 0) {
			return;
		}

		event.preventDefault();
		const direction =
			event.key === 'ArrowDown' || event.key === 'ArrowRight' ? 1 : -1;
		const nextIndex =
			(currentIndex + direction + radios.length) % radios.length;
		radios[nextIndex].focus();
		if (!multiple) radios[nextIndex].click();
	};

	return (
		<Box sx={{ listStyle: 'none' }}>
			{index > 0 && <Divider component="div" sx={{ mx: 2 }} />}
			<ListItemButton
				data-cy={`topic-selection-radio-${topic.id}`}
				role={multiple ? 'checkbox' : 'radio'}
				aria-checked={checked}
				aria-disabled={singleTopic || undefined}
				tabIndex={singleTopic ? -1 : tabIndex}
				selected={checked}
				disabled={singleTopic}
				onClick={onChange}
				onKeyDown={handleKeyDown}
				sx={{
					'px': 2,
					'py': 1.5,
					'alignItems': 'flex-start',
					'gap': 1.75,
					'backgroundColor': checked
						? registrationMd3.selectedLayer
						: registrationMd3.surface,
					'transition': `background-color ${registrationMotion.standard} ${registrationMotion.easeOut}, transform ${registrationMotion.quick} ${registrationMotion.easeOut}`,
					'&:hover': {
						backgroundColor: checked
							? registrationMd3.selectedLayer
							: registrationMd3.hoverLayer,
						transform: 'translateX(2px)'
					},
					'&.Mui-selected': {
						backgroundColor: registrationMd3.selectedLayer
					},
					'&.Mui-selected:hover': {
						backgroundColor: registrationMd3.selectedLayer
					},
					'@media (hover: none)': {
						'&:hover': {
							transform: 'none'
						}
					}
				}}
			>
				{showIcon && (
					<Avatar
						src={topicIcon}
						alt=""
						variant="rounded"
						imgProps={{
							loading: 'lazy',
							decoding: 'async'
						}}
						sx={{
							width: 64,
							height: 64,
							borderRadius: '12px',
							bgcolor: 'transparent',
							flexShrink: 0
						}}
					/>
				)}
				<ListItemText
					primary={display.title}
					secondary={display.description}
					primaryTypographyProps={{
						variant: 'subtitle1',
						color: registrationMd3.onSurface,
						fontWeight: 700,
						lineHeight: 1.35,
						sx: {
							overflowWrap: 'normal',
							wordBreak: 'normal',
							hyphens: 'auto'
						}
					}}
					secondaryTypographyProps={{
						variant: 'body2',
						color: registrationMd3.onSurfaceVariant,
						sx: {
							// Design 8b: one line per topic. The text is tenant
							// content of unbounded length, so it is clamped here
							// rather than shortened at the source.
							lineHeight: 1.45,
							display: '-webkit-box',
							WebkitLineClamp: 1,
							WebkitBoxOrient: 'vertical',
							overflow: 'hidden'
						}
					}}
					sx={{ my: 0, minWidth: 0 }}
				/>
				{multiple ? (
					<Checkbox
						checked={checked}
						tabIndex={-1}
						disableRipple
						edge="end"
						inputProps={{ 'aria-hidden': true, 'disabled': true }}
						sx={{
							pointerEvents: 'none',
							mt: 0.5,
							alignSelf: 'flex-start',
							color: registrationMd3.outline
						}}
					/>
				) : (
					<Radio
						checked={checked}
						tabIndex={-1}
						disableRipple
						edge="end"
						// Decorative: the row is the radio. A focusable input inside it
						// is a second, nested control (#1338). A disabled input swallows
						// clicks, so the icon lets them through to the row's handler.
						inputProps={{ 'aria-hidden': true, 'disabled': true }}
						sx={{
							pointerEvents: 'none',
							mt: 0.5,
							alignSelf: 'flex-start',
							color: registrationMd3.outline
						}}
						checkedIcon={
							topics.length === 1 ? (
								<TaskAltIcon color="info" />
							) : undefined
						}
						icon={
							topics.length === 1 ? (
								<TaskAltIcon color="info" />
							) : undefined
						}
					/>
				)}
			</ListItemButton>
		</Box>
	);
};
