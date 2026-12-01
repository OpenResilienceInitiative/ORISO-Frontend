// @vitest-environment node

/**
 * Outline, focus-ring and selection-ring contract (FE#1134, Frank 2026-11-30).
 *
 * The rules, so nobody has to point them out in review again:
 *
 * 1. Selection ring: a selected item at rest wears the quiet 1 px ring
 *    (`$list-item-active-rest-border-color`); selected AND focused wears the
 *    2 px ring in the active colour (`$list-item-selected-border-color`,
 *    `--m3-primary`), drawn as 1 px border + 1 px inset shadow so the box
 *    never changes size.
 * 2. Rules for selected / active / focused states colour their borders,
 *    outlines and rings from tokens, never from literal colours (a literal
 *    only works in one scheme or for one Träger).
 * 3. A `:focus-visible` rule that removes the outline draws another ring
 *    (border, box-shadow, a ring mixin, a nested rule) or says in a comment
 *    where the focus indicator is drawn instead.
 *
 * Rule 2 and 3 are a ratchet: the existing cases are listed in BASELINE and
 * may only shrink. A new case fails; a fixed case must leave the list.
 * The runtime side (outline continuity, ring width and colour in the real
 * DOM) is `.storybook/outlineAssertions.ts`, used in Storybook play functions.
 */
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join, relative, resolve } from 'node:path';
import { parse, type Rule } from 'postcss-scss';
import { describe, expect, it } from 'vite-plus/test';

const root = process.cwd();
const read = (path: string) => readFileSync(resolve(root, path), 'utf8');
const scssFiles = (dir: string): string[] =>
	readdirSync(dir).flatMap((name) => {
		const path = join(dir, name);
		if (statSync(path).isDirectory()) return scssFiles(path);
		return name.endsWith('.scss') ? [path] : [];
	});

const STATE =
	/--active|--selected|:focus-visible|:focus-within|\[aria-(?:selected|current|pressed)/;
const RING_PROP = /^(?:border(?:-[a-z-]*)?|outline(?:-color)?|box-shadow)$/;
/** Elevation shadows (blur > 0) are depth, not a ring. */
const ELEVATION = /^(?:inset\s+)?-?[\d.]+(?:px)?\s+-?[\d.]+(?:px)?\s+[1-9]/;
const stripTokens = (value: string) => {
	let previous = '';
	let current = value;
	while (current !== previous) {
		previous = current;
		current = current.replace(/var\([^()]*\)/g, '');
	}
	return current;
};
const LITERAL = /#[0-9a-f]{3,8}\b|rgba?\(|\bwhite\b|\bblack\b/i;

/** Every ancestor rule's selector, across at-rules such as `@media`. */
export const selectorChain = (rule: Rule): string => {
	const parts: string[] = [];
	let node: Rule['parent'] | Rule | undefined = rule;
	while (node) {
		if (node.type === 'rule') {
			parts.unshift((node as Rule).selector.replace(/\s+/g, ' '));
		}
		node = node.parent as Rule['parent'];
	}
	return parts.join(' » ');
};

/** Top-level comma split: `0 1px rgba(0,0,0,.2), inset …` → two layers. */
export const shadowLayers = (value: string): string[] => {
	const layers: string[] = [];
	let depth = 0;
	let current = '';
	for (const char of value) {
		if (char === '(') depth += 1;
		if (char === ')') depth -= 1;
		if (char === ',' && depth === 0) {
			layers.push(current.trim());
			current = '';
		} else current += char;
	}
	if (current.trim()) layers.push(current.trim());
	return layers;
};

/** The literal-colour check, elevation layers of a box-shadow exempt. */
export const ringValueHasLiteral = (prop: string, value: string): boolean =>
	(prop === 'box-shadow'
		? shadowLayers(value).filter((layer) => !ELEVATION.test(layer))
		: [value]
	).some((part) => LITERAL.test(stripTokens(part)));

const findings = () => {
	const literal: string[] = [];
	const ringless: string[] = [];
	for (const file of scssFiles(resolve(root, 'src'))) {
		const path = relative(root, file);
		parse(readFileSync(file, 'utf8')).walkRules((rule) => {
			const chain = selectorChain(rule);
			if (!STATE.test(chain)) return;
			for (const node of rule.nodes) {
				if (
					node.type === 'decl' &&
					RING_PROP.test(node.prop) &&
					ringValueHasLiteral(node.prop, node.value)
				) {
					literal.push(`${path} | ${chain} | ${node.prop}`);
				}
			}
			const own = rule.selector.replace(/:not\([^)]*\)/g, '');
			if (!/:focus-visible/.test(own)) return;
			const decls = rule.nodes.filter((n) => n.type === 'decl');
			const removes = decls.some(
				(d) =>
					d.type === 'decl' &&
					d.prop === 'outline' &&
					/^(?:none|0)\b/.test(d.value)
			);
			const draws =
				decls.some(
					(d) =>
						d.type === 'decl' &&
						/^(?:box-shadow|border(?:-color)?|outline)$/.test(
							d.prop
						) &&
						!/^(?:none|0)\b/.test(d.value)
				) ||
				rule.nodes.some(
					(n) =>
						(n.type === 'atrule' && n.name === 'include') ||
						n.type === 'rule' ||
						(n.type === 'comment' &&
							/focus|ring|indicator/i.test(n.text))
				);
			if (removes && !draws) ringless.push(`${path} | ${chain}`);
		});
	}
	return {
		literal: [...new Set(literal)].sort(),
		ringless: [...new Set(ringless)].sort()
	};
};

/** Existing cases when the rule was introduced (2026-11-30). Only shrinks. */
const BASELINE = {
	literal: [
		'src/components/app/navigation.styles.scss | .navigation » &__item » &--liveChatToggle » &:focus-visible .navigation__icon-slot--live | box-shadow',
		'src/components/call/GroupCallWidget.scss | .element-call-share » .callShare__trigger:focus-visible .callShare__triggerInner | outline',
		'src/components/login/login.styles.scss | .loginForm » &__tab » &--active | box-shadow',
		'src/components/message/message.styles.scss | .messageItem » &__visibilityMenuPill--active | border-color',
		'src/components/messageSubmitInterface/messageSubmitInterface.styles.scss | .session, .enquiry__wrapper » .textarea » &__audienceSelectorPill--selected | border-color',
		'src/components/messageSubmitInterface/messageSubmitInterface.styles.scss | .session, .enquiry__wrapper » .textarea » &__audienceSelectorPill--selected:hover | border-color',
		'src/components/sessionHeader/sessionHeader.styles.scss | .chatroomMainInteractionIcon » &__add--interactive, &__add--pending » &:focus-visible » .chatroomMainInteractionIcon__addContent | box-shadow',
		'src/components/sessionsList/sessionsList.styles.scss | .sessionsListToolbar » &__chip » &:focus-visible | outline',
		'src/components/sessionsListItem/sessionsListItem.styles.scss | .sessionsListItem » &--active » .sessionsListItem__content | box-shadow',
		'src/components/sessionsListItem/sessionsListItem.styles.scss | .sessionsListItem » &--caseHandoverLocked:not(.sessionsListItem--active) .sessionsListItem__content | border-color',
		'src/components/sessionsListItem/sessionsListItem.styles.scss | .sessionsListItem » &__dropdownOption » &:focus-visible:not(:disabled) | outline',
		'src/components/sessionsListItem/sessionsListItem.styles.scss | .sessionsListItem.sessionsListItem--grouped » &.sessionsListItem--menuOpen:not(.sessionsListItem--active) .sessionsListItem__content » .sessionsListItem__menuIcon | border-color'
	],
	ringless: [
		'src/components/IconCatalog/iconCatalog.styles.scss | .iconCatalog » button:focus-visible, input:focus-visible, select:focus-visible, a:focus-visible',
		'src/components/app/navigation.styles.scss | .navigation » &__item » &--liveChatToggle » &:focus-visible .navigation__icon-slot--live',
		'src/components/app/navigation.styles.scss | .navigation » &__item » &:focus, &:focus-visible',
		'src/components/conversationCreate/conversationCreate.styles.scss | .rowMenu » &__option » &:focus-visible',
		'src/components/editableData/editableData.styles.scss | .editableData » &__input » &:focus-visible, &:focus',
		'src/components/messageSubmitInterface/messageSubmitInterface.styles.scss | .session, .enquiry__wrapper » .DraftEditor-root » .DraftEditor-editorContainer » &:focus, &:focus-visible, &:focus-within',
		'src/components/messageSubmitInterface/messageSubmitInterface.styles.scss | .session, .enquiry__wrapper » .DraftEditor-root » .public-DraftEditor-content » &:focus, &:focus-visible',
		'src/components/messageSubmitInterface/messageSubmitInterface.styles.scss | .session, .enquiry__wrapper » .textarea » &__input » &:focus, &:focus-visible, &:focus-within',
		'src/components/selectionReply/selectionReply.styles.scss | &:hover:not(:disabled), &:focus-visible',
		'src/components/selectionReply/selectionReply.styles.scss | .selectionReply__input » &:focus-visible',
		'src/components/sessionsList/timeline/futureZone.styles.scss | .sessionsList__resizeHandle.tlp__nowGrip » &:focus-visible',
		'src/components/sessionsListItem/sessionsListItem.styles.scss | .sessionsListItem » &--menuOpen » .sessionsListItem__content:focus-visible, .sessionsListItem__content:focus',
		'src/components/sessionsListItem/sessionsListItem.styles.scss | .sessionsListItem.sessionsListItem--grouped » &.sessionsListItem--active » .sessionsListItem__content » &:focus-visible',
		'src/features/keyboard-shortcuts/components/CommandPaletteDialog.styles.scss | .commandPaletteDialog » &__item » &:hover, &:focus-visible'
	]
};

describe('outline and selection contract', () => {
	const selection = read('src/resources/styles/_listItemSelection.scss');

	it('defines the two selection rings: quiet 1 px at rest, 2 px active when focused', () => {
		expect(selection).toMatch(
			/@mixin list-group-active \{[^}]*border: 1px solid \$list-item-active-rest-border-color;/
		);
		expect(selection).toMatch(
			/@mixin list-group-active-focused \{[^}]*border-color: \$list-item-selected-border-color;[^}]*box-shadow: inset 0 0 0 1px \$list-item-selected-border-color;/
		);
		expect(selection).toMatch(
			/\$list-item-selected-border-color: var\(--m3-primary,/
		);
		expect(selection).toMatch(/\$list-item-selected-border-width: 2px/);
	});

	it('colours selected, active and focused rings only from tokens', () => {
		const { literal } = findings();
		expect(
			literal.filter((entry) => !BASELINE.literal.includes(entry)),
			'new literal colour in a selected/active/focus rule: use a token'
		).toEqual([]);
		expect(
			BASELINE.literal.filter((entry) => !literal.includes(entry)),
			'fixed: remove these from BASELINE.literal'
		).toEqual([]);
	});

	it('never removes the focus outline without drawing a ring', () => {
		const { ringless } = findings();
		expect(
			ringless.filter((entry) => !BASELINE.ringless.includes(entry)),
			':focus-visible removes the outline but draws no ring (or say where in a comment)'
		).toEqual([]);
		expect(
			BASELINE.ringless.filter((entry) => !ringless.includes(entry)),
			'fixed: remove these from BASELINE.ringless'
		).toEqual([]);
	});
});

describe('contract guard edge cases (review 4738397449, 4738397457)', () => {
	const literalIn = (scss: string) => {
		const hits: string[] = [];
		parse(scss).walkRules((rule) => {
			if (!STATE.test(selectorChain(rule))) return;
			for (const node of rule.nodes) {
				if (
					node.type === 'decl' &&
					RING_PROP.test(node.prop) &&
					ringValueHasLiteral(node.prop, node.value)
				)
					hits.push(node.prop);
			}
		});
		return hits;
	};

	it('keeps the state selector across @media', () => {
		expect(
			literalIn(
				'.tile--selected { @media (width >= 900px) { & .icon { border: 1px solid #f00; } } }'
			)
		).toEqual(['border']);
		expect(
			literalIn(
				'.tile--selected { @media (width >= 900px) { & .icon { border: 1px solid var(--m3-primary); } } }'
			)
		).toEqual([]);
	});

	it('exempts elevation layers only, not a literal ring beside them', () => {
		expect(
			literalIn(
				'.tile--selected { box-shadow: 0 2px 8px #000, inset 0 0 0 2px #f00; }'
			)
		).toEqual(['box-shadow']);
		expect(
			literalIn(
				'.tile--selected { box-shadow: 0 2px 8px rgba(0, 0, 0, 0.2), inset 0 0 0 2px var(--m3-primary); }'
			)
		).toEqual([]);
	});
});
