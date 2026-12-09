// @vitest-environment oriso-jsdom
/**
 * Image attachments open full screen (Frank, Dec 2026: there was no way to
 * see a sent picture larger than its preview). Covers the plain and the
 * end-to-end encrypted card, whose preview is a decrypted object URL.
 */
import * as React from 'react';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import {
	afterEach,
	beforeEach,
	describe,
	expect,
	it,
	vi
} from 'vite-plus/test';

import { MessageAttachment } from './MessageAttachment';
import { forgetReleasedAttachments } from './releasedAttachments';
import type { ChatAttachment } from './chatAttachmentTypes';
import { NotificationsContext } from '../../globalState';

const fetchAuthenticatedMatrixMedia = vi.fn();
const decryptMatrixAttachment = vi.fn();

vi.mock('react-i18next', () => ({
	useTranslation: () => ({
		t: (key: string, options?: Record<string, unknown>) =>
			options?.name ? `${key}:${options.name}` : key
	})
}));
vi.mock('../../resources/scripts/endpoints', () => ({
	apiUrl: 'https://api.test'
}));
vi.mock('../../services/mediaContentScanner', () => ({
	isMediaContentScannerEnabled: () => false,
	isMediaImageCheckEnabled: () => false,
	downloadScannedEncryptedMedia: vi.fn()
}));
vi.mock('../../utils/matrixAuthenticatedMedia', () => ({
	fetchAuthenticatedMatrixMedia: (uri: string) =>
		fetchAuthenticatedMatrixMedia(uri),
	useAuthenticatedMatrixMediaUrl: (mxcUrl?: string | null) =>
		mxcUrl ? 'blob:authenticated' : null
}));
vi.mock('../../utils/matrixEncryptedAttachment', () => ({
	decryptMatrixAttachment: (data: ArrayBuffer, file: unknown) =>
		decryptMatrixAttachment(data, file)
}));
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

const attachment: ChatAttachment = {
	title: 'photo.png',
	downloadUrl: '',
	mxcUrl: 'mxc://hs/media-1',
	type: 'image',
	mediaType: 'image/png',
	size: 12,
	encryptedFile
};

const imageFile = { name: 'photo.png', type: 'image/png' } as never;

const renderAttachment = (item: ChatAttachment = attachment) =>
	render(
		<NotificationsContext.Provider
			value={{ addNotification: vi.fn() } as never}
		>
			<MessageAttachment
				attachment={item}
				file={imageFile}
				hasRenderedMessage
				isOwnMessage
				rid="room-1"
			/>
		</NotificationsContext.Provider>
	);

const plainAttachment: ChatAttachment = {
	...attachment,
	encryptedFile: undefined
};

const openPreview = async () =>
	fireEvent.click(
		await screen.findByRole('button', {
			name: 'attachments.viewer.open:photo.png'
		})
	);

describe('MessageAttachment opens images full screen', () => {
	beforeEach(() => {
		forgetReleasedAttachments();
		fetchAuthenticatedMatrixMedia.mockResolvedValue({
			arrayBuffer: async () => new ArrayBuffer(4)
		});
		decryptMatrixAttachment.mockResolvedValue(new ArrayBuffer(4));
		window.URL.createObjectURL = vi.fn(() => 'blob:decrypted');
		window.URL.revokeObjectURL = vi.fn();
	});
	afterEach(() => cleanup());

	it('opens a plain image and keeps the info row as the download link', async () => {
		renderAttachment(plainAttachment);
		const download = screen.getByRole('link', {
			name: 'attachments.download.aria:photo.png'
		});
		expect(download.getAttribute('href')).toBe('blob:authenticated');
		// The picture is no longer inside the download link.
		expect(download.querySelector('img')).toBeNull();

		await openPreview();
		const dialog = screen.getByRole('dialog', { name: 'photo.png' });
		expect(dialog.querySelector('img')?.getAttribute('src')).toBe(
			'blob:authenticated'
		);
	});

	it('opens a decrypted image and leaves its object URL to the attachment', async () => {
		const { unmount } = renderAttachment();
		fireEvent.click(
			screen.getByRole('button', { name: /attachments\.gate\.decrypt/ })
		);
		await openPreview();
		expect(
			screen.getByRole('dialog').querySelector('img')?.getAttribute('src')
		).toBe('blob:decrypted');

		// Closing must not revoke it: the inline preview still shows it.
		fireEvent.click(
			screen.getByRole('button', { name: 'attachments.viewer.close' })
		);
		expect(screen.queryByRole('dialog')).toBeNull();
		expect(window.URL.revokeObjectURL).not.toHaveBeenCalled();
		expect(screen.getByRole('img').getAttribute('src')).toBe(
			'blob:decrypted'
		);

		// The attachment releases it when it goes away.
		unmount();
		expect(window.URL.revokeObjectURL).toHaveBeenCalledWith(
			'blob:decrypted'
		);
	});

	it('offers no full screen while an encrypted image is still locked', () => {
		renderAttachment();
		expect(
			screen.queryByRole('button', {
				name: 'attachments.viewer.open:photo.png'
			})
		).toBeNull();
	});
});
