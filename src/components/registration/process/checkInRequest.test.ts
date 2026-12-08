import { describe, expect, it } from 'vite-plus/test';
import { OTHER_OPTION } from '../../journey/journeyModel';
import {
	agencyMatchRequest,
	checkInPayload,
	checkInRequestFields
} from './checkInRequest';
import { addon, core, question, questionStep } from './checkInFixtures';
import { shownSteps } from './stepConditions';

const NONE = { counsellor: false, statistics: false };
const STATS = { counsellor: false, statistics: true };

const reason = questionStep('reason', [
	question('who'),
	question('why', { type: 'multi', use: STATS }),
	question('match', { use: NONE }),
	question('free', { type: 'text' }),
	question('hint', { type: 'hint' })
]);

const draft = {
	mainTopicId: 3,
	topicIds: [7, 3],
	age: '52',
	gender: 'female',
	counsellingLanguage: 'tr',
	zipcode: '12345',
	postcodeTyped: true,
	processAnswers: {
		reason: {
			questions: {
				who: { choices: [OTHER_OPTION], text: ' Nachbarin ' },
				why: { choices: ['why-a', 'why-b'] },
				match: { choices: ['match-a'] },
				free: { text: 'Freitext' }
			},
			ratings: {}
		},
		hidden: {
			questions: { h: { choices: ['h-a'] } },
			ratings: {}
		}
	}
};

describe('checkInRequestFields', () => {
	it('sends only answers of shown steps for the counsellor or the statistics', () => {
		const fields = checkInRequestFields(
			'j-1',
			[core('t', 'topic'), reason],
			draft
		);
		expect(fields.processJourneyId).toBe('j-1');
		expect(fields.processAnswers).toEqual({
			reason: {
				questions: {
					who: { choices: [OTHER_OPTION], text: 'Nachbarin' },
					why: { choices: ['why-a', 'why-b'] },
					free: { text: 'Freitext' }
				}
			}
		});
	});

	it('fills the session fields from add-ons by their use', () => {
		const fields = checkInRequestFields(
			'j-1',
			[
				addon('age', 'age'),
				addon('gender', 'gender', { use: STATS }),
				addon('topics', 'topics'),
				addon('lang', 'language', { use: NONE }),
				core('p', 'postcode')
			],
			draft
		);
		expect(fields).toMatchObject({
			age: '52',
			ageInYears: true,
			userGender: 'female',
			topicIds: [3, 7],
			postcode: '12345'
		});
		expect(fields.processAnswers).toEqual({});
	});

	it('leaves out what only matched a centre or was not shown', () => {
		const fields = checkInRequestFields(
			'j-1',
			[
				addon('age', 'age', { use: NONE }),
				addon('topics', 'topics', { use: NONE }),
				addon('lang', 'language'),
				core('p', 'postcode', { use: NONE })
			],
			draft
		);
		expect(fields.age).toBeUndefined();
		expect(fields.ageInYears).toBeUndefined();
		expect(fields.userGender).toBeUndefined();
		expect(fields.postcode).toBeUndefined();
		expect(fields.topicIds).toEqual([3]);
		expect(fields.processAnswers).toEqual({ lang: { language: 'tr' } });
	});
});

describe('agencyMatchRequest', () => {
	it('carries every choice and the postcode of the steps before, never free text', () => {
		expect(
			agencyMatchRequest(
				[addon('topics', 'topics'), core('p', 'postcode'), reason],
				draft
			)
		).toEqual({
			topicId: 3,
			postcode: '12345',
			answers: {
				why: ['why-a', 'why-b'],
				match: ['match-a']
			},
			questionVersions: { why: 1, match: 1 },
			topicIds: [3, 7]
		});
	});

	it('sends the current version of every question whose choices it sends', () => {
		const versioned = questionStep('reason', [
			question('who', { version: 4 }),
			question('why', { type: 'multi', version: 2 }),
			question('match', { version: 3 })
		]);
		const answered = {
			...draft,
			processAnswers: {
				reason: {
					questions: {
						who: { choices: [OTHER_OPTION], text: 'x' },
						why: { choices: ['why-a'] }
					},
					ratings: {}
				}
			}
		};
		expect(
			agencyMatchRequest([versioned], answered).questionVersions
		).toEqual({ why: 2 });
	});

	it("never sends a centre's postcode as the person's", () => {
		const centrePostcode = { ...draft, postcodeTyped: false };
		expect(
			agencyMatchRequest([core('p', 'postcode')], centrePostcode).postcode
		).toBeUndefined();
		expect(
			checkInRequestFields('j-1', [core('p', 'postcode')], centrePostcode)
				.postcode
		).toBeUndefined();
	});

	it('asks without a postcode when no postcode step came before', () => {
		const request = agencyMatchRequest([reason], draft);
		expect(request.postcode).toBeUndefined();
		expect(request.topicIds).toEqual([3]);
	});
});

describe('checkInPayload', () => {
	const journey = (departure: Parameters<typeof checkInPayload>[1]) => ({
		id: 'j-1',
		phases: { departure: [...departure] }
	});

	it('overrides the draft age and state only where the check-in asks them', () => {
		const ageForStats = addon('age', 'age', { use: NONE });
		const payload = checkInPayload(
			journey([ageForStats]),
			[ageForStats],
			draft,
			{ aid: 12 }
		);
		expect(payload).toHaveProperty('age', undefined);
		expect(payload).not.toHaveProperty('state');
		expect(payload).toHaveProperty('zipcode', undefined);
		expect(payload.entry).toEqual({ aid: 12 });
	});

	it('carries every choice of the shown steps for the centre check, whatever its use', () => {
		const payload = checkInPayload(
			journey([reason]),
			[reason],
			draft,
			null
		);
		expect(payload.matchAnswers).toEqual({
			why: ['why-a', 'why-b'],
			match: ['match-a']
		});
		expect(payload.processAnswers.reason).not.toHaveProperty(
			'questions.match'
		);
	});

	it('sends nothing of a step an earlier answer hid again', () => {
		const relative = questionStep(
			'relative',
			[question('rel', { use: STATS })],
			{
				match: 'all',
				rules: [
					{
						kind: 'answer',
						stepId: 'reason',
						questionId: 'who',
						optionIds: ['who-b']
					}
				]
			}
		);
		const steps = [reason, relative];
		const switched = {
			...draft,
			processAnswers: {
				reason: {
					questions: { who: { choices: ['who-a'] } },
					ratings: {}
				},
				relative: {
					questions: { rel: { choices: ['rel-a'] } },
					ratings: {}
				}
			}
		};
		const payload = checkInPayload(
			journey(steps),
			shownSteps(
				steps.map((journeyStep) => ({ journeyStep })),
				switched
			).map(({ journeyStep }) => journeyStep),
			switched,
			null
		);
		expect(payload.processAnswers).not.toHaveProperty('relative');
		expect(payload.matchAnswers).toEqual({ who: ['who-a'] });
	});

	it('sends and matches nothing of a question an earlier answer hid', () => {
		const asked = questionStep('asked', [
			question('who'),
			question('relation', {
				use: STATS,
				when: {
					match: 'all',
					rules: [
						{
							kind: 'answer',
							stepId: 'asked',
							questionId: 'who',
							optionIds: ['who-b']
						}
					]
				}
			})
		]);
		const hiding = {
			...draft,
			processAnswers: {
				asked: {
					questions: {
						who: { choices: ['who-a'] },
						relation: { choices: ['relation-a'] }
					},
					ratings: {}
				}
			}
		};
		const payload = checkInPayload(journey([asked]), [asked], hiding, null);
		expect(payload.processAnswers).toEqual({
			asked: { questions: { who: { choices: ['who-a'] } } }
		});
		expect(payload.matchAnswers).toEqual({ who: ['who-a'] });
		expect(agencyMatchRequest([asked], hiding).answers).toEqual({
			who: ['who-a']
		});
	});
});

describe('the topics ticked on the topic screen', () => {
	const ticking = { ...draft, multipleTopics: true };

	it('travel as topicIds with the main topic first, without a topics add-on', () => {
		expect(
			checkInRequestFields('j-1', [core('t', 'topic')], ticking).topicIds
		).toEqual([3, 7]);
	});

	it('travel even where the journey keeps no answer of the topics add-on', () => {
		expect(
			checkInRequestFields(
				'j-1',
				[addon('topics', 'topics', { use: NONE })],
				ticking
			).topicIds
		).toEqual([3, 7]);
	});

	it('travel to the centre matching', () => {
		expect(
			agencyMatchRequest([core('t', 'topic')], ticking).topicIds
		).toEqual([3, 7]);
	});

	it('stay home in a single topic registration without the add-on', () => {
		expect(
			checkInRequestFields('j-1', [core('t', 'topic')], draft).topicIds
		).toEqual([3]);
	});
});
