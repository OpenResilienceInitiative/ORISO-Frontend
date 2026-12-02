/**
 * Hover/focus/pressed contrast for Storybook play functions.
 *
 * A pointer cannot hold `:hover` in the Storybook test run, and axe only
 * sees the resting state, so the hover regression of dev v2.0.18 (white
 * label on the light dark-scheme hover fill, 1.4:1) passed every gate.
 * `forceState` copies each stylesheet rule that uses the pseudo-class into
 * a rule on a marker class, so the state is painted without a pointer;
 * `inkContrast` then reads the label against the fill it really sits on.
 */
import { wcagContrast } from '../src/utils/theme/wcagContrast';

export type PseudoState = 'hover' | 'focus-visible' | 'active';

const markerClass = (state: PseudoState) => `sb-force-${state}`;
const SHEET_ID = 'sb-force-pseudo-states';

const rewrite = (text: string, state: PseudoState): string | null => {
	const pseudo = new RegExp(`:${state}(?![\\w-])`, 'g');
	return pseudo.test(text)
		? text.replace(pseudo, `.${markerClass(state)}`)
		: null;
};

const collect = (rules: CSSRuleList, state: PseudoState, out: string[]) => {
	for (const rule of Array.from(rules)) {
		if (rule instanceof CSSStyleRule) {
			const selector = rewrite(rule.selectorText, state);
			if (selector) out.push(`${selector} { ${rule.style.cssText} }`);
			if (rule.cssRules?.length) {
				// Nested rules (native CSS nesting) keep their parent selector.
				const nested: string[] = [];
				collect(rule.cssRules, state, nested);
				nested.forEach((n) =>
					out.push(`${rule.selectorText} { ${n} }`)
				);
			}
		} else if (rule instanceof CSSMediaRule) {
			if (!window.matchMedia(rule.conditionText).matches) continue;
			collect(rule.cssRules, state, out);
		} else if ('cssRules' in rule && (rule as CSSGroupingRule).cssRules) {
			collect((rule as CSSGroupingRule).cssRules, state, out);
		}
	}
};

/** Paints `state` on `element` without a pointer. Returns the undo. */
export const forceState = (
	element: Element,
	state: PseudoState
): (() => void) => {
	// Rebuilt on every call: a story's own stylesheets load with its module.
	document.getElementById(SHEET_ID)?.remove();
	const rules: string[] = [
		// The buttons ease into their hover colours; read the end state.
		'*, *::before, *::after { transition: none !important; }'
	];
	for (const s of ['hover', 'focus-visible', 'active'] as PseudoState[]) {
		for (const styleSheet of Array.from(document.styleSheets)) {
			try {
				collect(styleSheet.cssRules, s, rules);
			} catch {
				// Cross-origin sheets (fonts) carry no state rules of ours.
			}
		}
	}
	const sheet = document.createElement('style');
	sheet.id = SHEET_ID;
	sheet.textContent = rules.join('\n');
	document.head.appendChild(sheet);
	element.classList.add(markerClass(state));
	return () => element.classList.remove(markerClass(state));
};

const toHex = (rgb: string): string | null => {
	// color-mix() computes to `color(srgb r g b [/ a])` with 0..1 channels.
	const srgb =
		/color\(srgb\s+([\d.]+)\s+([\d.]+)\s+([\d.]+)(?:\s*\/\s*([\d.]+))?/.exec(
			rgb
		);
	if (srgb) {
		if (srgb[4] !== undefined && parseFloat(srgb[4]) < 0.5) return null;
		return `#${[srgb[1], srgb[2], srgb[3]]
			.map((c) =>
				Math.round(Number(c) * 255)
					.toString(16)
					.padStart(2, '0')
			)
			.join('')}`;
	}
	const m =
		/rgba?\(\s*([\d.]+)[,\s]+([\d.]+)[,\s]+([\d.]+)(?:[,\s/]+([\d.]+%?))?/.exec(
			rgb
		);
	if (!m) return null;
	const alpha =
		m[4] === undefined
			? 1
			: parseFloat(m[4]) / (m[4].endsWith('%') ? 100 : 1);
	if (alpha < 0.5) return null;
	return `#${[m[1], m[2], m[3]]
		.map((c) => Math.round(Number(c)).toString(16).padStart(2, '0'))
		.join('')}`;
};

/** The first opaque background behind `element`, itself included. */
const fillBehind = (element: Element): string => {
	for (let node: Element | null = element; node; node = node.parentElement) {
		const hex = toHex(getComputedStyle(node).backgroundColor);
		if (hex) return hex;
	}
	return '#ffffff';
};

export interface InkReading {
	ink: string;
	fill: string;
	ratio: number;
}

/** Label colour (or the icon's fill) against the fill it sits on. */
export const inkContrast = (element: Element): InkReading => {
	const style = getComputedStyle(element);
	const svg = element.querySelector('svg');
	const hasText = (element.textContent ?? '').trim().length > 0;
	const inkSource =
		!hasText && svg
			? getComputedStyle(svg).fill || style.color
			: style.color;
	const ink = toHex(inkSource) ?? toHex(style.color) ?? '#000000';
	const fill = fillBehind(element);
	return { ink, fill, ratio: wcagContrast(ink, fill) };
};
