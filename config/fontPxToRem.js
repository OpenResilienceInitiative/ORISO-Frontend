'use strict';

// Personal text size (Profil → Anzeige → Textgröße) scales the root
// font-size: `html { font-size: calc(100% * var(--oriso-personal-text-scale)) }`.
// Only rem follows the root, so every px value that sizes TEXT (and the small
// boxes that hold text, see scalesWithText) is rewritten to rem at build time — in SCSS through this PostCSS plugin and in MUI/Emotion
// styles through the stylis plugin in src/utils/theme/fontPxToRem.ts (keep the
// two in step; fontPxToRem.test.ts checks they agree). Panel widths, borders,
// radii and spacing stay in px on purpose. At 100 % nothing changes: 1rem is
// 16 px, the same pixels as before.
//
// A text property is `font`, `font-size`, `line-height`, `letter-spacing`, or a
// custom property whose name says it holds one (`--message-font-size`,
// `--line-height-primary`, `--emoji-picker-text-size`).

const ROOT_PX = 16;
const TEXT_PROPERTY =
	/^(?:font|font-size|line-height|letter-spacing|--[\w-]*(?:font-size|line-height|text-size|letter-spacing)[\w-]*)$/i;
// A number directly followed by px, not part of a longer word or a url.
const PX_VALUE = /(^|[\s,(/*+-])(-?\d*\.?\d+)px\b/g;

const isTextProperty = (prop) => TEXT_PROPERTY.test(prop.trim());

const pxToRem = (value) =>
	value.replace(PX_VALUE, (match, before, number) => {
		const px = Number(number);
		if (px === 0) return `${before}0`;
		const rem = Math.round((px / ROOT_PX) * 10000) / 10000;
		return `${before}${rem}rem`;
	});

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

const singlePx = (value) => {
	const match = SINGLE_PX.exec(value.trim());
	return match ? Number(match[1]) : null;
};

const pxOf = (siblings, property) =>
	siblings
		.filter(([prop]) => property.test(prop.trim()))
		.map(([, value]) => singlePx(value))
		.filter((px) => px !== null);

const scalesWithText = (prop, value, siblings) => {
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

const convertDeclaration = (prop, value, siblings = []) => {
	if (!value.includes('px')) return value;
	if (isTextProperty(prop)) return pxToRem(value);
	return scalesWithText(prop, value, siblings) ? pxToRem(value) : value;
};

// A rule that must keep its px boxes (the text inside still scales) says so
// with a loud comment, which survives Sass' compressed output:
//   /*! text-size: fixed-box — why */
const FIXED_BOX = /text-size:\s*fixed-box/;

const postcssFontPxToRem = () => ({
	postcssPlugin: 'oriso-font-px-to-rem',
	Once(root) {
		// Read each rule's px values before any of them is rewritten.
		const snapshots = new Map();
		root.walkDecls((decl) => {
			const parent = decl.parent;
			if (snapshots.has(parent)) return;
			const nodes = parent?.nodes ?? [];
			const fixedBox = nodes.some(
				(node) => node.type === 'comment' && FIXED_BOX.test(node.text)
			);
			snapshots.set(
				parent,
				fixedBox
					? null
					: nodes
							.filter((node) => node.type === 'decl')
							.map((node) => [node.prop, node.value])
			);
		});
		root.walkDecls((decl) => {
			const siblings = snapshots.get(decl.parent);
			const next = siblings
				? convertDeclaration(decl.prop, decl.value, siblings)
				: isTextProperty(decl.prop) && decl.value.includes('px')
					? pxToRem(decl.value)
					: decl.value;
			if (next !== decl.value) decl.value = next;
		});
		root.walkComments((comment) => {
			if (FIXED_BOX.test(comment.text)) comment.remove();
		});
		// Sass' compressed output (production) starts with a byte-order mark
		// whenever the CSS holds a non-ASCII character — a loud `/*! … */`
		// comment with an em dash was enough. PostCSS writes the BOM back
		// out, and once the chunk concatenates modules it sits mid-file in
		// front of this module's first selector: `﻿.composerToolbar`
		// matched nothing on dev.oriso.org (v2.0.19), so the composer's
		// action bar lost `display: flex` and broke into two rows. The
		// bundle is served as UTF-8; a per-module BOM is never useful.
		if (root.source?.input) root.source.input.hasBOM = false;
	}
});
postcssFontPxToRem.postcss = true;

module.exports = postcssFontPxToRem;
module.exports.convertDeclaration = convertDeclaration;
module.exports.isTextProperty = isTextProperty;
