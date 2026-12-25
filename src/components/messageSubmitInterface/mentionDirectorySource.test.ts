import { describe, expect, it } from 'vite-plus/test';
import { Modality } from '../session/getModality';
import { mentionDirectorySource, mentionScope } from './mentionDirectorySource';

describe('mentionDirectorySource', () => {
	it('names an internal colleague chat from its room, not from a centre (FE#1211)', () => {
		expect(
			mentionDirectorySource({
				isAskerOnly: false,
				modality: Modality.INTERNAL_GROUP,
				agencyId: ''
			})
		).toBe('room');
	});

	it('keeps the agency list for a counselling conversation', () => {
		expect(
			mentionDirectorySource({
				isAskerOnly: false,
				modality: Modality.AGENCY_COUNSELLING,
				agencyId: '12'
			})
		).toBe('agency');
	});

	it('still reports a counselling conversation without a centre as missing', () => {
		expect(
			mentionDirectorySource({
				isAskerOnly: false,
				modality: Modality.AGENCY_COUNSELLING,
				agencyId: ''
			})
		).toBe('missing');
	});

	it('offers no list to advice seekers or in anonymous live chats', () => {
		expect(
			mentionDirectorySource({
				isAskerOnly: true,
				modality: Modality.INTERNAL_GROUP,
				agencyId: ''
			})
		).toBe('none');
		expect(
			mentionDirectorySource({
				isAskerOnly: false,
				modality: Modality.LIVE_CHAT,
				agencyId: '12'
			})
		).toBe('none');
	});
});

describe('mentionScope', () => {
	const counsellor = { isAskerOnly: false, isSideRoom: false };

	it('limits a 1:1 counselling chat and its threads to the advice seeker', () => {
		expect(
			mentionScope({
				...counsellor,
				modality: Modality.AGENCY_COUNSELLING
			})
		).toBe('counterpart');
	});

	it('limits a Gesprächskreis to the people already in it', () => {
		expect(
			mentionScope({ ...counsellor, modality: Modality.SELF_HELP })
		).toBe('participants');
	});

	it('keeps colleagues where no advice seeker reads along', () => {
		expect(
			mentionScope({ ...counsellor, modality: Modality.INTERNAL_GROUP })
		).toBe('colleagues');
		// Supervision and team discussion side rooms of a counselling session.
		expect(
			mentionScope({
				...counsellor,
				modality: Modality.AGENCY_COUNSELLING,
				isSideRoom: true
			})
		).toBe('colleagues');
	});

	it('offers advice seekers nobody, not even in a Gesprächskreis', () => {
		[Modality.SELF_HELP, Modality.AGENCY_COUNSELLING].forEach((modality) =>
			expect(
				mentionScope({ isAskerOnly: true, isSideRoom: false, modality })
			).toBe('none')
		);
	});

	it('offers nobody in an anonymous live chat', () => {
		expect(
			mentionScope({ ...counsellor, modality: Modality.LIVE_CHAT })
		).toBe('none');
	});
});
