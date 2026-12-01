// @vitest-environment node

/**
 * Handle contract (FE#1134, Frank 2026-11-30): "wenn ich ein Handle anfasse,
 * muss es die Active Color sein, damit ich weiß, was ich gerade bewege."
 *
 * Every element that offers a resize or grab cursor is a handle. Its file
 * must also style the held state (`:active`, `[data-dragging]`, `--dragging`,
 * `--touched`) of that handle with the active colour
 * (`$handle-grabbed-color` or `var(--m3-primary…)`).
 *
 * EXEMPT lists the places where the whole window moves (call widgets, tour
 * launcher): the moved thing itself is the feedback there. The list may only
 * shrink; a stale entry fails too.
 */
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join, relative, resolve } from 'node:path';
import { parse, type Rule } from 'postcss-scss';
import { describe, expect, it } from 'vite-plus/test';

const root = process.cwd();
const scssFiles = (dir: string): string[] =>
	readdirSync(dir).flatMap((name) => {
		const path = join(dir, name);
		if (statSync(path).isDirectory()) return scssFiles(path);
		return name.endsWith('.scss') ? [path] : [];
	});

const HANDLE_CURSOR = /^(?:col-resize|row-resize|ns-resize|ew-resize|grab)$/;
const HELD =
	/:active|\[data-dragging(?:='true')?\]|--dragging|--touched|--resizing/;
const ACTIVE_COLOUR = /\$handle-grabbed-color|var\(--m3-primary[,)]/;

/** Every selector of the rule with `&` resolved against its parents. */
const resolved = (rule: Rule): string[] => {
	const own = rule.selector
		.split(',')
		.map((part) => part.trim().replace(/\s+/g, ' '));
	const parent = rule.parent;
	if (!parent || parent.type !== 'rule') return own;
	return resolved(parent as Rule).flatMap((base) =>
		own.map((part) =>
			part.includes('&') ? part.replace(/&/g, base) : `${base} ${part}`
		)
	);
};

/** `.a__handle--inset:hover` → `.a__handle` (the handle's own class). */
const handleKey = (selector: string): string | undefined => {
	const classes = selector.match(/\.[A-Za-z][\w-]*/g);
	return classes?.[classes.length - 1].replace(/--[\w-]+$/, '');
};

export const EXEMPT = [
	// Invisible edge zones of the call window: the window itself resizes.
	'src/components/call/FloatingCallWidget.scss | .call-resize-handle',
	'src/components/call/GroupCallWidget.scss | .call-resize-handle',
	// The tour button is its own handle: the button itself moves.
	'src/components/productTour/launcher/tourLauncher.styles.scss | .tourLauncher__grip'
];

const findings = () => {
	const missing: string[] = [];
	for (const file of scssFiles(resolve(root, 'src'))) {
		const path = relative(root, file);
		const handles = new Set<string>();
		const held: string[] = [];
		parse(readFileSync(file, 'utf8')).walkRules((rule) => {
			const selectors = resolved(rule);
			for (const node of rule.nodes) {
				if (node.type !== 'decl') continue;
				for (const selector of selectors) {
					if (
						node.prop === 'cursor' &&
						HANDLE_CURSOR.test(node.value)
					) {
						const key = handleKey(selector);
						if (key) handles.add(key);
					}
					if (HELD.test(selector) && ACTIVE_COLOUR.test(node.value)) {
						held.push(selector);
					}
				}
			}
		});
		for (const key of handles) {
			if (!held.some((selector) => selector.includes(key))) {
				missing.push(`${path} | ${key}`);
			}
		}
	}
	return missing.sort();
};

/**
 * Resting resize pills (Frank, 2026-11-30): grey in every scheme and
 * contrast level. A rule that paints `__resizeHandlePill` without a held,
 * hover or focus state is a resting rule; its background must not come from
 * the outline-rest, accent or primary roles (in medium/high contrast the
 * rose outline turned dark red: "zu präsent").
 */
const RESIZE_PILL = /__resizeHandlePill\b/;
const NOT_AT_REST =
	/:hover|:focus|:active|\[data-dragging|--dragging|--touched/;
const REST_FORBIDDEN = /outline-rest|accent|primary/;

const restingPillBackgrounds = () => {
	const found: { where: string; value: string }[] = [];
	for (const file of scssFiles(resolve(root, 'src'))) {
		const path = relative(root, file);
		parse(readFileSync(file, 'utf8')).walkRules((rule) => {
			const resting = resolved(rule).filter(
				(selector) =>
					RESIZE_PILL.test(selector) && !NOT_AT_REST.test(selector)
			);
			if (resting.length === 0) return;
			for (const node of rule.nodes) {
				if (node.type !== 'decl') continue;
				if (!/^background(?:-color)?$/.test(node.prop)) continue;
				for (const selector of resting) {
					found.push({
						where: `${path} | ${selector}`,
						value: node.value
					});
				}
			}
		});
	}
	return found;
};

/**
 * Every host of a horizontal `ResizableHandle` rings what the grip resizes
 * while it is held, through the one mixin in `_handles.scss` (Frank,
 * 2026-11-30). A new host belongs on this list.
 */
export const RING_HOSTS = [
	// Gespräche / Anfragen: the chat card right of the list.
	'src/components/app/authenticatedApp.styles.scss',
	// Story stage + the side panel's grip (app and stage share it).
	'src/components/chatStage/chatStage.styles.scss',
	// Zeitstrahl: the detail card.
	'src/components/notificationsCenter/notificationsCenter.styles.scss',
	// Meine Termine: the calendar card.
	'src/components/calendar/calendar.styles.scss'
];

describe('handle contract (FE#1134)', () => {
	it('lets every grip host ring what the grip resizes', () => {
		for (const path of RING_HOSTS) {
			const source = readFileSync(resolve(root, path), 'utf8');
			expect(source, path).toMatch(/#\{\$resize-handle-held\}/);
			expect(source, path).toMatch(/@include resize-ring\(/);
		}
	});

	it('rests every resize pill in the neutral grip colour', () => {
		const found = restingPillBackgrounds();
		expect(
			found.some(({ value }) => value.includes('--oriso-drag-handle')),
			'the resting pill takes --oriso-drag-handle'
		).toBe(true);
		expect(
			found
				.filter(({ value }) => REST_FORBIDDEN.test(value))
				.map(({ where, value }) => `${where}: ${value}`),
			'resting pill painted with an outline-rest, accent or primary role'
		).toEqual([]);
	});

	it('gives every handle a held state in the active colour', () => {
		const missing = findings();
		const unexpected = missing.filter((entry) => !EXEMPT.includes(entry));
		expect(
			unexpected,
			'Handle without a held state in $handle-grabbed-color'
		).toEqual([]);
		expect(
			EXEMPT.filter((entry) => !missing.includes(entry)),
			'Fixed or gone: remove from EXEMPT'
		).toEqual([]);
	});
});
