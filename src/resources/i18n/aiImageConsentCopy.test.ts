import { describe, expect, it } from 'vite-plus/test';
import deCommon from './de/common.json';
import enCommon from './en/common.json';
import frCommon from './fr/common.json';
import ruCommon from './ru/common.json';
import tiCommon from './ti/common.json';
import trCommon from './tr/common.json';

/**
 * #2976: Mistral keeps API inputs for a time unless it approved zero data
 * retention for the operator's own account. The app cannot know that, so the
 * notice must not promise that nothing is stored.
 */
const promises: Array<[string, { aiImageConsent: unknown }, RegExp]> = [
	['de', deCommon, /ohne speicherung|nicht gespeichert/i],
	['en', enCommon, /nothing (is )?stored|without storing/i],
	['fr', frCommon, /sans conservation|rien n[’']est conservé/i],
	['ru', ruCommon, /без сохранения/i],
	['ti', tiCommon, /ከይተዓቀበ/],
	['tr', trCommon, /kayıt tutulmadan/i]
];

describe('AI image check notice (#2976)', () => {
	it.each(promises)(
		'%s does not promise zero storage',
		(_, bundle, promise) => {
			const { dialog } = bundle.aiImageConsent as {
				dialog: Record<string, string>;
			};
			expect(dialog.notice).toContain('Mistral');
			expect(Object.values(dialog).join(' ')).not.toMatch(promise);
		}
	);
});
