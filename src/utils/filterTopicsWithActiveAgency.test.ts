import { describe, expect, it } from 'vite-plus/test';
import { filterTopicsWithActiveAgency } from './filterTopicsWithActiveAgency';

const topics = [{ id: 1 }, { id: 2 }, { id: 3 }];

describe('filterTopicsWithActiveAgency (FE#2926)', () => {
	it('keeps only the topics with an active agency', () => {
		expect(filterTopicsWithActiveAgency(topics, [1, 3])).toEqual([
			{ id: 1 },
			{ id: 3 }
		]);
	});

	it('keeps every topic when the answer is unknown or empty', () => {
		expect(filterTopicsWithActiveAgency(topics, null)).toBe(topics);
		expect(filterTopicsWithActiveAgency(topics, [])).toBe(topics);
	});

	it('keeps a topic it is told to keep', () => {
		expect(filterTopicsWithActiveAgency(topics, [1], [3])).toEqual([
			{ id: 1 },
			{ id: 3 }
		]);
	});
});
