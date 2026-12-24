import * as React from 'react';
import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, fn, userEvent, waitFor, within } from 'storybook/test';
import { RecommendFurtherCounsellingDialog } from './RecommendFurtherCounsellingDialog';

const topics = [
	{ id: 7, name: 'Schulden', slug: 'debt' },
	{ id: 9, name: 'Familie', slug: 'family' },
	{ id: 11, name: 'Sucht', slug: 'addiction' },
	{ id: 13, name: 'Schwangerschaft', slug: 'pregnancy' }
];

const meta = {
	title: 'Chat/System messages/Further counselling/Recommend modal',
	component: RecommendFurtherCounsellingDialog,
	tags: ['autodocs'],
	parameters: {
		layout: 'fullscreen',
		docs: {
			description: {
				component:
					'FE#1876. The counsellor’s modal behind "Weitere Beratung empfehlen": every registration topic (current one included) in the registration topic search — icons and multilingual search terms, on the ORISO M3 dialog surface, an optional note of up to 1000 characters, and "Empfehlung senden". Only the topic list is served by a fixture here.'
			}
		}
	},
	args: { open: true, sessionId: 3363, onClose: fn(), onSent: fn() },
	beforeEach: () => {
		const originalFetch = globalThis.fetch;
		const fixture: typeof fetch = async (input, init) => {
			const url = new URL(new Request(input, init).url);
			if (url.pathname === '/service/topic/public') {
				return Response.json(topics);
			}
			return originalFetch(input, init);
		};
		globalThis.fetch = fixture;
		return () => {
			if (globalThis.fetch === fixture) globalThis.fetch = originalFetch;
		};
	},
	render: (args) => (
		<div style={{ minHeight: 640 }}>
			<RecommendFurtherCounsellingDialog {...args} />
		</div>
	)
} satisfies Meta<typeof RecommendFurtherCounsellingDialog>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Empty: Story = {
	play: async () => {
		const view = within(document.body);
		const dialog = await view.findByRole('dialog');
		await waitFor(() => expect(dialog).toBeVisible());
		await expect(
			view.getByRole('button', {
				name: /Empfehlung senden|Send recommendation/
			})
		).toBeDisabled();
		// ORISO M3 surface: no MUI elevation overlay (grey in dark mode).
		const surface = view.getByTestId(
			'recommend-further-counselling-dialog'
		);
		await expect(surface.className).toContain('m3Dialog__surface');
		await expect(getComputedStyle(surface).backgroundImage).toBe('none');
		// House anatomy: hero icon above the title.
		await expect(
			surface.querySelector('.m3Dialog__heroIcon svg')
		).not.toBeNull();
	}
};

/** The topic of the conversation is preselected; the counsellor can change it. */
export const CurrentTopicPreselected: Story = {
	args: { currentTopicId: 9 },
	play: async () => {
		const view = within(document.body);
		const field = await view.findByRole('combobox', {
			name: /Thema|Topic/
		});
		await waitFor(() => expect(field).toHaveValue('Familie'));
		await expect(
			view.getByRole('button', {
				name: /Empfehlung senden|Send recommendation/
			})
		).toBeEnabled();
	}
};

/** Typing searches the catalogue like registration does; a pick shows its icon. */
export const SearchTopic: Story = {
	play: async () => {
		const view = within(document.body);
		const field = await view.findByRole('combobox', {
			name: /Thema|Topic/
		});
		await userEvent.click(field);
		await userEvent.type(field, 'Schul');
		const option = await view.findByRole('option', { name: /Schulden/ });
		// The list sits on the dialog's tone, not on a white sheet.
		const listPaper = option.closest(
			'.MuiAutocomplete-paper'
		) as HTMLElement;
		await expect(getComputedStyle(listPaper).backgroundColor).not.toBe(
			'rgb(255, 255, 255)'
		);
		await expect(option.querySelector('img')).not.toBeNull();
		await userEvent.click(option);
		await waitFor(() => expect(field).toHaveValue('Schulden'));
		await expect(view.getByTestId('topic-search-field-icon')).toBeVisible();
		await expect(
			view.getByRole('button', {
				name: /Empfehlung senden|Send recommendation/
			})
		).toBeEnabled();
	}
};

export const TopicMenuOpen: Story = {
	play: async () => {
		const view = within(document.body);
		const field = await view.findByRole('combobox', {
			name: /Thema|Topic/
		});
		await userEvent.click(field);
		const option = await view.findByRole('option', { name: /Schulden/ });
		const paper = option.closest('.MuiAutocomplete-paper');
		await expect(paper).not.toBeNull();
		await expect(getComputedStyle(paper!).boxShadow).toBe(
			'rgba(0, 0, 0, 0.12) 0px 4px 12px 0px'
		);
		await expect(getComputedStyle(option).paddingBlock).toBe('8px');
	}
};

export const WithNote: Story = {
	play: async () => {
		const view = within(document.body);
		const note = await view.findByRole('textbox', {
			name: /Notiz|Note/
		});
		await userEvent.type(note, 'Bitte melden Sie sich dort direkt.');
		await waitFor(() => expect(view.getByText(/34 \/ 1000/)).toBeVisible());
	}
};
