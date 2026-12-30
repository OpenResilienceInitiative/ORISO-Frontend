import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, within } from 'storybook/test';
import { SharedCallClosed } from './SharedCallClosed';

/**
 * The page of a running-call guest once they are outside the call
 * (`SharedCallGuest`). #1052 adds "removed": a guest the counsellor took
 * out of the call is told so, instead of landing on the bare page.
 *
 * Which state applies is decided by `SharedCallGuest` (unit-tested there):
 * the server tells a removal (403) apart from a call that ended (410). The
 * "entering failed" box stays in `SharedCallGuest` and has no story here.
 */
const meta = {
	title: 'Entry flows/Direct link/Shared call closed',
	component: SharedCallClosed,
	parameters: { layout: 'fullscreen' }
} satisfies Meta<typeof SharedCallClosed>;

export default meta;
type Story = StoryObj<typeof meta>;

export const CallEnded: Story = {
	name: 'Call ended',
	args: { ended: true },
	play: async ({ canvasElement }) => {
		const page = within(canvasElement);
		await expect(page.getByRole('alert')).toHaveTextContent(
			'Anruf beendet'
		);
		await expect(
			page.getByRole('link', { name: 'Meine Gespräche öffnen' })
		).toBeVisible();
	}
};

export const RemovedByCounsellor: Story = {
	name: 'Removed by the counsellor',
	args: { removed: true },
	play: async ({ canvasElement }) => {
		const page = within(canvasElement);
		await expect(page.getByRole('alert')).toHaveTextContent(
			'Die Beratungsperson hat Sie aus diesem Anruf entfernt. Über diesen Link können Sie nicht wieder eintreten.'
		);
		// The way on stays: a guest has no conversation view to return to.
		await expect(
			page.getByRole('link', { name: 'Meine Gespräche öffnen' })
		).toBeVisible();
	}
};

export const RemovedPhone320: Story = {
	name: 'Removed by the counsellor – phone 320',
	args: { removed: true },
	globals: { viewport: { value: 'phone320' } },
	play: async ({ canvasElement }) => {
		const root = canvasElement.ownerDocument.documentElement;
		await expect(root.scrollWidth).toBeLessThanOrEqual(root.clientWidth);
		await expect(within(canvasElement).getByRole('alert')).toBeVisible();
	}
};
