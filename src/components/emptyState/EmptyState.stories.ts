import { createElement } from 'react';
import { Meta, StoryObj } from '@storybook/react-vite';
import { expect } from 'storybook/test';
import { EmptyState } from './EmptyState';

const meta = {
	title: 'Molecules/EmptyState',
	component: EmptyState,
	tags: ['autodocs'],
	parameters: {
		docs: {
			description: {
				component:
					'Empty-state placeholder showing a Lottie animation and a headline, varying by use case.'
			}
		}
	}
} satisfies Meta<typeof EmptyState>;

export default meta;
type Story = StoryObj<typeof meta>;

export const NoConversations: Story = {
	args: { headline: 'No conversations yet', variant: 'no-conversations' }
};

export const Inquiry: Story = {
	args: { headline: 'No open enquiries', variant: 'inquiry' }
};

export const Archive: Story = {
	args: { headline: 'Your archive is empty', variant: 'archive' }
};

export const ConversationNothingToDo: Story = {
	args: {
		headline: 'Nothing to do right now',
		variant: 'conversation-nothing-to-do'
	}
};

/**
 * `illustration` instead of a variant (#2716): the pane shows a live demo of
 * the control it explains in the animation's place, without the circle.
 */
export const WithIllustration: Story = {
	args: {
		headline: 'Fälle der Beratungsstelle auswählen',
		illustration: createElement(
			'div',
			{ 'aria-hidden': true, 'data-testid': 'demo' },
			'Demo'
		),
		children: createElement(
			'p',
			null,
			'Hake links jeden Fall an, den du übernehmen möchtest.'
		)
	},
	play: async ({ canvas, canvasElement }) => {
		await expect(canvas.getByTestId('demo')).toBeVisible();
		await expect(
			canvasElement.querySelector('[data-cy="empty-state-animation"]')
		).toBeNull();
		await expect(
			canvas.getByText('Fälle der Beratungsstelle auswählen')
		).toBeVisible();
	}
};
