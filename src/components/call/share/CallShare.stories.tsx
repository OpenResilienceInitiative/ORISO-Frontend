import * as React from 'react';
import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, fn, userEvent, waitFor, within } from 'storybook/test';
import { CallShare } from './CallShare';
import { CallShareStage } from './callShareStage';
import { resolveColour } from '../../../../.storybook/outlineAssertions';

/**
 * #1794: share a running call by link. Design only — nothing here is wired
 * into `GroupCallWidget` yet, and the link is a sample.
 *
 * The share button sits in the call toolbar. Desktop: a popover above the
 * button. Phone: a bottom sheet. Inside, as decided by Frank (17 + 27 Oct):
 * "Anklopfen" (on by default), "Gastkonto" (UserService#1662: a split-button
 * select, "Gast wählt" by default for calls), the link with Copy, a QR code and the phone's own share menu
 * (only where the browser has one), then one sentence on the lifetime (the
 * link dies at hang-up) and one on consent (guests confirm with one tap in
 * the existing waiting-room consent sheet — no new consent UI here).
 */

/* A neutral dev-looking host; the real link comes from the backend. */
const LINK = 'https://dev.oriso.example/call/join?l=k7Qp2xK9mT';

const desktop1280Globals = { viewport: { value: 'desktop1280' } };
const phone375Globals = { viewport: { value: 'phone375' } };
const phone320Globals = { viewport: { value: 'phone320' } };

const meta = {
	title: 'Components/Call/Share call by link',
	component: CallShare,
	parameters: { layout: 'fullscreen' },
	args: {
		link: LINK,
		layout: 'desktop',
		defaultOpen: true,
		onSettingsChange: fn(),
		onCopy: fn(),
		webShare: fn(async () => undefined)
	},
	render: (args) => (
		<CallShareStage
			layout={args.layout}
			shareButton={<CallShare {...args} />}
		/>
	)
} satisfies Meta<typeof CallShare>;

export default meta;
type Story = StoryObj<typeof meta>;

/** Popover and sheet are portalled to `<body>`, outside the canvas. */
const page = (canvasElement: HTMLElement) =>
	within(canvasElement.ownerDocument.body);

/** The panel once its enter transition (opacity) has finished. */
const sharePanel = async (canvasElement: HTMLElement) => {
	const panel = await page(canvasElement).findByRole('dialog', {
		name: 'Anruf teilen'
	});
	await waitFor(() => expect(panel).toBeVisible());
	return panel;
};

/**
 * #2900: the panel looks like the call's own menus (⋮, "Interagieren im
 * Call"): 28px corners, a bold 17px title row, sections divided by a
 * hairline, 52px rows with 17/22 labels and 13/18 hints, and the app's red
 * focus ring on the switch as on every other control.
 */
const expectCallMenuLook = async (panelElement: HTMLElement) => {
	const paper = panelElement.closest<HTMLElement>(
		'.callShare__popover, .callShare__sheet'
	)!;
	const title = panelElement.querySelector<HTMLElement>('.callShare__title')!;
	const row = panelElement.querySelector<HTMLElement>('.callShare__toggle')!;
	const label = row.querySelector<HTMLElement>('.callShare__toggleLabel')!;
	const hint = row.querySelector<HTMLElement>(
		'.callShare__toggleDescription'
	)!;
	const sections = panelElement.querySelectorAll('.callShare__section');
	const switchRoot =
		panelElement.querySelector<HTMLElement>('.callShare__switch')!;
	const paperStyle = getComputedStyle(paper);
	await expect(
		paper.classList.contains('callShare__sheet')
			? paperStyle.borderTopLeftRadius
			: paperStyle.borderRadius
	).toBe('28px');
	await expect(getComputedStyle(title).fontSize).toBe('17px');
	await expect(getComputedStyle(title).fontWeight).toBe('600');
	// Layout height: the popover may still be scaling in.
	await expect(row.offsetHeight).toBeGreaterThanOrEqual(52);
	await expect(getComputedStyle(label).fontSize).toBe('17px');
	await expect(getComputedStyle(label).lineHeight).toBe('22px');
	await expect(getComputedStyle(hint).fontSize).toBe('13px');
	await expect(getComputedStyle(hint).lineHeight).toBe('18px');
	await expect(sections.length).toBe(3);
	await expect(getComputedStyle(sections[1]).borderTopWidth).toBe('1px');
	// The ring as drawn: focus the switch by keyboard and read its track.
	const input = switchRoot.querySelector<HTMLInputElement>('input')!;
	input.focus();
	await userEvent.keyboard('{Shift}');
	const track = input.nextElementSibling as HTMLElement;
	await waitFor(() =>
		expect(getComputedStyle(track).outlineStyle).toBe('solid')
	);
	await expect(getComputedStyle(track).outlineColor).toBe(
		resolveColour('var(--m3-primary)', track)
	);
	input.blur();
};

/** Popover default: knocking on, the guest chooses, Copy, QR, Share, both sentences. */
export const PopoverDefault: Story = {
	name: 'Popover – default',
	globals: desktop1280Globals,
	play: async ({ canvasElement }) => {
		const panel = within(await sharePanel(canvasElement));
		await expect(
			panel.getByRole('switch', { name: 'Anklopfen' })
		).toBeChecked();
		await expect(
			panel.getByRole('button', { name: 'Gast wählt' })
		).toBeVisible();
		await expect(
			panel.queryByRole('switch', { name: 'Temporäres Konto' })
		).not.toBeInTheDocument();
		await expect(panel.getByRole('textbox')).toHaveValue(LINK);
		await expect(
			panel.getByRole('button', { name: 'Kopieren' })
		).toBeVisible();
		await expect(
			panel.getByRole('button', { name: 'Teilen' })
		).toBeVisible();
		await expect(
			panel.getByText(/Sobald Sie auflegen, funktioniert er nicht mehr/)
		).toBeVisible();
		await expect(panel.getByText(/mit einem Tipp/)).toBeVisible();
		await expect(
			panel.getByText(/Änderungen gelten sofort für diesen Link/)
		).toBeVisible();
		await expectCallMenuLook(
			canvasElement.ownerDocument.body.querySelector<HTMLElement>(
				'[data-testid="call-share-panel"]'
			)!
		);
	}
};

/** Knocking off and a permanent account: the descriptions say what that means. */
export const BothTogglesOff: Story = {
	name: 'Popover – both toggles off',
	globals: desktop1280Globals,
	args: { initialSettings: { knock: false, guestAccountMode: 'PERMANENT' } },
	play: async ({ canvasElement }) => {
		const panel = within(await sharePanel(canvasElement));
		await expect(
			panel.getByRole('switch', { name: 'Anklopfen' })
		).not.toBeChecked();
		await expect(
			panel.getByRole('button', { name: 'Dauerhaft' })
		).toBeVisible();
		await expect(
			panel.getByText('Gäste kommen ohne Warten direkt in den Anruf.')
		).toBeVisible();
	}
};

/** UserService#1662: the select opens in the popover and reports the new mode. */
export const GuestAccountMenuOpen: Story = {
	name: 'Popover – guest account select open',
	globals: desktop1280Globals,
	play: async ({ args, canvasElement }) => {
		const panel = within(await sharePanel(canvasElement));
		await userEvent.click(
			panel.getByRole('button', { name: 'Gast wählt' })
		);
		const menu = await page(canvasElement).findByRole('listbox', {
			name: 'Gastkonto'
		});
		await expect(
			within(menu)
				.getAllByRole('option')
				.map((option) => option.textContent)
		).toEqual(['Nach der Sitzung löschen', 'Gast wählt', 'Dauerhaft']);
		await userEvent.click(
			within(menu).getByRole('option', { name: 'Dauerhaft' })
		);
		await expect(args.onSettingsChange).toHaveBeenCalledWith({
			knock: true,
			guestAccountMode: 'PERMANENT'
		});
		await expect(
			panel.getByRole('button', { name: 'Dauerhaft' })
		).toBeVisible();
	}
};

/** After Copy: the button confirms and a polite live region says it. */
export const Copied: Story = {
	name: 'Popover – copied',
	globals: desktop1280Globals,
	play: async ({ args, canvasElement }) => {
		const panel = within(await sharePanel(canvasElement));
		await userEvent.click(panel.getByRole('button', { name: 'Kopieren' }));
		await expect(args.onCopy).toHaveBeenCalledWith(LINK);
		await expect(
			await panel.findByRole('button', { name: 'Kopiert' })
		).toBeVisible();
		await expect(
			panel.getByText('Der Link ist in der Zwischenablage.')
		).toBeVisible();
	}
};

/** QR code opened from its button; it carries the same link. */
export const QrExpanded: Story = {
	name: 'Popover – QR code expanded',
	globals: desktop1280Globals,
	play: async ({ canvasElement }) => {
		const panel = within(await sharePanel(canvasElement));
		const toggle = panel.getByRole('button', { name: 'QR-Code' });
		await expect(toggle).toHaveAttribute('aria-expanded', 'false');
		await userEvent.click(toggle);
		await expect(
			panel.getByRole('button', { name: 'QR-Code ausblenden' })
		).toHaveAttribute('aria-expanded', 'true');
		const qr = await panel.findByRole('img', {
			name: 'QR-Code mit dem Link zum Anruf'
		});
		await expect(qr.getAttribute('src')).toMatch(/^data:image\/png/);
		// Re-anchored: the grown popover still ends above the toolbar pill.
		const pill = canvasElement.querySelector('.callShareStage__pill');
		const paper = qr.closest('.callShare__popover');
		await waitFor(() =>
			expect(paper!.getBoundingClientRect().bottom).toBeLessThanOrEqual(
				pill!.getBoundingClientRect().top
			)
		);
	}
};

/** Desktop browsers without the Web Share API: no Share button at all. */
export const WebShareUnavailable: Story = {
	name: 'Popover – Web Share unavailable',
	globals: desktop1280Globals,
	args: { webShare: null },
	play: async ({ canvasElement }) => {
		const panel = within(await sharePanel(canvasElement));
		await expect(
			panel.queryByRole('button', { name: 'Teilen' })
		).not.toBeInTheDocument();
		await expect(
			panel.getByRole('button', { name: 'QR-Code' })
		).toBeVisible();
	}
};

/** From the toolbar: the button opens the popover; Escape closes it. */
export const OpensFromToolbar: Story = {
	name: 'Toolbar button – open and close',
	globals: desktop1280Globals,
	args: { defaultOpen: false },
	play: async ({ canvasElement }) => {
		const trigger = within(canvasElement).getByRole('button', {
			name: 'Anruf teilen'
		});
		await expect(trigger).toHaveAttribute('aria-expanded', 'false');
		await userEvent.click(trigger);
		await sharePanel(canvasElement);
		await expect(trigger).toHaveAttribute('aria-expanded', 'true');
		await userEvent.keyboard('{Escape}');
		await waitFor(() =>
			expect(
				page(canvasElement).queryByRole('dialog', {
					name: 'Anruf teilen'
				})
			).not.toBeInTheDocument()
		);
		await waitFor(() => expect(trigger).toHaveFocus());
	}
};

const expectNoSideways = async (canvasElement: HTMLElement) => {
	const panel = await sharePanel(canvasElement);
	await waitFor(() =>
		expect(panel.scrollWidth).toBeLessThanOrEqual(panel.clientWidth)
	);
	const box = panel.getBoundingClientRect();
	await expect(box.left).toBeGreaterThanOrEqual(0);
	await expect(box.right).toBeLessThanOrEqual(
		canvasElement.ownerDocument.documentElement.clientWidth
	);
};

/** Phone 375: the same content as a bottom sheet. */
export const PhoneSheet375: Story = {
	name: 'Phone 375 – bottom sheet',
	globals: phone375Globals,
	args: { layout: 'phone' },
	play: async ({ canvasElement }) => {
		await expectNoSideways(canvasElement);
		const panel = within(await sharePanel(canvasElement));
		await expect(
			panel.getByRole('button', { name: 'Teilen' })
		).toBeVisible();
		await expectCallMenuLook(
			canvasElement.ownerDocument.body.querySelector<HTMLElement>(
				'[data-testid="call-share-panel"]'
			)!
		);
	}
};

/** Phone 320, the smallest supported width: Copy drops under the link. */
export const PhoneSheet320: Story = {
	name: 'Phone 320 – bottom sheet',
	globals: phone320Globals,
	args: { layout: 'phone' },
	play: async ({ canvasElement }) => {
		await expectNoSideways(canvasElement);
	}
};

/** Phone 320 with the QR code open: the sheet scrolls, nothing is cut. */
export const PhoneSheet320Qr: Story = {
	name: 'Phone 320 – QR code expanded',
	globals: phone320Globals,
	args: { layout: 'phone', defaultQrOpen: true },
	play: async ({ canvasElement }) => {
		await expectNoSideways(canvasElement);
		await expect(
			await page(canvasElement).findByRole('img', {
				name: 'QR-Code mit dem Link zum Anruf'
			})
		).toBeInTheDocument();
	}
};

/** Phone browser without the Web Share API: Copy and QR only. */
export const PhoneWebShareUnavailable: Story = {
	name: 'Phone 375 – Web Share unavailable',
	globals: phone375Globals,
	args: { layout: 'phone', webShare: null },
	play: async ({ canvasElement }) => {
		const panel = within(await sharePanel(canvasElement));
		await expect(
			panel.queryByRole('button', { name: 'Teilen' })
		).not.toBeInTheDocument();
	}
};

/**
 * Platform or Träger forbids temporary accounts (Frank, 28 Oct): those modes
 * are not offered at all, and the link falls back to a permanent account.
 * ORISO-Admin#1560: with one mode left there is nothing to choose, so the
 * select shows it read-only, set by the Träger.
 */
const expectNoTemporaryToggle = async ({
	args,
	canvasElement
}: {
	args: { onSettingsChange?: (settings: object) => void };
	canvasElement: HTMLElement;
}) => {
	const panel = within(await sharePanel(canvasElement));
	await expect(panel.queryByRole('button', { name: 'Dauerhaft' })).toBeNull();
	const fixed = panel.getByTestId('guest-account-mode-fixed');
	await expect(fixed).toHaveTextContent('Dauerhaft');
	await expect(fixed).toHaveTextContent('Legt Ihr Träger fest.');
	const knock = panel.getByRole('switch', { name: 'Anklopfen' });
	await expect(knock).toBeChecked();
	// Off and on again: the reported link settings never offer a temporary account.
	await userEvent.click(knock);
	await userEvent.click(knock);
	await expect(args.onSettingsChange).toHaveBeenLastCalledWith({
		knock: true,
		guestAccountMode: 'PERMANENT'
	});
	await expect(knock).toBeChecked();
};

export const TemporaryAccountNotAllowed: Story = {
	name: 'Popover – temporary accounts not allowed',
	globals: desktop1280Globals,
	args: { allowedGuestAccountModes: ['PERMANENT'] },
	play: expectNoTemporaryToggle
};

export const PhoneSheet320TemporaryAccountNotAllowed: Story = {
	name: 'Phone 320 – temporary accounts not allowed',
	globals: phone320Globals,
	args: { layout: 'phone', allowedGuestAccountModes: ['PERMANENT'] },
	play: async (context) => {
		await expectNoSideways(context.canvasElement);
		await expectNoTemporaryToggle(context);
	}
};

/* FE#1134: a light Träger colour on the share surface. */
export const PopoverDefaultYellowTraeger: Story = {
	...PopoverDefault,
	parameters: { ...PopoverDefault.parameters, orisoSeed: '#f9a825' }
};
