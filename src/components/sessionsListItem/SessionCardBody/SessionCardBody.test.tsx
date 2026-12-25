// @vitest-environment jsdom

import * as React from 'react';
import { render } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { SessionCardBody } from './SessionCardBody';

// Frank (1 Dec 2026): a long name ends before the ⋮ menu column (48 px pill
// plus the 12 px gap) instead of running under it, so the card does not look
// squeezed.
describe('SessionCardBody name', () => {
	it('keeps the name clear of the menu column', () => {
		const { container } = render(
			<SessionCardBody avatar={null} name="QA1772 Springfield 1185902" />
		);
		const body = container.querySelector<HTMLElement>('.sessionCard')!;

		expect(body.style.getPropertyValue('--card-name-clearance')).toBe(
			'60px'
		);
	});
});
