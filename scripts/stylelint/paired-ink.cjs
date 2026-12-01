const stylelint = require('stylelint');
const { usedVars } = require('./brand-text-contrast.cjs');

/**
 * Every Material fill has exactly one ink made for it: --m3-primary goes
 * with --m3-on-primary, --m3-error-container with --m3-on-error-container.
 * Mixing them reads fine for the default red brand and breaks for others:
 * on-primary for a yellow Träger is near-black, so on a grey secondary fill
 * ("Gast wählt") or a magenta error fill ("Auflegen") the label vanishes.
 * This rule pairs the background and the text colour of one rule.
 */
const ruleName = 'oriso/paired-ink';
const messages = stylelint.utils.ruleMessages(ruleName, {
	rejected: (ink, fill) =>
		`"${ink}" is not the ink for the fill "${fill}". Use var(--m3-on-${fill.slice(
			'--m3-'.length
		)}) so the label stays legible for every Träger colour.`
});

const FILL =
	/^--m3-((?:primary|secondary|tertiary|error)(?:-container|-fixed|-fixed-dim)?|surface[\w-]*|background|inverse-surface)$/;
const INK = /^--m3-on-([\w-]+)$/;

/** Inks a fill may carry: its own on-token, and the surface family shares on-surface(-variant). */
const pairs = (fill, ink) => {
	const fillRole = fill.replace(/-fixed-dim$/, '-fixed');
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

const rule =
	(enabled, options = {}) =>
	(root, result) => {
		if (!enabled) return;
		const file = (root.source && root.source.input.file) || '';
		if ((options.ignoreFiles || []).some((part) => file.includes(part)))
			return;
		const vars = scssVariables(root);
		root.walkRules((node) => {
			let fill = null;
			let inkDecl = null;
			let ink = null;
			node.each((decl) => {
				if (decl.type !== 'decl') return;
				const names = usedVars(resolve(decl.value, vars));
				if (/^background(?:-color)?$/i.test(decl.prop)) {
					// A tint or gradient over a surface has no single fill to pair with.
					if (/color-mix\(|gradient\(/i.test(decl.value)) return;
					const found = names.map((n) => FILL.exec(n)).find(Boolean);
					if (found) fill = found[1];
				} else if (/^color$/i.test(decl.prop)) {
					const found = names.map((n) => INK.exec(n)).find(Boolean);
					if (found) {
						ink = found[1];
						inkDecl = decl;
					}
				}
			});
			if (!fill || !ink || pairs(fill, ink)) return;
			stylelint.utils.report({
				ruleName,
				result,
				node: inkDecl,
				message: messages.rejected(`--m3-on-${ink}`, `--m3-${fill}`)
			});
		});
	};

rule.ruleName = ruleName;
rule.messages = messages;
module.exports = stylelint.createPlugin(ruleName, rule);
