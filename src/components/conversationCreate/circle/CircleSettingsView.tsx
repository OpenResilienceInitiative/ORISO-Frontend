import * as React from 'react';
import { useContext, useEffect, useMemo, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import {
	getBuildCommit,
	getPlatformVersion
} from '../../../resources/scripts/runtimeConfig';
import { ReactComponent as CircleIcon } from '../../../resources/img/icons/self-help-group.svg';
import { useBuildIdentityOwner } from '../../app/BuildIdentity';
import { TopicIcon } from '../TopicIcon';
import { CircleAgencyPicker } from './CircleAgencyPicker';
import { GroupChatSeriesFieldsValue } from '../../groupChat/GroupChatSeriesFields';
import { ReactComponent as AddCircleIcon } from '../../../resources/img/icons/add-circle.svg';
import { GroupChatAuthorContentFields } from '../../groupChat/GroupChatAuthorContentFields';
import {
	GroupChatAuthorContentDraft,
	syncGroupChatAuthorContentLanguages
} from '../../groupChat/groupChatAuthorContent';
import {
	buildGroupChatSeriesRequest,
	isGroupChatTopicLengthValid
} from '../../groupChat/createChatHelpers';
import { FormatCard } from '../FormatCard';
import { ScreenIntro } from '../ScreenIntro';
import { TopicMedia } from '../TopicMedia';
import { RowMenu } from '../RowMenu';
import { modalRootOf } from '../anchoredMenu';
import { languageName } from '../../../utils/languageName';
import { ScheduleRows } from './ScheduleRows';
import { CoModeratorHelpDialog } from './CoModeratorHelpDialog';
import {
	GroupChatShareDetails,
	GroupChatShareDialog
} from '../../groupChat/GroupChatShareDialog';
import { currentHostGroupChatInviteLink } from '../../groupChat/groupChatInviteLink';
import { SplitButton } from '../../splitButton/SplitButton';
import { InternalChatPerson } from '../internal/InternalChatCreateCard';
import { PersonChipGrid } from '../internal/PersonChipGrid';
import { PersonOption, PersonSelectMenu } from '../internal/PersonSelectMenu';
import { useCreateChatSubmit } from '../useCreateChatSubmit';
import {
	buildInitialAuthorContent,
	buildSeriesDefaults,
	loadCircleDefaults,
	saveCircleDefaults
} from './circleDefaults';
import { GuestAccountModeSelect } from '../../guestAccountMode/GuestAccountModeSelect';
import { emitTourEvent } from '../../productTour/tourEvents';
import { GROUP_CIRCLE_SETTINGS_OPENED } from '../../productTour/tours/groupCircleTour';
import { usePracticeTourAtStep } from '../../../practice/usePracticeTourProgress';
import {
	PRACTICE_GROUP_CIRCLE_CONFIGURE_STEP_ID,
	PRACTICE_GROUP_CIRCLE_EDIT_STEP_ID,
	PRACTICE_GROUP_CIRCLE_TOUR_ID
} from '../../../practice/practiceTourIds';
import type { GuestAccountMode } from '../../guestAccountMode/guestAccountMode';
import { UserDataContext } from '../../../globalState/context/UserDataContext';
import { readUiPreferences } from '../../../utils/uiPreferences';
import '../../groupChat/createChat.styles.scss';

/**
 * "Gesprächskreis Einstellungen" (Figma flow 8482-30552, second screen).
 * Configures welcome text, format, rules, intervals and language of the
 * moderated self-help circle. The last configuration of the agency is
 * offered as the default for the next circle; "Erstellen" stays disabled
 * until every needed config is made, then switches to the primary state.
 */

export interface CircleSettingsPrefill {
	topic?: string;
	startDate?: string;
	startTime?: string;
	/** Edit mode: the group's zone, which startDate/startTime are given in. */
	timezone?: string;
	duration?: number;
	repeatCount?: number;
	interval?: GroupChatSeriesFieldsValue['interval'];
	modality?: GroupChatSeriesFieldsValue['modality'];
	/** Edit mode: the persisted welcome text / rules to round-trip verbatim. */
	authorContent?: GroupChatAuthorContentDraft;
	/** Edit mode: the existing participants to preserve on update. */
	consultantIds?: string[];
	/** Edit mode: the agency the persisted series belongs to. */
	agencyId?: number | null;
	/** Edit mode: the circle's guest account mode (UserService#1662). */
	guestAccountMode?: GuestAccountMode;
}

interface CircleSettingsViewProps {
	calendarBack?: () => void;
	onSubmittingChange?: (pending: boolean) => void;
	calendarDone?: () => void;
	agencyOptions: { value: string; label: string }[];
	selectedAgency: number | null;
	onAgencyChange: (agencyId: number) => void;
	activeLanguages: string[];
	translationAvailable: boolean;
	prefill?: CircleSettingsPrefill;
	topicOptions?: { value: string; label: string }[];
	people?: InternalChatPerson[];
	/**
	 * When set, the form updates this existing chat instead of creating one.
	 * The parent only mounts this view once the series has been loaded and the
	 * prefill built, so the useState initializers below hydrate every field.
	 */
	editChatId?: number | null;
	/**
	 * Mobile rendering: the same card, tightly stacked into one scrolling
	 * column, and carrying the topic row plus the artwork and the name field
	 * that desktop already collected on screen 1.
	 */
	compact?: boolean;
	/** Extra class on the root, e.g. the step's enter animation. */
	className?: string;
}

export const CircleSettingsView = ({
	calendarBack,
	onSubmittingChange,
	calendarDone,
	agencyOptions,
	selectedAgency,
	onAgencyChange,
	activeLanguages,
	translationAvailable,
	prefill,
	topicOptions,
	people = [],
	editChatId,
	compact = false,
	className
}: CircleSettingsViewProps) => {
	const { t: translate, i18n } = useTranslation();
	const identityOwner = useBuildIdentityOwner();
	const { submit, leave, isSubmitting, hasError, clearError } =
		useCreateChatSubmit();
	React.useLayoutEffect(() => {
		onSubmittingChange?.(isSubmitting);
	}, [onSubmittingChange, isSubmitting]);
	/*
	 * #1499 item 5: after a successful create the share dialog stays open
	 * until it is closed; only then does the flow leave for the session view.
	 */
	const [created, setCreated] = useState<{
		link: string;
		details: GroupChatShareDetails;
	} | null>(null);
	const isEditMode = editChatId != null;
	const showBuildIdentity =
		isEditMode && Boolean(getPlatformVersion() || getBuildCommit());
	const { userData } = useContext(UserDataContext) ?? {};
	const favouriteFormat = readUiPreferences(
		userData?.uiPreferences
	).circleFormat;
	const storedDefaults = useMemo(
		() => loadCircleDefaults(selectedAgency),
		[selectedAgency]
	);

	const [chosenTopic, setTopic] = useState(prefill?.topic || '');
	/* A counsellor with one topic has nothing to choose: it is set, also
	   once the topics arrive later (Dev, 2026-12-03). */
	const topic =
		chosenTopic ||
		(topicOptions?.length === 1 ? topicOptions[0].value : '');
	const [seriesFields, setSeriesFields] =
		useState<GroupChatSeriesFieldsValue>(() =>
			buildSeriesDefaults(prefill, storedDefaults, favouriteFormat)
		);
	const [authorContent, setAuthorContent] =
		useState<GroupChatAuthorContentDraft>(
			() =>
				prefill?.authorContent ||
				storedDefaults?.authorContent ||
				buildInitialAuthorContent(activeLanguages)
		);
	const [consultantIds, setConsultantIds] = useState<string[]>(
		() => prefill?.consultantIds ?? []
	);
	/* UserService#1662: which account a guest without one gets through the
	   invite link. The server's default is that the guest chooses — the
	   "Ohne Konto beitreten" / "Konto anlegen" entry of #1289. */
	const [guestAccountMode, setGuestAccountMode] = useState<GuestAccountMode>(
		() => prefill?.guestAccountMode ?? 'GUEST_CHOOSES'
	);
	const [moderatorMenuOpen, setModeratorMenuOpen] = useState(false);
	const [moderatorHelpOpen, setModeratorHelpOpen] = useState(false);
	const moderatorButtonRef = useRef<HTMLDivElement | null>(null);
	const [topicMenuOpen, setTopicMenuOpen] = useState(false);
	const topicButtonRef = useRef<HTMLDivElement | null>(null);
	/* In a dialog (the calendar's circle) the menus open inside it, not
	   under its backdrop (Dev, 2026-12-03). Taken when a menu opens. */
	const [menuRoot, setMenuRoot] = useState<Element | null>(null);
	const toggleTopicMenu = () => {
		setMenuRoot(modalRootOf(topicButtonRef.current));
		setTopicMenuOpen((current) => !current);
	};
	const toggleModeratorMenu = () => {
		setMenuRoot(modalRootOf(moderatorButtonRef.current));
		setModeratorMenuOpen((current) => !current);
	};
	const peopleById = useMemo(
		() => new Map(people.map((person) => [person.id, person])),
		[people]
	);
	const moderatorOptions = useMemo<PersonOption[]>(() => {
		const vacatedSelected = consultantIds
			.filter((id) => !peopleById.has(id))
			.map((id) => ({ id, label: id, selected: true, vacated: true }));
		return [
			...vacatedSelected,
			...people.map((person) => ({
				id: person.id,
				label: person.label,
				selected: consultantIds.includes(person.id),
				vacated: person.vacated
			}))
		];
	}, [consultantIds, people, peopleById]);
	const moderatorChips = useMemo(
		() =>
			consultantIds.map((id) => ({
				id,
				label: peopleById.get(id)?.label ?? id
			})),
		[consultantIds, peopleById]
	);
	const toggleModerator = (id: string) =>
		setConsultantIds((current) =>
			current.includes(id)
				? current.filter((consultantId) => consultantId !== id)
				: [...current, id]
		);

	useEffect(() => {
		setAuthorContent((current) =>
			syncGroupChatAuthorContentLanguages(current, activeLanguages)
		);
	}, [activeLanguages]);

	// The screen has no route of its own; a tour waiting for it (the
	// Gesprächskreis practice flow, FE#2545) hears it open instead.
	useEffect(() => {
		if (!isEditMode) {
			emitTourEvent(GROUP_CIRCLE_SETTINGS_OPENED);
		}
		// eslint-disable-next-line react-hooks/exhaustive-deps -- once per opening
	}, []);

	// Re-sync the schedule and author content when the counsellor switches
	// agency, so the fields reflect the last saved configuration of the newly
	// selected agency (Figma: defaults are per agency). Skipped on the initial
	// render and in edit mode, where the loaded series owns the fields.
	const prevAgencyRef = useRef(selectedAgency);
	useEffect(() => {
		if (isEditMode) {
			return;
		}
		if (prevAgencyRef.current === selectedAgency) {
			return;
		}
		prevAgencyRef.current = selectedAgency;
		setSeriesFields(
			buildSeriesDefaults(prefill, storedDefaults, favouriteFormat)
		);
		setAuthorContent(
			storedDefaults?.authorContent ||
				buildInitialAuthorContent(activeLanguages)
		);
	}, [
		isEditMode,
		selectedAgency,
		storedDefaults,
		prefill,
		activeLanguages,
		favouriteFormat
	]);

	// An edit keeps the group's zone; otherwise its wall-clock time would be
	// re-read in the editor's zone and the group would move.
	const timezone =
		(isEditMode && prefill?.timezone) ||
		Intl.DateTimeFormat().resolvedOptions().timeZone ||
		'UTC';

	const isTopicValid = isGroupChatTopicLengthValid(topic);
	const settingsRef = useRef<HTMLDivElement>(null);
	const missing: { selector: string; label: string }[] = [];
	if (selectedAgency === null)
		missing.push({
			selector: '#circleAgency',
			label: translate('groupChat.create.agencySelect.label')
		});
	if (!isTopicValid)
		missing.push({
			selector: '#circleTopicRow',
			label: translate(
				selectedAgency === null
					? 'groupChat.shareDialog.topic'
					: 'groupChat.circle.topicLabel'
			)
		});
	if (!seriesFields.startDate)
		missing.push({
			selector: '#circleScheduleDate',
			label: translate('groupChat.circle.rows.dateLabel')
		});
	if (!seriesFields.startTime)
		missing.push({
			selector: '#circleScheduleTime',
			label: translate('groupChat.circle.rows.timeLabel')
		});
	if (!(seriesFields.repeatCount >= 1 && seriesFields.repeatCount <= 365))
		missing.push({
			selector: '.repeatCountField',
			label: translate('groupChat.circle.rows.repeatLabel')
		});
	const isReady = !missing.length && !isSubmitting;
	const showMissing = () => {
		const target = settingsRef.current?.querySelector<HTMLButtonElement>(
			missing[0].selector + ' button'
		);
		target?.focus({ preventScroll: true });
		target?.scrollIntoView?.({ block: 'center' });
	};
	// The Gesprächskreis practice flow (FE#2545) lets the counsellor fill
	// this card on one step and create (or save) on the next, which waits
	// for it.
	const isAtPracticeConfigure = usePracticeTourAtStep(
		PRACTICE_GROUP_CIRCLE_TOUR_ID,
		PRACTICE_GROUP_CIRCLE_CONFIGURE_STEP_ID
	);
	const isAtPracticeEdit = usePracticeTourAtStep(
		PRACTICE_GROUP_CIRCLE_TOUR_ID,
		PRACTICE_GROUP_CIRCLE_EDIT_STEP_ID
	);
	const isCreateHeldByPracticeTour = isEditMode
		? isAtPracticeEdit
		: isAtPracticeConfigure;
	const canCreate = isReady && !isCreateHeldByPracticeTour;

	const handleCreate = () => {
		if (!canCreate || selectedAgency === null) {
			return;
		}
		submit(
			buildGroupChatSeriesRequest({
				topic: topic.trim(),
				agencyId: selectedAgency,
				startDate: seriesFields.startDate,
				startTime: seriesFields.startTime,
				duration: seriesFields.duration,
				repeatCount: seriesFields.repeatCount,
				chatInterval: seriesFields.interval,
				modality: seriesFields.modality,
				timezone,
				hintMessage:
					authorContent.hintMessageTranslations[
						authorContent.sourceLanguage
					] || '',
				sourceLanguage: authorContent.sourceLanguage,
				hintMessageTranslations: authorContent.hintMessageTranslations,
				groupChatRulesTranslations:
					authorContent.groupChatRulesTranslations,
				consultantIds,
				guestAccountMode
			}),
			{
				groupChatId: editChatId ?? undefined,
				// Create only: an edit keeps its link and leaves as before. A
				// refresh that did not return the Series has no link to share,
				// so that case also leaves as before.
				holdAfterSuccess: ({ seriesId, inviteToken }) => {
					const link =
						!isEditMode && seriesId != null
							? currentHostGroupChatInviteLink(
									seriesId,
									selectedAgency,
									inviteToken
								)
							: null;
					// No token, no working link (UserService#1248): leave as before.
					if (!link) {
						if (calendarDone) {
							calendarDone();
							return true;
						}
						return false;
					}
					setCreated({
						link,
						details: {
							topic: topic.trim(),
							startDate: seriesFields.startDate,
							startTime: seriesFields.startTime,
							duration: seriesFields.duration,
							repeatCount: seriesFields.repeatCount,
							interval: seriesFields.interval,
							modality: seriesFields.modality,
							language: authorContent.sourceLanguage
						}
					});
					return true;
				},
				onSuccess: () =>
					saveCircleDefaults(selectedAgency, {
						series: {
							duration: seriesFields.duration,
							repeatCount: seriesFields.repeatCount,
							interval: seriesFields.interval,
							modality: seriesFields.modality
						},
						authorContent
					})
			}
		);
	};

	const scheduleRows = (
		<ScheduleRows
			/*
			 * Switching agency replaces seriesFields with the new defaults, so
			 * the rows must forget which of them the author had settled.
			 */
			key={selectedAgency ?? 'no-agency'}
			value={seriesFields}
			onChange={setSeriesFields}
			language={authorContent.sourceLanguage}
			onLanguageChange={(language) =>
				setAuthorContent((current) => ({
					...current,
					sourceLanguage: language
				}))
			}
			languageOptions={activeLanguages.map((language) => ({
				value: language,
				label: languageName(
					language,
					i18n.resolvedLanguage || i18n.language
				)
			}))}
			valuesAreChosen={Boolean(prefill)}
		/>
	);

	// Every agency runs at least one topic, so the row is always the picker;
	// an empty list can only mean the request has not answered yet.
	const topicRow = (
		<>
			<SplitButton
				ref={topicButtonRef}
				disabled={selectedAgency === null && agencyOptions.length > 1}
				id="circleTopicRow"
				fullWidth
				icon={<TopicIcon filled={Boolean(topic)} />}
				label={topic || translate('groupChat.circle.topicLabel')}
				variant={
					topicMenuOpen ? 'elevated' : topic ? 'tonal' : 'outlined'
				}
				open={topicMenuOpen}
				onClick={toggleTopicMenu}
				onToggleMenu={toggleTopicMenu}
				menuLabel={translate('groupChat.circle.toggleTopicList')}
			/>
			{topicMenuOpen && (
				<RowMenu
					options={
						topicOptions?.length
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
					value={topic}
					onSelect={(next) => {
						if (!next) {
							return;
						}
						setTopic(next);
						setTopicMenuOpen(false);
					}}
					anchorRef={topicButtonRef}
					container={menuRoot}
					onClose={() => setTopicMenuOpen(false)}
					labelledBy="circleTopicRow"
				/>
			)}
		</>
	);

	const actions = (
		<>
			{calendarBack && (
				<button
					type="button"
					className="circleSettings__createButton"
					disabled={isSubmitting}
					onClick={calendarBack}
				>
					{translate('app.back')}
				</button>
			)}
			<button
				type="button"
				data-tour-target="groupchat-circle-create"
				className={`circleSettings__createButton${
					canCreate ? ' circleSettings__createButton--primary' : ''
				}`}
				disabled={
					isSubmitting ||
					isCreateHeldByPracticeTour ||
					(!canCreate &&
						selectedAgency === null &&
						agencyOptions.length < 2)
				}
				onClick={missing.length ? showMissing : handleCreate}
			>
				<AddCircleIcon aria-hidden />
				<span>
					{translate(
						isEditMode
							? 'groupChat.circle.saveLabel'
							: 'groupChat.circle.createLabel'
					)}
					{missing.length > 0 && (
						<small>
							{translate('groupChat.circle.stillNeeded')} ·{' '}
							{missing.map(({ label }) => label).join(', ')}
						</small>
					)}
				</span>
			</button>
		</>
	);
	return (
		<div
			ref={settingsRef}
			className={`circleSettings${calendarDone ? ' circleSettings--calendar' : ''}${
				compact ? ' circleSettings--compact' : ''
			}${className ? ` ${className}` : ''}`}
		>
			<div className="circleSettings__scroll">
				{/* In the calendar the dialog carries the title; the form is the
			    same one as under Gespräche → Erstellen, both cards at once
			    (Dev, 2026-12-03: no two-step copy). */}
				{!calendarDone && (
					<ScreenIntro
						title={translate('groupChat.circle.settingsTitle')}
						subtitle={translate(
							'groupChat.circle.settingsSubtitle'
						)}
					/>
				)}
				<div className="circleSettings__columns">
					<FormatCard
						className="circleSettings__card"
						tourTarget="groupchat-circle-settings"
						title={translate(
							calendarDone
								? 'groupChat.circle.scheduleHeading'
								: 'groupChat.circle.title'
						)}
						subtitle={translate('groupChat.circle.subtitle')}
						avatar={<CircleIcon />}
						media={
							compact && !calendarDone ? (
								<TopicMedia
									topic={topic}
									alt={translate('groupChat.circle.title')}
								/>
							) : undefined
						}
					>
						<CircleAgencyPicker
							agencyOptions={agencyOptions}
							selectedAgency={selectedAgency}
							onAgencyChange={(next) => {
								if (next !== selectedAgency) {
									setTopic('');
									setConsultantIds([]);
									onAgencyChange(next);
								}
							}}
							container={menuRoot}
							onOpen={() =>
								setMenuRoot(modalRootOf(settingsRef.current))
							}
						/>
						{/* Desktop picks the topic on screen 1; edit mode, and a
					    single format that skips screen 1 (FE#2545), enter
					    here without one, so the row must be reachable then. */}
						{(compact ||
							isEditMode ||
							!prefill?.topic ||
							!isTopicValid) &&
							topicRow}
						{scheduleRows}
						<GuestAccountModeSelect
							className="circleSettings__guestAccount"
							value={guestAccountMode}
							onChange={setGuestAccountMode}
							note={
								isEditMode
									? translate(
											'guestAccountMode.newGuestsOnly'
										)
									: undefined
							}
						/>
						<div className="circleSettings__moderators">
							<p>
								{translate('groupChat.circle.moderatorsLabel')}
							</p>
							<PersonChipGrid
								entries={moderatorChips}
								onRemove={toggleModerator}
								removeLabel={(label) =>
									translate(
										'groupChat.circle.removeModerator',
										{
											name: label
										}
									)
								}
							/>
							<div className="circleSettings__moderatorPicker">
								<SplitButton
									ref={moderatorButtonRef}
									id="circleModeratorButton"
									fullWidth
									label={
										consultantIds.length > 0
											? translate(
													'groupChat.circle.moderatorCount',
													{
														count: consultantIds.length
													}
												)
											: translate(
													'groupChat.circle.addModerator'
												)
									}
									variant={
										moderatorMenuOpen
											? 'elevated'
											: consultantIds.length > 0
												? 'primary'
												: 'outlined'
									}
									open={moderatorMenuOpen}
									onClick={toggleModeratorMenu}
									onToggleMenu={toggleModeratorMenu}
									menuLabel={translate(
										'groupChat.circle.toggleModeratorList'
									)}
								/>
								{moderatorMenuOpen && (
									<PersonSelectMenu
										options={moderatorOptions}
										onToggle={toggleModerator}
										anchorRef={moderatorButtonRef}
										container={menuRoot}
										onClose={() =>
											setModeratorMenuOpen(false)
										}
										labelledBy="circleModeratorButton"
										vacatedHint={translate(
											'groupChat.internal.vacatedHint'
										)}
										emptyLabel={translate(
											'groupChat.circle.noModeratorAvailable'
										)}
										helpLabel={translate(
											'groupChat.circle.moderatorHelp'
										)}
										onHelp={() =>
											setModeratorHelpOpen(true)
										}
										toggleLabel={(label, selected) =>
											translate(
												selected
													? 'groupChat.circle.deselectModerator'
													: 'groupChat.circle.selectModerator',
												{ name: label }
											)
										}
									/>
								)}
							</div>
							<CoModeratorHelpDialog
								open={moderatorHelpOpen}
								onClose={() => setModeratorHelpOpen(false)}
							/>
						</div>
					</FormatCard>
					<div className="circleSettings__authorColumn">
						{calendarDone && (
							<h3 className="circleSettings__sectionTitle">
								{translate('groupChat.circle.rulesHeading')}
							</h3>
						)}
						<GroupChatAuthorContentFields
							/*
							 * Same reason as the schedule rows: a new agency brings
							 * a new draft, so a language dropped from the old one
							 * must not stay hidden.
							 */
							key={selectedAgency ?? 'no-agency'}
							activeLanguages={activeLanguages}
							value={authorContent}
							onChange={setAuthorContent}
							translationAvailable={translationAvailable}
						/>
						{hasError && (
							<p role="alert" className="circleSettings__error">
								{translate(
									'groupChat.createError.overlay.headline'
								)}
								<button type="button" onClick={clearError}>
									{translate(
										'groupChat.createError.overlay.buttonLabel'
									)}
								</button>
							</p>
						)}
					</div>
				</div>
			</div>
			<div className="circleSettings__calendarActions">{actions}</div>
			{identityOwner && showBuildIdentity && (
				<div ref={identityOwner.setStageTarget} />
			)}
			{created && (
				<GroupChatShareDialog
					open
					link={created.link}
					details={created.details}
					fullScreen={compact}
					onClose={() => {
						setCreated(null);
						(calendarDone ?? leave)();
					}}
				/>
			)}
		</div>
	);
};
