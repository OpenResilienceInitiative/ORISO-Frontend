// @vitest-environment oriso-jsdom
import * as React from 'react';
import { cleanup, render } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vite-plus/test';
import { PanelHeader } from './PanelHeader';

afterEach(cleanup);

const alex = { userId: '@alex:practice.invalid', displayName: 'Alex (Übung)' };

describe('PanelHeader — product-tour anchor on the participants', () => {
	it('forwards participantsTourTarget to the avatar stack (Teamberatung tour)', () => {
		const { container } = render(
			<PanelHeader
				kind="team"
				title="Teamberatung"
				participants={[alex]}
				participantsTourTarget="team-panel-participants"
			/>
		);

		const stack = container.querySelector(
			'[data-cy="panel-header-participants"]'
		);
		expect(stack?.getAttribute('data-tour-target')).toBe(
			'team-panel-participants'
		);
	});

	it('renders no anchor attribute when none is given', () => {
		const { container } = render(
			<PanelHeader
				kind="supervision"
				title="Supervision"
				participants={[alex]}
			/>
		);

		expect(
			container
				.querySelector('[data-cy="panel-header-participants"]')
				?.hasAttribute('data-tour-target')
		).toBe(false);
	});
});
