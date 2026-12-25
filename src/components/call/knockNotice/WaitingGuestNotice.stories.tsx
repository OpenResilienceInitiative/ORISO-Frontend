import * as React from 'react';
import { useMemo } from 'react';
import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, fn, userEvent, waitFor, within } from 'storybook/test';
import { Box, Typography } from '@mui/material';
import { WaitingGuestNotice } from './WaitingGuestNoticeHost';
import {
	createFakeCallKnockTransport,
	FakeCallKnockTransport
} from './fakeCallKnockTransport';
import type { CallKnock } from './callKnockModel';
import type { WaitingConversation } from './waitingGuests';
import {
	forgetKnockBlocks,
	rememberDeclinePreference
} from '../knockFallback/knockFallback';
import {
	desktop1440Globals,
	phone390Globals
} from '../../message/messageStoryShell';

const SESSION = 294;
const CONVERSATION: WaitingConversation = {
	sessionId: SESSION,
	roomId: '!sb-session:matrix.storybook.test',
	isVideo: true,
	path: `/sessions/consultant/sessionView/!sb-session:matrix.storybook.test/${SESSION}`
};

const knock = (secondsAgo: number): CallKnock => ({
	id: 86,
	sessionId: SESSION,
	displayName: 'giraffe_alva_3914',
	status: 'PENDING',
	medium: 'VIDEO',
	/* Relative to now, so the waiting time reads the same on every run. */
	requestedAt: new Date(Date.now() - secondsAgo * 1000).toISOString(),
	avatarId: 'giraffe'
});

const JUST_ARRIVED = [knock(20)];
/** B14: UserService#1891 confirms a conversation of its own — the message is offered. */
const OWN_CONVERSATION: CallKnock[] = [
	{ ...knock(20), appointmentConversation: false }
];
const WAITING_LONGER = [knock(150)];

interface StoryProps {
	knocks: CallKnock[];
	onEnterCall: (conversation: WaitingConversation) => Promise<boolean>;
	playSound: () => void;
	onTransport?: (transport: FakeCallKnockTransport) => void;
	/** B14: the signed-in counsellor whose block and last decline are kept. */
	account?: string;
	/** B14: where the message from a refusal goes (a spy here, the chat in the app). */
	sendDeclineMessage?: (knock: CallKnock, message: string) => Promise<void>;
}

/** The notice over a stand-in for any page of the app: no call is running. */
const WaitingGuestStory = ({
	knocks,
	onEnterCall,
	playSound,
	onTransport,
	account,
	sendDeclineMessage
}: StoryProps) => {
	const transport = useMemo(() => {
		const created = createFakeCallKnockTransport(knocks);
		onTransport?.(created);
		return created;
		// One transport per story render.
		// eslint-disable-next-line react-hooks/exhaustive-deps
	}, []);
	return (
		<Box
			data-testid="page"
			sx={{
				minHeight: '100vh',
				backgroundColor: 'var(--m3-surface-container, #f3edec)',
				p: 3
			}}
		>
			<Typography component="h1" sx={{ fontSize: 24, m: 0 }}>
				Ihr Überblick
			</Typography>
			<WaitingGuestNotice
				conversations={[CONVERSATION]}
				onEnterCall={onEnterCall}
				transport={transport}
				playSound={playSound}
				account={account}
				sendDeclineMessage={sendDeclineMessage}
			/>
		</Box>
	);
};

const transports = new WeakMap<object, FakeCallKnockTransport>();

/**
 * P0 (Frank, 25 Nov 2026) — somebody came through an audio or video
 * Direkteinladung without a date and waits, but no call is running. The
 * counsellor sees who waits wherever she is in the app; one click starts the
 * call of that conversation and lets the person in.
 */
const meta = {
	title: 'Components/Call/Knock notice/Nobody in a call yet',
	component: WaitingGuestStory,
	tags: ['autodocs'],
	args: {
		knocks: JUST_ARRIVED,
		onEnterCall: fn(async () => true),
		playSound: fn()
	},
	parameters: {
		layout: 'fullscreen',
		docs: {
			description: {
				component:
					'Anklopfen, bevor ein Anruf läuft: Öffnet jemand eine Direkteinladung (Audio oder Video) ohne Termin, wartet die Person, und es gibt noch keinen Anruf, in dem die Beraterin sie einlassen könnte. Derselbe Hinweis „Wartende Personen“ erscheint deshalb unten rechts auf jeder Seite der App. „Anruf starten und einlassen“ öffnet das Gespräch, startet den Anruf und lässt die Person ein; „Ablehnen“ startet nichts. Sobald ein Anruf läuft, übernimmt der Hinweis im Anruf (Story „Knock notice“).'
			}
		}
	}
} satisfies Meta<typeof WaitingGuestStory>;

export default meta;
type Story = StoryObj<typeof meta>;

/** Somebody just arrived: the notice sits in the corner of the page. */
export const SomebodyWaits: Story = {
	globals: desktop1440Globals,
	play: async ({ canvas }) => {
		const notice = await canvas.findByTestId('call-knock-notice');
		await expect(notice).toHaveAttribute('data-placement', 'page');
		await expect(
			within(notice).getByTestId('call-knock-name')
		).toHaveTextContent('giraffe_alva_3914');
		// The handset's name says that it starts the call too.
		await expect(
			within(notice).getByTestId('call-knock-admit')
		).toHaveAttribute('aria-label', 'Anruf starten und einlassen');
		const box = notice.getBoundingClientRect();
		await expect(box.right).toBeLessThanOrEqual(window.innerWidth);
		await expect(box.bottom).toBeLessThanOrEqual(window.innerHeight);
	}
};

/** Waiting for more than a minute: the waiting time is spelled out. */
export const WaitingForMinutes: Story = {
	globals: desktop1440Globals,
	args: { knocks: WAITING_LONGER }
};

/** On a phone the notice stays inside the screen, above the bottom bar. */
export const OnAPhone: Story = {
	globals: phone390Globals,
	play: async ({ canvas }) => {
		const box = (
			await canvas.findByTestId('call-knock-notice')
		).getBoundingClientRect();
		await expect(box.left).toBeGreaterThanOrEqual(0);
		await expect(box.right).toBeLessThanOrEqual(window.innerWidth);
		await expect(box.bottom).toBeLessThanOrEqual(window.innerHeight);
	}
};

/** One click: the call of that conversation starts and the person is let in. */
export const StartCallAndLetIn: Story = {
	globals: desktop1440Globals,
	args: {
		knocks: JUST_ARRIVED,
		onTransport: (transport) => transports.set(JUST_ARRIVED, transport)
	},
	play: async ({ args, canvas }) => {
		const notice = await canvas.findByTestId('call-knock-notice');
		await userEvent.click(within(notice).getByTestId('call-knock-admit'));
		await expect(args.onEnterCall).toHaveBeenCalledWith(CONVERSATION);
		await waitFor(() =>
			expect(canvas.queryByTestId('call-knock-notice')).toBeNull()
		);
		await expect(transports.get(JUST_ARRIVED)?.decisions).toEqual([
			'admit:86'
		]);
	}
};

/* ---------- B14 (Frank, 8 Dec 2026): mute, then decline with a message ---------- */

const COUNSELLOR = '@berater-storybook:oriso';
const AGAIN: CallKnock[] = [{ ...knock(5), id: 87 }];
const b14Transports = new WeakMap<object, FakeCallKnockTransport>();

/**
 * Somebody knocks while the counsellor is busy: "Ton aus" silences it at
 * once. "Ablehnen" opens the area: an optional message (placeholder "Kann
 * gerade nicht") and "Störungen verhindern" with − and +. The message goes
 * to the person's chat; for the chosen minutes the person cannot knock
 * again, and a knock that still arrives is shown without sound.
 */
export const MuteThenDeclineWithMessage: Story = {
	name: '"Ton aus", then decline with a message and 30 min (B14)',
	globals: desktop1440Globals,
	args: {
		knocks: OWN_CONVERSATION,
		account: COUNSELLOR,
		sendDeclineMessage: fn(async () => undefined),
		onTransport: (transport) => b14Transports.set(AGAIN, transport)
	},
	beforeEach: () => {
		forgetKnockBlocks();
		rememberDeclinePreference(COUNSELLOR, {
			message: '',
			choice: 0,
			emergency: false
		});
		return () => forgetKnockBlocks();
	},
	play: async ({ args, canvas }) => {
		const notice = await canvas.findByTestId('call-knock-notice');
		await expect(args.playSound).toHaveBeenCalledTimes(1);
		const mute = within(notice).getByTestId('call-knock-mute');
		await userEvent.click(mute);
		await expect(mute).toHaveAttribute('aria-pressed', 'true');

		await userEvent.click(within(notice).getByTestId('call-knock-decline'));
		const area = await canvas.findByTestId('call-knock-decline-area');
		const message = within(area).getByRole('textbox', {
			name: 'Nachricht (optional)'
		});
		await expect(message).toHaveAttribute(
			'placeholder',
			'Kann gerade nicht'
		);
		await userEvent.type(message, 'Bin in 10 Minuten da');
		for (let i = 0; i < 3; i += 1)
			await userEvent.click(
				within(area).getByRole('button', { name: 'Länger' })
			);
		await expect(
			within(area).getByTestId('call-knock-quiet-value')
		).toHaveTextContent('30 Min.');
		await userEvent.click(
			within(area).getByTestId('call-knock-decline-confirm')
		);
		await waitFor(() =>
			expect(args.sendDeclineMessage).toHaveBeenCalledWith(
				expect.objectContaining({ id: 86 }),
				'Bin in 10 Minuten da'
			)
		);
		await waitFor(() =>
			expect(canvas.queryByTestId('call-knock-notice')).toBeNull()
		);

		// The same person knocks again anyway: shown, but without sound.
		b14Transports.get(AGAIN)?.setPending(AGAIN);
		const again = await canvas.findByTestId('call-knock-notice');
		await expect(
			within(again).getByTestId('call-knock-waiting')
		).toHaveTextContent(/^stumm bis \d\d:\d\d$/);
		await expect(args.playSound).toHaveBeenCalledTimes(1);
	}
};

const SECOND_KNOCK: CallKnock[] = [
	...OWN_CONVERSATION,
	{ ...knock(3), id: 88, displayName: 'koala_ben_2210', avatarId: 'koala' }
];

/**
 * Review (9 Dec 2026): somebody else knocks while the decline area is open.
 * The area closes, the notice says a message is not possible now (announced,
 * the region was there all along), and the focus is on "Ablehnen".
 */
export const DeclineAreaClosedBySecondKnock: Story = {
	name: 'Decline area closes when a second person knocks (B14)',
	globals: desktop1440Globals,
	args: {
		knocks: OWN_CONVERSATION,
		account: COUNSELLOR,
		sendDeclineMessage: fn(async () => undefined),
		onTransport: (transport) => b14Transports.set(SECOND_KNOCK, transport)
	},
	beforeEach: () => {
		forgetKnockBlocks();
		rememberDeclinePreference(COUNSELLOR, {
			message: '',
			choice: 0,
			emergency: false
		});
	},
	play: async ({ canvas }) => {
		await userEvent.click(await canvas.findByTestId('call-knock-decline'));
		const area = await canvas.findByTestId('call-knock-decline-area');
		await userEvent.type(
			within(area).getByRole('textbox', { name: 'Nachricht (optional)' }),
			'Bin gleich da'
		);
		b14Transports.get(SECOND_KNOCK)?.setPending(SECOND_KNOCK);
		await waitFor(() =>
			expect(canvas.queryByTestId('call-knock-decline-area')).toBeNull()
		);
		await expect(canvas.getByRole('status')).toHaveTextContent(
			'Eine Nachricht ist hier gerade nicht mehr möglich.'
		);
		await waitFor(() =>
			expect(canvas.getByTestId('call-knock-decline')).toHaveFocus()
		);
	}
};

/** The decline area as it opens, with the last text and minutes offered again. */
export const DeclineAreaOpen: Story = {
	name: 'Decline area open, last choice offered again (B14)',
	globals: desktop1440Globals,
	args: {
		knocks: OWN_CONVERSATION,
		account: COUNSELLOR,
		sendDeclineMessage: fn(async () => undefined)
	},
	beforeEach: () => {
		forgetKnockBlocks();
		rememberDeclinePreference(COUNSELLOR, {
			message: 'Bin in 10 Minuten da',
			choice: 30,
			emergency: false
		});
	},
	play: async ({ canvas }) => {
		await userEvent.click(await canvas.findByTestId('call-knock-decline'));
		const area = await canvas.findByTestId('call-knock-decline-area');
		await expect(
			within(area).getByRole('textbox', { name: 'Nachricht (optional)' })
		).toHaveValue('Bin in 10 Minuten da');
		await expect(
			within(area).getByTestId('call-knock-quiet-value')
		).toHaveTextContent('30 Min.');
	}
};

export const DeclineAreaOpenPhone: Story = {
	...DeclineAreaOpen,
	name: 'Decline area open (B14) · phone 390',
	globals: phone390Globals
};
