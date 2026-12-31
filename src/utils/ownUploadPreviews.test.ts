// @vitest-environment oriso-jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vite-plus/test';
import {
	forgetOwnUploadPreviews,
	getOwnUploadPreview,
	OWN_UPLOAD_PREVIEW_LIMIT,
	rememberOwnUploadPreview
} from './ownUploadPreviews';

describe('own upload previews (#2976)', () => {
	let counter = 0;
	beforeEach(() => {
		counter = 0;
		window.URL.revokeObjectURL = vi.fn();
		window.URL.createObjectURL = vi.fn(() => `blob:own-${++counter}`);
	});
	afterEach(() => forgetOwnUploadPreviews());

	it('keeps the sender’s own picture by its media URL, in memory only', () => {
		rememberOwnUploadPreview(
			'mxc://hs/a',
			new Blob(['x'], { type: 'image/png' })
		);

		expect(getOwnUploadPreview('mxc://hs/a')).toBe('blob:own-1');
		expect(getOwnUploadPreview('mxc://hs/b')).toBeUndefined();
		expect(getOwnUploadPreview(undefined)).toBeUndefined();
	});

	it('keeps pictures only', () => {
		rememberOwnUploadPreview(
			'mxc://hs/a',
			new Blob(['x'], { type: 'application/pdf' })
		);

		expect(getOwnUploadPreview('mxc://hs/a')).toBeUndefined();
		expect(window.URL.createObjectURL).not.toHaveBeenCalled();
	});

	it('releases the oldest picture beyond the limit and all on forget', () => {
		for (let i = 0; i <= OWN_UPLOAD_PREVIEW_LIMIT; i++) {
			rememberOwnUploadPreview(
				`mxc://hs/${i}`,
				new Blob(['x'], { type: 'image/png' })
			);
		}

		expect(getOwnUploadPreview('mxc://hs/0')).toBeUndefined();
		expect(window.URL.revokeObjectURL).toHaveBeenCalledWith('blob:own-1');

		forgetOwnUploadPreviews();
		expect(getOwnUploadPreview('mxc://hs/1')).toBeUndefined();
		expect(window.URL.revokeObjectURL).toHaveBeenCalledTimes(
			OWN_UPLOAD_PREVIEW_LIMIT + 1
		);
	});
});
