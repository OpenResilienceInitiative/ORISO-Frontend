// @vitest-environment oriso-jsdom
import * as React from 'react';
import {
	act,
	cleanup,
	fireEvent,
	render,
	screen
} from '@testing-library/react';
import {
	afterEach,
	beforeEach,
	describe,
	expect,
	it,
	vi
} from 'vite-plus/test';
import { useFloatingSurfaces } from '../../components/floatingSurfaces/floatingSurfaces';
import { ProductTourTooltip } from '../../components/productTour/ProductTourTooltip';
import { UserDataContext } from '../../globalState/context/UserDataContext';
import { practiceCounsellorFixture } from '../fixtures/practiceCounsellorFixture';
import { PerspectivePreview } from './PerspectivePreview';
import { PerspectivePreviewDialog } from './PerspectivePreviewDialog';
import { PhoneFrame } from './PhoneFrame';

const NAMES = {
	counsellor: 'Bea Beraterin',
	supervisor: 'Robin (Übung)',
	asker: 'Sam Muster (Übung)'
};

const advance = (ms: number) =>
	act(() => {
		vi.advanceTimersByTime(ms);
	});

const Surfaces = () => (
	<span data-testid="surfaces">{useFloatingSurfaces().join(',')}</span>
);

describe('PerspectivePreview (P0 Übungen)', () => {
	let fetchSpy: ReturnType<typeof vi.fn>;
	let getUserMedia: ReturnType<typeof vi.fn>;

	beforeEach(() => {
		vi.useFakeTimers();
		fetchSpy = vi.fn();
		vi.stubGlobal('fetch', fetchSpy);
		getUserMedia = vi.fn();
		Object.defineProperty(navigator, 'mediaDevices', {
			configurable: true,
			value: { getUserMedia }
		});
	});

	afterEach(() => {
		cleanup();
		vi.useRealTimers();
		vi.unstubAllGlobals();
	});

	it('plays the supervisor call slowly and names the counsellor as caller', () => {
		render(
			<PerspectivePreview scene="supervisor-video-call" names={NAMES} />
		);
		expect(
			screen.getByText('practice.preview.phoneOf.supervisor')
		).toBeTruthy();
		expect(document.querySelector('.incoming-call-card')).toBeNull();

		advance(2500);
		const card = document.querySelector('.incoming-call-card');
		expect(card?.textContent).toContain('Bea Beraterin');
		// Drawn inside the phone, not in the body-level call layer.
		expect(
			screen.getByTestId('practice-phone').contains(card as Node)
		).toBe(true);
		expect(screen.queryByTestId('call-surface-layer')).toBeNull();
		// The step's demo button is marked and named in the panel.
		expect(
			document
				.querySelector('.practicePhone__screen')
				?.getAttribute('data-hint')
		).toBe('answer');
		expect(screen.getByText('practice.preview.try.answer')).toBeTruthy();

		advance(6000);
		expect(document.querySelector('.practicePreview__stage')).toBeTruthy();
		advance(6000);
		expect(screen.getByText('practice.preview.callEnded')).toBeTruthy();
		expect(fetchSpy).not.toHaveBeenCalled();
		expect(getUserMedia).not.toHaveBeenCalled();
	});

	it('can be tapped: answering connects at once, a step can be picked', () => {
		render(
			<PerspectivePreview
				scene="supervisor-audio-call"
				names={NAMES}
				autoplay={false}
			/>
		);
		fireEvent.click(screen.getByText('practice.preview.step.ringing'));
		fireEvent.click(
			document.querySelector('.call-fab--answer') as HTMLElement
		);
		expect(document.querySelector('.practicePreview__stage')).toBeTruthy();
	});

	it('hands the keyboard focus on: Answer to Hang up, the notice to Play', () => {
		render(
			<PerspectivePreview
				scene={['supervisor-audio-call', 'supervisor-voice-message']}
				names={NAMES}
				autoplay={false}
			/>
		);
		fireEvent.click(screen.getByText('practice.preview.step.ringing'));
		const answer = document.querySelector(
			'.call-fab--answer'
		) as HTMLElement;
		answer.focus();
		fireEvent.click(answer);
		expect(document.activeElement).toBe(
			document.querySelector('.call-fab--hangup')
		);

		fireEvent.click(
			screen.getByTestId(
				'practice-preview-scene-supervisor-voice-message'
			)
		);
		fireEvent.click(screen.getByText('practice.preview.step.notified'));
		const notice = document.querySelector(
			'.practicePreview__notice'
		) as HTMLElement;
		notice.focus();
		fireEvent.click(notice);
		const thread = document.querySelector('.practicePreview__thread');
		expect(document.activeElement).toBe(thread?.querySelector('button'));
	});

	it('moves no focus when the preview advances on its own', () => {
		render(
			<PerspectivePreview scene="supervisor-audio-call" names={NAMES} />
		);
		const outside = screen.getByTestId('practice-preview-speed');
		outside.focus();
		advance(2500 + 6000);
		expect(document.querySelector('.call-fab--hangup')).toBeTruthy();
		expect(document.activeElement).toBe(outside);
	});

	it('2× halves every step', () => {
		render(
			<PerspectivePreview scene="supervisor-video-call" names={NAMES} />
		);
		fireEvent.click(screen.getByTestId('practice-preview-speed'));
		advance(1250);
		expect(document.querySelector('.incoming-call-card')).toBeTruthy();
	});

	it('plays the voice message and opens it from the notification', () => {
		render(
			<PerspectivePreview
				scene="supervisor-voice-message"
				names={NAMES}
			/>
		);
		advance(2500);
		fireEvent.click(
			document.querySelector('.practicePreview__notice') as HTMLElement
		);
		expect(document.querySelector('.practicePreview__thread')).toBeTruthy();
		expect(fetchSpy).not.toHaveBeenCalled();
	});

	it('shows the advice seeker with the counsellor calling', () => {
		render(<PerspectivePreview scene="asker-video-call" names={NAMES} />);
		expect(screen.getByText('practice.preview.phoneOf.asker')).toBeTruthy();
		advance(2500);
		expect(
			document.querySelector('.incoming-call-card')?.textContent
		).toContain('Bea Beraterin');
	});

	it('leaves the real app’s floating surfaces alone', () => {
		render(
			<>
				<Surfaces />
				<PerspectivePreview
					scene="supervisor-video-call"
					names={NAMES}
				/>
			</>
		);
		advance(2500);
		expect(document.querySelector('.incoming-call-card')).toBeTruthy();
		expect(screen.getByTestId('surfaces').textContent).toBe('');
	});

	it('never lets a link on the phone navigate', () => {
		render(
			<PhoneFrame label="phone">
				<a href="https://example.org/">link</a>
			</PhoneFrame>
		);
		const click = new MouseEvent('click', {
			bubbles: true,
			cancelable: true
		});
		screen.getByText('link').dispatchEvent(click);
		expect(click.defaultPrevented).toBe(true);
	});
});

describe('tour step with a perspective', () => {
	const tooltip = (data?: Record<string, unknown>) =>
		({
			index: 0,
			size: 2,
			isLastStep: false,
			continuous: true,
			step: { title: 't', content: 'c', ...(data && { data }) },
			backProps: {},
			closeProps: {},
			primaryProps: {},
			skipProps: {},
			tooltipProps: {},
			controls: {
				next: vi.fn(),
				prev: vi.fn(),
				skip: vi.fn(),
				close: vi.fn()
			}
		}) as any;

	afterEach(cleanup);

	it('offers the perspective only when the step has one, and only on demand', () => {
		const { rerender } = render(<ProductTourTooltip {...tooltip()} />);
		expect(screen.queryByTestId('tour-perspective-open')).toBeNull();

		rerender(
			<ProductTourTooltip
				{...tooltip({ perspective: 'supervisor-video-call' })}
			/>
		);
		expect(screen.queryByTestId('perspective-preview-dialog')).toBeNull();
		fireEvent.click(screen.getByTestId('tour-perspective-open'));
		expect(screen.getByTestId('perspective-preview-dialog')).toBeTruthy();
	});

	it('shows the fictional supervisor chat immediately and can be dismissed', () => {
		const userData = practiceCounsellorFixture({
			displayName: 'Signed-in Counsellor'
		});
		const close = vi.fn();
		render(
			<UserDataContext.Provider
				value={{
					userData,
					setUserData: vi.fn(),
					reloadUserData: async () => userData
				}}
			>
				<PerspectivePreviewDialog
					open
					scene="supervisor-chat"
					onClose={close}
				/>
			</UserDataContext.Provider>
		);
		expect(
			screen.getByText('practice.preview.supervisionChat.question')
		).toBeTruthy();
		expect(
			screen.getByText('practice.preview.supervisionChat.reply')
		).toBeTruthy();
		expect(
			screen.getByText('practice.preview.cast.counsellor')
		).toBeTruthy();
		expect(screen.queryByText('Signed-in Counsellor')).toBeNull();
		expect(screen.queryByTestId('practice-phone')).toBeNull();
		fireEvent.click(screen.getByTestId('perspective-preview-close'));
		expect(close).toHaveBeenCalledOnce();
	});
});

describe('PerspectivePreview with several scenes', () => {
	afterEach(() => cleanup());

	it('switches between the supervisor scenes and starts on the chosen one', () => {
		render(
			<PerspectivePreview
				scene={[
					'supervisor-video-call',
					'supervisor-audio-call',
					'supervisor-voice-message'
				]}
				initialScene="supervisor-audio-call"
				names={NAMES}
				autoplay={false}
			/>
		);
		const audio = screen.getByTestId(
			'practice-preview-scene-supervisor-audio-call'
		);
		expect(audio.getAttribute('aria-pressed')).toBe('true');
		expect(screen.queryByText('practice.preview.step.notified')).toBeNull();

		fireEvent.click(
			screen.getByTestId(
				'practice-preview-scene-supervisor-voice-message'
			)
		);
		expect(
			screen
				.getByTestId('practice-preview-scene-supervisor-audio-call')
				.getAttribute('aria-pressed')
		).toBe('false');
		expect(screen.getByText('practice.preview.step.notified')).toBeTruthy();
	});

	it('keeps the keyboard focus on the chosen scene button', () => {
		render(
			<PerspectivePreview
				scene={['supervisor-video-call', 'supervisor-audio-call']}
				names={NAMES}
				autoplay={false}
			/>
		);
		const audio = screen.getByTestId(
			'practice-preview-scene-supervisor-audio-call'
		);
		audio.focus();
		fireEvent.click(audio);

		const chosen = screen.getByTestId(
			'practice-preview-scene-supervisor-audio-call'
		);
		expect(chosen.getAttribute('aria-pressed')).toBe('true');
		expect(document.activeElement).toBe(chosen);
	});

	it('shows no switch for a single scene', () => {
		render(
			<PerspectivePreview
				scene="asker-video-call"
				names={NAMES}
				autoplay={false}
			/>
		);
		expect(
			document.querySelector('.perspectivePreview__scenes')
		).toBeNull();
	});
});

describe('Perspektive: ratsuchende Person, Termin mit Videocall', () => {
	afterEach(() => cleanup());

	const SCENES = [
		'asker-appointment-video',
		'asker-appointment-join',
		'asker-appointment-changes'
	] as const;

	it('walks from the list to the booked appointment and its call note', () => {
		render(
			<PerspectivePreview scene={SCENES} names={NAMES} autoplay={false} />
		);
		fireEvent.click(
			document.querySelector(
				'.practicePreview__chatRow--button'
			) as HTMLElement
		);
		expect(
			screen.getByText('message.appointmentNotice.title.created')
		).toBeTruthy();
		fireEvent.click(
			document.querySelector(
				'.practicePreview__headerCall'
			) as HTMLElement
		);
		// The call note opens on the phone, not over the app.
		const phone = screen.getByTestId('practice-phone');
		expect(phone.querySelector('.m3Dialog')).toBeTruthy();
	});

	it('opens the appointment menu on the phone, not over the app', () => {
		render(
			<PerspectivePreview
				scene={SCENES}
				initialScene="asker-appointment-changes"
				names={NAMES}
				autoplay={false}
			/>
		);
		fireEvent.click(
			document.querySelector(
				'[data-cy="room-appointment-pennant"]'
			) as HTMLElement
		);
		const phone = screen.getByTestId('practice-phone');
		expect(
			phone.querySelector('[data-cy="timeline-entry-menu"]')
		).toBeTruthy();
	});

	it('joins from the chat card through the device check', () => {
		render(
			<PerspectivePreview
				scene={SCENES}
				initialScene="asker-appointment-join"
				names={NAMES}
				autoplay={false}
			/>
		);
		fireEvent.click(
			screen.getByRole('button', { name: 'videoCall.timeline.join' })
		);
		const phone = screen.getByTestId('practice-phone');
		expect(phone.querySelector('.m3Dialog')).toBeTruthy();
		expect(
			screen
				.getByText('practice.preview.appointment.step.check')
				.closest('button')
				?.getAttribute('aria-current')
		).toBe('step');
	});
});
