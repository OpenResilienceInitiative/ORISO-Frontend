import { describe, expect, it } from 'vite-plus/test';
import sessionMenuSource from './SessionMenu.tsx?raw';

/**
 * Frank, 2 Dec 2026: every icon in the chat-room ⋮ menu uses the 400
 * (regular) outline weight. A thin 200 icon stands out next to the others
 * ("Beratung übergeben", "Ratsuchendenprofil" and "Archivieren" did).
 */
describe('chat-room menu icons: one stroke weight', () => {
	const iconImports = [
		...sessionMenuSource.matchAll(/from '([^']*\/icons\/[^']+\.svg)'/g)
	].map(([, path]) => path);

	it('imports icons at all (guard against a broken pattern)', () => {
		expect(iconImports.length).toBeGreaterThan(10);
	});

	it('imports no 200-weight (thin) icon', () => {
		expect(iconImports.filter((path) => /_200[_.]/.test(path))).toEqual([]);
	});

	it('uses the 400 variants for handover, asker profile and archive', () => {
		expect(iconImports).toContain(
			'../../resources/img/icons/case_handover_400_24px.svg'
		);
		expect(iconImports).toContain(
			'../../resources/img/icons/profil_outline_400_24px.svg'
		);
		expect(iconImports).toContain(
			'../../resources/img/icons/inbox_outline_400_24px.svg'
		);
	});
});
