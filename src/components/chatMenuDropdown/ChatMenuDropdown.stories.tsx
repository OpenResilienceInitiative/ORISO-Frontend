import ReplyOutlinedIcon from '@mui/icons-material/ReplyOutlined';
import { expect, fn, userEvent, waitFor, within } from 'storybook/test';
import * as React from 'react';
import i18n from '../../i18n';
import {
	describeLowContrast,
	findLowContrastText
} from '../designTokens/textContrastContract';
import type { Meta, StoryObj } from '@storybook/react-vite';
import { ReactComponent as ArchiveIcon } from '../../resources/img/icons/inbox.svg';
import { ReactComponent as BellOffIcon } from '../../resources/img/icons/bell-off.svg';
import { ReactComponent as HelpIcon } from '../../resources/img/icons/i.svg';
import { ReactComponent as PlusIcon } from '../../resources/img/icons/plus.svg';
import { ReactComponent as PackageIcon } from '../../resources/img/icons/documents.svg';
import { ReactComponent as TrashIcon } from '../../resources/img/icons/trash.svg';
import {
	ChatMenuDropdown,
	ChatMenuDropdownDivider,
	ChatMenuDropdownFooter,
	ChatMenuDropdownFooterLink,
	ChatMenuDropdownFooterSeparator,
	ChatMenuDropdownHeader,
	ChatMenuDropdownItem,
	ChatMenuDropdownLabelledSection,
	ChatMenuDropdownSection
} from './ChatMenuDropdown';

const meta: Meta<typeof ChatMenuDropdown> = {
	title: 'Components/Chat/MenuDropdown',
	component: ChatMenuDropdown,
	parameters: {
		layout: 'centered',
		docs: {
			description: {
				component:
					'Reusable ORISO chat menu matching the App.Oriso Figma menu surface. ' +
					'Used for chat/session action dropdowns. #597: panel uses ' +
					'`2px solid var(--m3-primary-container)` via `list-item-active-menu-border`.'
			}
		},
		design: {
			type: 'figma',
			url: 'https://www.figma.com/design/L2mOFNSGdxPPx1XA4HFAog/App.Oriso?node-id=7086-57446'
		}
	},
	args: {
		ariaLabel: 'Chatraum Einstellungen'
	}
};

export default meta;

type Story = StoryObj<typeof ChatMenuDropdown>;

const FigmaMenuItems = ({ activeFirst = false }: { activeFirst?: boolean }) => (
	<ChatMenuDropdown ariaLabel="Chatraum Einstellungen">
		<ChatMenuDropdownHeader
			subtitle="Jeder Raum individuell anpassbar"
			title="Chatraum Einstellungen"
		/>
		<ChatMenuDropdownDivider />
		<ChatMenuDropdownSection>
			<ChatMenuDropdownItem
				icon={<ArchiveIcon />}
				title="Lösche Account"
				description="DerAccount wird in 48h unwiderruflich gelöscht."
				shortcut="⇧A"
				active={activeFirst}
			/>
			<ChatMenuDropdownItem
				icon={<BellOffIcon />}
				title="Stummschalten"
				description="Deaktiviere Benachrichtigungen für diesen Chat."
				shortcut="⇧Ö"
			/>
			<ChatMenuDropdownItem
				icon={<HelpIcon />}
				title="Hilfe anfragen"
				description="Eskaliere den Fall intern oder extern ohne den Datenschutz zu vernachlässigen."
				shortcut="⇧Ä"
				disabled
			/>
		</ChatMenuDropdownSection>
		<ChatMenuDropdownDivider />
		<ChatMenuDropdownSection>
			<ChatMenuDropdownItem
				icon={<PlusIcon />}
				title="Weitere Personen einladen"
				description="Wer eingeladen werden kann, hängt von den Admin-Einstellungen ab."
				shortcut="⇧I"
				disabled
			/>
			<ChatMenuDropdownItem
				icon={<PackageIcon />}
				title="Chat Zusammenfassen"
				description="Spare Zeit, mit Hilfe unseres vollends Datenschutzkonformen KI Workflows."
				shortcut="⇧Ü"
				disabled
			/>
		</ChatMenuDropdownSection>
	</ChatMenuDropdown>
);

/**
 * The Figma frame as drawn, including the items that are still parked. Kept as
 * the design reference only — FE#781: Mute / Invite / Summarize have no shipped
 * feature behind them, so the real session-list menu omits them entirely rather
 * than rendering them disabled. See `ShippedSessionListMenu` for what users get.
 *
 * Copy note: the Figma frame still reads "Hilfe Anfragen"; the string bundle was
 * corrected to "Hilfe anfragen" (German verbs are lowercase), and this story
 * follows the bundle. The Figma source needs the same correction.
 */
export const FigmaReference: Story = {
	render: () => <FigmaMenuItems />
};

export const ActiveState: Story = {
	render: () => <FigmaMenuItems activeFirst />
};

/**
 * FE#781 — the Chatroom Settings menu as it actually ships on a consultant's
 * active session: every entry resolves to a real handler. "Hilfe anfragen"
 * opens the Team-Besprechung side room (ADR-016) and is shown on open enquiries
 * (or on accepted sessions that already have a discussion to re-read).
 *
 * Copy is transcribed verbatim from the `chatFlyout.*` de bundle that the real
 * menu renders, so drift is visible in review.
 */
export const ShippedSessionListMenu: Story = {
	render: () => (
		<ChatMenuDropdown ariaLabel="Chatraum Einstellungen">
			<ChatMenuDropdownHeader
				subtitle="Jeder Raum individuell anpassbar"
				title="Chatraum Einstellungen"
			/>
			<ChatMenuDropdownDivider />
			<ChatMenuDropdownSection>
				<ChatMenuDropdownItem
					icon={<ArchiveIcon />}
					title="Archivieren"
					description="Bei archivierten Chats sind Benachrichtigungen inaktiv. Der Chat wird in 12 Monaten gelöscht."
				/>
				<ChatMenuDropdownItem
					icon={<TrashIcon />}
					title="Löschen"
					description="Chat dauerhaft löschen."
				/>
				<ChatMenuDropdownItem
					icon={<HelpIcon />}
					title="Hilfe anfragen"
					description="Eskaliere den Fall intern oder extern ohne den Datenschutz zu vernachlässigen."
				/>
			</ChatMenuDropdownSection>
		</ChatMenuDropdown>
	)
};

export const LegalLinksMenu: Story = {
	render: () => (
		<ChatMenuDropdown ariaLabel="Chat legal menu">
			<ChatMenuDropdownHeader
				subtitle="Rechtliche Informationen"
				title="Chat Informationen"
			/>
			<ChatMenuDropdownDivider />
			<ChatMenuDropdownSection>
				<ChatMenuDropdownItem
					icon={<HelpIcon />}
					title="Datenschutzerklärung"
					description="Lese wie diese Beratungsstelle deine Daten verarbeitet."
				/>
				<ChatMenuDropdownItem
					icon={<ArchiveIcon />}
					title="Impressum"
					description="Kontakt- und Anbieterinformationen öffnen."
				/>
			</ChatMenuDropdownSection>
		</ChatMenuDropdown>
	)
};

const onReply = fn();
export const CompactReply: Story = {
	beforeEach: () => {
		onReply.mockClear();
	},
	args: { density: 'compact' },
	render: (args) => (
		<ChatMenuDropdown {...args} role="menu" ariaLabel="Nachrichtenaktionen">
			<ChatMenuDropdownItem
				role="menuitem"
				icon={<ReplyOutlinedIcon />}
				title="Direkt antworten"
				onClick={onReply}
			/>
			<ChatMenuDropdownItem
				role="menuitem"
				icon={<PackageIcon />}
				title="Im Thread antworten"
			/>
			<ChatMenuDropdownDivider />
			<ChatMenuDropdownItem
				role="menuitem"
				icon={<TrashIcon />}
				title="Nachricht löschen"
			/>
		</ChatMenuDropdown>
	),
	play: async ({ canvasElement }) => {
		const canvas = within(canvasElement);
		await userEvent.click(
			canvas.getByRole('menuitem', { name: 'Direkt antworten' })
		);
		expect(onReply).toHaveBeenCalledTimes(1);
	}
};

export const CompactDisabled: Story = {
	args: { density: 'compact' },
	render: (args) => (
		<ChatMenuDropdown {...args} role="menu" ariaLabel="Nachrichtenaktionen">
			<ChatMenuDropdownItem
				role="menuitem"
				icon={<ReplyOutlinedIcon />}
				title="Direkt antworten"
			/>
			<ChatMenuDropdownItem
				role="menuitem"
				icon={<TrashIcon />}
				title="Nachricht löschen"
				disabled
			/>
		</ChatMenuDropdown>
	),
	play: async ({ canvasElement }) => {
		expect(
			within(canvasElement).getByRole('menuitem', {
				name: 'Nachricht löschen'
			})
		).toBeDisabled();
	}
};

/** Real repeated SVG instances: automatic ordinary axe must see the actual asset. */
export const RepeatedDeleteActions: Story = {
	name: 'Repeated delete actions',
	args: { density: 'compact' },
	render: (args) => (
		<ChatMenuDropdown {...args} role="menu" ariaLabel="Nachrichtenaktionen">
			<ChatMenuDropdownItem
				role="menuitem"
				icon={<TrashIcon />}
				title="Erste Nachricht löschen"
			/>
			<ChatMenuDropdownItem
				role="menuitem"
				icon={<TrashIcon />}
				title="Zweite Nachricht löschen"
			/>
		</ChatMenuDropdown>
	),
	play: async ({ canvasElement }) => {
		const canvas = within(canvasElement);
		for (const name of [
			'Erste Nachricht löschen',
			'Zweite Nachricht löschen'
		]) {
			const item = canvas.getByRole('menuitem', { name });
			await expect(item).toBeVisible();
			const icon = item.querySelector('svg');
			await expect(icon).not.toBeNull();
			await expect(icon?.getAttribute('viewBox')).toBe('0 0 72 72');
			await expect(icon?.querySelectorAll('path').length).toBeGreaterThan(
				0
			);
			await expect(icon?.getBoundingClientRect().width).toBeGreaterThan(
				0
			);
		}
		const { page } = await import('vitest/browser');
		const originalViewport = [window.innerWidth, window.innerHeight];
		try {
			for (const [width, height] of [
				[390, 844],
				[820, 1180],
				[1440, 900]
			]) {
				await page.viewport(width, height);
				await waitFor(() => {
					expect(window.innerWidth).toBe(width);
					expect(window.innerHeight).toBe(height);
				});
				console.info(
					'shared-svg-contrast-visual',
					JSON.stringify({
						case: 'repeated-delete-actions',
						width: window.innerWidth,
						height: window.innerHeight,
						resolvedLanguage: i18n.resolvedLanguage,
						language: i18n.language,
						documentLanguage: document.documentElement.lang,
						scheme: 'light',
						path: `repeated-delete-actions-${width}x${height}.png`
					})
				);
				await page.screenshot({
					path: `../../../test-results/shared-svg-contrast/repeated-delete-actions-${width}x${height}.png`
				});
			}
		} finally {
			await page.viewport(originalViewport[0], originalViewport[1]);
		}
		// No DOM-ID normalizer or duplicate-ID fake checker: the unchanged
		// Storybook addon runs the genuine axe4.7 audit over both instances.
	}
};

const darkGlobals = {
	scheme: 'dark',
	backgrounds: { value: 'dark' }
} as const;

/**
 * P0 dark mode (2026-11-25): the hover/selected surface was the light
 * "Hellblau" in every scheme, under labels that turn light pink in dark
 * mode. In dark it is the dark secondary container; all text reaches AA.
 */
export const ActiveStateDark: Story = {
	name: 'Active state — dark, labels readable',
	globals: darkGlobals,
	render: () => <FigmaMenuItems activeFirst />,
	play: async () => {
		await waitFor(async () => {
			await expect(
				describeLowContrast(findLowContrastText(document.body))
			).toEqual([]);
		});
	}
};

const centreY = (element: Element) => {
	const box = element.getBoundingClientRect();
	return box.top + box.height / 2;
};

/**
 * Named sections of a flat menu (chat-room menu, Variant A, Frank,
 * 2 Dec 2026): a grey label over its rows, a divider between two visible
 * sections, an empty section hidden with its label. A one-line row centres
 * its icon; a row with a description keeps the icon on the title line. The
 * footer is one quiet line of text links.
 */
const LabelledSectionsDemo = () => {
	const [openedLink, setOpenedLink] = React.useState('');
	return (
		<ChatMenuDropdown ariaLabel="Chatraum Einstellungen">
			<ChatMenuDropdownHeader
				subtitle="Jeder Raum individuell anpassbar"
				title="Chatraum Einstellungen"
			/>
			<ChatMenuDropdownDivider />
			<ChatMenuDropdownLabelledSection label="Mit der Person">
				<ChatMenuDropdownItem
					icon={<PlusIcon />}
					title="Termin anlegen"
				/>
				<ChatMenuDropdownItem
					icon={<HelpIcon />}
					title="Ratsuchendenprofil"
					shortcut="⇧P"
				/>
			</ChatMenuDropdownLabelledSection>
			<ChatMenuDropdownLabelledSection label="Leer">
				{null}
			</ChatMenuDropdownLabelledSection>
			<ChatMenuDropdownLabelledSection label="Dieser Chat">
				<ChatMenuDropdownItem
					icon={<BellOffIcon />}
					title="Stummschalten"
					description="Deaktiviere Benachrichtigungen für diesen Chat."
				/>
				<ChatMenuDropdownItem
					icon={<ArchiveIcon />}
					title="Archivieren"
				/>
			</ChatMenuDropdownLabelledSection>
			<ChatMenuDropdownFooter label="Rechtliches">
				<ChatMenuDropdownFooterLink
					onClick={() => setOpenedLink('Datenschutz')}
				>
					Datenschutz
				</ChatMenuDropdownFooterLink>
				<ChatMenuDropdownFooterSeparator />
				<ChatMenuDropdownFooterLink
					onClick={() => setOpenedLink('Impressum')}
				>
					Impressum
				</ChatMenuDropdownFooterLink>
			</ChatMenuDropdownFooter>
			<p data-testid="opened-link">{openedLink}</p>
		</ChatMenuDropdown>
	);
};

export const LabelledSectionsAndFooter: Story = {
	render: () => <LabelledSectionsDemo />,
	play: async ({ canvasElement }) => {
		const canvas = within(canvasElement);
		const sections = Array.from(
			canvasElement.querySelectorAll<HTMLElement>(
				'.chatMenuDropdown__labelledSection'
			)
		);
		await waitFor(() => expect(sections[1]).not.toBeVisible());
		await expect(canvas.queryByText('Leer')).not.toBeVisible();
		await expect(
			canvas.getByRole('group', { name: 'Mit der Person' })
		).toBeVisible();
		// Divider only between two visible sections.
		const dividers = sections.map((section) =>
			section.querySelector('.chatMenuDropdown__divider--between')
		);
		await expect(dividers[0]).not.toBeVisible();
		await expect(dividers[2]).toBeVisible();

		for (const row of Array.from(
			canvasElement.querySelectorAll('.chatMenuDropdown__item')
		)) {
			const icon = row.querySelector('.chatMenuDropdown__itemIcon')!;
			const title = row.querySelector('.chatMenuDropdown__itemTitle')!;
			await expect(
				Math.abs(centreY(icon) - centreY(title))
			).toBeLessThanOrEqual(1);
			if (!row.querySelector('.chatMenuDropdown__itemDescription')) {
				await expect(
					Math.abs(centreY(icon) - centreY(row))
				).toBeLessThanOrEqual(1);
			}
		}

		const footer = canvas.getByRole('group', { name: 'Rechtliches' });
		await expect(footer.querySelector('svg')).toBeNull();
		const imprint = within(footer).getByRole('button', {
			name: 'Impressum'
		});
		within(footer).getByRole('button', { name: 'Datenschutz' }).focus();
		await userEvent.tab();
		await expect(imprint).toHaveFocus();
		await expect(getComputedStyle(imprint).outlineStyle).toBe('solid');
		await userEvent.click(imprint);
		await expect(canvas.getByTestId('opened-link')).toHaveTextContent(
			'Impressum'
		);
	}
};
