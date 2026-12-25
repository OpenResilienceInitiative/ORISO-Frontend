// @vitest-environment oriso-jsdom
import React from 'react';
import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vite-plus/test';
import { ActivityEventBar } from './ActivityEventBar';

describe('ActivityEventBar', () => {
	afterEach(cleanup);

	// Frank, 1 Dec: jumping to the conversation is a jump, not a fullscreen.
	it('marks the open action with the jump icon', () => {
		render(
			<ActivityEventBar
				title="Weitere Beratung zum selben Thema"
				time="vor 5 Std."
				actionLabel="Öffnen"
				onAction={() => undefined}
			/>
		);
		const button = screen.getByRole('button', { name: 'Öffnen' });
		expect(button.querySelector('[data-icon="jump"]')).not.toBeNull();
		expect(
			button.querySelector('[data-testid="OpenInFullIcon"]')
		).toBeNull();
	});
});
