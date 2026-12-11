import { describe, expect, it } from 'vite-plus/test';
import {
	getSystemNotificationPreview,
	toMessagePreviewText
} from './messagePreviewText';

describe('toMessagePreviewText', () => {
	it('strips [[align:]] wrappers and HTML tags to plain text', () => {
		expect(
			toMessagePreviewText('[[align:left]]<p>hello testing</p>[[/align]]')
		).toBe('hello testing');
	});

	it('keeps plain text unchanged', () => {
		expect(toMessagePreviewText('okay')).toBe('okay');
	});

	it('unwraps highlight tokens and leaves readable text', () => {
		expect(
			toMessagePreviewText('[[hl:#ffff00]]important note[[/hl]]')
		).toBe('important note');
	});

	it('strips VISIBLE_TO prefixes before building the preview', () => {
		expect(
			toMessagePreviewText(
				'[VISIBLE_TO:abc][[align:left]]<p>secret</p>[[/align]]'
			)
		).toBe('secret');
	});

	it('collapses multiline HTML into a one-line preview', () => {
		expect(toMessagePreviewText('<p>hello</p><p>world</p>')).toBe(
			'hello world'
		);
	});

	it('returns empty string for empty / null input', () => {
		expect(toMessagePreviewText('')).toBe('');
		expect(toMessagePreviewText(null)).toBe('');
		expect(toMessagePreviewText(undefined)).toBe('');
	});
});

describe('getSystemNotificationPreview (#1315)', () => {
	it('labels the supervision notice instead of previewing its paragraph', () => {
		expect(
			getSystemNotificationPreview(
				'[SYSTEM_NOTIFICATION]{"type":"SUPERVISION_ACTIVE","agencyName":"BS","description":"In dieser Beratung liest …"}'
			)
		).toBe('supervision_active');
	});

	it('does not label a supervision notice the chat refuses to draw', () => {
		expect(
			getSystemNotificationPreview(
				'[SYSTEM_NOTIFICATION]{"type":"SUPERVISION_ACTIVE","agencyName":" "}'
			)
		).not.toBe('supervision_active');
		expect(
			getSystemNotificationPreview(
				'[SYSTEM_NOTIFICATION]{"type":"SUPERVISION_ACTIVE"}'
			)
		).not.toBe('supervision_active');
	});
});
