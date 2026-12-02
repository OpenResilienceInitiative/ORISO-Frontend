// @vitest-environment oriso-jsdom
import { afterEach, expect, it, vi } from 'vite-plus/test';
import { illegibleIcons, illegibleLabels } from './legibleText';

const measure = (content: string, fill = '#fff') => {
	const root = document.createElement('div');
	root.style.backgroundColor = fill;
	root.innerHTML = content;
	for (const element of root.querySelectorAll('*')) {
		vi.spyOn(element, 'getBoundingClientRect').mockReturnValue(
			new DOMRect(0, 0, 20, 20)
		);
	}
	document.body.append(root);
	return { labels: illegibleLabels(root), icons: illegibleIcons(root) };
};

afterEach(() => {
	document.body.replaceChildren();
});

it('measures translucent enabled labels and icons, even below 60% opacity', () => {
	const { labels, icons } = measure(`
		<span style="color:#767676; opacity:.8">Label</span>
		<span style="color:#000; opacity:.35">Faint label</span>
		<svg class="MuiSvgIcon-root" style="fill:currentColor; color:#949494; opacity:.8" data-testid="icon"></svg>
		<svg class="MuiSvgIcon-root" style="fill:currentColor; color:#000; opacity:.35" data-testid="faint icon"></svg>
		<span style="color:#767676">Opaque label</span>
		<svg class="MuiSvgIcon-root" style="fill:currentColor; color:#949494"></svg>
	`);
	expect(labels.map(({ text }) => text)).toEqual(['Label', 'Faint label']);
	expect(icons.map(({ text }) => text)).toEqual(['icon', 'faint icon']);
});

it('composites a faded ancestor’s background with its text before drawing the group', () => {
	const { labels } = measure(
		'<div style="background-color:#fff; opacity:.5"><span style="color:#000">Label</span></div>',
		'#000'
	);
	expect(labels).toEqual([]);
});

it('exempts disabled controls, decorative content and fully transparent content', () => {
	const { labels, icons } = measure(`
		<button disabled style="color:#fff">Disabled label</button>
		<div aria-disabled="true"><svg class="MuiSvgIcon-root" style="fill:#fff"></svg></div>
		<div data-decorative style="color:#fff">Decoration<svg class="MuiSvgIcon-root" style="fill:#fff"></svg></div>
		<div style="color:#fff; opacity:0">Hidden label</div>
	`);
	expect(labels).toEqual([]);
	expect(icons).toEqual([]);
});
