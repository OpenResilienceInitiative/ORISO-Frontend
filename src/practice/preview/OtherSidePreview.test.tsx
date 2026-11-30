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
import { OtherSidePreview } from './OtherSidePreview';

const NAMES = { callerName: 'Bea Beraterin', otherSideName: 'Robin (Übung)' };

const advance = (ms: number) =>
	act(() => {
		vi.advanceTimersByTime(ms);
	});

const Surfaces = () => (
	<span data-testid="surfaces">{useFloatingSurfaces().join(',')}</span>
);

describe('OtherSidePreview (P0 Übungen)', () => {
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

	it('plays a call slowly: idle, ringing with the caller named, connected, ended', () => {
		render(<OtherSidePreview kind="video" {...NAMES} />);
		expect(document.querySelector('.incoming-call-card')).toBeNull();

		advance(2000);
		const card = document.querySelector('.incoming-call-card');
		expect(card).toBeTruthy();
		expect(card?.textContent).toContain('Bea Beraterin');
		// Drawn inside the phone, not in the body-level call layer.
		expect(
			screen.getByTestId('practice-phone').contains(card as Node)
		).toBe(true);
		expect(screen.queryByTestId('call-surface-layer')).toBeNull();

		advance(5000);
		expect(document.querySelector('.practicePreview__stage')).toBeTruthy();
		advance(5000);
		expect(screen.getByRole('status').textContent).toBe(
			'practice.preview.callEnded'
		);
		expect(fetchSpy).not.toHaveBeenCalled();
		expect(getUserMedia).not.toHaveBeenCalled();
	});

	it('2× halves every step', () => {
		render(<OtherSidePreview kind="audio" {...NAMES} />);
		fireEvent.click(screen.getByTestId('practice-preview-speed'));
		advance(1000);
		expect(document.querySelector('.incoming-call-card')).toBeTruthy();
	});

	it('answering on the phone connects at once', () => {
		render(<OtherSidePreview kind="video" {...NAMES} autoplay={false} />);
		fireEvent.click(screen.getByTestId('practice-preview-play'));
		advance(2000);
		fireEvent.click(
			document.querySelector('.call-fab--answer') as HTMLElement
		);
		expect(document.querySelector('.practicePreview__stage')).toBeTruthy();
	});

	it('inside the phone only the demo buttons react', () => {
		render(<OtherSidePreview kind="voice" {...NAMES} />);
		advance(2000);
		const outsideSpy = vi.fn();
		const row = document.querySelector(
			'.practicePreview__chatRow'
		) as HTMLElement;
		row.addEventListener('click', outsideSpy);
		fireEvent.click(row);
		expect(outsideSpy).not.toHaveBeenCalled();

		fireEvent.click(
			document.querySelector('[data-preview-action]') as HTMLElement
		);
		expect(
			document.querySelector('.voicePlayer, .practicePreview__thread')
		).toBeTruthy();
		expect(fetchSpy).not.toHaveBeenCalled();
	});

	it('leaves the real app’s floating surfaces alone', () => {
		render(
			<>
				<Surfaces />
				<OtherSidePreview kind="video" {...NAMES} />
			</>
		);
		advance(2000);
		expect(document.querySelector('.incoming-call-card')).toBeTruthy();
		expect(screen.getByTestId('surfaces').textContent).toBe('');
	});
});
