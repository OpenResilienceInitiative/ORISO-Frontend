import type { ImageViewerItem } from './ImageViewer';

/**
 * The timelines a chat renders its messages in: the main chat of every chat
 * type (mail counselling, live chat, group chat) and the side panels, such as
 * the supervision side room. The same selector drives the composer's
 * scroll-to-newest.
 */
export const IMAGE_GALLERY_SCOPE = '.sidePanel__timeline, .session__content';

/** Attributes an image preview button carries so the gallery can find it. */
export const imageGalleryAttributes = (item: ImageViewerItem) => ({
	'data-image-viewer-id': item.id,
	'data-image-viewer-src': item.src,
	'data-image-viewer-title': item.title,
	'data-image-viewer-file-name': item.fileName
});

/**
 * The images of the conversation the trigger sits in, in reading order, and
 * the trigger's place among them.
 *
 * Read from the rendered previews rather than from message data: only an
 * image that already shows its preview has a source the viewer may borrow.
 * An encrypted image that has not been decrypted yet, or one the media check
 * still withholds, has none and is simply not part of the walk.
 */
export const collectImageGallery = (
	trigger: HTMLElement
): { items: ImageViewerItem[]; index: number } => {
	const scope =
		trigger.closest<HTMLElement>(IMAGE_GALLERY_SCOPE) ??
		trigger.ownerDocument.body;
	const previews = Array.from(
		scope.querySelectorAll<HTMLElement>('[data-image-viewer-src]')
	);
	const items = previews.map((preview) => {
		const src = preview.dataset.imageViewerSrc ?? '';
		return {
			id: preview.dataset.imageViewerId || src,
			src,
			title: preview.dataset.imageViewerTitle ?? '',
			fileName: preview.dataset.imageViewerFileName ?? '',
			// The preview source is the card's download target as well.
			downloadHref: src
		};
	});
	return { items, index: Math.max(0, previews.indexOf(trigger)) };
};
