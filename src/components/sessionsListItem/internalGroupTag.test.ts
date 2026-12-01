import { describe, expect, it } from 'vite-plus/test';
import {
	INTERNAL_GROUP_TAG_SOURCE,
	internalGroupTag,
	InternalGroupTagInput
} from './internalGroupTag';

const t = ((key: string, options?: { name?: string }) =>
	options?.name ? `${key}:${options.name}` : key) as never;

const input = (
	overrides: Partial<InternalGroupTagInput> = {}
): InternalGroupTagInput => ({
	agencyNames: ['Springfield QA Dev Beratungsstelle'],
	creatorName: 'Homer',
	isMine: false,
	...overrides
});

describe('internalGroupTag', () => {
	it('defaults to the Beratungsstelle (Frank, 1 Dec 2026: option A)', () => {
		expect(INTERNAL_GROUP_TAG_SOURCE).toBe('agency');
		expect(internalGroupTag(input(), t)).toEqual({
			label: 'Springfield QA Dev Beratungsstelle'
		});
	});

	it('joins several Beratungsstellen', () => {
		expect(
			internalGroupTag(
				input({ agencyNames: ['Mitte', 'Moabit'] }),
				t,
				'agency'
			)
		).toEqual({ label: 'Mitte, Moabit' });
	});

	it('shows no tag when the group names no Beratungsstelle', () => {
		expect(internalGroupTag(input({ agencyNames: [] }), t, 'agency')).toBe(
			null
		);
	});

	it('option B: names the creator, or says it is mine', () => {
		expect(internalGroupTag(input(), t, 'creator')).toEqual({
			label: 'sessionList.item.internalGroup.createdBy:Homer'
		});
		expect(internalGroupTag(input({ isMine: true }), t, 'creator')).toEqual(
			{ label: 'sessionList.item.internalGroup.mine' }
		);
	});

	it('option B: shows no tag without a creator name', () => {
		expect(
			internalGroupTag(input({ creatorName: '' }), t, 'creator')
		).toBe(null);
	});

	it('option C: Beratungsstelle with the creator as the second half', () => {
		expect(internalGroupTag(input(), t, 'agencyAndCreator')).toEqual({
			label: 'Springfield QA Dev Beratungsstelle',
			detail: 'Homer'
		});
		expect(
			internalGroupTag(input({ isMine: true }), t, 'agencyAndCreator')
		).toEqual({
			label: 'Springfield QA Dev Beratungsstelle',
			detail: 'sessionList.item.internalGroup.me'
		});
	});
});
