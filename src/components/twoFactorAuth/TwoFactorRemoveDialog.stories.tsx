import * as React from 'react';
import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, fn, userEvent, waitFor, within } from 'storybook/test';
import { TwoFactorRemoveDialog } from './TwoFactorRemoveDialog';

/**
 * Answers DELETE /service/users/2fa as the user service does since
 * ORISO-Admin#940. Installed during render, before the dialog can submit, and
 * fetch is restored when the story unmounts.
 */
const RemovalBackend = ({
	answer,
	children
}: {
	answer: (otp: string) => number;
	children: React.ReactNode;
}) => {
	const restore = React.useRef<(() => void) | null>(null);
	if (!restore.current) {
		const originalFetch = globalThis.fetch;
		globalThis.fetch = async (input, init) => {
			const request = input instanceof Request ? input : null;
			const { pathname } = new URL(request?.url ?? String(input));
			const method = init?.method ?? request?.method ?? 'GET';
			if (method === 'DELETE' && pathname === '/service/users/2fa') {
				const body = JSON.parse((await request?.text()) || '{}');
				return new Response(null, { status: answer(body.otp ?? '') });
			}
			return originalFetch(input, init);
		};
		restore.current = () => {
			globalThis.fetch = originalFetch;
		};
	}
	React.useEffect(() => () => restore.current?.(), []);
	return <>{children}</>;
};

const withRemovalBackend =
	(answer: (otp: string) => number) => (Story: React.ComponentType) => (
		<RemovalBackend answer={answer}>
			<Story />
		</RemovalBackend>
	);

const dialog = () =>
	within(document.body).findByTestId('two-factor-remove-dialog');

const element = <T extends Element>(host: HTMLElement, selector: string) => {
	const found = host.querySelector<T>(selector);
	if (!found) throw new Error(`Missing ${selector}`);
	return found;
};

const password = (host: HTMLElement) =>
	element<HTMLInputElement>(host, '#two-factor-remove-password');
const code = (host: HTMLElement) =>
	element<HTMLInputElement>(host, '#two-factor-remove-otp');
const primary = (host: HTMLElement) =>
	element<HTMLButtonElement>(host, '.m3Dialog__action--primary');

/** Obvious placeholders: no real password or code in a story. */
const fillAppFactor = async (host: HTMLElement) => {
	await userEvent.type(password(host), 'placeholder-password');
	await userEvent.type(code(host), '123456');
};

const meta = {
	title: 'Components/Dialog/Two-factor removal',
	component: TwoFactorRemoveDialog,
	tags: ['autodocs'],
	args: { type: 'APP', onRemoved: fn(), onCancel: fn() },
	parameters: {
		docs: {
			description: {
				component:
					'Switching two-factor login off — from the settings switch, the setup dialog (also when changing to the other method) or a changed or removed e-mail address. The server removes the factor only with the account password and a code of that factor (ORISO-Admin#940). An e-mail factor first has a code sent to it.'
			}
		}
	}
} satisfies Meta<typeof TwoFactorRemoveDialog>;

export default meta;
type Story = StoryObj<typeof meta>;

/** App factor: password and the authenticator code in one step. */
export const AppFactor: Story = {
	play: async () => {
		const host = await dialog();
		await expect(primary(host)).toBeDisabled();
		await fillAppFactor(host);
		await expect(primary(host)).toBeEnabled();
	}
};

/** E-mail factor: the password first; the server sends a code, then it is asked for. */
export const EmailCodeSent: Story = {
	args: { type: 'EMAIL' },
	decorators: [withRemovalBackend((otp) => (otp ? 200 : 202))],
	play: async ({ args }) => {
		const host = await dialog();
		await expect(host.querySelector('#two-factor-remove-otp')).toBeNull();
		await userEvent.type(password(host), 'placeholder-password');
		await userEvent.click(primary(host));
		await waitFor(() => expect(code(host)).toBeInTheDocument());
		await expect(args.onRemoved).not.toHaveBeenCalled();
	}
};

/** 400: wrong password or code. Nothing is removed. */
export const WrongCode: Story = {
	decorators: [withRemovalBackend(() => 400)],
	play: async ({ args }) => {
		const host = await dialog();
		await fillAppFactor(host);
		await userEvent.click(primary(host));
		// The alert can arrive while the dialog is still fading in; wait for it.
		const alert = await within(host).findByRole('alert');
		await waitFor(() => expect(alert).toBeVisible());
		await expect(args.onRemoved).not.toHaveBeenCalled();
	}
};

/** 429: too many codes or wrong attempts. Nothing is removed. */
export const TooManyAttempts: Story = {
	decorators: [withRemovalBackend(() => 429)],
	play: async ({ args }) => {
		const host = await dialog();
		await fillAppFactor(host);
		await userEvent.click(primary(host));
		// The alert can arrive while the dialog is still fading in; wait for it.
		const alert = await within(host).findByRole('alert');
		await waitFor(() => expect(alert).toBeVisible());
		await expect(args.onRemoved).not.toHaveBeenCalled();
	}
};
