// @vitest-environment oriso-jsdom
import * as React from 'react';
import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vite-plus/test';
import { AUTHORITIES } from '../../globalState';
import { MessageItemComponent } from './MessageItemComponent';
import { MessageContextShell } from './messageStoryShell';
import {
	MOCK_ASKER_MATRIX_ID,
	mockActiveSession1on1,
	mockMessageItemComponentProps,
	mockUserData
} from './MessageItemComponent.mocks';

vi.mock('lottie-react', () => ({ default: () => null }));
vi.mock('lottie-web', () => ({ default: {} }));
vi.mock('react-i18next', () => ({
	useTranslation: () => ({
		i18n: { language: 'en' },
		t: (key: string, fallback?: string) => fallback ?? key
	}),
	Trans: ({ children }: { children?: React.ReactNode }) => <>{children}</>
}));
afterEach(cleanup);

const OWNER_ID = '@counsellor.a:oriso.invalid';
const PREVIOUS_ID = '@counsellor.b:oriso.invalid';

// The case was handed over from B to A: the session now names A.
const handedOverSession = () => {
	const session = mockActiveSession1on1();
	return {
		...session,
		item: { ...session.item, consultantMatrixUserId: OWNER_ID },
		consultant: { ...session.consultant, displayName: 'Counsellor A' }
	};
};

const askerViewer = () =>
	mockUserData({
		userId: MOCK_ASKER_MATRIX_ID,
		userName: 'asker_login_1234',
		displayName: 'Asker',
		grantedAuthorities: [AUTHORITIES.ASKER_DEFAULT]
	});

const incoming = (userId: string, displayName: string, username: string) => (
	<MessageContextShell
		activeSession={handedOverSession()}
		userData={askerViewer()}
	>
		<MessageItemComponent
			{...mockMessageItemComponentProps({
				userId,
				username,
				displayName,
				message: 'Test, please ignore',
				isMyMessage: false
			})}
		/>
	</MessageContextShell>
);

describe('advice seeker sees who wrote each message after a handover (#2934)', () => {
	it('labels the previous counsellor’s message with their own name, not the new owner’s', () => {
		render(incoming(PREVIOUS_ID, 'Counsellor B', 'counsellor_b'));
		expect(screen.getByText('Counsellor B')).toBeTruthy();
		expect(screen.queryByText('Counsellor A')).toBeNull();
	});

	it('labels the current owner’s message with the session’s public name', () => {
		render(incoming(OWNER_ID, 'counsellor_a_login', 'counsellor_a_login'));
		expect(screen.getByText('Counsellor A')).toBeTruthy();
		expect(screen.queryByText('counsellor_a_login')).toBeNull();
	});

	it('shows the neutral label when the previous counsellor only has a login', () => {
		render(
			incoming(
				PREVIOUS_ID,
				'counsellor.b@oriso.invalid',
				'counsellor.b_at_oriso.invalid'
			)
		);
		expect(screen.getByText('consultant.label')).toBeTruthy();
		expect(screen.queryByText('Counsellor A')).toBeNull();
		expect(screen.queryByText(/counsellor\.b/)).toBeNull();
	});
});
