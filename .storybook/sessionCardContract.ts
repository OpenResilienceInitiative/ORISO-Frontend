/**
 * Session card contract for Storybook play functions.
 *
 * Frank's rule (2 Dec 2026): a session card looks the same in every context —
 * the session list, the handover search, supervision. A special mode changes
 * what the card says or which button it carries, never its fill, border,
 * avatar or button colours. This file makes that checkable, the way
 * `expectWaitingRoomLayout` does for waiting rooms. AGENTS.md: "Session
 * cards: one card, no context colours".
 *
 * Everything is read from computed styles and layout, so the check holds in
 * light, dark and high contrast: the expected card colour is resolved from the
 * list's own CSS custom properties on a probe inside the same card.
 */
import { expect } from 'storybook/test';

const TOLERANCE = 0.5;

/**
 * The list's own card colours (`sessionsListItem.styles.scss`), as CSS
 * expressions with the same tokens and fallbacks the stylesheet uses.
 */
export const SESSION_CARD_SURFACES = {
	/** Resting card, read or unread. */
	rest: 'var(--m3-surface-container-high, #eae7e8)',
	/** Resting card under the pointer. */
	hover: 'var(--m3-surface, #fcf9f9)',
	/** The open card. */
	selected:
		'var(--oriso-selected-surface, var(--m3-surface-container-low, #f6f3f3))',
	/** The open card with the focus inside it. */
	selectedFocus:
		'var(--oriso-selected-surface-focus, var(--m3-surface-container-lowest, #fff))',
	/** Ungrouped card whose ⋮ menu is open (light, dark). */
	menuOpen: '#fff6f5',
	menuOpenDark: 'var(--m3-surface-container-low, #1b1b1c)'
} as const;

/** What may stand in the avatar slot: a person, a group, or the supervision mark. */
const AVATAR_SELECTOR = [
	'[data-testid="user-avatar"]',
	'[data-testid="supervision-badge"]',
	// The one exception, until #2721 lands: a colleague's case seen by a
	// silent member (ADR-002) shows the named eye mark (Frank, 2 Dec 2026).
	'.sessionsListItem__icon > [role="img"][aria-label]',
	'.participantStack',
	'.sessionFallbackAvatar',
	// The advice seeker's own card before a counsellor accepts (FE#1115).
	'[data-cy="consultant-search-loader"]'
].join(', ');

/** Every line of text on the card. */
const TEXT_LINE_SELECTOR = [
	'.sessionsListItem__subject',
	'.sessionCard__name',
	'.sessionsListItem__whoIsWhoLine'
].join(', ');

/** What a text line may never run into. */
const OBSTACLE_SELECTOR = [
	'.sessionCard__action',
	'.sessionCard__trailing',
	'.splitButton'
].join(', ');

const SPLIT_VARIANTS = [
	'splitButton--outlined',
	'splitButton--tonal',
	'splitButton--primary'
];

/**
 * Resolves a CSS background expression on a probe inside `scope`, with the
 * tokens as the list (`tokensFrom`, outside the card) has them. A card that
 * repaints itself by overriding a token on its own element must not move the
 * expected colour with it.
 */
const resolveBackground = (
	expression: string,
	scope: Element,
	tokensFrom: Element
): string => {
	const probe = document.createElement('span');
	probe.setAttribute('aria-hidden', 'true');
	probe.style.cssText =
		'position:absolute;width:0;height:0;overflow:hidden;pointer-events:none;';
	const listTokens = getComputedStyle(tokensFrom);
	for (const token of new Set(expression.match(/--[\w-]+/g) ?? [])) {
		// `initial` is the guaranteed-invalid value: `var()` takes its fallback.
		probe.style.setProperty(
			token,
			listTokens.getPropertyValue(token).trim() || 'initial'
		);
	}
	probe.style.backgroundColor = expression;
	scope.appendChild(probe);
	const colour = getComputedStyle(probe).backgroundColor;
	probe.remove();
	return colour;
};

const hasArea = (rect: DOMRect) => rect.width > 0.5 && rect.height > 0.5;

const overlap = (a: DOMRect, b: DOMRect) =>
	Math.min(a.right, b.right) - Math.max(a.left, b.left) > TOLERANCE &&
	Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top) > TOLERANCE;

/**
 * The text as drawn: its line boxes, cut to every clipping box between the
 * line and the card. The preview flows around the avatar and the marks, so
 * its block is wider than its ink; an ellipsis line's range runs past its clip.
 */
const inkRects = (line: HTMLElement, card: HTMLElement) => {
	let clip = card.getBoundingClientRect();
	for (
		let element: HTMLElement | null = line;
		element && element !== card;
		element = element.parentElement
	) {
		const style = getComputedStyle(element);
		if (style.overflowX === 'visible' && style.overflowY === 'visible') {
			continue;
		}
		const rect = element.getBoundingClientRect();
		clip = new DOMRect(
			Math.max(clip.left, rect.left),
			Math.max(clip.top, rect.top),
			Math.max(
				0,
				Math.min(clip.right, rect.right) -
					Math.max(clip.left, rect.left)
			),
			Math.max(
				0,
				Math.min(clip.bottom, rect.bottom) -
					Math.max(clip.top, rect.top)
			)
		);
	}
	const range = document.createRange();
	range.selectNodeContents(line);
	return [...range.getClientRects()]
		.map(
			(rect) =>
				new DOMRect(
					Math.max(rect.left, clip.left),
					Math.max(rect.top, clip.top),
					Math.min(rect.right, clip.right) -
						Math.max(rect.left, clip.left),
					Math.min(rect.bottom, clip.bottom) -
						Math.max(rect.top, clip.top)
				)
		)
		.filter((rect) => rect.width > 0.5 && rect.height > 0.5);
};

const label = (element: Element) =>
	`.${[...element.classList].join('.')}`.replace(/^\.$/, element.tagName);

/** Settle entrance animations and colour transitions before reading styles. */
const settle = (card: HTMLElement) => {
	for (const animation of card.getAnimations({ subtree: true })) {
		const timing = animation.effect?.getComputedTiming();
		if (timing && Number.isFinite(timing.endTime)) {
			try {
				animation.finish();
			} catch {
				// A paused or idle animation has nothing to finish.
			}
		}
	}
};

const cardState = (card: HTMLElement) =>
	[
		card.classList.contains('sessionsListItem--active') && 'active',
		card.classList.contains('sessionsListItem--menuOpen') && 'menuOpen',
		card.classList.contains('sessionsListItem--read') ? 'read' : 'unread'
	]
		.filter(Boolean)
		.join(' ');

/** The stylesheet's dark rules hang off this attribute, so the check does too. */
const inDarkScheme = (card: HTMLElement) =>
	!!card.closest('html[data-oriso-personal-scheme="dark"]');

/** The fills `sessionsListItem.styles.scss` gives a card in its state. */
const expectedSurfaces = (card: HTMLElement, content: HTMLElement) => {
	const active = card.classList.contains('sessionsListItem--active');
	const menuOpen = card.classList.contains('sessionsListItem--menuOpen');
	const grouped = card.classList.contains('sessionsListItem--grouped');
	if (menuOpen) {
		// Grouped lists make the menu's card the second object (selected
		// surface). Elsewhere the menu's own surface wins over the open card's,
		// except while the open card is hovered, focused or pressed.
		if (grouped) return [SESSION_CARD_SURFACES.selected];
		return [
			inDarkScheme(card)
				? SESSION_CARD_SURFACES.menuOpenDark
				: SESSION_CARD_SURFACES.menuOpen,
			...(active && content.matches(':hover, :focus, :active')
				? [SESSION_CARD_SURFACES.selected]
				: [])
		];
	}
	if (active) {
		return [
			SESSION_CARD_SURFACES.selected,
			...(card.matches(':focus-within')
				? [SESSION_CARD_SURFACES.selectedFocus]
				: [])
		];
	}
	return [
		SESSION_CARD_SURFACES.rest,
		...(content.matches(':hover') ? [SESSION_CARD_SURFACES.hover] : [])
	];
};

/** Opacity below 1 is the disabled look; only a disabled control may wear it. */
const genuinelyDisabled = (element: Element) =>
	element.matches(':disabled, [aria-disabled="true"]') ||
	!!element.closest('.splitButton--disabled');

/**
 * `card` is the real `SessionListItemComponent` row (`.sessionsListItem`) in
 * the list's own design: own fill, an avatar, buttons only as split-button
 * variants, every text line inside the card and clear of the buttons.
 */
export async function expectOrdinarySessionCard(card: HTMLElement) {
	// 1. The real component, not a hand-built stand-in.
	await expect(
		card.matches('.sessionsListItem[data-cy="session-list-item"]'),
		'the card is the real SessionListItemComponent row (.sessionsListItem[data-cy="session-list-item"])'
	).toBe(true);
	const content = card.querySelector<HTMLElement>(
		':scope > .sessionsListItem__content'
	);
	await expect(content, '.sessionsListItem__content').not.toBeNull();
	const body = content!.querySelector<HTMLElement>('.sessionCard');
	await expect(
		body,
		'.sessionCard (SessionCardBody) in the card'
	).not.toBeNull();

	settle(card);
	const name =
		card
			.querySelector('.sessionsListItem__username')
			?.textContent?.trim() || 'card';

	// 2. The list's own colour for the card's state, in every scheme.
	const actual = getComputedStyle(content!).backgroundColor;
	const listScope = card.parentElement ?? document.documentElement;
	const allowed = expectedSurfaces(card, content!).map((expression) =>
		resolveBackground(expression, content!, listScope)
	);
	await expect(
		allowed,
		`${name}: the ${cardState(card)} card wears the list's own fill (got ${actual})`
	).toContain(actual);

	// 3. An avatar, not an icon of the context.
	const avatarSlot = body!.querySelector<HTMLElement>('.sessionCard__avatar');
	await expect(avatarSlot, `${name}: avatar slot`).not.toBeNull();
	const avatar = avatarSlot!.querySelector<HTMLElement>(AVATAR_SELECTOR);
	await expect(
		avatar,
		`${name}: the avatar slot shows an avatar (user, group or supervision mark), not a context icon`
	).not.toBeNull();
	await expect(
		hasArea(avatar!.getBoundingClientRect()),
		`${name}: the avatar is visible`
	).toBe(true);

	// 4. Buttons only as split-button variants, painted as one.
	for (const split of card.querySelectorAll<HTMLElement>('.splitButton')) {
		const variants = SPLIT_VARIANTS.filter((variant) =>
			split.classList.contains(variant)
		);
		await expect(
			variants.length,
			`${name}: ${label(split)} carries one variant (--outlined | --tonal | --primary)`
		).toBe(1);
		const segments = [
			...split.querySelectorAll<HTMLElement>('.splitButton__segment')
		].filter((segment) => !segment.matches(':hover, :focus-visible'));
		const fills = new Set(
			segments.map((segment) => getComputedStyle(segment).backgroundColor)
		);
		await expect(
			[...fills],
			`${name}: the split button's segments share one fill`
		).toHaveLength(Math.min(1, segments.length));
		for (const segment of split.querySelectorAll<HTMLElement>(
			'.splitButton__segment'
		)) {
			if (Number(getComputedStyle(segment).opacity) < 1) {
				await expect(
					genuinelyDisabled(segment),
					`${name}: ${label(segment)} looks disabled (opacity) but is not disabled`
				).toBe(true);
			}
		}
		// Nothing between the card and the button fades it either.
		for (
			let element: HTMLElement | null = split;
			element && element !== card;
			element = element.parentElement
		) {
			if (Number(getComputedStyle(element).opacity) < 1) {
				await expect(
					genuinelyDisabled(element),
					`${name}: ${label(element)} fades the button without disabling it`
				).toBe(true);
			}
		}
	}

	// 5. Every text line stays in the card, ends in an ellipsis, overlaps nothing.
	const box = content!.getBoundingClientRect();
	const obstacles = [
		...card.querySelectorAll<HTMLElement>(OBSTACLE_SELECTOR)
	].filter((element) => hasArea(element.getBoundingClientRect()));
	for (const line of card.querySelectorAll<HTMLElement>(TEXT_LINE_SELECTOR)) {
		const rect = line.getBoundingClientRect();
		if (!hasArea(rect)) continue;
		const where = `${name}: ${label(line)}`;
		await expect(
			rect.left >= box.left - TOLERANCE &&
				rect.right <= box.right + TOLERANCE &&
				rect.top >= box.top - TOLERANCE &&
				rect.bottom <= box.bottom + TOLERANCE,
			`${where} stays inside the card box`
		).toBe(true);
		for (const text of [line, ...line.querySelectorAll<HTMLElement>('*')]) {
			if (text.scrollWidth <= text.clientWidth + 1) continue;
			const style = getComputedStyle(text);
			// Uncut overflow runs past the line: into its neighbours, or out of
			// the card, which then cuts it without an ellipsis.
			await expect(
				style.overflowX,
				`${where}: its text spills out of its line (${label(text)})`
			).not.toBe('visible');
			await expect(
				style.textOverflow === 'ellipsis' ||
					style.webkitLineClamp !== 'none',
				`${where}: cut text ends in an ellipsis (${label(text)})`
			).toBe(true);
		}
		const ink = inkRects(line, card);
		for (const obstacle of obstacles) {
			if (obstacle.contains(line) || line.contains(obstacle)) continue;
			const other = obstacle.getBoundingClientRect();
			await expect(
				ink.some((part) => overlap(part, other)),
				`${where}: its text overlaps ${label(obstacle)}`
			).toBe(false);
		}
	}
}

/** Runs {@link expectOrdinarySessionCard} on every card in `root` (at least one). */
export async function expectOrdinarySessionCards(root: HTMLElement) {
	const cards = [
		...root.querySelectorAll<HTMLElement>('.sessionsListItem')
	].filter((card) => card.querySelector('.sessionCard'));
	await expect(cards.length, 'session cards in the story').toBeGreaterThan(0);
	for (const card of cards) await expectOrdinarySessionCard(card);
}
