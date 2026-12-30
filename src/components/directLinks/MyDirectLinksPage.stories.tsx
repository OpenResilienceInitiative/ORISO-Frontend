import * as React from 'react';
import { useState } from 'react';
import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, fireEvent, userEvent, within } from 'storybook/test';
import { Route, Routes } from 'react-router-dom';
import { TenantContext, UserDataContext } from '../../globalState';
import { MyDirectLinksPage } from './MyDirectLinksPanel';
import { DirectLink } from '../conversationCreate/directLink/directLink';
import { DirectLinkShareDialog } from '../conversationCreate/directLink/DirectLinkShareDialog';
import { DirectLinkEditDialog } from './DirectLinkEditDialog';
import { DirectLinkDeleteDialog } from './DirectLinkDeleteDialog';
import { MyDirectLinksView } from './MyDirectLinksView';
import { DirectLinksLoadState } from './useMyDirectLinks';
import { SAMPLE_DIRECT_LINKS } from './directLinkSamples';

const SAMPLE_LINKS = SAMPLE_DIRECT_LINKS;

const TOPICS = [
	{ value: '3', label: 'Schulden' },
	{ value: '4', label: 'Sucht' }
];

/** Same composition as MyDirectLinksPanel, with local state instead of UserService. */
const PageStory = ({
	initial,
	state = 'ready',
	fullScreen = false,
	variant
}: {
	initial: DirectLink[];
	state?: DirectLinksLoadState;
	fullScreen?: boolean;
	/** `rows`: as "Links ohne Termin" in Meine Termine. */
	variant?: 'tiles' | 'rows';
}) => {
	const [links, setLinks] = useState(initial);
	const [qr, setQr] = useState<DirectLink | null>(null);
	const [editing, setEditing] = useState<DirectLink | null>(null);
	const [deleting, setDeleting] = useState<DirectLink | null>(null);
	return (
		<div className="myDirectLinksPage" style={{ minHeight: 640 }}>
			<MyDirectLinksView
				state={state}
				links={links}
				onToggle={(id, active) =>
					setLinks((all) =>
						all.map((link) =>
							link.id === id ? { ...link, active } : link
						)
					)
				}
				onShowQr={setQr}
				onEdit={setEditing}
				onDelete={setDeleting}
				variant={variant}
				onCreate={() => undefined}
				onRetry={() => undefined}
				onCopy={() => undefined}
			/>
			{qr && (
				<DirectLinkShareDialog
					open
					link={qr}
					onClose={() => setQr(null)}
					fullScreen={fullScreen}
					onCopy={() => undefined}
				/>
			)}
			<DirectLinkDeleteDialog
				link={deleting}
				onCancel={() => setDeleting(null)}
				onConfirm={() => {
					setLinks((all) =>
						all.filter((item) => item.id !== deleting?.id)
					);
					setDeleting(null);
				}}
			/>
			<DirectLinkEditDialog
				link={editing}
				topics={TOPICS}
				fullScreen={fullScreen}
				onClose={() => setEditing(null)}
				onSave={(link, update) => {
					const topic = TOPICS.find(
						(option) => option.value === String(update.topicId)
					);
					setLinks((all) =>
						all.map((item) =>
							item.id === link.id
								? {
										...item,
										...update,
										topicId: update.topicId ?? item.topicId,
										topic: topic?.label ?? item.topic,
										// The edit sends appointment times; the story keeps the shown one.
										appointment: item.appointment
									}
								: item
						)
					);
					setEditing(null);
				}}
			/>
		</div>
	);
};

const meta: Meta<typeof PageStory> = {
	title: 'DirectLinks/My direct links (clock entry)',
	component: PageStory,
	parameters: {
		layout: 'fullscreen',
		docs: {
			description: {
				component:
					'#1894: the clock navigation entry "Meine Direktlinks". Copy, QR, on/off and edit (name, topic, guest account; FE#2926: a date books an appointment). Links are created only in "Create chat"; the round button leads there. Settings → "Meine Links" shows the same list. Sample data; the app reads UserService GET/PATCH /users/directlinks.'
			}
		}
	}
};
export default meta;
type Story = StoryObj<typeof PageStory>;

/** UserService#1662: "Temporär" for TEMPORARY only, "Gast wählt" for GUEST_CHOOSES. */
export const ModeChips: Story = {
	name: 'Account chips per mode (#1662)',
	args: { initial: SAMPLE_LINKS },
	play: async ({ canvasElement }) => {
		const canvas = within(canvasElement);
		const chipsOf = async (name: string) =>
			Array.from(
				(await canvas.findByText(name))
					.closest('li')!
					.querySelectorAll('.directLinkChip')
			).map((chip) => chip.textContent);
		await expect(await chipsOf('Flyer Schule')).toEqual(['Temporär']);
		await expect(await chipsOf('Plakat Rathaus')).toEqual([]);
		await expect(await chipsOf('Telefonsprechstunde')).toEqual([
			'Gast wählt'
		]);
	}
};

export const WithLinks: Story = {
	name: 'Links (desktop)',
	args: { initial: SAMPLE_LINKS },
	play: async ({ canvasElement }) => {
		const canvas = within(canvasElement);
		const tile = (await canvas.findByText('Flyer Schule')).closest('li')!;
		await userEvent.click(within(tile).getByRole('switch'));
		await expect(tile.className).toContain('directLinkTile--off');
		await userEvent.click(within(tile).getByRole('switch'));
		await expect(tile.className).not.toContain('directLinkTile--off');
	}
};

export const Empty: Story = {
	name: 'Empty — like the old "Terminübersicht"',
	args: { initial: [] },
	play: async ({ canvasElement }) => {
		const canvas = within(canvasElement);
		await expect(
			await canvas.findByTestId('direct-links-empty')
		).toBeTruthy();
		await expect(canvas.getByTestId('direct-links-create')).toBeTruthy();
	}
};

export const EditLink: Story = {
	name: 'Edit name, topic and temporary switch',
	args: { initial: SAMPLE_LINKS },
	play: async ({ canvasElement }) => {
		const canvas = within(canvasElement);
		await userEvent.click(
			await canvas.findByRole('button', {
				name: /Flyer Schule bearbeiten/
			})
		);
		const dialog = within(document.body).getByTestId(
			'direct-link-edit-dialog'
		);
		const name = within(dialog).getByLabelText('Name');
		await userEvent.clear(name);
		await userEvent.type(name, 'Flyer Gymnasium');
		const save = within(dialog).getByTestId('direct-link-edit-save');
		await expect(save).toBeEnabled();
		await userEvent.click(save);
		await expect(await canvas.findByText('Flyer Gymnasium')).toBeTruthy();
		await expect(
			within(document.body).queryByTestId('direct-link-edit-dialog')
		).toBeNull();
	}
};

/**
 * FE#2926 (Frank, 19 Dec 2026): a date set on a link books a real
 * appointment. No "Nur zur Orientierung" hint; before saving, one sentence
 * says the link ends after the appointment (24 hours, the shared default).
 */
export const EditBooksAppointment: Story = {
	name: 'Edit: a date books an appointment (FE#2926)',
	args: { initial: SAMPLE_LINKS },
	play: async ({ canvasElement }) => {
		const canvas = within(canvasElement);
		await userEvent.click(
			await canvas.findByRole('button', {
				name: /Flyer Schule bearbeiten/
			})
		);
		const dialog = within(
			within(document.body).getByTestId('direct-link-edit-dialog')
		);
		await expect(dialog.queryByText(/Nur zur Orientierung/)).toBeNull();
		await expect(
			dialog.queryByTestId('direct-link-edit-validity')
		).toBeNull();
		fireEvent.change(dialog.getByLabelText('Termin: Datum und Uhrzeit'), {
			target: { value: '2026-12-22T14:30' }
		});
		await expect(
			dialog.getByTestId('direct-link-edit-validity')
		).toHaveTextContent('Der Link gilt bis 24 Stunden nach dem Termin.');
		await expect(dialog.getByTestId('direct-link-edit-save')).toBeEnabled();
	}
};

/**
 * FE#2926: an old informational note stays as it is. It shows read-only,
 * is not turned into an appointment and can still be removed.
 */
export const EditOldNoteReadOnly: Story = {
	name: 'Edit: an old date note shows read-only (FE#2926)',
	args: { initial: SAMPLE_LINKS },
	play: async ({ canvasElement }) => {
		const canvas = within(canvasElement);
		await userEvent.click(
			await canvas.findByRole('button', {
				name: /Plakat Rathaus bearbeiten/
			})
		);
		const dialog = within(
			within(document.body).getByTestId('direct-link-edit-dialog')
		);
		const note = dialog.getByTestId('direct-link-edit-note');
		await expect(note).toHaveTextContent(/Notiertes Datum:/);
		await expect(note.querySelector('input')).toBeNull();
		await expect(
			dialog.getByLabelText('Termin: Datum und Uhrzeit')
		).toHaveValue('');
		await expect(
			dialog.getByTestId('direct-link-edit-save')
		).toBeDisabled();
		await userEvent.click(
			dialog.getByRole('button', { name: 'Entfernen' })
		);
		await expect(dialog.queryByTestId('direct-link-edit-note')).toBeNull();
		await expect(dialog.getByTestId('direct-link-edit-save')).toBeEnabled();
	}
};

/**
 * #2597 *3 (Frank, 2026-11-30): "Termine muss man auch löschen können."
 * The rows as in Meine Termine → "Links ohne Termin": a bin next to edit
 * asks first, then the link is gone.
 */
export const DeleteLinkAsks: Story = {
	name: 'Delete a link — asks first (#2597 *3)',
	args: { initial: SAMPLE_LINKS, variant: 'rows' },
	play: async ({ canvasElement }) => {
		const canvas = within(canvasElement);
		const row = (await canvas.findByText('Flyer Schule')).closest('li')!;
		await userEvent.click(
			within(row).getByRole('button', { name: /Flyer Schule löschen/ })
		);
		const dialog = await within(document.body).findByTestId(
			'direct-link-delete-dialog'
		);
		await expect(dialog).toHaveTextContent('Direkteinladung löschen?');
		await expect(dialog).toHaveTextContent('„Flyer Schule“');
	}
};

export const DeleteLinkDone: Story = {
	name: 'Delete a link — gone after confirming (#2597 *3)',
	args: { initial: SAMPLE_LINKS, variant: 'rows' },
	play: async ({ canvasElement }) => {
		const canvas = within(canvasElement);
		const row = (await canvas.findByText('Flyer Schule')).closest('li')!;
		await userEvent.click(
			within(row).getByRole('button', { name: /Flyer Schule löschen/ })
		);
		await userEvent.click(
			await within(document.body).findByTestId(
				'direct-link-delete-confirm'
			)
		);
		await expect(canvas.queryByText('Flyer Schule')).toBeNull();
		// "Plakat Rathaus" is past and folded away in rows (#2597 *2).
		await expect(canvas.getByText('Telefonsprechstunde')).toBeTruthy();
	}
};

export const Loading: Story = {
	args: { initial: [], state: 'loading' }
};

export const LoadFailed: Story = {
	name: 'Load failed',
	args: { initial: [], state: 'failed' }
};

export const Phone: Story = {
	name: 'Links (phone 390)',
	args: { initial: SAMPLE_LINKS, fullScreen: true },
	globals: { viewport: { value: 'mobile1', isRotated: false } },
	decorators: [
		(StoryComponent) => (
			<div style={{ maxWidth: 390 }}>
				<StoryComponent />
			</div>
		)
	]
};

const directInviteOff = {
	featureDirectInviteChatEnabled: false,
	featureDirectInviteAudioEnabled: false,
	featureDirectInviteVideoEnabled: false
};

/**
 * #1894 (Frank, 28 Oct): with chat, audio and video all off, a bookmarked
 * /direct-links leaves for the counsellor start page. No list is loaded.
 */
export const DirectInvitationOff: Story = {
	name: 'Direct invitation off: /direct-links goes to the start page',
	parameters: { router: { initialPath: '/direct-links' } },
	render: () => (
		<TenantContext.Provider
			value={
				{
					tenant: { id: 1, settings: directInviteOff },
					setTenant: () => undefined,
					updateTenantSettings: () => undefined
				} as any
			}
		>
			<UserDataContext.Provider
				value={
					{
						userData: { agencies: [] },
						setUserData: () => undefined,
						reloadUserData: async () => ({ agencies: [] })
					} as any
				}
			>
				<Routes>
					<Route
						path="/direct-links"
						element={<MyDirectLinksPage />}
					/>
					<Route
						path="/sessions/consultant/sessionPreview"
						element={<p>Startseite: Erstanfragen</p>}
					/>
				</Routes>
			</UserDataContext.Provider>
		</TenantContext.Provider>
	),
	play: async ({ canvasElement }) => {
		const canvas = within(canvasElement);
		await expect(
			await canvas.findByText('Startseite: Erstanfragen')
		).toBeTruthy();
		await expect(canvas.queryByTestId('my-direct-links-page')).toBeNull();
	}
};

/** A morning in the calendar list, so "past" does not move with the clock. */
const PAST_NOW = new Date('2026-11-30T10:00:00');
const PAST_LINKS: DirectLink[] = [
	...SAMPLE_LINKS,
	{
		...SAMPLE_LINKS[0],
		id: '4',
		name: 'Elternabend',
		scheduledAt: new Date('2026-11-19T18:00').toISOString()
	},
	{
		...SAMPLE_LINKS[2],
		id: '5',
		name: 'Sprechstunde heute',
		active: true,
		scheduledAt: new Date('2026-11-30T08:00').toISOString()
	}
];

/**
 * FE#2597 *2 (Frank, 30 Nov: "ausgeblendet, aufklappbar"): in the calendar's
 * rows, links noted for an earlier day are hidden. "Abgelaufene anzeigen (2)"
 * at the end folds them out; a time earlier today still shows.
 */
export const PastLinksFolded: Story = {
	name: 'Rows: past links hidden, expandable (#2597 *2)',
	render: () => (
		<div className="myDirectLinksPage" style={{ maxWidth: 960 }}>
			<MyDirectLinksView
				state="ready"
				links={PAST_LINKS}
				onToggle={() => undefined}
				onShowQr={() => undefined}
				onEdit={() => undefined}
				onRetry={() => undefined}
				onCopy={() => undefined}
				variant="rows"
				now={PAST_NOW}
				title="Links ohne Termin"
			/>
		</div>
	),
	play: async ({ canvasElement }) => {
		const canvas = within(canvasElement);
		await expect(canvas.queryByText('Plakat Rathaus')).toBeNull();
		await expect(canvas.queryByText('Elternabend')).toBeNull();
		await expect(canvas.getByText('Sprechstunde heute')).toBeVisible();
		await expect(canvas.getByText('Flyer Schule')).toBeVisible();
		const toggle = canvas.getByRole('button', {
			name: 'Abgelaufene anzeigen (2)'
		});
		await expect(toggle).toHaveAttribute('aria-expanded', 'false');
		await userEvent.click(toggle);
		await expect(
			canvas.getByRole('button', { name: 'Abgelaufene ausblenden' })
		).toHaveAttribute('aria-expanded', 'true');
		await expect(canvas.getByText('Plakat Rathaus')).toBeVisible();
		await expect(canvas.getByText('Elternabend')).toBeVisible();
	}
};
