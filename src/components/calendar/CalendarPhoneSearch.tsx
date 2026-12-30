import * as React from 'react';
import { useEffect, useId, useMemo, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import ArrowBackIcon from '@mui/icons-material/ArrowBack';
import CloseIcon from '@mui/icons-material/Close';
import ChatBubbleOutlineIcon from '@mui/icons-material/ChatBubbleOutline';
import AddIcon from '@mui/icons-material/Add';
import SearchIcon from '@mui/icons-material/Search';
import { CalendarEntryGlyph } from './CalendarEntryGlyph';
import { CalendarPersonAvatar } from './CalendarPersonAvatar';
import { useEntryLabel, useRangeFormat } from './useEntryLabel';
import { calendarLocale } from './calendarLocale';
import {
	PHONE_SEARCH_SCOPES,
	searchCalendar,
	type PhoneSearchPerson,
	type PhoneSearchScope
} from './calendarSearchModel';
import type {
	CalendarConversation,
	CalendarEntry,
	Colleague
} from './calendarModel';
import { groupParticipantsOf, type GroupParticipant } from './groupAppointment';
import './phoneSearch.styles.scss';

/**
 * How the results are laid out. Three prototypes for FE#2744 checkpoint 6;
 * the product owner picks one.
 * - `sections`: scope pills, then Termine · Personen · Gespräche, three
 *   each, "Alle n anzeigen" switches the pill.
 * - `people`: people as a row of avatars on top (as in a messenger), the
 *   appointments under it by day; a person goes into the field as a chip.
 * - `tabs`: one tab per kind of result with its count, one flat list.
 */
export type PhoneSearchLayout = 'sections' | 'people' | 'tabs';

export interface CalendarPhoneSearchProps {
	ownerId: string;
	now: Date;
	entries: CalendarEntry[];
	conversations: CalendarConversation[];
	colleagues: Colleague[];
	layout?: PhoneSearchLayout;
	/** Typed already, for stories. */
	initialQuery?: string;
	/** The calendar moves to the appointment's day and time. */
	onShowEntry: (entry: CalendarEntry) => void;
	/** Opens the conversation's chat. */
	onOpenChat?: (sessionId: number) => void;
	/** "+ Termin mit …": "Neuer Eintrag" with the conversation chosen. */
	onCreateWith?: (sessionId: number) => void;
	/** Shows the colleague's calendar next to one's own. */
	onShowColleague?: (colleagueId: string) => void;
	/**
	 * Two or more advice seekers picked: "Gesprächskreis anlegen" with their
	 * names as a hint.
	 */
	onCreateCircle?: (names: string[]) => void;
	/**
	 * Two or more advice seekers picked: "Gruppentermin anlegen", one
	 * appointment for all of them, one conversation each (UserService#1845).
	 */
	onCreateGroupAppointment?: (participants: GroupParticipant[]) => void;
	onClose: () => void;
}

const SECTION_SIZE = 3;
const AVATAR = 40;

/**
 * Search on the phone (FE#2744 *6): a full screen over "Meine Termine",
 * opened from the "Suche" button. It finds appointments, people (advice
 * seekers and colleagues) and conversations; rows look like the "+ Neu"
 * person search (avatar, name, second line). Back, the close button at
 * the bottom or Escape closes it.
 */
export const CalendarPhoneSearch = ({
	ownerId,
	now,
	entries,
	conversations,
	colleagues,
	layout = 'people',
	initialQuery = '',
	onShowEntry,
	onOpenChat,
	onCreateWith,
	onShowColleague,
	onCreateCircle,
	onCreateGroupAppointment,
	onClose
}: CalendarPhoneSearchProps) => {
	const { t, i18n } = useTranslation();
	const label = useEntryLabel();
	const format = useRangeFormat();
	const titleId = useId();
	const inputRef = useRef<HTMLInputElement>(null);
	const [query, setQuery] = useState(initialQuery);
	const [scope, setScope] = useState<PhoneSearchScope>('all');
	// Several people for a group or a team appointment (Frank, 2 Dec 2026).
	const [persons, setPersons] = useState<PhoneSearchPerson[]>([]);
	const [role, setRole] = useState<PhoneSearchPerson['role'] | null>(null);
	const person = persons.length === 1 ? persons[0] : null;
	const bookingSessionId =
		person?.role === 'asker'
			? conversations.find(
					(c) =>
						c.bookable !== false &&
						person.sessionIds.includes(c.sessionId)
				)?.sessionId
			: undefined;
	const askers = persons.filter((p) => p.role === 'asker');
	// Advice seekers only: a colleague picked too is never dropped silently.
	const groupParticipants =
		onCreateGroupAppointment &&
		askers.length > 1 &&
		askers.length === persons.length
			? groupParticipantsOf(askers, conversations)
			: undefined;
	const addPerson = (p: PhoneSearchPerson) => {
		setPersons((all) => [...all, p]);
		setQuery('');
		inputRef.current?.focus();
	};
	const removePerson = (id: string) =>
		setPersons((all) => all.filter((p) => p.id !== id));

	useEffect(() => {
		inputRef.current?.focus();
	}, []);

	const results = useMemo(
		() =>
			searchCalendar({
				query,
				ownerId,
				now,
				entries,
				conversations,
				colleagues,
				label: (e) => label(e, e.ownerId !== ownerId),
				persons,
				role
			}),
		[
			query,
			ownerId,
			now,
			entries,
			conversations,
			colleagues,
			label,
			persons,
			role
		]
	);
	// An entry without its own avatar takes its conversation's (FE#2325).
	const avatarBySession = useMemo(
		() =>
			new Map(
				conversations
					.filter((c) => c.avatar)
					.map((c) => [c.sessionId, c.avatar])
			),
		[conversations]
	);
	const typed = query.trim().length > 0;
	const nowMs = now.getTime();
	const coming = results.appointments.filter(
		(e) => new Date(e.end).getTime() > nowMs
	);
	// Before typing: what is next, and who.
	const appointments =
		typed || persons.length > 0 ? results.appointments : coming;

	const onKeyDown = (event: React.KeyboardEvent) => {
		if (event.key !== 'Escape') return;
		event.stopPropagation();
		onClose();
	};

	/* ---------------------------------------------------------- rows */

	const entryRow = (entry: CalendarEntry) => {
		const past = new Date(entry.end).getTime() <= nowMs;
		const colleague = entry.ownerId !== ownerId;
		return (
			<li key={entry.id}>
				<button
					type="button"
					className={`calPhoneSearch__row${past ? ' calPhoneSearch__row--past' : ''}`}
					onClick={() => {
						onShowEntry(entry);
						onClose();
					}}
					data-cy={`calendar-phone-search-entry-${entry.id}`}
				>
					{entry.avatar || entry.sessionId !== undefined ? (
						<CalendarPersonAvatar
							name={label(entry, colleague)}
							avatar={
								entry.avatar ??
								(entry.sessionId !== undefined
									? avatarBySession.get(entry.sessionId)
									: undefined)
							}
							size={AVATAR}
							className="calPhoneSearch__avatar"
						/>
					) : (
						<span className="calPhoneSearch__glyph" aria-hidden>
							<CalendarEntryGlyph
								entry={entry}
								colleague={colleague}
							/>
						</span>
					)}
					<span className="calPhoneSearch__text">
						<span className="calPhoneSearch__name">
							{label(entry, colleague)}
						</span>
						<span className="calPhoneSearch__meta">
							<span className="calPhoneSearch__kind" aria-hidden>
								<CalendarEntryGlyph
									entry={entry}
									colleague={colleague}
								/>
							</span>
							{format(entry.start, entry.end)}
						</span>
					</span>
				</button>
			</li>
		);
	};

	const personSecondary = (p: PhoneSearchPerson) =>
		[
			p.role === 'colleague'
				? (p.secondary ?? t('calendar.phoneSearch.colleague'))
				: t('calendar.phoneSearch.asker'),
			p.next ? format(p.next.start) : t('calendar.phoneSearch.noNext')
		].join(' · ');

	const personRow = (p: PhoneSearchPerson) => (
		<li key={p.id}>
			<button
				type="button"
				className="calPhoneSearch__row"
				onClick={() => addPerson(p)}
				data-cy={`calendar-phone-search-person-${p.id}`}
			>
				<CalendarPersonAvatar
					name={p.name}
					avatar={p.avatar}
					colleague={p.colleague}
					size={AVATAR}
					className="calPhoneSearch__avatar"
				/>
				<span className="calPhoneSearch__text">
					<span className="calPhoneSearch__name">{p.name}</span>
					<span className="calPhoneSearch__meta">
						{personSecondary(p)}
					</span>
				</span>
			</button>
		</li>
	);

	const chatRow = (c: CalendarConversation) => (
		<li key={c.sessionId} className="calPhoneSearch__chatItem">
			<button
				type="button"
				className="calPhoneSearch__row"
				onClick={() => onOpenChat?.(c.sessionId)}
				disabled={!onOpenChat}
				data-cy={`calendar-phone-search-chat-${c.sessionId}`}
			>
				<CalendarPersonAvatar
					name={c.username}
					avatar={c.avatar}
					size={AVATAR}
					className="calPhoneSearch__avatar"
				/>
				<span className="calPhoneSearch__text">
					<span className="calPhoneSearch__name">{c.username}</span>
					<span className="calPhoneSearch__meta">
						{c.detail ?? t('calendar.phoneSearch.chat')}
					</span>
				</span>
				<ChatBubbleOutlineIcon
					className="calPhoneSearch__trailing"
					aria-hidden
				/>
			</button>
			{onCreateWith && c.bookable !== false && (
				<button
					type="button"
					className="calPhoneSearch__add"
					aria-label={t('calendar.phoneSearch.newWith', {
						name: c.username
					})}
					onClick={() => onCreateWith(c.sessionId)}
				>
					<AddIcon aria-hidden />
				</button>
			)}
		</li>
	);

	const section = (
		key: Exclude<PhoneSearchScope, 'all'>,
		heading: string,
		items: React.ReactNode[],
		limit: boolean
	) =>
		items.length === 0 ? null : (
			<section
				key={key}
				className="calPhoneSearch__section"
				aria-label={heading}
			>
				<h3 className="calPhoneSearch__heading">{heading}</h3>
				<ul className="calPhoneSearch__list">
					{limit ? items.slice(0, SECTION_SIZE) : items}
				</ul>
				{limit && items.length > SECTION_SIZE && (
					<button
						type="button"
						className="calPhoneSearch__more"
						onClick={() => setScope(key)}
					>
						{t('calendar.phoneSearch.showAll', {
							count: items.length
						})}
					</button>
				)}
			</section>
		);

	const appointmentHeading =
		typed || persons.length > 0
			? t('calendar.phoneSearch.scopes.appointments')
			: t('calendar.phoneSearch.next');
	const peopleRows = results.people.map(personRow);
	const chatRows = results.conversations.map(chatRow);
	const entryRows = appointments.map(entryRow);
	const nothing =
		typed &&
		entryRows.length === 0 &&
		peopleRows.length === 0 &&
		chatRows.length === 0;

	/* ------------------------------------------------------- layouts */

	const scopePills = (withCounts: boolean) => (
		<div
			className={`calPhoneSearch__scopes${layout === 'tabs' ? ' calPhoneSearch__scopes--tabs' : ''}`}
			role={layout === 'tabs' ? 'tablist' : 'group'}
			aria-label={t('calendar.phoneSearch.scopeLabel')}
		>
			{PHONE_SEARCH_SCOPES.filter(() => true).map((s) => {
				const count =
					s === 'appointments'
						? entryRows.length
						: s === 'people'
							? peopleRows.length
							: s === 'chats'
								? chatRows.length
								: undefined;
				const on = scope === s;
				return (
					<button
						key={s}
						type="button"
						role={layout === 'tabs' ? 'tab' : undefined}
						aria-selected={layout === 'tabs' ? on : undefined}
						aria-pressed={layout === 'tabs' ? undefined : on}
						className={`calPhoneSearch__scope${on ? ' calPhoneSearch__scope--on' : ''}`}
						onClick={() => setScope(s)}
						data-cy={`calendar-phone-search-scope-${s}`}
					>
						{t(`calendar.phoneSearch.scopes.${s}`)}
						{withCounts && count !== undefined && (
							<span className="calPhoneSearch__count">
								{count}
							</span>
						)}
					</button>
				);
			})}
		</div>
	);

	const sectioned = () => (
		<>
			{(scope === 'all' || scope === 'appointments') &&
				section(
					'appointments',
					appointmentHeading,
					entryRows,
					scope === 'all'
				)}
			{(scope === 'all' || scope === 'people') &&
				section(
					'people',
					t('calendar.phoneSearch.scopes.people'),
					peopleRows,
					scope === 'all'
				)}
			{(scope === 'all' || scope === 'chats') &&
				section(
					'chats',
					t('calendar.phoneSearch.scopes.chats'),
					chatRows,
					scope === 'all'
				)}
		</>
	);

	// Messenger-like: people as round avatars in one scrolling row, then
	// the appointments by day.
	const byDay = () => {
		const days = new Map<string, CalendarEntry[]>();
		for (const e of appointments) {
			const key = new Date(e.start).toDateString();
			days.set(key, [...(days.get(key) ?? []), e]);
		}
		return [...days.values()];
	};
	const dayFormat = new Intl.DateTimeFormat(calendarLocale(i18n.language), {
		weekday: 'long',
		day: 'numeric',
		month: 'long'
	});
	const peopleFirst = () => (
		<>
			{(results.people.length > 0 || role) && (
				<section
					className="calPhoneSearch__strip"
					aria-label={t('calendar.phoneSearch.scopes.people')}
				>
					{persons.length > 0 && (
						<p className="calPhoneSearch__stripHint">
							{t('calendar.phoneSearch.addMore')}
						</p>
					)}
					<ul className="calPhoneSearch__stripList">
						{results.people.map((p) => (
							<li key={p.id}>
								<button
									type="button"
									className="calPhoneSearch__stripPerson"
									onClick={() => addPerson(p)}
									data-cy={`calendar-phone-search-person-${p.id}`}
								>
									<CalendarPersonAvatar
										name={p.name}
										avatar={p.avatar}
										colleague={p.colleague}
										size={52}
										className="calPhoneSearch__avatar"
									/>
									<span className="calPhoneSearch__stripName">
										{p.name}
									</span>
								</button>
							</li>
						))}
					</ul>
					{/* Which people the row offers (Frank, 2 Dec 2026). */}
					<fieldset className="calPhoneSearch__roles">
						<legend className="calPhoneSearch__srOnly">
							{t('calendar.phoneSearch.roleLabel')}
						</legend>
						{([null, 'asker', 'colleague'] as const).map((r) => (
							<button
								key={r ?? 'all'}
								type="button"
								className={`calPhoneSearch__scope${role === r ? ' calPhoneSearch__scope--on' : ''}`}
								aria-pressed={role === r}
								onClick={() => setRole(r)}
								data-cy={`calendar-phone-search-role-${r ?? 'all'}`}
							>
								{t(`calendar.phoneSearch.roles.${r ?? 'all'}`)}
							</button>
						))}
					</fieldset>
				</section>
			)}
			{persons.length > 0 && chatRows.length > 0 && (
				<ul className="calPhoneSearch__list">{chatRows}</ul>
			)}
			{byDay().map((day) => (
				<section
					key={day[0].id}
					className="calPhoneSearch__section"
					aria-label={dayFormat.format(new Date(day[0].start))}
				>
					<h3 className="calPhoneSearch__heading">
						{dayFormat.format(new Date(day[0].start))}
					</h3>
					<ul className="calPhoneSearch__list">
						{day.map(entryRow)}
					</ul>
				</section>
			))}
			{persons.length === 0 && typed && chatRows.length > 0 && (
				<section
					className="calPhoneSearch__section"
					aria-label={t('calendar.phoneSearch.scopes.chats')}
				>
					<h3 className="calPhoneSearch__heading">
						{t('calendar.phoneSearch.scopes.chats')}
					</h3>
					<ul className="calPhoneSearch__list">{chatRows}</ul>
				</section>
			)}
		</>
	);

	const tabbed = () => {
		const rows =
			scope === 'appointments'
				? entryRows
				: scope === 'people'
					? peopleRows
					: scope === 'chats'
						? chatRows
						: null;
		if (!rows) return sectioned();
		return (
			<div role="tabpanel" className="calPhoneSearch__section">
				<ul className="calPhoneSearch__list">{rows}</ul>
			</div>
		);
	};

	return (
		<dialog
			open
			className={`calPhoneSearch calPhoneSearch--${layout}`}
			aria-modal="true"
			aria-labelledby={titleId}
			onKeyDown={onKeyDown}
			data-cy="calendar-phone-search"
		>
			<h2 id={titleId} className="calPhoneSearch__srOnly">
				{t('calendar.phoneSearch.title')}
			</h2>
			<div className="calPhoneSearch__bar">
				<button
					type="button"
					className="calPhoneSearch__back"
					aria-label={t('calendar.phoneSearch.back')}
					onClick={onClose}
					data-cy="calendar-phone-search-back"
				>
					<ArrowBackIcon aria-hidden />
				</button>
				<label className="calPhoneSearch__field">
					<SearchIcon
						className="calPhoneSearch__fieldIcon"
						aria-hidden
					/>
					{persons.map((p) => (
						<span key={p.id} className="calPhoneSearch__personChip">
							<CalendarPersonAvatar
								name={p.name}
								avatar={p.avatar}
								colleague={p.colleague}
								size={24}
								className="calPhoneSearch__avatar"
							/>
							<span className="calPhoneSearch__chipName">
								{p.name}
							</span>
							<button
								type="button"
								className="calPhoneSearch__chipRemove"
								aria-label={t(
									'calendar.phoneSearch.removePerson',
									{
										name: p.name
									}
								)}
								onClick={() => removePerson(p.id)}
							>
								<CloseIcon aria-hidden />
							</button>
						</span>
					))}
					<input
						ref={inputRef}
						className="calPhoneSearch__input"
						type="search"
						enterKeyHint="search"
						value={query}
						onChange={(e) => setQuery(e.target.value)}
						placeholder={
							persons.length > 0
								? t('calendar.phoneSearch.placeholderPerson')
								: t('calendar.phoneSearch.placeholder')
						}
						aria-label={t('calendar.phoneSearch.title')}
						data-cy="calendar-phone-search-input"
					/>
					{query && (
						<button
							type="button"
							className="calPhoneSearch__clear"
							aria-label={t('calendar.search.clear')}
							onClick={() => {
								setQuery('');
								inputRef.current?.focus();
							}}
						>
							<CloseIcon aria-hidden />
						</button>
					)}
				</label>
			</div>
			{layout !== 'people' && scopePills(layout === 'tabs')}
			{persons.length > 0 &&
				(onCreateWith ||
					onShowColleague ||
					onCreateCircle ||
					onCreateGroupAppointment) && (
					<div className="calPhoneSearch__actions">
						{onCreateGroupAppointment &&
							askers.length > 1 &&
							!groupParticipants && (
								<output>
									{t(
										'calendar.groupAppointment.caseSelection'
									)}
								</output>
							)}
						{onCreateGroupAppointment && groupParticipants && (
							<button
								type="button"
								className="calPhoneSearch__action calPhoneSearch__action--primary"
								onClick={() =>
									onCreateGroupAppointment(groupParticipants)
								}
								data-cy="calendar-phone-search-group-appointment"
							>
								<AddIcon aria-hidden />
								{t(
									'calendar.phoneSearch.createGroupAppointment'
								)}
							</button>
						)}
						{onCreateCircle && askers.length > 1 && (
							<button
								type="button"
								className={`calPhoneSearch__action${groupParticipants ? '' : ' calPhoneSearch__action--primary'}`}
								onClick={() =>
									onCreateCircle(askers.map((p) => p.name))
								}
								data-cy="calendar-phone-search-circle"
							>
								<AddIcon aria-hidden />
								{t('calendar.phoneSearch.createCircle')}
							</button>
						)}
						{person &&
							onCreateWith &&
							bookingSessionId !== undefined && (
								<button
									type="button"
									className="calPhoneSearch__action calPhoneSearch__action--primary"
									onClick={() =>
										onCreateWith(bookingSessionId)
									}
								>
									<AddIcon aria-hidden />
									{t('calendar.phoneSearch.newWith', {
										name: person.name
									})}
								</button>
							)}
						{onShowColleague &&
							persons.some((p) => p.colleagueId) && (
								<button
									type="button"
									className="calPhoneSearch__action"
									onClick={() => {
										persons.forEach(
											(p) =>
												p.colleagueId &&
												onShowColleague(p.colleagueId)
										);
										onClose();
									}}
								>
									{t('calendar.phoneSearch.showCalendar')}
								</button>
							)}
					</div>
				)}
			<div className="calPhoneSearch__results" aria-live="polite">
				{nothing ? (
					<p className="calPhoneSearch__empty">
						{t('calendar.phoneSearch.empty', {
							query: query.trim()
						})}
					</p>
				) : layout === 'people' ? (
					peopleFirst()
				) : layout === 'tabs' ? (
					tabbed()
				) : (
					sectioned()
				)}
			</div>
			{/* Within thumb's reach, over the results, which show through
			    (Frank, 2 Dec 2026). */}
			<button
				type="button"
				className="calPhoneSearch__close"
				onClick={onClose}
				data-cy="calendar-phone-search-close"
			>
				<CloseIcon aria-hidden />
				{t('calendar.phoneSearch.close')}
			</button>
		</dialog>
	);
};
