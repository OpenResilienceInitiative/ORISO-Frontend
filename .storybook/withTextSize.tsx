/**
 * Text size switcher for Storybook: the same root mechanism as Profil →
 * Anzeige → Textgröße (useTenantTheming sets `--oriso-personal-text-scale`
 * and `data-oriso-personal-text-size` on <html>; _layout.scss turns the
 * scale into the root font-size). Pick 150 % or 200 % in the toolbar, or set
 * `globals: { textSize: '200' }` on a story to pin it.
 */
import * as React from 'react';
import { useLayoutEffect } from 'react';
import type { GlobalTypes } from 'storybook/internal/types';
import { useGlobals } from 'storybook/preview-api';

export const textSizeGlobalType: GlobalTypes = {
	textSize: {
		name: 'Text size',
		description: 'Personal text size (Profil → Anzeige → Textgröße)',
		toolbar: {
			icon: 'zoom',
			items: [
				{ value: '50', title: 'Text 50 %' },
				{ value: '75', title: 'Text 75 %' },
				{ value: '100', title: 'Text 100 %' },
				{ value: '150', title: 'Text 150 %' },
				{ value: '200', title: 'Text 200 %' }
			],
			dynamicTitle: true
		}
	}
};

export const applyStoryTextSize = (size: number) => {
	const root = document.documentElement;
	if (size > 100) root.dataset.orisoPersonalTextSize = String(size);
	else delete root.dataset.orisoPersonalTextSize;
	if (size === 100) root.style.removeProperty('--oriso-personal-text-scale');
	else
		root.style.setProperty(
			'--oriso-personal-text-scale',
			String(size / 100)
		);
};

export const withTextSize = (Story: React.ComponentType) => {
	const [globals] = useGlobals();
	const size = Number(globals.textSize ?? 100) || 100;
	useLayoutEffect(() => {
		applyStoryTextSize(size);
		return () => applyStoryTextSize(100);
	}, [size]);
	return <Story />;
};
