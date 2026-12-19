// @vitest-environment node
import { describe, expect, it } from 'vite-plus/test';
import {
	comparableRecipientIds,
	isVisibleToViewer,
	viewerRecipientIds
} from './messageRecipients';

describe('messageRecipients', () => {
	it('matches a Matrix ID, its local part and the @-form', () => {
		expect([...comparableRecipientIds('@Mona:matrix.example.org')]).toEqual(
			['@mona:matrix.example.org', 'mona', '@mona']
		);
		expect([...comparableRecipientIds('mona')]).toEqual(['mona', '@mona']);
		expect(comparableRecipientIds(' ').size).toBe(0);
	});

	it('shows an untargeted message to everyone', () => {
		expect(isVisibleToViewer([], new Set())).toBe(true);
	});

	it('shows a targeted message only to its recipients', () => {
		const viewer = viewerRecipientIds([
			'@mona:matrix.example.org',
			undefined,
			'Mona Display'
		]);
		expect(isVisibleToViewer(['@mona:other.example.org'], viewer)).toBe(
			true
		);
		expect(isVisibleToViewer(['@bart:matrix.example.org'], viewer)).toBe(
			false
		);
	});
});
