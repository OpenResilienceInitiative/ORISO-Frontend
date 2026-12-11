import { useSyncExternalStore } from 'react';

/** Written on `<html>` by `useTenantTheming` (Profil → Anzeige → Textgröße). */
export const PERSONAL_TEXT_SCALE_PROPERTY = '--oriso-personal-text-scale';

const readScale = (): number => {
	if (typeof document === 'undefined') return 1;
	const value = Number.parseFloat(
		document.documentElement.style.getPropertyValue(
			PERSONAL_TEXT_SCALE_PROPERTY
		)
	);
	return Number.isFinite(value) && value > 0 ? value : 1;
};

const subscribe = (onChange: () => void) => {
	if (typeof MutationObserver === 'undefined') return () => undefined;
	const observer = new MutationObserver(onChange);
	observer.observe(document.documentElement, {
		attributes: true,
		attributeFilter: ['style']
	});
	return () => observer.disconnect();
};

/**
 * The personal text scale (1 = 100 %). For layout in px that has to follow
 * the text size, such as the conversation list column. Text itself never
 * needs this: it is rem and follows the root font size already.
 */
export const usePersonalTextScale = (): number =>
	useSyncExternalStore(subscribe, readScale, () => 1);
