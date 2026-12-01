import * as React from 'react';
import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, userEvent, waitFor, within } from 'storybook/test';
import { TimelineSettings } from './TimelineSettings';
import { TimelineSettingsPreview } from './TimelineSettingsPreview';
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
		(Story) => (
			<div style={{ maxWidth: 480, padding: 16 }}>
				<Story />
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

/** Controls: pick any combination; the card, its hints and the sketch follow. */
export const Playground: Story = {
	name: 'Playground — any combination via controls',
	args: { scrollModel: 'single', reveal: 'half', pastDate: 'line' } as any
};

export const HintsFollowTheChoice: Story = {
	name: 'Every option explains itself and redraws the sketch',
	play: async ({ canvasElement }) => {
		const canvas = within(canvasElement);
		const preview = canvasElement.querySelector(
			'[data-cy="timeline-settings-preview"]'
		) as HTMLElement;
		await expect(
			canvas.getByText(/eigenen Bereich/, { selector: 'p' })
		).toBeVisible();
		await userEvent.click(
			canvas.getByRole('button', { name: /einer Zeitleiste/ })
		);
		await expect(canvas.getByText(/Linie „Jetzt“/)).toBeVisible();
		await waitFor(() =>
			expect(preview).toHaveAttribute('data-scroll-model', 'single')
		);
		await userEvent.click(
			canvas.getByRole('button', { name: /Fast alles/ })
		);
		await expect(canvas.getByText(/fast die ganze Liste/)).toBeVisible();
		await waitFor(() =>
			expect(preview).toHaveAttribute('data-reveal', 'most')
		);
		await userEvent.click(
			canvas.getByRole('button', { name: /eigenen Zeile/ })
		);
		await expect(
			canvas.getByText(/in einer eigenen Zeile\./)
		).toBeVisible();
		await waitFor(() =>
			expect(preview).toHaveAttribute('data-past-date', 'line')
		);
	}
};

/** The sketch for all 24 combinations (2 layouts × 4 reveals × 3 dates). */
export const AllCombinations: Story = {
	name: 'All option combinations (sketch)',
	render: () => (
		<div
			style={{
				display: 'grid',
				gridTemplateColumns: 'repeat(auto-fill, minmax(104px, 1fr))',
				gap: 12,
				maxWidth: 960,
				fontSize: 11,
				color: 'var(--m3-on-surface-variant)'
			}}
		>
			{TIMELINE_SETTING_OPTIONS.scrollModel.flatMap((scrollModel) =>
				TIMELINE_SETTING_OPTIONS.reveal.flatMap((reveal) =>
					TIMELINE_SETTING_OPTIONS.pastDate.map((pastDate) => (
						<figure
							key={`${scrollModel}-${reveal}-${pastDate}`}
							style={{ margin: 0 }}
						>
							<TimelineSettingsPreview
								settings={{ scrollModel, reveal, pastDate }}
							/>
							<figcaption style={{ marginTop: 4 }}>
								{scrollModel} · {reveal} · {pastDate}
							</figcaption>
						</figure>
					))
				)
			)}
		</div>
	),
	decorators: [(Story) => <Story />],
	play: async ({ canvasElement }) => {
		await expect(
			canvasElement.querySelectorAll(
				'[data-cy="timeline-settings-preview"]'
			)
		).toHaveLength(24);
	}
};

export const AllCombinationsDark: Story = {
	...AllCombinations,
	name: 'All option combinations (sketch), dark',
	globals: { scheme: 'dark' }
};

export const Phone320: Story = {
	name: 'Phone 320 px',
	globals: { viewport: { value: 'phone320' } }
};
