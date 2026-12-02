import { describe, expect, it } from 'vite-plus/test';
import de from '../../resources/i18n/de/common.json';
import en from '../../resources/i18n/en/common.json';
import fr from '../../resources/i18n/fr/common.json';
import ru from '../../resources/i18n/ru/common.json';
import ti from '../../resources/i18n/ti/common.json';
import tr from '../../resources/i18n/tr/common.json';
import { composerPlaceholderKey } from './composerPlaceholder';

const KEY = 'enquiry.write.input.placeholder';

/* Frank's Dev flow test (C-W2, 1 Dec): circle and internal conversations
   often open as a *session* without a group chat (`/session/410`, a SELF_HELP
   session; `isGroup` false), and their composer said "Write a message to
   client". The kind of conversation decides the text, not `isGroup` alone. */
describe('composerPlaceholderKey', () => {
	const session = (conversationType: string, isGroup = false) => ({
		isGroup,
		item: { conversationType }
	});

	it('names the circle in a circle session without a group chat', () => {
		expect(
			composerPlaceholderKey({
				activeSession: session('SELF_HELP'),
				isAsker: false,
				isConsultant: true
			})
		).toBe(`${KEY}.circle`);
	});

	it('names the circle in a circle group chat', () => {
		expect(
			composerPlaceholderKey({
				activeSession: session('SELF_HELP', true),
				isAsker: false,
				isConsultant: true
			})
		).toBe(`${KEY}.circle`);
	});

	it('names colleagues in an internal conversation', () => {
		for (const isGroup of [false, true]) {
			expect(
				composerPlaceholderKey({
					activeSession: session('INTERNAL_GROUP', isGroup),
					isAsker: false,
					isConsultant: true
				})
			).toBe(`${KEY}.internal`);
		}
	});

	it('keeps the neutral group text for a group of unknown kind', () => {
		expect(
			composerPlaceholderKey({
				activeSession: session('SOMETHING_NEW', true),
				isAsker: false,
				isConsultant: true
			})
		).toBe(`${KEY}.groupChat`);
	});

	it('keeps the client text for a counsellor in a 1:1 conversation', () => {
		expect(
			composerPlaceholderKey({
				activeSession: session('AGENCY_COUNSELLING'),
				isAsker: false,
				isConsultant: true
			})
		).toBe(`${KEY}.consultant`);
	});

	it('keeps the asker text for the asker in a 1:1 conversation', () => {
		expect(
			composerPlaceholderKey({
				activeSession: session('AGENCY_COUNSELLING'),
				isAsker: true,
				isConsultant: false
			})
		).toBe(`${KEY}.asker`);
	});

	it('has the new texts in every locale', () => {
		for (const locale of [en, de, fr, ru, ti, tr]) {
			const texts = locale.enquiry.write.input.placeholder as Record<
				string,
				string
			>;
			expect(texts.circle).toBeTruthy();
			expect(texts.internal).toBeTruthy();
		}
		expect(en.enquiry.write.input.placeholder.circle).not.toMatch(
			/client/i
		);
		expect(en.enquiry.write.input.placeholder.internal).not.toMatch(
			/client/i
		);
	});
});
