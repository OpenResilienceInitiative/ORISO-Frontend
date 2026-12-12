/**
 * Joining a group appointment's room (UserService#1845). Nobody joins on an
 * answer alone: each person agrees here to show their username to the
 * others in the encrypted room, every time. The counsellor opens the room
 * first; an advice seeker who comes earlier waits here and is let in once
 * it is open. The consent is the waiting rooms' panel in their bar
 * (`WaitingRoomConsentPanel`, as `GroupConsentGate` in a group chat).
 */
import * as React from 'react';
import { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import GroupsOutlinedIcon from '@mui/icons-material/GroupsOutlined';
import { M3Dialog } from '../m3Dialog/M3Dialog';
import { WaitingRoomBar } from '../waitingRoom/WaitingRoomBar';
import {
	useWaitingRoomConsent,
	WaitingRoomConsentPanel
} from '../waitingRoom/WaitingRoomConsent';
import type { CalendarRoomDTO } from '../../api/apiCalendar';
import { FETCH_ERRORS } from '../../api/fetchData';
import type { CalendarEntry } from './calendarModel';
import { joinRefusal, type JoinRefusal } from './groupAppointment';
import { useRangeFormat } from './useEntryLabel';

/** How often an advice seeker who waits asks again. */
const RETRY_MS = 10_000;

type Phase = 'consent' | 'joining' | JoinRefusal;

export interface GroupAppointmentJoinDialogProps {
	entry: CalendarEntry;
	/** `join` with consent; resolves with the room to open. */
	onJoin: () => Promise<CalendarRoomDTO>;
	/** Opens the room the join returned. */
	onOpen: (room: CalendarRoomDTO) => void;
	onClose: () => void;
	/** Stories and tests ask again sooner. */
	retryMs?: number;
}

export const GroupAppointmentJoinDialog = ({
	entry,
	onJoin,
	onOpen,
	onClose,
	retryMs = RETRY_MS
}: GroupAppointmentJoinDialogProps) => {
	const { t } = useTranslation();
	const format = useRangeFormat();
	const consent = useWaitingRoomConsent({
		consentHtml: t('calendar.groupAppointment.join.consent')
	});
	const [phase, setPhase] = useState<Phase>('consent');
	const open = useRef(true);
	useEffect(
		() => () => {
			open.current = false;
		},
		[]
	);

	const attempt = () => {
		setPhase('joining');
		onJoin().then(
			(room) => open.current && onOpen(room),
			(error) =>
				open.current &&
				setPhase(
					joinRefusal(
						error instanceof Error &&
							error.message === FETCH_ERRORS.CONFLICT,
						entry,
						new Date()
					)
				)
		);
	};

	// Waiting for the counsellor: ask again until the room is open.
	useEffect(() => {
		if (phase !== 'waiting') return undefined;
		const timer = window.setTimeout(attempt, retryMs);
		return () => window.clearTimeout(timer);
		// eslint-disable-next-line react-hooks/exhaustive-deps
	}, [phase, retryMs]);

	const waiting = phase === 'waiting';
	const refused =
		phase === 'notStarted' || phase === 'ended' || phase === 'failed'
			? t(`calendar.groupAppointment.join.${phase}`)
			: undefined;

	return (
		<M3Dialog
			open
			data-testid="calendar-group-join-dialog"
			title={t('calendar.groupAppointment.join.title')}
			description={format(entry.start, entry.end)}
			icon={<GroupsOutlinedIcon />}
			width={560}
			onClose={onClose}
			closeLabel={t('app.close')}
		>
			{waiting && (
				<output
					className="calendarDialog__note"
					data-cy="calendar-group-join-waiting"
					data-testid="calendar-group-join-waiting"
				>
					{t('calendar.groupAppointment.join.waiting')}
				</output>
			)}
			<WaitingRoomBar
				contained
				consent={
					waiting ? undefined : (
						<WaitingRoomConsentPanel
							consent={consent}
							heading={t(
								'calendar.groupAppointment.join.heading'
							)}
							subtitle={t(
								'calendar.groupAppointment.join.subtitle'
							)}
							// No round X: the dialog's own X is the one way out.
							missingText={t(
								'calendar.groupAppointment.join.missing'
							)}
							error={refused}
							errorId="calendarGroupJoinError"
							disabled={phase === 'joining'}
						/>
					)
				}
				primary={{
					label: t(
						waiting
							? 'calendar.groupAppointment.join.waitingButton'
							: 'calendar.groupAppointment.join.button'
					),
					onClick: () => consent.guard(attempt),
					busy: phase === 'joining' || waiting,
					disabled: phase === 'joining' || waiting,
					testId: 'calendar-group-join'
				}}
			/>
		</M3Dialog>
	);
};
