// @vitest-environment oriso-jsdom
/**
 * W15 (Dev flow test, 1 Dec 2026): an encrypted attachment the person has
 * already decrypted asked for "Decrypt" again every time the room was
 * reopened, because the release only lived as long as the component. The
 * release is remembered per attachment for the browser session, so a reopened
 * room shows the file straight away.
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
	useTranslation: () => ({ t: (key: string) => key })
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
	useAuthenticatedMatrixMediaUrl: () => null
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

const gateButton = () =>
	screen.queryByRole('button', { name: /attachments\.gate\.decrypt/ });

describe('MessageAttachment remembers a decrypted attachment (W15)', () => {
	beforeEach(() => {
		forgetReleasedAttachments();
		fetchAuthenticatedMatrixMedia.mockReset();
		decryptMatrixAttachment.mockReset();
		fetchAuthenticatedMatrixMedia.mockResolvedValue({
			arrayBuffer: async () => new ArrayBuffer(4)
		});
		decryptMatrixAttachment.mockResolvedValue(new ArrayBuffer(4));
		window.URL.createObjectURL = vi.fn(() => 'blob:plain');
		window.URL.revokeObjectURL = vi.fn();
	});
	afterEach(() => cleanup());

	it('asks once, then shows the file again without asking after a remount', async () => {
		const first = renderAttachment();
		fireEvent.click(gateButton() as HTMLElement);
		expect(await screen.findByRole('img')).toBeTruthy();
		first.unmount();

		renderAttachment();
		expect(await screen.findByRole('img')).toBeTruthy();
		expect(gateButton()).toBeNull();
	});

	it('still asks for a different attachment', async () => {
		const first = renderAttachment();
		fireEvent.click(gateButton() as HTMLElement);
		await screen.findByRole('img');
		first.unmount();

		renderAttachment({
			...attachment,
			mxcUrl: 'mxc://hs/media-2',
			encryptedFile: { ...encryptedFile, url: 'mxc://hs/media-2' }
		});
		expect(gateButton()).not.toBeNull();
	});

	it('asks again once the session memory is cleared (logout)', async () => {
		const first = renderAttachment();
		fireEvent.click(gateButton() as HTMLElement);
		await screen.findByRole('img');
		first.unmount();

		forgetReleasedAttachments();
		renderAttachment();
		expect(gateButton()).not.toBeNull();
	});
});
