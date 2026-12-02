const stylelint = require('stylelint');
const { usedVars } = require('./brand-text-contrast.cjs');

/**
 * Every Material fill has exactly one ink made for it: --m3-primary goes
 * with --m3-on-primary, --m3-error-container with --m3-on-error-container.
 * Mixing them reads fine for the default red brand and breaks for others:
 * on-primary for a yellow Träger is near-black, so on a grey secondary fill
 * ("Gast wählt") or a magenta error fill ("Auflegen") the label vanishes.
 * This rule pairs the background and the text colour of one rule.
 *
 * Hover/focus/pressed states are where it broke most (FE hover regression,
 * 2026-12-01): the dark scheme's --m3-primary-hover is a light tone, so a
 * literal white label on it read 1.4:1. Therefore the rule also
 *  - knows --m3-primary-hover as a fill (ink: --m3-on-primary),
 *  - rejects a literal ink ($white, #fff, white, …) on any theme fill —
 *    theme fills flip between light and dark, a literal does not,
 *  - checks `fill` and `color` of icon children (`svg { fill }`) that have
 *    no fill of their own,
 *  - checks a state rule (`&:hover`, `&:focus`, `&[aria-pressed]`, …) that
 *    swaps the fill but keeps the resting ink of its parent rule.
 */
const ruleName = 'oriso/paired-ink';
const messages = stylelint.utils.ruleMessages(ruleName, {
	rejected: (ink, fill) =>
		`"${ink}" is not the ink for the fill "${fill}". Use var(${inkFor(
			fill
		)}) so the label stays legible for every Träger colour.`,
	literal: (ink, fill) =>
		`The literal ink "${ink}" on the theme fill "${fill}" does not follow light/dark. Use var(${inkFor(
			fill
		)}, …) so the label stays legible in every scheme.`,
	inherited: (ink, fill, state) =>
		`"${state}" paints the fill "${fill}" but keeps the resting ink "${ink}". Set color (and svg fill) to var(${inkFor(
			fill
		)}) in the same state rule.`
});

/** The ink token made for a fill token name. */
function inkFor(fill) {
	const role = fill
		.slice('--m3-'.length)
		.replace(/-hover$/, '')
		.replace(/-fixed-dim$/, '-fixed');
	if (role.startsWith('surface') || role === 'background')
		return '--m3-on-surface';
	if (role.endsWith('-fixed')) return `--m3-on-${role}-variant`;
	return `--m3-on-${role}`;
}

const FILL =
	/^--m3-((?:primary|secondary|tertiary|error)(?:-container|-fixed|-fixed-dim)?|primary-hover|surface[\w-]*|background|inverse-surface)$/;
const INK = /^--m3-on-([\w-]+)$/;

/** Inks a fill may carry: its own on-token, and the surface family shares on-surface(-variant). */
const pairs = (fill, ink) => {
	const fillRole = fill
		.replace(/-fixed-dim$/, '-fixed')
		.replace(/^primary-hover$/, 'primary');
	if (ink === fillRole) return true;
	if (fillRole.startsWith('surface') || fillRole === 'background')
		return (
			ink === 'surface' ||
			ink === 'surface-variant' ||
			ink === 'background'
		);
	if (fillRole === 'inverse-surface') return ink === 'inverse-surface';
	if (fillRole.endsWith('-fixed'))
		return ink === `${fillRole}` || ink === `${fillRole}-variant`;
	return false;
};

/** Top-level `$name: value` declarations, so `color: $sb-on-primary` resolves. */
const scssVariables = (root) => {
	const map = new Map();
	root.each((node) => {
		if (node.type === 'decl' && node.prop.startsWith('$'))
			map.set(node.prop, node.value);
	});
	return map;
};

const resolve = (value, vars) =>
	value.replace(/\$[\w-]+/g, (name) =>
		vars.has(name) ? vars.get(name) : name
	);

/** A colour written as a literal: Sass colour variable, hex, or keyword. */
const LITERAL_INK =
	/^\s*(\$(?:white|black)\b|#[0-9a-f]{3,8}\b|white\b|black\b|var\(\s*--white\b)/i;
const NEUTRAL_INK =
	/^\s*(inherit|currentcolor|transparent|unset|initial|none)\b/i;
const STATE =
	/&(?::(?:hover|focus|focus-visible|focus-within|active)|\[aria-(?:checked|pressed|selected|current|expanded)[^\]]*\])/;
const INK_PROPS = /^(color|fill)$/i;

/** The theme fill a rule paints (`primary`, `primary-hover`, …), or null. */
const fillOf = (node, vars) => {
	let fill = null;
	node.each((decl) => {
		if (decl.type !== 'decl') return;
		if (!/^background(?:-color)?$/i.test(decl.prop)) return;
		// A tint or gradient over a surface has no single fill to pair with.
		if (/color-mix\(|gradient\(/i.test(decl.value)) return;
		const names = usedVars(resolve(decl.value, vars));
		const found = names.map((n) => FILL.exec(n)).find(Boolean);
		fill = found ? found[1] : null;
	});
	return fill;
};

/** Ink declarations of a rule, plus those of icon children without a fill of their own. */
const inksOf = (node, vars, withChildren) => {
	const inks = [];
	node.each((child) => {
		if (child.type === 'decl' && INK_PROPS.test(child.prop))
			inks.push(child);
		else if (
			withChildren &&
			child.type === 'rule' &&
			/^(svg|path|i|\.[\w-]*icon[\w-]*)\b/i.test(child.selector) &&
			!fillOf(child, vars)
		)
			child.each((d) => {
				if (d.type === 'decl' && INK_PROPS.test(d.prop)) inks.push(d);
			});
	});
	return inks;
};

const rule =
	(enabled, options = {}) =>
	(root, result) => {
		if (!enabled) return;
		const file = (root.source && root.source.input.file) || '';
		if ((options.ignoreFiles || []).some((part) => file.includes(part)))
			return;
		const vars = scssVariables(root);
		const check = (decl, fill, report) => {
			const value = resolve(decl.value, vars).replace(
				/\s*!important\s*$/,
				''
			);
			if (NEUTRAL_INK.test(value)) return;
			const names = usedVars(value);
			if (names.length === 0) {
				if (LITERAL_INK.test(value))
					report(
						decl,
						messages.literal(decl.value.trim(), `--m3-${fill}`)
					);
				return;
			}
			if (/^var\(\s*--white\b/.test(value))
				return report(
					decl,
					messages.literal(decl.value.trim(), `--m3-${fill}`)
				);
			const found = names.map((n) => INK.exec(n)).find(Boolean);
			if (found && !pairs(fill, found[1]))
				report(
					decl,
					messages.rejected(`--m3-on-${found[1]}`, `--m3-${fill}`)
				);
		};
		root.walkRules((node) => {
			const fill = fillOf(node, vars);
			if (!fill) return;
			const report = (decl, message) =>
				stylelint.utils.report({
					ruleName,
					result,
					node: decl,
					message
				});
			const own = inksOf(node, vars, true);
			own.forEach((decl) => check(decl, fill, report));
			// A state rule that swaps the fill but keeps its parent's ink.
			const parent = node.parent;
			if (
				!own.some((d) => /^color$/i.test(d.prop)) &&
				STATE.test(node.selector) &&
				// A hover tint of a surface keeps the polarity: text links stay.
				!/^(surface|background)/.test(fill) &&
				parent &&
				parent.type === 'rule' &&
				fillOf(parent, vars) !== fill
			) {
				inksOf(parent, vars, false)
					.filter((d) => /^color$/i.test(d.prop))
					.forEach((decl) => {
						const value = resolve(decl.value, vars);
						if (NEUTRAL_INK.test(value)) return;
						const found = usedVars(value)
							.map((n) => INK.exec(n))
							.find(Boolean);
						if (found && pairs(fill, found[1])) return;
						report(
							node,
							messages.inherited(
								decl.value.trim(),
								`--m3-${fill}`,
								node.selector
							)
						);
					});
			}
		});
	};

rule.ruleName = ruleName;
rule.messages = messages;
module.exports = stylelint.createPlugin(ruleName, rule);
