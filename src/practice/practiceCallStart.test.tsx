// @vitest-environment oriso-jsdom
import * as React from 'react';
import {
	act,
	cleanup,
	fireEvent,
	render,
	screen,
	waitFor
} from '@testing-library/react';
import {
	afterEach,
	beforeEach,
	describe,
	expect,
	it,
	vi
} from 'vite-plus/test';
import { subscribeToTourEvent } from '../components/productTour/tourEvents';
import {
	enterPracticeMode,
	exitPracticeMode,
	restartPracticeMode
} from './practiceMode';
import {
	PracticeCallStartDialog,
	simulatePracticeCallStart
} from './practiceCallStart';
import { PRACTICE_TOUR_EVENTS } from './practiceTourEvents';

vi.mock('react-i18next', () => ({
	useTranslation: () => ({ t: (key: string) => key })
}));

const TOUR = 'consultant-group-circle';
const macrotask = () =>
	act(() => new Promise<void>((resolve) => setTimeout(resolve, 0)));
/** MUI keeps the sheet for its exit transition. */
const closed = () =>
	waitFor(() =>
		expect(screen.queryByText('practice.callStart.title')).toBeNull()
	);
const dialog = () => screen.queryByTestId('practice-call-start-dialog');

describe('the simulated call start (FE#2545 D3)', () => {
	let starts = 0;
	let stop = () => undefined as void;
	beforeEach(() => {
		starts = 0;
		stop = subscribeToTourEvent(
			PRACTICE_TOUR_EVENTS.circleCallStarted,
			() => {
				starts += 1;
			}
		);
	});
	afterEach(() => {
		stop();
		cleanup();
		exitPracticeMode();
	});

	it('does nothing outside practice', async () => {
		render(<PracticeCallStartDialog />);
		act(() => simulatePracticeCallStart());
		await macrotask();
		expect(dialog()).toBeNull();
		expect(starts).toBe(0);
	});

	it('shows what the real button does, tells the tour, and closes with its one button', async () => {
		enterPracticeMode({ tourId: TOUR });
		render(<PracticeCallStartDialog />);

		act(() => simulatePracticeCallStart());
		await macrotask();

		expect(screen.getByText('practice.callStart.title')).toBeTruthy();
		expect(screen.getByText('practice.callStart.description')).toBeTruthy();
		expect(starts).toBe(1);
		fireEvent.click(screen.getByTestId('practice-call-start-close'));
		await closed();
	});

	it.each(['video', 'audio', 'voice'] as const)(
		'P0 Übungen: the %s kind shows its own copy and does not advance the circle tour',
		async (kind) => {
			enterPracticeMode({ tourId: 'consultant-practice-supervision' });
			render(<PracticeCallStartDialog />);

			act(() => simulatePracticeCallStart(kind));
			await macrotask();

			expect(
				screen.getByText(`practice.callStart.kind.${kind}.title`)
			).toBeTruthy();
			expect(
				screen.getByText(`practice.callStart.kind.${kind}.description`)
			).toBeTruthy();
			expect(starts).toBe(0);
			// Frank 2026-11-30: the card carries the glyph of the button pressed.
			expect(
				document.querySelector('.m3Dialog__heroIcon svg')
			).toBeTruthy();
			fireEvent.click(screen.getByTestId('practice-call-start-close'));
			await waitFor(() =>
				expect(
					screen.queryByText(`practice.callStart.kind.${kind}.title`)
				).toBeNull()
			);
		}
	);

	it('belongs to one run: a restart or the exit closes it', async () => {
		enterPracticeMode({ tourId: TOUR });
		render(<PracticeCallStartDialog />);
		act(() => simulatePracticeCallStart());
		await macrotask();
		expect(screen.queryByText('practice.callStart.title')).toBeTruthy();

		act(() => restartPracticeMode());
		await closed();

		act(() => simulatePracticeCallStart());
		await macrotask();
		act(() => exitPracticeMode());
		await closed();
	});
	it("offers the supervisor's phone only for what goes to the supervisor", async () => {
		enterPracticeMode({ tourId: 'consultant-practice-supervision' });
		render(<PracticeCallStartDialog />);

		act(() => simulatePracticeCallStart('voice', { toSupervisor: false }));
		await macrotask();
		expect(
			screen.getByText('practice.callStart.kind.voice.title')
		).toBeTruthy();
		expect(screen.queryByTestId('practice-preview-toggle')).toBeNull();
		fireEvent.click(screen.getByTestId('practice-call-start-close'));
		await waitFor(() =>
			expect(
				screen.queryByText('practice.callStart.kind.voice.title')
			).toBeNull()
		);

		act(() => simulatePracticeCallStart('voice'));
		await macrotask();
		expect(screen.getByTestId('practice-preview-toggle')).toBeTruthy();
	});

	it('forgets an open preview when a restart closes the card', async () => {
		enterPracticeMode({ tourId: 'consultant-practice-supervision' });
		render(<PracticeCallStartDialog />);
		act(() => simulatePracticeCallStart('video'));
		await macrotask();
		fireEvent.click(screen.getByTestId('practice-preview-toggle'));
		await screen.findByTestId('perspective-preview-dialog');

		act(() => restartPracticeMode());
		await waitFor(() =>
			expect(
				screen.queryByText('practice.callStart.kind.video.title')
			).toBeNull()
		);

		act(() => simulatePracticeCallStart('audio'));
		await macrotask();
		expect(
			screen.getByText('practice.callStart.kind.audio.title')
		).toBeTruthy();
		await waitFor(() =>
			expect(
				screen.queryByTestId('perspective-preview-dialog')
			).toBeNull()
		);
	});
});
