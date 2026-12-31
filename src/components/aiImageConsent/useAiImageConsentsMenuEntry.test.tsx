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

const Harness = ({
	active,
	roomId = '!room'
}: {
	active: boolean;
	roomId?: string;
}) => {
	const entry = useAiImageConsentsMenuEntry([
		{ roomId, active, label: 'main', isMain: true }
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

	it('closes when another conversation opens', async () => {
		apiGetMediaAiConsent.mockResolvedValue(answer(true));
		const view = render(<Harness active />);
		fireEvent.click(screen.getByText('aiImageConsent.menu'));
		await screen.findByRole('switch');

		view.rerender(<Harness active roomId="!other" />);

		expect(screen.queryByRole('switch')).toBeNull();
		expect(apiGetMediaAiConsent).not.toHaveBeenCalledWith('!other');
	});

	it('shows a withdrawal at once and offers to repeat one that failed', async () => {
		apiGetMediaAiConsent.mockResolvedValue(answer(true));
		let fail: (error: Error) => void = () => {};
		apiRevokeMediaAiConsent.mockReturnValueOnce(
			new Promise((_, reject) => {
				fail = reject;
			})
		);
		render(<Harness active />);
		fireEvent.click(screen.getByText('aiImageConsent.menu'));
		const toggle = await screen.findByRole<HTMLInputElement>('switch');
		await waitFor(() => expect(toggle.checked).toBe(true));

		fireEvent.click(toggle);
		// The gate already asks again, so the row must not say "given".
		await waitFor(() => expect(toggle.checked).toBe(false));
		expect(
			screen.queryByText('aiImageConsent.consents.givenOn')
		).toBeNull();

		await act(async () => fail(new Error('offline')));
		expect(toggle.checked).toBe(false);
		expect(toggle.disabled).toBe(true);

		apiRevokeMediaAiConsent.mockResolvedValue(answer(false));
		fireEvent.click(
			screen.getByRole('button', { name: 'message.submit.retry' })
		);
		await screen.findByText('aiImageConsent.consents.revokedOn');
		expect(apiRevokeMediaAiConsent).toHaveBeenCalledTimes(2);
		expect(toggle.disabled).toBe(false);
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
