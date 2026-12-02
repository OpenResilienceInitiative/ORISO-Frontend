// @vitest-environment oriso-jsdom
import { cleanup, render } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vite-plus/test';
import * as React from 'react';
import { AppointmentKindGlyph, MODALITY_ICON } from './AppointmentKindGlyph';

afterEach(cleanup);

describe('AppointmentKindGlyph', () => {
	// Frank, 01.12.2026 *6: "Vor Ort" was a 12×14 glyph painted black, dark
	// and small in dark mode. It is the Material place pin now, sized and
	// coloured (currentColor) like the phone handset next to it.
	it('draws "Vor Ort" as the Material place pin, like the phone handset', () => {
		const { container } = render(
			<AppointmentKindGlyph modality="location" />
		);
		const svg = container.querySelector('svg');
		expect(svg?.getAttribute('data-testid')).toBe('PlaceOutlinedIcon');
		expect(svg?.classList.contains('MuiSvgIcon-root')).toBe(true);
		expect(svg?.getAttribute('aria-hidden')).toBe('true');
		expect(container.innerHTML).not.toMatch(/fill="black"/);
	});

	it('every surface that shows the on-site kind uses the same pin', () => {
		const OnSite = MODALITY_ICON.location;
		const { container } = render(<OnSite />);
		expect(
			container.querySelector('[data-testid="PlaceOutlinedIcon"]')
		).not.toBeNull();
	});
});
