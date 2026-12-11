// @vitest-environment oriso-jsdom
import * as React from 'react';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vite-plus/test';
import { MessageItemComponent } from './MessageItemComponent';
import { MessageContextShell } from './messageStoryShell';
import {
	MOCK_ASKER_MATRIX_ID,
	mockActiveSession1on1,
	mockMessageItemComponentProps
} from './MessageItemComponent.mocks';

vi.mock('lottie-react', () => ({ default: () => null }));
vi.mock('lottie-web', () => ({ default: {} }));
vi.mock('react-i18next', () => ({
	useTranslation: () => ({ t: (key: string) => key })
}));

afterEach(cleanup);

const renderRow = (canReplyInThread?: boolean) => {
	const { container } = render(
		<MessageContextShell activeSession={mockActiveSession1on1()}>
			<MessageItemComponent
				{...mockMessageItemComponentProps({
					userId: MOCK_ASKER_MATRIX_ID,
					isMyMessage: false
				})}
				threadsEnabled
				onOpenThread={() => {}}
				canReplyInThread={canReplyInThread}
			/>
		</MessageContextShell>
	);
	const kebab = container.querySelector('.messageItem__kebabButton');
	// P1 v2.0.21: a row with nothing to do has no menu at all.
	if (kebab) {
		fireEvent.click(kebab as HTMLElement);
	}
};

// FE#2321: a thread reply is written in the client's room.
it('offers "Reply in thread" to a person who writes in the chat', () => {
	renderRow();
	expect(
		screen.getByRole('menuitem', { name: 'message.menu.replyThread' })
	).toBeTruthy();
});

it('offers no "Reply in thread" to a supervisor or read-only viewer', () => {
	renderRow(false);
	expect(
		screen.queryByRole('menuitem', { name: 'message.menu.replyThread' })
	).toBeNull();
});
