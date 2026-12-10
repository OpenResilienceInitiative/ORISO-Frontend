import * as React from 'react';
import { useEffect, useMemo, useReducer, useState } from 'react';
import { useTranslation } from 'react-i18next';
import {
	ImageViewer,
	ImageViewerItem,
	IMAGE_VIEWER_UNAVAILABLE_KEY
} from './ImageViewer';
import { collectImageGallery, withUnavailableItems } from './imageGallery';

interface LauncherState {
	items: ImageViewerItem[];
	index: number;
	trigger: HTMLElement;
}

/**
 * Opens the image viewer from a preview button, with the images of the same
 * timeline, and keeps it fail-closed while it is open: when a gallery image
 * leaves the timeline or changes its source (message unmounted, media
 * withheld), the viewer shows it as unavailable at once, not only on the next
 * step. Render `viewer` next to the preview that opens it.
 */
export const useImageViewerLauncher = () => {
	const { t: translate } = useTranslation();
	const [state, setState] = useState<LauncherState | null>(null);
	const [revision, recheck] = useReducer((count: number) => count + 1, 0);
	const isOpen = Boolean(state);

	useEffect(() => {
		if (!isOpen || typeof MutationObserver === 'undefined')
			return undefined;
		const observer = new MutationObserver(recheck);
		observer.observe(document.body, {
			subtree: true,
			childList: true,
			attributes: true,
			attributeFilter: ['data-image-viewer-src', 'data-image-viewer-id']
		});
		return () => observer.disconnect();
	}, [isOpen]);

	const items = useMemo(
		() =>
			state
				? withUnavailableItems(
						state.items,
						translate(IMAGE_VIEWER_UNAVAILABLE_KEY)
					)
				: [],
		// `revision` re-reads the timeline after it changed.
		// eslint-disable-next-line react-hooks/exhaustive-deps
		[state, revision, translate]
	);

	const open = (trigger: HTMLElement, fallback: ImageViewerItem) => {
		const gallery = collectImageGallery(trigger);
		setState(
			gallery.items.length > 0
				? { ...gallery, trigger }
				: { items: [fallback], index: 0, trigger }
		);
	};

	const viewer = state && (
		<ImageViewer
			open
			items={items}
			index={state.index}
			onIndexChange={(index) =>
				setState((current) => current && { ...current, index })
			}
			onClose={() => setState(null)}
			returnFocusTo={state.trigger}
		/>
	);

	return { open, viewer };
};
