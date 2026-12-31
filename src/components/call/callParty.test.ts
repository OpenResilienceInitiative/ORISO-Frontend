import { describe, expect, it } from 'vitest';
import type { ListItemInterface } from '../../globalState/interfaces';
import { callerNameOf, callPartyOf, counterpartOf } from './callParty';

const conversation = {
	session: {
		id: 344,
		matrixRoomId: '!chat:example',
		askerMatrixUserId: '@dragonfly_kendall_4108:example',
		consultantMatrixUserId: '@bart_getme_2fa:example'
	},
	consultant: {
		consultantId: 'c-1',
		username: 'bart_getme_2fa',
		displayName: 'Bart Simpson',
		firstName: 'Bartholomew',
		lastName: 'Legal',
		absent: false,
		absenceMessage: ''
	},
	user: { username: 'dragonfly_kendall_4108', sessionData: {} }
} as unknown as ListItemInterface;

// #780: the incoming-call popup said "G" and "Someone is calling…".
describe('callPartyOf', () => {
	it('keeps the caller and dock label when all counsellor name fields are withheld', () => {
		const withheld = {
			...conversation,
			consultant: {
				...conversation.consultant,
				displayName: null,
				username: null,
				firstName: null,
				lastName: null
			}
		} as unknown as ListItemInterface;
		const label = 'Ihre Beratungsperson';
		const caller = callPartyOf(withheld, '@bart_getme_2fa:example', label);
		expect(caller?.name).toBe(label);
		expect(caller?.avatar.displayName).toBe(label);
		expect(
			counterpartOf(withheld, '@dragonfly_kendall_4108:example', label)
				?.name
		).toBe(label);
	});

	it('names a calling counsellor by the public display name, never the login or the legal name', () => {
		const caller = callPartyOf(conversation, '@bart_getme_2fa:example');

		expect(caller?.name).toBe('Bart Simpson');
		expect(caller?.avatar).toMatchObject({
			userId: '@bart_getme_2fa:example',
			avatarDisplayName: 'Bart Simpson',
			choice: { kind: 'initials' }
		});
	});

	it('names a calling advice seeker by the User-ID the chat header shows', () => {
		const caller = callPartyOf(
			conversation,
			'@dragonfly_kendall_4108:example'
		);

		expect(caller?.name).toBe('dragonfly_kendall_4108');
		expect(caller?.avatar.userId).toBe('@dragonfly_kendall_4108:example');
	});

	it('calls a counsellor without a public name by the neutral label, never the login', () => {
		for (const displayName of ['', 'bart_getme_2fa']) {
			const unnamed = {
				...conversation,
				consultant: { ...conversation.consultant, displayName }
			} as ListItemInterface;
			const caller = callPartyOf(
				unnamed,
				'@bart_getme_2fa:example',
				'Your counsellor'
			);

			expect(caller?.name).toBe('Your counsellor');
			expect(caller?.avatar.displayName).toBe('Your counsellor');
			expect(caller?.avatar.avatarDisplayName).toBeUndefined();
			expect(callPartyOf(unnamed, '@bart_getme_2fa:example')).toBeNull();
		}
	});

	it('names nobody who is not a party of the conversation', () => {
		expect(callPartyOf(conversation, '@colleague:example')).toBeNull();
		expect(callPartyOf(conversation, undefined)).toBeNull();
		expect(callPartyOf(undefined, '@bart_getme_2fa:example')).toBeNull();
	});
});

// FE#1904: the minimized dock names whom the running call is with.
describe('counterpartOf', () => {
	it('is the advice seeker for the counsellor, and the counsellor for the advice seeker', () => {
		expect(
			counterpartOf(conversation, '@bart_getme_2fa:example')?.name
		).toBe('dragonfly_kendall_4108');
		expect(
			counterpartOf(conversation, '@dragonfly_kendall_4108:example')?.name
		).toBe('Bart Simpson');
	});

	it('is nobody without a session or an own id', () => {
		expect(counterpartOf(null, '@bart_getme_2fa:example')).toBeNull();
		expect(counterpartOf(conversation, undefined)).toBeNull();
	});
});

// The ringing card said "Jemand ruft an…" for a supervisor or group member.
describe('callerNameOf', () => {
	const id = '@blinky_fish:example';

	it('names the caller by the display name the room knows', () => {
		expect(
			callerNameOf({ userId: id, rawDisplayName: 'Blinky Fish' }, id)
		).toBe('Blinky Fish');
	});

	it('is empty when Matrix only falls back to the user id', () => {
		expect(callerNameOf({ userId: id, rawDisplayName: id }, id)).toBe('');
		expect(callerNameOf({ userId: id }, id)).toBe('');
	});

	it('is empty without a member or a caller', () => {
		expect(callerNameOf(null, id)).toBe('');
		expect(
			callerNameOf(
				{ userId: id, rawDisplayName: 'Blinky Fish' },
				undefined
			)
		).toBe('');
	});

	it('never shows a login the profile holds instead of a name', () => {
		for (const rawDisplayName of [
			'herb.powell_at_trail.ist',
			'herb@example.org'
		]) {
			expect(callerNameOf({ userId: id, rawDisplayName }, id)).toBe('');
		}
	});

	it('never shows a login that stays encoded', () => {
		expect(
			callerNameOf(
				{ userId: id, rawDisplayName: 'enc.not-decodable' },
				id
			)
		).toBe('');
	});
});
