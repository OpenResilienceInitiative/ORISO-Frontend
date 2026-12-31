/**
 * #2976: the sender's own pictures, so their chat can show them blurred
 * behind the AI image check while it runs ("the sender sees their own
 * picture blurred"). The recipient's copy is still with the scanner; this is
 * only the file the sender picked on this device.
 *
 * Memory only, keyed by the uploaded media URL, bounded, and released on
 * logout. Nothing here leaves the browser.
 */
export const OWN_UPLOAD_PREVIEW_LIMIT = 20;

const previews = new Map<string, string>();

export const rememberOwnUploadPreview = (
	contentUrl: string | undefined,
	file: Blob
): void => {
	if (
		!contentUrl ||
		!file.type?.startsWith('image/') ||
		typeof window === 'undefined' ||
		!window.URL?.createObjectURL
	) {
		return;
	}
	const previous = previews.get(contentUrl);
	if (previous) {
		window.URL.revokeObjectURL(previous);
		previews.delete(contentUrl);
	}
	previews.set(contentUrl, window.URL.createObjectURL(file));
	// A Map iterates in insertion order: the first entries are the oldest.
	for (const [oldestKey, oldestUrl] of previews) {
		if (previews.size <= OWN_UPLOAD_PREVIEW_LIMIT) {
			break;
		}
		window.URL.revokeObjectURL(oldestUrl);
		previews.delete(oldestKey);
	}
};

export const getOwnUploadPreview = (
	contentUrl: string | undefined
): string | undefined =>
	contentUrl ? previews.get(contentUrl) : undefined;

/** Releases every kept picture (logout, tests). */
export const forgetOwnUploadPreviews = (): void => {
	previews.forEach((url) => window.URL.revokeObjectURL(url));
	previews.clear();
};
