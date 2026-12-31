import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, fn, userEvent } from 'storybook/test';
import type { RestoreAccountOutcome } from '../../api/apiPostRestoreAccount';
import { AccountRestoreOffer } from './AccountRestoreOffer';
import './login.styles.scss';

/** A restore request that answers with `outcome`, as the server would. */
const answering = (outcome: RestoreAccountOutcome) =>
	fn(
		async (
			_username: string,
			_password: string,
			_otp?: string
		): Promise<RestoreAccountOutcome> => outcome
	);

/**
 * ORISO-Frontend#3064: shown on the login screen under "this account was
 * deleted". An advice seeker who deleted their own account takes that back
 * with the user name and password already typed into the form.
 */
const meta = {
	component: AccountRestoreOffer,
	args: {
		username: 'anna',
		password: 'a-password-of-anna',
		onRestored: fn(),
		onSecondFactorRequired: fn(),
		restoreAccount: answering('restored')
	}
} satisfies Meta<typeof AccountRestoreOffer>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Offer: Story = {
	play: async ({ canvas, args }) => {
		await userEvent.click(canvas.getByRole('button'));
		await expect(args.restoreAccount).toHaveBeenCalledWith(
			'anna',
			'a-password-of-anna',
			undefined
		);
		await expect(args.onRestored).toHaveBeenCalled();
	}
};

/** The server refused: the period has ended, or the details are not right. */
export const Refused: Story = {
	args: { restoreAccount: answering('rejected') },
	play: async ({ canvas, args }) => {
		await userEvent.click(canvas.getByRole('button'));
		await expect(canvas.getByRole('status')).not.toBeEmptyDOMElement();
		await expect(args.onRestored).not.toHaveBeenCalled();
	}
};

/** The account has a second factor: the login form shows its code field. */
export const SecondFactorRequired: Story = {
	args: { restoreAccount: answering('secondFactorRequired') },
	play: async ({ canvas, args }) => {
		await userEvent.click(canvas.getByRole('button'));
		await expect(args.onSecondFactorRequired).toHaveBeenCalled();
	}
};

/** While the login itself is running, nothing can be started. */
export const LoginBusy: Story = {
	args: { disabled: true },
	play: async ({ canvas }) => {
		await expect(canvas.getByRole('button')).toBeDisabled();
	}
};
