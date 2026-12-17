import * as React from 'react';
import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, fireEvent, userEvent, waitFor } from 'storybook/test';
import { WaitingAreaCountdown } from './WaitingAreaCountdown';
import {
	expectCaptionClear,
	expectRingVisible,
	expectOverdueClockOnOneRow
} from './waitingClockStoryChecks';
import { computeOrisoPalette } from '../../../utils/theme/orisoScheme';
import { phone375Globals } from '../../message/messageStoryShell';

const WELCOME =
	'Hallo und herzlich willkommen! Schön, dass du da bist. Mach es dir bequem — ich öffne den Raum pünktlich für uns alle.';

const RULES = [
	'Was hier geteilt wird, bleibt unter uns. So kann jede:r offen sprechen, ohne sich Sorgen machen zu müssen.',
	'Es gibt kein Muss. Erzähl nur, was sich für dich richtig anfühlt — zuhören ist genauso wertvoll.',
	'Jede Nachricht bekommt Raum. Wir antworten mit Respekt und ohne Bewertung.',
	'Wenn es dir gerade nicht gut geht, sag es gern. Deine Beratung und die Gruppe sind für dich da.'
];

const meta = {
	title: 'GroupChat/WaitingAreaCountdown',
	component: WaitingAreaCountdown,
	tags: ['autodocs'],
	parameters: {
		layout: 'centered',
		docs: {
			description: {
				component:
					'Waiting dial with a seven-day arc. Days, hours and minutes give way to seconds in the last minute. Open the dial to read the greeting and rules. After the start the elapsed minutes and seconds are shown with a plus sign.'
			}
		}
	},
	decorators: [
		// `phoneFrame` swaps the desktop-sized white box for a 375 px one, so the
		// mobile story is measured in the width Frank reviewed.
		(Story, context) => (
			<div
				style={
					context.parameters.phoneFrame
						? {
								width: 375,
								maxWidth: 'calc(100vw - 32px)',
								boxSizing: 'border-box',
								background: 'var(--m3-surface)',
								padding: '16px 16px 12px',
								borderRadius: 20,
								border: '1px solid var(--m3-outline-variant)'
							}
						: {
								width: 720,
								boxSizing: 'border-box',
								maxWidth: 'calc(100vw - 32px)',
								background: 'var(--m3-surface)',
								padding: '30px 36px 18px',
								borderRadius: 20,
								border: '1px solid var(--m3-outline-variant)'
							}
				}
			>
				<Story />
			</div>
		)
	]
} satisfies Meta<typeof WaitingAreaCountdown>;

export default meta;
type Story = StoryObj<typeof meta>;

const expectFlipFocus: Story['play'] = async ({ canvas, canvasElement }) => {
	const findOpen = () =>
		canvas.findByRole('button', {
			name: 'Uhr umdrehen, Begrüßung und Netiquette lesen'
		});
	const findClose = () =>
		canvas.findByRole('button', { name: 'Zurück zur Uhr' });
	const open = await findOpen();
	await expect(open).not.toHaveFocus();
	open.focus();
	await userEvent.keyboard(' ');

	const close = await findClose();
	const focusedBack = close.ownerDocument.activeElement === close;
	close.focus();
	await userEvent.keyboard('{Enter}');

	const reopened = await findOpen();
	await expect({
		focusedBack,
		focusedFront: reopened.ownerDocument.activeElement === reopened
	}).toEqual({ focusedBack: true, focusedFront: true });

	// Dispatch clicks without keydown or pointer-down changing browser focus.
	await fireEvent.click(reopened, { detail: 0 });
	const syntheticClose = await findClose();
	await expect(syntheticClose).toHaveFocus();
	await fireEvent.click(syntheticClose, { detail: 0 });
	const pointerOpen = await findOpen();
	await expect(pointerOpen).toHaveFocus();

	const sentinel = canvasElement.ownerDocument.createElement('button');
	sentinel.type = 'button';
	sentinel.textContent = 'Focus sentinel';
	canvasElement.append(sentinel);
	try {
		sentinel.focus();
		await expect(sentinel).toHaveFocus();
		await fireEvent.click(pointerOpen, { detail: 1 });
		const pointerClose = await findClose();
		await expect(sentinel).toHaveFocus();
		await fireEvent.click(pointerClose, { detail: 1 });
		await findOpen();
		await expect(sentinel).toHaveFocus();

		const timer = canvas.getByRole('timer');
		const timerLabel = timer.getAttribute('aria-label');
		await waitFor(
			() => expect(timer.getAttribute('aria-label')).not.toBe(timerLabel),
			{ timeout: 2500 }
		);
		await expect(sentinel).toHaveFocus();
	} finally {
		sentinel.remove();
	}
};

export const Future4a: Story = {
	args: {
		plannedStart: new Date(
			Date.now() + (2 * 86400 + 3 * 3600 + 21 * 60 + 50) * 1000
		),
		welcomeText: WELCOME,
		rules: RULES,
		calendarSlot: (
			<button
				type="button"
				style={{
					background: 'var(--m3-primary-fixed, #fbdddd)',
					color: 'var(--m3-on-primary-fixed-variant, #8c1513)',
					border: 'none',
					borderRadius: 20,
					padding: '10px 18px',
					fontFamily: 'inherit',
					fontSize: 13,
					fontWeight: 600,
					cursor: 'pointer'
				}}
			>
				Zum Kalender hinzufügen
			</button>
		)
	},
	play: expectFlipFocus
};

export const Overdue4b: Story = {
	args: {
		plannedStart: new Date(Date.now() - 252 * 1000),
		welcomeText: WELCOME,
		rules: RULES
	}
};

/** Long delays must stay legible on a single line (#1499). */
export const Overdue3Digits: Story = {
	args: {
		plannedStart: new Date(Date.now() - (140 * 60 + 7) * 1000),
		welcomeText: WELCOME,
		rules: RULES
	},
	play: async ({ canvasElement }) => {
		await expectOverdueClockOnOneRow(canvasElement, 3);
		await expectCaptionClear(canvasElement);
		await expectRingVisible(canvasElement);
	}
};

export const Overdue3DigitsMobile: Story = {
	args: {
		...Overdue3Digits.args,
		gap: 12
	},
	globals: phone375Globals,
	parameters: { phoneFrame: true },
	play: async ({ canvasElement }) => {
		await expectOverdueClockOnOneRow(canvasElement, 3);
		await expectCaptionClear(canvasElement);
	}
};

/**
 * The clock under other Träger brands (#1499). Ring and "+" are the brand
 * colour: `--oriso-primary-text`, falling back to `--m3-primary`.
 *
 * Before #1528, #b4ddee had no `--oriso-primary-text` and its hands read at
 * about 1.1:1; the palette now emits a legible tone, so no override here.
 */
const TRAEGER_2_SEED = '#b4ddee';

const Brand = ({
	seed,
	children
}: {
	seed: string;
	children: React.ReactNode;
}) => {
	const { tokens } = computeOrisoPalette({ primary: seed }, 'light');
	return <div style={tokens as React.CSSProperties}>{children}</div>;
};

const lightBrand = (Story: React.ComponentType) => (
	<Brand seed={TRAEGER_2_SEED}>
		<Story />
	</Brand>
);

export const LightBrandOverdue: Story = {
	args: {
		plannedStart: new Date(Date.now() - (140 * 60 + 7) * 1000),
		welcomeText: WELCOME,
		rules: RULES
	},
	decorators: [lightBrand],
	play: async ({ canvasElement }) => {
		await expectOverdueClockOnOneRow(canvasElement, 3);
		await expectCaptionClear(canvasElement);
		await expectRingVisible(canvasElement);
	}
};

export const LightBrandFuture: Story = {
	args: {
		plannedStart: new Date(
			Date.now() + (2 * 86400 + 3 * 3600 + 21 * 60 + 50) * 1000
		),
		welcomeText: WELCOME,
		rules: RULES
	},
	decorators: [lightBrand],
	play: async ({ canvasElement }) => {
		await expectRingVisible(canvasElement);
	}
};

/** A dark brand other than red: the fallback alone is enough here. */
export const GreenBrandOverdue: Story = {
	args: LightBrandOverdue.args,
	decorators: [
		(Story) => (
			<Brand seed="#2e7d32">
				<Story />
			</Brand>
		)
	],
	play: async ({ canvasElement }) => {
		await expectRingVisible(canvasElement);
	}
};

export const MinutesRemaining: Story = {
	args: {
		plannedStart: new Date(12 * 60_000),
		nowMs: 0,
		fitHeight: 480,
		welcomeText: WELCOME,
		rules: RULES
	},
	play: async ({ canvasElement }) => {
		const dial = canvasElement.querySelector('.waitingClock__dial')!;
		await expect(
			dial.querySelector('.waitingClock__secondHand')
		).toBeNull();
		await expect(dial.getAnimations({ subtree: true })).toHaveLength(0);
	}
};

export const MobileFit: Story = {
	args: {
		plannedStart: new Date(
			Date.now() + (2 * 86400 + 3 * 3600 + 21 * 60 + 50) * 1000
		),
		welcomeText: WELCOME,
		rules: RULES,
		gap: 12
	},
	globals: phone375Globals,
	parameters: {
		phoneFrame: true
	}
};

export const FinalMinute: Story = {
	args: {
		plannedStart: new Date(45000),
		nowMs: 0,
		rules: RULES,
		welcomeText: WELCOME
	},
	play: async ({ canvas }) => {
		await expect(canvas.getByText('45 Sekunden')).toBeVisible();
	}
};

export const DarkDial: Story = {
	args: Future4a.args,
	globals: { scheme: 'dark' },
	play: async ({ canvasElement }) => expectRingVisible(canvasElement)
};

export const CompactLongDelay: Story = {
	args: {
		plannedStart: new Date(0),
		nowMs: 1000 * 60 * 1000,
		fitHeight: 160,
		rules: RULES
	},
	globals: phone375Globals,
	parameters: { phoneFrame: true },
	play: async ({ canvasElement }) => {
		await expectOverdueClockOnOneRow(canvasElement, 4);
		await expectCaptionClear(canvasElement);
	}
};
