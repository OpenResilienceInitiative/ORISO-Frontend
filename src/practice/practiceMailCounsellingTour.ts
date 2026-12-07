import { consultantMailCounsellingTour } from '../components/productTour/tourDefinitions';
import type { TourDefinition } from '../components/productTour/types';
import {
	PRACTICE_ENQUIRIES_ROUTE,
	practiceEnquirySessionRoute
} from './practiceRoutes';
import { PRACTICE_TOUR_EVENTS } from './practiceTourEvents';
import { PRACTICE_MAIL_COUNSELLING_TOUR_ID } from './practiceTourIds';

const mail = (step: 'open' | 'accept' | 'reply') => ({
	titleKey: `tour.mailCounselling.practice.${step}.title`,
	contentKey: `tour.mailCounselling.practice.${step}.intro`
});

/** The existing Help card opens a real session view with simulated data. */
export const practiceMailCounsellingTour: TourDefinition = {
	...consultantMailCounsellingTour,
	id: PRACTICE_MAIL_COUNSELLING_TOUR_ID,
	dismissible: false,
	requiredTargetPolicy: 'stop',
	steps: [
		{
			id: 'open',
			route: PRACTICE_ENQUIRIES_ROUTE,
			target: 'enquiry-list-item',
			placement: 'right',
			advanceOn: { type: 'route', path: practiceEnquirySessionRoute() },
			skipTo: 'result',
			...mail('open')
		},
		{
			id: 'accept',
			target: 'enquiry-accept-button',
			placement: 'top',
			advanceOn: {
				type: 'route',
				path: '/sessions/consultant/sessionView/:rid/:id'
			},
			skipTo: 'result',
			...mail('accept')
		},
		{
			id: 'reply',
			target: 'session-composer',
			placement: 'top',
			advanceOn: {
				type: 'event',
				name: PRACTICE_TOUR_EVENTS.messageSent
			},
			skipTo: 'result',
			// The enquiry has been accepted and cannot be accepted again.
			hideBack: true,
			...mail('reply')
		},
		{
			id: 'result',
			// Keep the conversation visible. The navigation item also exists
			// when the learner skips before accepting the enquiry.
			target: 'nav-sessions',
			placement: 'right',
			hideBack: true,
			titleKey: 'navigation.consultant.sessions.nav',
			contentKey: 'tour.mailCounselling.practice.result.intro'
		}
	]
};
