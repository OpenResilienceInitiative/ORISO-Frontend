/**
 * ADR-042 §5 (UserService#1880): appointments older than the retention
 * period are deleted, so a 1:1 conversation keeps only what is left of its
 * history: "Letzter Termin am <Datum> · <n> Termine". The day only, with no
 * time and no kind. Nothing shows without an appointment that took place,
 * and nothing while the backend has no such endpoint or the read fails:
 * the summary is a hint, never an error.
 */
import * as React from 'react';
import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import {
	apiGetSessionAppointmentSummary,
	type SessionAppointmentSummary
} from '../../../api/apiSessionAppointments';
import { normalizeTimelineLocale } from '../futureTimelineTime';
import { onAppointmentsChanged } from './conversationAppointments';

const DAY = /^(\d{4})-(\d{2})-(\d{2})$/;

/** `YYYY-MM-DD` in the reader's language; undefined for anything else. */
export const formatSummaryDay = (
	day: string | null | undefined,
	locale: string
): string | undefined => {
	const match = DAY.exec(day ?? '');
	if (!match) return undefined;
	const [, year, month, date] = match.map(Number);
	// Noon UTC names the same calendar day in every time zone.
	return new Intl.DateTimeFormat(locale, {
		day: '2-digit',
		month: '2-digit',
		year: 'numeric',
		timeZone: 'UTC'
	}).format(new Date(Date.UTC(year, month - 1, date, 12)));
};

export const ConversationAppointmentHistory = ({
	summary
}: {
	summary?: SessionAppointmentSummary | null;
}) => {
	const { t, i18n } = useTranslation();
	const count = summary?.appointmentCount ?? 0;
	if (!Number.isInteger(count) || count < 1) return null;
	const day = formatSummaryDay(
		summary?.lastAppointmentDate,
		normalizeTimelineLocale(i18n.resolvedLanguage, i18n.language)
	);
	const parts = [
		day && t('calendar.retention.lastAppointment', { date: day }),
		t('calendar.retention.appointmentCount', { count })
	].filter(Boolean);
	const text = parts.join(' · ');
	return (
		<div
			className="sessionInfo__metaInfo__content sessionInfo__metaInfo__content--history"
			data-cy="conversation-appointment-history"
			title={text}
		>
			{text}
		</div>
	);
};

/**
 * The conversation's summary, read again when its appointments change;
 * null while unknown, without an endpoint (404) or after a failed read.
 */
export const useSessionAppointmentSummary = (
	sessionId?: number
): SessionAppointmentSummary | null => {
	const [loaded, setLoaded] = useState<{
		sessionId: number;
		summary: SessionAppointmentSummary | null;
	}>();
	const [reload, setReload] = useState(0);
	useEffect(() => onAppointmentsChanged(() => setReload((n) => n + 1)), []);
	useEffect(() => {
		if (sessionId === undefined) return undefined;
		let active = true;
		apiGetSessionAppointmentSummary(sessionId).then(
			(summary) => active && setLoaded({ sessionId, summary }),
			() => active && setLoaded({ sessionId, summary: null })
		);
		return () => {
			active = false;
		};
	}, [sessionId, reload]);
	return loaded && loaded.sessionId === sessionId ? loaded.summary : null;
};
