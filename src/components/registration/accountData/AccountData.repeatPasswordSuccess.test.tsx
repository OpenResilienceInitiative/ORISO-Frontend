// @vitest-environment oriso-jsdom
/**
 * W6 (Dev flow test, 1 Dec 2026): "Your password is identical." is good news,
 * but it showed in the tenant primary (Caritas red) with a red frame and read
 * as an error. The matching state uses the semantic success role instead.
 */
import { describe, expect, it } from 'vite-plus/test';
import {
	orisoInputColors,
	orisoSuccessFieldSx
} from '../../form/orisoInputDesign';

const flatten = (value: unknown): string => JSON.stringify(value);

describe('repeat-password success feedback (W6)', () => {
	it('has a success role that reads the scheme-aware success token', () => {
		expect(orisoInputColors.success).toContain('--m3-success');
	});

	it('colours helper text and frame in the success role, never primary or error', () => {
		const sx = flatten(orisoSuccessFieldSx);
		expect(sx).toContain('--m3-success');
		expect(sx).toContain('Mui-focused fieldset');
		expect(sx).toContain('MuiFormHelperText-root');
		expect(sx).not.toContain('--m3-primary');
		expect(sx).not.toContain('--oriso-primary-text');
		expect(sx).not.toContain('--m3-error');
	});
});
