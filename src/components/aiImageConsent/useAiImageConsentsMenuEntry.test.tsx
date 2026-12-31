// @vitest-environment oriso-jsdom
import * as React from 'react';
import {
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
import { useAiImageConsentsMenuEntry } from './useAiImageConsentsMenuEntry';
import { forgetMediaAiConsents } from './mediaAiConsentStore';

const apiGetMediaAiConsent = vi.fn();
const apiGiveMediaAiConsent = vi.fn();
const apiRevokeMediaAiConsent = vi.fn();
vi.mock('../../api/apiMediaAiConsent', () => ({
	apiGetMediaAiConsent: (roomId: string) => apiGetMediaAiConsent(roomId),
	apiGiveMediaAiConsent: (roomId: string) => apiGiveMediaAiConsent(roomId),
	apiRevokeMediaAiConsent: (roomId: string) => apiRevokeMediaAiConsent(roomId)
}));
vi.mock('react-i18next', () => ({
	useTranslation: () => ({
		t: (key: string) => key,
		i18n: { language: 'de' }
	})
}));

const answer = (consented: boolean) => ({
	roomId: '!room',
	consented,
	consentedAt: consented ? '2026-12-20T10:00:00Z' : null,
	revokedAt: consented ? null : '2026-12-21T10:00:00Z'
});

const Harness = ({ active }: { active: boolean }) => {
	const entry = useAiImageConsentsMenuEntry([
		{ roomId: '!room', active, label: 'main', isMain: true }
	]);
	return (
		<>
			{entry.available && (
				<button type="button" onClick={entry.openDialog}>
					aiImageConsent.menu
				</button>
			)}
			{entry.dialog}
		</>
	);
};

describe('"Einwilligungen" in the session menu (#2976)', () => {
	beforeEach(() => forgetMediaAiConsents());
	afterEach(() => {
		cleanup();
		vi.clearAllMocks();
	});

	it('is not offered where the check is off', () => {
		render(<Harness active={false} />);

		expect(screen.queryByText('aiImageConsent.menu')).toBeNull();
		expect(apiGetMediaAiConsent).not.toHaveBeenCalled();
	});

	it('shows the consent of this room and revokes it', async () => {
		apiGetMediaAiConsent.mockResolvedValue(answer(true));
		apiRevokeMediaAiConsent.mockResolvedValue(answer(false));
		render(<Harness active />);

		fireEvent.click(screen.getByText('aiImageConsent.menu'));

		const toggle = await screen.findByRole('switch', {
			name: 'aiImageConsent.consents.aiImageCheck'
		});
		await waitFor(() =>
			expect((toggle as HTMLInputElement).checked).toBe(true)
		);
		expect(
			screen.getByText('aiImageConsent.consents.givenOn')
		).toBeTruthy();

		fireEvent.click(toggle);

		await waitFor(() =>
			expect(apiRevokeMediaAiConsent).toHaveBeenCalledWith('!room')
		);
		await waitFor(() =>
			expect((toggle as HTMLInputElement).checked).toBe(false)
		);
		expect(
			screen.getByText('aiImageConsent.consents.revokedOn')
		).toBeTruthy();
	});

	it('offers to read again, not to give, when the consent cannot be read', async () => {
		apiGetMediaAiConsent.mockRejectedValueOnce(new Error('offline'));
		apiRevokeMediaAiConsent.mockResolvedValue(answer(false));
		render(<Harness active />);
		fireEvent.click(screen.getByText('aiImageConsent.menu'));
		await screen.findByText('aiImageConsent.consents.loadFailed');
		const toggle = screen.getByRole<HTMLInputElement>('switch');
		expect(toggle.disabled).toBe(true);

		// The server had the consent all along; now it can be withdrawn.
		apiGetMediaAiConsent.mockResolvedValue(answer(true));
		fireEvent.click(
			screen.getByRole('button', { name: 'message.submit.retry' })
		);
		await waitFor(() => expect(toggle.checked).toBe(true));
		fireEvent.click(toggle);

		await waitFor(() =>
			expect(apiRevokeMediaAiConsent).toHaveBeenCalledWith('!room')
		);
		expect(apiGiveMediaAiConsent).not.toHaveBeenCalled();
	});

	it('gives the consent from the switch', async () => {
		apiGetMediaAiConsent.mockResolvedValue({
			...answer(false),
			revokedAt: null
		});
		apiGiveMediaAiConsent.mockResolvedValue(answer(true));
		render(<Harness active />);

		fireEvent.click(screen.getByText('aiImageConsent.menu'));
		await screen.findByText('aiImageConsent.consents.notGiven');
		fireEvent.click(screen.getByRole('switch'));

		await waitFor(() =>
			expect(apiGiveMediaAiConsent).toHaveBeenCalledWith('!room')
		);
		await waitFor(() =>
			expect(
				(screen.getByRole('switch') as HTMLInputElement).checked
			).toBe(true)
		);
	});
});
