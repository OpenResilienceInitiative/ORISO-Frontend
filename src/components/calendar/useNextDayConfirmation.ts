/**
 * An appointment whose Ende is on the next day (Frank, 2026-12-04): the
 * Ende field says so at once ("Sa., 5. Dez., 00:30 (am nächsten Tag)"),
 * and the first save asks "Der Termin endet am nächsten Tag. Stimmt das?"
 * with the primary button as the answer ("Ja, stimmt"). A changed range
 * asks again.
 */
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { calendarLocale } from './calendarLocale';
import { endsNextDay } from './clockRange';

export interface NextDayConfirmation {
	/** For the Ende field's supporting text; undefined on one day. */
	hint?: string;
	/** The question, while it is asked. */
	question?: string;
	/** The primary button's label while the question is asked. */
	confirmLabel: string;
	asking: boolean;
	/**
	 * Call on save: true when the save may go ahead, false when it asked
	 * first (the next save with the same range goes ahead).
	 */
	confirm: () => boolean;
}

export const useNextDayConfirmation = (
	start: Date | null | undefined,
	end: Date | null | undefined,
	{ ask = true }: { ask?: boolean } = {}
): NextDayConfirmation => {
	const { t, i18n } = useTranslation();
	const [asked, setAsked] = useState('');
	const nextDay = !!start && !!end && endsNextDay(start, end);
	const key = nextDay ? `${start!.getTime()}/${end!.getTime()}` : '';
	const asking = ask && nextDay && asked === key;
	return {
		hint: nextDay
			? t('appointmentRange.nextDay', {
					end: new Intl.DateTimeFormat(
						calendarLocale(i18n?.language),
						{
							weekday: 'short',
							day: 'numeric',
							month: 'short',
							hour: '2-digit',
							minute: '2-digit'
						}
					).format(end!)
				})
			: undefined,
		question: asking ? t('appointmentRange.confirm') : undefined,
		confirmLabel: t('appointmentRange.confirmYes'),
		asking,
		confirm: () => {
			if (!ask || !nextDay) return true;
			if (asking) {
				// Answered: a failed save shows its error, not the question.
				setAsked('');
				return true;
			}
			setAsked(key);
			return false;
		}
	};
};
