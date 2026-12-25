// @vitest-environment oriso-jsdom
/**
 * Encrypted-media scanning (epic ORISO-Admin#366 phase 2, issue #1072).
 *
 * With E2EE permanently on, an encrypted attachment is only shown once the
 * content scanner has judged the actual bytes. These tests pin the fail-closed
 * half of that: no verdict, nothing rendered and nothing linked.
 */
import * as React from 'react';
import { act, cleanup, render, screen, waitFor } from '@testing-library/react';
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

const isMediaContentScannerEnabled = vi.fn<() => boolean>();
const isMediaImageCheckEnabled = vi.fn<() => boolean>();
const downloadScannedEncryptedMedia = vi.fn();

vi.mock('react-i18next', () => ({
	useTranslation: () => ({ t: (key: string) => key })
}));
vi.mock('../../resources/scripts/endpoints', () => ({
	apiUrl: 'https://api.test'
}));
vi.mock('../../services/mediaContentScanner', () => ({
	isMediaContentScannerEnabled: () => isMediaContentScannerEnabled(),
	isMediaImageCheckEnabled: () => isMediaImageCheckEnabled(),
	downloadScannedEncryptedMedia: (file: unknown) =>
		downloadScannedEncryptedMedia(file)
}));
// lottie-web needs a canvas jsdom does not have; the wrapper is what counts.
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

const encryptedAttachment: ChatAttachment = {
	title: 'photo.png',
	// Encrypted media is located by encryptedFile.url; there is no plain URL.
	downloadUrl: '',
	mxcUrl: 'mxc://hs/media-1',
	type: 'image',
	mediaType: 'image/png',
	size: 12,
	encryptedFile
};

const imageFile = { name: 'photo.png', type: 'image/png' } as never;

const attachmentElement = (extraProps: Record<string, unknown> = {}) => (
	<NotificationsContext.Provider
		value={{ addNotification: vi.fn() } as never}
	>
		<MessageAttachment
			attachment={encryptedAttachment}
			file={imageFile}
			hasRenderedMessage
			rid="room-1"
			// eslint-disable-next-line react/jsx-props-no-spreading
			{...extraProps}
		/>
	</NotificationsContext.Provider>
);

const renderAttachment = (extraProps: Record<string, unknown> = {}) =>
	render(attachmentElement(extraProps));

const nextAttachment: ChatAttachment = {
	...encryptedAttachment,
	title: 'next.png',
	mxcUrl: 'mxc://hs/media-2',
	encryptedFile: { ...encryptedFile, url: 'mxc://hs/media-2' }
};

describe('MessageAttachment with a content scanner deployed', () => {
	beforeEach(() => {
		isMediaContentScannerEnabled.mockReturnValue(true);
		isMediaImageCheckEnabled.mockReturnValue(false);
		downloadScannedEncryptedMedia.mockReset();
		window.URL.revokeObjectURL = vi.fn();
		if (!window.URL.createObjectURL) {
			window.URL.createObjectURL = vi.fn();
		}
		vi.spyOn(window.URL, 'createObjectURL').mockReturnValue(
			'blob:scanned-photo'
		);
	});

	afterEach(() => {
		cleanup();
		vi.clearAllMocks();
		vi.restoreAllMocks();
	});

	it('names the virus scan alone while no image check is deployed', async () => {
		downloadScannedEncryptedMedia.mockReturnValue(new Promise(() => {}));

		renderAttachment({ mediaCheckState: 'safe' });

		await screen.findByRole('progressbar', {
			name: 'attachments.gate.checking'
		});
		expect(screen.queryByText('attachments.gate.checkImage')).toBeNull();
	});

	it('names the image analysis beside the virus scan, neither ticked', async () => {
		isMediaImageCheckEnabled.mockReturnValue(true);
		downloadScannedEncryptedMedia.mockReturnValue(new Promise(() => {}));

		renderAttachment({ mediaCheckState: 'safe' });

		const image = await screen.findByText('attachments.gate.checkImage');
		const virus = screen.getByText('attachments.gate.checkVirus');
		// One answer comes back for the whole file, so nothing may look finished.
		expect(virus.className).toContain('attachmentGate__check--running');
		expect(image.className).toContain('attachmentGate__check--running');
	});

	it('scans over the whole picture while the image check runs, no glyph in the middle', async () => {
		// Product owner, 11 Dec 2026: the check must show the scan animation over
		// the frame, not a big static shield in the centre.
		isMediaImageCheckEnabled.mockReturnValue(true);
		downloadScannedEncryptedMedia.mockReturnValue(new Promise(() => {}));

		const { container } = renderAttachment({ mediaCheckState: 'safe' });

		await screen.findByText('attachments.gate.checkImage');
		expect(
			container.querySelector('.attachmentGate__overlay .aiImageScan')
		).not.toBeNull();
		expect(
			container.querySelector('.attachmentGate__stage .attachmentGate__glyph')
		).toBeNull();
	});

	it('keeps the plain virus-scan gate when no image check is deployed', async () => {
		downloadScannedEncryptedMedia.mockReturnValue(new Promise(() => {}));

		const { container } = renderAttachment({ mediaCheckState: 'safe' });

		await screen.findByRole('progressbar', {
			name: 'attachments.gate.checking'
		});
		expect(container.querySelector('.aiImageScan')).toBeNull();
	});

	it('forwards the file keys to the scanner without waiting for a click', async () => {
		downloadScannedEncryptedMedia.mockResolvedValue({
			verdict: 'safe',
			data: new Uint8Array([1, 2, 3]).buffer
		});

		renderAttachment({ mediaCheckState: 'safe' });

		await waitFor(() =>
			expect(downloadScannedEncryptedMedia).toHaveBeenCalledWith(
				encryptedFile
			)
		);
	});

	it('shows the image the scanner released', async () => {
		downloadScannedEncryptedMedia.mockResolvedValue({
			verdict: 'safe',
			data: new Uint8Array([1, 2, 3]).buffer
		});

		renderAttachment({ mediaCheckState: 'safe' });

		const img = await screen.findByRole('img');
		expect(img.getAttribute('src')).toBe('blob:scanned-photo');
	});

	it('ignores a scanner success for a replaced attachment', async () => {
		const safe = {
			verdict: 'safe' as const,
			data: new Uint8Array([1, 2, 3]).buffer
		};
		let finishFirstScan: (outcome: typeof safe) => void;
		downloadScannedEncryptedMedia
			.mockReturnValueOnce(
				new Promise<typeof safe>((resolve) => {
					finishFirstScan = resolve;
				})
			)
			.mockResolvedValueOnce(safe);
		const view = renderAttachment({ mediaCheckState: 'safe' });
		await waitFor(() =>
			expect(downloadScannedEncryptedMedia).toHaveBeenCalledWith(
				encryptedFile
			)
		);

		view.rerender(
			attachmentElement({
				attachment: nextAttachment,
				mediaCheckState: 'safe'
			})
		);
		await act(async () => {
			finishFirstScan(safe);
		});

		expect(downloadScannedEncryptedMedia).toHaveBeenLastCalledWith(
			nextAttachment.encryptedFile
		);
		expect(screen.getByRole('img', { name: 'next.png' })).toBeTruthy();
		expect(window.URL.createObjectURL).toHaveBeenCalledTimes(1);
	});

	it('revokes an owned object URL when the attachment is replaced', async () => {
		downloadScannedEncryptedMedia
			.mockResolvedValueOnce({
				verdict: 'safe',
				data: new Uint8Array([1, 2, 3]).buffer
			})
			.mockReturnValueOnce(new Promise(() => {}));
		const view = renderAttachment({ mediaCheckState: 'safe' });
		await screen.findByRole('img', { name: 'photo.png' });

		view.rerender(
			attachmentElement({
				attachment: nextAttachment,
				mediaCheckState: 'safe'
			})
		);

		expect(window.URL.revokeObjectURL).toHaveBeenCalledWith(
			'blob:scanned-photo'
		);
		expect(screen.queryByRole('img')).toBeNull();
	});

	it('neither renders nor links media the scanner rejected', async () => {
		downloadScannedEncryptedMedia.mockResolvedValue({
			verdict: 'blocked',
			reason: 'MCS_MEDIA_NOT_CLEAN'
		});

		renderAttachment({ mediaCheckState: 'safe' });

		await screen.findByText('attachments.mediaCheck.blocked');
		expect(screen.queryByRole('img')).toBeNull();
		expect(document.querySelector('a')).toBeNull();
	});

	it('withholds media when the scanner could not judge it', async () => {
		downloadScannedEncryptedMedia.mockResolvedValue({
			verdict: 'error',
			reason: 'scanner-unreachable: network down'
		});

		renderAttachment({ mediaCheckState: 'safe' });

		await screen.findByText('attachments.mediaCheck.error');
		expect(screen.queryByRole('img')).toBeNull();
		expect(document.querySelector('a')).toBeNull();
	});

	it('a scanner verdict overrides a "safe" claim from event metadata', async () => {
		downloadScannedEncryptedMedia.mockResolvedValue({
			verdict: 'blocked',
			reason: 'MCS_MEDIA_NOT_CLEAN'
		});

		renderAttachment({ mediaCheckState: 'safe' });

		await screen.findByText('attachments.mediaCheck.blocked');
	});

	it('does not fetch anything while an image is still waiting to be revealed', async () => {
		renderAttachment({ mediaCheckState: 'unchecked' });

		await screen.findByText('attachments.mediaCheck.unchecked');
		expect(downloadScannedEncryptedMedia).not.toHaveBeenCalled();
	});

	it('leaves the unlock flow untouched where no scanner is deployed', async () => {
		isMediaContentScannerEnabled.mockReturnValue(false);

		renderAttachment({ mediaCheckState: 'safe' });

		await screen.findByRole('button', {
			name: /^attachments\.gate\.decrypt: .*e2ee\.attachment\.encrypted$/
		});
		expect(screen.getByText('attachments.gate.decrypt')).toBeTruthy();
		expect(downloadScannedEncryptedMedia).not.toHaveBeenCalled();
	});
});
