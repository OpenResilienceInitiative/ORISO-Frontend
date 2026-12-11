import { describe, expect, it } from 'vite-plus/test';
import {
	buildSupervisorSystemMessagePayload,
	seekerFacingSupervisorName
} from './supervisorSystemMessage';

const translate = (key: string, options?: Record<string, unknown>) =>
	[key, options?.name, options?.from].filter(Boolean).join('|');

describe('supervisor system message (OBP 2.1 #119)', () => {
	it('announces an added supervisor', () => {
		expect(
			JSON.parse(
				buildSupervisorSystemMessagePayload('added', 'Ada', translate)
			)
		).toEqual({
			title: 'message.supervisionEnabledTitle',
			description: 'message.supervisionEnabledDescription|Ada'
		});
	});

	it('announces a removed supervisor', () => {
		expect(
			JSON.parse(
				buildSupervisorSystemMessagePayload('removed', 'Ada', translate)
			)
		).toEqual({
			title: 'message.supervisionDisabledTitle',
			description: 'message.supervisionDisabledDescription|Ada'
		});
	});

	it('announces a changed supervisor with both names, in one message', () => {
		expect(
			JSON.parse(
				buildSupervisorSystemMessagePayload(
					'replaced',
					'Selma',
					translate,
					'Patty'
				)
			)
		).toEqual({
			title: 'message.supervisionChangedTitle',
			description: 'message.supervisionChangedDescription|Selma|Patty'
		});
	});
});

// #1486 / #2934 (Frank, 11 Dec): the case-room notice is read by the advice
// seeker. It names the supervisor by public display name, otherwise by the
// neutral role, never by real name or login.
describe('seekerFacingSupervisorName', () => {
	const role = (key: string) =>
		key === 'supervision.panel.role.supervisor' ? 'Supervision' : key;

	it('uses the public display name', () => {
		expect(
			seekerFacingSupervisorName(
				{ name: 'Selma Bouvier', publicName: 'Frau S.' },
				role
			)
		).toBe('Frau S.');
	});

	it('falls back to the neutral role, never the staff name', () => {
		expect(
			seekerFacingSupervisorName({ name: 'Selma Bouvier' }, role)
		).toBe('Supervision');
		expect(
			seekerFacingSupervisorName(
				{ name: 'Selma Bouvier', publicName: '  ' },
				role
			)
		).toBe('Supervision');
	});
});
