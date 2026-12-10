// @vitest-environment oriso-jsdom
import * as React from 'react';
import { cleanup, render, screen } from '@testing-library/react';
import {
	afterEach,
	beforeEach,
	describe,
	expect,
	it,
	vi
} from 'vite-plus/test';
import type { JourneyHandover } from '../../journey/journeyModel';
import {
	liveChatArtwork,
	processArtwork,
	whyLocalArtwork
} from '../../../resources/img/registration-md3/registrationArtwork';

vi.mock('react-i18next', () => ({
	useTranslation: () => ({ t: (key: string) => key })
}));

const {
	HANDOVER_ARTWORK,
	forgetJourneyHandover,
	journeyHandoverCopy,
	readJourneyHandover,
	rememberJourneyHandover
} = await import('./journeyHandover');
const { HandoverCarousel } = await import('./HandoverCarousel');

const handover: JourneyHandover = {
	headline: { de: 'Danke!', en: 'Thank you!' },
	subline: { de: '' },
	cards: [
		{
			id: 'first',
			title: { de: 'Erst', en: 'First' },
			text: { de: 'Erster Text' },
			artwork: 'liveChat.wait'
		},
		{ id: 'plain', title: { de: 'Ohne Bild' }, text: {} }
	]
};

beforeEach(() => sessionStorage.clear());
afterEach(cleanup);

describe('journeyHandoverCopy', () => {
	it('words the screen in the reader language, falling back like other journey texts', () => {
		const copy = journeyHandoverCopy(handover, 'en');
		expect(copy?.headline).toBe('Thank you!');
		expect(copy?.steps).toEqual([
			{
				key: 'first',
				title: 'First',
				text: 'Erster Text',
				artwork: liveChatArtwork.wait
			},
			{ key: 'plain', title: 'Ohne Bild', text: '', artwork: undefined }
		]);
	});

	it("keeps the platform's words where the journey sets none", () => {
		const copy = journeyHandoverCopy(handover, 'de');
		expect(copy).not.toHaveProperty('subline');
		expect(copy).not.toHaveProperty('cta');
		expect(journeyHandoverCopy({ cards: [] }, 'de')).toBeUndefined();
		expect(journeyHandoverCopy(undefined, 'de')).toBeUndefined();
	});

	it('knows every motif of the catalogue by its key', () => {
		expect(Object.keys(HANDOVER_ARTWORK).sort()).toEqual(
			[
				'process.counsellor',
				'process.reply',
				'liveChat.wait',
				'liveChat.consent',
				'liveChat.anonymous',
				'selfHelp.format',
				'selfHelp.alias',
				'selfHelp.dates',
				'whyLocal.localHelp',
				'whyLocal.stateLaw',
				'whyLocal.anonymous',
				'whyLocal.inPerson'
			].sort()
		);
		expect(HANDOVER_ARTWORK['process.reply']).toBe(processArtwork.reply);
		expect(HANDOVER_ARTWORK['whyLocal.inPerson']).toBe(
			whyLocalArtwork.inPerson
		);
	});

	it('shows the writing motif with German lettering only in German', () => {
		const writing: JourneyHandover = {
			cards: [
				{ id: 'write', title: {}, text: {}, artwork: 'process.write' }
			]
		};
		const motifIn = (language: string) =>
			journeyHandoverCopy(writing, language)?.steps?.[0]?.artwork;
		expect(motifIn('de')).toBe(processArtwork.writeGerman);
		expect(motifIn('de@informal')).toBe(processArtwork.writeGerman);
		expect(motifIn('en')).toBe(processArtwork.writeNeutral);
		expect(motifIn('tr')).toBe(processArtwork.writeNeutral);
	});
});

describe('the journey handover across the document load', () => {
	it('is read back as stored, and forgotten once the person is in', () => {
		rememberJourneyHandover(handover);
		expect(readJourneyHandover()).toEqual(handover);
		forgetJourneyHandover();
		expect(readJourneyHandover()).toBeNull();
	});

	it('stores nothing without a handover and ignores what is not one', () => {
		rememberJourneyHandover(undefined);
		expect(readJourneyHandover()).toBeNull();
		sessionStorage.setItem('handover-journey', 'not json');
		expect(readJourneyHandover()).toBeNull();
		sessionStorage.setItem('handover-journey', '[1]');
		expect(readJourneyHandover()).toBeNull();
	});
});

describe('journey cards in the carousel', () => {
	it('shows their own words and leaves out a missing picture', () => {
		const { container } = render(
			<HandoverCarousel
				steps={journeyHandoverCopy(handover, 'de')?.steps}
			/>
		);
		expect(screen.getByText('Erst')).toBeDefined();
		expect(screen.getByText('Erster Text')).toBeDefined();
		expect(screen.getByText('Ohne Bild')).toBeDefined();
		expect(
			container.querySelectorAll('[data-cy="handover-card-first"] img')
		).toHaveLength(1);
		expect(
			container.querySelectorAll('[data-cy="handover-card-plain"] img')
		).toHaveLength(0);
	});

	it('shows an uploaded picture in the motif box, decorative and lazy after the first card', () => {
		const imageId = '3f2b9c1e-8d4a-4b7e-9f10-2a6c5d7e8b90';
		const { container } = render(
			<HandoverCarousel
				steps={
					journeyHandoverCopy(
						{
							cards: [
								{
									id: 'own',
									title: { de: 'Eigenes Bild' },
									text: {},
									image: imageId
								},
								{
									id: 'later',
									title: { de: 'Später' },
									text: {},
									image: imageId
								}
							]
						},
						'de'
					)?.steps
				}
			/>
		);
		const picture = (key: string) =>
			container.querySelector<HTMLImageElement>(
				`[data-cy="handover-card-${key}"] img`
			);
		expect(picture('own')?.getAttribute('src')).toMatch(
			new RegExp(`/service/users/journeys/images/${imageId}$`)
		);
		expect(picture('own')?.getAttribute('alt')).toBe('');
		expect(picture('own')?.getAttribute('loading')).toBe('eager');
		expect(getComputedStyle(picture('own')!).objectFit).toBe('cover');
		expect(picture('later')?.getAttribute('loading')).toBe('lazy');
	});

	it('prefers the uploaded picture should a card carry a motif as well', () => {
		const steps = journeyHandoverCopy(
			{
				cards: [
					{
						id: 'both',
						title: {},
						text: {},
						artwork: 'liveChat.wait',
						image: 'a1b2c3d4-0000-4000-8000-000000000000'
					}
				]
			},
			'de'
		)?.steps;
		expect(steps?.[0]?.artwork).toBeUndefined();
		expect(steps?.[0]?.image).toMatch(
			/\/service\/users\/journeys\/images\/a1b2c3d4-0000-4000-8000-000000000000$/
		);
	});
});
