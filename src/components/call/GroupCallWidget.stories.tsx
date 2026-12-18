import i18n from 'i18next';
import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, userEvent, waitFor, within } from 'storybook/test';
import { APP_ORISO_FIGMA_URL } from '../storybookDesignLinks';
import { phone390Globals } from '../message/messageStoryShell';
import { appConfig, setAppConfig } from '../../utils/appConfig';
import {
	GroupCallStoryHarness,
	type GroupCallStoryMode
} from './__storybook__/groupCallHarness';
import './GroupCallWidget.scss';

/**
 * Storybook MCP target for Element Call / group video call UI review.
 * Renders the real `GroupCallWidget` with Storybook-only CallManager seeding
 * and a fake Matrix client — no Matrix, LiveKit, Keycloak, or backend calls.
 */
/**
 * These stories drive the host's own corner buttons. The call design's host
 * chrome (S2, on by default) hands them to the call; `HostChromeActiveCall`
 * below covers that side.
 */
const withHostChrome = (hostChrome: boolean) => () => {
	const previous = appConfig;
	setAppConfig({
		...(previous ?? {}),
		calls: { ...(previous?.calls ?? {}), hostChrome }
	} as typeof appConfig);
	return () => setAppConfig(previous);
};

const meta = {
	title: 'Components/Call/GroupCallWidget',
	component: GroupCallStoryHarness,
	tags: ['autodocs'],
	beforeEach: withHostChrome(false),
	parameters: {
		layout: 'fullscreen',
		design: {
			type: 'figma',
			url: APP_ORISO_FIGMA_URL
		},
		docs: {
			description: {
				component:
					'Storybook MCP target for Element Call / video call interface review. Uses the production `GroupCallWidget` with deterministic CallManager fixtures and a fake Matrix client. Safe dummy origins only (`call.storybook.test`, `matrix.storybook.test`) — no real tokens, room IDs, or backend connections.'
			}
		}
	},
	argTypes: {
		mode: {
			control: 'select',
			options: [
				'incoming',
				'connecting',
				'active',
				'secondCall'
			] satisfies GroupCallStoryMode[],
			description: 'Deterministic call UI state seeded via CallManager'
		}
	}
} satisfies Meta<typeof GroupCallStoryHarness>;

export default meta;
type Story = StoryObj<typeof meta>;

/**
 * Incoming Element Call group ring — the card in the call language
 * (FE#1904), portalled to `<body>` with no backdrop.
 */
export const IncomingCall: Story = {
	args: { mode: 'incoming' },
	play: async ({ canvasElement }) => {
		const page = within(canvasElement.ownerDocument.body);
		const card = await page.findByRole('alertdialog');
		// The card slides in; wait for it to settle.
		await waitFor(() =>
			expect(
				within(card).getByRole('button', {
					name: i18n.t('calls.answer')
				})
			).toBeVisible()
		);
		await expect(
			within(card).getByRole('button', { name: i18n.t('calls.decline') })
		).toBeVisible();
		expect(
			canvasElement.ownerDocument.querySelector('.call-modal-backdrop')
		).toBeNull();
	}
};

/**
 * Setting up / connecting — room membership remains invited and the
 * Storybook-only join never resolves, so the real host stays connecting.
 */
/*
 * B2: "Connecting…" opens in the call's own box — the size and place the call
 * then fills — instead of a 420×174 card in the corner of the stage. The
 * smallest call box is 180 px high (`GROUP_MIN`), taller than that card.
 */
const expectConnectingInCallBox = async (canvasElement: HTMLElement) => {
	await waitFor(() => {
		const box = canvasElement.querySelector<HTMLElement>(
			'.element-call-container--connecting'
		);
		expect(box).toBeTruthy();
		expect(box!.querySelector('.connecting-popup')).toBeTruthy();
		expect(box!.getBoundingClientRect().height).toBeGreaterThanOrEqual(180);
		expect(canvasElement.querySelector('.element-call-iframe')).toBeFalsy();
	});
};

export const Connecting: Story = {
	args: { mode: 'connecting' },
	play: async ({ canvasElement }) => expectConnectingInCallBox(canvasElement)
};

/** B2: on a phone the box is the whole screen from the first frame. */
export const ConnectingPhone: Story = {
	args: { mode: 'connecting' },
	globals: phone390Globals,
	play: async ({ canvasElement }) => expectConnectingInCallBox(canvasElement)
};

/**
 * Active call — Element Call iframe URL built against `call.storybook.test`
 * (non-resolving host; blank iframe frame is expected).
 */
export const ActiveCall: Story = {
	args: { mode: 'active' },
	play: async ({ canvasElement }) => {
		await waitFor(
			() => {
				const iframe = canvasElement.querySelector(
					'.element-call-iframe'
				) as HTMLIFrameElement | null;
				expect(iframe).toBeTruthy();
				const iframeUrl = new URL(iframe?.getAttribute('src') || '');
				expect(iframeUrl.origin).toBe('https://call.storybook.test');
				expect(iframeUrl.pathname).toBe('/room');
				expect(iframeUrl.hash).toContain(
					'roomId=%21sb-element-call%3Amatrix.storybook.test'
				);
				expect(iframeUrl.hash).not.toContain('accessToken');
				// The visible chat outside the desktop call must still accept clicks.
				expect(
					canvasElement.querySelector('.call-modal-backdrop')
				).toBeNull();
				expect(
					canvasElement.querySelector(
						'button.element-call-fullscreen[aria-label]'
					)
				).toBeTruthy();
				expect(
					canvasElement.querySelector(
						'button.element-call-close[aria-label]'
					)
				).toBeTruthy();
				expect(
					canvasElement
						.querySelector('button.element-call-close')
						?.getAttribute('aria-label')
				).toBe(i18n.t('calls.group.close'));
			},
			{ timeout: 5000 }
		);
	}
};

/**
 * Active call put aside into the dock (FE#1904): the iframe stays mounted
 * but hidden, and the dock brings the full view back.
 */
export const ActiveCallMinimized: Story = {
	args: { mode: 'active' },
	play: async ({ canvasElement }) => {
		const page = within(canvasElement.ownerDocument.body);
		await userEvent.click(
			await page.findByRole(
				'button',
				{ name: i18n.t('calls.states.minimize') },
				{ timeout: 5000 }
			)
		);
		const dock = await page.findByRole('region', {
			name: i18n.t('calls.states.dockLabel', {
				name: i18n.t('calls.states.groupCall')
			})
		});
		expect(
			canvasElement.querySelector('.element-call-iframe')
		).toBeTruthy();
		expect(
			canvasElement.querySelector('.group-call-widget--docked')
		).toBeTruthy();
		await userEvent.click(
			within(dock).getByRole('button', {
				name: i18n.t('calls.states.backToCall')
			})
		);
		await waitFor(() =>
			expect(
				canvasElement.querySelector('.group-call-widget--docked')
			).toBeNull()
		);
	}
};

/**
 * A second call rings while the first runs (FE#1904, Frank 28 Oct): its
 * card sits above the running call and says that answering ends it.
 */
export const SecondCallWhileInCall: Story = {
	args: { mode: 'secondCall' },
	play: async ({ canvasElement }) => {
		const page = within(canvasElement.ownerDocument.body);
		const card = await page.findByRole('alertdialog');
		await waitFor(() =>
			expect(
				within(card).getByRole('button', {
					name: i18n.t('calls.states.answerAndEnd')
				})
			).toBeVisible()
		);
		await waitFor(() =>
			expect(
				canvasElement.querySelector('.element-call-iframe')
			).toBeTruthy()
		);
		// Above the running call, never behind it.
		expect(Number(getComputedStyle(card).zIndex)).toBeGreaterThan(
			Number(
				getComputedStyle(
					canvasElement.querySelector('.group-call-widget') as Element
				).zIndex
			)
		);
	}
};

/** Declining the second call leaves the running call alone. */
export const SecondCallDeclined: Story = {
	args: { mode: 'secondCall' },
	play: async ({ canvasElement }) => {
		const page = within(canvasElement.ownerDocument.body);
		const card = await page.findByRole('alertdialog');
		await waitFor(() =>
			expect(
				within(card).getByRole('button', {
					name: i18n.t('calls.decline')
				})
			).toBeVisible()
		);
		await userEvent.click(
			within(card).getByRole('button', { name: i18n.t('calls.decline') })
		);
		await waitFor(() => expect(page.queryByRole('alertdialog')).toBeNull());
		expect(
			canvasElement.querySelector('.element-call-iframe')
		).toBeTruthy();
	}
};

/**
 * Call design S2: the call owns the window buttons (`orisoHostChrome=1`), so
 * the host draws no corner buttons of its own over the iframe.
 */
export const HostChromeActiveCall: Story = {
	args: { mode: 'active' },
	beforeEach: withHostChrome(true),
	play: async ({ canvasElement }) => {
		await waitFor(
			() => {
				const iframe = canvasElement.querySelector(
					'.element-call-iframe'
				) as HTMLIFrameElement | null;
				expect(iframe).toBeTruthy();
				const iframeUrl = new URL(iframe?.getAttribute('src') || '');
				expect(iframeUrl.hash).toContain('orisoHostChrome=1');
				expect(
					canvasElement.querySelector(
						'button.element-call-fullscreen'
					)
				).toBeNull();
			},
			{ timeout: 5000 }
		);
	}
};

/*
 * FE#1134 (Frank, 30 Nov): a 1:1 opened dark while a bigger group call was
 * light. The call follows the person's own scheme and contrast, whatever the
 * kind of call: the address carries exactly that selection (`theme=`), and
 * the host's frame around the call wears the same scheme.
 */
const expectCallTheme = async (
	canvasElement: HTMLElement,
	theme: string,
	scheme: 'light' | 'dark'
) => {
	await waitFor(
		() => {
			const iframe = canvasElement.querySelector(
				'.element-call-iframe'
			) as HTMLIFrameElement | null;
			expect(iframe).toBeTruthy();
			const hash = new URLSearchParams(
				new URL(iframe?.getAttribute('src') || '').hash.slice(2)
			);
			expect(hash.get('theme')).toBe(theme);
		},
		{ timeout: 5000 }
	);
	// The frame is the scheme's surface: no black border round a light call.
	const container = canvasElement.querySelector(
		'.element-call-container'
	) as HTMLElement;
	const [r, g, b] = getComputedStyle(container)
		.backgroundColor.match(/\d+/g)!
		.map(Number);
	const luminance = (0.2126 * r + 0.7152 * g + 0.0722 * b) / 255;
	if (scheme === 'light') expect(luminance).toBeGreaterThan(0.8);
	else expect(luminance).toBeLessThan(0.2);
};

export const GroupCallFollowsLightScheme: Story = {
	args: {
		mode: 'active',
		display: { scheme: 'light', contrast: 'standard' }
	},
	globals: { scheme: 'light', contrast: 'standard' },
	play: async ({ canvasElement }) =>
		expectCallTheme(canvasElement, 'light', 'light')
};

export const GroupCallFollowsDarkHighContrast: Story = {
	args: { mode: 'active', display: { scheme: 'dark', contrast: 'high' } },
	globals: { scheme: 'dark', contrast: 'high' },
	play: async ({ canvasElement }) =>
		expectCallTheme(canvasElement, 'dark-high-contrast', 'dark')
};

/** Without a personal selection (a guest): the pinned light default. */
export const GroupCallWithoutPersonalScheme: Story = {
	args: { mode: 'active' },
	globals: { scheme: 'light', contrast: 'standard' },
	play: async ({ canvasElement }) =>
		expectCallTheme(canvasElement, 'light', 'light')
};

/** The connecting card in the person's dark scheme, not a fixed black. */
export const ConnectingInDarkScheme: Story = {
	args: {
		mode: 'connecting',
		display: { scheme: 'dark', contrast: 'standard' }
	},
	globals: { scheme: 'dark', contrast: 'standard' },
	play: async ({ canvasElement }) => expectConnectingInCallBox(canvasElement)
};

/**
 * #2793: an audio-only call on a phone. Floating (the call's own header
 * button, S10) it is the compact strip at the top, the panel's button the
 * size of the "More" button; it grows to the large panel once anyone shows a
 * camera or a screen (`org.oriso.call.media_state`, see `callPanelSize.ts`).
 * The floating state needs the call itself to ask for it, so this story
 * shows the call before that; the harness test covers the strip.
 */
export const ActiveAudioCallPhone: Story = {
	args: { mode: 'active', isVideo: false },
	globals: phone390Globals,
	beforeEach: withHostChrome(true),
	play: async ({ canvasElement }) => {
		await waitFor(
			() => {
				expect(
					canvasElement.querySelector('.element-call-iframe')
				).toBeTruthy();
				expect(
					canvasElement.querySelector('.group-call-widget--mobile')
				).toBeTruthy();
			},
			{ timeout: 5000 }
		);
	}
};
