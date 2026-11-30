/**
 * The 1:1 header "+" as a menu (Frank, 17.11.2026): "Supervisor verwalten"
 * (a colleague watches along, the case stays) and "Beratung übergeben" (the
 * case moves to a colleague). Desktop only, for the assigned counsellor.
 */
import * as React from 'react';
import { useRef } from 'react';
import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, fn, within } from 'storybook/test';
import { HeaderPlusMenu } from './HeaderPlusMenu';
import { ChatroomMainInteractionIcon } from './ChatroomMainInteractionIcon';
import './sessionHeader.styles.scss';

const Frame = (
	props: Omit<React.ComponentProps<typeof HeaderPlusMenu>, 'opener'>
) => {
	const opener = useRef<HTMLDivElement>(null);
	return (
		<div style={{ padding: 16, minHeight: 260 }}>
			<div ref={opener}>
				<ChatroomMainInteractionIcon
					type="nearby"
					showAddIcon
					addLabel="Hinzufügen oder übergeben"
					addExpanded
					onAddClick={() => undefined}
				/>
			</div>
			<HeaderPlusMenu {...props} opener={opener} />
		</div>
	);
};

const meta = {
	title: 'Components/Session/HeaderPlusMenu',
	component: Frame,
	args: {
		supervisionAvailable: true,
		onSupervision: fn(),
		onHandover: fn(),
		onClose: fn()
	}
} satisfies Meta<typeof Frame>;
export default meta;
type Story = StoryObj<typeof meta>;

/** Supervision can be managed here: both entries active. */
export const SupervisionAndHandover: Story = {
	play: async () => {
		const menu = await within(document.body).findByRole('menu');
		await expect(
			within(menu)
				.getAllByRole('menuitem')
				.map((i) => i.hasAttribute('disabled'))
		).toEqual([false, false]);
	}
};

/** Supervision is off for this agency/topic: its entry is grey with the reason; handover stays. */
export const SupervisionUnavailable: Story = {
	args: {
		supervisionAvailable: false,
		supervisionUnavailableLabel:
			'Supervisor hinzufügen – hier nicht verfügbar'
	},
	play: async () => {
		const menu = await within(document.body).findByRole('menu');
		const [supervision, handover] = within(menu).getAllByRole('menuitem');
		await expect(supervision).toBeDisabled();
		await expect(handover).toBeEnabled();
	}
};

/** The agency answer is still loading: supervision waits, handover is ready. */
export const SupervisionStillLoading: Story = {
	args: { supervisionAvailable: false }
};

/**
 * FE#2494 *4 (Frank, 30.11.2026): a colleague reading a Teamberatung case.
 * "Fall übernehmen" replaces "Beratung übergeben"; the advice seeker must agree.
 */
export const TeamberatungTakeover: Story = {
	args: {
		supervisionAvailable: false,
		supervisionUnavailableLabel:
			'Supervisor hinzufügen – hier nicht verfügbar',
		onHandover: undefined,
		teamTakeover: { pending: false, onRequest: fn() }
	},
	play: async ({ args }) => {
		const menu = await within(document.body).findByRole('menu');
		const items = within(menu).getAllByRole('menuitem');
		await expect(items).toHaveLength(2);
		await expect(items[1]).toHaveTextContent('Fall übernehmen');
		await expect(items[1]).toBeEnabled();
		items[1].click();
		await expect(args.teamTakeover?.onRequest).toHaveBeenCalled();
	}
};

/** The takeover waits for the advice seeker's answer: grey, says so. */
export const TeamberatungTakeoverPending: Story = {
	args: {
		supervisionAvailable: false,
		supervisionUnavailableLabel:
			'Supervisor hinzufügen – hier nicht verfügbar',
		onHandover: undefined,
		teamTakeover: { pending: true, onRequest: fn() }
	},
	play: async () => {
		const menu = await within(document.body).findByRole('menu');
		const takeover = within(menu).getAllByRole('menuitem')[1];
		await expect(takeover).toBeDisabled();
		await expect(takeover).toHaveTextContent(
			'Wartet auf die Zustimmung der ratsuchenden Person'
		);
	}
};
