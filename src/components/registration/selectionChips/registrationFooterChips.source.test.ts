/**
 * #2833: the footer chips were a second, hand-written copy inside
 * `Registration.tsx` (white container, no label colour) while the tests
 * covered the shared component only. This guard keeps the footer and the
 * mobile header on the one shared, token-based chip component.
 */
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { expect, it } from 'vite-plus/test';

const source = (path: string) => readFileSync(resolve(__dirname, path), 'utf8');

it('Registration renders the footer picks with the shared chip component', () => {
	const registration = source('../Registration.tsx');
	expect(registration).toMatch(
		/<RegistrationSelectionChips\s+placement="footer"/
	);
	expect(registration).not.toMatch(/<Chip\b/);
	expect(registration).not.toMatch(/bgcolor:\s*'#fff'/);
});

it('the mobile header uses the same component', () => {
	expect(source('../registrationHeader/RegistrationHeader.tsx')).toMatch(
		/<RegistrationSelectionChips[\s\S]*?placement="header"/
	);
});
