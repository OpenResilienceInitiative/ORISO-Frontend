// @vitest-environment oriso-jsdom
import { describe, expect, it, vi } from 'vite-plus/test';
import { endpoints } from '../../resources/scripts/endpoints';
import {
	createFakeRestBackend,
	PRACTICE_TIMELINE_DRAFT_SCOPE
} from './FakeRestBackend';
import { practiceAcceptedSessionRoute } from '../practiceRoutes';
import { practiceCounsellorFixture } from '../fixtures/practiceCounsellorFixture';
import {
	PRACTICE_AGENCY_ID,
	PRACTICE_CIRCLE_CHAT_ID,
	PRACTICE_CIRCLE_ROOM_ID,
	PRACTICE_COLLEAGUE_ROOM_ID,
	PRACTICE_COLLEAGUE_SESSION_ID,
	PRACTICE_ENQUIRY_SESSION_ID,
	PRACTICE_TOPIC_ID,
	PRACTICE_MAIN_ROOM_ID,
	PRACTICE_SUPERVISION_ROOM_ID,
	PRACTICE_TEAM_ROOM_ID
} from '../practiceIds';
import { createTestScript } from '../script/scriptTestSupport';
import { PracticeBlockedRequestError } from '../networkGuard';
import { PRACTICE_COUNSELLOR_MATRIX_USER_ID } from '../fixtures/practiceCast';
import {
	CASE_HANDOVER_REASON_CODES,
	type CaseHandoverReasonCode
} from '../../components/caseHandover/caseHandoverReasons';

const ID = PRACTICE_ENQUIRY_SESSION_ID;
const script = createTestScript('de');
const registeredFeed = `${endpoints.consultantEnquiriesBase}registered?count=15&filter=all&offset=0`;
const mySessions = `${endpoints.consultantSessions}count=15&filter=all&offset=0`;

const json = async (response: Response | null) => {
	expect(response).not.toBeNull();
	expect(response!.status).toBe(200);
	return response!.json();
};
const send = (url: string, method: string, body?: unknown) =>
	new Request(url, {
		method,
		headers: { 'Content-Type': 'application/json' },
		body: body === undefined ? undefined : JSON.stringify(body)
	});
const backendFor = (
	options: Partial<Parameters<typeof createFakeRestBackend>[0]> = {}
) =>
	createFakeRestBackend({
		counsellor: practiceCounsellorFixture(),
		script,
		...options
	});

describe('FakeRestBackend', () => {
	it.each([
		['enquiry', 1, 0],
		['liveChat', 0, 1],
		['acceptedCase', 0, 0]
	] as const)(
		'serves only practice counts for %s',
		async (start, registered, anonymous) => {
			const backend = backendFor({ start });
			const response = await backend.handle(
				new Request(`${endpoints.consultantEnquiriesBase}counts`)
			);
			expect(await json(response)).toEqual({
				registered: { available: true, count: registered },
				anonymous: { available: true, count: anonymous },
				uniqueCount: registered + anonymous
			});
		}
	);

	it('returns the public agency list contract for the reserved practice agency', async () => {
		const backend = backendFor();
		const response = await json(
			await backend.handle(
				new Request(
					`${endpoints.agencyServiceBase}/${PRACTICE_AGENCY_ID}`
				)
			)
		);
		expect(response).toEqual([
			expect.objectContaining({ id: PRACTICE_AGENCY_ID })
		]);
	});

	it('serves only the practice enquiry in the registered enquiry feed', async () => {
		const backend = backendFor();

		const body: UserService.Schemas.ConsultantSessionListResponseDTO =
			await json(await backend.handle(new Request(registeredFeed)));

		expect(body.sessions).toHaveLength(1);
		expect(body.sessions[0].session).toMatchObject({
			id: PRACTICE_ENQUIRY_SESSION_ID,
			status: 1,
			matrixRoomId: PRACTICE_MAIN_ROOM_ID
		});
		expect(body.sessions[0].user?.displayName).toBe(
			script.cast.asker.displayName
		);
	});

	it('answers the deleted-asker placeholders of "Meine Beratungen" and "Archiv" with none (FE#2545)', async () => {
		const backend = backendFor();

		for (const url of [
			endpoints.consultantDeletedAskerSessions,
			`${endpoints.consultantDeletedAskerSessions}?archived=true`
		]) {
			expect(await json(await backend.handle(new Request(url)))).toEqual(
				[]
			);
		}
		// The archive of the list is the practice archive: empty.
		const archive = await backend.handle(
			new Request(
				`${endpoints.myMessagesBase}archive?count=15&filter=all&offset=0`
			)
		);
		expect(archive?.status).toBe(204);
	});

	it('passes real ids and unknown endpoints on instead of answering them', async () => {
		const backend = backendFor();

		for (const request of [
			new Request(`${endpoints.sessionRooms}/4711`),
			send(`${endpoints.sessionBase}/new/4711`, 'PUT'),
			send(endpoints.teamDiscussion(4711), 'POST'),
			new Request(`${endpoints.agencyConsultants}?agencyId=4711`),
			new Request(`${endpoints.sessionRooms}?roomIds[]=!real:matrix.org`),
			send(`${endpoints.eventNotifications}/active-view`, 'PATCH', {
				roomId: '!real:matrix.org',
				active: true
			}),
			new Request(endpoints.userData),
			send(endpoints.tutorialProgress, 'PUT', { tourId: 'x' })
		]) {
			expect(await backend.handle(request), request.url).toBeNull();
		}
		expect(backend.served).toHaveLength(0);
	});

	it.each(['-01', '-1.0', '-0'])(
		'does not take the non-canonical id %j for the practice case',
		async (id) => {
			const backend = backendFor();

			expect(
				await backend.handle(
					new Request(`${endpoints.sessionRooms}/${id}`)
				)
			).toBeNull();
			expect(
				await backend.handle(
					send(`${endpoints.sessionBase}/new/${id}`, 'PUT')
				)
			).toBeNull();
			expect(backend.getCase().session.status).toBe(1);
		}
	);

	it('accepts the enquiry in memory: the case moves from the enquiry feed to the counsellor sessions', async () => {
		const onEnquiryAccepted = vi.fn();
		const counsellor = practiceCounsellorFixture();
		const backend = backendFor({
			counsellor,
			hooks: { onEnquiryAccepted }
		});

		const accepted = await backend.handle(
			send(`${endpoints.sessionBase}/new/${ID}`, 'PUT')
		);

		expect(accepted?.status).toBe(204);
		expect(onEnquiryAccepted).toHaveBeenCalledWith(ID);
		expect(
			(await backend.handle(new Request(registeredFeed)))?.status
		).toBe(204);
		const sessions: UserService.Schemas.ConsultantSessionListResponseDTO =
			await json(await backend.handle(new Request(mySessions)));
		expect(sessions.sessions[0].session?.status).toBe(2);
		expect(sessions.sessions[0].consultant?.id).toBe(counsellor.userId);
		const room = await json(
			await backend.handle(new Request(`${endpoints.sessionRooms}/${ID}`))
		);
		expect(room.sessions[0].session.status).toBe(2);
	});

	it('opens the team discussion on the enquiry and archives it at accept', async () => {
		const backend = backendFor();
		const teamUrl = endpoints.teamDiscussion(ID);

		expect((await backend.handle(new Request(teamUrl)))?.status).toBe(204);
		expect(await json(await backend.handle(send(teamUrl, 'POST')))).toEqual(
			{ matrixRoomId: PRACTICE_TEAM_ROOM_ID, status: 'OPEN' }
		);
		await backend.handle(send(`${endpoints.sessionBase}/new/${ID}`, 'PUT'));

		expect(await json(await backend.handle(new Request(teamUrl)))).toEqual({
			matrixRoomId: PRACTICE_TEAM_ROOM_ID,
			status: 'ARCHIVED'
		});
	});

	it('switches the team chat of the enquiry on and off in memory, and reports only real switches (Teamberatung tour)', async () => {
		const onTeamChatSwitchedOn = vi.fn();
		const onTeamChatSwitchedOff = vi.fn();
		const backend = backendFor({
			start: 'teamDiscussion',
			hooks: { onTeamChatSwitchedOn, onTeamChatSwitchedOff },
			now: () => Date.parse('2026-12-01T09:00:00Z')
		});
		const teamUrl = endpoints.teamDiscussion(ID);

		expect((await backend.handle(new Request(teamUrl)))?.status).toBe(204);
		// "Team-Chat einschalten" creates it…
		const opened = await json(await backend.handle(send(teamUrl, 'POST')));
		expect(opened).toEqual({
			matrixRoomId: PRACTICE_TEAM_ROOM_ID,
			status: 'OPEN'
		});
		expect(onTeamChatSwitchedOn).toHaveBeenCalledTimes(1);
		expect(onTeamChatSwitchedOn).toHaveBeenCalledWith(opened);
		// …while opening the panel again only joins it.
		await json(await backend.handle(send(teamUrl, 'POST')));
		expect(onTeamChatSwitchedOn).toHaveBeenCalledTimes(1);

		// "Team-Chat ausschalten": read-only for everyone, the room stays.
		const off = await backend.handle(send(teamUrl, 'DELETE'));
		expect(off?.status).toBe(204);
		const closed = {
			matrixRoomId: PRACTICE_TEAM_ROOM_ID,
			status: 'CLOSED',
			closedDate: '2026-12-01T09:00:00.000Z'
		};
		expect(onTeamChatSwitchedOff).toHaveBeenCalledTimes(1);
		expect(onTeamChatSwitchedOff).toHaveBeenCalledWith(closed);
		expect(await json(await backend.handle(new Request(teamUrl)))).toEqual(
			closed
		);
		// The read-only join reads it without reopening.
		expect(
			await json(await backend.handle(send(`${teamUrl}/join`, 'POST')))
		).toEqual(closed);
		// A second switch-off changes nothing.
		expect((await backend.handle(send(teamUrl, 'DELETE')))?.status).toBe(
			204
		);
		expect(onTeamChatSwitchedOff).toHaveBeenCalledTimes(1);

		// Switching on again reopens it (FE#2491).
		expect(await json(await backend.handle(send(teamUrl, 'POST')))).toEqual(
			{ matrixRoomId: PRACTICE_TEAM_ROOM_ID, status: 'OPEN' }
		);
		expect(onTeamChatSwitchedOn).toHaveBeenCalledTimes(2);
		expect(backend.served.map(({ method }) => method)).toEqual([
			'GET',
			'POST',
			'POST',
			'DELETE',
			'GET',
			'POST',
			'DELETE',
			'POST'
		]);
	});

	it('leaves an archived team chat archived and answers only practice ids on switch-off', async () => {
		const onTeamChatSwitchedOff = vi.fn();
		const onTeamChatSwitchedOn = vi.fn();
		const backend = backendFor({
			hooks: { onTeamChatSwitchedOff, onTeamChatSwitchedOn }
		});
		const teamUrl = endpoints.teamDiscussion(ID);
		await backend.handle(send(teamUrl, 'POST'));
		await backend.handle(send(`${endpoints.sessionBase}/new/${ID}`, 'PUT'));

		expect((await backend.handle(send(teamUrl, 'DELETE')))?.status).toBe(
			204
		);
		expect(await json(await backend.handle(new Request(teamUrl)))).toEqual({
			matrixRoomId: PRACTICE_TEAM_ROOM_ID,
			status: 'ARCHIVED'
		});
		// An accepted case never switches back on.
		await backend.handle(send(teamUrl, 'POST'));
		expect(onTeamChatSwitchedOff).not.toHaveBeenCalled();
		expect(onTeamChatSwitchedOn).toHaveBeenCalledTimes(1);
		expect(
			await backend.handle(send(endpoints.teamDiscussion(4711), 'DELETE'))
		).toBeNull();
	});

	it('gives the colleague a Matrix id in the roster, so the @-mention list reaches her', async () => {
		const backend = backendFor({ start: 'teamDiscussion' });
		const roster = await json(
			await backend.handle(
				new Request(
					`${endpoints.agencyConsultants}?agencyId=${PRACTICE_AGENCY_ID}`
				)
			)
		);
		expect(roster[0]).toMatchObject({
			consultantId: script.cast.colleague.id,
			displayName: script.cast.colleague.displayName,
			matrixUserId: script.cast.colleague.matrixUserId,
			isSupervisor: false
		});
		expect(
			roster
				.filter((consultant: any) => consultant.isSupervisor)
				.every((consultant: any) => !('matrixUserId' in consultant))
		).toBe(true);
	});

	it('lists the practice supervisor in the picker and adds it with the supervision side room', async () => {
		const onSupervisorAdded = vi.fn();
		const backend = backendFor({
			start: 'acceptedCase',
			hooks: { onSupervisorAdded }
		});
		const supervisorsUrl = `${endpoints.sessionBase}/${ID}/supervisors`;

		const picker = await json(
			await backend.handle(
				new Request(
					`${endpoints.agencyConsultants}?agencyId=${PRACTICE_AGENCY_ID}`
				)
			)
		);
		expect(
			picker.filter((consultant: any) => consultant.isSupervisor)
		).toEqual([
			expect.objectContaining({
				consultantId: script.cast.supervisor.id,
				displayName: script.cast.supervisor.displayName
			}),
			// The one the Supervision tour switches to (FE#2545).
			expect.objectContaining({
				consultantId: script.cast.secondSupervisor.id,
				displayName: script.cast.secondSupervisor.displayName
			})
		]);
		expect(
			await json(await backend.handle(new Request(supervisorsUrl)))
		).toEqual([]);

		await json(
			await backend.handle(
				send(supervisorsUrl, 'POST', {
					supervisorConsultantId: script.cast.supervisor.id,
					notes: 'Bitte mitlesen'
				})
			)
		);

		const supervisors = await json(
			await backend.handle(new Request(supervisorsUrl))
		);
		expect(supervisors).toEqual([
			expect.objectContaining({
				supervisorConsultantId: script.cast.supervisor.id,
				matrixRoomId: PRACTICE_SUPERVISION_ROOM_ID
			})
		]);
		expect(supervisors[0].id).toBeLessThan(0);
		expect(onSupervisorAdded).toHaveBeenCalledWith(supervisors[0]);
	});

	it('starts the supervision flow from an already accepted case', async () => {
		const backend = backendFor({ start: 'acceptedCase' });

		const sessions = await json(
			await backend.handle(new Request(mySessions))
		);

		expect(sessions.sessions[0].session.status).toBe(2);
		expect(
			(await backend.handle(new Request(registeredFeed)))?.status
		).toBe(204);
	});

	it('keeps drafts in memory and discards the Erstantwort e-mail', async () => {
		const backend = backendFor();
		const scope = encodeURIComponent(
			`scope:${PRACTICE_MAIN_ROOM_ID}|thread:main`
		);

		await backend.handle(
			send(`${endpoints.userDrafts}?scopeKey=${scope}`, 'PATCH', {
				text: 'Entwurf'
			})
		);
		expect(
			await json(
				await backend.handle(
					new Request(
						`${endpoints.userDrafts}/single?scopeKey=${scope}`
					)
				)
			)
		).toMatchObject({ text: 'Entwurf' });
		// The drafts list and the timeline read `items` (IUserDraftFeedResponse).
		expect(
			await json(
				await backend.handle(
					new Request(`${endpoints.userDrafts}?page=0&perPage=200`)
				)
			)
		).toMatchObject({
			items: [expect.objectContaining({ text: 'Entwurf' })],
			page: 0,
			perPage: 200
		});
		expect(
			(
				await backend.handle(
					send(endpoints.email, 'PUT', { email: 'real@example.org' })
				)
			)?.status
		).toBe(204);
		expect(JSON.stringify(backend.getCase())).not.toContain(
			'real@example.org'
		);
	});

	it('lets a newly mounted real view read its own drafts while practice cleanup drains', async () => {
		const backend = backendFor();
		for (const url of [
			`${endpoints.userDrafts}/single?scopeKey=${encodeURIComponent('scope:!real:matrix.org|thread:main')}`,
			`${endpoints.userDrafts}/single?scopeKey=${encodeURIComponent('scope:4711|thread:main')}`,
			`${endpoints.userDrafts}?page=0&perPage=200`
		]) {
			expect(
				await backend.handle(new Request(url), undefined, {
					practiceAddressedOnly: true
				})
			).toBeNull();
		}
	});

	it('answers every practice request with 2xx and restarts from fresh fixtures', async () => {
		const backend = backendFor();
		await backend.handle(send(`${endpoints.sessionBase}/new/${ID}`, 'PUT'));
		await backend.handle(
			new Request(`${endpoints.eventNotifications}?page=0`)
		);
		await backend.handle(
			send(`${endpoints.eventNotifications}/message-events`, 'POST', {
				roomId: PRACTICE_MAIN_ROOM_ID
			})
		);
		await backend.handle(send(endpoints.error, 'POST', { error: {} }));

		expect(backend.served.length).toBeGreaterThan(0);
		expect(
			backend.served.every(({ status }) => status >= 200 && status < 300)
		).toBe(true);

		backend.reset();

		expect(backend.getCase().session.status).toBe(1);
		expect(backend.served).toHaveLength(0);
	});
});

describe('FakeRestBackend: case handover practice (FE#2545)', () => {
	const own = `${endpoints.sessionBase}/${ID}/case-handover`;
	const colleague = `${endpoints.sessionBase}/${PRACTICE_COLLEAGUE_SESSION_ID}/case-handover`;
	const search = (query: string) =>
		`${endpoints.caseHandoverCandidates}?query=${encodeURIComponent(query)}&offset=0&count=15`;
	const reasonCode = CASE_HANDOVER_REASON_CODES[0];
	const accepted = (hooks = {}) =>
		backendFor({ start: 'acceptedCase', hooks });

	it('lists only the fictional colleague case and returns in-memory reasons', async () => {
		const onColleagueCaseFound = vi.fn();
		const backend = accepted({ onColleagueCaseFound });
		const result = await json(
			await backend.handle(new Request(search('Alex')))
		);

		expect(result.sessions[0]).toMatchObject({
			session: {
				id: PRACTICE_COLLEAGUE_SESSION_ID,
				matrixRoomId: PRACTICE_COLLEAGUE_ROOM_ID
			},
			consultant: { id: script.cast.colleague.id },
			caseHandoverStatus: {
				status: 'NOT_REQUESTED',
				canViewContent: false,
				hasRequest: false
			}
		});
		expect(onColleagueCaseFound).toHaveBeenCalledOnce();
		expect(
			(await json(await backend.handle(new Request(search('unknown')))))
				.sessions
		).toEqual([]);
		expect(
			(
				await json(
					await backend.handle(
						new Request(endpoints.caseHandoverReasons)
					)
				)
			).map((reason: { code: string }) => reason.code)
		).toEqual([...CASE_HANDOVER_REASON_CODES]);
	});

	it('offers the own case and withdraws it without a real write', async () => {
		const onCaseHandoverOffered = vi.fn();
		const backend = accepted({ onCaseHandoverOffered });
		const offer = await json(
			await backend.handle(
				send(`${own}/offers`, 'POST', {
					targetConsultantId: script.cast.colleague.id,
					reasonCode
				})
			)
		);

		expect(offer).toMatchObject({
			status: 'PENDING_RECIPIENT_ACCEPTANCE',
			direction: 'PUSH'
		});
		expect(onCaseHandoverOffered).toHaveBeenCalledWith(offer.requestId);
		expect(
			await json(
				await backend.handle(
					send(`${own}/${offer.requestId}/withdraw`, 'POST')
				)
			)
		).toMatchObject({ status: 'WITHDRAWN' });
	});

	it('requests access once and resets both handover directions', async () => {
		const onCaseHandoverRequested = vi.fn();
		const backend = accepted({ onCaseHandoverRequested });
		const body = {
			reasonCode,
			explanation: 'Ich vertrete Alex.'
		};
		const request = await json(
			await backend.handle(send(colleague, 'POST', body))
		);
		await backend.handle(send(colleague, 'POST', body));

		expect(request).toMatchObject({ status: 'PENDING', direction: 'PULL' });
		expect(onCaseHandoverRequested).toHaveBeenCalledOnce();
		backend.reset();
		expect(
			await json(await backend.handle(new Request(colleague)))
		).toMatchObject({ status: 'NOT_REQUESTED' });
	});

	const operation = {
		sessionId: PRACTICE_COLLEAGUE_SESSION_ID,
		expectedOwnershipRevision: 1,
		operationId: 'practice-access'
	};
	const batch = (
		operations = [operation],
		reason: CaseHandoverReasonCode = reasonCode,
		explanation = 'Ich vertrete Alex.'
	) =>
		send(endpoints.caseHandoverBatch, 'POST', {
			reasonCode: reason,
			explanation,
			operations
		});

	it('returns the pending access request for the batch operation once', async () => {
		const onCaseHandoverRequested = vi.fn();
		const backend = accepted({ onCaseHandoverRequested });
		const result = await json(await backend.handle(batch()));

		expect(result).toEqual([
			{
				sessionId: operation.sessionId,
				operationId: operation.operationId,
				success: true,
				status: expect.objectContaining({
					status: 'PENDING',
					direction: 'PULL'
				})
			}
		]);
		expect(await json(await backend.handle(batch()))).toEqual(result);
		expect(onCaseHandoverRequested).toHaveBeenCalledOnce();
		expect(
			await json(await backend.handle(new Request(colleague)))
		).toEqual(result[0].status);
	});

	it('blocks foreign operations and drain writes before changing any case', async () => {
		const onCaseHandoverRequested = vi.fn();
		const backend = accepted({ onCaseHandoverRequested });

		await expect(
			backend.handle(
				batch([{ ...operation }, { ...operation, sessionId: 42 }])
			)
		).rejects.toBeInstanceOf(PracticeBlockedRequestError);
		await expect(
			backend.handle(batch(), undefined, { practiceAddressedOnly: true })
		).rejects.toBeInstanceOf(PracticeBlockedRequestError);
		expect(onCaseHandoverRequested).not.toHaveBeenCalled();
		expect(
			await json(await backend.handle(new Request(colleague)))
		).toMatchObject({ status: 'NOT_REQUESTED' });
	});

	it('requires an explanation only for the planned absence exercise', async () => {
		const backend = accepted();
		const reasons = await json(
			await backend.handle(new Request(endpoints.caseHandoverReasons))
		);
		expect(reasons).toContainEqual(
			expect.objectContaining({
				code: 'PLANNED_ABSENCE',
				explanationLevel: 'REQUIRED'
			})
		);
		await expect(
			backend.handle(batch([operation], 'PLANNED_ABSENCE', '  '))
		).rejects.toBeInstanceOf(PracticeBlockedRequestError);

		expect(
			await json(
				await backend.handle(batch([operation], 'ASSIGNMENT_ENDED', ''))
			)
		).toEqual([
			expect.objectContaining({
				success: true,
				status: expect.objectContaining({
					reasonCode: 'ASSIGNMENT_ENDED'
				})
			})
		]);
	});
});

describe('FakeRestBackend: the practice live chat (FE#2545)', () => {
	const finish = (backend: ReturnType<typeof backendFor>, id = ID) =>
		backend.handle(send(endpoints.finishAnonymousConversation(id), 'PUT'));
	const acceptLiveChat = (backend: ReturnType<typeof backendFor>) =>
		backend.handle(send(endpoints.acceptAnonymousEnquiry(ID), 'PUT'));

	it('ends the started live chat in memory: it leaves the counsellor sessions, and the run hears it once', async () => {
		const onLiveChatEnded = vi.fn();
		const backend = backendFor({
			start: 'liveChat',
			hooks: { onLiveChatEnded }
		});
		await acceptLiveChat(backend);
		expect(backend.getCase().session.status).toBe(2);

		expect((await finish(backend))?.status).toBe(204);
		expect((await finish(backend))?.status).toBe(204);

		expect(onLiveChatEnded).toHaveBeenCalledTimes(1);
		expect(onLiveChatEnded).toHaveBeenCalledWith(ID);
		expect(backend.getCase().session.status).toBe(3);
		expect((await backend.handle(new Request(mySessions)))?.status).toBe(
			204
		);
	});

	it('ends nothing while the live chat still waits in the queue', async () => {
		const onLiveChatEnded = vi.fn();
		const backend = backendFor({
			start: 'liveChat',
			hooks: { onLiveChatEnded }
		});
		expect((await finish(backend))?.status).toBe(204);
		expect(onLiveChatEnded).not.toHaveBeenCalled();
		expect(backend.getCase().session.status).toBe(1);
	});

	it('passes a real live chat, and the finish of a registered practice case, on', async () => {
		const live = backendFor({ start: 'liveChat' });
		expect(await finish(live, 4711)).toBeNull();
		const registered = backendFor({ start: 'acceptedCase' });
		expect(await finish(registered)).toBeNull();
	});
});

describe('FakeRestBackend: the practice Gesprächskreis (FE#2545)', () => {
	const circlePayload = {
		topic: 'Übung',
		startDate: '2026-11-25',
		startTime: '10:00',
		duration: 60,
		agencyId: 4711,
		hintMessage: 'Willkommen',
		repetitive: true,
		repeatCount: 1,
		chatInterval: 'WEEKLY',
		modality: 'TEXT',
		timezone: 'Europe/Berlin',
		consultantIds: []
	};
	const roomsOf = (roomId: string) =>
		`${endpoints.sessionRooms}?${new URLSearchParams({
			'roomIds[]': roomId
		})}`;
	const create = (backend: ReturnType<typeof backendFor>, v2 = true) =>
		backend.handle(
			send(
				`${endpoints.groupChatBase}${v2 ? 'v2/new' : 'new'}`,
				'POST',
				circlePayload
			)
		);

	it('offers only the practice topic and the practice colleagues', async () => {
		const backend = backendFor({ start: 'groupCircle' });

		const topics = await json(
			await backend.handle(new Request(endpoints.agencyTopics))
		);
		expect(topics).toEqual([
			expect.objectContaining({
				id: PRACTICE_TOPIC_ID,
				name: script.names.topic
			})
		]);
		const consultants = await json(
			await backend.handle(
				new Request(`${endpoints.chatSeriesBase}consultants`)
			)
		);
		expect(
			consultants.map((c: { consultantId: string }) => c.consultantId)
		).toEqual([script.cast.colleague.id]);
	});

	it.each([true, false])(
		'creates the circle in memory (v2 %s) and lists it in the counsellor sessions',
		async (v2) => {
			const onCircleCreated = vi.fn();
			const backend = backendFor({
				start: 'groupCircle',
				hooks: { onCircleCreated }
			});
			expect(
				(await backend.handle(new Request(mySessions)))?.status
			).toBe(204);

			const created = await json(await create(backend, v2));

			expect(created).toEqual({ matrixRoomId: PRACTICE_CIRCLE_ROOM_ID });
			expect(onCircleCreated).toHaveBeenCalledWith(
				PRACTICE_CIRCLE_CHAT_ID
			);
			const list = await json(
				await backend.handle(new Request(mySessions))
			);
			expect(list.sessions).toHaveLength(1);
			expect(list.sessions[0].chat).toMatchObject({
				id: PRACTICE_CIRCLE_CHAT_ID,
				matrixRoomId: PRACTICE_CIRCLE_ROOM_ID,
				topic: 'Übung',
				active: false,
				subscribed: false,
				// The practice circle meets by video: its start is a video start.
				modality: 'VIDEO'
			});
		}
	);

	it('lists the circle as the counsellor own, so the list shows it before anyone joined', async () => {
		const backend = backendFor({ start: 'groupCircle' });
		await create(backend);

		const list = await json(await backend.handle(new Request(mySessions)));

		expect(list.sessions[0].consultant?.id).toBe(
			practiceCounsellorFixture().userId
		);
	});

	it('offers only the practice colleague to the create screen picker', async () => {
		const backend = backendFor({ start: 'groupCircle' });

		const recipients = await json(
			await backend.handle(
				new Request(
					`${endpoints.internalSubsetChat}/recipients?agencyId=4711`
				)
			)
		);

		expect(recipients).toEqual([
			expect.objectContaining({
				consultantId: script.cast.colleague.id,
				agencies: [expect.objectContaining({ id: PRACTICE_AGENCY_ID })]
			})
		]);
	});

	it('answers the circle card and waiting-room reads: members, no dates, no supervisors', async () => {
		const backend = backendFor({ start: 'groupCircle' });
		await create(backend);

		const members = await json(
			await backend.handle(
				new Request(
					`${endpoints.groupChatBase}${PRACTICE_CIRCLE_CHAT_ID}/members`
				)
			)
		);
		expect(members.members).toEqual([
			expect.objectContaining({
				userId: practiceCounsellorFixture().userId,
				role: 'CONSULTANT'
			})
		]);
		expect(
			await json(
				await backend.handle(
					new Request(
						`${endpoints.chatSeriesBase}${PRACTICE_CIRCLE_CHAT_ID}/occurrences?limit=1`
					)
				)
			)
		).toEqual([]);
		expect(
			await json(
				await backend.handle(
					new Request(
						`${endpoints.sessionBase}/${PRACTICE_CIRCLE_CHAT_ID}/supervisors`
					)
				)
			)
		).toEqual([]);
	});

	it('reads the created circle by room, by chat id and as group info, without an invite token', async () => {
		const backend = backendFor({ start: 'groupCircle' });
		await create(backend);

		const byRoom = await json(
			await backend.handle(new Request(roomsOf(PRACTICE_CIRCLE_ROOM_ID)))
		);
		expect(byRoom.sessions[0].chat.id).toBe(PRACTICE_CIRCLE_CHAT_ID);
		// No token, no share dialog: the create flow leaves for the list.
		expect(byRoom.sessions[0].chat).not.toHaveProperty('inviteToken');
		const byId = await json(
			await backend.handle(
				new Request(`${endpoints.chatRoom}/${PRACTICE_CIRCLE_CHAT_ID}`)
			)
		);
		expect(byId.sessions[0].chat.matrixRoomId).toBe(
			PRACTICE_CIRCLE_ROOM_ID
		);
		const info = await json(
			await backend.handle(
				new Request(
					`${endpoints.groupChatBase}${PRACTICE_CIRCLE_CHAT_ID}`
				)
			)
		);
		expect(info).toEqual({
			id: PRACTICE_CIRCLE_CHAT_ID,
			active: false,
			matrixRoomId: PRACTICE_CIRCLE_ROOM_ID,
			bannedUsers: []
		});
	});

	it('starts the circle in memory: active, and the counsellor is in its room', async () => {
		const onCircleStarted = vi.fn();
		const backend = backendFor({
			start: 'groupCircle',
			hooks: { onCircleStarted }
		});
		await create(backend);

		const started = await backend.handle(
			send(
				`${endpoints.groupChatBase}${PRACTICE_CIRCLE_CHAT_ID}/start`,
				'PUT'
			)
		);

		expect(started?.status).toBe(204);
		expect(onCircleStarted).toHaveBeenCalledWith(PRACTICE_CIRCLE_CHAT_ID);
		const byRoom = await json(
			await backend.handle(new Request(roomsOf(PRACTICE_CIRCLE_ROOM_ID)))
		);
		expect(byRoom.sessions[0].chat).toMatchObject({
			active: true,
			subscribed: true
		});
	});

	it('saves "Chat-Einstellungen" in memory: the circle keeps id, room, state and medium, and the run hears it', async () => {
		const onCircleUpdated = vi.fn();
		const backend = backendFor({
			start: 'groupCircle',
			hooks: { onCircleUpdated }
		});
		await create(backend);

		const saved = await backend.handle(
			send(
				`${endpoints.groupChatBase}${PRACTICE_CIRCLE_CHAT_ID}/update`,
				'PUT',
				{
					...circlePayload,
					startTime: '11:30',
					duration: 90,
					repetitive: false
				}
			)
		);

		expect(await json(saved)).toEqual({
			matrixRoomId: PRACTICE_CIRCLE_ROOM_ID
		});
		expect(onCircleUpdated).toHaveBeenCalledWith(PRACTICE_CIRCLE_CHAT_ID);
		const byRoom = await json(
			await backend.handle(new Request(roomsOf(PRACTICE_CIRCLE_ROOM_ID)))
		);
		expect(byRoom.sessions[0].chat).toMatchObject({
			id: PRACTICE_CIRCLE_CHAT_ID,
			matrixRoomId: PRACTICE_CIRCLE_ROOM_ID,
			startTime: '11:30',
			duration: 90,
			repetitive: false,
			modality: 'VIDEO',
			active: false
		});
	});

	it('ends the running circle in memory: a series stays listed, inactive, a single meeting leaves the list', async () => {
		const onCircleStopped = vi.fn();
		const backend = backendFor({
			start: 'groupCircle',
			hooks: { onCircleStopped }
		});
		const stop = () =>
			backend.handle(
				send(
					`${endpoints.groupChatBase}${PRACTICE_CIRCLE_CHAT_ID}/stop`,
					'PUT'
				)
			);
		const start = () =>
			backend.handle(
				send(
					`${endpoints.groupChatBase}${PRACTICE_CIRCLE_CHAT_ID}/start`,
					'PUT'
				)
			);
		await create(backend);
		// Not running yet: nothing to end.
		expect((await stop())?.status).toBe(204);
		expect(onCircleStopped).not.toHaveBeenCalled();

		await start();
		expect((await stop())?.status).toBe(204);
		expect(onCircleStopped).toHaveBeenCalledTimes(1);
		expect(onCircleStopped).toHaveBeenCalledWith(PRACTICE_CIRCLE_CHAT_ID);
		const byRoom = await json(
			await backend.handle(new Request(roomsOf(PRACTICE_CIRCLE_ROOM_ID)))
		);
		expect(byRoom.sessions[0].chat).toMatchObject({
			active: false,
			subscribed: false
		});

		backend.reset();
		await create(backend);
		await backend.handle(
			send(
				`${endpoints.groupChatBase}${PRACTICE_CIRCLE_CHAT_ID}/update`,
				'PUT',
				{ ...circlePayload, repetitive: false }
			)
		);
		await start();
		await stop();
		expect(
			(
				await backend.handle(
					new Request(roomsOf(PRACTICE_CIRCLE_ROOM_ID))
				)
			)?.status
		).toBe(204);
	});

	it('passes the update and stop of a real group chat on', async () => {
		const backend = backendFor({ start: 'groupCircle' });
		await create(backend);
		expect(
			await backend.handle(
				send(
					`${endpoints.groupChatBase}4711/update`,
					'PUT',
					circlePayload
				)
			)
		).toBeNull();
		expect(
			await backend.handle(
				send(`${endpoints.groupChatBase}4711/stop`, 'PUT')
			)
		).toBeNull();
	});

	it('knows no circle before it was created, and none after a reset', async () => {
		const backend = backendFor({ start: 'groupCircle' });
		const missing = async () => {
			expect(
				await backend.handle(
					send(
						`${endpoints.groupChatBase}${PRACTICE_CIRCLE_CHAT_ID}/start`,
						'PUT'
					)
				)
			).toBeNull();
			expect(
				(
					await backend.handle(
						new Request(roomsOf(PRACTICE_CIRCLE_ROOM_ID))
					)
				)?.status
			).toBe(204);
		};
		await missing();
		await create(backend);
		backend.reset();
		await missing();
	});

	it('passes real group chats on', async () => {
		const backend = backendFor({ start: 'groupCircle' });
		await create(backend);
		expect(
			await backend.handle(
				send(`${endpoints.groupChatBase}4711/start`, 'PUT')
			)
		).toBeNull();
		expect(
			await backend.handle(new Request(`${endpoints.groupChatBase}4711`))
		).toBeNull();
		expect(
			await backend.handle(new Request(`${endpoints.chatRoom}/4711`))
		).toBeNull();
	});

	it('keeps the co-moderator the counsellor picked, in the circle and in its members', async () => {
		const backend = backendFor({ start: 'groupCircle' });
		const colleague = script.cast.colleague;
		await backend.handle(
			send(`${endpoints.groupChatBase}v2/new`, 'POST', {
				...circlePayload,
				// An id outside the practice cast is never invented into it.
				consultantIds: [colleague.id, 'real-consultant-4711']
			})
		);

		const list = await json(await backend.handle(new Request(mySessions)));
		expect(list.sessions[0].chat.moderators).toEqual([
			PRACTICE_COUNSELLOR_MATRIX_USER_ID,
			colleague.matrixUserId
		]);
		const members = await json(
			await backend.handle(
				new Request(
					`${endpoints.groupChatBase}${PRACTICE_CIRCLE_CHAT_ID}/members`
				)
			)
		);
		expect(
			members.members.map((m: { userId: string }) => m.userId)
		).toEqual([practiceCounsellorFixture().userId, colleague.id]);
		expect(members.members[1]).toMatchObject({
			displayName: colleague.displayName,
			role: 'CONSULTANT'
		});
	});

	it('answers a batched room lookup with both the practice case and the circle', async () => {
		const backend = backendFor({ start: 'groupCircle' });
		await create(backend);
		const caseRoom = backend.getCase().session.matrixRoomId;

		const both = await json(
			await backend.handle(
				new Request(
					`${endpoints.sessionRooms}?${new URLSearchParams({
						'roomIds[]': [caseRoom, PRACTICE_CIRCLE_ROOM_ID].join(
							','
						)
					})}`
				)
			)
		);

		expect(
			both.sessions.map(
				(item: { session?: { id: number }; chat?: { id: number } }) =>
					item.chat?.id ?? item.session?.id
			)
		).toEqual([backend.getCase().session.id, PRACTICE_CIRCLE_CHAT_ID]);
	});

	it('refuses the create outside the Gesprächskreis start, where no circle room exists', async () => {
		const onCircleCreated = vi.fn();
		const backend = backendFor({ hooks: { onCircleCreated } });

		await expect(create(backend)).rejects.toBeInstanceOf(
			PracticeBlockedRequestError
		);
		expect(onCircleCreated).not.toHaveBeenCalled();
		expect((await backend.handle(new Request(mySessions)))?.status).toBe(
			204
		);
	});

	it('blocks the create while practice drains instead of passing it on', async () => {
		const backend = backendFor({ start: 'groupCircle' });

		await expect(
			backend.handle(
				send(`${endpoints.groupChatBase}v2/new`, 'POST', circlePayload),
				undefined,
				{ practiceAddressedOnly: true }
			)
		).rejects.toBeInstanceOf(PracticeBlockedRequestError);
		expect(backend.served).toHaveLength(0);
	});
});

describe('FakeRestBackend: the practice calendar (FE#2545)', () => {
	const calendar = endpoints.calendarBase;
	const appointments = endpoints.sessionAppointments(ID);
	const slot = {
		startTime: '2026-11-26T09:00:00.000Z',
		endTime: '2026-11-26T10:00:00.000Z',
		kind: 'VIDEO'
	};
	const week = `from=${encodeURIComponent('2026-11-23T00:00:00.000Z')}&to=${encodeURIComponent('2026-11-30T00:00:00.000Z')}`;
	const accepted = (hooks = {}) =>
		backendFor({ start: 'acceptedCase', hooks });

	it('answers every read of the calendar page from memory, never with real data', async () => {
		const backend = accepted();
		const read = (url: string) =>
			backend.handle(new Request(url)).then(json);

		expect(await read(`${calendar}/entries?${week}`)).toEqual([]);
		expect(await read(`${calendar}/colleagues`)).toMatchObject({
			colleagues: []
		});
		expect(await read(`${calendar}/auto-accept`)).toEqual({
			colleagueIds: []
		});
		expect(await read(`${calendar}/sync`)).toEqual({
			feedUrl: '',
			importConfigured: false
		});
		expect(await read(`${calendar}/consultation-hours`)).toMatchObject({
			autoAccept: false
		});
		expect(await read(`${calendar}/consultation-hours/once`)).toEqual([]);
		expect((await read(`${calendar}/working-hours`)).windows).toHaveLength(
			5
		);
		expect(await read(`${calendar}/proposals`)).toEqual({
			sent: [],
			received: []
		});
		expect(await read(endpoints.directLinks)).toEqual([]);
		expect(await read(endpoints.upcomingAppointments)).toEqual([]);
	});

	it('blocks the calendar settings and Sperrzeit saves while practice drains instead of passing them on', async () => {
		const backend = accepted();
		for (const request of [
			send(`${calendar}/consultation-hours`, 'PUT', {
				windows: [],
				autoAccept: true
			}),
			send(`${calendar}/blockers`, 'POST', {
				startTime: slot.startTime,
				endTime: slot.endTime
			})
		]) {
			await expect(
				backend.handle(request, undefined, {
					practiceAddressedOnly: true
				})
			).rejects.toBeInstanceOf(PracticeBlockedRequestError);
		}
		expect(backend.served).toHaveLength(0);
	});

	it('enters, moves and cancels an appointment of the practice conversation, and tells the run', async () => {
		const onAppointmentCreated = vi.fn();
		const onAppointmentCancelled = vi.fn();
		const backend = accepted({
			onAppointmentCreated,
			onAppointmentCancelled
		});

		const created = await json(
			await backend.handle(send(appointments, 'POST', slot))
		);
		expect(created).toMatchObject({
			sessionId: ID,
			startTime: slot.startTime,
			status: 'SCHEDULED',
			kind: 'VIDEO'
		});
		expect(created.id).toMatch(/^practice-appointment-/);
		expect(onAppointmentCreated).toHaveBeenCalledWith(created.id);

		const [entry] = await json(
			await backend.handle(new Request(`${calendar}/entries?${week}`))
		);
		expect(entry).toMatchObject({
			id: created.id,
			type: 'APPOINTMENT',
			sessionId: ID,
			title: script.cast.asker.username
		});
		// Outside the range: not listed.
		expect(
			await json(
				await backend.handle(
					new Request(
						`${calendar}/entries?from=${encodeURIComponent('2026-12-01T00:00:00.000Z')}&to=${encodeURIComponent('2026-12-08T00:00:00.000Z')}`
					)
				)
			)
		).toEqual([]);

		const moved = await json(
			await backend.handle(
				send(`${appointments}/${created.id}`, 'PUT', {
					startTime: '2026-11-27T09:00:00.000Z',
					endTime: '2026-11-27T10:00:00.000Z'
				})
			)
		);
		expect(moved.startTime).toBe('2026-11-27T09:00:00.000Z');

		await json(
			await backend.handle(
				send(`${appointments}/${created.id}/cancel`, 'POST')
			)
		);
		expect(onAppointmentCancelled).toHaveBeenCalledWith(created.id);
		expect(
			await json(
				await backend.handle(new Request(`${calendar}/entries?${week}`))
			)
		).toEqual([]);
	});

	it('makes a Terminlink for a practice appointment that leads nowhere', async () => {
		const onInvitationCreated = vi.fn();
		const backend = accepted({ onInvitationCreated });
		const { id } = await json(
			await backend.handle(send(appointments, 'POST', slot))
		);

		const link = await json(
			await backend.handle(
				send(endpoints.sessionDirectInvitations(ID), 'POST', {
					appointmentId: id,
					medium: 'VIDEO',
					validityAfterEndMinutes: 60,
					accessMode: 'GUESTS_ONLY',
					knock: true
				})
			)
		);
		expect(link).toMatchObject({
			medium: 'VIDEO',
			sessionId: ID,
			accessMode: 'GUESTS_ONLY',
			appointment: { id, startTime: slot.startTime }
		});
		expect(new URL(link.url).hostname).toBe('practice.invalid');
		expect(onInvitationCreated).toHaveBeenCalledWith(id);

		// Not for an appointment it does not hold.
		const none = await backend.handle(
			send(endpoints.sessionDirectInvitations(ID), 'POST', {
				appointmentId: 'practice-appointment-99'
			})
		);
		expect(none?.status).toBe(204);
		expect(onInvitationCreated).toHaveBeenCalledTimes(1);
	});

	it('enters and removes a Sperrzeit in memory', async () => {
		const onBlockerCreated = vi.fn();
		const backend = accepted({ onBlockerCreated });
		const [blocker] = await json(
			await backend.handle(
				send(`${calendar}/blockers`, 'POST', {
					start: '2026-11-26T12:00:00.000Z',
					end: '2026-11-26T13:00:00.000Z'
				})
			)
		);
		expect(blocker).toMatchObject({ type: 'BLOCKER', allDay: false });
		expect(blocker.id).toMatch(/^practice-blocker-/);
		expect(onBlockerCreated).toHaveBeenCalledWith(blocker.id);

		const removed = await backend.handle(
			send(`${calendar}/blockers/${blocker.id}`, 'DELETE')
		);
		expect(removed?.status).toBe(204);
		expect(
			await json(
				await backend.handle(new Request(`${calendar}/entries?${week}`))
			)
		).toEqual([]);
	});

	it('tells the run once automatic confirmation is switched on in the Sprechstunden', async () => {
		const onAutoAcceptOn = vi.fn();
		const backend = accepted({ onAutoAcceptOn });
		const hours = {
			windows: [{ weekday: 2, start: '10:00', end: '12:00' }],
			noticeDays: 1,
			slotMinutes: 60
		};

		await backend.handle(
			send(`${calendar}/consultation-hours`, 'PUT', {
				...hours,
				autoAccept: false
			})
		);
		expect(onAutoAcceptOn).not.toHaveBeenCalled();
		const saved = await json(
			await backend.handle(
				send(`${calendar}/consultation-hours`, 'PUT', {
					...hours,
					autoAccept: true
				})
			)
		);
		expect(saved.autoAccept).toBe(true);
		expect(onAutoAcceptOn).toHaveBeenCalledTimes(1);
		expect(
			await json(
				await backend.handle(
					new Request(`${calendar}/consultation-hours`)
				)
			)
		).toMatchObject({ autoAccept: true });
	});

	it('keeps a lunch break in the working hours and tells the run only when a day has one', async () => {
		const onWorkingHoursPauseSaved = vi.fn();
		const backend = accepted({ onWorkingHoursPauseSaved });
		const day = (weekday: number) => ({
			weekday,
			start: '09:00',
			end: '17:00'
		});

		await backend.handle(
			send(`${calendar}/working-hours`, 'PUT', {
				windows: [day(1), day(2)],
				holidayRegion: null
			})
		);
		expect(onWorkingHoursPauseSaved).not.toHaveBeenCalled();
		const saved = await json(
			await backend.handle(
				send(`${calendar}/working-hours`, 'PUT', {
					windows: [
						{ weekday: 1, start: '09:00', end: '12:00' },
						{ weekday: 1, start: '13:00', end: '17:00' },
						day(2)
					],
					holidayRegion: null
				})
			)
		);
		expect(saved.windows).toHaveLength(3);
		expect(onWorkingHoursPauseSaved).toHaveBeenCalledTimes(1);
		expect(
			(
				await json(
					await backend.handle(
						new Request(`${calendar}/working-hours`)
					)
				)
			).windows
		).toHaveLength(3);
	});

	it('keeps an absence in memory as a whole-day calendar entry and tells the run', async () => {
		const onAbsenceSaved = vi.fn();
		const backend = accepted({ onAbsenceSaved });

		const response = await backend.handle(
			send(endpoints.setAbsence, 'PUT', {
				absent: true,
				message: 'Urlaub',
				start: '2026-11-25',
				end: '2026-11-26'
			})
		);
		expect(response?.status).toBe(204);
		expect(onAbsenceSaved).toHaveBeenCalledTimes(1);
		const entries = await json(
			await backend.handle(new Request(`${calendar}/entries?${week}`))
		);
		expect(entries).toHaveLength(1);
		expect(entries[0]).toMatchObject({ type: 'ABSENCE', allDay: true });
		expect(new Date(entries[0].start)).toEqual(new Date(2026, 10, 25));
		expect(new Date(entries[0].end)).toEqual(new Date(2026, 10, 27));
	});

	it('blocks the absence and working-hours saves while practice drains instead of passing them on', async () => {
		const backend = accepted();
		for (const request of [
			send(endpoints.setAbsence, 'PUT', { absent: true, message: '' }),
			send(`${calendar}/working-hours`, 'PUT', { windows: [] })
		]) {
			await expect(
				backend.handle(request, undefined, {
					practiceAddressedOnly: true
				})
			).rejects.toBeInstanceOf(PracticeBlockedRequestError);
		}
		expect(backend.served).toHaveLength(0);
	});

	it('passes real ids on: a real conversation, blocker or appointment is never answered', async () => {
		const backend = accepted();
		for (const request of [
			send(endpoints.sessionAppointments(4711), 'POST', slot),
			send(`${appointments}/a-real-one/cancel`, 'POST'),
			send(`${calendar}/blockers/4711`, 'DELETE'),
			send(endpoints.sessionDirectInvitations(4711), 'POST', {})
		]) {
			expect(await backend.handle(request)).toBeNull();
		}
	});

	it('starts empty again on reset', async () => {
		const backend = accepted();
		await backend.handle(send(appointments, 'POST', slot));
		backend.reset();
		expect(
			await json(
				await backend.handle(new Request(`${calendar}/entries?${week}`))
			)
		).toEqual([]);
	});
});

describe('FakeRestBackend: the practice timeline (FE#2545)', () => {
	const scope = `scope:${PRACTICE_MAIN_ROOM_ID}|thread:main`;
	const list = `${endpoints.userDrafts}?page=0&perPage=200`;
	const single = `${endpoints.userDrafts}/single?scopeKey=${encodeURIComponent(scope)}`;
	const now = () => Date.parse('2026-11-25T10:00:00Z');
	const timeline = () => backendFor({ start: 'timeline', now });

	it('starts on the accepted case with one unsent practice draft to the advice seeker', async () => {
		const backend = timeline();
		expect(backend.getCase().session.status).toBe(2);
		const { items } = await json(await backend.handle(new Request(list)));
		expect(items).toEqual([
			{
				scopeKey: scope,
				text: script.texts.counsellorDraft,
				actionPath: practiceAcceptedSessionRoute(),
				title: script.cast.asker.displayName,
				sourceSessionId: PRACTICE_ENQUIRY_SESSION_ID,
				roomRef: PRACTICE_MAIN_ROOM_ID,
				threadRootId: null,
				updatedAt: '2026-11-25T09:55:00.000Z'
			}
		]);
		expect(PRACTICE_TIMELINE_DRAFT_SCOPE).toBe(scope);
		expect(
			await json(await backend.handle(new Request(single)))
		).toMatchObject({ text: script.texts.counsellorDraft });
	});

	it('continues and discards the draft in memory only', async () => {
		const backend = timeline();
		await backend.handle(
			send(
				`${endpoints.userDrafts}?scopeKey=${encodeURIComponent(scope)}`,
				'PATCH',
				{ text: `${script.texts.counsellorDraft} Gern.` }
			)
		);
		expect(
			await json(await backend.handle(new Request(single)))
		).toMatchObject({
			text: `${script.texts.counsellorDraft} Gern.`,
			// Stamped on save, as the server does: the Zeitstrahl sorts by it.
			updatedAt: '2026-11-25T10:00:00.000Z'
		});
		await backend.handle(
			send(
				`${endpoints.userDrafts}?scopeKey=${encodeURIComponent(scope)}`,
				'DELETE'
			)
		);
		expect(
			(await json(await backend.handle(new Request(list)))).items
		).toEqual([]);
		backend.reset();
		expect(
			(await json(await backend.handle(new Request(list)))).items
		).toHaveLength(1);
	});

	it('seeds no draft for the other starts, and keeps the event feed empty for the real provider', async () => {
		for (const start of [
			'enquiry',
			'acceptedCase',
			'liveChat',
			'groupCircle'
		] as const) {
			const backend = backendFor({ start });
			expect(
				(await json(await backend.handle(new Request(list)))).items
			).toEqual([]);
		}
		const { items, unreadCount } = await json(
			await timeline().handle(
				new Request(`${endpoints.eventNotifications}?page=0&perPage=20`)
			)
		);
		expect(items).toEqual([]);
		expect(unreadCount).toBe(0);
	});
});

describe('FakeRestBackend: the Supervision topic tour (FE#2545)', () => {
	const supervisorsUrl = `${endpoints.sessionBase}/${ID}/supervisors`;
	const colleagues = `${endpoints.calendarBase}/colleagues`;
	const meetings = `${endpoints.calendarBase}/colleague-appointments`;
	const slot = {
		start: '2026-11-26T09:00:00.000Z',
		end: '2026-11-26T10:00:00.000Z'
	};
	const acceptCase = (backend: ReturnType<typeof backendFor>) =>
		backend.handle(send(`${endpoints.sessionBase}/new/${ID}`, 'PUT'));
	const supervisorsOf = async (backend: ReturnType<typeof backendFor>) =>
		json(await backend.handle(new Request(supervisorsUrl)));

	it('starts on the open enquiry, without a supervisor', async () => {
		const backend = backendFor({ start: 'supervision' });

		expect(backend.getCase().session.status).toBe(1);
		expect(await supervisorsOf(backend)).toEqual([]);
		const feed = await json(
			await backend.handle(new Request(registeredFeed))
		);
		expect(feed.sessions[0].session.supervision).toBeUndefined();
	});

	it('attaches the practice standing supervisor on accept, like the real accept does', async () => {
		const onStandingSupervisorAssigned = vi.fn();
		const backend = backendFor({
			start: 'supervision',
			hooks: { onStandingSupervisorAssigned }
		});

		await acceptCase(backend);

		const supervisors = await supervisorsOf(backend);
		expect(supervisors).toEqual([
			expect.objectContaining({
				sessionId: ID,
				supervisorConsultantId: script.cast.supervisor.id,
				supervisorMatrixUserId: script.cast.supervisor.matrixUserId,
				matrixRoomId: PRACTICE_SUPERVISION_ROOM_ID
			})
		]);
		expect(supervisors[0].id).toBeLessThan(0);
		expect(onStandingSupervisorAssigned).toHaveBeenCalledOnce();
		// The list row carries the supervision marker (chip and row icon).
		const mine = await json(await backend.handle(new Request(mySessions)));
		expect(mine.sessions[0].session.supervision).toEqual({
			supervisedByMe: false,
			supervisorConsultantIds: [script.cast.supervisor.id],
			supervisorDisplayNames: [script.cast.supervisor.displayName]
		});
		// A second accept attaches nobody twice.
		await acceptCase(backend);
		expect(await supervisorsOf(backend)).toHaveLength(1);
		expect(onStandingSupervisorAssigned).toHaveBeenCalledOnce();
	});

	it('attaches nobody on accept in the other flows', async () => {
		const backend = backendFor({ start: 'enquiry' });
		await acceptCase(backend);
		expect(await supervisorsOf(backend)).toEqual([]);
	});

	it('offers the second practice supervisor and replaces the first in memory, in the same side room', async () => {
		const onSupervisorReplaced = vi.fn();
		const backend = backendFor({
			start: 'supervision',
			hooks: { onSupervisorReplaced }
		});
		await acceptCase(backend);
		const [robin] = await supervisorsOf(backend);

		const directory = await json(
			await backend.handle(
				new Request(
					`${endpoints.agencyConsultants}?agencyId=${PRACTICE_AGENCY_ID}`
				)
			)
		);
		expect(
			directory
				.filter((consultant: any) => consultant.isSupervisor)
				.map((consultant: any) => consultant.consultantId)
		).toEqual([script.cast.supervisor.id, script.cast.secondSupervisor.id]);

		const replaced = await json(
			await backend.handle(
				send(`${supervisorsUrl}/${robin.id}`, 'PUT', {
					supervisorConsultantId: script.cast.secondSupervisor.id,
					notes: 'Urlaubsvertretung',
					notifyClient: true
				})
			)
		);

		expect(replaced).toMatchObject({
			supervisorConsultantId: script.cast.secondSupervisor.id,
			supervisorMatrixUserId: script.cast.secondSupervisor.matrixUserId,
			matrixRoomId: PRACTICE_SUPERVISION_ROOM_ID,
			notes: 'Urlaubsvertretung',
			// as UserService answers: the free-text note is the justification
			justification: 'Urlaubsvertretung'
		});
		expect(replaced.id).toBeLessThan(0);
		expect(await supervisorsOf(backend)).toEqual([replaced]);
		expect(onSupervisorReplaced).toHaveBeenCalledWith(robin, replaced);
		const mine = await json(await backend.handle(new Request(mySessions)));
		expect(
			mine.sessions[0].session.supervision.supervisorDisplayNames
		).toEqual([script.cast.secondSupervisor.displayName]);
	});

	it('replaces nobody with a person who is not a practice supervisor, and passes real ids on', async () => {
		const onSupervisorReplaced = vi.fn();
		const backend = backendFor({
			start: 'supervision',
			hooks: { onSupervisorReplaced }
		});
		await acceptCase(backend);
		const [robin] = await supervisorsOf(backend);

		expect(
			(
				await backend.handle(
					send(`${supervisorsUrl}/${robin.id}`, 'PUT', {
						supervisorConsultantId: 'a-real-consultant'
					})
				)
			)?.status
		).toBe(204);
		expect(
			await backend.handle(
				send(`${endpoints.sessionBase}/4711/supervisors/1`, 'PUT', {
					supervisorConsultantId: script.cast.secondSupervisor.id
				})
			)
		).toBeNull();
		expect(await supervisorsOf(backend)).toEqual([robin]);
		expect(onSupervisorReplaced).not.toHaveBeenCalled();
	});

	it('names the case supervisors as the calendar reach, nobody before', async () => {
		const backend = backendFor({ start: 'supervision' });
		expect(
			(await json(await backend.handle(new Request(colleagues))))
				.colleagues
		).toEqual([]);

		await acceptCase(backend);

		expect(
			(await json(await backend.handle(new Request(colleagues))))
				.colleagues
		).toEqual([
			{
				id: script.cast.supervisor.id,
				displayName: script.cast.supervisor.displayName,
				agencyName: script.names.agency,
				relation: 'SAME_AGENCY',
				internalChat: true
			}
		]);
	});

	it('edits the saved practice meeting in place without booking it twice', async () => {
		const onSupervisorAppointmentBooked = vi.fn();
		let clock = Date.parse(slot.start) - 86400000;
		const backend = backendFor({
			start: 'supervision',
			now: () => clock,
			hooks: { onSupervisorAppointmentBooked }
		});
		await acceptCase(backend);
		const colleagueId = script.cast.supervisor.id;
		const booked = await json(
			await backend.handle(
				send(meetings, 'POST', { colleagueId, ...slot, kind: 'PHONE' })
			)
		);
		const changes = {
			start: '2026-11-27T09:00:00.000Z',
			end: '2026-11-27T10:00:00.000Z',
			kind: 'VIDEO'
		};
		const url = meetings + '/' + booked.id;
		const saved = await json(
			await backend.handle(
				send(url, 'PUT', { ...changes, colleagueIds: [colleagueId] })
			)
		);
		expect(saved).toEqual({ ...booked, ...changes });
		const denied = await backend.handle(
			send(url, 'PUT', { ...slot, colleagueIds: ['outside'] })
		);
		expect(denied?.ok).toBe(false);
		clock = Date.parse(changes.start);
		const stale = await backend.handle(
			send(url, 'PUT', { ...changes, colleagueIds: [colleagueId] })
		);
		expect(stale?.status).toBe(409);

		const list = await json(
			await backend.handle(
				new Request(
					endpoints.calendarBase +
						'/entries?from=2026-11-23&to=2026-11-30'
				)
			)
		);
		expect(list).toEqual([saved]);
		expect(onSupervisorAppointmentBooked).toHaveBeenCalledOnce();
		expect(
			await backend.handle(
				send(meetings + '/real-id', 'PUT', {
					...changes,
					colleagueIds: [colleagueId]
				})
			)
		).toBeNull();
	});

	it('retains both assigned practice supervisors across a team booking and edit', async () => {
		const onSupervisorAppointmentBooked = vi.fn();
		const clock = Date.parse(slot.start) - 86400000;
		const backend = backendFor({
			start: 'supervision',
			now: () => clock,
			hooks: { onSupervisorAppointmentBooked }
		});
		await acceptCase(backend);
		const colleagueIds = [
			script.cast.supervisor.id,
			script.cast.secondSupervisor.id
		];
		await backend.handle(
			send(supervisorsUrl, 'POST', {
				supervisorConsultantId: colleagueIds[1],
				notes: 'Team'
			})
		);
		const booked = await json(
			await backend.handle(
				send(meetings, 'POST', { colleagueIds, ...slot, kind: 'VIDEO' })
			)
		);
		const roster = [
			script.cast.supervisor,
			script.cast.secondSupervisor
		].map((p) => ({
			id: p.id,
			displayName: p.displayName,
			status: 'PENDING'
		}));
		expect(booked.invitees).toEqual(roster);
		const update = await json(
			await backend.handle(
				send(meetings + '/' + booked.id, 'PUT', {
					colleagueIds,
					...slot,
					kind: 'PHONE'
				})
			)
		);
		expect(update).toMatchObject({
			id: booked.id,
			kind: 'PHONE',
			invitees: roster
		});
		expect(onSupervisorAppointmentBooked).toHaveBeenCalledOnce();
	});
	it('books an appointment with the case supervisor in memory, without an internal chat, and tells the run', async () => {
		const onSupervisorAppointmentBooked = vi.fn();
		const backend = backendFor({
			start: 'supervision',
			hooks: { onSupervisorAppointmentBooked }
		});
		await acceptCase(backend);

		const entry = await json(
			await backend.handle(
				send(meetings, 'POST', {
					colleagueId: script.cast.supervisor.id,
					...slot,
					kind: 'PHONE'
				})
			)
		);

		expect(entry).toMatchObject({
			type: 'APPOINTMENT',
			...slot,
			kind: 'PHONE',
			colleagueId: script.cast.supervisor.id,
			colleagueName: script.cast.supervisor.displayName,
			colleagueStatus: 'PENDING'
		});
		expect(entry.id).toMatch(/^practice-/);
		// No private chat of the two: the notice goes to the supervision room only.
		expect(entry.chatId ?? null).toBeNull();
		expect(entry.matrixRoomId ?? null).toBeNull();
		expect(onSupervisorAppointmentBooked).toHaveBeenCalledWith(entry);
		const week = `from=${encodeURIComponent('2026-11-23T00:00:00.000Z')}&to=${encodeURIComponent('2026-11-30T00:00:00.000Z')}`;
		expect(
			await json(
				await backend.handle(
					new Request(`${endpoints.calendarBase}/entries?${week}`)
				)
			)
		).toEqual([entry]);
		// Not an appointment with the advice seeker.
		expect(
			await json(
				await backend.handle(
					new Request(endpoints.upcomingAppointments)
				)
			)
		).toEqual([]);
		expect(
			await json(
				await backend.handle(
					new Request(endpoints.sessionAppointments(ID))
				)
			)
		).toEqual([]);
	});

	it('books nothing with somebody who does not supervise the practice case', async () => {
		const onSupervisorAppointmentBooked = vi.fn();
		const backend = backendFor({
			start: 'supervision',
			hooks: { onSupervisorAppointmentBooked }
		});
		await acceptCase(backend);

		expect(
			(
				await backend.handle(
					send(meetings, 'POST', {
						colleagueId: 'a-real-colleague',
						...slot,
						kind: 'VIDEO'
					})
				)
			)?.status
		).toBe(204);
		expect(onSupervisorAppointmentBooked).not.toHaveBeenCalled();
	});

	it('keeps the supervisor appointment out of the enquiry appointment writes', async () => {
		const onAppointmentCancelled = vi.fn();
		const onInvitationCreated = vi.fn();
		const backend = backendFor({
			start: 'supervision',
			hooks: { onAppointmentCancelled, onInvitationCreated }
		});
		await acceptCase(backend);
		const robins = await json(
			await backend.handle(
				send(meetings, 'POST', {
					colleagueId: script.cast.supervisor.id,
					...slot,
					kind: 'VIDEO'
				})
			)
		);
		const enquiryAppointments = endpoints.sessionAppointments(ID);

		expect(
			await backend.handle(
				send(`${enquiryAppointments}/${robins.id}`, 'PUT', {
					startTime: '2026-11-27T09:00:00.000Z',
					endTime: '2026-11-27T10:00:00.000Z'
				})
			)
		).toBeNull();
		expect(
			await backend.handle(
				send(`${enquiryAppointments}/${robins.id}/cancel`, 'POST')
			)
		).toBeNull();
		expect(
			(
				await backend.handle(
					send(endpoints.sessionDirectInvitations(ID), 'POST', {
						appointmentId: robins.id
					})
				)
			)?.status
		).toBe(204);
		expect(onAppointmentCancelled).not.toHaveBeenCalled();
		expect(onInvitationCreated).not.toHaveBeenCalled();
		const week = `from=${encodeURIComponent('2026-11-23T00:00:00.000Z')}&to=${encodeURIComponent('2026-11-30T00:00:00.000Z')}`;
		expect(
			await json(
				await backend.handle(
					new Request(`${endpoints.calendarBase}/entries?${week}`)
				)
			)
		).toEqual([robins]);
	});

	it('blocks the supervisor appointment POST while the practice drains, so it never reaches the real backend', async () => {
		const onSupervisorAppointmentBooked = vi.fn();
		const backend = backendFor({
			start: 'supervision',
			hooks: { onSupervisorAppointmentBooked }
		});
		await acceptCase(backend);

		await expect(
			backend.handle(
				send(meetings, 'POST', {
					colleagueId: script.cast.supervisor.id,
					...slot,
					kind: 'VIDEO'
				}),
				undefined,
				{ practiceAddressedOnly: true }
			)
		).rejects.toBeInstanceOf(PracticeBlockedRequestError);
		expect(onSupervisorAppointmentBooked).not.toHaveBeenCalled();
		// Reads that are not the practice's still go to the real backend.
		expect(
			await backend.handle(new Request(colleagues), undefined, {
				practiceAddressedOnly: true
			})
		).toBeNull();
	});

	it('starts without supervisor and appointment again on reset', async () => {
		const backend = backendFor({ start: 'supervision' });
		await acceptCase(backend);
		await backend.handle(
			send(meetings, 'POST', {
				colleagueId: script.cast.supervisor.id,
				...slot,
				kind: 'VIDEO'
			})
		);
		backend.reset();
		expect(await supervisorsOf(backend)).toEqual([]);
		expect(backend.getCase().session.status).toBe(1);
	});
});
