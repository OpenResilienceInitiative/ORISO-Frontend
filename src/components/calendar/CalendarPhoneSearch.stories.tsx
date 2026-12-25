import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, fn, userEvent, waitFor, within } from 'storybook/test';
import { CalendarPhoneSearch } from './CalendarPhoneSearch';
import {
	COLLEAGUE_ENTRIES,
	COLLEAGUES,
	CONVERSATIONS,
	ME,
	OWN_ENTRIES,
	STORY_NOW
} from './calendarStoryData';
import type { CalendarConversation } from './calendarModel';
import { phone390Globals } from '../message/messageStoryShell';
import './calendar.styles.scss';

// mutige_eule has a second conversation on another topic: "Personen" shows
// her once, "Gespräche" twice.
const CHATS: CalendarConversation[] = [
	...CONVERSATIONS.map((c) =>
		c.username === 'mutige_eule' ? { ...c, detail: 'Schulden · 4402' } : c
	),
	{
		sessionId: 4410,
		username: 'mutige_eule',
		detail: 'Wohnen · 4410',
		avatar: CONVERSATIONS.find((c) => c.username === 'mutige_eule')?.avatar
	}
];

const meta = {
	title: 'Templates/Calendar/Phone search (FE#2744 *6)',
	component: CalendarPhoneSearch,
	globals: { ...phone390Globals, locale: 'de' },
	parameters: {
		layout: 'fullscreen',
		docs: {
			description: {
				component:
					'FE#2744 checkpoint 6: "Suche" in the phone header opens a full-screen search for appointments, people (advice seekers and colleagues) and conversations, with rows like the "+ Neu" person search. Three layouts for the product owner to choose from: sections, people first, tabs.'
			}
		}
	},
	args: {
		ownerId: ME,
		now: STORY_NOW,
		entries: [...OWN_ENTRIES, ...COLLEAGUE_ENTRIES],
		conversations: CHATS,
		colleagues: COLLEAGUES,
		layout: 'people',
		onShowEntry: fn(),
		onOpenChat: fn(),
		onCreateWith: fn(),
		onShowColleague: fn(),
		onCreateCircle: fn(),
		onClose: fn()
	}
} satisfies Meta<typeof CalendarPhoneSearch>;

export default meta;
type Story = StoryObj<typeof meta>;

/* --------------------------------------------- A: sections */

export const SectionsOpened: Story = {
	name: 'A · Sections — opened, nothing typed',
	args: { layout: 'sections' },
	play: async ({ canvasElement }) => {
		const canvas = within(canvasElement);
		await expect(
			canvas.getByRole('heading', { name: 'Als Nächstes' })
		).toBeTruthy();
		await expect(document.activeElement).toBe(
			canvas.getByRole('searchbox')
		);
	}
};

export const SectionsTyped: Story = {
	name: 'A · Sections — "mu" typed',
	args: { layout: 'sections', initialQuery: 'mu' }
};

export const SectionsPerson: Story = {
	name: 'A · Sections — a person picked',
	args: { layout: 'sections', initialQuery: 'mutige' },
	play: async ({ canvasElement, args }) => {
		const canvas = within(canvasElement);
		await userEvent.click(
			await canvas.findByRole('button', {
				name: /^mutige_eule Ratsuchende/
			})
		);
		await expect(canvas.getByText('Termin mit mutige_eule')).toBeTruthy();
		await userEvent.click(canvas.getByText('Termin mit mutige_eule'));
		await expect(args.onCreateWith).toHaveBeenCalledWith(4402);
	}
};

/* ----------------------------------------- B: people first */

export const PeopleOpened: Story = {
	name: 'B · People first — opened',
	args: { layout: 'people' }
};

export const PeopleTyped: Story = {
	name: 'B · People first — "mu" typed',
	args: { layout: 'people', initialQuery: 'mu' }
};

export const PeoplePicked: Story = {
	name: 'B · People first — a person picked',
	args: { layout: 'people' },
	play: async ({ canvasElement }) => {
		const canvas = within(canvasElement);
		await userEvent.click(
			await canvas.findByRole('button', { name: 'mutige_eule' })
		);
		await expect(
			canvas.getByRole('button', { name: 'mutige_eule entfernen' })
		).toBeTruthy();
	}
};

export const PeopleTwoPicked: Story = {
	name: 'B · People first — two people picked (group)',
	play: async ({ canvasElement, args }) => {
		const canvas = within(canvasElement);
		await userEvent.click(
			await canvas.findByRole('button', { name: 'mutige_eule' })
		);
		await userEvent.click(
			await canvas.findByRole('button', { name: 'ruhiges_yak' })
		);
		await expect(
			canvas.getByRole('button', { name: 'ruhiges_yak entfernen' })
		).toBeTruthy();
		await expect(
			canvas.getByText('Weitere Person hinzufügen')
		).toBeTruthy();
		// One appointment for several advice seekers needs a backend
		// endpoint: a Gesprächskreis instead (Frank, 2 Dec 2026).
		await expect(canvas.queryByText(/^Termin mit/)).toBeNull();
		await userEvent.click(
			canvas.getByRole('button', { name: 'Gesprächskreis anlegen' })
		);
		await expect(args.onCreateCircle).toHaveBeenCalledWith([
			'mutige_eule',
			'ruhiges_yak'
		]);
	}
};

export const PeopleColleaguesOnly: Story = {
	name: 'B · People first — only colleagues',
	play: async ({ canvasElement }) => {
		const canvas = within(canvasElement);
		await userEvent.click(
			await canvas.findByRole('button', { name: 'Kolleg:innen' })
		);
		await expect(
			canvas.queryByRole('button', { name: 'mutige_eule' })
		).toBeNull();
		const kaya = canvas.getByRole('button', { name: 'A. Kaya' });
		await expect(kaya).toBeTruthy();
		// US#1849: the owl A. Kaya picked, E. Demir's initials on the
		// counsellor circle, not an advice seeker's tone.
		await waitFor(() =>
			expect(
				kaya.querySelector(
					'[data-testid="counsellor-avatar"][data-avatar-kind="ICON"]'
				)
			).not.toBeNull()
		);
		await expect(
			canvas
				.getByRole('button', { name: 'E. Demir' })
				.querySelector('.calPhoneSearch__avatar')?.className
		).toContain('calAvatar--counsellor');
	}
};

export const CloseAtTheBottom: Story = {
	name: 'Close button at the bottom',
	play: async ({ canvasElement, args }) => {
		await userEvent.click(
			within(canvasElement).getByRole('button', { name: 'Schließen' })
		);
		await expect(args.onClose).toHaveBeenCalled();
	}
};

/* -------------------------------------------------- C: tabs */

export const TabsOpened: Story = {
	name: 'C · Tabs — "mu" typed',
	args: { layout: 'tabs', initialQuery: 'mu' }
};

export const TabsAppointments: Story = {
	name: 'C · Tabs — "Termine" tab',
	args: { layout: 'tabs', initialQuery: 'mu' },
	play: async ({ canvasElement }) => {
		const canvas = within(canvasElement);
		await userEvent.click(canvas.getByRole('tab', { name: /Termine/ }));
		await expect(
			canvas.getByRole('tab', { name: /Termine/ })
		).toHaveAttribute('aria-selected', 'true');
	}
};

/* ------------------------------------------------- shared */

export const NothingFound: Story = {
	name: 'Nothing found',
	args: { initialQuery: 'zzz' },
	play: async ({ canvasElement }) => {
		await expect(
			within(canvasElement).getByText('Nichts gefunden für „zzz“.')
		).toBeTruthy();
	}
};

export const EscapeCloses: Story = {
	name: 'Escape closes',
	play: async ({ canvasElement, args }) => {
		await within(canvasElement).findByRole('searchbox');
		await userEvent.keyboard('{Escape}');
		await expect(args.onClose).toHaveBeenCalled();
	}
};
