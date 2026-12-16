import { beforeEach, describe, expect, it, vi } from 'vite-plus/test';

import {
	animalNameOf,
	CALL_IDENTITY_EVENT_TYPE,
	ownCallIdentity,
	sameCallIdentity
} from './callIdentity';
import {
	forgetPublishedIdentity,
	type IdentityClient,
	publishCallIdentity,
	republishCallIdentity
} from './publishCallIdentity';
import { generateAvatarForUser } from '../../utils/pseudonymGenerator';
import { DEFAULT_COUNSELLOR_AVATAR_COLOURS } from '../../utils/avatarColours';

const SEEKER = '@anon-abc:oriso.test';

describe('what the call is told', () => {
	it('gives an advice seeker their derived animal and palette', () => {
		// The colour is the part that makes somebody recognisable from one
		// screen to the next, so it must be the engine's, not the brand's.
		const derived = generateAvatarForUser(SEEKER);
		expect(
			ownCallIdentity({
				userId: SEEKER,
				userData: {},
				isConsultant: false
			})
		).toEqual({
			kind: 'animal',
			file: derived.file,
			bg: derived.bg,
			ink: derived.iconColor,
			name: animalNameOf(derived.file),
			role: 'asker'
		});
	});

	/*
	 * One name (Frank, 1 Dec 2026): the counsellor saw `wolf_sandy_6095` in
	 * the chat and "Yak" on the call tile. The tile now carries the username
	 * itself, and the animal is the one that name starts with.
	 */
	it('calls an advice seeker by their username, with the animal it names', () => {
		const derived = generateAvatarForUser(SEEKER);
		expect(
			ownCallIdentity({
				userId: SEEKER,
				userData: { userName: 'wolf_sandy_6095' },
				isConsultant: false
			})
		).toEqual({
			kind: 'animal',
			file: 'wolf.svg',
			bg: derived.bg,
			ink: derived.iconColor,
			name: 'wolf_sandy_6095',
			role: 'asker'
		});
	});

	/* Frank, 4 Dec 2026: no placeholder for a legacy guest login either —
	   anon_7 is that person's username, so the tile says anon_7, not the
	   animal drawn from a hash. */
	it('calls a legacy guest by their login, not by an animal name', () => {
		const identity = ownCallIdentity({
			userId: SEEKER,
			userData: { userName: 'anon_7' },
			isConsultant: false
		});
		expect(identity.name).toBe('anon_7');
	});

	it('keeps the username as the name when the seeker picked another animal', () => {
		const identity = ownCallIdentity({
			userId: SEEKER,
			userData: { userName: 'wolf_sandy_6095', avatarId: 'magpie' },
			isConsultant: false
		});
		expect(identity.file).toBe('magpie.svg');
		expect(identity.name).toBe('wolf_sandy_6095');
	});

	it('keeps a seeker on their derived colours when they picked an animal', () => {
		const derived = generateAvatarForUser(SEEKER);
		const identity = ownCallIdentity({
			userId: SEEKER,
			userData: { avatarId: 'magpie' },
			isConsultant: false
		});
		expect(identity.file).toBe('magpie.svg');
		expect(identity.bg).toBe(derived.bg);
	});

	it("puts a counsellor's motif on the default brand pair without a Träger brand", () => {
		expect(
			ownCallIdentity({
				userId: '@berater:oriso.test',
				userData: { avatarKind: 'ICON', avatarId: 'owl' },
				isConsultant: true
			})
		).toEqual({
			kind: 'motif',
			file: 'owl.svg',
			bg: '#a5000a',
			ink: '#ffffff',
			name: 'Beratung',
			role: 'counsellor'
		});
	});

	it('gives a counsellor who never picked their initials, on the same pair', () => {
		expect(
			ownCallIdentity({
				userId: '@berater:oriso.test',
				userData: { displayName: 'Susanne Pfeiffer' },
				isConsultant: true
			})
		).toEqual({
			kind: 'initials',
			bg: '#a5000a',
			ink: '#ffffff',
			initials: 'SP',
			name: 'Susanne Pfeiffer',
			role: 'counsellor'
		});
	});

	it('never hands a counsellor the derived animal palette', () => {
		// The derived palette is reserved for advice seekers; a counsellor on
		// a colour hash instead of the operator's brand is the thing #1046
		// exists to prevent.
		const identity = ownCallIdentity({
			userId: '@berater:oriso.test',
			userData: { avatarId: 'magpie' },
			isConsultant: true
		});
		expect(identity.kind).toBe('motif');
		expect(identity.bg).toBe('#a5000a');
	});

	it("sends a counsellor's avatar pair exactly as given, never re-derived", () => {
		// Frank, 2026-12-01: the Träger's raw brand, final in every mode.
		const identity = ownCallIdentity({
			userId: '@berater:oriso.test',
			userData: {
				avatarKind: 'INITIALS',
				displayName: 'Susanne Pfeiffer'
			},
			isConsultant: true,
			counsellorColours: { bg: '#0057b8', ink: '#ffffff' }
		});
		expect({ bg: identity.bg, ink: identity.ink }).toEqual({
			bg: '#0057b8',
			ink: '#ffffff'
		});
	});

	it('falls back to the default pair when none is given', () => {
		const identity = ownCallIdentity({
			userId: '@berater:oriso.test',
			userData: { avatarKind: 'ICON', avatarId: 'owl' },
			isConsultant: true
		});
		expect({ bg: identity.bg, ink: identity.ink }).toEqual(
			DEFAULT_COUNSELLOR_AVATAR_COLOURS
		);
	});

	it('is stable for the same person', () => {
		const once = ownCallIdentity({
			userId: SEEKER,
			userData: {},
			isConsultant: false
		});
		const twice = ownCallIdentity({
			userId: SEEKER,
			userData: {},
			isConsultant: false
		});
		expect(sameCallIdentity(once, twice)).toBe(true);
	});
});

describe('publishing it', () => {
	const ROOM = '!room:oriso.test';
	const makeClient = (): IdentityClient & {
		sendEvent: ReturnType<typeof vi.fn>;
	} => ({
		getUserId: () => SEEKER,
		sendEvent: vi.fn().mockResolvedValue({ event_id: '$one' })
	});
	/** The production check asks the room; these tests say so directly. */
	const inAnEncryptedRoom = { isEncrypted: (): boolean => true };

	beforeEach(() => forgetPublishedIdentity());

	it('sends the record to the timeline, never to room state', async () => {
		/*
		 * The whole point of the transport.
		 *
		 * Matrix room encryption covers message events. State events are sent
		 * in the clear in an encrypted room exactly as in any other, so an
		 * identity in state is a record the homeserver — and every server it
		 * federates to — can read and keep: on this platform, which advice
		 * seeker chose which animal. A timeline event in a Megolm room is
		 * ciphertext to the server.
		 */
		const client = makeClient();
		await publishCallIdentity(
			client,
			ROOM,
			{ userData: {}, isConsultant: false },
			inAnEncryptedRoom
		);
		expect(client.sendEvent).toHaveBeenCalledTimes(1);
		const call = client.sendEvent.mock.calls[0];
		const [roomId, type, content] = call;
		expect(roomId).toBe(ROOM);
		expect(type).toBe(CALL_IDENTITY_EVENT_TYPE);
		expect(content).toMatchObject({ kind: 'animal' });
		// No fourth argument: a state key is what this no longer has, and
		// `sendEvent` with one would be `sendStateEvent` by another name.
		expect(call).toHaveLength(3);
		expect('sendStateEvent' in client).toBe(false);
	});

	it('refuses to publish into a room that is not encrypted', async () => {
		/*
		 * The guarantee, not merely tidiness.
		 *
		 * The call room is created with Megolm on, but the group-call path
		 * falls back to the session room when that creation fails, and an
		 * identity sent in the clear is the exact leak this module exists to
		 * close. Silence costs the person their animal for one call — the
		 * fork shows initials — rather than a durable record on a server.
		 */
		const client = makeClient();
		await expect(
			publishCallIdentity(
				client,
				ROOM,
				{ userData: {}, isConsultant: false },
				{ isEncrypted: () => false }
			)
		).resolves.toBeNull();
		expect(client.sendEvent).not.toHaveBeenCalled();
	});

	it('derives the palette from the seed, not from the Matrix id', async () => {
		/*
		 * `useOwnAvatarUserId` prefers the Matrix id but falls back to the
		 * userservice id, and the two uses are not interchangeable. The SEED
		 * stays whatever the chat derives the palette from, so the animal
		 * matches on both sides. There is no longer a key to get wrong: the
		 * fork files the record under the event's SENDER, which the Matrix id
		 * is by construction.
		 */
		const client = makeClient();
		const userserviceId = 'a1b2c3d4-e5f6-7890-abcd-ef1234567890';
		await publishCallIdentity(
			client,
			ROOM,
			{
				userId: userserviceId,
				userData: {},
				isConsultant: false
			},
			inAnEncryptedRoom
		);
		const [, , content] = client.sendEvent.mock.calls[0];
		const seeded = generateAvatarForUser(userserviceId);
		expect(content).toMatchObject({
			bg: seeded.bg,
			ink: seeded.iconColor
		});
	});

	it('says nothing the second time when nothing changed', async () => {
		// A timeline event has no state key, so nothing dedupes it for us: a
		// re-render would otherwise put another copy in the room.
		const client = makeClient();
		const source = { userData: {}, isConsultant: false };
		await publishCallIdentity(client, ROOM, source, inAnEncryptedRoom);
		await publishCallIdentity(client, ROOM, source, inAnEncryptedRoom);
		expect(client.sendEvent).toHaveBeenCalledTimes(1);
	});

	it('does not send twice when two publishes overlap', async () => {
		/*
		 * `lastSent` is only written once the send resolves, which leaves a
		 * window: the effect that publishes depends on `userData` and
		 * `ownAvatarUserId`, and both can settle shortly after mount, so a
		 * second call for the same room can start while the first is still
		 * out. A duplicate is only noise — the reader keys by sender and the
		 * newest wins — but it is noise in an encrypted room somebody pays to
		 * store.
		 */
		const client = makeClient();
		let release: (value: { event_id: string }) => void = () => undefined;
		client.sendEvent.mockImplementationOnce(
			() =>
				new Promise<{ event_id: string }>((resolve) => {
					release = resolve;
				})
		);
		const source = { userData: {}, isConsultant: false };
		const first = publishCallIdentity(
			client,
			ROOM,
			source,
			inAnEncryptedRoom
		);
		const second = publishCallIdentity(
			client,
			ROOM,
			source,
			inAnEncryptedRoom
		);
		expect(client.sendEvent).toHaveBeenCalledTimes(1);
		release({ event_id: '$one' });
		// The second call is the first one's answer, not a second send.
		expect(await second).toEqual(await first);
		expect(client.sendEvent).toHaveBeenCalledTimes(1);
	});

	it('still re-announces for a newcomer while a publish is in flight', async () => {
		// The dedupe must not swallow the forced resend: a newcomer needs the
		// event itself, and the one in flight was sent before they arrived.
		const client = makeClient();
		let release: (value: { event_id: string }) => void = () => undefined;
		client.sendEvent.mockImplementationOnce(
			() =>
				new Promise<{ event_id: string }>((resolve) => {
					release = resolve;
				})
		);
		const source = { userData: {}, isConsultant: false };
		void publishCallIdentity(client, ROOM, source, inAnEncryptedRoom);
		void republishCallIdentity(client, ROOM, source, inAnEncryptedRoom);
		expect(client.sendEvent).toHaveBeenCalledTimes(2);
		release({ event_id: '$one' });
	});

	it('says it again when the person changed their motif', async () => {
		const client = makeClient();
		await publishCallIdentity(
			client,
			ROOM,
			{ userData: {}, isConsultant: false },
			inAnEncryptedRoom
		);
		await publishCallIdentity(
			client,
			ROOM,
			{
				userData: { avatarId: 'magpie' },
				isConsultant: false
			},
			inAnEncryptedRoom
		);
		expect(client.sendEvent).toHaveBeenCalledTimes(2);
		const [, , second] = client.sendEvent.mock.calls[1];
		expect(second).toMatchObject({ file: 'magpie.svg' });
	});

	it('says it again, unchanged, for somebody who just arrived', async () => {
		/*
		 * What replaces a state event's "always current".
		 *
		 * Room state is there for whoever reads it next; a timeline event
		 * reaches whoever was listening. The widget is fed live events and
		 * the call room's history is `joined`, so a newcomer is handed
		 * nothing — everybody already present re-announces instead, and that
		 * resend is identical content, which the dedupe above would otherwise
		 * swallow.
		 */
		const client = makeClient();
		const source = { userData: {}, isConsultant: false };
		await publishCallIdentity(client, ROOM, source, inAnEncryptedRoom);
		await republishCallIdentity(client, ROOM, source, inAnEncryptedRoom);
		expect(client.sendEvent).toHaveBeenCalledTimes(2);
		expect(client.sendEvent.mock.calls[0][2]).toEqual(
			client.sendEvent.mock.calls[1][2]
		);
	});

	it('does not break the call when the send fails', async () => {
		const client = makeClient();
		client.sendEvent.mockRejectedValue(new Error('M_FORBIDDEN'));
		await expect(
			publishCallIdentity(
				client,
				ROOM,
				{ userData: {}, isConsultant: false },
				inAnEncryptedRoom
			)
		).resolves.toBeNull();
	});

	it('tries again after a failure rather than believing it landed', async () => {
		const client = makeClient();
		client.sendEvent.mockRejectedValueOnce(new Error('M_FORBIDDEN'));
		const source = { userData: {}, isConsultant: false };
		await publishCallIdentity(client, ROOM, source, inAnEncryptedRoom);
		await publishCallIdentity(client, ROOM, source, inAnEncryptedRoom);
		expect(client.sendEvent).toHaveBeenCalledTimes(2);
	});

	it('does nothing without a user id', async () => {
		const client = makeClient();
		client.getUserId = () => null;
		await expect(
			publishCallIdentity(
				client,
				ROOM,
				{ userData: {}, isConsultant: false },
				inAnEncryptedRoom
			)
		).resolves.toBeNull();
		expect(client.sendEvent).not.toHaveBeenCalled();
	});
});
