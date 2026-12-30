/**
 * #2976: a picture the AI did not get is marked in every language, so nobody
 * takes it for a checked one. Du-German falls back to the formal wording.
 */
import { describe, expect, it } from 'vite-plus/test';
import de from './de/common.json';
import en from './en/common.json';
import fr from './fr/common.json';
import ru from './ru/common.json';
import ti from './ti/common.json';
import tr from './tr/common.json';

describe('the "not AI-checked" mark', () => {
	const formal = de.attachments.aiImageCheck;

	it.each(Object.entries({ en, fr, ru, ti, tr }))(
		'has its own wording in %s',
		(_, locale) => {
			const copy = locale.attachments.aiImageCheck;
			expect(copy.notChecked).toBeTruthy();
			expect(copy.notChecked).not.toBe(formal.notChecked);
			expect(copy.notChecked).not.toBe(copy.safe);
		}
	);

	it('says in German that no AI checked the picture', () => {
		expect(formal.notChecked).toBe('Nicht KI-geprüft');
	});
});
