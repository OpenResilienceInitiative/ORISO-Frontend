/**
 * #2833: the desktop footer chips painted a literal white container with
 * the MUI theme's (dark-scheme: light) text colour, ≈ 1.3 : 1. The chip roles
 * must be scheme tokens and reach WCAG AA in every scheme × contrast level.
 */
import { describe, expect, it } from 'vite-plus/test';
import {
	ContrastLevel,
	computeOrisoPalette
} from '../../../utils/theme/orisoScheme';
import { wcagContrast } from '../../../utils/theme/wcagContrast';
import { registrationSelectionChipColors } from './RegistrationSelectionChips';

const tokenName = (value: string) => {
	const match = value.match(/^var\((--[\w-]+)\s*,/);
	if (!match) throw new Error(`not a scheme token: ${value}`);
	return match[1];
};

const schemes = ['light', 'dark'] as const;
const contrasts: ContrastLevel[] = ['standard', 'medium', 'high'];

describe('registration selection chip colours', () => {
	it('uses scheme tokens only, never a literal colour', () => {
		Object.values(registrationSelectionChipColors).forEach((value) =>
			expect(() => tokenName(value)).not.toThrow()
		);
	});

	describe.each(schemes)('%s scheme', (scheme) => {
		it.each(contrasts)('meets AA at %s contrast', (contrast) => {
			const { tokens } = computeOrisoPalette(
				{ primary: '#a5000a' },
				scheme,
				contrast
			);
			const resolve = (value: string) => {
				const colour = tokens[tokenName(value)];
				expect(colour, tokenName(value)).toBeTruthy();
				return colour;
			};
			const container = resolve(
				registrationSelectionChipColors.container
			);

			expect(
				wcagContrast(
					resolve(registrationSelectionChipColors.label),
					container
				)
			).toBeGreaterThanOrEqual(4.5);
			// × and pin are the interactive / meaningful graphics: 3 : 1.
			expect(
				wcagContrast(
					resolve(registrationSelectionChipColors.icon),
					container
				)
			).toBeGreaterThanOrEqual(3);
		});
	});
});
