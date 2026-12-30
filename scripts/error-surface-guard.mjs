// Error surfaces ratchet (Frank, 9 Dec 2026, after #2322).
//
// A failed action is reported in exactly one way: the app's error pop-up,
// `errorSnackbarEntry` on `appSnackbarStack` (M3 snackbar, tone "error",
// outline glyph, stays until dismissed). Storybook: "Design principles/Error
// messages". These patterns are the older or ad-hoc error designs. Existing
// uses are counted in error-surface-baseline.json; the count per file may only
// go down. A new use fails `npm run lint:scripts`.
//
//   node scripts/error-surface-guard.mjs            check
//   node scripts/error-surface-guard.mjs --update   write the (smaller) baseline
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

export const root = path.join(
	path.dirname(fileURLToPath(import.meta.url)),
	'..'
);
const baselineFile = path.join(root, 'scripts', 'error-surface-baseline.json');

export const RULES = {
	'legacy-error-toast': {
		pattern: /NOTIFICATION_TYPE_ERROR|notificationType:\s*['"]error['"]/g,
		hint: 'the legacy notification toast (filled magenta X, closes after 3 s). Use errorSnackbarEntry on appSnackbarStack.'
	},
	'filled-error-glyph': {
		pattern:
			/ReactComponent as \w*Error\w* \} from '[^']*icons\/x\.svg'|from '@mui\/icons-material\/(?:Error|ErrorRounded|ErrorSharp|Cancel\w*|HighlightOff\w*|Dangerous\w*)'/g,
		hint: 'a filled error glyph. The error pop-up brings its own outline glyph (ErrorOutlineRounded); do not draw another.'
	},
	'adhoc-error-box': {
		pattern: /severity=(?:\{\s*)?['"]error['"]/g,
		hint: 'an ad-hoc MUI Alert error box. Report a failure with errorSnackbarEntry, not a box in the page.'
	}
};

// The legacy toast and the error pop-up themselves.
const OWNERS = [
	'src/components/notifications/',
	'src/globalState/provider/NotificationsProvider.tsx',
	'src/components/m3Snackbar/'
];

const sourceFiles = (dir) =>
	fs.readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
		const file = path.join(dir, entry.name);
		if (entry.isDirectory()) return sourceFiles(file);
		return /\.[jt]sx?$/.test(entry.name) &&
			!/\.(?:test|spec|stories)\.[jt]sx?$/.test(entry.name)
			? [file]
			: [];
	});

/** `{ "<file>": { "<rule>": count } }` for the current tree. */
export const scan = (files = sourceFiles(path.join(root, 'src'))) => {
	const counts = {};
	for (const file of files) {
		const relative = path.relative(root, file).split(path.sep).join('/');
		if (OWNERS.some((owner) => relative.startsWith(owner))) continue;
		const text = fs.readFileSync(file, 'utf8');
		for (const [rule, { pattern }] of Object.entries(RULES)) {
			const hits = text.match(pattern)?.length ?? 0;
			if (hits) (counts[relative] ??= {})[rule] = hits;
		}
	}
	return counts;
};

export const readBaseline = () =>
	JSON.parse(fs.readFileSync(baselineFile, 'utf8'));

/** Findings above the baseline, one line each. */
export const newFindings = (counts, baseline) =>
	Object.entries(counts).flatMap(([file, rules]) =>
		Object.entries(rules)
			.filter(([rule, count]) => count > (baseline[file]?.[rule] ?? 0))
			.map(
				([rule, count]) =>
					`${file}  ${rule}  ${count} (baseline ${baseline[file]?.[rule] ?? 0}): ${RULES[rule].hint}`
			)
	);

const isMain = process.argv[1] === fileURLToPath(import.meta.url);
if (isMain) {
	const counts = scan();
	if (process.argv.includes('--update')) {
		const baseline = fs.existsSync(baselineFile) ? readBaseline() : null;
		const grown = baseline ? newFindings(counts, baseline) : [];
		if (grown.length) {
			console.error(
				`The baseline only shrinks. New error surfaces:\n${grown.join('\n')}`
			);
			process.exit(1);
		}
		const sorted = Object.fromEntries(
			Object.keys(counts)
				.sort()
				.map((file) => [file, counts[file]])
		);
		fs.writeFileSync(
			baselineFile,
			`${JSON.stringify(sorted, null, '\t')}\n`
		);
		console.log(`Wrote ${path.relative(root, baselineFile)}.`);
	} else {
		const found = newFindings(counts, readBaseline());
		if (found.length) {
			console.error(
				`Error surfaces ratchet: new legacy or ad-hoc error designs.\n${found.join('\n')}\nSee Storybook "Design principles/Error messages".`
			);
			process.exit(1);
		}
		console.log(
			'Error surfaces ratchet passed: no new legacy error designs.'
		);
	}
}
