import { describe, expect, it } from 'vite-plus/test';
import { Modality } from '../session/getModality';
import {
	getExplicitAudienceValues,
	retainsGroupAudienceSelection,
	shouldShowAudienceSelector
} from './audienceSelectorVisibility';

/**
 * The recipient picker ("Adressaten wählen") belongs to the event chat type
 * only: a group chat that is a self-help group / circle (ADR-006 modality
 * SELF_HELP). Product owner, 11 Dec 2026: "This menu only makes sense for
 * the event chat type, i.e. groups and self-help groups. We don't need it in
 * any other chat."
 */
const crowded = {
	isClientUser: false,
	targetCount: 4,
	hasAllOption: true
};

describe('shouldShowAudienceSelector per chat type', () => {
	it.each([
		['1:1 counselling', 'oneOnOne', Modality.AGENCY_COUNSELLING, false],
		['live chat', 'anonymous', Modality.LIVE_CHAT, false],
		[
			'team counselling session',
			'oneOnOne',
			Modality.INTERNAL_GROUP,
			false
		],
		[
			'internal colleagues chat (Kolleg:innen)',
			'group',
			Modality.INTERNAL_GROUP,
			false
		],
		[
			'supervision of a 1:1 session',
			'supervision',
			Modality.AGENCY_COUNSELLING,
			false
		],
		[
			'supervision of a live chat',
			'supervision',
			Modality.LIVE_CHAT,
			false
		],
		[
			'supervision of a self-help group',
			'supervision',
			Modality.SELF_HELP,
			false
		],
		['self-help group / event chat', 'group', Modality.SELF_HELP, true]
	] as const)(
		'%s (%s, %s): picker shown = %s',
		(_label, chatType, modality, shown) => {
			expect(
				shouldShowAudienceSelector({ ...crowded, chatType, modality })
			).toBe(shown);
		}
	);

	it('never shows the picker to an advice seeker, even in an event chat', () => {
		expect(
			shouldShowAudienceSelector({
				...crowded,
				isClientUser: true,
				chatType: 'group',
				modality: Modality.SELF_HELP
			})
		).toBe(false);
	});

	it('keeps a restricted event chat actionable while only 0 or 1 human targets are loaded', () => {
		for (const targetCount of [0, 1]) {
			const selection = {
				chatType: 'group' as const,
				modality: Modality.SELF_HELP,
				isClientUser: false,
				targetCount,
				hasAllOption: true,
				selectedValues: ['@homer:example.org']
			};
			expect(shouldShowAudienceSelector(selection)).toBe(true);
			expect(getExplicitAudienceValues(selection)).toEqual([
				'@homer:example.org'
			]);
		}
	});

	// Fail safe: a group chat whose type this frontend does not know (a
	// future backend value) keeps the picker, so a privacy choice is never
	// silently dropped and widened to the whole room.
	it('keeps the picker and a restriction in a group chat of unknown type', () => {
		const unknown = {
			...crowded,
			chatType: 'group' as const,
			modality: undefined,
			selectedValues: ['@homer:example.org']
		};
		expect(shouldShowAudienceSelector(unknown)).toBe(true);
		expect(retainsGroupAudienceSelection(unknown)).toBe(true);
		expect(getExplicitAudienceValues(unknown)).toEqual([
			'@homer:example.org'
		]);
	});

	it('an unknown type never adds a picker outside a group chat', () => {
		for (const chatType of [
			'oneOnOne',
			'anonymous',
			'supervision'
		] as const) {
			expect(
				shouldShowAudienceSelector({
					...crowded,
					chatType,
					modality: undefined
				})
			).toBe(false);
		}
	});

	it('hides the picker in an event chat with only one counterpart and no restriction', () => {
		expect(
			shouldShowAudienceSelector({
				...crowded,
				targetCount: 1,
				chatType: 'group',
				modality: Modality.SELF_HELP
			})
		).toBe(false);
	});
});

describe('getExplicitAudienceValues: a hidden picker never filters recipients', () => {
	it.each([
		['oneOnOne', Modality.AGENCY_COUNSELLING],
		['anonymous', Modality.LIVE_CHAT],
		['group', Modality.INTERNAL_GROUP],
		['supervision', Modality.AGENCY_COUNSELLING],
		['supervision', Modality.SELF_HELP]
	] as const)(
		'%s (%s) drops a stale restriction, so the message goes to the whole room',
		(chatType, modality) => {
			expect(
				getExplicitAudienceValues({
					...crowded,
					chatType,
					modality,
					selectedValues: ['__all__', '@stale:example.org']
				})
			).toEqual([]);
		}
	);

	it('returns the explicit recipients in an event chat', () => {
		expect(
			getExplicitAudienceValues({
				...crowded,
				chatType: 'group',
				modality: Modality.SELF_HELP,
				selectedValues: ['__all__', '@moderator:example.org']
			})
		).toEqual(['@moderator:example.org']);
	});
});

describe('retainsGroupAudienceSelection', () => {
	it.each([
		['group', Modality.SELF_HELP, false, true],
		['group', Modality.SELF_HELP, true, false],
		['group', Modality.INTERNAL_GROUP, false, false],
		['supervision', Modality.SELF_HELP, false, false],
		['supervision', Modality.AGENCY_COUNSELLING, false, false],
		['oneOnOne', Modality.AGENCY_COUNSELLING, false, false],
		['anonymous', Modality.LIVE_CHAT, false, false]
	] as const)(
		'%s composer (%s, client=%s) retains a restriction: %s',
		(chatType, modality, isClientUser, retains) => {
			expect(
				retainsGroupAudienceSelection({
					chatType,
					modality,
					isClientUser
				})
			).toBe(retains);
		}
	);

	it.each([
		['group', Modality.SELF_HELP, false],
		['group', Modality.SELF_HELP, true],
		['group', Modality.INTERNAL_GROUP, false],
		['supervision', Modality.SELF_HELP, false]
	] as const)(
		'a retained restriction keeps the picker visible, and only then (%s, %s, client=%s)',
		(chatType, modality, isClientUser) => {
			const restricted = {
				chatType,
				modality,
				isClientUser,
				targetCount: 1,
				hasAllOption: true,
				selectedValues: ['@homer:example.org']
			};
			expect(shouldShowAudienceSelector(restricted)).toBe(
				retainsGroupAudienceSelection(restricted)
			);
		}
	);
});
