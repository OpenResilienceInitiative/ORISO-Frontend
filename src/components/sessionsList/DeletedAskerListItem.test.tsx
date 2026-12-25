// @vitest-environment oriso-jsdom
import * as React from 'react';
import { afterEach, describe, expect, it, vi } from 'vite-plus/test';
import {
	cleanup,
	fireEvent,
	render,
	screen,
	waitFor
} from '@testing-library/react';
import { DeletedAskerListItem } from './DeletedAskerListItem';

const translate = (key: string) =>
	({
		'sessionList.deletedAsker.title': 'Gelöschte:r Ratsuchende:r',
		'sessionList.deletedAsker.hint':
			'Dieser Chat wurde gelöscht. Persönliche Daten und Nachrichten sind nicht mehr verfügbar.'
	})[key] ?? key;

afterEach(cleanup);

describe('DeletedAskerListItem', () => {
	it('shows the neutral placeholder and the date, nothing else', () => {
		render(
			<DeletedAskerListItem
				row={{
					key: 'deleted-asker:7',
					formerSessionId: 7,
					timestamp: Date.parse('2026-10-29T09:30:00Z')
				}}
				locale="de"
				translate={translate}
			/>
		);

		expect(screen.getByText('Gelöschte:r Ratsuchende:r')).toBeTruthy();
		expect(screen.getByText('29.10.2026')).toBeTruthy();
		expect(screen.getByRole('listitem')).toBeTruthy();
	});

	it('is an ordinary session card: same card class, avatar, title, one muted line', () => {
		const { container } = render(
			<DeletedAskerListItem
				row={{ key: 'k', formerSessionId: 7, timestamp: 0 }}
				locale="de"
				translate={translate}
			/>
		);

		expect(container.querySelector('.sessionsListItem')).toBeTruthy();
		expect(container.querySelector('.sessionCard')).toBeTruthy();
		expect(screen.getByTestId('deleted-asker-avatar')).toBeTruthy();
		expect(
			screen.getByText('sessionList.deletedAsker.preview')
		).toBeTruthy();
		// The old ad-hoc dashed box is gone.
		expect(
			container.querySelector('.sessionsListDeletedAskerItem')
		).toBeNull();
	});

	it('opens the deletion notice on click and on Enter', () => {
		const onOpen = vi.fn();
		const row = { key: 'k', formerSessionId: 7, timestamp: 0 };
		render(
			<DeletedAskerListItem
				row={row}
				locale="de"
				translate={translate}
				onOpen={onOpen}
			/>
		);

		fireEvent.click(screen.getByRole('listitem'));
		fireEvent.keyDown(screen.getByRole('listitem'), { key: 'Enter' });

		expect(onOpen).toHaveBeenCalledTimes(2);
		expect(onOpen).toHaveBeenCalledWith(row);
	});

	it('marks the open card active and an archived one as archived', () => {
		render(
			<DeletedAskerListItem
				row={{
					key: 'k',
					formerSessionId: 7,
					timestamp: 0,
					archived: true
				}}
				locale="de"
				translate={translate}
				isActive
				onOpen={() => undefined}
			/>
		);

		expect(screen.getByRole('listitem').getAttribute('aria-current')).toBe(
			'true'
		);
		expect(
			screen.getByText('sessionList.deletedAsker.previewArchived')
		).toBeTruthy();
	});
	describe('archive from the card menu (Frank, 2026-12-01)', () => {
		const row = { key: 'k', formerSessionId: 7, timestamp: 0 };
		const menuButton = () =>
			screen.getByRole('button', {
				name: 'groupChat.info.settings.headline'
			});

		it('offers "Archivieren" in the card menu and archives without opening the chat', async () => {
			const onOpen = vi.fn();
			const onArchive = vi.fn(() => Promise.resolve());
			render(
				<DeletedAskerListItem
					row={row}
					locale="de"
					translate={translate}
					onOpen={onOpen}
					onArchive={onArchive}
				/>
			);

			fireEvent.click(menuButton());
			// Not the generic "deleted in 12 months": this chat is gone already.
			expect(
				await screen.findByText(
					'sessionList.deletedAsker.archiveDescription'
				)
			).toBeTruthy();
			expect(
				screen.queryByText('chatFlyout.archiveDescription')
			).toBeNull();
			fireEvent.click(screen.getByText('chatFlyout.archive'));

			expect(onArchive).toHaveBeenCalledWith(row);
			expect(onOpen).not.toHaveBeenCalled();
			await waitFor(() =>
				expect(screen.queryByText('chatFlyout.archive')).toBeNull()
			);
		});

		it('says so on the card when the archive fails', async () => {
			render(
				<DeletedAskerListItem
					row={row}
					locale="de"
					translate={translate}
					onArchive={() => Promise.reject(new Error('500'))}
				/>
			);

			fireEvent.click(menuButton());
			fireEvent.click(await screen.findByText('chatFlyout.archive'));

			expect((await screen.findByRole('alert')).textContent).toBe(
				'deletedAskerSession.archiveFailed'
			);
		});

		it('has no menu without an archive action or once archived', () => {
			const { rerender } = render(
				<DeletedAskerListItem
					row={row}
					locale="de"
					translate={translate}
				/>
			);
			expect(screen.queryByRole('button')).toBeNull();

			rerender(
				<DeletedAskerListItem
					row={{ ...row, archived: true }}
					locale="de"
					translate={translate}
					onArchive={() => Promise.resolve()}
				/>
			);
			expect(screen.queryByRole('button')).toBeNull();
		});
	});
});
