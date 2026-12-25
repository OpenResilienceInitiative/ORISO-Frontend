import type { ImageViewerItem } from './ImageViewer';

/**
 * The timelines a chat renders its messages in: the main chat of every chat
 * type (mail counselling, live chat, group chat) and the side panels, such as
 * the supervision side room. The same selector drives the composer's
 * scroll-to-newest.
 */
export const IMAGE_GALLERY_SCOPE = '.sidePanel__timeline, .session__content';

/**
 * One image as the viewer shows it. The source is the id: two images of one
 * message share their message's file id, never their source. The preview
 * source is the card's download target as well.
 */
export const galleryItem = ({
	src,
	title,
	fileName
}: Pick<ImageViewerItem, 'src' | 'title' | 'fileName'>): ImageViewerItem => ({
	id: src,
	src,
	title,
	fileName,
	downloadHref: src
});

/** Attributes an image preview button carries so the gallery can find it. */
export const imageGalleryAttributes = (item: ImageViewerItem) => ({
	'data-image-viewer-id': item.id,
	'data-image-viewer-src': item.src,
	'data-image-viewer-title': item.title,
	'data-image-viewer-file-name': item.fileName
});

/** The images that can be stepped through, and where the viewer starts. */
export interface ImageGallery {
	items: ImageViewerItem[];
	index: number;
}

/**
 * The images of the conversation the trigger sits in, in reading order, and
 * the trigger's place among them.
 *
 * Read from the rendered previews rather than from message data: only an
 * image that already shows its preview has a source the viewer may borrow.
 * An encrypted image that has not been decrypted yet, or one the media check
 * still withholds, has none and is simply not part of the walk.
 */
export const collectImageGallery = (trigger: HTMLElement): ImageGallery => {
	// Outside a known timeline only the opened image itself: never gather
	// pictures from other conversations that happen to be on screen.
	const scope = trigger.closest<HTMLElement>(IMAGE_GALLERY_SCOPE);
	const previews = scope
		? Array.from(
				scope.querySelectorAll<HTMLElement>('[data-image-viewer-src]')
			)
		: [trigger];
	const items = previews.map((preview) =>
		galleryItem({
			src: preview.dataset.imageViewerSrc ?? '',
			title: preview.dataset.imageViewerTitle ?? '',
			fileName: preview.dataset.imageViewerFileName ?? ''
		})
	);
	return { items, index: Math.max(0, previews.indexOf(trigger)) };
};

/**
 * Whether a gallery item still shows in its timeline with the same source.
 * Checked before stepping to it: the message may have unmounted (and released
 * its object URL) or its media may since have been withheld.
 */
export const isGalleryItemCurrent = (
	item: ImageViewerItem,
	document: Document = window.document
) =>
	Array.from(
		document.querySelectorAll<HTMLElement>('[data-image-viewer-id]')
	).some(
		(preview) =>
			preview.dataset.imageViewerId === item.id &&
			preview.dataset.imageViewerSrc === item.src
	);

/**
 * Fail closed: every item that no longer shows in its timeline with the same
 * source (message unmounted, media withheld since) is shown as unavailable.
 */
export const withUnavailableItems = (
	items: ImageViewerItem[],
	label: string
): ImageViewerItem[] =>
	items.map((item) =>
		item.withheld || isGalleryItemCurrent(item)
			? item
			: { ...item, withheld: { label } }
	);
