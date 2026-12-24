// @vitest-environment oriso-jsdom
import * as React from 'react';
import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vite-plus/test';
import { MessageTimeline } from './MessageTimeline';
import { announcesSupervision } from './announcesSupervision';

vi.mock('../message/MessageItemComponent', () => ({
	MessageItemComponent: ({
		askerMatrixUserId,
		message,
		onEditDirect
	}: {
		askerMatrixUserId?: string;
		message?: string;
		onEditDirect?: () => void;
	}) => (
		<div
			data-testid="message"
			data-asker-id={askerMatrixUserId}
			data-can-edit={String(Boolean(onEditDirect))}
		>
			{message}
		</div>
	)
}));

vi.mock('../message/MissingKeyPlaceholder', () => ({
	MissingKeyPlaceholder: ({ count }: { count: number }) => (
		<div data-testid="missing-key">{count}</div>
	)
}));

vi.mock('../message/MessageSendFailed', () => ({
	MessageSendFailed: () => null
}));

afterEach(cleanup);

describe('MessageTimeline identity overrides', () => {
	it('places a consent continuation between older and newer chat messages', () => {
		const message = (id: string, time: string) => ({
			_id: id,
			message: id,
			messageDate: { str: '', date: null },
			messageTime: time,
			isNotRead: false,
			t: null,
			rid: '!main',
			displayName: 'Client',
			username: 'client',
			userId: '@client'
		});
		const { container } = render(
			<MessageTimeline
				messages={[
					message('Earlier message', '1000'),
					message('Later message', '3000')
				]}
				clientName="Client"
				isMyMessage={() => false}
				handleDecryptionErrors={vi.fn()}
				handleDecryptionSuccess={vi.fn()}
				e2eeParams={{} as never}
				supplement={<p>Consent request</p>}
				supplementTime={2000}
			/>
		);
		expect(container.textContent).toBe(
			'Earlier messageConsent requestLater message'
		);
	});

	it('uses the room-specific asker identity instead of the message fallback', () => {
		render(
			<MessageTimeline
				messages={[
					{
						_id: '$message',
						message: 'hello',
						messageDate: { str: '', date: null },
						messageTime: '1',
						askerMatrixUserId: '@client-room:oriso.invalid',
						isNotRead: false,
						t: null,
						rid: '!side-room:oriso.invalid',
						displayName: 'Client',
						username: 'client',
						userId: '@client:oriso.invalid'
					}
				]}
				clientName="Client"
				askerMatrixUserIdFor={() => '@side-room-client:oriso.invalid'}
				isMyMessage={() => false}
				handleDecryptionErrors={vi.fn()}
				handleDecryptionSuccess={vi.fn()}
				e2eeParams={{} as never}
			/>
		);

		expect(
			screen.getByTestId('message').getAttribute('data-asker-id')
		).toBe('@side-room-client:oriso.invalid');
	});
});

describe('MessageTimeline missing-key messages (#1827)', () => {
	const row = (id: string, extra: Record<string, unknown> = {}) => ({
		_id: id,
		message: id,
		messageDate: { str: '', date: null },
		messageTime: '1',
		isNotRead: false,
		t: null,
		rid: '!main',
		displayName: 'Client',
		username: 'client',
		userId: '@client',
		...extra
	});
	const renderRows = (messages: ReturnType<typeof row>[]) =>
		render(
			<MessageTimeline
				messages={messages as never}
				clientName="Client"
				isMyMessage={() => false}
				handleDecryptionErrors={vi.fn()}
				handleDecryptionSuccess={vi.fn()}
				e2eeParams={{} as never}
			/>
		);

	it('renders consecutive missing-key messages as one placeholder', () => {
		renderRows([
			row('a', { undecryptableReason: 'missing-key' }),
			row('b', { undecryptableReason: 'missing-key' }),
			row('c', { undecryptableReason: 'missing-key' }),
			row('readable')
		]);
		expect(screen.getAllByTestId('missing-key')).toHaveLength(1);
		expect(screen.getByTestId('missing-key').textContent).toBe('3');
		expect(screen.getAllByTestId('message')).toHaveLength(1);
		expect(screen.getByTestId('message').textContent).toBe('readable');
	});

	it('keeps a generic undecryptable message as an ordinary row', () => {
		renderRows([row('Nachricht verschlüsselt')]);
		expect(screen.queryByTestId('missing-key')).toBeNull();
		expect(screen.getAllByTestId('message')).toHaveLength(1);
	});
});

describe('MessageTimeline forwarded copies (FE#2926)', () => {
	const ownMessage = (id: string, forwarded?: object) => ({
		_id: id,
		message: id,
		messageDate: { str: '', date: null },
		messageTime: '1',
		isNotRead: false,
		t: null,
		rid: '!team:oriso.invalid',
		displayName: 'Me',
		username: 'me',
		userId: '@me:oriso.invalid',
		...(forwarded ? { forwarded } : {})
	});

	it('offers no edit on a forwarded copy, so its origin label never covers new words', () => {
		const seen: Record<string, boolean> = {};
		render(
			<MessageTimeline
				messages={[
					ownMessage('$plain'),
					ownMessage('$copy', {
						senderName: 'Marge Simpson',
						ts: Date.UTC(2026, 11, 10)
					})
				]}
				clientName="Team"
				isMyMessage={() => true}
				handleDecryptionErrors={vi.fn()}
				handleDecryptionSuccess={vi.fn()}
				e2eeParams={{} as never}
				onEditDirect={vi.fn()}
			/>
		);
		screen.getAllByTestId('message').forEach((row) => {
			seen[row.textContent ?? ''] =
				row.getAttribute('data-can-edit') === 'true';
		});
		expect(seen).toEqual({ $plain: true, $copy: false });
	});
});

describe('announcesSupervision (#1315)', () => {
	const notice = {
		message:
			'[SYSTEM_NOTIFICATION]{"type":"SUPERVISION_ACTIVE","agencyName":"Nord"}',
		userId: '@counsellor'
	};
	it('finds the notice, but never in an own message', () => {
		expect(announcesSupervision([notice], () => false)).toBe(true);
		expect(announcesSupervision([notice], () => true)).toBe(false);
		expect(
			announcesSupervision(
				[{ message: 'hello', userId: '@counsellor' }],
				() => false
			)
		).toBe(false);
	});
});
