import { describe, expect, it } from 'vite-plus/test';
import {
	guestLinkCallIsVideo,
	resolveCallFeatureGates,
	resolveSupervisionCallFeatureGates
} from './callFeatureGates';

describe('resolveCallFeatureGates', () => {
	it('allows both kinds when the tenant says nothing', () => {
		expect(resolveCallFeatureGates({}, 'supervision')).toEqual({
			audio: true,
			video: true
		});
		expect(resolveCallFeatureGates({}, 'oneOnOne')).toEqual({
			audio: true,
			video: true
		});
	});

	it('honours the legacy master switch for every chat type', () => {
		expect(
			resolveCallFeatureGates(
				{ featureCallsEnabled: false },
				'supervision'
			)
		).toEqual({ audio: false, video: false });
	});

	it('reads the supervision flags for a supervision room', () => {
		expect(
			resolveCallFeatureGates(
				{ featureVideoCallsSupervisionChatsEnabled: false },
				'supervision'
			)
		).toEqual({ audio: true, video: false });
		expect(
			resolveCallFeatureGates(
				{ featureAudioCallsSupervisionChatsEnabled: false },
				'supervision'
			)
		).toEqual({ audio: false, video: true });
	});

	it('does not let another chat type’s flag leak into supervision', () => {
		expect(
			resolveCallFeatureGates(
				{
					featureAudioCallsOneOnOneChatsEnabled: false,
					featureVideoCallsGroupChatsEnabled: false
				},
				'supervision'
			)
		).toEqual({ audio: true, video: true });
	});

	it('keeps the kind-wide switches above the per-chat ones', () => {
		expect(
			resolveCallFeatureGates(
				{
					featureAudioCallsEnabled: false,
					featureAudioCallsSupervisionChatsEnabled: true
				},
				'supervision'
			).audio
		).toBe(false);
	});

	it('matches the branch SessionMenu used for every chat type', () => {
		const settings = {
			featureAudioCallsAnonymousChatsEnabled: false,
			featureVideoCallsOneOnOneChatsEnabled: false,
			featureAudioCallsGroupChatsEnabled: false,
			featureVideoCallsSupervisionChatsEnabled: false
		};
		expect(resolveCallFeatureGates(settings, 'anonymous').audio).toBe(
			false
		);
		expect(resolveCallFeatureGates(settings, 'oneOnOne').video).toBe(false);
		expect(resolveCallFeatureGates(settings, 'group').audio).toBe(false);
		expect(resolveCallFeatureGates(settings, 'supervision').video).toBe(
			false
		);
	});
});

describe('resolveSupervisionCallFeatureGates', () => {
	it('does not inherit the client-facing consulting-type call gate', () => {
		expect(
			resolveSupervisionCallFeatureGates({
				featureAudioCallsSupervisionChatsEnabled: true,
				featureVideoCallsSupervisionChatsEnabled: true
			})
		).toEqual({ audio: true, video: true });
	});

	it('still applies the dedicated supervision flags when the consulting type allows calls', () => {
		expect(
			resolveSupervisionCallFeatureGates({
				featureAudioCallsSupervisionChatsEnabled: false,
				featureVideoCallsSupervisionChatsEnabled: true
			})
		).toEqual({ audio: false, video: true });
	});
});

describe('guestLinkCallIsVideo (#2790)', () => {
	it('keeps video while the Träger allows it in 1:1 chats', () => {
		expect(guestLinkCallIsVideo(true, {})).toBe(true);
	});

	it('starts as audio while the Träger is not loaded yet', () => {
		expect(guestLinkCallIsVideo(true, null)).toBe(false);
		expect(guestLinkCallIsVideo(true, undefined)).toBe(false);
	});

	it('starts as audio when 1:1 video is off, as the server grants it', () => {
		expect(
			guestLinkCallIsVideo(true, {
				featureVideoCallsOneOnOneChatsEnabled: false
			})
		).toBe(false);
		expect(
			guestLinkCallIsVideo(true, { featureVideoCallsEnabled: false })
		).toBe(false);
	});

	it('never turns an audio call into video', () => {
		expect(guestLinkCallIsVideo(false, {})).toBe(false);
	});
});
