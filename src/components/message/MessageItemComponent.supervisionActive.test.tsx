// @vitest-environment oriso-jsdom
import * as React from 'react';
import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vite-plus/test';
import { MessageItemComponent } from './MessageItemComponent';
import { MessageContextShell } from './messageStoryShell';
import {
	MOCK_CONSULTANT_MATRIX_ID,
	mockActiveSession1on1,
	mockMessageItemComponentProps
} from './MessageItemComponent.mocks';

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
const notice = (payload: Record<string, unknown>, extra = {}) => (
	<MessageContextShell activeSession={mockActiveSession1on1()}>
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
	it('renders the stored wording in the info card', () => {
		const { container } = render(
			notice({
				type: 'SUPERVISION_ACTIVE',
				agencyName: 'Beratungsstelle Springfield',
				description:
					'Bei Beratungsstelle Springfield liest eine Supervisor:in mit.'
			})
		);
		expect(screen.getByTestId('supervision-active-notice')).toBeTruthy();
		expect(
			screen.getByText('message.supervisionActive.title')
		).toBeTruthy();
		expect(
			screen.getByText(
				'Bei Beratungsstelle Springfield liest eine Supervisor:in mit.'
			)
		).toBeTruthy();
		expect(container.querySelector('.carimatMessageFrame')).toBeNull();
	});

	it('words it itself when the server sent no text', () => {
		render(
			notice({
				type: 'SUPERVISION_ACTIVE',
				agencyName: 'Beratungsstelle Springfield'
			})
		);
		expect(
			screen.getByText(
				'message.supervisionActive.description:Beratungsstelle Springfield'
			)
		).toBeTruthy();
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
