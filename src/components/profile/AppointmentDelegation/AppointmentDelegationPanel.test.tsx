// @vitest-environment oriso-jsdom
import * as React from 'react';
import { afterEach, beforeEach, expect, it, vi } from 'vite-plus/test';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { AppointmentDelegationPanel } from './AppointmentDelegationPanel';

const { getMock, putMock, colleaguesMock } = vi.hoisted(() => ({
	getMock: vi.fn(),
	putMock: vi.fn(),
	colleaguesMock: vi.fn()
}));
vi.mock('../../../api/apiAppointmentDelegation', () => ({
	apiGetAppointmentDelegation: () => getMock(),
	apiPutAppointmentDelegation: (value: unknown) => putMock(value)
}));
vi.mock('../../../api/apiGetAgencyConsultantList', () => ({
	fetchAgencyConsultantList: (id: string) => colleaguesMock(id)
}));
vi.mock('react-i18next', () => ({
	useTranslation: () => ({ t: (key: string) => key })
}));

const AGENCIES = [{ id: 7, name: 'Beratungsstelle Nord' }];

beforeEach(() => {
	colleaguesMock.mockResolvedValue([
		{ consultantId: 'me', displayName: 'Marge', username: 'marge' },
		{ consultantId: 'c-herb', displayName: 'Herb Powell', username: 'herb' }
	]);
});
afterEach(() => {
	cleanup();
	vi.clearAllMocks();
});

const renderPanel = () =>
	render(<AppointmentDelegationPanel agencies={AGENCIES} selfId="me" />);

it('shows a loading state, then the stored rule without the counsellor herself', async () => {
	getMock.mockResolvedValue({
		'7': { mode: 'agency', excludedIds: ['c-herb'], selectedIds: [] }
	});
	renderPanel();
	expect(
		screen.getByText('profile.appointmentDelegation.loading')
	).toBeTruthy();
	const herb = await screen.findByTestId(
		'appointment-delegation-person-c-herb'
	);
	expect(herb.getAttribute('aria-pressed')).toBe('false');
	expect(screen.queryByTestId('appointment-delegation-person-me')).toBeNull();
	expect(colleaguesMock).toHaveBeenCalledWith('7');
});

it('shows an error with retry when loading fails, never the tile', async () => {
	getMock.mockRejectedValueOnce(new Error('500'));
	getMock.mockResolvedValueOnce({});
	renderPanel();
	expect(
		await screen.findByText('profile.appointmentDelegation.loadError')
	).toBeTruthy();
	expect(screen.queryByTestId('appointment-delegation')).toBeNull();
	fireEvent.click(
		screen.getByRole('button', {
			name: 'profile.appointmentDelegation.retry'
		})
	);
	expect(await screen.findByTestId('appointment-delegation')).toBeTruthy();
});

it('saves the whole value after a change and confirms it', async () => {
	getMock.mockResolvedValue({});
	putMock.mockResolvedValue(undefined);
	renderPanel();
	fireEvent.click(
		await screen.findByTestId('appointment-delegation-person-c-herb')
	);
	expect(putMock).toHaveBeenCalledWith({
		'7': { mode: 'agency', excludedIds: ['c-herb'], selectedIds: [] }
	});
	expect(
		await screen.findByText('profile.appointmentDelegation.saved')
	).toBeTruthy();
});

it('rolls back and says so when saving fails', async () => {
	getMock.mockResolvedValue({});
	putMock.mockRejectedValue(new Error('500'));
	renderPanel();
	const herb = await screen.findByTestId(
		'appointment-delegation-person-c-herb'
	);
	fireEvent.click(herb);
	expect(
		await screen.findByText('profile.appointmentDelegation.saveError')
	).toBeTruthy();
	expect(
		screen
			.getByTestId('appointment-delegation-person-c-herb')
			.getAttribute('aria-pressed')
	).toBe('true');
});
