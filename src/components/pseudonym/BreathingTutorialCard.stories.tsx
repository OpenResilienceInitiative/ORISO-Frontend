/** Story-only historical tutorial; production waiting sessions mount BreathingCompanionHost. */
import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect } from 'storybook/test';

import { BreathingTutorialCard } from './BreathingTutorialCard';
import { phone390Globals } from '../message/messageStoryShell';
import {
	forceState,
	inkContrast,
	type PseudoState
} from '../../../.storybook/stateContrast';

/**
 * The breathing tutorial — the three Carimat cards an advice seeker sees in the
 * anonymous waiting queue before the guided breathing exercise starts.
 *
 * The multi-bubble precedent the Erstantwort follows: same Carimat identity,
 * same kicker line, same bubble grammar, one card per phase. Reviewing all
 * three phases in the running app means sitting through a live-chat queue,
 * which is why they belong here.
 *
 * Carimat is a **rendering identity, not a Matrix account** (ADR-018 §3) —
 * nothing in these stories corresponds to a room member.
 */
const meta = {
	id: 'components-chat-breathingtutorialcard',
	title: 'Chat/System messages/Archived breathing tutorial',
	component: BreathingTutorialCard,
	tags: ['autodocs'],
	parameters: {
		layout: 'padded',
		docs: {
			description: {
				component:
					'Historical Carimat breathing tutorial, one story per phase. Story-only: production waiting sessions mount BreathingCompanionHost.'
			}
		}
	},
	args: {
		onCancel: () => undefined,
		onConfirm: () => undefined
	}
} satisfies Meta<typeof BreathingTutorialCard>;

export default meta;
type Story = StoryObj<typeof meta>;

/** Phase 1 — breathe in. */
export const Inhale: Story = { args: { phase: 'inhale' } };

/** Phase 2 — hold. */
export const Hold: Story = { args: { phase: 'hold' } };

/** Phase 3 — breathe out. */
export const Exhale: Story = { args: { phase: 'exhale' } };

/** Phone width, which is where the waiting queue is actually used. */
export const Mobile: Story = {
	args: { phase: 'inhale' },
	globals: phone390Globals
};

const STATES: Array<PseudoState | 'rest'> = ['rest', 'hover', 'active'];

/** Both actions stay readable in rest, hover and pressed (4.5:1). */
const playActionContrast: Story['play'] = async ({ canvasElement }) => {
	const failures: string[] = [];
	for (const button of Array.from(
		canvasElement.querySelectorAll<HTMLElement>(
			'.breathingTutorialCard__actions button'
		)
	)) {
		for (const state of STATES) {
			const undo =
				state === 'rest' ? () => {} : forceState(button, state);
			const { ink, fill, ratio } = inkContrast(button);
			undo();
			if (ratio < 4.5)
				failures.push(
					`${button.className} ${state}: ${ink} on ${fill} = ${ratio.toFixed(2)}:1`
				);
		}
	}
	await expect(failures).toEqual([]);
};

/** Dark scheme: "Abbrechen" keeps its paired ink on hover. */
export const ActionsDarkHover: Story = {
	args: { phase: 'inhale' },
	globals: { scheme: 'dark' },
	play: playActionContrast
};

/** Light scheme, same check. */
export const ActionsLightHover: Story = {
	args: { phase: 'inhale' },
	globals: { scheme: 'light' },
	play: playActionContrast
};
