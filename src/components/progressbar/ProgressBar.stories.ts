import * as React from 'react';
import { Meta, StoryObj } from '@storybook/react-vite';
import { ProgressBar } from './ProgressBar';

const meta = {
	title: 'UI/ProgressBar',
	component: ProgressBar,
	tags: ['autodocs'],
	parameters: {
		docs: {
			description: {
				component: 'ProgressBar component for displaying progress.'
			}
		}
	}
} satisfies Meta<typeof ProgressBar>;

export default meta;
type Story = StoryObj<typeof ProgressBar>;

export const Default: Story = {
	args: {
		max: 100,
		current: 50
	}
};

export const AlmostComplete: Story = {
	args: {
		max: 100,
		current: 90
	}
};

export const WithPercent: Story = {
	args: {
		max: 100,
		current: 75,
		showPercent: true
	}
};

export const Finished: Story = {
	args: {
		max: 100,
		current: 100,
		finish: true
	}
};

/** A 3 px line in the parent's text colour, e.g. at the foot of a button. */
export const Slim: Story = {
	args: {
		max: 5,
		current: 2,
		variant: 'slim'
	},
	render: (args) =>
		React.createElement(
			'div',
			{
				style: {
					color: 'var(--m3-primary, #a5000a)',
					padding: 16,
					maxWidth: 320
				}
			},
			React.createElement(ProgressBar, args)
		)
};
