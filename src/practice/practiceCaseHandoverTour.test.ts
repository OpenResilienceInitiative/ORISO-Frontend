import { describe, expect, it } from 'vite-plus/test';
import { resolveTourSteps } from '../components/productTour/tourEngine';
import { practiceCaseHandoverTour } from './practiceTours';

describe('practice case handover', () => {
	it('keeps the handover steps when one-on-one supervision is disabled', () => {
		const steps = resolveTourSteps(practiceCaseHandoverTour, {
			flags: {
				featureSupervisionEnabled: true,
				featureSupervisionOneOnOneChatsEnabled: false
			}
		});

		expect(steps.map(({ id }) => id)).toEqual([
			'intro',
			'offer',
			'offer-pending',
			'search',
			'request-access',
			'request',
			'status',
			'done'
		]);
	});

	it('includes both supervision steps when one-on-one supervision is enabled', () => {
		const steps = resolveTourSteps(practiceCaseHandoverTour, {
			flags: {
				featureSupervisionEnabled: true,
				featureSupervisionOneOnOneChatsEnabled: true
			}
		});

		expect(steps.slice(1, 4).map(({ id }) => id)).toEqual([
			'add-supervisor',
			'supervisor-reply',
			'offer'
		]);
	});
});
