// @vitest-environment oriso-jsdom
import * as React from 'react';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vite-plus/test';
import { CalendarPhoneSearch } from './CalendarPhoneSearch';

vi.mock('react-i18next', () => ({
	useTranslation: () => ({
		t: (key: string) => key,
		i18n: { language: 'de' }
	})
}));

afterEach(cleanup);

const pickAdviceSeeker = (secondBookable?: boolean) => {
	const onCreateWith = vi.fn();
	render(
		<CalendarPhoneSearch
			ownerId="me"
			now={new Date(2026, 10, 16, 9)}
			entries={[]}
			conversations={[
				{ sessionId: 1, username: 'mutige_eule', bookable: false },
				{
					sessionId: 2,
					username: 'mutige_eule',
					bookable: secondBookable
				}
			]}
			colleagues={[]}
			onShowEntry={vi.fn()}
			onCreateWith={onCreateWith}
			onClose={vi.fn()}
		/>
	);
	fireEvent.click(screen.getByRole('button', { name: 'mutige_eule' }));
	return onCreateWith;
};

describe('CalendarPhoneSearch booking action', () => {
	it('uses a bookable conversation when the first conversation is ineligible', () => {
		const onCreateWith = pickAdviceSeeker();
		fireEvent.click(screen.getByText('calendar.phoneSearch.newWith'));
		expect(onCreateWith).toHaveBeenCalledWith(2);
	});

	it('hides the action when none of the conversations can be booked', () => {
		pickAdviceSeeker(false);
		expect(screen.queryByText('calendar.phoneSearch.newWith')).toBeNull();
	});
});

describe('CalendarPhoneSearch colleagues (US#1849)', () => {
	it('shows the motif a colleague picked, else initials on the counsellor circle', () => {
		render(
			<CalendarPhoneSearch
				ownerId="me"
				now={new Date(2026, 10, 16, 9)}
				entries={[]}
				conversations={[]}
				colleagues={[
					{
						id: 'kaya',
						displayName: 'A. Kaya',
						agencyName: 'Nord',
						relation: 'sameAgency',
						avatar: { avatarKind: 'ICON', avatarId: 'owl' }
					},
					{
						id: 'demir',
						displayName: 'E. Demir',
						agencyName: 'Nord',
						relation: 'sameAgency'
					}
				]}
				onShowEntry={vi.fn()}
				onCreateWith={vi.fn()}
				onClose={vi.fn()}
			/>
		);
		const row = (id: string) =>
			document.querySelector(
				`[data-cy="calendar-phone-search-person-colleague:${id}"]`
			)!;
		expect(
			row('kaya').querySelector(
				'[data-testid="calendar-person-avatar"] [data-testid="counsellor-avatar"]'
			)
		).not.toBeNull();
		const initials = row('demir').querySelector('.calPhoneSearch__avatar')!;
		expect(initials.className).toContain('calAvatar--counsellor');
		expect(initials.textContent).toBe('ED');
	});
});
