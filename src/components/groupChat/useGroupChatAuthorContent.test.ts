// @vitest-environment oriso-jsdom
import { renderHook } from '@testing-library/react';
import { describe, expect, it, vi } from 'vite-plus/test';
import { useGroupChatAuthorContent } from './useGroupChatAuthorContent';

/* Dev, 2026-12-03: advice seekers saw "consultingType.fallback.groupChatRules.0"
   where a circle without its own rules showed the consulting type's. */

const known = new Set<string>();

vi.mock('react-i18next', () => ({
	useTranslation: () => ({
		// i18next hands back the key it cannot translate.
		t: (keys: string | string[], options?: { returnObjects?: boolean }) => {
			if (options?.returnObjects) return ['Lorem ipsum', 'Lorem ipsum'];
			const list = Array.isArray(keys) ? keys : [keys];
			const hit = list.find((key) => known.has(key));
			return hit ? `translated ${hit}` : list[0];
		},
		i18n: {
			language: 'de',
			resolvedLanguage: 'de',
			exists: (key: string) => known.has(key)
		}
	})
}));
vi.mock('../../globalState', () => ({
	useConsultingType: () => ({
		groupChat: { groupChatRules: ['Lorem ipsum', 'Lorem ipsum'] }
	}),
	useTopic: () => undefined
}));

describe('the rules of a circle without its own', () => {
	it('are the general rules, never translation keys', () => {
		known.clear();
		const { result } = renderHook(() =>
			useGroupChatAuthorContent({ consultingType: 1 })
		);
		const rules = result.current.rules.join(' ');
		expect(rules).not.toMatch(/consultingType\./);
		expect(rules).toMatch(/Sprich von dir selbst/);
	});

	it('are the consulting type’s where a catalogue has them', () => {
		known.clear();
		known.add('consultingType.fallback.groupChatRules.0');
		const { result } = renderHook(() =>
			useGroupChatAuthorContent({ consultingType: 1 })
		);
		expect(result.current.rules).toEqual([
			'translated consultingType.fallback.groupChatRules.0'
		]);
	});
});
