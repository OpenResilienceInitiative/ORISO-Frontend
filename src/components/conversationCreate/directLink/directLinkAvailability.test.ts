import { describe, expect, it } from 'vite-plus/test';
import {
	agenciesForTopic,
	agencyForTopic,
	getDirectLinkMedia
} from './directLinkAvailability';

describe('getDirectLinkMedia', () => {
	it('allows every medium while nothing is set (TenantService default)', () => {
		expect(getDirectLinkMedia({ settings: {} })).toEqual([
			'CHAT',
			'AUDIO',
			'VIDEO'
		]);
		expect(getDirectLinkMedia(null)).toEqual(['CHAT', 'AUDIO', 'VIDEO']);
	});

	it('drops a medium the Träger switched off', () => {
		expect(
			getDirectLinkMedia({
				settings: { featureDirectInviteVideoEnabled: false }
			})
		).toEqual(['CHAT', 'AUDIO']);
	});

	it('drops a call medium the Träger does not allow in 1:1 chats (#2790)', () => {
		expect(
			getDirectLinkMedia({
				settings: { featureVideoCallsOneOnOneChatsEnabled: false }
			})
		).toEqual(['CHAT', 'AUDIO']);
		expect(
			getDirectLinkMedia({
				settings: { featureAudioCallsOneOnOneChatsEnabled: false }
			})
		).toEqual(['CHAT', 'VIDEO']);
		expect(
			getDirectLinkMedia({ settings: { featureCallsEnabled: false } })
		).toEqual(['CHAT']);
	});

	it('offers nothing when every medium is off, so the card hides', () => {
		expect(
			getDirectLinkMedia({
				settings: {
					featureDirectInviteChatEnabled: false,
					featureDirectInviteAudioEnabled: false,
					featureDirectInviteVideoEnabled: false
				}
			})
		).toEqual([]);
	});

	it('keeps a medium one of several Beratungsstellen still allows', () => {
		expect(
			getDirectLinkMedia({ settings: {} }, [
				{ id: 1, settings: { featureDirectInviteChatEnabled: false } },
				{ id: 2, settings: { featureDirectInviteChatEnabled: null } }
			] as never)
		).toEqual(['CHAT', 'AUDIO', 'VIDEO']);
		expect(
			getDirectLinkMedia({ settings: {} }, [
				{ id: 1, settings: { featureDirectInviteAudioEnabled: false } }
			] as never)
		).toEqual(['CHAT', 'VIDEO']);
	});

	it('never lets a Beratungsstelle reopen what the Träger closed', () => {
		expect(
			getDirectLinkMedia(
				{ settings: { featureDirectInviteChatEnabled: false } },
				[
					{
						id: 1,
						settings: { featureDirectInviteChatEnabled: true }
					}
				] as never
			)
		).toEqual(['AUDIO', 'VIDEO']);
	});
});

describe('agencyForTopic', () => {
	it('sends no agency for a counsellor of one Beratungsstelle', () => {
		expect(agencyForTopic([{ id: 4, topicIds: [1] }], 1)).toBeUndefined();
	});

	it('names the Beratungsstelle that offers the topic', () => {
		expect(
			agencyForTopic(
				[
					{ id: 4, topicIds: [1] },
					{ id: 9, topicIds: [2, 3] }
				],
				3
			)
		).toBe(9);
	});
});

describe('agenciesForTopic', () => {
	it('returns every Beratungsstelle that offers the topic, so the counsellor chooses (#2783)', () => {
		// Ling: Neukölln (50), Schöneberg (51) and Live-Chat (52); 51 and 52
		// both offer Schwangerschaft (7). Picking the first put the
		// invitation into Schöneberg.
		const agencies = [
			{ id: 50, topicIds: [1, 2] },
			{ id: 51, topicIds: [7] },
			{ id: 52, topicIds: [7] }
		];
		expect(agenciesForTopic(agencies, 7).map((a) => a.id)).toEqual([
			51, 52
		]);
		expect(agenciesForTopic(agencies, 1).map((a) => a.id)).toEqual([50]);
	});
});
