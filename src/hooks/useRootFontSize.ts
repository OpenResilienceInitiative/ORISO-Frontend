import { useEffect, useState } from 'react';

/** The browser's root font size in CSS px; 16 where it cannot be read. */
export const readRootFontSize = (): number => {
	if (typeof document === 'undefined') return 16;
	const size = Number.parseFloat(
		window.getComputedStyle(document.documentElement).fontSize
	);
	return Number.isFinite(size) && size > 0 ? size : 16;
};

/**
 * The root font size, kept in sync at runtime. Profil → Anzeige →
 * Textgröße changes it without resizing anything measured in px (the
 * composer's buttons, its one-row field), so layout that depends on the
 * text size — the one-row decision, auto-grow — cannot rely on a
 * ResizeObserver to notice and re-measures when this value changes.
 * The text size lives on <html> (`--oriso-personal-text-scale` in its
 * style, `data-oriso-personal-text-size`, useTenantTheming.ts); the
 * style attribute also changes for unrelated properties, so a change
 * only re-renders when the size itself moved.
 */
export const useRootFontSize = (): number => {
	const [size, setSize] = useState(readRootFontSize);

	useEffect(() => {
		if (
			typeof document === 'undefined' ||
			typeof MutationObserver === 'undefined'
		) {
			return;
		}
		const update = () => {
			const next = readRootFontSize();
			setSize((previous) => (previous === next ? previous : next));
		};
		update();
		const observer = new MutationObserver(update);
		observer.observe(document.documentElement, {
			attributes: true,
			attributeFilter: ['style', 'class', 'data-oriso-personal-text-size']
		});
		return () => observer.disconnect();
	}, []);

	return size;
};
