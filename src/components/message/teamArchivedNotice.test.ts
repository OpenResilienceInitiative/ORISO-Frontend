import { describe, expect, it } from 'vite-plus/test';
import { teamArchivedNoticeText } from './teamArchivedNotice';

const translate = (key: string, options?: { date: string }) =>
	options ? `${key}|${options.date}` : key;

describe('teamArchivedNoticeText', () => {
	it('names the server archive date as the acceptance date', () => {
		expect(
			teamArchivedNoticeText('2026-11-24T07:49:25', translate, 'de').text
		).toBe('chatStage.panel.team.archivedNotice.text|24.11.2026');
	});

	it('shows an unknown date as "–", never another timestamp', () => {
		expect(teamArchivedNoticeText(null, translate, 'de').text).toBe(
			'chatStage.panel.team.archivedNotice.text|–'
		);
	});
});
