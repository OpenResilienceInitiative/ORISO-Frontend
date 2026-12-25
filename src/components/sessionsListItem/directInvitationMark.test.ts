import { describe, expect, it } from 'vitest';
import { directInvitationTooltip } from './directInvitationMark';

const translate = (key: string, options?: Record<string, string>) =>
	options
		? `${key}(${Object.entries(options)
				.map(([name, value]) => `${name}=${value}`)
				.join(',')})`
		: key;

// Frank (1 Dec 2026): hovering the channel icon tells since when it runs.
describe('directInvitationTooltip', () => {
	it('names the channel and the day the conversation started', () => {
		expect(
			directInvitationTooltip('VIDEO', '2026-11-16T09:30:00Z', translate)
		).toBe(
			'sessionList.item.sessionType.directInvitationSince(medium=sessionList.item.sessionType.directLinkVideo,date=16.11.2026)'
		);
	});

	it('falls back to the channel alone without a start date', () => {
		expect(directInvitationTooltip('CHAT', undefined, translate)).toBe(
			'sessionList.item.sessionType.directInvitationVia(medium=sessionList.item.sessionType.directLinkChat)'
		);
	});
});
