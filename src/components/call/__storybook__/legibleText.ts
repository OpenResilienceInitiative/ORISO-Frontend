/**
 * Every visible label in a story must read against what is really behind
 * it: 4.5:1, or 3:1 for large text (WCAG 1.4.3). The project-wide axe
 * colour-contrast check is off (#1338) and only static lint guards the
 * tokens, so a Träger colour that pairs a fill with the wrong ink ("Gast
 * wählt" grey on grey, "Auflegen" dark on magenta, FE#1134) slipped through.
 * This measures the rendered page instead of the stylesheet.
 */
type Rgba = [number, number, number, number];

export const parse = (value: string): Rgba | null => {
	const rgb = /rgba?\(([^)]+)\)/.exec(value);
	if (rgb) {
		const [r, g, b, a = '1'] = rgb[1].split(/[\s,/]+/).filter(Boolean);
		return [+r, +g, +b, +a];
	}
	const srgb = /color\(srgb ([^)]+)\)/.exec(value);
	if (srgb) {
		const [r, g, b, a = '1'] = srgb[1].split(/[\s/]+/).filter(Boolean);
		return [+r * 255, +g * 255, +b * 255, +a];
	}
	return null;
};

const over = (top: Rgba, under: Rgba): Rgba => {
	const topAlpha = top[3];
	const underAlpha = under[3] * (1 - topAlpha);
	const alpha = topAlpha + underAlpha;
	if (!alpha) return [0, 0, 0, 0];
	return [
		(top[0] * topAlpha + under[0] * underAlpha) / alpha,
		(top[1] * topAlpha + under[1] * underAlpha) / alpha,
		(top[2] * topAlpha + under[2] * underAlpha) / alpha,
		alpha
	];
};

/** Composite both pixels through each ancestor's background and opacity group. */
export const renderedContrast = (element: Element, ink: Rgba): number => {
	let foreground = ink;
	let background: Rgba = [0, 0, 0, 0];
	for (let node: Element | null = element; node; node = node.parentElement) {
		const style = getComputedStyle(node);
		const fill = parse(style.backgroundColor);
		if (fill?.[3]) {
			foreground = over(foreground, fill);
			background = over(background, fill);
		}
		const opacity = Number(style.opacity || '1');
		foreground[3] *= opacity;
		background[3] *= opacity;
	}
	const page: Rgba = [255, 255, 255, 1];
	return contrast(over(foreground, page), over(background, page));
};

const luminance = ([r, g, b]: Rgba) => {
	const channel = (c: number) => {
		const s = c / 255;
		return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
	};
	return 0.2126 * channel(r) + 0.7152 * channel(g) + 0.0722 * channel(b);
};

export const contrast = (a: Rgba, b: Rgba) => {
	const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
	return (hi + 0.05) / (lo + 0.05);
};

/** The opacity an element is really drawn with, through its ancestors. */
export const drawnOpacity = (element: Element) => {
	let opacity = 1;
	for (let node: Element | null = element; node; node = node.parentElement)
		opacity *= Number(getComputedStyle(node).opacity || '1');
	return opacity;
};

const isExempt = (element: Element) =>
	element.closest(':disabled, [aria-disabled="true"], [data-decorative]') ||
	drawnOpacity(element) === 0;

export interface IllegibleLabel {
	text: string;
	ratio: number;
	ink: string;
}

/** Labels under `root` that miss their contrast minimum. */
export const illegibleLabels = (root: Element): IllegibleLabel[] => {
	const found: IllegibleLabel[] = [];
	const walker = root.ownerDocument.createTreeWalker(
		root,
		NodeFilter.SHOW_TEXT
	);
	for (let text = walker.nextNode(); text; text = walker.nextNode()) {
		const label = text.textContent?.trim();
		const element = text.parentElement;
		if (!label || !element) continue;
		const rect = element.getBoundingClientRect();
		const style = getComputedStyle(element);
		if (!rect.width || !rect.height || style.visibility === 'hidden')
			continue;
		if (isExempt(element)) continue;
		const ink = parse(style.color);
		// An unknown colour format must not pass silently.
		if (!ink)
			throw new Error(`legibleText: cannot read colour "${style.color}"`);
		const ratio = renderedContrast(element, ink);
		const size = parseFloat(style.fontSize);
		const large = size >= 24 || (size >= 18.66 && +style.fontWeight >= 700);
		if (ratio < (large ? 3 : 4.5))
			found.push({
				text: label,
				ratio: +ratio.toFixed(2),
				ink: style.color
			});
	}
	return found;
};

/**
 * Material icons under `root` that miss 3:1 against what is behind them
 * (WCAG 1.4.11). Only single-colour MUI icons are measured: they paint in
 * `currentColor`, so a Träger fill used as icon ink (yellow on paper,
 * 1.7:1) shows up here. Artwork with its own colours is not an icon.
 */
export const illegibleIcons = (root: Element): IllegibleLabel[] => {
	const found: IllegibleLabel[] = [];
	for (const icon of root.querySelectorAll<SVGElement>(
		'svg.MuiSvgIcon-root'
	)) {
		const rect = icon.getBoundingClientRect();
		const style = getComputedStyle(icon);
		if (!rect.width || !rect.height || style.visibility === 'hidden')
			continue;
		if (isExempt(icon)) continue;
		const ink = parse(style.fill) ?? parse(style.color);
		if (!ink)
			throw new Error(`legibleText: cannot read colour "${style.color}"`);
		const ratio = renderedContrast(icon, ink);
		if (ratio < 3)
			found.push({
				text:
					icon.getAttribute('data-testid') ??
					icon.closest('[aria-label]')?.getAttribute('aria-label') ??
					'(icon)',
				ratio: +ratio.toFixed(2),
				ink: style.fill
			});
	}
	return found;
};

export interface FaintIcon {
	label: string;
	ratio: number;
	ink: string;
}

/**
 * Icons under `root` below 3:1 against what is behind them (WCAG 1.4.11).
 * An icon is drawn in its `currentColor`: the computed `color` of the `svg`
 * (or of a masked glyph span), measured like a label.
 */
export const faintIcons = (root: Element): FaintIcon[] => {
	const found: FaintIcon[] = [];
	const glyphs = root.querySelectorAll<Element>(
		'svg, [class*="Icon"][style*="mask"], [class*="__icon"]'
	);
	for (const glyph of glyphs) {
		const rect = glyph.getBoundingClientRect();
		const style = getComputedStyle(glyph);
		if (!rect.width || !rect.height || style.visibility === 'hidden')
			continue;
		if (isExempt(glyph) || glyph.closest('[aria-hidden="true"] svg svg'))
			continue;
		// A glyph that paints its own colours (an avatar, a flag) is no ink.
		const paint =
			glyph instanceof SVGElement
				? glyph.querySelector(
						'[fill]:not([fill="none"]):not([fill="currentColor"])'
					)
				: null;
		if (paint) continue;
		const ink = parse(style.color);
		if (!ink)
			throw new Error(`legibleText: cannot read colour "${style.color}"`);
		const ratio = renderedContrast(glyph, ink);
		if (ratio < 3)
			found.push({
				label:
					glyph.closest('[aria-label]')?.getAttribute('aria-label') ??
					glyph.getAttribute('class') ??
					glyph.tagName,
				ratio: Math.round(ratio * 100) / 100,
				ink: style.color
			});
	}
	return found;
};
