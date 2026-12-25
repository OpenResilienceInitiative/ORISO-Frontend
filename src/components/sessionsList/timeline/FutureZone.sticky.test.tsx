// @vitest-environment jsdom
import * as React from 'react';
import { describe, expect, it } from 'vitest';
import { render } from '@testing-library/react';
import { FutureZone } from './FutureZone';

/**
 * Frank, 01.12.2026 (A): "Jetzt" is pinned under the filter chips. The pinned
 * block (`.sessionsList__timeline`) slides up by the open future's height,
 * which the zone hands to it as `--tlp-future-shown`.
 */
describe('FutureZone pinned "Jetzt"', () => {
	it('tells its wrapper how far the open future reaches above "Jetzt"', () => {
		const { container } = render(
			<div className="sessionsList__timeline">
				<FutureZone
					entries={[]}
					role="counsellor"
					listHeight={600}
					initialReveal="none"
					fixedNow={new Date('2026-12-01T10:00:00Z')}
				/>
			</div>
		);
		const wrapper = container.querySelector(
			'.sessionsList__timeline'
		) as HTMLElement;
		expect(wrapper.style.getPropertyValue('--tlp-future-shown')).toBe(
			'0px'
		);
	});
});
