import * as React from 'react';
import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, waitFor } from 'storybook/test';
import {
	RuntimeSessionCard,
	RuntimeSessionProviders,
	runtimeSession,
	seedMatrixRoom
} from './__storybook__/runtimeSessionCard';
import { expectOrdinarySessionCard } from '../../../.storybook/sessionCardContract';
import './sessionsListItem.styles.scss';

/**
 * The session card contract (`.storybook/sessionCardContract.ts`) checked on
 * itself: each story takes one real card, shows that the contract accepts it,
 * then breaks the card the way a context mode could and shows that the
 * contract rejects it. AGENTS.md: "Session cards: one card, no context colours".
 */

const sessions = [runtimeSession];

const ContractCard = () => {
	seedMatrixRoom(0);
	return (
		<RuntimeSessionProviders sessions={sessions}>
			<div
				role="list"
				aria-label="Conversations"
				style={{
					width: 400,
					padding: 8,
					background: 'var(--m3-surface-container-high, #eae7e8)'
				}}
			>
				<RuntimeSessionCard session={runtimeSession} />
			</div>
		</RuntimeSessionProviders>
	);
};

const meta = {
	title: 'Components/Session/List/Session card contract',
	render: () => <ContractCard />,
	parameters: { layout: 'fullscreen' }
} satisfies Meta;

export default meta;
type Story = StoryObj<typeof meta>;

/** Ends the entrance animation and the card's colour transitions. */
const settle = (card: HTMLElement) =>
	card
		.getAnimations({ subtree: true })
		.forEach((animation) => animation.finish());

const readyCard = async (canvasElement: HTMLElement) => {
	await waitFor(() =>
		expect(
			canvasElement.querySelector('.sessionsListItem .sessionCard')
		).not.toBeNull()
	);
	const card = canvasElement.querySelector<HTMLElement>('.sessionsListItem')!;
	settle(card);
	return {
		card,
		content: card.querySelector<HTMLElement>('.sessionsListItem__content')!
	};
};

/** The contract throws, with a message that names the broken rule. */
const expectRejected = async (card: HTMLElement, rule: RegExp) => {
	let failure: unknown;
	try {
		await expectOrdinarySessionCard(card);
	} catch (error) {
		failure = error;
	}
	await expect(
		failure instanceof Error ? failure.message : 'the contract passed'
	).toMatch(rule);
};

/**
 * A mode that repaints the card through a token on the card itself is still
 * its own fill: the expected colour comes from the list, outside the card.
 */
export const RejectsTokenOverrideOnCard: Story = {
	play: async ({ canvasElement }) => {
		const { card, content } = await readyCard(canvasElement);
		await expectOrdinarySessionCard(card);
		card.style.setProperty(
			'--m3-surface-container-high',
			'rgb(255, 255, 255)'
		);
		settle(card);
		await expect(getComputedStyle(content).backgroundColor).toBe(
			'rgb(255, 255, 255)'
		);
		await expectRejected(card, /wears the list's own fill/);
	}
};

/**
 * Text that runs past its line uncut is clipped by the card without an
 * ellipsis. Nothing else stands in its way here, so only the spill is caught.
 */
export const RejectsTextSpillingOutOfTheCard: Story = {
	play: async ({ canvasElement }) => {
		const { card } = await readyCard(canvasElement);
		await expectOrdinarySessionCard(card);
		card.querySelectorAll<HTMLElement>(
			'.sessionCard__action, .sessionCard__trailing'
		).forEach((element) => {
			element.style.display = 'none';
		});
		const line = card.querySelector<HTMLElement>(
			'.sessionsListItem__subject'
		)!;
		const width = line.getBoundingClientRect().width;
		line.style.cssText = `display:block;width:${width}px;overflow:visible;white-space:nowrap;text-overflow:clip;-webkit-line-clamp:none;`;
		line.textContent =
			'Eine sehr lange Nachricht, die weit über den Rand der Karte hinausläuft und nicht abgeschnitten wird';
		await expect(line.scrollWidth).toBeGreaterThan(line.clientWidth + 1);
		await expectRejected(card, /spills out of its line/);
	}
};

/**
 * The open card with its ⋮ menu open outside a grouped list: the menu's own
 * surface wins (`sessionsListItem.styles.scss`), and that is the list's look.
 */
export const AcceptsOpenCardWithMenuOpen: Story = {
	play: async ({ canvasElement }) => {
		const { card, content } = await readyCard(canvasElement);
		card.classList.add(
			'sessionsListItem--active',
			'sessionsListItem--menuOpen'
		);
		settle(card);
		await expect(getComputedStyle(content).backgroundColor).toBe(
			'rgb(255, 246, 245)'
		);
		await expectOrdinarySessionCard(card);
	}
};

/** Dark: a menu-open card in the light scheme's pale fill is wrong. */
export const RejectsLightMenuFillInDark: Story = {
	globals: { scheme: 'dark' },
	play: async ({ canvasElement }) => {
		const { card, content } = await readyCard(canvasElement);
		card.classList.add('sessionsListItem--menuOpen');
		await expectOrdinarySessionCard(card);
		content.style.setProperty('background-color', '#fff6f5', 'important');
		await expectRejected(card, /wears the list's own fill/);
	}
};
