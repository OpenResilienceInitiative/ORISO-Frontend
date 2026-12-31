// @vitest-environment oriso-jsdom
/**
 * #2976: before the first picture upload in a room with the AI image check
 * on, the person sees the notice and confirms it once. Cancel means no
 * upload. Off, nothing is asked.
 */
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
import { useAiImageConsentGate } from './useAiImageConsentGate';
import { forgetMediaAiConsents } from './mediaAiConsentStore';
import { appSnackbarStack } from '../m3Snackbar/snackbarStack';

const apiGetMediaAiConsent = vi.fn();
const apiGiveMediaAiConsent = vi.fn();
const apiRevokeMediaAiConsent = vi.fn();
vi.mock('../../api/apiMediaAiConsent', () => ({
	apiGetMediaAiConsent: (roomId: string) => apiGetMediaAiConsent(roomId),
	apiGiveMediaAiConsent: (roomId: string) => apiGiveMediaAiConsent(roomId),
	apiRevokeMediaAiConsent: (roomId: string) => apiRevokeMediaAiConsent(roomId)
}));
vi.mock('react-i18next', () => ({
	useTranslation: () => ({ t: (key: string) => key })
}));

const picture = new File(['x'], 'photo.png', { type: 'image/png' });
const pdf = new File(['x'], 'report.pdf', { type: 'application/pdf' });

const answer = (consented: boolean) => ({
	roomId: '!room',
	consented,
	consentedAt: consented ? '2026-12-20T10:00:00Z' : null,
	revokedAt: null
});

const Harness = ({
	active,
	file,
	proceed,
	...props
}: {
	active: boolean;
	roomId?: string;
	file: File;
	proceed: () => void;
}) => {
	const gate = useAiImageConsentGate(
		'roomId' in props ? props.roomId : '!room',
		active
	);
	return (
		<>
			<button
				type="button"
				onClick={() => {
					if (!gate.gate(file, proceed)) proceed();
				}}
			>
				send
			</button>
			{gate.dialog}
		</>
	);
};

describe('useAiImageConsentGate (#2976)', () => {
	beforeEach(() => {
		forgetMediaAiConsents();
		appSnackbarStack.clear();
	});
	afterEach(() => {
		cleanup();
		vi.clearAllMocks();
	});

	it('asks nothing while the check is off', () => {
		const proceed = vi.fn();
		render(<Harness active={false} file={picture} proceed={proceed} />);

		fireEvent.click(screen.getByText('send'));

		expect(proceed).toHaveBeenCalledTimes(1);
		expect(apiGetMediaAiConsent).not.toHaveBeenCalled();
		expect(screen.queryByRole('dialog')).toBeNull();
	});

	it('asks nothing for files that are not pictures', () => {
		const proceed = vi.fn();
		render(<Harness active file={pdf} proceed={proceed} />);

		fireEvent.click(screen.getByText('send'));

		expect(proceed).toHaveBeenCalledTimes(1);
	});

	it('holds the first picture until the notice is confirmed, then stores the consent', async () => {
		apiGetMediaAiConsent.mockResolvedValue(answer(false));
		apiGiveMediaAiConsent.mockResolvedValue(answer(true));
		const proceed = vi.fn();
		render(<Harness active file={picture} proceed={proceed} />);

		fireEvent.click(screen.getByText('send'));

		await screen.findByRole('dialog');
		expect(screen.getByText('aiImageConsent.dialog.notice')).toBeTruthy();
		expect(proceed).not.toHaveBeenCalled();

		fireEvent.click(
			screen.getByRole('button', {
				name: 'aiImageConsent.dialog.confirm'
			})
		);

		await waitFor(() => expect(proceed).toHaveBeenCalledTimes(1));
		expect(apiGiveMediaAiConsent).toHaveBeenCalledWith('!room');

		// Once per room: the next picture goes straight out.
		fireEvent.click(screen.getByText('send'));
		expect(proceed).toHaveBeenCalledTimes(2);
		expect(apiGetMediaAiConsent).toHaveBeenCalledTimes(1);
	});

	it('uploads nothing when the person cancels', async () => {
		apiGetMediaAiConsent.mockResolvedValue(answer(false));
		const proceed = vi.fn();
		render(<Harness active file={picture} proceed={proceed} />);

		fireEvent.click(screen.getByText('send'));
		fireEvent.click(
			await screen.findByRole('button', { name: 'app.cancel' })
		);

		await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
		expect(proceed).not.toHaveBeenCalled();
		expect(apiGiveMediaAiConsent).not.toHaveBeenCalled();
	});

	it('sends straight away when the server already has the consent', async () => {
		apiGetMediaAiConsent.mockResolvedValue(answer(true));
		const proceed = vi.fn();
		render(<Harness active file={picture} proceed={proceed} />);

		fireEvent.click(screen.getByText('send'));

		await waitFor(() => expect(proceed).toHaveBeenCalledTimes(1));
		expect(screen.queryByRole('dialog')).toBeNull();
	});

	it('still asks when the consent cannot be read', async () => {
		apiGetMediaAiConsent.mockRejectedValue(new Error('offline'));
		const proceed = vi.fn();
		render(<Harness active file={picture} proceed={proceed} />);

		fireEvent.click(screen.getByText('send'));

		await screen.findByRole('dialog');
		expect(proceed).not.toHaveBeenCalled();
	});

	it('does not upload when the consent cannot be stored, and says so', async () => {
		apiGetMediaAiConsent.mockResolvedValue(answer(false));
		apiGiveMediaAiConsent.mockRejectedValue(new Error('500'));
		const enqueue = vi.spyOn(appSnackbarStack, 'enqueue');
		const proceed = vi.fn();
		render(<Harness active file={picture} proceed={proceed} />);

		fireEvent.click(screen.getByText('send'));
		fireEvent.click(
			await screen.findByRole('button', {
				name: 'aiImageConsent.dialog.confirm'
			})
		);

		await waitFor(() => expect(enqueue).toHaveBeenCalled());
		expect(proceed).not.toHaveBeenCalled();
	});

	it('sends no picture while the room is not known, and says so', () => {
		const enqueue = vi.spyOn(appSnackbarStack, 'enqueue');
		const proceed = vi.fn();
		render(
			<Harness
				active
				roomId={undefined}
				file={picture}
				proceed={proceed}
			/>
		);

		fireEvent.click(screen.getByText('send'));

		expect(proceed).not.toHaveBeenCalled();
		expect(enqueue).toHaveBeenCalledTimes(1);
	});

	it('forgets the waiting picture when the person changes the room', async () => {
		apiGetMediaAiConsent.mockResolvedValue(answer(false));
		const proceed = vi.fn();
		const view = render(
			<Harness active file={picture} proceed={proceed} />
		);
		fireEvent.click(screen.getByText('send'));
		await screen.findByRole('dialog');

		view.rerender(
			<Harness active roomId="!other" file={picture} proceed={proceed} />
		);

		await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
		expect(proceed).not.toHaveBeenCalled();
	});

	it('does not send into another room when the consent is stored late', async () => {
		apiGetMediaAiConsent.mockResolvedValue(answer(false));
		apiRevokeMediaAiConsent.mockResolvedValue(answer(false));
		let store: (value: unknown) => void = () => {};
		apiGiveMediaAiConsent.mockReturnValue(
			new Promise((resolve) => {
				store = resolve;
			})
		);
		const proceed = vi.fn();
		const view = render(
			<Harness active file={picture} proceed={proceed} />
		);
		fireEvent.click(screen.getByText('send'));
		fireEvent.click(
			await screen.findByRole('button', {
				name: 'aiImageConsent.dialog.confirm'
			})
		);
		view.rerender(
			<Harness active roomId="!other" file={picture} proceed={proceed} />
		);
		await act(async () => store(answer(true)));

		expect(proceed).not.toHaveBeenCalled();
		// Nothing was sent, so the consent is taken back and asked for again.
		expect(apiRevokeMediaAiConsent.mock.calls).toEqual([['!room']]);
		view.rerender(<Harness active file={picture} proceed={proceed} />);
		fireEvent.click(screen.getByText('send'));
		await screen.findByRole('dialog');
		expect(proceed).not.toHaveBeenCalled();
	});

	it('asks again after a cancelled consent could not be taken back', async () => {
		apiGetMediaAiConsent.mockResolvedValue(answer(false));
		apiRevokeMediaAiConsent.mockRejectedValue(new Error('offline'));
		let store: (value: unknown) => void = () => {};
		apiGiveMediaAiConsent.mockReturnValue(
			new Promise((resolve) => {
				store = resolve;
			})
		);
		const enqueue = vi.spyOn(appSnackbarStack, 'enqueue');
		const proceed = vi.fn();
		render(<Harness active file={picture} proceed={proceed} />);
		fireEvent.click(screen.getByText('send'));
		fireEvent.click(
			await screen.findByRole('button', {
				name: 'aiImageConsent.dialog.confirm'
			})
		);
		fireEvent.click(screen.getByRole('button', { name: 'app.cancel' }));
		await act(async () => store(answer(true)));
		expect(enqueue).toHaveBeenCalledTimes(1);

		fireEvent.click(screen.getByText('send'));

		await screen.findByRole('dialog');
		expect(proceed).not.toHaveBeenCalled();
	});

	it('uploads nothing when the person cancels while the consent is being stored', async () => {
		apiGetMediaAiConsent.mockResolvedValue(answer(false));
		apiRevokeMediaAiConsent.mockResolvedValue(answer(false));
		let store: (value: unknown) => void = () => {};
		apiGiveMediaAiConsent.mockReturnValue(
			new Promise((resolve) => {
				store = resolve;
			})
		);
		const proceed = vi.fn();
		render(<Harness active file={picture} proceed={proceed} />);
		fireEvent.click(screen.getByText('send'));
		fireEvent.click(
			await screen.findByRole('button', {
				name: 'aiImageConsent.dialog.confirm'
			})
		);
		fireEvent.click(screen.getByRole('button', { name: 'app.cancel' }));
		await act(async () => store(answer(true)));

		expect(apiRevokeMediaAiConsent).toHaveBeenCalledWith('!room');

		expect(proceed).not.toHaveBeenCalled();
	});
});
