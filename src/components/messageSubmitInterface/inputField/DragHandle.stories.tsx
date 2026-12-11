import * as React from 'react';
import { useState } from 'react';
import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, userEvent, waitFor, within } from 'storybook/test';
import { DragHandle } from './DragHandle';
import { getComposerHeightBounds, stepComposerHeight } from './composerResize';
import '../messageSubmitInterface.styles.scss';

const meta = {
	title: 'Components/Composer/DragHandle',
	component: DragHandle,
	tags: ['autodocs'],
	parameters: {
		docs: {
			description: {
				component:
					'Composer drag handle (Figma 1168:38118): 57×4 pill on the outer container ' +
					'edge. Drag or use Arrow keys (Shift for large steps, Home/End for min/max) ' +
					'to resize the composer up to two thirds of the viewport height.'
			}
		}
	},
	decorators: [
		(Story) => (
			<div
				style={{
					position: 'relative',
					height: 64,
					width: 420,
					background: '#fff',
					border: '1px solid var(--m3-primary-fixed, #ffdad5)',
					borderRadius: '24px 4px 24px 24px'
				}}
			>
				<Story />
			</div>
		)
	]
} satisfies Meta<typeof DragHandle>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Idle: Story = {
	args: { ariaLabel: 'Drag to resize composer' }
};

/** FE#1134: held, the pill wears the active colour (`$handle-grabbed-color`). */
export const Touched: Story = {
	args: { ariaLabel: 'Drag to resize composer', touched: true },
	play: async ({ canvasElement }) => {
		const pill = canvasElement.querySelector('.dragHandle__pill')!;
		const probe = document.createElement('span');
		probe.style.color = 'var(--m3-primary, #a5000a)';
		canvasElement.appendChild(probe);
		const active = getComputedStyle(probe).color;
		probe.remove();
		await waitFor(() =>
			expect(getComputedStyle(pill).backgroundColor).toBe(active)
		);
		// Frank (03.12., *2): a plain white halo, no outline ring.
		await expect(getComputedStyle(pill).boxShadow).toContain(
			'rgb(255, 255, 255)'
		);
		await expect(getComputedStyle(pill).outlineStyle).toBe('none');
	}
};

/** Frank (03.12., *2): keyboard focus wears the same white halo, no outline. */
export const KeyboardFocus: Story = {
	args: { ariaLabel: 'Drag to resize composer' },
	play: async ({ canvasElement }) => {
		const handle = canvasElement.querySelector<HTMLElement>('.dragHandle')!;
		const pill = canvasElement.querySelector('.dragHandle__pill')!;
		await userEvent.tab();
		await expect(handle).toHaveFocus();
		await waitFor(() =>
			expect(getComputedStyle(pill).boxShadow).toContain(
				'rgb(255, 255, 255)'
			)
		);
		await expect(getComputedStyle(handle).outlineStyle).toBe('none');
		await expect(getComputedStyle(pill).outlineStyle).toBe('none');
	}
};

/** T31: the phone placement — the pill centred on the card's top edge. */
export const OnTheEdge: Story = {
	name: 'On the edge (phone placement, T31)',
	args: { ariaLabel: 'Drag to resize composer', position: 'edge' },
	play: async ({ canvasElement }) => {
		const handle = canvasElement.querySelector<HTMLElement>('.dragHandle')!;
		const card = handle.parentElement!;
		const pill = handle
			.querySelector('.dragHandle__pill')!
			.getBoundingClientRect();
		await expect(handle).toHaveAttribute('data-position', 'edge');
		await expect(
			Math.abs(
				(pill.top + pill.bottom) / 2 - card.getBoundingClientRect().top
			)
		).toBeLessThanOrEqual(1);
	}
};

function KeyboardResizeDemo() {
	const bounds = getComposerHeightBounds({
		viewportWidth: 1280,
		viewportHeight: 900
	});
	const [height, setHeight] = useState(bounds.minHeight);
	return (
		<>
			<DragHandle
				ariaLabel="Drag to resize composer"
				onKeyDown={(e) => {
					const next = stepComposerHeight(
						height,
						{ key: e.key, shiftKey: e.shiftKey },
						bounds
					);
					if (next !== null) {
						e.preventDefault();
						setHeight(next);
					}
				}}
			/>
			<output
				data-testid="height-readout"
				style={{
					position: 'absolute',
					bottom: 8,
					left: 16,
					font: '13px system-ui'
				}}
			>
				{height}px (max {bounds.maxHeight}px = ⅔ viewport)
			</output>
		</>
	);
}

export const KeyboardResize: Story = {
	args: { ariaLabel: 'Drag to resize composer' },
	render: () => <KeyboardResizeDemo />,
	play: async ({ canvasElement }) => {
		const canvas = within(canvasElement);
		const handle = await canvas.findByRole('button');
		handle.focus();

		// End jumps to the two-thirds maximum and must clamp there.
		handle.dispatchEvent(
			new KeyboardEvent('keydown', { key: 'End', bubbles: true })
		);
		await waitFor(async () => {
			await expect(
				canvas.getByTestId('height-readout').textContent
			).toContain('600px');
		});

		handle.dispatchEvent(
			new KeyboardEvent('keydown', { key: 'ArrowUp', bubbles: true })
		);
		await waitFor(async () => {
			await expect(
				canvas.getByTestId('height-readout').textContent
			).toContain('600px');
		});
	}
};

/**
 * Frank, 02.12.2026 (replaces *4 of 01.12.): a focused ("selected")
 * composer puts its 2 px `primary` focus ring on the field, and the pill on
 * its edge takes the same active colour, so the active composer reads as
 * one piece (`dragHandle.styles.scss`). At rest the pill stays neutral.
 */
export const OnAFocusedComposer: Story = {
	name: 'Focused composer — field ring and pill in the active colour',
	args: { ariaLabel: 'Drag to resize composer' },
	render: (args) => (
		<div className="session" style={{ position: 'absolute', inset: 0 }}>
			<div
				className="textarea__wrapper-send-message textarea__wrapper-send-message--selected"
				style={{ position: 'absolute', inset: 0 }}
				data-cy="selected-composer"
			>
				<div
					className="textarea__input"
					style={{ position: 'absolute', inset: 0, borderRadius: 24 }}
				/>
				<DragHandle {...args} />
			</div>
		</div>
	),
	play: async ({ canvasElement }) => {
		const pill =
			canvasElement.querySelector<HTMLElement>('.dragHandle__pill')!;
		const field =
			canvasElement.querySelector<HTMLElement>('.textarea__input')!;
		const root = getComputedStyle(document.documentElement);
		const toRgb = (hex: string) => {
			const n = Number.parseInt(hex.trim().replace('#', ''), 16);
			return `rgb(${(n >> 16) & 255}, ${(n >> 8) & 255}, ${n & 255})`;
		};
		const active = toRgb(root.getPropertyValue('--m3-primary'));
		const pale = toRgb(root.getPropertyValue('--m3-primary-fixed-dim'));
		await expect(active).not.toBe(pale);
		// The 2 px active border sits on the composer frame. On a phone it
		// sits on the field instead, so exactly one of them carries it.
		const frame = field.closest<HTMLElement>(
			'.textarea__wrapper-send-message'
		)!;
		const frameStyle = getComputedStyle(frame);
		const fieldStyle = getComputedStyle(field);
		const outline =
			frameStyle.borderTopWidth === '2px' ? frameStyle : fieldStyle;
		await expect(outline.borderTopWidth).toBe('2px');
		await expect(outline.borderTopColor).toBe(active);
		// … and the pill on its edge takes the same active colour.
		await waitFor(() =>
			expect(getComputedStyle(pill).backgroundColor).toBe(active)
		);
	}
};

/** For comparison: the same pill on a resting composer stays neutral grey. */
export const OnARestingComposer: Story = {
	name: 'Resting composer — pill stays neutral',
	args: { ariaLabel: 'Drag to resize composer' },
	render: (args) => (
		<div className="session" style={{ position: 'absolute', inset: 0 }}>
			<div
				className="textarea__wrapper-send-message"
				style={{ position: 'absolute', inset: 0 }}
				data-cy="resting-composer"
			>
				<div
					className="textarea__input"
					style={{ position: 'absolute', inset: 0, borderRadius: 24 }}
				/>
				<DragHandle {...args} />
			</div>
		</div>
	),
	play: async ({ canvasElement }) => {
		const pill =
			canvasElement.querySelector<HTMLElement>('.dragHandle__pill')!;
		const root = getComputedStyle(document.documentElement);
		const toRgb = (hex: string) => {
			const n = Number.parseInt(hex.trim().replace('#', ''), 16);
			return `rgb(${(n >> 16) & 255}, ${(n >> 8) & 255}, ${n & 255})`;
		};
		// A tool, not a state: the resting pill is the neutral outline grey.
		const resting =
			root.getPropertyValue('--oriso-drag-handle').trim() ||
			root.getPropertyValue('--m3-outline').trim() ||
			'#747878';
		await expect(getComputedStyle(pill).backgroundColor).toBe(
			toRgb(resting)
		);
	}
};
