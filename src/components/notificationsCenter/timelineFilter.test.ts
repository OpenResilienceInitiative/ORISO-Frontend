/**
 * WP-06 Activity Timeline — unit coverage for the client-side timeline filter
 * (Slice 1). Pure-logic vitest spec; runs in CI via `npm run test:unit`.
 */

import { describe, it, expect } from 'vite-plus/test';
import {
	filterTimelineItems,
	getFamiliesInFeed,
	selectFamilyFeedSource,
	TIMELINE_FAMILY_ORDER,
	TIMELINE_KIND_ORDER
} from './timelineFilter';

// Minimal feed items: only `eventType` + a `text` used as the search source.
const feed = [
	{ id: '1', eventType: 'message.new', text: 'New message from Anna' },
	{ id: '2', eventType: 'thread.reply.new', text: 'Reply in thread' },
	{ id: '3', eventType: 'request.new', text: 'New client request' },
	{ id: '4', eventType: 'handover.requested', text: 'Handover requested' },
	{ id: '5', eventType: 'call.started', text: 'Call ongoing' },
	{ id: '6', eventType: 'supervisor.added', text: 'Supervisor added' },
	{ id: '7', eventType: 'draft.created', text: 'Draft saved' },
	{ id: '8', eventType: 'some.unknown.type', text: 'Mystery event' }
];

const searchText = (item: { text: string }) => item.text;
const ids = (items: ReadonlyArray<{ id: string }>) => items.map((i) => i.id);

describe('WP-06 timeline filter', () => {
	describe('getFamiliesInFeed', () => {
		it('returns the present families in canonical order, deduped', () => {
			const families = getFamiliesInFeed(feed);
			// messages (2 items) appears once; order follows TIMELINE_FAMILY_ORDER.
			expect(families).to.deep.equal([
				'requests',
				'messages',
				'drafts',
				'handover',
				'calls',
				'system',
				'other'
			]);
		});

		it('maps unknown event types to the "other" kind (#1377 §5.1)', () => {
			expect(getFamiliesInFeed([{ eventType: 'nope' }])).to.deep.equal([
				'other'
			]);
		});

		it('returns an empty list for an empty feed', () => {
			expect(getFamiliesInFeed([])).to.deep.equal([]);
		});

		it('only lists kinds from the canonical order (families, then other)', () => {
			getFamiliesInFeed(feed).forEach((family) =>
				expect(TIMELINE_KIND_ORDER).to.include(family)
			);
			expect(TIMELINE_KIND_ORDER.slice(0, -1)).to.deep.equal([
				...TIMELINE_FAMILY_ORDER
			]);
		});
	});

	describe('filterTimelineItems', () => {
		it('"all" with no query returns everything (stable order)', () => {
			expect(
				ids(
					filterTimelineItems(
						feed,
						{ family: 'all', query: '' },
						searchText
					)
				)
			).to.deep.equal(['1', '2', '3', '4', '5', '6', '7', '8']);
		});

		it('filters to a single family chip', () => {
			expect(
				ids(
					filterTimelineItems(
						feed,
						{ family: 'messages', query: '' },
						searchText
					)
				)
			).to.deep.equal(['1', '2']);
			expect(
				ids(
					filterTimelineItems(
						feed,
						{ family: 'handover', query: '' },
						searchText
					)
				)
			).to.deep.equal(['4']);
		});

		it('puts unknown event types under the "other" chip, not "system"', () => {
			expect(
				ids(
					filterTimelineItems(
						feed,
						{ family: 'other', query: '' },
						searchText
					)
				)
			).to.deep.equal(['8']);
			expect(
				ids(
					filterTimelineItems(
						feed,
						{ family: 'system', query: '' },
						searchText
					)
				)
			).not.to.include('8');
		});

		it('search is a case-insensitive substring over getSearchText', () => {
			expect(
				ids(
					filterTimelineItems(
						feed,
						{ family: 'all', query: 'ANNA' },
						searchText
					)
				)
			).to.deep.equal(['1']);
			expect(
				ids(
					filterTimelineItems(
						feed,
						{ family: 'all', query: 'client request' },
						searchText
					)
				)
			).to.deep.equal(['3']);
			// substring match is literal: "requested" also contains "request"
			expect(
				ids(
					filterTimelineItems(
						feed,
						{ family: 'all', query: 'request' },
						searchText
					)
				)
			).to.deep.equal(['3', '4']);
		});

		it('combines family chip AND search', () => {
			expect(
				ids(
					filterTimelineItems(
						feed,
						{ family: 'messages', query: 'reply' },
						searchText
					)
				)
			).to.deep.equal(['2']);
			// query matches a different family → excluded by the chip
			expect(
				filterTimelineItems(
					feed,
					{ family: 'messages', query: 'handover' },
					searchText
				)
			).to.have.length(0);
		});

		it('null family (no chip selected) behaves like "all"', () => {
			expect(
				ids(
					filterTimelineItems(
						feed,
						{ family: null, query: '' },
						searchText
					)
				)
			).to.deep.equal(['1', '2', '3', '4', '5', '6', '7', '8']);
		});

		it('unreadOnly keeps only items without readAt and composes with family + query', () => {
			const mixed = [
				{
					id: 'r1',
					eventType: 'message.new',
					text: 'Unread message',
					readAt: null
				},
				{
					id: 'r2',
					eventType: 'message.new',
					text: 'Read message',
					readAt: '2026-07-11T10:00:00Z'
				},
				{
					id: 'r3',
					eventType: 'draft.created',
					text: 'Unread draft',
					readAt: null
				}
			];
			expect(
				ids(
					filterTimelineItems(
						mixed,
						{ family: null, query: '', unreadOnly: true },
						searchText
					)
				)
			).to.deep.equal(['r1', 'r3']);
			// composes with the family chip …
			expect(
				ids(
					filterTimelineItems(
						mixed,
						{ family: 'messages', query: '', unreadOnly: true },
						searchText
					)
				)
			).to.deep.equal(['r1']);
			// … and with the search query on top
			expect(
				ids(
					filterTimelineItems(
						mixed,
						{ family: null, query: 'draft', unreadOnly: true },
						searchText
					)
				)
			).to.deep.equal(['r3']);
		});

		it('ignores a whitespace-only query', () => {
			expect(
				filterTimelineItems(
					feed,
					{ family: 'all', query: '   ' },
					searchText
				)
			).to.have.length(feed.length);
		});

		it('returns an empty array when nothing matches', () => {
			expect(
				filterTimelineItems(
					feed,
					{ family: 'all', query: 'zzz-no-match' },
					searchText
				)
			).to.have.length(0);
		});
	});
});

describe('Sonstiges chip bundles kinds without their own pill (Frank 2026-09-16)', () => {
	it('matches unseeded rows and rows of the bundled families when Sonstiges is active', () => {
		const items = [
			{ id: 'a', eventType: 'message.new', readAt: null },
			{ id: 'b', eventType: 'totally.unknown.type', readAt: null },
			{ id: 'c', eventType: 'request.new', readAt: null }
		];
		const kept = filterTimelineItems(
			items,
			{ family: 'other', query: '', bundledUnderOther: ['messages'] },
			() => ''
		).map((item) => item.id);
		expect(kept).toContain('b');
		expect(kept).toContain('a');
		expect(kept).not.toContain('c');
	});
});

describe('selectFamilyFeedSource (#594)', () => {
	const raw = feed;
	// The profile display filter hides the call event from "Alle".
	const visible = feed.filter((item) => item.eventType !== 'call.started');

	it('reads the display-filtered feed when no family chip is active', () => {
		expect(selectFamilyFeedSource(visible, raw, null)).toBe(visible);
		expect(selectFamilyFeedSource(visible, raw, 'all')).toBe(visible);
	});

	it('reads the raw feed for a dedicated family chip, so hidden event types still show there', () => {
		const source = selectFamilyFeedSource(visible, raw, 'calls');
		expect(source).toBe(raw);
		expect(
			filterTimelineItems(
				source,
				{ family: 'calls', query: '', unreadOnly: false },
				(i) => i.text
			).map((i) => i.id)
		).toEqual(['5']);
		expect(
			filterTimelineItems(
				visible,
				{ family: 'calls', query: '', unreadOnly: false },
				(i) => i.text
			)
		).toEqual([]);
	});
});
