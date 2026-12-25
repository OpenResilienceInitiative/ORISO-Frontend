import { describe, expect, it } from 'vite-plus/test';
import { resolveTourSteps } from '../components/productTour/tourEngine';
import { practiceAcceptedSessionRoute } from './practiceRoutes';
import { practiceCaseHandoverTour } from './practiceTours';

describe('practice case handover', () => {
	it.each([false, true])(
		'starts with the real case handover action even when supervision is %s',
		(supervisionEnabled) => {
			const steps = resolveTourSteps(practiceCaseHandoverTour, {
				flags: {
					featureSupervisionEnabled: supervisionEnabled,
					featureSupervisionOneOnOneChatsEnabled: supervisionEnabled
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
			expect(steps[1]).toMatchObject({
				target: 'case-handover-offer-trigger',
				route: practiceAcceptedSessionRoute(),
				skipTo: 'search'
			});
		}
	);
});
