// @vitest-environment oriso-jsdom
/**
 * ADR-042 §5: the conversation's appointment history after deletion,
 * "Letzter Termin am <Datum> · <n> Termine", and nothing at all while the
 * backend has no endpoint for it.
 */
import * as React from 'react';
import { act, cleanup, render, screen, waitFor } from '@testing-library/react';
import i18next from 'i18next';
import { I18nextProvider, initReactI18next } from 'react-i18next';
import {
	afterEach,
	beforeEach,
	describe,
	expect,
	it,
	vi
} from 'vite-plus/test';
import de from '../../../resources/i18n/de/common.json';
import en from '../../../resources/i18n/en/common.json';
import { FETCH_ERRORS } from '../../../api/fetchData';
import type { SessionAppointmentSummary } from '../../../api/apiSessionAppointments';
import { notifyAppointmentsChanged } from './conversationAppointments';

const { getSummary } = vi.hoisted(() => ({ getSummary: vi.fn() }));
vi.mock('../../../api/apiSessionAppointments', () => ({
	apiGetSessionAppointmentSummary: getSummary
}));

const {
	ConversationAppointmentHistory,
	formatSummaryDay,
	useSessionAppointmentSummary
} = await import('./ConversationAppointmentHistory');

const i18n = i18next.createInstance();
void i18n.use(initReactI18next).init({
	lng: 'de',
	initImmediate: false,
	resources: { de: { translation: de }, en: { translation: en } }
});

afterEach(cleanup);

const Line = ({ summary }: { summary?: SessionAppointmentSummary | null }) => (
	<I18nextProvider i18n={i18n}>
		<ConversationAppointmentHistory summary={summary} />
	</I18nextProvider>
);
const line = () =>
	document.querySelector('[data-cy="conversation-appointment-history"]');

describe('ConversationAppointmentHistory', () => {
	afterEach(() => i18n.changeLanguage('de'));

	it('says the last day and how many appointments took place', () => {
		render(
			<Line
				summary={{
					lastAppointmentDate: '2026-11-30',
					appointmentCount: 3
				}}
			/>
		);
		expect(line()?.textContent).toBe(
			'Letzter Termin am 30.11.2026 · 3 Termine'
		);
	});

	it('counts one appointment in the singular', () => {
		render(
			<Line
				summary={{
					lastAppointmentDate: '2026-01-05',
					appointmentCount: 1
				}}
			/>
		);
		expect(line()?.textContent).toBe(
			'Letzter Termin am 05.01.2026 · 1 Termin'
		);
	});

	it('speaks English', async () => {
		await i18n.changeLanguage('en');
		render(
			<Line
				summary={{
					lastAppointmentDate: '2026-11-30',
					appointmentCount: 2
				}}
			/>
		);
		expect(line()?.textContent).toMatch(
			/^Last appointment on .*2026 · 2 appointments$/
		);
	});

	it('shows nothing without an appointment that took place', () => {
		render(
			<Line
				summary={{ lastAppointmentDate: null, appointmentCount: 0 }}
			/>
		);
		expect(line()).toBeNull();
	});

	it('shows nothing without a summary', () => {
		render(<Line summary={null} />);
		expect(line()).toBeNull();
	});

	it('keeps the count when the day is missing', () => {
		render(
			<Line
				summary={{ lastAppointmentDate: null, appointmentCount: 4 }}
			/>
		);
		expect(line()?.textContent).toMatch(/^4 Termine$/);
	});
});

describe('formatSummaryDay', () => {
	it('names the same calendar day in any time zone', () => {
		expect(formatSummaryDay('2026-11-30', 'de')).toBe('30.11.2026');
	});

	it('ignores anything that is not a day', () => {
		expect(formatSummaryDay(null, 'de')).toBeUndefined();
		expect(formatSummaryDay('2026-11-30T10:00:00Z', 'de')).toBeUndefined();
	});
});

describe('useSessionAppointmentSummary', () => {
	beforeEach(() => {
		getSummary.mockReset();
	});

	const Probe = ({ sessionId }: { sessionId?: number }) => {
		const summary = useSessionAppointmentSummary(sessionId);
		return (
			<I18nextProvider i18n={i18n}>
				<span data-testid="loaded">{JSON.stringify(summary)}</span>
				<ConversationAppointmentHistory summary={summary} />
			</I18nextProvider>
		);
	};

	it('reads the summary of the conversation', async () => {
		getSummary.mockResolvedValue({
			lastAppointmentDate: '2026-11-30',
			appointmentCount: 3
		});
		render(<Probe sessionId={4401} />);
		await waitFor(() =>
			expect(line()?.textContent).toBe(
				'Letzter Termin am 30.11.2026 · 3 Termine'
			)
		);
		expect(getSummary).toHaveBeenCalledWith(4401);
	});

	/** Lets the summary's read settle, rejected or not. */
	const settle = () => act(async () => undefined);

	it('shows nothing, and no error, when the backend has no endpoint (404)', async () => {
		getSummary.mockImplementation(() =>
			Promise.reject(new Error(FETCH_ERRORS.NO_MATCH))
		);
		render(<Probe sessionId={4401} />);
		await settle();
		expect(getSummary.mock.calls).toEqual([[4401]]);
		expect(screen.getByTestId('loaded').textContent).toBe('null');
		expect(line()).toBeNull();
	});

	it('shows nothing when the network fails', async () => {
		getSummary.mockImplementation(() =>
			Promise.reject(new TypeError('Failed to fetch'))
		);
		render(<Probe sessionId={4401} />);
		await settle();
		expect(getSummary.mock.calls).toEqual([[4401]]);
		expect(line()).toBeNull();
	});

	it('reads again when the appointments change', async () => {
		getSummary.mockResolvedValue({
			lastAppointmentDate: null,
			appointmentCount: 0
		});
		render(<Probe sessionId={4401} />);
		await waitFor(() => expect(getSummary).toHaveBeenCalledTimes(1));
		getSummary.mockResolvedValue({
			lastAppointmentDate: '2026-12-01',
			appointmentCount: 1
		});
		notifyAppointmentsChanged();
		await waitFor(() =>
			expect(line()?.textContent).toBe(
				'Letzter Termin am 01.12.2026 · 1 Termin'
			)
		);
	});

	it('asks nothing without a conversation', () => {
		render(<Probe />);
		expect(getSummary).not.toHaveBeenCalled();
	});
});
