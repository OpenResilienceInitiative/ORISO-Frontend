const stylelint = require('stylelint');

/**
 * A Träger colour is a fill colour. Drawn as text, an icon or a stroke on a
 * light surface it can be unreadable: yellow #f9a825 on paper is 1.9:1,
 * text needs 4.5:1. The theme engine derives legible brand inks for that:
 * --oriso-primary-text (and -hover), --oriso-primary-container-text and
 * --oriso-primary-text-on-fixed. They equal the brand colour wherever it
 * already reads (Caritas red), so using them changes nothing for dark brands.
 */
const ruleName = 'oriso/brand-text-contrast';
const messages = stylelint.utils.ruleMessages(ruleName, {
	rejected: (token) =>
		`"${token}" is a brand fill colour and may be unreadable as text, icon or stroke. ` +
		'Use var(--oriso-primary-text) (or -container-text / -text-on-fixed); keep the fill token for backgrounds.'
});

const INK_PROPERTIES =
	/^(?:color|fill|stroke|caret-color|-webkit-text-fill-color|text-decoration-color)$/i;
// The brand fill tokens; their -fixed/-text/-outline/-hover siblings are not matched.
const FILL_TOKEN =
	/^--(?:m3-primary|m3-primary-container|skin-color-primary|primary|oriso-app-action)$/;

/** Custom properties a value actually uses: var() not nested as another var()'s fallback. */
const usedVars = (value) => {
	const names = [];
	let depth = 0;
	for (let i = 0; i < value.length; i += 1) {
		if (value.startsWith('var(', i)) {
			if (depth === 0) {
				const name = /^var\(\s*(--[\w-]+)/.exec(value.slice(i));
				if (name) names.push(name[1]);
			}
			depth += 1;
			i += 3;
		} else if (value[i] === '(' && depth > 0) {
			depth += 1;
		} else if (value[i] === ')' && depth > 0) {
			depth -= 1;
		}
	}
	return names;
};

const rule =
	(enabled, options = {}) =>
	(root, result) => {
		if (!enabled) return;
		const file = (root.source && root.source.input.file) || '';
		const ignored = (options.ignoreFiles || []).some((part) =>
			file.includes(part)
		);
		if (ignored) return;
		root.walkDecls((decl) => {
			if (!INK_PROPERTIES.test(decl.prop)) return;
			const token = usedVars(decl.value).find((name) =>
				FILL_TOKEN.test(name)
			);
			if (!token) return;
			stylelint.utils.report({
				ruleName,
				result,
				node: decl,
				message: messages.rejected(token)
			});
		});
	};

rule.ruleName = ruleName;
rule.messages = messages;
module.exports = stylelint.createPlugin(ruleName, rule);
module.exports.usedVars = usedVars;
