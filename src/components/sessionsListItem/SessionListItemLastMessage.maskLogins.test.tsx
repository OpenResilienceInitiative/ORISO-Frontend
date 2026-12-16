// @vitest-environment oriso-jsdom
import * as React from 'react';
import { cleanup, render } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vite-plus/test';
import { SessionListItemLastMessage } from './SessionListItemLastMessage';

vi.mock('react-i18next', () => ({
	useTranslation: () => ({ t: (key: string) => key })
}));

afterEach(cleanup);

/*
 * ORISO-Frontend#2934 (Dev, 11 Dec): the advice seeker's case list previewed
 * an old consent card as "… zugestimmt. herb.powell_at_trail.ist kann diese
 * Sitzung …". Frank: replaced on display, stored data unchanged.
 */
const notice = `[SYSTEM_NOTIFICATION]${JSON.stringify({
	type: 'CASE_HANDOVER_GRANTED',
	description:
		'Du hast einem zeitlich begrenzten Einblick zugestimmt. herb.powell_at_trail.ist kann diese Sitzung für 3 Stunden lesen.'
})}`;

describe('SessionListItemLastMessage — counsellor logins (#2934)', () => {
	it('replaces the login for the advice seeker', () => {
		const { container } = render(
			<SessionListItemLastMessage
				lastMessage={notice}
				maskLoginsFor={{ language: 'de' }}
			/>
		);
		expect(container.textContent).not.toMatch(/herb\.powell|_at_/i);
		expect(container.textContent).toContain(
			'Eine andere Beratungsperson kann diese Sitzung'
		);
	});

	it('shows the text unchanged without the seeker mask', () => {
		const { container } = render(
			<SessionListItemLastMessage lastMessage={notice} />
		);
		expect(container.textContent).toContain(
			'herb.powell_at_trail.ist kann'
		);
	});
});
