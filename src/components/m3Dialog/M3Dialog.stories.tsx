import * as React from 'react';
import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, waitFor } from 'storybook/test';
import { M3Dialog } from './M3Dialog';
import { GdprIcon, ImprintIcon } from '../../resources/img/icons';
import { phone390Globals } from '../message/messageStoryShell';

/**
 * The Admin panel's standard M3 basic dialog, ported to the frontend. It is the
 * house message box, error box and legal sheet in one component — see
 * `M3Dialog.tsx` for why it exists next to `OrisoDialog`.
 */
const meta = {
	title: 'Components/Dialog/M3Dialog',
	component: M3Dialog,
	parameters: {
		layout: 'fullscreen',
		docs: {
			description: {
				component:
					'Standard M3 basic dialog (Design-System M3_ORISO, node 60942-12062): 28px surface-container-high sheet, 32px hero icon, centred headline, scrolling body, divider and right-aligned M3 text buttons. Same anatomy and same `--m3-*` tokens as the Admin panel dialog, so a confirm box, an error box and a legal notice all read as one design.\n\n' +
					'**Rules for every pop-up dialog** (product owner, 2 Dec 2026; the full page with colours, hero icon and button layout is "Design principles/Pop-up dialogs"):\n\n' +
					'- Use `M3Dialog`, never a bare MUI `Dialog`: its paper gets an elevation overlay and turns grey in dark mode.\n' +
					'- Anatomy: hero icon on top (`icon`, or `hero` for a dialog about one person), centred `title`, one `description` sentence saying what the dialog is for, content, right-aligned text buttons.\n' +
					'- The hero icon is the icon of the menu row or button that opens the dialog.\n' +
					'- Lists that open inside a dialog (select, autocomplete) sit on the dialog surface tone `--m3-surface-container-high`, not on a white sheet. Example: `TopicSearchField` in "Weitere Beratung empfehlen".'
			}
		}
	},
	args: {
		open: true,
		onClose: () => undefined
	}
} satisfies Meta<typeof M3Dialog>;

export default meta;
type Story = StoryObj<typeof meta>;

const LONG_LEGAL_TEXT = Array.from({ length: 12 }, (_, index) => (
	<p key={index} style={{ margin: '0 0 12px' }}>
		Absatz {index + 1}: Platzhaltertext, der lang genug ist, damit der
		Inhaltsbereich scrollt. Titel, Icon und die Aktionen bleiben dabei
		stehen — genau dafür scrollt der Körper und nicht das Blatt.
	</p>
));

/** One action: the plain message box. */
export const Message: Story = {
	args: {
		title: 'Änderungen gespeichert',
		description:
			'Ihre Angaben sind übernommen und sofort für alle Beratenden sichtbar.',
		actions: [
			{ label: 'Schließen', onClick: () => undefined, primary: true }
		]
	}
};

/** Two actions — the shape Frank asked for: neutral dismiss, coloured confirm. */
export const TwoActions: Story = {
	args: {
		title: 'Beratung wirklich beenden?',
		description:
			'Der Verlauf bleibt erhalten. Neue Nachrichten sind danach nicht mehr möglich.',
		children: (
			<p style={{ margin: 0 }}>
				Ratsuchende sehen einen Hinweis, dass die Beratung abgeschlossen
				wurde.
			</p>
		),
		actions: [
			{ label: 'Abbrechen', onClick: () => undefined },
			{ label: 'Beenden', onClick: () => undefined, primary: true }
		]
	}
};

/**
 * The error box. The colour comes from the M3 error role that the generated
 * Oriso scheme owns — never from a red picked by hand.
 */
export const ErrorMessage: Story = {
	args: {
		severity: 'error',
		title: 'Nachricht konnte nicht gesendet werden',
		description:
			'Die Verbindung wurde unterbrochen, bevor die Nachricht verschlüsselt abgelegt werden konnte.',
		children: (
			<p style={{ margin: 0 }}>
				Ihr Text ist nicht verloren — er steht weiterhin im Eingabefeld
				und kann erneut gesendet werden.
			</p>
		),
		actions: [
			{ label: 'Abbrechen', onClick: () => undefined },
			{ label: 'Erneut senden', onClick: () => undefined, primary: true }
		]
	}
};

/** A published legal text is far longer than a confirm sentence — it scrolls. */
export const ScrollingLegalText: Story = {
	args: {
		icon: <GdprIcon />,
		title: 'Datenschutzerklärung',
		children: LONG_LEGAL_TEXT,
		actions: [
			{ label: 'Schließen', onClick: () => undefined, primary: true }
		]
	}
};

/** The footer entry on the login stage: platform-level imprint. */
export const Imprint: Story = {
	args: {
		icon: <ImprintIcon />,
		title: 'Impressum',
		children: (
			<>
				<p style={{ margin: '0 0 12px' }}>
					Sie sind hier noch bei keiner Beratungsstelle angemeldet —
					dieser Hinweis gilt für die Plattform selbst.
				</p>
				<p style={{ margin: 0 }}>
					Die Beratung leisten eigenständige Beratungsstellen mit
					eigenen Angaben; die sehen Sie, sobald Sie eine gewählt
					haben.
				</p>
			</>
		),
		actions: [
			{ label: 'Schließen', onClick: () => undefined, primary: true }
		]
	}
};

/** Two short actions stay a right-aligned row on mobile; three or more stack. */
export const Mobile: Story = {
	/* The registered 390px viewport from the shared story shell. `mobile1` is a
	   Storybook default that this project never registers, so it silently did
	   nothing and the "mobile" story rendered at desktop width. */
	globals: phone390Globals,
	args: {
		icon: <GdprIcon />,
		title: 'Datenschutzerklärung',
		children: LONG_LEGAL_TEXT,
		actions: [
			{ label: 'Zurück', onClick: () => undefined },
			{ label: 'Verstanden', onClick: () => undefined, primary: true }
		]
	}
};

/** No hero icon and no divider — the minimal sheet. */
export const Bare: Story = {
	args: {
		title: 'Kurzer Hinweis',
		showDivider: false,
		children: <p style={{ margin: 0 }}>Nichts weiter zu tun.</p>,
		actions: [{ label: 'OK', onClick: () => undefined, primary: true }]
	}
};

/**
 * A dialog about one person (Frank, 1 Dec 2026): avatar, name and role large
 * above the question. The name joins the title in the dialog's name.
 */
export const PersonHero: Story = {
	name: 'Person hero — remove from group',
	args: {
		title: 'Aus der Gruppe entfernen?',
		description:
			'Die Person sieht diese Gruppe danach nicht mehr in ihrer Liste.',
		severity: 'error',
		width: 420,
		hero: {
			media: (
				<span
					style={{
						display: 'inline-flex',
						alignItems: 'center',
						justifyContent: 'center',
						width: 64,
						height: 64,
						borderRadius: '50%',
						background: 'var(--m3-primary)',
						color: 'var(--m3-on-primary)',
						fontSize: 24
					}}
				>
					MS
				</span>
			),
			label: 'Marge Simpson',
			detail: 'Kolleg:in'
		},
		actions: [
			{ label: 'Abbrechen', onClick: () => undefined },
			{ label: 'Entfernen', onClick: () => undefined, primary: true }
		]
	}
};

/**
 * The veil behind the dialog in each mode (Frank, 2026-12-01). Light keeps a
 * soft white veil; dark takes a dark scrim with no blur, so a dialog over a
 * dark app no longer turns everything milky. Higher contrast covers more.
 * Every overlay (menus, old confirmations, call and shortcut dialogs) reads
 * the same `--oriso-scrim` role.
 */
const ScrimBehind = (Story: React.ComponentType) => (
	<div
		style={{
			minHeight: '100vh',
			padding: 24,
			background: 'var(--m3-surface)',
			color: 'var(--m3-on-surface)'
		}}
	>
		{Array.from({ length: 6 }, (_, index) => (
			<p key={index} style={{ margin: '0 0 16px', fontSize: 18 }}>
				Gesprächsliste {index + 1}: Hugo Simpson, Nachricht
				verschlüsselt
			</p>
		))}
		<Story />
	</div>
);

const expectScrim =
	(rgb: [number, number, number], alpha: number, blur: string) =>
	async () => {
		await waitFor(() =>
			expect(document.querySelector('.m3Dialog__backdrop')).not.toBeNull()
		);
		const backdrop = document.querySelector(
			'.m3Dialog__backdrop'
		) as HTMLElement;
		// The MUI fade starts the backdrop at opacity 0; the colour is set at once.
		const [r, g, b, a = 1] = getComputedStyle(backdrop)
			.backgroundColor.match(/[\d.]+/g)!
			.map(Number);
		await expect([r, g, b]).toEqual(rgb);
		await expect(a).toBeCloseTo(alpha, 2);
		await expect(getComputedStyle(backdrop).backdropFilter).toBe(
			`blur(${blur})`
		);
	};

const scrimArgs = TwoActions.args;

export const ScrimLight: Story = {
	name: 'Scrim — light',
	decorators: [ScrimBehind],
	args: scrimArgs,
	globals: { scheme: 'light', contrast: 'standard' },
	play: expectScrim([255, 255, 255], 0.8, '2px')
};

export const ScrimDark: Story = {
	name: 'Scrim — dark',
	decorators: [ScrimBehind],
	args: scrimArgs,
	globals: {
		scheme: 'dark',
		contrast: 'standard',
		backgrounds: { value: 'dark' }
	},
	play: expectScrim([0, 0, 0], 0.6, '0px')
};

export const ScrimHighContrast: Story = {
	name: 'Scrim — light, high contrast',
	decorators: [ScrimBehind],
	args: scrimArgs,
	globals: { scheme: 'light', contrast: 'high' },
	play: expectScrim([255, 255, 255], 0.92, '0px')
};

export const ScrimHighContrastDark: Story = {
	name: 'Scrim — dark, high contrast',
	decorators: [ScrimBehind],
	args: scrimArgs,
	globals: {
		scheme: 'dark',
		contrast: 'high',
		backgrounds: { value: 'dark' }
	},
	play: expectScrim([0, 0, 0], 0.85, '0px')
};

/**
 * Phone: the M3 modal bottom sheet (Frank, 2 Dec 2026). Pass `bottomSheet`
 * below the caller's phone breakpoint; the same dialog stays centred above
 * it. Grab handle, anchored to the bottom edge, height follows the content
 * up to 90% of the screen, closed by swiping down, the ✕ or the backdrop.
 * For lists and choices; a short yes/no confirm stays a centred dialog.
 */
export const BottomSheet: Story = {
	globals: phone390Globals,
	args: {
		bottomSheet: true,
		title: 'Termin teilen',
		description: 'Wählen Sie, wohin der Termin gehen soll.',
		children: (
			<p style={{ margin: 0 }}>
				Kurzer Inhalt: das Sheet ist nur so hoch wie nötig.
			</p>
		)
	},
	play: async () => {
		const surface = document.querySelector<HTMLElement>(
			'.m3Dialog__surface'
		) as HTMLElement;
		await waitFor(() => {
			const box = surface.getBoundingClientRect();
			expect(
				Math.abs(box.bottom - window.innerHeight)
			).toBeLessThanOrEqual(1);
			expect(box.height).toBeLessThan(window.innerHeight / 2);
		});
	}
};

/** Phone, dark, long content: the sheet stops at 90% and the body scrolls. */
export const BottomSheetLongDark: Story = {
	globals: { ...phone390Globals, scheme: 'dark' },
	args: {
		bottomSheet: true,
		icon: <GdprIcon />,
		title: 'Datenschutzerklärung',
		children: LONG_LEGAL_TEXT
	},
	play: async () => {
		const surface = document.querySelector<HTMLElement>(
			'.m3Dialog__surface'
		) as HTMLElement;
		await waitFor(() => {
			const box = surface.getBoundingClientRect();
			expect(
				Math.abs(box.bottom - window.innerHeight)
			).toBeLessThanOrEqual(1);
			expect(box.height).toBeLessThanOrEqual(
				window.innerHeight * 0.9 + 1
			);
		});
		const body = surface.querySelector<HTMLElement>('.m3Dialog__body');
		await expect(body!.scrollHeight).toBeGreaterThan(body!.clientHeight);
	}
};
