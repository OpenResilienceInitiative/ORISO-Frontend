// @vitest-environment oriso-jsdom
import * as React from 'react';
import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vite-plus/test';
import { MessageDisplayName } from './MessageDisplayName';

vi.mock('react-i18next', () => ({
	useTranslation: () => ({
		t: (_key: string, fallback: string) => fallback
	})
}));

afterEach(cleanup);

const baseProps = {
	isUser: false,
	isMyMessage: false,
	type: 'consultant' as const,
	userId: '@spider.pig:oriso.example',
	username: 'spider pig',
	displayName: 'spider pig'
};

describe('MessageDisplayName', () => {
	it('groups a counsellor name and agency into one two-row identity block', () => {
		const { container } = render(
			<MessageDisplayName
				{...baseProps}
				agency={{
					postcode: '14055',
					name: 'Caritasverband Musterstadt Schuldnerberatung Mitte'
				}}
			/>
		);

		const identity = container.querySelector('.messageItem__nameBlock');
		expect(identity).toBeTruthy();
		expect(identity?.children).toHaveLength(2);
		expect(identity?.children[0]?.textContent).toBe('spider pig');
		const centre = identity?.children[1] as HTMLElement;
		expect(
			centre.querySelector('[data-cy="agency-postcode"]')?.textContent
		).toBe('14055');
		expect(
			centre.querySelector('[data-cy="agency-name"]')?.textContent
		).toBe('Caritasverband Musterstadt Schuldnerberatung Mitte');
		expect(centre.title).toBe(
			'14055 Caritasverband Musterstadt Schuldnerberatung Mitte'
		);
	});

	it('keeps an identity without an agency to a single name row', () => {
		const { container } = render(
			<MessageDisplayName {...baseProps} type="user" agency={null} />
		);

		const identity = container.querySelector('.messageItem__nameBlock');
		expect(identity).toBeTruthy();
		expect(identity?.children).toHaveLength(1);
		expect(screen.queryByText(/Caritasverband/)).toBeNull();
	});
});
