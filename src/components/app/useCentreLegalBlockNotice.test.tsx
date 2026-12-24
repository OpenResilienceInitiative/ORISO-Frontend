// @vitest-environment oriso-jsdom
import React, { useState } from 'react';
import { renderHook, waitFor } from '@testing-library/react';
import { describe, expect, it, vi } from 'vite-plus/test';
import { NotificationsContext } from '../../globalState/provider/NotificationsProvider';
import { useCentreLegalBlockNotice } from './useCentreLegalBlockNotice';
import de from '../../resources/i18n/de/common.json';
import en from '../../resources/i18n/en/common.json';
import fr from '../../resources/i18n/fr/common.json';
import ru from '../../resources/i18n/ru/common.json';
import ti from '../../resources/i18n/ti/common.json';
import tr from '../../resources/i18n/tr/common.json';

const t = vi.hoisted(
	() => (key: string, values?: { centres?: string }) =>
		values?.centres ? `${key}(${values.centres})` : key
);
vi.mock('react-i18next', () => ({
	useTranslation: () => ({ t })
}));

const renderNotice = (isConsultant: boolean, agencies: any[]) => {
	let current: any[] = [];
	const Wrapper = ({ children }: { children: React.ReactNode }) => {
		const [notifications, setNotifications] = useState<any[]>([]);
		current = notifications;
		return (
			<NotificationsContext.Provider
				value={{ notifications, setNotifications } as any}
			>
				{children}
			</NotificationsContext.Provider>
		);
	};
	const view = renderHook(
		(props) => useCentreLegalBlockNotice(isConsultant, props.agencies),
		{ wrapper: Wrapper, initialProps: { agencies } }
	);
	return { ...view, notices: () => current };
};

describe('useCentreLegalBlockNotice (#3068)', () => {
	it('names the blocked centres and those with single blocked topics', async () => {
		const { notices } = renderNotice(true, [
			{ id: 1, name: 'A', legalTextsMissing: true },
			{ id: 2, name: 'B', legallyBlockedTopicIds: [4] },
			{ id: 3, name: 'C', legalTextsMissing: false }
		]);

		await waitFor(() => expect(notices()).toHaveLength(1));
		expect(notices()[0]).toMatchObject({
			notificationType: 'warning',
			title: 'counselling.legalTexts.counsellor.title',
			text: 'counselling.legalTexts.counsellor.text(A) counselling.legalTexts.counsellor.partlyText(B)'
		});
	});

	it('goes once the texts are published', async () => {
		const { notices, rerender } = renderNotice(true, [
			{ id: 1, name: 'A', legalTextsMissing: true }
		]);
		await waitFor(() => expect(notices()).toHaveLength(1));

		rerender({ agencies: [{ id: 1, name: 'A' }] });

		await waitFor(() => expect(notices()).toEqual([]));
	});

	it('stays silent for advice seekers', () => {
		const { notices } = renderNotice(false, [
			{ id: 1, name: 'A', legalTextsMissing: true }
		]);
		expect(notices()).toEqual([]);
	});

	it.each(Object.entries({ de, en, fr, ru, ti, tr }))(
		'has both notices in %s',
		(_, dictionary) => {
			const copy = dictionary.counselling.legalTexts;
			expect(copy.blocked.title).toBeTruthy();
			expect(copy.blocked.text.length).toBeGreaterThan(60);
			expect(copy.counsellor.title).toBeTruthy();
			expect(copy.counsellor.text).toContain('{{centres}}');
			expect(copy.counsellor.partlyText).toContain('{{centres}}');
		}
	);
});
