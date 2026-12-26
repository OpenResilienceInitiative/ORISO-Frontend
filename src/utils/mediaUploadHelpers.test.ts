import { describe, expect, it } from 'vite-plus/test';
import {
	hasMediaAiScanFeature,
	hasMediaInlineDisplayFeature,
	hasMediaUploadFeature
} from './mediaUploadHelpers';

describe('hasMediaUploadFeature', () => {
	it('defaults to enabled when settings are missing or empty', () => {
		expect(hasMediaUploadFeature(undefined, 'oneOnOne')).toBe(true);
		expect(hasMediaUploadFeature({}, 'anonymous')).toBe(true);
		expect(hasMediaUploadFeature({}, 'group')).toBe(true);
		expect(hasMediaUploadFeature({}, 'supervision')).toBe(true);
	});

	it('disables every chat type when the family master is off', () => {
		const settings = { featureMediaUploadEnabled: false };
		expect(hasMediaUploadFeature(settings, 'oneOnOne')).toBe(false);
		expect(hasMediaUploadFeature(settings, 'anonymous')).toBe(false);
		expect(hasMediaUploadFeature(settings, 'group')).toBe(false);
		expect(hasMediaUploadFeature(settings, 'supervision')).toBe(false);
	});

	it('disables only the chat type whose variant is off', () => {
		const settings = { featureMediaUploadAnonymousChatsEnabled: false };
		expect(hasMediaUploadFeature(settings, 'anonymous')).toBe(false);
		expect(hasMediaUploadFeature(settings, 'oneOnOne')).toBe(true);
		expect(hasMediaUploadFeature(settings, 'group')).toBe(true);
		expect(hasMediaUploadFeature(settings, 'supervision')).toBe(true);
	});

	it('maps each chat type to its own variant', () => {
		expect(
			hasMediaUploadFeature(
				{ featureMediaUploadGroupChatsEnabled: false },
				'group'
			)
		).toBe(false);
		expect(
			hasMediaUploadFeature(
				{ featureMediaUploadSupervisionChatsEnabled: false },
				'supervision'
			)
		).toBe(false);
		expect(
			hasMediaUploadFeature(
				{ featureMediaUploadOneOnOneChatsEnabled: false },
				'oneOnOne'
			)
		).toBe(false);
	});
});

describe('hasMediaInlineDisplayFeature', () => {
	it('defaults to enabled when settings are missing or empty', () => {
		expect(hasMediaInlineDisplayFeature(undefined, 'oneOnOne')).toBe(true);
		expect(hasMediaInlineDisplayFeature({}, 'anonymous')).toBe(true);
	});

	it('disables every chat type when the family master is off', () => {
		const settings = { featureMediaInlineDisplayEnabled: false };
		expect(hasMediaInlineDisplayFeature(settings, 'oneOnOne')).toBe(false);
		expect(hasMediaInlineDisplayFeature(settings, 'anonymous')).toBe(false);
		expect(hasMediaInlineDisplayFeature(settings, 'group')).toBe(false);
		expect(hasMediaInlineDisplayFeature(settings, 'supervision')).toBe(
			false
		);
	});

	it('disables only the chat type whose variant is off', () => {
		const settings = {
			featureMediaInlineDisplayAnonymousChatsEnabled: false
		};
		expect(hasMediaInlineDisplayFeature(settings, 'anonymous')).toBe(false);
		expect(hasMediaInlineDisplayFeature(settings, 'group')).toBe(true);
	});
});

describe('hasMediaAiScanFeature (#2976)', () => {
	const allOn = {
		featureMediaAiScanEnabled: true,
		featureMediaAiScanAnonymousChatsEnabled: true,
		featureMediaAiScanOneOnOneChatsEnabled: true,
		featureMediaAiScanGroupChatsEnabled: true,
		featureMediaAiScanSupervisionChatsEnabled: true,
		featureMediaAiScanTeamDiscussionsEnabled: true
	};

	it('is off when nothing is set: the check is opt-in per Träger', () => {
		expect(hasMediaAiScanFeature(undefined, 'anonymous')).toBe(false);
		expect(hasMediaAiScanFeature({}, 'group')).toBe(false);
		// A chat-type switch alone does not turn it on without the master.
		expect(
			hasMediaAiScanFeature(
				{ featureMediaAiScanGroupChatsEnabled: true },
				'group'
			)
		).toBe(false);
	});

	it('needs the master and the chat-type switch', () => {
		expect(
			hasMediaAiScanFeature({ featureMediaAiScanEnabled: true }, 'group')
		).toBe(false);
		expect(
			hasMediaAiScanFeature(
				{
					featureMediaAiScanEnabled: true,
					featureMediaAiScanGroupChatsEnabled: true
				},
				'group'
			)
		).toBe(true);
	});

	it('turns off every chat type when the master is off', () => {
		for (const chatType of [
			'anonymous',
			'oneOnOne',
			'group',
			'supervision',
			'team'
		] as const) {
			expect(
				hasMediaAiScanFeature(
					{ ...allOn, featureMediaAiScanEnabled: false },
					chatType
				)
			).toBe(false);
		}
	});

	it('maps each chat type to its own switch, like media upload', () => {
		const only = (key: keyof typeof allOn) => ({
			featureMediaAiScanEnabled: true,
			[key]: true
		});
		expect(
			hasMediaAiScanFeature(
				only('featureMediaAiScanAnonymousChatsEnabled'),
				'anonymous'
			)
		).toBe(true);
		expect(
			hasMediaAiScanFeature(
				only('featureMediaAiScanOneOnOneChatsEnabled'),
				'oneOnOne'
			)
		).toBe(true);
		expect(
			hasMediaAiScanFeature(
				only('featureMediaAiScanGroupChatsEnabled'),
				'group'
			)
		).toBe(true);
		expect(
			hasMediaAiScanFeature(
				only('featureMediaAiScanSupervisionChatsEnabled'),
				'supervision'
			)
		).toBe(true);
		expect(
			hasMediaAiScanFeature(
				only('featureMediaAiScanTeamDiscussionsEnabled'),
				'team'
			)
		).toBe(true);
		// …and no other.
		expect(
			hasMediaAiScanFeature(
				only('featureMediaAiScanGroupChatsEnabled'),
				'anonymous'
			)
		).toBe(false);
	});
});
