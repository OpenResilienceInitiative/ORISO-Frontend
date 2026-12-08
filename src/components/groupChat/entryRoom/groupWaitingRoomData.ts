import type { ChatOccurrence } from '../../../api/apiGetChatOccurrences';
import { getGroupChatPlannedStart } from '../groupChatDate';
import {
	getGroupChatOccurrences,
	isGroupChatRepeat,
	type GroupChatSeries
} from '../groupChatSeries';

/**
 * What both places that show the self-help group's waiting room read from the
 * chat: the room behind the group's link (`GroupEntryRoom`) and the same room
 * in the app's chat card (`JoinGroupChatView`). One reading, so the two
 * cannot drift apart (#1219).
 */
export interface GroupWaitingRoomChat {
	id?: number;
	active?: boolean;
	duration?: number;
	startDateWithTime?: string;
	startDate?: string;
	startTime?: string;
	timezone?: string;
	chatInterval?: string;
	repeatCount?: number;
	currentOccurrenceIndex?: number;
	topic?: string | { name?: string } | null;
}

/**
 * The series from the date the chat carries on: how it repeats and how many
 * dates are left including that one. The chat's start is its current date
 * (`currentOccurrenceIndex`, from 0), so `repeatCount` minus that index are
 * left — the UserService's `Chat.nextStart` stops at the same place. Unset
 * for a one-off group and on a series' last date.
 */
export const getGroupSeries = (
	chat: GroupWaitingRoomChat | undefined | null
): GroupChatSeries | undefined => {
	if (!chat || !isGroupChatRepeat(chat.chatInterval)) {
		return undefined;
	}
	const count = (chat.repeatCount ?? 0) - (chat.currentOccurrenceIndex ?? 0);
	return count > 1
		? {
				repeat: chat.chatInterval,
				count,
				timeZone: chat.timezone || undefined
			}
		: undefined;
};

/**
 * The dates still left of a group, for "Alle Termine" — looked up, never
 * booked (Frank, 2026-09-07). All of them, so each one can go into a
 * calendar on its own; a one-off group has only its own date, and a group
 * without a date has none.
 */
export const getGroupUpcomingDates = (
	chat: GroupWaitingRoomChat | undefined | null
): Date[] | undefined => {
	const start = chat ? getGroupChatPlannedStart(chat) : null;
	if (!start) {
		return undefined;
	}
	const series = getGroupSeries(chat);
	return series ? getGroupChatOccurrences(start, series) : [start];
};

const MINUTE = 60_000;

/**
 * When the circle's last date ends, read from the chat alone: start plus
 * duration for a one-off circle, the same for the last date of a series.
 * `null` when the chat names no date or no duration — then nothing says
 * the circle is ever over.
 */
export const getGroupCircleEnd = (
	chat: GroupWaitingRoomChat | undefined | null
): Date | null => {
	const last = getGroupUpcomingDates(chat)?.at(-1);
	return last && chat?.duration
		? new Date(last.getTime() + chat.duration * MINUTE)
		: null;
};

/**
 * A circle is over once its last date has ended and nobody keeps it open:
 * a moderator who runs past the planned end still has a running circle.
 * This is the planned end only. The API has no field that says "the
 * moderator ended it early", so a circle stopped before its end reads as
 * not started until the planned end has passed.
 */
export const isGroupCircleOver = (
	circle: { active?: boolean; endsAt?: Date | null },
	now = Date.now()
): boolean =>
	!circle.active && Boolean(circle.endsAt) && circle.endsAt.getTime() <= now;

/** A loaded empty projection has no upcoming dates. Undefined allows legacy data. */
export const getGroupWaitingRoomSchedule = (
	chat: GroupWaitingRoomChat | undefined | null,
	occurrences?: ChatOccurrence[],
	now = Date.now()
) => {
	const series = getGroupSeries(chat);
	const savedStart = chat ? getGroupChatPlannedStart(chat) : null;
	if (occurrences === undefined) {
		return {
			plannedStart: savedStart,
			upcomingDates: getGroupUpcomingDates(chat),
			durationMinutes: chat?.duration,
			series,
			endsAt: getGroupCircleEnd(chat)
		};
	}

	const remaining = occurrences
		.filter(
			({ occurrenceIndex }) =>
				occurrenceIndex >= (chat?.currentOccurrenceIndex ?? 0)
		)
		.map(({ start, duration }) => ({
			start: new Date(start),
			durationMinutes: duration
		}));
	// The projection knows moved dates and their own durations, so its last
	// date wins over the chat's own arithmetic. With no date left in the
	// projection the chat's current date is the last word.
	const lastEnd = Math.max(
		...remaining.map(
			({ start, durationMinutes }) =>
				start.getTime() + durationMinutes * MINUTE
		)
	);
	const endsAt = remaining.length
		? new Date(lastEnd)
		: savedStart && chat?.duration
			? new Date(savedStart.getTime() + chat.duration * MINUTE)
			: null;
	const upcomingDates = remaining
		.filter(
			({ start, durationMinutes }) =>
				start.getTime() + durationMinutes * 60_000 > now
		)
		.sort((a, b) => a.start.getTime() - b.start.getTime());
	const next = upcomingDates[0];
	const durationMinutes = chat?.active
		? chat.duration
		: next?.durationMinutes;
	const projectedSeries =
		series && upcomingDates.length > 1
			? { ...series, count: upcomingDates.length }
			: undefined;
	// A recurring calendar rule must represent the projected dates exactly.
	// An irregular series still offers individual exports for its surviving dates.
	const canExportSeries =
		projectedSeries &&
		next &&
		upcomingDates.every(
			(date) => date.durationMinutes === durationMinutes
		) &&
		getGroupChatOccurrences(next.start, projectedSeries).every(
			(date, index) =>
				date.getTime() === upcomingDates[index].start.getTime()
		);
	return {
		plannedStart: chat?.active ? savedStart : (next?.start ?? null),
		upcomingDates,
		durationMinutes,
		series: canExportSeries ? projectedSeries : undefined,
		endsAt
	};
};

/**
 * #1499: the group's topic stays out of the waiting room until the client's
 * agreement to the group's privacy statement is on record.
 */
export const getGroupWaitingRoomTopic = (
	chat: GroupWaitingRoomChat | undefined | null,
	dataPrivacyConfirmation: unknown
): string | undefined => {
	const recorded = Boolean(
		dataPrivacyConfirmation && String(dataPrivacyConfirmation).trim() !== ''
	);
	if (!recorded || !chat?.topic) {
		return undefined;
	}
	return typeof chat.topic === 'string' ? chat.topic : chat.topic.name;
};
