import createCache, { type StylisPlugin } from '@emotion/cache';
import { DECLARATION, prefixer, type Element } from 'stylis';

// Emotion half of config/fontPxToRem.js (read that file for the why): MUI
// components, `sx` and `styled` produce px font sizes that never pass through
// PostCSS, so they are rewritten here before Emotion inserts them. Keep the
// rule identical to the PostCSS plugin; fontPxToRem.test.ts compares both.

const ROOT_PX = 16;
const TEXT_PROPERTY =
	/^(?:font|font-size|line-height|letter-spacing|--[\w-]*(?:font-size|line-height|text-size|letter-spacing)[\w-]*)$/i;
const PX_VALUE = /(^|[\s,(/*+-])(-?\d*\.?\d+)px\b/g;

export const isTextProperty = (prop: string) => TEXT_PROPERTY.test(prop.trim());

const pxToRem = (value: string) =>
	value.replace(PX_VALUE, (_match, before: string, number: string) => {
		const px = Number(number);
		if (px === 0) return `${before}0`;
		const rem = Math.round((px / ROOT_PX) * 10000) / 10000;
		return `${before}${rem}rem`;
	});

type Sibling = [prop: string, value: string];

// Fixed boxes that hold text grow with it, so a 24 px button or a 16 px count
// badge does not cut or overlap its now larger label. Only small boxes
// (≤ 48 px) and only in two shapes: a height in a rule that sizes text and
// sets no px width (a chip, button or input: its width already follows the
// content), and a square (width = height in one rule: an initials avatar, an
// icon slot). A fixed height next to no text may belong to a circle whose
// width sits in another rule; growing it alone would draw an oval. Small
// min-/max- bounds (touch targets, caps) always grow. Widths of panels
// and columns stay px, so the layout keeps its columns and nothing scrolls
// sideways (WCAG 1.4.10).
const BOX_LIMIT_PX = 48;
const HEIGHT_PROPERTY = /^(?:min-|max-)?(?:height|block-size)$/i;
const WIDTH_PROPERTY = /^(?:min-|max-)?(?:width|inline-size)$/i;
const SINGLE_PX = /^(\d*\.?\d+)px(\s*!important)?$/i;

const singlePx = (value: string): number | null => {
	const match = SINGLE_PX.exec(value.trim());
	return match ? Number(match[1]) : null;
};

const pxOf = (siblings: Sibling[], property: RegExp) =>
	siblings
		.filter(([prop]) => property.test(prop.trim()))
		.map(([, value]) => singlePx(value))
		.filter((px): px is number => px !== null);

const scalesWithText = (prop: string, value: string, siblings: Sibling[]) => {
	const px = singlePx(value);
	if (px === null || px <= 1 || px > BOX_LIMIT_PX) return false;
	const isHeight = HEIGHT_PROPERTY.test(prop.trim());
	const isWidth = WIDTH_PROPERTY.test(prop.trim());
	if (!isHeight && !isWidth) return false;
	// A min-/max- bound is a touch target or a cap, never a drawn shape.
	if (/^(?:min|max)-/i.test(prop.trim())) return true;
	const widths = pxOf(siblings, WIDTH_PROPERTY);
	const heights = pxOf(siblings, HEIGHT_PROPERTY);
	if (isHeight)
		return (
			widths.includes(px) ||
			(widths.length === 0 &&
				siblings.some(([sibling]) => isTextProperty(sibling)))
		);
	return heights.includes(px);
};

export const convertDeclaration = (
	prop: string,
	value: string,
	siblings: Sibling[] = []
) => {
	if (!value.includes('px')) return value;
	if (isTextProperty(prop)) return pxToRem(value);
	return scalesWithText(prop, value, siblings) ? pxToRem(value) : value;
};

// Each rule's declarations as written, read once before any is rewritten.
const snapshots = new WeakMap<Element, Sibling[]>();
const siblingsOf = (parent: Element | null): Sibling[] => {
	if (!parent || !Array.isArray(parent.children)) return [];
	let siblings = snapshots.get(parent);
	if (!siblings) {
		siblings = parent.children
			.filter(
				(node) =>
					node.type === DECLARATION && typeof node.props === 'string'
			)
			.map(
				(node): Sibling => [node.props as string, String(node.children)]
			);
		snapshots.set(parent, siblings);
	}
	return siblings;
};

// A stylis middleware: runs on every declaration before the prefixer.
export const fontPxToRemStylis = (element: Element) => {
	if (element.type !== DECLARATION || typeof element.props !== 'string')
		return;
	const value = element.children;
	if (typeof value !== 'string') return;
	const siblings = siblingsOf(element.parent);
	const next = convertDeclaration(element.props, value, siblings);
	if (next === value) return;
	element.children = next;
	// The prefixer and serializer read `value` ("prop:value;").
	element.value = `${element.props}:${next};`;
};

// One cache for the app (and Storybook). Its own key, not Emotion's default
// `css`: a component rendered outside this provider would otherwise insert
// the px version of the same class name and win the cascade.
export const createTextScaleCache = () =>
	createCache({
		key: 'oriso',
		// stylis' own element type is wider than Emotion's; same runtime shape.
		stylisPlugins: [
			fontPxToRemStylis,
			prefixer
		] as unknown as StylisPlugin[]
	});

let sharedCache: ReturnType<typeof createCache> | undefined;
export const getTextScaleCache = () => (sharedCache ??= createTextScaleCache());
