import { Button } from '@mui/material';
import * as React from 'react';
import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, within, userEvent } from 'storybook/test';
import { ModeratorReturnNotice } from '../call/ModeratorReturnNotice';

function Demo({ inCall = false }: { inCall?: boolean }) {
	const [deadline, reset] = React.useState(() => Date.now() + 60000);
	const [result, setResult] = React.useState('');
	if (inCall) return <ModeratorReturnNotice deadline={deadline} inCall />;
	return (
		<section>
			<Button
				variant="outlined"
				onClick={() => {
					setResult('');
					reset(Date.now() + 60000);
				}}
			>
				Vorschau neu starten
			</Button>
			{result ? (
				<p role="status">{result}</p>
			) : (
				<ModeratorReturnNotice
					key={deadline}
					deadline={deadline}
					title="Allgemeine Sozialberatung"
					onReturn={async (video) => {
						setResult(
							video
								? 'Vorschau · Mit Video'
								: 'Vorschau · Nur Audio'
						);
						return true;
					}}
					onEnd={async () => {
						setResult('Vorschau · Anruf und Chat beendet');
						return true;
					}}
				/>
			)}
		</section>
	);
}
export default {
	title: 'Molecules/M3Snackbar/Moderator return',
	component: Demo,
	parameters: { layout: 'padded' }
} satisfies Meta<typeof Demo>;
type Story = StoryObj<typeof Demo>;
export const Chat: Story = { args: { inCall: false } };
export const InCall: Story = {
	args: { inCall: true },
	play: async ({ canvasElement }) => {
		const view = within(canvasElement);
		await expect(await view.findByRole('alert')).toBeVisible();
		await expect(view.getAllByRole('button')).toHaveLength(1);
	}
};
export const Rejoin: Story = {
	args: { inCall: false },
	play: async ({ canvasElement }) => {
		const view = within(canvasElement.ownerDocument.body);
		const button = await view.findByRole('button', {
			name: /Nur Audio|Audio only/i
		});
		await userEvent.click(button);
		await expect(button).not.toBeInTheDocument();
	}
};

export const ConfirmEnd: Story = {
	play: async ({ canvasElement }) => {
		const view = within(canvasElement.ownerDocument.body);
		await userEvent.click(
			await view.findByRole('button', {
				name: /Anruf und Chat|End call and chat/i
			})
		);
		await expect(
			view.getByRole('button', {
				name: /Jetzt für alle|End for everyone now/i
			})
		).toBeVisible();
	}
};
