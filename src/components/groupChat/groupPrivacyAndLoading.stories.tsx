import * as React from 'react';
import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, userEvent, waitFor, within } from 'storybook/test';
import { Box } from '@mui/material';
import {
	LegalLinksContext,
	TProvidedLegalLink
} from '../../globalState/provider/LegalLinksProvider';
import { AgencySpecificContext, UserDataContext } from '../../globalState';
import { Stage } from '../stage/stage';
import { RegistrationHandover } from '../app/registrationLoader/RegistrationHandover';
import { GlobalComponentContext } from '../../globalState/provider/GlobalComponentContext';
import { useGroupJoinHandoverCopy } from './groupJoinHandoverCopy';
import { expectWaitingRoomLayout } from '../app/registrationLoader/waitingRoomLayoutContract';
import { GroupWaitingRoom } from './entryRoom/GroupWaitingRoom';
import { EntryRoomLoading } from './entryRoom/GroupEntryRoom';
import { GroupConsentGate } from './consent/GroupConsentGate';
import { SessionMenu } from '../sessionMenu/SessionMenu';
import { SessionHeaderComponent } from '../sessionHeader/SessionHeaderComponent';
import {
	buildGroupStageListItem,
	GROUP_STAGE_CHAT_ID,
	GROUP_STAGE_ROOM_ID,
	GroupChatStage
} from './groupChatStageStoryShell';
import './joinChat.styles';
import { ChatStageProviders } from '../chatStage/__storybook__/ChatStageProviders';
import {
	stageRoute,
	stageSession
} from '../chatStage/__storybook__/chatStageFixtures';
import {
	desktop1440Globals,
	phone390Globals
} from '../message/messageStoryShell';
import '../sessionMenu/sessionMenu.styles.scss';

/**
 * # Self-help group: privacy and the words while joining (#1499)
 *
 * Frank, 23.09.2026, on the two follow-ups:
 *
 * 1. **Privacy statement.** "ja, für die nicht registrierten, und dann sollte
 *    sie wie jeder Chatraum auch über das Menü einsehbar sein, und Impressum".
 *    A client whose agreement is not on record agrees to the statement of the
 *    Beratungsstelle that runs the group before the first message (ADR-022
 *    gate 2). Datenschutz and Impressum are reachable from a menu wherever a
 *    group participant is — the running room and, on a phone, the waiting
 *    room.
 * 2. **While joining.** The screen that bridges the registration still spoke
 *    about a counselling enquiry ("Antwort in 2 Arbeitstagen", "Anfrage
 *    schreiben"). A group join opens no enquiry, so it now shows the group's
 *    three cards.
 *
 * Every story is the production component; only the data is fixture.
 */
const meta: Meta = {
	title: 'Group chat/Privacy and joining (#1499)',
	parameters: { layout: 'fullscreen' }
};

export default meta;
type Story = StoryObj;

const legalLinks: TProvidedLegalLink[] = [
	{
		label: 'login.legal.infoText.dataprotection',
		registration: true,
		getUrl: () => 'https://oriso.example/datenschutz'
	} as TProvidedLegalLink,
	{
		label: 'login.legal.infoText.impressum',
		registration: true,
		getUrl: () => 'https://oriso.example/impressum'
	} as TProvidedLegalLink
];

const StageProviders = ({ children }: { children: React.ReactNode }) => (
	<LegalLinksContext.Provider value={legalLinks}>
		<AgencySpecificContext.Provider
			value={{ specificAgency: null, setSpecificAgency: () => undefined }}
		>
			<GlobalComponentContext.Provider value={{ Stage }}>
				<Box sx={{ minHeight: '100vh' }}>{children}</Box>
			</GlobalComponentContext.Provider>
		</AgencySpecificContext.Provider>
	</LegalLinksContext.Provider>
);

/* ---------------------------------------------------------------------------
   2 — while joining
   --------------------------------------------------------------------------- */

/* Both render what `Registration` shows from the click on: the waiting
   room with its own frame (#1219). "Before" is the counselling copy the group
   join used to show by mistake; "after" is the group's own. */
const JoiningBefore = () => (
	<StageProviders>
		<RegistrationHandover
			ready={false}
			forcedState="preparing"
			onEnter={() => undefined}
		/>
	</StageProviders>
);

const JoiningAfterScreen = () => {
	const copy = useGroupJoinHandoverCopy();
	return (
		<RegistrationHandover
			ready={false}
			forcedState="preparing"
			onEnter={() => undefined}
			copy={copy}
		/>
	);
};

const JoiningAfter = () => (
	<StageProviders>
		<JoiningAfterScreen />
	</StageProviders>
);

const expectGroupWords = async (canvasElement: HTMLElement) => {
	const canvas = within(canvasElement);
	await expect(await canvas.findByText('Bitte nur mit Alias')).toBeVisible();
	await expect(canvas.queryByText('Antwort in 2 Arbeitstagen')).toBeNull();
	await expect(canvas.queryByText('Anfrage schreiben')).toBeNull();
	await expectWaitingRoomLayout(canvasElement);
};

export const JoiningBefore1440: Story = {
	name: '2 · Joining — before (counselling words) · 1440',
	globals: desktop1440Globals,
	render: () => <JoiningBefore />,
	play: async ({ canvasElement }) => expectWaitingRoomLayout(canvasElement)
};

export const JoiningAfter1440: Story = {
	name: '2 · Joining — after (group words) · 1440',
	globals: desktop1440Globals,
	render: () => <JoiningAfter />,
	play: async ({ canvasElement }) => expectGroupWords(canvasElement)
};

export const JoiningBefore390: Story = {
	name: '2 · Joining — before (counselling words) · 390',
	globals: phone390Globals,
	render: () => <JoiningBefore />,
	play: async ({ canvasElement }) => expectWaitingRoomLayout(canvasElement)
};

export const JoiningAfter390: Story = {
	name: '2 · Joining — after (group words) · 390',
	globals: phone390Globals,
	render: () => <JoiningAfter />,
	play: async ({ canvasElement }) => expectGroupWords(canvasElement)
};

/* ---------------------------------------------------------------------------
   1a — the privacy gate before the first message
   --------------------------------------------------------------------------- */

/**
 * The gate over the real group room: navigation, list column and the group's
 * room behind the dialog's scrim, as the other #1499 stages frame it. The
 * room behind is the waiting-room stage fixture. Storybook has no agency
 * service, so the sentence is the platform's — the fallback when the group's
 * department cannot be told; with a department that has its own wording, that
 * wording stands here.
 */
/* Plain labels: the gate renders its sentence with `renderToString`, outside
   the story's locale provider, so i18n keys would come out in English. */
const gateLegalLinks: TProvidedLegalLink[] = [
	{
		label: 'Datenschutzerklärung',
		registration: true,
		getUrl: () => 'https://oriso.example/datenschutz'
	} as TProvidedLegalLink,
	{
		label: 'Impressum',
		registration: true,
		getUrl: () => 'https://oriso.example/impressum'
	} as TProvidedLegalLink
];

const groupRoomRoute = {
	router: {
		initialPath: `/sessions/consultant/sessionView/${GROUP_STAGE_ROOM_ID}/${GROUP_STAGE_CHAT_ID}`
	}
};

/** The running group a member enters before agreeing, as the session
    renders it: header, then the gate where messages and composer would be. */
const GateOverGroupRoom = ({ layout }: { layout: 'desktop' | 'mobile' }) => {
	const stopOrLeaveRef = React.useRef(false);
	const listItem = React.useMemo(() => {
		const item = buildGroupStageListItem(-15 * 60);
		return {
			...item,
			chat: { ...item.chat, active: true, subscribed: true }
		} as typeof item;
	}, []);
	return (
		<GroupChatStage listItem={listItem} layout={layout}>
			<div className="session">
				<SessionHeaderComponent
					isJoinGroupChatView={false}
					bannedUsers={[]}
					hasUserInitiatedStopOrLeaveRequest={stopOrLeaveRef}
				/>
				<div className="session__content session__content--groupConsentGate">
					<LegalLinksContext.Provider value={gateLegalLinks}>
						<GroupConsentGate
							agencyId={null}
							onAccepted={() => undefined}
						/>
					</LegalLinksContext.Provider>
				</div>
			</div>
		</GroupChatStage>
	);
};

const expectGate = async (canvasElement: HTMLElement) => {
	const body = within(canvasElement.ownerDocument.body);
	// Since #1689: the waiting room's consent panel in the bar, no dialog.
	const gate = await body.findByTestId('group-consent-gate');
	await expect(body.queryByRole('dialog')).toBeNull();
	await waitFor(() =>
		expect(body.getByText('Bevor Sie schreiben')).toBeVisible()
	);
	await expect(body.queryByText(/beratende Person einen Chat/)).toBeNull();
	await expect(getComputedStyle(gate).fontFamily).toMatch(/Inter/);
	// A real checkbox bound to the sentence, a full-size primary action.
	await expect(body.getByRole('checkbox')).toBeInTheDocument();
	const accept = body.getByRole('button', { name: 'Einverstanden' });
	await expect(accept.getBoundingClientRect().height).toBeGreaterThanOrEqual(
		40
	);
	await expect(body.getByRole('button', { name: 'Ablehnen' })).toBeVisible();
	// Where the composer would be: the bar sits at the foot of the gate.
	await expect(
		gate.getBoundingClientRect().bottom -
			accept.getBoundingClientRect().bottom
	).toBeLessThan(120);
};

export const PrivacyGate1440: Story = {
	name: '1a · Group room — privacy gate before the first message · 1440',
	parameters: groupRoomRoute,
	globals: desktop1440Globals,
	render: () => <GateOverGroupRoom layout="desktop" />,
	play: async ({ canvasElement }) => expectGate(canvasElement)
};

export const PrivacyGate390: Story = {
	name: '1a · Group room — privacy gate before the first message · 390',
	parameters: groupRoomRoute,
	globals: phone390Globals,
	render: () => <GateOverGroupRoom layout="mobile" />,
	play: async ({ canvasElement }) => expectGate(canvasElement)
};

/* The agency's own sentence as dev serves it on the public path: the
   endpoint cannot resolve `{{Thema}}` without a token and leaves it raw. */
const SENTENCE_FROM_SERVER =
	'Ich habe die {{legal_links}} zur Kenntnis genommen. Thema: {{Thema}}, Beratungsstelle: {{Beratungsstelle}}.';

const installLegalBoundary = () => {
	const originalFetch = globalThis.fetch;
	const json = (body: unknown) =>
		new Response(JSON.stringify(body), {
			status: 200,
			headers: { 'Content-Type': 'application/json' }
		});
	const boundary: typeof fetch = async (input, init) => {
		const path = new URL(new Request(input, init).url).pathname;
		if (path === '/service/agencies/2')
			return json([
				{ id: 2, name: 'Advice center Lichteberg', topicIds: [14] }
			]);
		if (path === '/service/agencies/2/topics/14/legal')
			return json({
				dpp: {
					content: '<p>Datenschutz</p>',
					consentText: SENTENCE_FROM_SERVER,
					versionId: 15
				},
				imprint: { content: '<p>Impressum</p>', consentText: null }
			});
		if (path === '/service/topic/public')
			return json([{ id: 14, name: 'Schulden' }]);
		return originalFetch(input, init);
	};
	globalThis.fetch = boundary;
	return () => {
		if (globalThis.fetch === boundary) globalThis.fetch = originalFetch;
	};
};

const GateWithAgencySentence = () => (
	<LegalLinksContext.Provider value={gateLegalLinks}>
		<GroupConsentGate agencyId={2} onAccepted={() => undefined} />
	</LegalLinksContext.Provider>
);

const expectFilledSentence = async (canvasElement: HTMLElement) => {
	const gate = await within(canvasElement.ownerDocument.body).findByTestId(
		'group-consent-gate'
	);
	await waitFor(() =>
		expect(gate.textContent).toContain(
			'Thema: Schulden, Beratungsstelle: Advice center Lichteberg.'
		)
	);
	await expect(gate.textContent).not.toMatch(/\{\{|\}\}/);
};

export const PrivacyGateFilledPlaceholders1440: Story = {
	name: '1a · Privacy gate — topic and agency filled, no raw placeholder · 1440',
	globals: desktop1440Globals,
	beforeEach: installLegalBoundary,
	render: () => <GateWithAgencySentence />,
	play: async ({ canvasElement }) => expectFilledSentence(canvasElement)
};

export const PrivacyGateFilledPlaceholders390: Story = {
	name: '1a · Privacy gate — topic and agency filled, no raw placeholder · 390',
	globals: phone390Globals,
	beforeEach: installLegalBoundary,
	render: () => <GateWithAgencySentence />,
	play: async ({ canvasElement }) => expectFilledSentence(canvasElement)
};

/* ---------------------------------------------------------------------------
   1b — Datenschutz and Impressum from a menu
   --------------------------------------------------------------------------- */

const NOW = Date.UTC(2026, 8, 4, 14, 0, 0);

const WaitingRoom = ({ showTopic = true }: { showTopic?: boolean }) => (
	<StageProviders>
		<GroupWaitingRoom
			topicName={showTopic ? 'Trauerbegleitung' : undefined}
			agencyName="Caritas Berlin, Selbsthilfegruppe Trauer"
			agencyId={null}
			plannedStart={new Date(NOW + 3 * 24 * 3600e3 + 5 * 3600e3)}
			eventId={20}
			welcomeText="Schön, dass Sie da sind."
			rules={['Was hier gesagt wird, bleibt hier.']}
			active={false}
			onJoin={() => undefined}
			nowMs={NOW}
		/>
	</StageProviders>
);

export const WaitingRoom1440: Story = {
	name: '1b · Client waiting room — legal links in the stage · 1440',
	globals: desktop1440Globals,
	render: () => <WaitingRoom />
};

/* Before the privacy statement is agreed to, `GroupEntryRoom` hands the
   waiting room no topic: it is left out, not greyed (#1499). */
export const WaitingRoomBeforeConsentNoTopic1440: Story = {
	name: '1b · Client waiting room — topic hidden before consent · 1440',
	globals: desktop1440Globals,
	render: () => <WaitingRoom showTopic={false} />,
	play: async ({ canvasElement }) => {
		const canvas = within(canvasElement);
		await canvas.findAllByText(/Caritas Berlin/);
		await expect(canvas.queryAllByText('Trauerbegleitung')).toHaveLength(0);
	}
};

export const WaitingRoomAfterConsentShowsTopic1440: Story = {
	name: '1b · Client waiting room — topic shown after consent · 1440',
	globals: desktop1440Globals,
	render: () => <WaitingRoom />,
	play: async ({ canvasElement }) => {
		const topics =
			await within(canvasElement).findAllByText('Trauerbegleitung');
		await expect(topics.length).toBeGreaterThan(0);
	}
};

/* #2237 (Frank, 2026-11-12): in a video group the person agrees while
   waiting, even before the start. Then the bar says they are signed in and
   waits: the moderator's "Reinlassen" in the call opens chat and call. */
export const WaitingForAdmission1440: Story = {
	name: '1c · Video group — agreed, waiting to be let in (#2237) · 1440',
	globals: desktop1440Globals,
	render: () => (
		<StageProviders>
			<GroupWaitingRoom
				topicName="Trauerbegleitung"
				agencyName="Caritas Berlin, Selbsthilfegruppe Trauer"
				agencyId={null}
				plannedStart={new Date(NOW + 10 * 60e3)}
				eventId={20}
				welcomeText="Schön, dass Sie da sind."
				rules={['Was hier gesagt wird, bleibt hier.']}
				active={false}
				openBeforeStart
				admissionWaiting="Sobald die Gruppenleitung Sie hereinlässt, öffnen sich Chat und Anruf von selbst."
				onJoin={() => undefined}
				nowMs={NOW}
			/>
		</StageProviders>
	),
	play: async ({ canvasElement }) => {
		const canvas = within(canvasElement);
		await canvas.findByText(/Sobald die Gruppenleitung Sie hereinlässt/);
		await expect(
			canvasElement.querySelector('[data-testid="group-entry-join"]')
		).toBeDisabled();
	}
};

/* Live circle, 4 Dec 2026 (FE#2812): nobody joins a circle before it
   starts. A person who pressed "Beitreten" early is signed up and waits;
   they enter by themselves once the moderation starts the circle. */
export const WaitingForStart1440: Story = {
	name: '1c · Text group — signed up, waiting for the start (FE#2812) · 1440',
	globals: desktop1440Globals,
	render: () => (
		<StageProviders>
			<GroupWaitingRoom
				topicName="Trauerbegleitung"
				agencyName="Caritas Berlin, Selbsthilfegruppe Trauer"
				agencyId={null}
				plannedStart={new Date(NOW + 10 * 60e3)}
				eventId={20}
				welcomeText="Schön, dass Sie da sind."
				rules={['Was hier gesagt wird, bleibt hier.']}
				active={false}
				openBeforeStart
				admissionWaiting="Angemeldet. Sobald die Gruppe beginnt, kommen Sie automatisch hinein."
				onJoin={() => undefined}
				nowMs={NOW}
			/>
		</StageProviders>
	),
	play: async ({ canvasElement }) => {
		const canvas = within(canvasElement);
		await canvas.findByText(/Sobald die Gruppe beginnt/);
		await expect(
			canvasElement.querySelector('[data-testid="group-entry-join"]')
		).toBeDisabled();
		await expectWaitingRoomLayout(canvasElement);
	}
};

/* #2237 (Frank, 2026-11-12): after a minute of waiting in a running group,
   the greyed-out button gives way to "the session is running, you will be
   let in shortly". */
export const WaitingOverAMinute1440: Story = {
	name: '1c · Video group — running, waited a minute (#2237) · 1440',
	globals: desktop1440Globals,
	render: () => (
		<StageProviders>
			<GroupWaitingRoom
				topicName="Trauerbegleitung"
				agencyName="Caritas Berlin, Selbsthilfegruppe Trauer"
				agencyId={null}
				plannedStart={new Date(NOW - 5 * 60e3)}
				eventId={20}
				welcomeText="Schön, dass Sie da sind."
				rules={['Was hier gesagt wird, bleibt hier.']}
				active
				openBeforeStart
				admissionWaiting="Sobald die Gruppenleitung Sie hereinlässt, öffnen sich Chat und Anruf von selbst."
				admissionSoon="Die Sitzung läuft. Die Gruppenleitung weiß, dass Sie warten, und lässt Sie gleich herein."
				onJoin={() => undefined}
				nowMs={NOW}
			/>
		</StageProviders>
	),
	play: async ({ canvasElement }) => {
		const canvas = within(canvasElement);
		await canvas.findByTestId('group-entry-admission-soon');
		await expect(
			canvasElement.querySelector('[data-testid="group-entry-join"]')
		).toBeNull();
	}
};

/* #2237: before agreeing, a video group's "Beitreten" is open ahead of the
   start, so the person can agree and wait. */
export const VideoGroupOpenBeforeStart1440: Story = {
	name: '1c · Video group — "Beitreten" open before the start (#2237) · 1440',
	globals: desktop1440Globals,
	render: () => (
		<StageProviders>
			<GroupWaitingRoom
				topicName="Trauerbegleitung"
				agencyName="Caritas Berlin, Selbsthilfegruppe Trauer"
				agencyId={null}
				plannedStart={new Date(NOW + 10 * 60e3)}
				eventId={20}
				welcomeText="Schön, dass Sie da sind."
				rules={['Was hier gesagt wird, bleibt hier.']}
				active={false}
				openBeforeStart
				onJoin={() => undefined}
				nowMs={NOW}
			/>
		</StageProviders>
	),
	play: async ({ canvasElement }) => {
		await waitFor(() =>
			expect(
				canvasElement.querySelector('[data-testid="group-entry-join"]')
			).toBeEnabled()
		);
	}
};

/* While the group loads, the room already stands with its bar and a gate
   that waits without a fill: nothing grows in once the data is there. */
export const EntryRoomLoading1440: Story = {
	name: '1b · Client entry room — loading · 1440',
	globals: desktop1440Globals,
	render: () => (
		<StageProviders>
			<EntryRoomLoading />
		</StageProviders>
	),
	play: async ({ canvasElement }) => {
		await expectWaitingRoomLayout(canvasElement);
		const gate =
			canvasElement.ownerDocument.querySelector<HTMLButtonElement>(
				'[data-cy="group-entry-loading-gate"]'
			);
		await expect(gate?.disabled).toBe(true);
	}
};

export const WaitingRoomLegalMenu390: Story = {
	name: '1b · Client waiting room — legal menu in the phone bar · 390',
	globals: phone390Globals,
	render: () => <WaitingRoom />,
	play: async ({ canvasElement }) => {
		const canvas = within(canvasElement);
		await userEvent.click(
			await canvas.findByRole('button', { name: 'Rechtliches' })
		);
		const body = within(canvasElement.ownerDocument.body);
		const privacy = await body.findByRole('menuitem', {
			name: /Datenschutz/
		});
		// The menu grows in; wait for the end of its transition.
		await waitFor(() => expect(privacy).toBeVisible());
		await expect(
			body.getByRole('menuitem', { name: /Impressum/ })
		).toBeVisible();
	}
};

const clientUserData = {
	userId: 'client-1',
	userName: 'ente_yuki_7984',
	grantedAuthorities: ['AUTHORIZATION_USER_DEFAULT'],
	userRoles: ['USER'],
	dataPrivacyConfirmation: '2026-09-23T10:00:00Z'
} as any;

const groupSession = () => {
	const session = stageSession();
	return {
		...session,
		isGroup: true,
		isSession: false,
		item: { ...session.item, active: true, subscribed: true }
	} as typeof session;
};

const RunningGroupMenu = () => (
	<ChatStageProviders activeSession={groupSession()}>
		<LegalLinksContext.Provider value={legalLinks}>
			<UserDataContext.Provider
				value={
					{
						userData: clientUserData,
						setUserData: () => undefined,
						reloadUserData: async () => clientUserData
					} as any
				}
			>
				<div
					style={{
						position: 'relative',
						padding: 24,
						minHeight: 520
					}}
				>
					<SessionMenu
						hasUserInitiatedStopOrLeaveRequest={{ current: false }}
						isAskerInfoAvailable={false}
					/>
				</div>
			</UserDataContext.Provider>
		</LegalLinksContext.Provider>
	</ChatStageProviders>
);

const openMenuAndExpectLegal = async (canvasElement: HTMLElement) => {
	const trigger =
		canvasElement.querySelector<HTMLElement>(
			'.sessionMenu__icon--desktop'
		) ?? canvasElement.querySelector<HTMLElement>('.sessionMenu__icon');
	await userEvent.click(trigger!);
	// The session menu renders through a portal into the body (#1465).
	const legalMenu = () =>
		canvasElement.ownerDocument.querySelector(
			'.legalInformationLinks--menu'
		);
	await waitFor(() =>
		expect(legalMenu()?.textContent).toMatch(/Datenschutz/)
	);
	await expect(legalMenu()?.textContent).toMatch(/Impressum/);
};

export const RunningGroupClientMenu1440: Story = {
	name: '1b · Running group — client menu keeps Datenschutz and Impressum · 1440',
	globals: desktop1440Globals,
	parameters: { router: { initialPath: stageRoute } },
	render: () => <RunningGroupMenu />,
	play: async ({ canvasElement }) => openMenuAndExpectLegal(canvasElement)
};
