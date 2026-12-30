// @vitest-environment oriso-jsdom
import * as React from 'react';
import { cleanup, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vite-plus/test';
import type { CallKnocksState } from './useCallKnocks';

vi.mock('react-i18next', () => ({
	useTranslation: () => ({ t: (key: string) => key })
}));

const { CallKnockNoticeHost } = await import('./CallKnockNoticeHost');

afterEach(cleanup);

const state = (over: Partial<CallKnocksState> = {}): CallKnocksState => ({
	people: [{ id: 7, name: 'sonnenblume-27', medium: 'VIDEO' }],
	busy: null,
	admit: vi.fn(),
	decline: vi.fn(),
	admitAll: vi.fn(),
	mute: vi.fn(),
	messageAllowed: false,
	emergencyAllowed: false,
	declinePreference: { message: '', choice: 0, emergency: false },
	blockSupported: false,
	...over
});

describe('CallKnockNoticeHost in a running call (Codex review, 9 Dec 2026)', () => {
	it('offers "Ton aus" here too', async () => {
		const knocks = state();
		render(<CallKnockNoticeHost knocks={knocks} />);
		await userEvent.click(screen.getByTestId('call-knock-mute'));
		expect(knocks.mute).toHaveBeenCalledWith(7);
	});

	it('keeps "Ablehnen" one click in a call: no decline area while talking to somebody', async () => {
		const knocks = state({ messageAllowed: true });
		render(<CallKnockNoticeHost knocks={knocks} />);
		await userEvent.click(screen.getByTestId('call-knock-decline'));
		expect(screen.queryByTestId('call-knock-decline-area')).toBeNull();
		expect(knocks.decline).toHaveBeenCalledWith(7);
	});
});
