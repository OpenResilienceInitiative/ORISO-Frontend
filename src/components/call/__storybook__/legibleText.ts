/**
 * Every visible label in a story must read against what is really behind
 * it: 4.5:1, or 3:1 for large text (WCAG 1.4.3). The project-wide axe
 * colour-contrast check is off (#1338) and only static lint guards the
 * tokens, so a Träger colour that pairs a fill with the wrong ink ("Gast
 * wählt" grey on grey, "Auflegen" dark on magenta, FE#1134) slipped through.
 * This measures the rendered page instead of the stylesheet.
 */
type Rgba = [number, number, number, number];

const parse = (value: string): Rgba | null => {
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
	const a = top[3];
	return [
		top[0] * a + under[0] * (1 - a),
		top[1] * a + under[1] * (1 - a),
		top[2] * a + under[2] * (1 - a),
		1
	];
};

/** The page colour behind an element: its background layers, composited. */
const backdrop = (element: Element): Rgba => {
	const layers: Rgba[] = [];
	for (let node: Element | null = element; node; node = node.parentElement) {
		const fill = parse(getComputedStyle(node).backgroundColor);
		if (fill && fill[3] > 0) {
			layers.push(fill);
			if (fill[3] >= 1) break;
		}
	}
	return layers.reduceRight<Rgba>(
		(under, layer) => over(layer, under),
		[255, 255, 255, 1]
	);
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
		opacity *= +getComputedStyle(node).opacity;
	return opacity;
};

/** Faded on purpose (disabled controls, decoration); WCAG exempts them. */
const faded = (element: Element) => drawnOpacity(element) < 0.6;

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
		if (faded(element)) continue;
		const ink = parse(style.color);
		// An unknown colour format must not pass silently.
		if (!ink)
			throw new Error(`legibleText: cannot read colour "${style.color}"`);
		const back = backdrop(element);
		const ratio = contrast(over(ink, back), back);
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
		if (faded(icon)) continue;
		// A backdrop silhouette (the camera placeholder figure) is decoration,
		// not an icon anyone has to read: WCAG 1.4.11 exempts it. Such
		// graphics opt out with `data-decorative`.
		if (icon.closest('[data-decorative]')) continue;
		const ink = parse(style.fill) ?? parse(style.color);
		if (!ink)
			throw new Error(`legibleText: cannot read colour "${style.color}"`);
		const back = backdrop(icon);
		const ratio = contrast(over(ink, back), back);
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
