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
// seeker. It names the supervisor by public display name only, never by real
// name or login; without one it is worded without a name.
describe('seekerFacingSupervisorName', () => {
	it('uses the public display name', () => {
		expect(
			seekerFacingSupervisorName({
				name: 'Selma Bouvier',
				publicName: 'Frau S.'
			})
		).toBe('Frau S.');
	});

	it('gives no name instead of the staff name', () => {
		expect(seekerFacingSupervisorName({ name: 'Selma Bouvier' })).toBe(
			undefined
		);
		expect(
			seekerFacingSupervisorName({
				name: 'Selma Bouvier',
				publicName: '  '
			})
		).toBe(undefined);
	});

	it('words an unnamed notice without a name', () => {
		expect(
			JSON.parse(
				buildSupervisorSystemMessagePayload(
					'added',
					undefined,
					translate
				)
			)
		).toEqual({
			title: 'message.supervisionEnabledTitle',
			description: 'message.supervisionEnabledDescriptionNoName'
		});
		expect(
			JSON.parse(
				buildSupervisorSystemMessagePayload('removed', '', translate)
			).description
		).toBe('message.supervisionDisabledDescriptionNoName');
	});
});
