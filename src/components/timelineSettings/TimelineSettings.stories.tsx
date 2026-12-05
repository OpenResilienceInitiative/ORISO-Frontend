import * as React from 'react';
import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, userEvent, waitFor, within } from 'storybook/test';
import { TimelineSettings } from './TimelineSettings';
import EventOutlinedIcon from '@mui/icons-material/EventOutlined';
import { ProfileCard } from '../profile/ProfileCard';
import '../profile/profile.styles';
import '../app/authenticatedApp.styles.scss';
import {
	TIMELINE_SETTING_OPTIONS,
	TIMELINE_SETTINGS_VERSION,
	type TimelineSettings as TimelineSettingsValue
} from '../../utils/timelineSettings/model';
import {
	TIMELINE_SETTINGS_EVENT_TYPE,
	timelineSettingsStore
} from '../../utils/timelineSettings/store';

/** A Matrix client that has synced and keeps account data in memory. */
const storyClient = (initial?: Partial<TimelineSettingsValue>) => {
	const accountData = new Map<string, unknown>();
	if (initial && Object.keys(initial).length > 0) {
		accountData.set(TIMELINE_SETTINGS_EVENT_TYPE, {
			version: TIMELINE_SETTINGS_VERSION,
			...initial
		});
	}
	return {
		getUserId: () => '@storybook:oriso.test',
		getSyncState: () => 'PREPARED',
		getAccountData: (type: string) =>
			accountData.has(type)
				? { getContent: () => accountData.get(type) }
				: undefined,
		setAccountData: (type: string, content: unknown) => {
			accountData.set(type, content);
			return Promise.resolve({});
		},
		on: () => {},
		removeListener: () => {},
		stored: () => accountData.get(TIMELINE_SETTINGS_EVENT_TYPE)
	};
};

type StoryArgs = Partial<
	Pick<TimelineSettingsValue, 'scrollModel' | 'reveal' | 'pastDate'>
>;

const meta = {
	title: 'Profile/Anzeige/Timeline settings',
	component: TimelineSettings,
	argTypes: {
		scrollModel: {
			control: 'inline-radio',
			options: [...TIMELINE_SETTING_OPTIONS.scrollModel]
		},
		reveal: {
			control: 'inline-radio',
			options: [...TIMELINE_SETTING_OPTIONS.reveal]
		},
		pastDate: {
			control: 'inline-radio',
			options: [...TIMELINE_SETTING_OPTIONS.pastDate]
		}
	} as any,
	// Before render: attaching notifies subscribers, which must not happen mid-render.
	beforeEach: ({ args }) => {
		timelineSettingsStore.resetForTests();
		timelineSettingsStore.attachClient(
			storyClient(args as StoryArgs) as any
		);
		return () => timelineSettingsStore.resetForTests();
	},
	decorators: [
		// As in the profile: the shared card shell with its header icon
		// (profileSettings.routes.ts mounts the card with EventOutlined).
		(Story) => (
			<div
				className="profile"
				style={{
					padding: 16,
					background: 'var(--m3-surface, #fdf8f8)'
				}}
			>
				<div className="profile__cards" style={{ maxWidth: 560 }}>
					<ProfileCard icon={EventOutlinedIcon}>
						<Story />
					</ProfileCard>
				</div>
			</div>
		)
	],
	parameters: {
		docs: {
			description: {
				component:
					'ADR-021 — "Anzeige" section for the appointments in the conversation list. ' +
					'Stored in Matrix account data (`org.oriso.timeline_settings`).'
			}
		}
	}
} satisfies Meta<StoryArgs>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Defaults: Story = {
	name: 'Defaults — two areas, nothing opens, date at the tag',
	play: async ({ canvasElement }) => {
		const canvas = within(canvasElement);
		await expect(
			canvas.getByRole('button', { name: /Termine oben/ })
		).toHaveAttribute('aria-pressed', 'true');
		await expect(
			canvas.getByRole('button', { name: /Nichts/ })
		).toHaveAttribute('aria-pressed', 'true');
		await expect(
			canvas.getByRole('button', { name: /In der Kartenecke/ })
		).toHaveAttribute('aria-pressed', 'true');
	}
};

export const ChangeIsStored: Story = {
	name: 'A choice is stored for every device',
	play: async ({ canvasElement }) => {
		const canvas = within(canvasElement);
		await userEvent.click(
			canvas.getByRole('button', { name: /einer Zeitleiste/ })
		);
		await userEvent.click(
			canvas.getByRole('button', { name: /Den nächsten Termin/ })
		);
		await waitFor(() =>
			expect(timelineSettingsStore.getState().settings).toMatchObject({
				scrollModel: 'single',
				reveal: 'next'
			})
		);
		await expect(
			canvas.getByRole('button', { name: /einer Zeitleiste/ })
		).toHaveAttribute('aria-pressed', 'true');
	}
};

export const Phone390: Story = {
	name: 'Phone 390 px',
	globals: { viewport: { value: 'phone390' } }
};

export const Phone390Dark: Story = {
	name: 'Phone 390 px, dark',
	globals: { viewport: { value: 'phone390' }, scheme: 'dark' }
};

export const DesktopDark: Story = {
	name: 'Desktop, dark',
	globals: { scheme: 'dark' }
};

/** Controls: pick any combination; the card and its hints follow. */
export const Playground: Story = {
	name: 'Playground — any combination via controls',
	args: { scrollModel: 'single', reveal: 'half', pastDate: 'line' } as any
};

export const HintsFollowTheChoice: Story = {
	name: 'Every option explains itself',
	play: async ({ canvasElement }) => {
		const canvas = within(canvasElement);
		await expect(
			canvas.getByText(/eigenen Bereich/, { selector: 'p' })
		).toBeVisible();
		await userEvent.click(
			canvas.getByRole('button', { name: /einer Zeitleiste/ })
		);
		await expect(canvas.getByText(/Linie „Jetzt“/)).toBeVisible();
		await userEvent.click(
			canvas.getByRole('button', { name: /Fast alles/ })
		);
		await expect(canvas.getByText(/fast die ganze Liste/)).toBeVisible();
		await userEvent.click(
			canvas.getByRole('button', { name: /eigenen Zeile/ })
		);
		await expect(
			canvas.getByText(/in einer eigenen Zeile\./)
		).toBeVisible();
	}
};

/** All 24 combinations (2 layouts × 4 reveals × 3 dates), chosen and stored. */
export const AllCombinations: Story = {
	name: 'All option combinations are chosen and stored',
	play: async ({ canvasElement }) => {
		for (const scrollModel of TIMELINE_SETTING_OPTIONS.scrollModel) {
			for (const reveal of TIMELINE_SETTING_OPTIONS.reveal) {
				for (const pastDate of TIMELINE_SETTING_OPTIONS.pastDate) {
					const combination = { scrollModel, reveal, pastDate };
					for (const [key, value] of Object.entries(combination)) {
						const tile = canvasElement.querySelector(
							`[data-cy="timelineSettings-${key}-${value}"]`
						);
						if (!(tile instanceof HTMLElement)) {
							throw new Error(`missing tile ${key}=${value}`);
						}
						if (tile.getAttribute('aria-pressed') !== 'true') {
							await userEvent.click(tile);
						}
						await waitFor(() =>
							expect(tile).toHaveAttribute('aria-pressed', 'true')
						);
					}
					await waitFor(() =>
						expect(
							timelineSettingsStore.getState().settings
						).toMatchObject(combination)
					);
				}
			}
		}
	}
};

export const Phone320: Story = {
	name: 'Phone 320 px',
	globals: { viewport: { value: 'phone320' } }
};

export const Phone320Dark: Story = {
	name: 'Phone 320 px, dark',
	globals: { viewport: { value: 'phone320' }, scheme: 'dark' }
};
