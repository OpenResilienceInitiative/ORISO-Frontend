import * as React from 'react';
import { useState } from 'react';
import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, userEvent, within } from 'storybook/test';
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
					'#1894: the clock navigation entry "Meine Direktlinks". Copy, QR, on/off and edit (name, topic, temporary switch). Links are created only in "Create chat"; the round button leads there. Settings → "Meine Links" shows the same list. Sample data; the app reads UserService GET/PATCH /users/directlinks.'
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
		await expect(canvas.getByText('Plakat Rathaus')).toBeTruthy();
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
