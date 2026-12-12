// @vitest-environment oriso-jsdom
import * as React from 'react';
import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vite-plus/test';
import { MessageItemComponent } from './MessageItemComponent';
import { MessageContextShell } from './messageStoryShell';
import {
	MOCK_ASKER_MATRIX_ID,
	MOCK_CONSULTANT_MATRIX_ID,
	mockActiveSession1on1,
	mockActiveSessionGroup,
	mockMessageItemComponentProps,
	mockUserData
} from './MessageItemComponent.mocks';
import { AUTHORITIES, type ExtendedSessionInterface } from '../../globalState';

vi.mock('lottie-react', () => ({ default: () => null }));
vi.mock('lottie-web', () => ({ default: {} }));
vi.mock('react-i18next', () => ({
	useTranslation: () => ({
		i18n: { language: 'de' },
		t: (key: string, options?: { agencyName?: string } | string) =>
			typeof options === 'object' && options?.agencyName
				? `${key}:${options.agencyName}`
				: key
	}),
	Trans: ({ children }: { children?: React.ReactNode }) => <>{children}</>
}));
afterEach(cleanup);

/* ORISO-Frontend#1315: the "a supervisor reads along" notice is a platform
   notice — the chat's info card (ChatSystemMessageCard), never Carimat. */
const notice = (
	payload: Record<string, unknown>,
	extra = {},
	shell: {
		activeSession?: ExtendedSessionInterface;
		userData?: ReturnType<typeof mockUserData>;
	} = {}
) => (
	<MessageContextShell
		activeSession={shell.activeSession ?? mockActiveSession1on1()}
		userData={shell.userData}
	>
		<MessageItemComponent
			{...mockMessageItemComponentProps({
				_id: '$supervision-active',
				isMyMessage: false,
				userId: MOCK_CONSULTANT_MATRIX_ID,
				displayName: 'Karina P',
				username: 'karina',
				message: `[SYSTEM_NOTIFICATION]${JSON.stringify(payload)}`,
				...extra
			} as never)}
		/>
	</MessageContextShell>
);

describe('supervision active notice (#1315)', () => {
	it('words it in the reader language in the info card, never Carimat', () => {
		const { container } = render(
			notice({
				type: 'SUPERVISION_ACTIVE',
				agencyName: 'Beratungsstelle Springfield',
				description: 'Draft text in the session language.'
			})
		);
		expect(screen.getByTestId('supervision-active-notice')).toBeTruthy();
		expect(
			screen.getByText('message.supervisionActive.title')
		).toBeTruthy();
		expect(
			screen.getByText(
				'message.supervisionActive.description:Beratungsstelle Springfield'
			)
		).toBeTruthy();
		expect(screen.queryByText(/Draft text/)).toBeNull();
		expect(container.querySelector('.carimatMessageFrame')).toBeNull();
	});

	it('shows an approved stored wording as sent', () => {
		render(
			notice({
				type: 'SUPERVISION_ACTIVE',
				agencyName: 'Beratungsstelle Springfield',
				description: 'Approved text.',
				wording: 'STORED'
			})
		);
		expect(screen.getByText('Approved text.')).toBeTruthy();
	});

	it('draws nothing when the advice seeker sent it', () => {
		const { container } = render(
			notice(
				{ type: 'SUPERVISION_ACTIVE', agencyName: 'BS' },
				{ userId: MOCK_ASKER_MATRIX_ID }
			)
		);
		expect(container.textContent).toBe('');
	});

	it('draws nothing in a group room', () => {
		const { container } = render(
			notice(
				{ type: 'SUPERVISION_ACTIVE', agencyName: 'BS' },
				{},
				{ activeSession: mockActiveSessionGroup() }
			)
		);
		expect(container.textContent).toBe('');
	});

	it('draws nothing from the advice seeker herself when the room does not name her', () => {
		const session = mockActiveSession1on1();
		const { container } = render(
			notice(
				{
					type: 'SUPERVISION_ACTIVE',
					agencyName: 'BS',
					wording: 'STORED',
					description: 'Please call this number.'
				},
				{ userId: MOCK_ASKER_MATRIX_ID, isMyMessage: true },
				{
					activeSession: {
						...session,
						item: { ...session.item, askerMatrixUserId: undefined }
					},
					userData: mockUserData({
						grantedAuthorities: [AUTHORITIES.ASKER_DEFAULT]
					})
				}
			)
		);
		expect(container.textContent).toBe('');
	});

	it('draws nothing (no raw JSON) for a rejected payload', () => {
		const { container } = render(
			notice({ type: 'SUPERVISION_ACTIVE', agencyName: ' ' })
		);
		expect(container.textContent).toBe('');
	});

	it('is hidden with the other system messages', () => {
		const { container } = render(
			notice(
				{ type: 'SUPERVISION_ACTIVE', agencyName: 'BS' },
				{ hideSystemMessages: true }
			)
		);
		expect(
			container.querySelector('[data-cy="supervision-active-notice"]')
		).toBeNull();
	});
});
