import * as React from 'react';
import { useMemo } from 'react';
import i18n from 'i18next';
import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, fn, userEvent, waitFor, within } from 'storybook/test';
import { Box } from '@mui/material';
import { CallKnockNoticeHost } from './CallKnockNoticeHost';
import {
	createFakeCallKnockTransport,
	FakeCallKnockTransport
} from './fakeCallKnockTransport';
import type { CallKnock } from './callKnockModel';
import {
	forgetKnockBlocks,
	rememberKnockBlock
} from '../knockFallback/knockFallback';
import {
	desktop1440Globals,
	phone390Globals
} from '../../message/messageStoryShell';

/** The conversation of the call on screen, and the room it signals in. */
const CALL_SESSION = 501;
const CALL_ROOM = '!sb-session:matrix.storybook.test';
const SCOPE = { matrixRoomId: CALL_ROOM };
const ROOMS = { [CALL_ROOM]: CALL_SESSION };

/** Names as the server sends them: the chosen username, never a legal name. */
const knock = (
	id: number,
	displayName: string | null,
	sessionId = CALL_SESSION,
	secondsAgo = 20,
	avatarId: string | null = 'magpie'
): CallKnock => ({
	id,
	sessionId,
	displayName,
	status: 'PENDING',
	medium: 'VIDEO',
	/* Relative to now, so the waiting time reads the same on every run. */
	requestedAt: new Date(Date.now() - secondsAgo * 1000).toISOString(),
	avatarId
});

const ONE = [knock(1, 'sonnenblume-27')];
const THREE = [
	knock(1, 'sonnenblume-27'),
	knock(2, 'kiefer-08'),
	knock(3, 'lavendel-13')
];
/** Somebody waiting in the counsellor's OTHER conversation: never shown here. */
const ELSEWHERE = knock(9, 'birke-55', 777);
const THREE_AND_ELSEWHERE = [...THREE, ELSEWHERE];

interface KnockStoryProps {
	knocks: CallKnock[];
	minimised?: boolean;
	playSound: () => void;
	/** Lets a play function reach the fake to assert the decisions. */
	onTransport?: (transport: FakeCallKnockTransport) => void;
	/** The signed-in counsellor whose "Ablehnen" this device remembers (B14). */
	account?: string;
}

/**
 * The notice in a stand-in for the call stage: the real call widget needs
 * Matrix and Element Call, which the knock notice does not care about.
 */
const KnockStory = ({
	knocks,
	minimised = false,
	playSound,
	onTransport,
	account
}: KnockStoryProps) => {
	const transport = useMemo(() => {
		const created = createFakeCallKnockTransport(knocks, ROOMS);
		onTransport?.(created);
		return created;
		// One transport per story render.
		// eslint-disable-next-line react-hooks/exhaustive-deps
	}, []);
	const host = (
		<CallKnockNoticeHost
			minimised={minimised}
			transport={transport}
			scope={SCOPE}
			playSound={playSound}
			account={account}
		/>
	);
	return (
		<Box
			sx={{
				minHeight: '100vh',
				backgroundColor: 'var(--m3-surface-container, #f3edec)',
				p: minimised ? 0 : 3
			}}
		>
			<Box
				data-testid="call-stage"
				sx={
					minimised
						? {
								position: 'fixed',
								right: 12,
								bottom: 'calc(env(safe-area-inset-bottom, 0px) + 12px)',
								width: 'min(220px, 44vw)',
								height: 'min(170px, 32vh)',
								borderRadius: '14px',
								backgroundColor: '#000',
								overflow: 'hidden'
							}
						: {
								position: 'relative',
								width: 'min(720px, 100%)',
								height: 420,
								borderRadius: '16px',
								backgroundColor: '#000',
								overflow: 'hidden',
								mx: 'auto'
							}
				}
			>
				{host}
			</Box>
		</Box>
	);
};

const transports = new WeakMap<object, FakeCallKnockTransport>();

/**
 * ORISO-Frontend#1892 — the counsellor is in a call and somebody knocks
 * through her audio or video direct link (ADR-029 §2). The notice sits inside
 * the call, so she can let the person in without leaving it.
 */
const meta = {
	title: 'Components/Call/Knock notice',
	component: KnockStory,
	tags: ['autodocs'],
	args: {
		knocks: ONE,
		playSound: fn()
	},
	parameters: {
		layout: 'fullscreen',
		docs: {
			description: {
				component:
					'Anklopfen im Anruf (#1892): Die Beraterin sieht im laufenden Anruf, wer anklopft, und entscheidet mit einem Klick — „Einlassen“ oder „Ablehnen“. Bei mehreren Wartenden blättert sie zwischen ihnen und kann „Alle einlassen“. Jeder neue Anklopfende spielt einen kurzen Ton. Ist der Anruf minimiert, sitzt der Hinweis direkt über dem kleinen Anruf. Die Bühne hier ist ein Platzhalter für den echten Anruf.'
			}
		}
	}
} satisfies Meta<typeof KnockStory>;

export default meta;
type Story = StoryObj<typeof meta>;

/** One person is knocking: name, "Einlassen" and "Ablehnen", one chime. */
export const OnePersonKnocking: Story = {
	globals: desktop1440Globals,
	args: { knocks: ONE },
	play: async ({ args, canvas }) => {
		const notice = await canvas.findByTestId('call-knock-notice');
		await waitFor(() =>
			expect(
				within(notice).getByTestId('call-knock-name')
			).toHaveTextContent('sonnenblume-27')
		);
		await expect(args.playSound).toHaveBeenCalledTimes(1);
		await expect(
			within(notice).getByRole('button', {
				name: i18n.t('calls.knock.admit')
			})
		).toBeVisible();
		await expect(
			within(notice).getByRole('button', {
				name: i18n.t('calls.knock.decline')
			})
		).toBeVisible();
		await expect(
			within(notice).queryByTestId('call-knock-admit-all')
		).toBeNull();
		await expect(
			within(notice).queryByTestId('call-knock-next')
		).toBeNull();
	}
};

/**
 * ORISO-Frontend#2237 — the host sees the person's picture and how long they
 * have been waiting. After a minute "Einlassen" wiggles and a soft knock
 * sounds, once per person.
 */
export const WaitingOverAMinute: Story = {
	globals: desktop1440Globals,
	args: { knocks: [knock(1, 'sonnenblume-27', CALL_SESSION, 185, 'fox')] },
	play: async ({ canvas }) => {
		const notice = await canvas.findByTestId('call-knock-notice');
		await expect(
			within(notice).getByTestId('call-knock-avatar')
		).toBeVisible();
		await expect(
			within(notice).getByTestId('call-knock-waiting')
		).toHaveTextContent(i18n.t('calls.knock.waitingFor', { count: 3 }));
		await expect(
			within(notice).getByTestId('call-knock-admit')
		).toHaveAttribute('data-nudge', 'true');
	}
};

/** Three people are waiting: paging between them and "Alle einlassen". */
export const SeveralPeopleKnocking: Story = {
	globals: desktop1440Globals,
	args: { knocks: THREE },
	play: async ({ args, canvas }) => {
		const notice = await canvas.findByTestId('call-knock-notice');
		await expect(
			within(notice).getByTestId('call-knock-position')
		).toHaveTextContent(
			i18n.t('calls.knock.position', { current: 1, total: 3 })
		);
		await waitFor(() =>
			expect(
				within(notice).getByTestId('call-knock-name')
			).toHaveTextContent('sonnenblume-27')
		);
		await expect(args.playSound).toHaveBeenCalledTimes(1);
		await expect(
			within(notice).getByTestId('call-knock-admit-all')
		).toBeVisible();
		await expect(
			within(notice).getByTestId('call-knock-next')
		).toBeVisible();
	}
};

const MINIMISED = [knock(1, 'sonnenblume-27'), knock(2, 'kiefer-08')];

/**
 * The call is minimised (the small view on a phone): the notice docks just
 * above the small call instead of being clipped by it.
 */
export const MinimisedCall: Story = {
	globals: phone390Globals,
	args: { knocks: MINIMISED, minimised: true },
	play: async ({ canvasElement }) => {
		// Portalled to the page, outside the story root.
		const page = within(canvasElement.ownerDocument.body);
		const notice = await page.findByTestId('call-knock-notice');
		await expect(notice).toHaveAttribute('data-placement', 'docked');
		const stage = page.getByTestId('call-stage').getBoundingClientRect();
		const box = notice.getBoundingClientRect();
		await expect(box.bottom).toBeLessThanOrEqual(stage.top);
		await expect(box.left).toBeGreaterThanOrEqual(0);
		await expect(box.right).toBeLessThanOrEqual(window.innerWidth);
	}
};

/** One click lets the person in; the notice goes away. */
export const LetInWithOneClick: Story = {
	globals: desktop1440Globals,
	args: {
		knocks: ONE,
		onTransport: (transport) => transports.set(ONE, transport)
	},
	play: async ({ canvas }) => {
		const notice = await canvas.findByTestId('call-knock-notice');
		await userEvent.click(within(notice).getByTestId('call-knock-admit'));
		await waitFor(() =>
			expect(canvas.queryByTestId('call-knock-notice')).toBeNull()
		);
		await expect(transports.get(ONE)?.decisions).toEqual(['admit:1']);
	}
};

/**
 * B14 (Frank, 8 Dec 2026): the counsellor chose "Störungen verhindern" for
 * this conversation. A knock that still arrives is shown, but silently —
 * no chime, no reminder after a minute — and the notice says until when.
 */
export const BlockedConversationKnocksSilently: Story = {
	name: 'Blocked conversation: shown without sound, "stumm bis" (B14)',
	globals: desktop1440Globals,
	args: { knocks: ONE, account: '@berater-storybook:oriso' },
	beforeEach: () => {
		forgetKnockBlocks();
		rememberKnockBlock(
			'@berater-storybook:oriso',
			CALL_SESSION,
			Date.now() + 30 * 60_000
		);
		return () => forgetKnockBlocks();
	},
	play: async ({ args, canvas }) => {
		const notice = await canvas.findByTestId('call-knock-notice');
		await expect(
			within(notice).getByTestId('call-knock-waiting')
		).toHaveTextContent(/^stumm bis \d\d:\d\d$/);
		await expect(args.playSound).not.toHaveBeenCalled();
		// Still one click to let them in.
		await expect(
			within(notice).getByRole('button', {
				name: i18n.t('calls.knock.admit')
			})
		).toBeVisible();
	}
};

/**
 * FE#2584: "Ablehnen" stays one click; a ready-made reply sits behind its own
 * quiet button, and the person who knocked reads it where they wait.
 */
export const DeclineWithQuickReply: Story = {
	globals: desktop1440Globals,
	args: {
		knocks: ONE,
		onTransport: (transport) => transports.set(ONE, transport)
	},
	play: async ({ canvas }) => {
		const notice = await canvas.findByTestId('call-knock-notice');
		await userEvent.click(
			within(notice).getByRole('button', { name: 'Schnellantwort' })
		);
		await userEvent.click(
			within(notice).getByRole('button', {
				name: 'Bitte rufen Sie später noch einmal an.'
			})
		);
		await userEvent.click(
			within(notice).getByTestId('call-knock-decline-confirm')
		);
		await waitFor(() =>
			expect(transports.get(ONE)?.replies).toEqual([
				{ knockId: 1, reply: { code: 'CALL_LATER', callBackAt: null } }
			])
		);
	}
};

/** The replies open, before anything is sent. */
export const QuickRepliesOpen: Story = {
	globals: desktop1440Globals,
	args: { knocks: ONE },
	play: async ({ canvas }) => {
		await userEvent.click(
			await canvas.findByRole('button', { name: 'Schnellantwort' })
		);
		await userEvent.click(canvas.getByTestId('decline-reply-CANNOT_TALK'));
		await expect(canvas.getByTestId('decline-reply-time')).toBeVisible();
	}
};

/**
 * Keyboard only: page to the second person, turn them down, let the others
 * in at once. Somebody waiting in another conversation is never shown and
 * stays waiting: "Alle einlassen" only works for this call.
 */
export const DecideFromTheKeyboard: Story = {
	globals: desktop1440Globals,
	args: {
		knocks: THREE_AND_ELSEWHERE,
		onTransport: (transport) =>
			transports.set(THREE_AND_ELSEWHERE, transport)
	},
	play: async ({ canvas }) => {
		const notice = await canvas.findByTestId('call-knock-notice');
		const position = () =>
			within(notice).getByTestId('call-knock-position');
		const name = () => within(notice).getByTestId('call-knock-name');

		within(notice).getByTestId('call-knock-next').focus();
		await userEvent.keyboard('{Enter}');
		await expect(position()).toHaveTextContent(
			i18n.t('calls.knock.position', { current: 2, total: 3 })
		);
		await waitFor(() => expect(name()).toHaveTextContent('kiefer-08'));

		// The paging sits in the foot, beside "Alle einlassen" (FE#2926).
		await userEvent.tab();
		await expect(
			within(notice).getByTestId('call-knock-admit-all')
		).toHaveFocus();
		// The card reads top to bottom: "Ton aus" in the head's corner,
		// then the two handsets beside the person (FE#2926).
		within(notice).getByTestId('call-knock-mute').focus();
		await userEvent.tab();
		await expect(
			within(notice).getByTestId('call-knock-decline')
		).toHaveFocus();
		await userEvent.keyboard('{Enter}');
		await waitFor(() =>
			expect(position()).toHaveTextContent(
				i18n.t('calls.knock.position', { current: 2, total: 2 })
			)
		);
		await expect(name()).toHaveTextContent('lavendel-13');

		within(notice).getByTestId('call-knock-admit-all').focus();
		await userEvent.keyboard(' ');
		await waitFor(() =>
			expect(canvas.queryByTestId('call-knock-notice')).toBeNull()
		);
		await expect(transports.get(THREE_AND_ELSEWHERE)?.decisions).toEqual([
			'decline:2',
			`admit-all:matrixRoomId=${encodeURIComponent(CALL_ROOM)}`
		]);
		// The person in the other conversation is still waiting.
		await expect(
			transports
				.get(THREE_AND_ELSEWHERE)
				?.pending()
				.map((k) => k.id)
		).toEqual([9]);
	}
};

/* FE#1134: a light Träger colour; "Ablehnen" is text, "Einlassen" a fill. */
export const OnePersonKnockingYellowTraeger: Story = {
	...OnePersonKnocking,
	parameters: { ...OnePersonKnocking.parameters, orisoSeed: '#f9a825' }
};
