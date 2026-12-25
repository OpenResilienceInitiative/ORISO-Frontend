import i18n from 'i18next';
import * as React from 'react';
import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, fn, userEvent, waitFor, within } from 'storybook/test';
import type { CallParty } from '../callParty';
import { avatarFileOfId } from '../../../utils/avatarChoice';
import { ALL_ANIMAL_FILES } from '../../../utils/anonName/engine';
import { IncomingCallCard } from './IncomingCallCard';
import { MinimizedCallDock } from './MinimizedCallDock';
import { DOCK_STORAGE_KEY } from './dockPosition';

/**
 * Design proposal (FE#1904): the incoming call and the minimized running
 * call, in the call stage's language. Not wired into `GroupCallWidget` yet —
 * production keeps the old popup until Frank has approved this.
 *
 * Each state renders over a sample app page so the stacking can be judged:
 * the surfaces are portalled to `<body>`. The dock sits above the shell and
 * below dialogs; a ringing card sits above everything.
 */

/** A counsellor as an advice seeker sees them: initials on primary. */
const counsellor: CallParty = {
	name: 'Frau Keller',
	avatar: {
		userId: '@keller:matrix.storybook.test',
		username: 'keller',
		displayName: 'Frau Keller',
		avatarDisplayName: 'Anna Keller',
		choice: { kind: 'initials' }
	}
};

/** An advice seeker as a counsellor sees them: their animal and colour. */
const seeker: CallParty = {
	name: 'ruhiger Fuchs 432',
	avatar: {
		userId: '@fuchs432:matrix.storybook.test',
		username: 'fuchs432',
		displayName: 'ruhiger Fuchs 432',
		choice: {
			kind: 'animal',
			file: avatarFileOfId('fox') ?? ALL_ANIMAL_FILES[0]
		}
	}
};

const SampleAppPage: React.FC = () => (
	<div
		aria-hidden="true"
		className="sample-app-page"
		style={{
			// Its own stacking context, as the app shell has one.
			position: 'relative',
			zIndex: 0,
			minHeight: '100vh',
			background: 'var(--m3-surface-container-low, #f6f3f3)',
			fontFamily: 'Inter, sans-serif',
			color: '#1a1c1e'
		}}
	>
		<div
			style={{
				height: 64,
				display: 'flex',
				alignItems: 'center',
				padding: '0 20px',
				background: '#fff',
				boxShadow: '0 1px 2px rgba(0,0,0,.08)',
				fontSize: 18,
				fontWeight: 500
			}}
		>
			Meine Beratungen
		</div>
		<div style={{ padding: 16, display: 'grid', gap: 12, maxWidth: 720 }}>
			{[
				['Suchtberatung · Gruppe', 'Läuft gerade — 4 Teilnehmende'],
				[
					'Frau Keller · Schuldnerberatung',
					'Ich schicke Ihnen den Link …'
				],
				['wacher Igel 118', 'Danke für gestern — hat geholfen.'],
				['Erziehungsberatung', 'Termin am Donnerstag, 10:00']
			].map(([title, line]) => (
				<div
					key={title}
					style={{
						background: '#fff',
						borderRadius: 12,
						padding: '14px 16px'
					}}
				>
					<div style={{ fontSize: 14, fontWeight: 500 }}>{title}</div>
					<div
						style={{ fontSize: 13, color: '#666469', marginTop: 2 }}
					>
						{line}
					</div>
				</div>
			))}
		</div>
		<nav className="sample-bottom-nav">
			{['Beratung', 'Termine', 'Nachrichten', 'Profil'].map((label) => (
				<span key={label}>{label}</span>
			))}
		</nav>
		<style>{`
			.sample-bottom-nav { display: none; }
			@media (max-width: 599px) {
				.sample-bottom-nav {
					position: fixed; left: 0; right: 0; bottom: 0; height: 64px;
					display: flex; justify-content: space-around; align-items: center;
					background: #fff; box-shadow: 0 -1px 2px rgba(0,0,0,.08);
					font-size: 12px; color: #444748;
				}
			}
		`}</style>
	</div>
);

const meta = {
	title: 'Components/Call/Call states',
	parameters: {
		layout: 'fullscreen',
		/*
		 * The page behind is a stand-in, not the product: where a card or the
		 * menu covers it, axe cannot see its background and gives up. Only
		 * `color-contrast` skips it; the call surfaces are audited in full.
		 */
		a11y: {
			config: {
				rules: [
					{
						id: 'color-contrast',
						selector: '*:not(.sample-app-page *)'
					}
				]
			}
		}
	},
	decorators: [
		(Story) => (
			<>
				<SampleAppPage />
				<Story />
			</>
		)
	]
} satisfies Meta;

export default meta;
type Story = StoryObj<typeof meta>;

const PHONE_412 = { viewport: { value: 'phone412', isRotated: false } };
const PHONE_320 = { viewport: { value: 'phone320', isRotated: false } };

/* ── Incoming ─────────────────────────────────────────────────────────── */

export const IncomingVideoCall: Story = {
	render: () => (
		<IncomingCallCard
			caller={counsellor}
			isVideo
			onAnswer={fn()}
			onDecline={fn()}
		/>
	),
	play: async () => {
		const body = within(document.body);
		await waitFor(() =>
			expect(
				body.getByRole('alertdialog', { name: 'Frau Keller' })
			).toBeTruthy()
		);
		// Portalled out of the story root: no transformed parent can trap it.
		const card = document.querySelector('.incoming-call-card');
		expect(card?.closest('#storybook-root')).toBeNull();
	}
};

/** FE#2584: a counsellor who cannot talk now sends a ready-made reply. */
export const IncomingWithQuickReplies: Story = {
	name: 'Incoming with quick replies',
	args: { onDecline: fn() },
	render: (args) => (
		<IncomingCallCard
			caller={seeker}
			isVideo
			quickReplies
			onAnswer={fn()}
			onDecline={(args as { onDecline: () => void }).onDecline}
		/>
	),
	play: async ({ args }) => {
		const body = within(document.body);
		const toggle = await body.findByRole('button', {
			name: 'Schnellantwort'
		});
		await userEvent.click(toggle);
		await expect(toggle).toHaveAttribute('aria-expanded', 'true');
		const meeting = body.getByRole('button', {
			name: 'Ich bin gerade in einer Besprechung.'
		});
		await userEvent.click(meeting);
		await expect(meeting).toHaveAttribute('aria-pressed', 'true');
		await userEvent.click(body.getByRole('button', { name: 'Später' }));
		await expect(
			body.getByTestId('decline-reply-time')
		).not.toHaveTextContent('Keine Uhrzeit');
		// The list opens over the ringing card, not behind it.
		await userEvent.click(body.getByTestId('decline-reply-time'));
		const none = await body.findByRole('option', { name: 'Keine Uhrzeit' });
		await waitFor(() => {
			const box = none.getBoundingClientRect();
			expect(
				none.contains(
					document.elementFromPoint(
						box.left + box.width / 2,
						box.top + box.height / 2
					)
				)
			).toBe(true);
		});
		await userEvent.click(none);
		await waitFor(() => expect(body.queryByRole('listbox')).toBeNull());
		await expect(
			body.getByRole('button', { name: 'Ablehnen und senden' })
		).toBeVisible();
		const card = body.getByRole('alertdialog').getBoundingClientRect();
		await expect(card.bottom).toBeLessThanOrEqual(window.innerHeight);
	}
};
export const IncomingWithQuickRepliesPhone320: Story = {
	...IncomingWithQuickReplies,
	name: 'Incoming with quick replies · phone 320',
	globals: PHONE_320
};
export const IncomingVideoCallPhone412: Story = {
	...IncomingVideoCall,
	globals: PHONE_412
};
export const IncomingVideoCallPhone320: Story = {
	...IncomingVideoCall,
	globals: PHONE_320
};

export const IncomingAudioCall: Story = {
	render: () => (
		<IncomingCallCard
			caller={seeker}
			isVideo={false}
			onAnswer={fn()}
			onDecline={fn()}
		/>
	)
};
export const IncomingAudioCallPhone412: Story = {
	...IncomingAudioCall,
	globals: PHONE_412
};
export const IncomingAudioCallPhone320: Story = {
	...IncomingAudioCall,
	globals: PHONE_320
};

/** Somebody we cannot name: a neutral glyph and the generic line, no "G". */
export const IncomingUnknownCaller: Story = {
	render: () => (
		<IncomingCallCard
			caller={null}
			isVideo
			onAnswer={fn()}
			onDecline={fn()}
		/>
	),
	play: async () => {
		await waitFor(() =>
			expect(
				document.querySelector('.incoming-call-card__unknown')
			).toBeTruthy()
		);
		expect(
			document.querySelector(
				'.incoming-call-card [data-testid="user-avatar"]'
			)
		).toBeNull();
	}
};
export const IncomingUnknownCallerPhone412: Story = {
	...IncomingUnknownCaller,
	globals: PHONE_412
};
export const IncomingUnknownCallerPhone320: Story = {
	...IncomingUnknownCaller,
	globals: PHONE_320
};

/**
 * A caller who is not a party of the conversation (a supervisor, a group
 * member): the room still knows her name, so the card says who rings
 * instead of "Jemand ruft an…".
 */
export const IncomingNamedByRoom: Story = {
	render: () => (
		<IncomingCallCard
			caller={null}
			callerName="Blinky Fish"
			isVideo
			onAnswer={fn()}
			onDecline={fn()}
		/>
	),
	play: async () => {
		const body = within(document.body);
		await waitFor(() =>
			expect(
				body.getByRole('alertdialog', { name: 'Blinky Fish ruft an…' })
			).toBeTruthy()
		);
	}
};
export const IncomingNamedByRoomPhone412: Story = {
	...IncomingNamedByRoom,
	globals: PHONE_412
};

/**
 * A second call rings as its own card (Frank, 28 Oct). Not live yet:
 * `CallManager.receiveCall` still ignores a second call while one runs.
 */
export const IncomingWhileInCall: Story = {
	render: () => (
		<>
			<MinimizedCallDock
				party={seeker}
				elapsedSeconds={724}
				isMuted={false}
				onToggleMute={fn()}
				onHangUp={fn()}
				onExpand={fn()}
			/>
			<IncomingCallCard
				caller={counsellor}
				isVideo={false}
				ongoingCall={{ name: seeker.name, avatars: [seeker.avatar] }}
				onAnswer={fn()}
				onDecline={fn()}
			/>
		</>
	)
};
/**
 * Phone: the note wraps, and axe 4.7 compares the whole element stack per
 * text line, including the app page behind the opaque card. The two lines sit
 * over different list items, so it gives up ("partially overlaps"), as in
 * `KnockWaitDialog.stories.tsx`. Only `color-contrast` is scoped away from
 * that note; the desktop story above still audits it.
 */
const busyNoteOverThePage = {
	a11y: {
		config: {
			rules: [
				{
					id: 'color-contrast',
					selector:
						'*:not(.sample-app-page *):not(.incoming-call-card__busy p)'
				}
			]
		}
	}
};
export const IncomingWhileInCallPhone412: Story = {
	...IncomingWhileInCall,
	globals: PHONE_412,
	parameters: busyNoteOverThePage
};
export const IncomingWhileInCallPhone320: Story = {
	...IncomingWhileInCall,
	globals: PHONE_320,
	parameters: busyNoteOverThePage
};

/** Two more group members, by the same identity rules. */
const groupMember = (id: string, animal: string): CallParty['avatar'] => ({
	userId: `@${id}:matrix.storybook.test`,
	username: id,
	displayName: id,
	choice: {
		kind: 'animal',
		file: avatarFileOfId(animal) ?? ALL_ANIMAL_FILES[1]
	}
});

/** The same, with a group call running: the group's stack is struck through. */
export const IncomingWhileInGroupCall: Story = {
	render: () => (
		<IncomingCallCard
			caller={counsellor}
			isVideo
			ongoingCall={{
				name: 'Suchtberatung · Gruppe',
				avatars: [
					seeker.avatar,
					groupMember('igel118', 'hedgehog'),
					groupMember('eule7', 'owl')
				]
			}}
			onAnswer={fn()}
			onDecline={fn()}
		/>
	)
};
export const IncomingWhileInGroupCallPhone412: Story = {
	...IncomingWhileInGroupCall,
	globals: PHONE_412,
	parameters: busyNoteOverThePage
};
export const IncomingWhileInGroupCallPhone320: Story = {
	...IncomingWhileInGroupCall,
	globals: PHONE_320,
	parameters: busyNoteOverThePage
};

/** Stand-in for the full call view, at the widget's real z-index. */
const FullCallStandIn: React.FC = () => (
	<div
		aria-hidden="true"
		className="sample-app-page"
		style={{
			position: 'fixed',
			inset: 0,
			zIndex: 10000,
			background: '#e9e7e8',
			display: 'flex',
			alignItems: 'center',
			justifyContent: 'center',
			font: '400 15px/20px Inter, sans-serif',
			color: '#49454f'
		}}
	>
		Laufender Anruf · Vollansicht (Platzhalter)
	</div>
);

/** The second call rings over the full call view, not behind it. */
export const IncomingOverFullCall: Story = {
	render: () => (
		<>
			<FullCallStandIn />
			<IncomingCallCard
				caller={counsellor}
				isVideo
				ongoingCall={{ name: seeker.name, avatars: [seeker.avatar] }}
				onAnswer={fn()}
				onDecline={fn()}
			/>
		</>
	),
	play: async ({ canvasElement }) => {
		const body = within(canvasElement.ownerDocument.body);
		const card = await body.findByRole('alertdialog');
		await waitFor(() =>
			expect(card.getBoundingClientRect().width).toBeGreaterThan(0)
		);
		expect(Number(getComputedStyle(card).zIndex)).toBeGreaterThan(999999);
		const box = card.getBoundingClientRect();
		const top = canvasElement.ownerDocument.elementFromPoint(
			box.left + box.width / 2,
			box.top + 24
		);
		expect(card.contains(top)).toBe(true);
	}
};
export const IncomingOverFullCallPhone412: Story = {
	...IncomingOverFullCall,
	globals: PHONE_412,
	parameters: busyNoteOverThePage
};
export const IncomingOverFullCallPhone320: Story = {
	...IncomingOverFullCall,
	globals: PHONE_320,
	parameters: busyNoteOverThePage
};

/* ── Minimized ────────────────────────────────────────────────────────── */

const MinimizedHarness: React.FC<{ isSpeaking?: boolean }> = ({
	isSpeaking
}) => {
	const [isMuted, setIsMuted] = React.useState(false);
	const [isCameraOff, setIsCameraOff] = React.useState(false);
	return (
		<MinimizedCallDock
			party={seeker}
			elapsedSeconds={724}
			isMuted={isMuted}
			isVideo
			isCameraOff={isCameraOff}
			isSpeaking={isSpeaking}
			onToggleMute={() => setIsMuted((muted) => !muted)}
			onToggleCamera={() => setIsCameraOff((off) => !off)}
			onHangUp={fn()}
			onExpand={fn()}
		/>
	);
};

export const MinimizedCall: Story = {
	render: () => <MinimizedHarness />,
	play: async () => {
		const body = within(document.body);
		const mute = await body.findByRole('button', { name: /stumm|mute/i });
		expect(mute.getAttribute('aria-pressed')).toBe('false');
		expect(body.getByText('12:04')).toBeTruthy();
	}
};
export const MinimizedCircle: Story = {
	render: () => (
		<MinimizedCallDock
			party={{ name: i18n.t('calls.states.groupCall') }}
			isGroup
			isCircle
			isVideo
			isMuted
			elapsedSeconds={724}
			onToggleMute={fn()}
			onExpand={fn()}
			onHangUp={fn()}
		/>
	),
	play: async () => {
		const label = await within(document.body).findByText(
			i18n.t('sessionList.item.sessionType.selfHelp')
		);
		await waitFor(() => expect(label).toBeVisible());
	}
};
export const MinimizedCallPhone412: Story = {
	...MinimizedCall,
	globals: PHONE_412
};
export const MinimizedCallPhone320: Story = {
	...MinimizedCall,
	globals: PHONE_320
};

/** The ⋮ menu: what the host can still steer from outside the call. */
export const MinimizedMenuOpen: Story = {
	render: () => <MinimizedHarness />,
	play: async () => {
		const body = within(document.body);
		const more = await body.findByRole('button', {
			name: /weitere optionen|more options/i
		});
		await userEvent.click(more);
		await waitFor(() =>
			expect(document.querySelector('.call-dock-menu')).toBeTruthy()
		);
		const camera = body.getByRole('menuitem', {
			name: /video ausschalten|turn off video/i
		});
		// Focus moves into the menu, and the arrows walk it round.
		await waitFor(() => expect(camera).toHaveFocus());
		await userEvent.keyboard('{ArrowDown}');
		expect(
			body.getByRole('menuitem', {
				name: /zurück zur großen ansicht|back to the full call/i
			})
		).toHaveFocus();
		await userEvent.keyboard('{ArrowDown}');
		// Last: moving the call by keyboard (#2908).
		expect(
			body.getByRole('menuitem', { name: /^(verschieben|move)/i })
		).toHaveFocus();
		await userEvent.keyboard('{ArrowDown}');
		expect(camera).toHaveFocus();
	}
};
export const MinimizedMenuOpenPhone412: Story = {
	...MinimizedMenuOpen,
	globals: PHONE_412
};
export const MinimizedMenuOpenPhone320: Story = {
	...MinimizedMenuOpen,
	globals: PHONE_320
};

export const MinimizedWhileOtherSpeaks: Story = {
	render: () => <MinimizedHarness isSpeaking />
};
export const MinimizedWhileOtherSpeaksPhone412: Story = {
	...MinimizedWhileOtherSpeaks,
	globals: PHONE_412
};
export const MinimizedWhileOtherSpeaksPhone320: Story = {
	...MinimizedWhileOtherSpeaks,
	globals: PHONE_320
};

/*
 * FE#1134: a light Träger colour (yellow). Fills keep the exact colour with
 * their own label; text and rings take the legible brand ink.
 */
const YELLOW_TRAEGER = '#f9a825';

export const IncomingVideoCallYellowTraeger: Story = {
	...IncomingVideoCall,
	parameters: { ...IncomingVideoCall.parameters, orisoSeed: YELLOW_TRAEGER }
};

export const MinimizedMenuOpenYellowTraeger: Story = {
	...MinimizedMenuOpen,
	parameters: { ...MinimizedMenuOpen.parameters, orisoSeed: YELLOW_TRAEGER }
};

/* ── Moving the minimised call (#2908) ────────────────────────────────── */

const PHONE_390 = { viewport: { value: 'phone390', isRotated: false } };

/** Each story starts from the stylesheet's corner, not a kept place. */
const freshDockPlace = () => {
	try {
		// Only the dock's own entry: other stories keep theirs.
		window.sessionStorage.removeItem(DOCK_STORAGE_KEY);
	} catch {
		// Nothing kept, nothing to clear.
	}
};

const MovableHarness: React.FC = () => {
	const [isMuted, setIsMuted] = React.useState(false);
	return (
		<MinimizedCallDock
			party={seeker}
			elapsedSeconds={724}
			isMuted={isMuted}
			isVideo
			onToggleMute={() => setIsMuted((muted) => !muted)}
			onToggleCamera={fn()}
			onHangUp={fn()}
			onExpand={fn()}
			positionKey="story-call"
		/>
	);
};

const dockOf = () =>
	document.querySelector<HTMLElement>('.minimized-call-dock')!;

/** The dock slides in for 250 ms; measure it once it has arrived. */
const dockSettled = async () => {
	await Promise.all(
		dockOf()
			.getAnimations()
			.map((a) => a.finished)
	);
	return dockOf();
};

/** A real pointer drag on the grip: press, past the threshold, release. */
const dragGrip = async (grip: HTMLElement, dx: number, dy: number) => {
	const box = grip.getBoundingClientRect();
	const from = { x: box.left + box.width / 2, y: box.top + box.height / 2 };
	const pointer = (type: string, x: number, y: number) =>
		grip.dispatchEvent(
			new PointerEvent(type, {
				bubbles: true,
				pointerId: 9,
				pointerType: 'mouse',
				clientX: x,
				clientY: y,
				button: 0,
				buttons: type === 'pointerup' ? 0 : 1
			})
		);
	pointer('pointerdown', from.x, from.y);
	pointer('pointermove', from.x + dx / 2, from.y + dy / 2);
	let held: string | null = null;
	await waitFor(() => {
		held = dockOf().getAttribute('data-dragging');
		expect(held).toBe('true');
	});
	pointer('pointermove', from.x + dx, from.y + dy);
	pointer('pointerup', from.x + dx, from.y + dy);
	return held;
};

/** The grip is a full 44 px target, and the dock wears the call glass. */
const expectGlassAndGrip = (grip: HTMLElement) => {
	const box = grip.getBoundingClientRect();
	expect(box.height).toBeGreaterThanOrEqual(44);
	// 44 px to hit across, even where the grip is drawn narrower (a phone).
	const middle = (box.left + box.right) / 2;
	const y = box.top + box.height / 2;
	for (const x of [middle - 21, middle + 21]) {
		expect(
			document
				.elementFromPoint(x, y)
				?.closest('.minimized-call-dock__grip')
		).toBe(grip);
	}
	const style = getComputedStyle(dockOf());
	expect(style.backdropFilter).toContain('blur(24px)');
	// A veil, not an opaque fill: the page behind shows through.
	expect(style.backgroundColor).toMatch(
		/color\(srgb [\d. ]+ \/ 0\.86\)|rgba\(.+, 0\.86\)/
	);
};

/**
 * The grip at the start of the pill: drag the call where it covers nothing,
 * and it snaps to the nearer side edge and stays there for this call.
 */
export const MinimizedMoved: Story = {
	render: () => <MovableHarness />,
	loaders: [freshDockPlace],
	play: async () => {
		const body = within(document.body);
		const grip = await body.findByRole('button', {
			name: /anruf verschieben|move call/i
		});
		expectGlassAndGrip(grip);
		const before = (await dockSettled()).getBoundingClientRect();
		// Held: the 2 px ring in the active colour.
		expect(await dragGrip(grip, -500, -300)).toBe('true');
		await waitFor(() =>
			expect(dockOf().getAttribute('data-dragging')).toBeNull()
		);
		const after = dockOf().getBoundingClientRect();
		// Let go left of the middle: to the left edge, at the new height.
		expect(after.left).toBe(12);
		expect(Math.round(after.top)).toBe(Math.round(before.top - 300));
		expect(after.width).toBe(before.width);
	}
};

/** On a phone the dock spans the screen: it only moves up and down. */
export const MinimizedMovedPhone390: Story = {
	...MinimizedMoved,
	globals: PHONE_390,
	play: async () => {
		const body = within(document.body);
		const grip = await body.findByRole('button', {
			name: /anruf verschieben|move call/i
		});
		expectGlassAndGrip(grip);
		const before = (await dockSettled()).getBoundingClientRect();
		await dragGrip(grip, 120, -240);
		await waitFor(() =>
			expect(dockOf().getAttribute('data-dragging')).toBeNull()
		);
		const after = dockOf().getBoundingClientRect();
		expect(after.left).toBe(12);
		expect(after.right).toBe(window.innerWidth - 12);
		expect(Math.round(after.top)).toBe(Math.round(before.top - 240));
		// Dragged far down it stops where it rested: never over the
		// navigation at the bottom.
		await dragGrip(grip, 0, 600);
		await waitFor(() =>
			expect(dockOf().getAttribute('data-dragging')).toBeNull()
		);
		expect(Math.round(dockOf().getBoundingClientRect().bottom)).toBe(
			Math.round(before.bottom)
		);
	}
};

/**
 * Without a pointer: "Move" in ⋮, arrows move it (Shift four times as far),
 * Enter puts it down, and a screen reader hears what to do.
 */
export const MinimizedKeyboardMove: Story = {
	render: () => <MovableHarness />,
	loaders: [freshDockPlace],
	play: async () => {
		const body = within(document.body);
		const more = await body.findByRole('button', {
			name: /weitere optionen|more options/i
		});
		await dockSettled();
		await userEvent.click(more);
		await userEvent.click(
			await body.findByRole('menuitem', { name: /^(verschieben|move)/i })
		);
		const grip = body.getByRole('button', {
			name: /anruf verschieben|move call/i
		});
		await waitFor(() => expect(grip).toHaveFocus());
		expect(grip.getAttribute('aria-pressed')).toBe('true');
		expect(dockOf().getAttribute('data-dragging')).toBe('true');
		expect(getComputedStyle(dockOf()).outlineWidth).toBe('2px');
		const before = dockOf().getBoundingClientRect();
		await userEvent.keyboard('{Shift>}{ArrowUp}{ArrowUp}{/Shift}');
		await userEvent.keyboard('{Enter}');
		expect(grip.getAttribute('aria-pressed')).toBe('false');
		const after = dockOf().getBoundingClientRect();
		expect(Math.round(after.top)).toBe(Math.round(before.top - 128));
		expect(after.left).toBe(before.left);
	}
};

/** Dark: the same veil over the dark surface, with the dark-safe shadow. */
export const MinimizedGlassDark: Story = {
	render: () => <MovableHarness />,
	loaders: [freshDockPlace],
	globals: { scheme: 'dark' },
	play: async () => {
		const grip = await within(document.body).findByRole('button', {
			name: /anruf verschieben|move call/i
		});
		expectGlassAndGrip(grip);
	}
};

/** High contrast: the opaque canvas and a 1 px edge instead of a veil. */
export const MinimizedGlassHighContrast: Story = {
	render: () => <MovableHarness />,
	loaders: [freshDockPlace],
	globals: { contrast: 'high' },
	play: async () => {
		await within(document.body).findByRole('button', {
			name: /anruf verschieben|move call/i
		});
		const style = getComputedStyle(dockOf());
		expect(style.backdropFilter).toBe('none');
		expect(style.borderTopWidth).toBe('1px');
		expect(style.backgroundColor).not.toMatch(/0\.86\)/);
	}
};
