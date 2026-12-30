// @vitest-environment oriso-jsdom
import { describe, expect, it } from 'vite-plus/test';
import { isPublishableCounsellorName } from '../session/assignedConsultantLabel';
import { buildPreviewParticipants } from './previewParticipants';

const SEEKER = '@sideshow.bob_at_trail.ist:dev.oriso.org';
const OWNER = '@jacqueline.bouvier_at_trail.ist:dev.oriso.org';
const PREVIOUS = '@mona.simpson_at_trail.ist:dev.oriso.org';
const COLLEAGUE = '@herb:dev.oriso.org';
const SYSTEM = '@system:dev.oriso.org';

const message = (_id: string, userId: string, displayName: string) => ({
	_id,
	userId,
	displayName
});

const messages = [
	message('m1', PREVIOUS, 'mona.simpson_at_trail.ist'),
	message('m2', OWNER, 'jacqueline.bouvier_at_trail.ist'),
	message('m3', SEEKER, 'sideshow.bob_at_trail.ist'),
	message('m4', SYSTEM, 'System'),
	message('m5', OWNER, 'jacqueline.bouvier_at_trail.ist')
];
const activity = new Map([
	['m1', 10],
	['m2', 20],
	['m3', 30],
	['m5', 50]
]);
const isSystemUser = (userId: string) => userId === SYSTEM;

const seeker = {
	ownIds: [SEEKER],
	askerMatrixUserId: SEEKER,
	ownerMatrixUserId: OWNER,
	ownerLabel: 'Ihre Beratungsperson',
	neutralLabel: 'Beratungsperson',
	isPublishableName: isPublishableCounsellorName
};

const labelsOf = (participants: { displayName: string }[]) =>
	participants.map((participant) => participant.displayName);

describe('buildPreviewParticipants (#2934: notification preview pane)', () => {
	it('a counsellor still sees every author under their own name', () => {
		const participants = buildPreviewParticipants(messages, activity, {
			isSystemUser
		});

		expect(labelsOf(participants)).toEqual([
			'mona.simpson_at_trail.ist',
			'jacqueline.bouvier_at_trail.ist',
			'sideshow.bob_at_trail.ist'
		]);
		// Newest activity per author wins.
		expect(
			participants.find((participant) => participant.userId === OWNER)
				?.lastActivity
		).toBe(50);
	});

	it('the advice seeker never reads a counsellor login in labels or tooltips', () => {
		const participants = buildPreviewParticipants(messages, activity, {
			isSystemUser,
			seeker
		});

		const counsellorLabels = JSON.stringify(
			labelsOf(participants.filter((participant) => !participant.isAsker))
		);
		expect(counsellorLabels).not.toMatch(/jacqueline|mona|_at_/i);
		expect(
			participants.find((participant) => participant.userId === OWNER)
		).toMatchObject({
			displayName: 'Ihre Beratungsperson',
			isCounsellor: true
		});
		expect(
			participants.find((participant) => participant.userId === PREVIOUS)
		).toMatchObject({ displayName: 'Beratungsperson', isCounsellor: true });
	});

	it('the advice seeker keeps their own name on their own screen', () => {
		const participants = buildPreviewParticipants(messages, activity, {
			isSystemUser,
			seeker
		});

		expect(
			participants.find((participant) => participant.userId === SEEKER)
		).toMatchObject({
			displayName: 'sideshow.bob_at_trail.ist',
			isAsker: true
		});
	});

	it('a colleague with a real public name keeps it for the advice seeker', () => {
		const participants = buildPreviewParticipants(
			[message('c1', COLLEAGUE, 'Herb aus der Schuldnerberatung')],
			new Map(),
			{ isSystemUser, seeker }
		);

		expect(labelsOf(participants)).toEqual([
			'Herb aus der Schuldnerberatung'
		]);
	});

	it('a Matrix name that equals the login is not a public name', () => {
		const participants = buildPreviewParticipants(
			[message('c2', COLLEAGUE, 'herb')],
			new Map(),
			{ isSystemUser, seeker }
		);

		expect(labelsOf(participants)).toEqual(['Beratungsperson']);
	});

	it('an author without a display name never falls back to the Matrix ID', () => {
		const participants = buildPreviewParticipants(
			[message('c3', COLLEAGUE, '')],
			new Map(),
			{ isSystemUser, seeker }
		);

		expect(labelsOf(participants)).toEqual(['Beratungsperson']);
	});
	it('rejects a Matrix-disambiguated name that carries the login', () => {
		const participants = buildPreviewParticipants(
			[
				message(
					'c4',
					COLLEAGUE,
					'Anna (@anna.mueller_at_caritas.de:dev.oriso.org)'
				)
			],
			new Map(),
			{ isSystemUser, seeker }
		);

		expect(labelsOf(participants)).toEqual(['Beratungsperson']);
	});

	it('without the owner id, a 1:1 names every staff author like the owner (as the bubbles do)', () => {
		const participants = buildPreviewParticipants(messages, activity, {
			isSystemUser,
			seeker: {
				...seeker,
				ownerMatrixUserId: undefined,
				ownerAvatar: { avatarKind: 'ICON', avatarId: 'magpie' }
			}
		});

		expect(
			participants.find((participant) => participant.userId === OWNER)
		).toMatchObject({
			displayName: 'Ihre Beratungsperson',
			avatarKind: 'ICON',
			avatarId: 'magpie'
		});
		expect(
			participants.find((participant) => participant.userId === PREVIOUS)
				?.displayName
		).toBe('Ihre Beratungsperson');
	});

	it('in a group chat only moderators are staff; other advice seekers keep their name', () => {
		const otter = '@quiet_otter_6824:dev.oriso.org';
		const participants = buildPreviewParticipants(
			[
				message('g1', otter, 'quiet_otter_6824'),
				message('g2', OWNER, 'jacqueline.bouvier_at_trail.ist')
			],
			new Map(),
			{
				isSystemUser,
				seeker: {
					...seeker,
					isGroup: true,
					moderatorIds: [OWNER],
					ownerMatrixUserId: undefined
				}
			}
		);

		expect(
			participants.find((participant) => participant.userId === otter)
		).toEqual(expect.objectContaining({ displayName: 'quiet_otter_6824' }));
		expect(
			participants.find((participant) => participant.userId === otter)
				?.isCounsellor
		).toBeUndefined();
		expect(
			participants.find((participant) => participant.userId === OWNER)
		).toMatchObject({ displayName: 'Beratungsperson', isCounsellor: true });
	});
});
