// @vitest-environment oriso-jsdom
import * as React from 'react';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vite-plus/test';
import { DirectLinkCard } from './DirectLinkCard';

vi.mock('react-i18next', () => ({
	useTranslation: () => ({ t: (key: string) => key })
}));

afterEach(cleanup);

const create = () =>
	screen.getByRole('button', { name: /directLink.card.create/ });

describe('DirectLinkCard', () => {
	it('offers the media as toggle buttons', () => {
		render(<DirectLinkCard topics={[]} onCreate={vi.fn()} />);
		const video = screen.getByRole('button', {
			name: 'directLink.medium.video'
		});
		expect(video.getAttribute('aria-pressed')).toBe('false');
		fireEvent.click(video);
		expect(video.getAttribute('aria-pressed')).toBe('true');
		expect(screen.queryByRole('radio')).toBeNull();
	});

	it('takes a single topic that arrives after the first render', () => {
		const onCreate = vi.fn();
		const { rerender } = render(
			<DirectLinkCard topics={[]} onCreate={onCreate} />
		);
		rerender(
			<DirectLinkCard
				topics={[{ value: '4', label: 'Sucht' }]}
				onCreate={onCreate}
			/>
		);
		fireEvent.click(
			screen.getByRole('button', { name: 'directLink.medium.chat' })
		);
		fireEvent.click(create());
		expect(onCreate).toHaveBeenCalledWith(
			expect.objectContaining({ topic: '4', medium: 'CHAT' })
		);
	});

	it('says when the topics failed to load and offers a retry', () => {
		const onRetryTopics = vi.fn();
		render(
			<DirectLinkCard
				topics={[]}
				onCreate={vi.fn()}
				topicsLoadFailed
				onRetryTopics={onRetryTopics}
			/>
		);
		expect(screen.getByRole('alert').textContent).toContain(
			'groupChat.loadError.topics'
		);
		fireEvent.click(
			screen.getByRole('button', { name: 'groupChat.loadError.retry' })
		);
		expect(onRetryTopics).toHaveBeenCalledOnce();
	});

	/* ORISO-Frontend#2142: an optional name at creation. FE#2926: no date
	   note any more; a date books an appointment in the shared dialog. */
	it('takes an optional name, and no date note, once the medium is chosen', () => {
		const onCreate = vi.fn();
		render(
			<DirectLinkCard
				topics={[{ value: '4', label: 'Sucht' }]}
				onCreate={onCreate}
			/>
		);
		expect(screen.queryByLabelText('directLink.card.name')).toBeNull();
		fireEvent.click(
			screen.getByRole('button', { name: 'directLink.medium.video' })
		);
		const name = screen.getByLabelText(
			'directLink.card.name'
		) as HTMLInputElement;
		expect(name.placeholder).toBe('Sucht');
		expect(name.maxLength).toBe(100);
		fireEvent.change(name, { target: { value: ' Termin Frau M. ' } });
		expect(
			screen.queryByLabelText('directLink.card.scheduledAt')
		).toBeNull();
		fireEvent.click(create());
		expect(onCreate).toHaveBeenCalledWith({
			topic: '4',
			medium: 'VIDEO',
			guestAccountMode: 'GUEST_CHOOSES',
			name: 'Termin Frau M.'
		});
	});

	it('leaves the name out when it stays empty', () => {
		const onCreate = vi.fn();
		render(
			<DirectLinkCard
				topics={[{ value: '4', label: 'Sucht' }]}
				onCreate={onCreate}
			/>
		);
		fireEvent.click(
			screen.getByRole('button', { name: 'directLink.medium.chat' })
		);
		fireEvent.click(create());
		expect(onCreate).toHaveBeenCalledWith({
			topic: '4',
			medium: 'CHAT',
			guestAccountMode: 'PERMANENT'
		});
	});

	/* UserService#1662: the guest account select replaces the switch. */
	it('creates the link with the guest account mode the counsellor picks', () => {
		const onCreate = vi.fn();
		render(
			<DirectLinkCard
				topics={[{ value: '4', label: 'Sucht' }]}
				onCreate={onCreate}
			/>
		);
		fireEvent.click(
			screen.getByRole('button', { name: 'directLink.medium.chat' })
		);
		expect(screen.queryByRole('switch')).toBeNull();
		fireEvent.click(
			screen.getByRole('button', {
				name: 'guestAccountMode.option.PERMANENT'
			})
		);
		fireEvent.click(
			screen.getByRole('option', {
				name: 'guestAccountMode.option.TEMPORARY'
			})
		);
		fireEvent.click(create());
		expect(onCreate).toHaveBeenCalledWith({
			topic: '4',
			medium: 'CHAT',
			guestAccountMode: 'TEMPORARY'
		});
	});
});
