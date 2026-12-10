import { describe, expect, it, vi } from 'vite-plus/test';
import { buildRegistrationSelectionChips } from './buildRegistrationSelectionChips';

const handlers = () => ({
	onClearTopic: vi.fn(),
	onClearZipcode: vi.fn(),
	onClearAgency: vi.fn(),
	isValidZipcode: (zip?: string) => /^\d{5}$/.test(zip ?? ''),
	deleteAriaLabel: (label: string) => `${label} entfernen`
});

const summary = (chips: ReturnType<typeof buildRegistrationSelectionChips>) =>
	chips.map(({ key, label, deleteAriaLabel }) => ({
		key,
		label,
		deleteAriaLabel
	}));

/** #2833: every step shows every pick made so far. */
describe('buildRegistrationSelectionChips', () => {
	it('topic step: the topic', () => {
		expect(
			summary(
				buildRegistrationSelectionChips({
					...handlers(),
					topicLabel: 'Allgemeine Sozialberatung'
				})
			)
		).toEqual([
			{
				key: 'topic',
				label: 'Allgemeine Sozialberatung',
				deleteAriaLabel: 'Allgemeine Sozialberatung entfernen'
			}
		]);
	});

	it('postcode step: topic and a complete postcode only', () => {
		const partial = buildRegistrationSelectionChips({
			...handlers(),
			topicLabel: 'Allgemeine Sozialberatung',
			zipcode: '101'
		});
		expect(partial.map(({ key }) => key)).toEqual(['topic']);

		const complete = buildRegistrationSelectionChips({
			...handlers(),
			topicLabel: 'Allgemeine Sozialberatung',
			zipcode: '10178'
		});
		expect(complete.map(({ key, label }) => [key, label])).toEqual([
			['topic', 'Allgemeine Sozialberatung'],
			['zipcode', '10178']
		]);
		expect(complete[1].fixed).toBe(true);
	});

	it('consulting centre step: topic, postcode and consulting centre', () => {
		const h = handlers();
		const chips = buildRegistrationSelectionChips({
			...h,
			topicLabel: 'Allgemeine Sozialberatung',
			zipcode: '10178',
			agencyName: 'Beratungsstelle Westhafen'
		});
		expect(chips.map(({ key, label }) => [key, label])).toEqual([
			['topic', 'Allgemeine Sozialberatung'],
			['zipcode', '10178'],
			['agency', 'Beratungsstelle Westhafen']
		]);
		chips[2].onDelete?.();
		expect(h.onClearAgency).toHaveBeenCalledTimes(1);
		expect(h.onClearTopic).not.toHaveBeenCalled();
	});

	it('agency link without topic: the agency takes the first chip', () => {
		const h = handlers();
		const chips = buildRegistrationSelectionChips({
			...h,
			zipcode: '10178',
			agencyName: 'Beratungsstelle Westhafen'
		});
		expect(chips.map(({ key }) => key)).toEqual(['agency', 'zipcode']);
		chips[0].onDelete?.();
		expect(h.onClearTopic).toHaveBeenCalledTimes(1);
	});

	it('a fixed agency (no agency step) is shown without ×', () => {
		const chips = buildRegistrationSelectionChips({
			...handlers(),
			onClearAgency: undefined,
			topicLabel: 'Allgemeine Sozialberatung',
			agencyName: 'Beratungsstelle Westhafen'
		});
		expect(chips[1]).toMatchObject({ key: 'agency' });
		expect(chips[1].onDelete).toBeUndefined();
		expect(chips[1].deleteAriaLabel).toBeUndefined();
	});

	it('shows the topic picture unless the registration entry hides it', () => {
		const topicChip = (hideTopicIcon?: boolean) =>
			buildRegistrationSelectionChips({
				...handlers(),
				topicLabel: 'Alkohol',
				topicIcon: '/topic.svg',
				hideTopicIcon
			})[0];

		expect(topicChip().icon).toBe('/topic.svg');
		expect(topicChip(false).icon).toBe('/topic.svg');
		expect(topicChip(true).icon).toBeUndefined();
		expect(topicChip(true).iconNode).toBeUndefined();
	});
});
