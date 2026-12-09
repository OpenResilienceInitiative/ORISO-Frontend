import * as React from 'react';
import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect } from 'storybook/test';
import { Box, Typography } from '@mui/material';
import PlayArrowRoundedIcon from '@mui/icons-material/PlayArrowRounded';
import { Button, BUTTON_TYPES } from '../button/Button';
import { registrationMd3 } from '../registration/registrationDesign/registrationDesign';
import { OrisoTone, playOrisoTone } from '../../utils/sound/orisoTones';

/**
 * Tones only (Frank, 9 Dec 2026): every ORISO announcement is one of these
 * tones. Buttons: the ORISO `Button` (Storybook FORMS/Button), secondary. No speech, no audio files; each is made in the browser. Press a
 * button to hear it. The words always stay on the page.
 */
const TONES: ReadonlyArray<{ tone: OrisoTone; name: string; where: string }> = [
	{
		tone: 'question',
		name: 'Frage',
		where: 'Warteschlange: „Sind Sie noch da?“ nach 2:30 min'
	},
	{
		tone: 'notice',
		name: 'Hinweis',
		where: 'Warteschlange: Platz pausiert · Termin-Alarm: jede Minute'
	},
	{
		tone: 'urgent',
		name: 'Dringend',
		where: 'Warteschlange: letzte Minute · Termin-Alarm: noch 1 Minute'
	},
	{
		tone: 'ready',
		name: 'Bereit',
		where: 'Warteschlange: jemand ist für Sie da (auch bei „Ton aus“)'
	},
	{
		tone: 'tick',
		name: 'Tick',
		where: 'Termin-Alarm: eingeschaltet, letzte Minute alle 5 s'
	},
	{ tone: 'start', name: 'Start', where: 'Termin-Alarm: es geht los' },
	{ tone: 'breatheIn', name: 'Einatmen', where: 'Atemhilfe' },
	{ tone: 'breatheHold', name: 'Halten', where: 'Atemhilfe' },
	{ tone: 'breatheOut', name: 'Ausatmen', where: 'Atemhilfe' },
	{ tone: 'breatheRest', name: 'Ruhe', where: 'Atemhilfe' }
];

const ToneBoard = () => {
	const [last, setLast] = React.useState('');
	return (
		<Box sx={{ maxWidth: 560, p: 2, color: registrationMd3.onSurface }}>
			<Typography component="h1" variant="h6" sx={{ mb: 1 }}>
				ORISO-Töne
			</Typography>
			<Typography sx={{ mb: 2, color: registrationMd3.onSurfaceVariant }}>
				Ein kurzer, freundlicher Ton pro Ereignis. Keine Sprache, keine
				Dateien.
			</Typography>
			<Box component="ul" sx={{ listStyle: 'none', p: 0, m: 0 }}>
				{TONES.map(({ tone, name, where }) => (
					<Box
						component="li"
						key={tone}
						sx={{
							display: 'flex',
							alignItems: 'center',
							gap: 2,
							py: 1
						}}
					>
						<Button
							item={{
								type: BUTTON_TYPES.SECONDARY,
								label: name
							}}
							customIcon={<PlayArrowRoundedIcon aria-hidden />}
							buttonHandle={() =>
								setLast(
									playOrisoTone(tone)
										? `${name} gespielt`
										: `${name}: kein Ton in diesem Browser`
								)
							}
						>
							{name}
						</Button>
						<Typography
							variant="body2"
							sx={{ color: registrationMd3.onSurfaceVariant }}
						>
							{where}
						</Typography>
					</Box>
				))}
			</Box>
			<Typography role="status" variant="body2" sx={{ mt: 2 }}>
				{last}
			</Typography>
		</Box>
	);
};

const meta = {
	component: ToneBoard,
	parameters: { layout: 'padded' }
} satisfies Meta<typeof ToneBoard>;

export default meta;
type Story = StoryObj<typeof meta>;

/** Every tone, one button each. Press to listen. */
export const AllTones: Story = {
	play: async ({ canvas, userEvent }) => {
		await expect(canvas.getAllByRole('button')).toHaveLength(TONES.length);
		await userEvent.click(canvas.getByRole('button', { name: 'Bereit' }));
		await expect(canvas.getByRole('status')).toHaveTextContent(/^Bereit/);
	}
};
