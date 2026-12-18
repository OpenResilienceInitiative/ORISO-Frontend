/**
 * Between UserService's calendar DTOs and the calendar's own model. Pure, so
 * the container stays thin and the rules are tested without a browser.
 */
import type {
	BlockerCreateDTO,
	CalendarColleagueDTO,
	CalendarColleaguesDTO,
	CalendarEntryDTO,
	CalendarProposalDTO,
	CalendarSyncDTO,
	GroupAppointmentCreateDTO
} from '../../api/apiCalendar';
import type { MoveProposal } from './calendarActions';
import type { SessionAppointmentKind } from '../../api/apiSessionAppointments';
import {
	DEFAULT_APPOINTMENT_KIND,
	isAllDayRange,
	type AppointmentDraft,
	type AppointmentKind,
	type CalendarEntry,
	type CalendarEntryType,
	type CalendarVisibility,
	type Colleague,
	type ColleagueRelation,
	type GroupAppointmentDraft
} from './calendarModel';
import type { CalendarFeed, CalendarImport } from './CalendarSyncDialog';

const TYPE: Record<CalendarEntryDTO['type'], CalendarEntryType> = {
	APPOINTMENT: 'appointment',
	GROUP: 'group',
	BLOCKER: 'blocker',
	BUSY: 'busy',
	ABSENCE: 'absence'
};

const KIND: Record<SessionAppointmentKind, AppointmentKind> = {
	ONSITE: 'onsite',
	VIDEO: 'video',
	PHONE: 'phone',
	CHAT: 'chat'
};

const RELATION: Record<CalendarColleagueDTO['relation'], ColleagueRelation> = {
	SAME_AGENCY: 'sameAgency',
	SAME_TENANT: 'sameTenant',
	OTHER_TENANT: 'otherTenant'
};

export const kindToApi = (kind: AppointmentKind): SessionAppointmentKind =>
	kind.toUpperCase() as SessionAppointmentKind;

/**
 * UserService leaves out every field that is null, so anything optional may
 * be missing. An appointment without a kind (made before the kind existed,
 * or a kind this frontend does not know yet) is a video call, as in the
 * timeline; other types never carry one. A blocker over whole days is shown
 * in the all-day row.
 */
export const entryFromApi = (dto: CalendarEntryDTO): CalendarEntry => {
	const type = TYPE[dto.type] ?? 'busy';
	const participantCount = dto.participantCount ?? 0;
	const isGroupEntry =
		type === 'group' ||
		(type === 'appointment' &&
			(dto.groupAppointment || dto.colleagueId || dto.invitees?.length));
	return {
		id: dto.id,
		type,
		start: dto.start,
		end: dto.end,
		ownerId: dto.ownerId,
		...(isGroupEntry &&
			Number.isSafeInteger(participantCount) &&
			participantCount > 0 && {
				participantCount,
				participants:
					dto.groupAppointment && dto.invited !== false
						? []
						: dto.participants?.slice(
								0,
								Math.min(3, participantCount)
							)
			}),
		...(type === 'appointment' && {
			kind: (dto.kind && KIND[dto.kind]) || DEFAULT_APPOINTMENT_KIND
		}),
		...(dto.title && { title: dto.title }),
		...(typeof dto.sessionId === 'number' && { sessionId: dto.sessionId }),
		// The stored flag wins (UserService#1663); an older answer or an
		// imported busy time falls back to the range.
		...((type === 'blocker' || type === 'busy') &&
			(typeof dto.allDay === 'boolean'
				? dto.allDay
				: isAllDayRange(dto.start, dto.end)) && { allDay: true }),
		// A planned absence is whole days by definition (ORISO-Frontend#2303).
		...(type === 'absence' && { allDay: true }),
		movable: dto.movable === true,
		...(dto.requested === true && { requested: true }),
		...(type === 'appointment' &&
			dto.groupAppointment === true && {
				group: {
					invited: dto.invited === true,
					confirmed: dto.colleagueStatus === 'CONFIRMED',
					// The people are the organizer's only: an invited advice
					// seeker never keeps the others, whatever the server sends.
					...(dto.invited === false &&
						dto.sessionIds?.length && {
							sessionIds: dto.sessionIds
						}),
					...(dto.invited === false &&
						dto.invitees?.length && { invitees: dto.invitees })
				}
			}),
		...(type === 'appointment' &&
			dto.groupAppointment !== true &&
			(dto.colleagueId || dto.invitees?.length) && {
				meeting: {
					colleagueId: dto.colleagueId ?? dto.invitees?.[0]?.id ?? '',
					...(dto.invitees?.length && { invitees: dto.invitees }),
					colleagueName: dto.colleagueName ?? dto.title ?? '',
					status:
						dto.colleagueStatus === 'CONFIRMED'
							? ('confirmed' as const)
							: ('pending' as const),
					invited: dto.invited === true,
					...(dto.matrixRoomId && { matrixRoomId: dto.matrixRoomId }),
					...(typeof dto.chatId === 'number' && {
						chatId: dto.chatId
					})
				}
			})
	};
};

/** Create and move send the same body (UserService#1845). */
export const groupAppointmentToApi = (
	draft: GroupAppointmentDraft
): GroupAppointmentCreateDTO => ({
	sessionIds: draft.sessionIds,
	start: draft.start.toISOString(),
	end: draft.end.toISOString(),
	kind: kindToApi(draft.kind),
	...(draft.title?.trim() && { title: draft.title.trim() })
});

/**
 * A move proposal as the page knows it. Names UserService leaves out (null
 * fields are not sent) stay absent; the page then names nobody.
 */
export const proposalFromApi = (dto: CalendarProposalDTO): MoveProposal => ({
	id: dto.id,
	entryId: dto.entryId,
	start: dto.start,
	end: dto.end,
	entryStart: dto.entryStart,
	entryEnd: dto.entryEnd,
	proposerId: dto.proposerId,
	...(dto.proposerName && { proposerName: dto.proposerName }),
	approverId: dto.approverId,
	...(dto.approverName && { approverName: dto.approverName }),
	...(dto.reason && { reason: dto.reason }),
	...(dto.createdAt && { createdAt: dto.createdAt })
});

export const colleagueFromApi = (dto: CalendarColleagueDTO): Colleague => ({
	id: dto.id,
	displayName: dto.displayName,
	agencyName: dto.agencyName ?? '',
	...(dto.secondaryLabel && { secondaryLabel: dto.secondaryLabel }),
	relation: RELATION[dto.relation] ?? 'otherTenant',
	...(typeof dto.internalChat === 'boolean' && {
		internalChat: dto.internalChat
	}),
	...((dto.avatarKind || dto.avatarId) && {
		avatar: { avatarKind: dto.avatarKind, avatarId: dto.avatarId }
	})
});

export const visibilityFromApi = (
	dto: Pick<CalendarColleaguesDTO, 'visibilityScope' | 'showAskerUsernames'>
): CalendarVisibility => ({
	scope: dto.visibilityScope,
	showUsernames: dto.showAskerUsernames === true
});

const localDate = (date: Date) =>
	`${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;

/**
 * The dialog hands over one draft per blocked time; UserService wants the
 * first one plus the repeat rule and expands the series itself.
 */
export const blockerToApi = (drafts: AppointmentDraft[]): BlockerCreateDTO => {
	const first = drafts[0];
	return {
		start: first.start.toISOString(),
		end: first.end.toISOString(),
		...(first.allDay && { allDay: true }),
		...(first.note?.trim() && { note: first.note.trim() }),
		...(first.repeat &&
			first.repeat.weekdays.length > 0 && {
				repeat: {
					weekdays: first.repeat.weekdays,
					until: localDate(first.repeat.until)
				}
			})
	};
};

export const feedFromApi = (dto: CalendarSyncDTO): CalendarFeed => ({
	url: dto.feedUrl,
	...(dto.feedLastFetchedAt && { lastFetchedAt: dto.feedLastFetchedAt })
});

export const importFromApi = (dto: CalendarSyncDTO): CalendarImport => ({
	...(dto.importConfigured && { host: dto.importHost ?? '' }),
	...(dto.importLastSyncAt && { lastSyncedAt: dto.importLastSyncAt }),
	failed: Boolean(dto.importError)
});

/** Calendar apps hand out `webcal://`; the server fetches over https. */
export const normalizeImportUrl = (url: string) =>
	url.trim().replace(/^webcal:\/\//i, 'https://');

/**
 * The time span to load for a visible range: whole days, a week of margin on
 * both sides (so "Als Nächstes" and a quick page turn have data), never more
 * than the 62 days UserService accepts.
 */
export const MAX_WINDOW_DAYS = 62;
export const loadWindow = (from: Date, to: Date) => {
	const day = 86_400_000;
	const start = new Date(from.getTime() - 7 * day);
	start.setHours(0, 0, 0, 0);
	const wanted = new Date(to.getTime() + 7 * day);
	const latest = new Date(start.getTime() + MAX_WINDOW_DAYS * day);
	return {
		from: start,
		to: wanted.getTime() > latest.getTime() ? latest : wanted
	};
};
