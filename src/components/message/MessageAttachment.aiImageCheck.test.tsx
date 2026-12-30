// @vitest-environment oriso-jsdom
/**
 * #2976: in a room whose Träger switched the AI image check on for the chat
 * type, a picture goes through the AI path and its state comes from the real
 * scanner outcome. Off, nothing changes.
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

import { MessageAttachment } from './MessageAttachment';
import type { ChatAttachment } from './chatAttachmentTypes';
import { NotificationsContext } from '../../globalState';
import {
	forgetOwnUploadPreviews,
	rememberOwnUploadPreview
} from '../../utils/ownUploadPreviews';

const isMediaContentScannerEnabled = vi.fn<() => boolean>();
const downloadScannedEncryptedMedia = vi.fn();
const downloadAiScannedEncryptedMedia = vi.fn();
const downloadOwnRiskEncryptedMedia = vi.fn();
const isOwnRiskDownloadAvailable = vi.fn<() => boolean>();

vi.mock('react-i18next', () => ({
	useTranslation: () => ({ t: (key: string) => key })
}));
vi.mock('../../resources/scripts/endpoints', () => ({
	apiUrl: 'https://api.test'
}));
vi.mock('../../services/mediaContentScanner', () => ({
	isMediaContentScannerEnabled: () => isMediaContentScannerEnabled(),
	isMediaImageCheckEnabled: () => false,
	downloadScannedEncryptedMedia: (file: unknown) =>
		downloadScannedEncryptedMedia(file),
	downloadAiScannedEncryptedMedia: (file: unknown) =>
		downloadAiScannedEncryptedMedia(file),
	downloadOwnRiskEncryptedMedia: (file: unknown) =>
		downloadOwnRiskEncryptedMedia(file),
	isOwnRiskDownloadAvailable: () => isOwnRiskDownloadAvailable()
}));
vi.mock('lottie-react', () => ({ default: () => null }));
vi.mock('../../globalState', () => {
	// eslint-disable-next-line @typescript-eslint/no-var-requires
	const react = require('react');
	return {
		NotificationsContext: react.createContext({
			addNotification: () => {}
		}),
		NOTIFICATION_TYPE_ERROR: 'error'
	};
});

const encryptedFile = {
	url: 'mxc://hs/media-1',
	key: {
		alg: 'A256CTR',
		ext: true,
		k: 'key-material',
		key_ops: ['encrypt', 'decrypt'],
		kty: 'oct'
	},
	iv: 'iv',
	hashes: { sha256: 'hash' },
	v: 'v2' as const
};

const picture: ChatAttachment = {
	title: 'photo.png',
	downloadUrl: '',
	mxcUrl: 'mxc://hs/media-1',
	type: 'image',
	mediaType: 'image/png',
	size: 12,
	width: 400,
	height: 300,
	encryptedFile
};

const imageFile = { name: 'photo.png', type: 'image/png' } as never;
const pdfFile = { name: 'report.pdf', type: 'application/pdf' } as never;

const attachmentUi = (extraProps: Record<string, unknown> = {}) => (
	<NotificationsContext.Provider
		value={{ addNotification: vi.fn() } as never}
	>
		<MessageAttachment
			attachment={picture}
			file={imageFile}
			hasRenderedMessage
			rid="room-1"
			mediaCheckState="safe"
			// eslint-disable-next-line react/jsx-props-no-spreading
			{...extraProps}
		/>
	</NotificationsContext.Provider>
);

const renderAttachment = (extraProps: Record<string, unknown> = {}) =>
	render(attachmentUi(extraProps));

const bytes = () => new Uint8Array([1, 2, 3]).buffer;

describe('MessageAttachment with the AI image check on (#2976)', () => {
	beforeEach(() => {
		isMediaContentScannerEnabled.mockReturnValue(true);
		isOwnRiskDownloadAvailable.mockReturnValue(true);
		window.URL.revokeObjectURL = vi.fn();
		if (!window.URL.createObjectURL) {
			window.URL.createObjectURL = vi.fn();
		}
		vi.spyOn(window.URL, 'createObjectURL').mockReturnValue(
			'blob:released-photo'
		);
	});

	afterEach(() => {
		cleanup();
		forgetOwnUploadPreviews();
		vi.clearAllMocks();
		vi.restoreAllMocks();
	});

	it('fetches the picture through the AI path, not the virus-only one', async () => {
		downloadAiScannedEncryptedMedia.mockReturnValue(new Promise(() => {}));

		renderAttachment({ aiImageCheckActive: true });

		await waitFor(() =>
			expect(downloadAiScannedEncryptedMedia).toHaveBeenCalledWith(
				encryptedFile
			)
		);
		expect(downloadScannedEncryptedMedia).not.toHaveBeenCalled();
	});

	it('runs the full-frame scan while the check runs and reports "checking"', async () => {
		downloadAiScannedEncryptedMedia.mockReturnValue(new Promise(() => {}));
		const onAiImageCheckChange = vi.fn();

		const { container } = renderAttachment({
			aiImageCheckActive: true,
			onAiImageCheckChange
		});

		await screen.findByRole('progressbar', {
			name: 'attachments.aiImageCheck.checking'
		});
		expect(
			container.querySelector('.attachmentGate__overlay .aiImageScan')
		).not.toBeNull();
		// A recipient never sees the picture before it is cleared.
		expect(container.querySelector('.attachmentGate__backdrop')).toBeNull();
		expect(onAiImageCheckChange).toHaveBeenLastCalledWith('checking');
	});

	it('shows the sender their own picture blurred behind the scan', async () => {
		downloadAiScannedEncryptedMedia.mockReturnValue(new Promise(() => {}));
		rememberOwnUploadPreview(
			'mxc://hs/media-1',
			new Blob(['x'], { type: 'image/png' })
		);

		const { container } = renderAttachment({
			aiImageCheckActive: true,
			isOwnMessage: true
		});

		await screen.findByRole('progressbar', {
			name: 'attachments.aiImageCheck.checking'
		});
		expect(
			container
				.querySelector('.attachmentGate__backdrop')
				?.getAttribute('src')
		).toBe('blob:released-photo');
	});

	it('does not wait for the human reveal of a live-chat picture: the AI is the check', async () => {
		downloadAiScannedEncryptedMedia.mockReturnValue(new Promise(() => {}));

		renderAttachment({
			aiImageCheckActive: true,
			mediaCheckState: 'unchecked'
		});

		await waitFor(() =>
			expect(downloadAiScannedEncryptedMedia).toHaveBeenCalled()
		);
		expect(
			screen.queryByText('attachments.mediaCheck.unchecked')
		).toBeNull();
	});

	it('shows a safe picture at once, marked safe, opening full screen', async () => {
		downloadAiScannedEncryptedMedia.mockResolvedValue({
			state: 'safe',
			data: bytes()
		});
		const onAiImageCheckChange = vi.fn();

		const { container } = renderAttachment({
			aiImageCheckActive: true,
			onAiImageCheckChange
		});

		const img = await screen.findByRole('img', { name: 'photo.png' });
		expect(img.getAttribute('src')).toBe('blob:released-photo');
		expect(screen.getByText('attachments.aiImageCheck.safe')).toBeTruthy();
		expect(
			screen.getByRole('button', { name: 'attachments.viewer.open' })
		).toBeTruthy();
		// No download glyph: the picture is opened in place.
		expect(container.querySelector('.attachmentCard__action')).toBeNull();
		await waitFor(() =>
			expect(onAiImageCheckChange).toHaveBeenLastCalledWith('approved')
		);
	});

	it('withholds a not-safe picture from everyone, without any way to open it', async () => {
		downloadAiScannedEncryptedMedia.mockResolvedValue({
			state: 'notSafe',
			reason: 'unsafe',
			retryable: false
		});
		const onAiImageCheckChange = vi.fn();

		const { container } = renderAttachment({
			aiImageCheckActive: true,
			onAiImageCheckChange
		});

		await screen.findByText('attachments.aiImageCheck.notSafe');
		expect(screen.queryByRole('img')).toBeNull();
		expect(container.querySelector('a')).toBeNull();
		expect(screen.queryByRole('button')).toBeNull();
		await waitFor(() =>
			expect(onAiImageCheckChange).toHaveBeenLastCalledWith(null)
		);
	});

	it('keeps an unexplained refusal withheld but lets it be checked again', async () => {
		downloadAiScannedEncryptedMedia
			.mockResolvedValueOnce({
				state: 'notSafe',
				reason: 'verdict-unavailable',
				retryable: true
			})
			.mockReturnValueOnce(new Promise(() => {}));

		renderAttachment({ aiImageCheckActive: true });

		await screen.findByText('attachments.aiImageCheck.notSafe');
		expect(
			screen.queryByRole('button', {
				name: 'attachments.aiImageCheck.riskyDownload'
			})
		).toBeNull();
		fireEvent.click(
			screen.getByRole('button', {
				name: 'attachments.aiImageCheck.retry'
			})
		);

		await waitFor(() =>
			expect(downloadAiScannedEncryptedMedia).toHaveBeenCalledTimes(2)
		);
	});

	it('offers the own-risk download for an uncertain picture', async () => {
		downloadAiScannedEncryptedMedia.mockResolvedValue({
			state: 'uncertain',
			reason: 'uncertain'
		});

		renderAttachment({ aiImageCheckActive: true });

		await screen.findByText('attachments.aiImageCheck.uncertain');
		expect(screen.queryByRole('img')).toBeNull();
		expect(
			screen.getByRole('button', {
				name: 'attachments.aiImageCheck.riskyDownload'
			})
		).toBeTruthy();
	});

	it('offers retry and own-risk download when the check is unreachable', async () => {
		downloadAiScannedEncryptedMedia
			.mockResolvedValueOnce({
				state: 'unreachable',
				reason: 'no-ai-scanner-configured'
			})
			.mockReturnValueOnce(new Promise(() => {}));

		renderAttachment({ aiImageCheckActive: true });

		await screen.findByText('attachments.aiImageCheck.unavailable');
		expect(
			screen.getByRole('button', {
				name: 'attachments.aiImageCheck.riskyDownload'
			})
		).toBeTruthy();
		fireEvent.click(
			screen.getByRole('button', {
				name: 'attachments.aiImageCheck.retry'
			})
		);
		await screen.findByRole('progressbar', {
			name: 'attachments.aiImageCheck.checking'
		});
		expect(downloadAiScannedEncryptedMedia).toHaveBeenCalledTimes(2);
	});

	it('fetches the own-risk copy through the virus-only path only after confirmation', async () => {
		downloadAiScannedEncryptedMedia.mockResolvedValue({
			state: 'uncertain',
			reason: 'uncertain'
		});
		downloadOwnRiskEncryptedMedia.mockResolvedValue({
			verdict: 'safe',
			data: bytes()
		});

		const { container } = renderAttachment({ aiImageCheckActive: true });

		fireEvent.click(
			await screen.findByRole('button', {
				name: 'attachments.aiImageCheck.riskyDownload'
			})
		);
		await screen.findByRole('dialog');
		// Cancel: nothing is fetched.
		fireEvent.click(screen.getByRole('button', { name: 'app.cancel' }));
		expect(downloadOwnRiskEncryptedMedia).not.toHaveBeenCalled();
		await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());

		fireEvent.click(
			await screen.findByRole('button', {
				name: 'attachments.aiImageCheck.riskyDownload'
			})
		);
		fireEvent.click(
			await screen.findByRole('button', {
				name: 'attachments.aiImageCheck.ownRisk.confirm'
			})
		);

		await waitFor(() =>
			expect(downloadOwnRiskEncryptedMedia).toHaveBeenCalledWith(
				encryptedFile
			)
		);
		const link = await waitFor(() => {
			const anchor = container.querySelector('a[download]');
			expect(anchor).not.toBeNull();
			return anchor!;
		});
		expect(link.getAttribute('href')).toBe('blob:released-photo');
		// A download, never shown inline: nobody cleared the picture.
		expect(screen.queryByRole('img')).toBeNull();
	});

	it('does not offer the own-risk download where no virus-only path exists', async () => {
		isOwnRiskDownloadAvailable.mockReturnValue(false);
		downloadAiScannedEncryptedMedia.mockResolvedValue({
			state: 'unreachable',
			reason: 'scan-failed-502'
		});

		renderAttachment({ aiImageCheckActive: true });

		await screen.findByText('attachments.aiImageCheck.unavailable');
		expect(
			screen.queryByRole('button', {
				name: 'attachments.aiImageCheck.riskyDownload'
			})
		).toBeNull();
	});

	it('leaves files that are not pictures on the virus-only path', async () => {
		downloadScannedEncryptedMedia.mockReturnValue(new Promise(() => {}));

		renderAttachment({
			aiImageCheckActive: true,
			file: pdfFile,
			attachment: {
				...picture,
				type: 'file',
				title: 'report.pdf',
				mediaType: 'application/pdf'
			}
		});

		await waitFor(() =>
			expect(downloadScannedEncryptedMedia).toHaveBeenCalled()
		);
		expect(downloadAiScannedEncryptedMedia).not.toHaveBeenCalled();
	});

	it('changes nothing while the switch is off', async () => {
		downloadScannedEncryptedMedia.mockResolvedValue({
			verdict: 'safe',
			data: bytes()
		});
		const onAiImageCheckChange = vi.fn();

		const { container } = renderAttachment({
			aiImageCheckActive: false,
			onAiImageCheckChange
		});

		await screen.findByRole('img', { name: 'photo.png' });
		expect(downloadAiScannedEncryptedMedia).not.toHaveBeenCalled();
		expect(screen.queryByText('attachments.aiImageCheck.safe')).toBeNull();
		// The ordinary download card with its tooltip.
		expect(
			container
				.querySelector('.attachmentCard__action')
				?.getAttribute('title')
		).toBe('attachments.download.hintImage');
		expect(onAiImageCheckChange).not.toHaveBeenCalled();
	});

	describe('while the room’s switch is not known (fail-closed)', () => {
		it('holds the picture back while the agency policy loads, asking no scanner', async () => {
			renderAttachment({ aiImageCheckUnresolved: 'loading' });
			await act(async () => {});

			expect(downloadScannedEncryptedMedia).not.toHaveBeenCalled();
			expect(downloadAiScannedEncryptedMedia).not.toHaveBeenCalled();
			expect(screen.queryByRole('img')).toBeNull();
			expect(screen.getByRole('status').textContent).toContain(
				'attachments.gate.checkingImage'
			);
		});

		it('withholds the picture when the policy is unavailable; retry reads the policy again', async () => {
			const onRetryAiImageCheckPolicy = vi.fn();
			renderAttachment({
				aiImageCheckUnresolved: 'unavailable',
				onRetryAiImageCheckPolicy
			});

			await screen.findByText('attachments.aiImageCheck.unavailable');
			expect(downloadScannedEncryptedMedia).not.toHaveBeenCalled();
			expect(screen.queryByRole('img')).toBeNull();
			expect(
				screen.getByRole('button', {
					name: 'attachments.aiImageCheck.riskyDownload'
				})
			).toBeTruthy();
			fireEvent.click(
				screen.getByRole('button', {
					name: 'attachments.aiImageCheck.retry'
				})
			);
			expect(onRetryAiImageCheckPolicy).toHaveBeenCalledTimes(1);
			expect(downloadAiScannedEncryptedMedia).not.toHaveBeenCalled();
		});

		it('offers no retry where there is no policy to read again', async () => {
			renderAttachment({ aiImageCheckUnresolved: 'unavailable' });

			await screen.findByText('attachments.aiImageCheck.unavailable');
			expect(
				screen.queryByRole('button', {
					name: 'attachments.aiImageCheck.retry'
				})
			).toBeNull();
		});

		it('takes the normal path once the switch turns out to be off', async () => {
			downloadScannedEncryptedMedia.mockResolvedValue({
				verdict: 'safe',
				data: bytes()
			});
			const view = renderAttachment({
				aiImageCheckUnresolved: 'loading'
			});
			view.rerender(attachmentUi({ aiImageCheckActive: false }));

			await screen.findByRole('img', { name: 'photo.png' });
			expect(downloadAiScannedEncryptedMedia).not.toHaveBeenCalled();
		});

		it('leaves files that are not pictures alone', async () => {
			downloadScannedEncryptedMedia.mockReturnValue(
				new Promise(() => {})
			);
			renderAttachment({
				aiImageCheckUnresolved: 'loading',
				file: pdfFile,
				attachment: { ...picture, type: 'file', title: 'report.pdf' }
			});

			await waitFor(() =>
				expect(downloadScannedEncryptedMedia).toHaveBeenCalled()
			);
		});
	});

	it('never calls a picture safe that only the virus scan released', async () => {
		downloadScannedEncryptedMedia.mockResolvedValue({
			verdict: 'safe',
			data: bytes()
		});
		downloadAiScannedEncryptedMedia.mockReturnValue(new Promise(() => {}));
		const onAiImageCheckChange = vi.fn();
		const view = renderAttachment({ aiImageCheckActive: false });
		await screen.findByRole('img', { name: 'photo.png' });

		view.rerender(
			attachmentUi({ aiImageCheckActive: true, onAiImageCheckChange })
		);

		await waitFor(() =>
			expect(downloadAiScannedEncryptedMedia).toHaveBeenCalledTimes(1)
		);
		expect(screen.queryByRole('img', { name: 'photo.png' })).toBeNull();
		expect(screen.queryByText('attachments.aiImageCheck.safe')).toBeNull();
		expect(onAiImageCheckChange).not.toHaveBeenCalledWith('approved');
	});

	it('drops a virus-only answer that arrives after the switch turned on', async () => {
		let answer: (outcome: unknown) => void = () => {};
		downloadScannedEncryptedMedia.mockReturnValue(
			new Promise((resolve) => {
				answer = resolve;
			})
		);
		downloadAiScannedEncryptedMedia.mockReturnValue(new Promise(() => {}));
		const view = renderAttachment({ aiImageCheckActive: false });
		await waitFor(() =>
			expect(downloadScannedEncryptedMedia).toHaveBeenCalled()
		);

		view.rerender(attachmentUi({ aiImageCheckActive: true }));
		await act(async () => answer({ verdict: 'safe', data: bytes() }));

		expect(downloadAiScannedEncryptedMedia).toHaveBeenCalledTimes(1);
		expect(screen.queryByRole('img', { name: 'photo.png' })).toBeNull();
	});

	it('drops an own-risk download that finishes after "check again" said not safe', async () => {
		let finishOwnRisk: (outcome: unknown) => void = () => {};
		downloadOwnRiskEncryptedMedia.mockReturnValue(
			new Promise((resolve) => {
				finishOwnRisk = resolve;
			})
		);
		downloadAiScannedEncryptedMedia
			.mockResolvedValueOnce({
				state: 'unreachable',
				reason: 'scan-failed-502'
			})
			.mockResolvedValueOnce({
				state: 'notSafe',
				reason: 'unsafe',
				retryable: false
			});
		const { container } = renderAttachment({ aiImageCheckActive: true });
		fireEvent.click(
			await screen.findByRole('button', {
				name: 'attachments.aiImageCheck.riskyDownload'
			})
		);
		fireEvent.click(
			await screen.findByRole('button', {
				name: 'attachments.aiImageCheck.ownRisk.confirm'
			})
		);
		await waitFor(() =>
			expect(downloadOwnRiskEncryptedMedia).toHaveBeenCalled()
		);
		fireEvent.click(
			await screen.findByRole('button', {
				name: 'attachments.aiImageCheck.retry'
			})
		);
		await screen.findByText('attachments.aiImageCheck.notSafe');

		await act(async () =>
			finishOwnRisk({ verdict: 'safe', data: bytes() })
		);

		expect(container.querySelector('a[download]')).toBeNull();
		expect(
			screen.getByText('attachments.aiImageCheck.notSafe')
		).toBeTruthy();
	});
});
