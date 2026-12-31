import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, waitFor, within } from 'storybook/test';
import { CentreLegalBlockPopUp } from './CentreLegalBlockPopUp';

const meta = {
	title: 'Registration/Centre blocked for legal texts',
	component: CentreLegalBlockPopUp,
	parameters: {
		layout: 'fullscreen',
		docs: {
			description: {
				component:
					'#3068: a link names a counselling centre that has not published its own privacy policy, imprint and consent text. The registration does not offer that centre and says why with the error pop-up of the app (`errorSnackbarEntry`); it stays until it is closed.'
			}
		}
	},
	args: { blocked: true }
} satisfies Meta<typeof CentreLegalBlockPopUp>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Blocked: Story = {
	play: async ({ canvasElement }) => {
		const popUp = await within(canvasElement.ownerDocument.body).findByRole(
			'alert'
		);
		// It fades in.
		await waitFor(() => expect(popUp).toBeVisible());
	}
};
