import * as React from 'react';
import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, waitFor } from 'storybook/test';
import ManageHistoryOutlinedIcon from '@mui/icons-material/ManageHistoryOutlined';
import { ProfileCard } from '../ProfileCard';
import { AppointmentDelegationPanel } from './AppointmentDelegationPanel';
import { CENTRE_NORD } from './appointmentDelegationStoryData';
import '../profile.styles.scss';

/**
 * #2712 wired: the tile as the profile mounts it, loading the stored rule
 * and the centre's colleagues and saving every change. UserService does not
 * serve the endpoint yet, so `fetch` is stubbed with the proposed contract
 * (see `src/api/apiAppointmentDelegation.ts`).
 */
const AGENCY = { id: 11, name: CENTRE_NORD.name };

interface Stub {
	get?: 'rules' | 'error';
	put?: 'ok' | 'error';
}

const stubFetch =
	({ get = 'rules', put = 'ok' }: Stub) =>
	() => {
		const originalFetch = globalThis.fetch;
		const json = (body: unknown, status = 200) =>
			new Response(JSON.stringify(body), {
				status,
				headers: { 'Content-Type': 'application/json' }
			});
		globalThis.fetch = async (input, init) => {
			const url =
				input instanceof Request
					? input.url
					: typeof input === 'string'
						? input
						: input.toString();
			if (url.includes('/consultants/appointment-delegation')) {
				const method =
					init?.method ??
					(input instanceof Request ? input.method : 'GET');
				if (method.toUpperCase() === 'PUT') {
					return put === 'ok'
						? new Response(null, { status: 204 })
						: json({}, 500);
				}
				return get === 'error'
					? json({}, 500)
					: json({
							rules: [
								{
									agencyId: AGENCY.id,
									mode: 'AGENCY',
									excludedConsultantIds: ['u-bart'],
									selectedConsultantIds: []
								}
							]
						});
			}
			if (url.includes('/service/users/consultants?agencyId=')) {
				return json(
					CENTRE_NORD.colleagues.map((person) => ({
						consultantId: person.id,
						displayName: person.name,
						username: person.secondary ?? person.id,
						firstName: '',
						lastName: ''
					}))
				);
			}
			return originalFetch(input, init);
		};
		return () => {
			globalThis.fetch = originalFetch;
		};
	};

const meta = {
	component: AppointmentDelegationPanel,
	args: { agencies: [AGENCY], selfId: 'u-marge' },
	beforeEach: stubFetch({}),
	decorators: [
		(Story) => (
			<div className="profile__cards" style={{ maxWidth: 1040 }}>
				<ProfileCard icon={ManageHistoryOutlinedIcon}>
					<Story />
				</ProfileCard>
			</div>
		)
	]
} satisfies Meta<typeof AppointmentDelegationPanel>;

export default meta;
type Story = StoryObj<typeof meta>;

const phone390 = { viewport: { value: 'phone390' } };

const modeButtons = async (canvas) => [
	await canvas.findByRole('button', { name: /Ganze Stelle/ }),
	canvas.getByRole('button', { name: /^Ausgewählte$/ })
];

export const Desktop: Story = {
	name: 'Wired — desktop, segments in one row',
	play: async ({ canvas }) => {
		const [agency, selected] = await modeButtons(canvas);
		await expect(agency).toHaveAttribute('aria-pressed', 'true');
		// The stored exception came from the server.
		await expect(
			await canvas.findByRole('button', { name: 'Bart Simpson' })
		).toHaveAttribute('aria-pressed', 'false');
		const a = agency.getBoundingClientRect();
		const b = selected.getBoundingClientRect();
		await expect(Math.abs(a.top - b.top)).toBeLessThan(1);
		// 1 px divider between the halves.
		await expect(Math.abs(a.width - b.width)).toBeLessThan(2);
		// A language with longer words ends in an ellipsis, never wraps.
		const label = agency.querySelector(
			'.appointmentDelegation__modeLabel'
		)!;
		await expect(getComputedStyle(label).textOverflow).toBe('ellipsis');
		await expect(getComputedStyle(label).whiteSpace).toBe('nowrap');
	}
};

export const Phone390: Story = {
	name: 'Wired — phone 390, segments stacked',
	globals: phone390,
	play: async ({ canvas }) => {
		const [agency, selected] = await modeButtons(canvas);
		const a = agency.getBoundingClientRect();
		const b = selected.getBoundingClientRect();
		await expect(b.top).toBeGreaterThanOrEqual(a.bottom - 1);
		// 1 px divider between the halves.
		await expect(Math.abs(a.width - b.width)).toBeLessThan(2);
		const group = agency.parentElement!.getBoundingClientRect();
		await expect(Math.abs(a.width - group.width)).toBeLessThan(3);
	}
};

export const Saved: Story = {
	name: 'Wired — change is saved',
	play: async ({ canvas, userEvent }) => {
		await userEvent.click(
			await canvas.findByRole('button', { name: 'Lisa Simpson' })
		);
		await expect(await canvas.findByText('Gespeichert')).toBeVisible();
	}
};

export const SaveFails: Story = {
	name: 'Wired — save fails, change taken back',
	beforeEach: stubFetch({ put: 'error' }),
	play: async ({ canvas, userEvent }) => {
		const lisa = await canvas.findByRole('button', {
			name: 'Lisa Simpson'
		});
		await userEvent.click(lisa);
		await expect(
			await canvas.findByText(/^Nicht gespeichert/)
		).toBeVisible();
		await waitFor(() =>
			expect(
				canvas.getByRole('button', { name: 'Lisa Simpson' })
			).toHaveAttribute('aria-pressed', 'true')
		);
	}
};

export const LoadFails: Story = {
	name: 'Wired — loading fails, retry offered',
	beforeEach: stubFetch({ get: 'error' }),
	play: async ({ canvas }) => {
		await expect(
			await canvas.findByText(
				'Die Einstellung konnte nicht geladen werden.'
			)
		).toBeVisible();
		await expect(
			canvas.getByRole('button', { name: 'Erneut versuchen' })
		).toBeEnabled();
		await expect(
			canvas.queryByTestId('appointment-delegation')
		).not.toBeInTheDocument();
	}
};
