import * as React from 'react';
import { StrictMode } from 'react';
import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, userEvent, waitFor, within } from 'storybook/test';
import { MessageSubmitInterfaceComponent } from './messageSubmitInterfaceComponent';
import {
	buildMockActiveSession,
	buildMockGroupSession,
	buildMockInternalGroupSession,
	ComposerStoryDecorator,
	mockComposerAskerData,
	storybookGroupRoomMembers
} from './__storybook__/composerStoryDecorator';
import {
	COMPOSER_MAX_VIEWPORT_FRACTION,
	COMPOSER_MOBILE_BREAKPOINT
} from './inputField/composerResize';
import './messageSubmitInterface.styles.scss';
import '../session/session.styles.scss';
import { resetTemporaryAccount } from '../temporaryAccount/temporaryAccountStore';
import { focusSessionChromeOnPointerDown } from '../session/focusSessionChrome';
import { Modality } from '../session/getModality';
import {
	expectInsideOutline,
	resolveColour
} from '../../../.storybook/outlineAssertions';
import { expectToolbarAboveText } from '../../../.storybook/composerRowAssertions';
import { expectReachableAtCentre } from '../../../.storybook/hitTestAssertions';
import {
	phone390Globals,
	desktop1440Globals,
	tablet820Globals,
	tablet834Globals
} from '../message/messageStoryShell';

const INPUT_FIELD_FIGMA_URL =
	'https://www.figma.com/design/L2mOFNSGdxPPx1XA4HFAog/App.Oriso?node-id=18-1989';

const shellStyle: React.CSSProperties = {
	// Tall enough that the docked toolbar menus (which open upward, like in
	// the app where the composer sits at the bottom of the screen) stay
	// visible inside the story canvas.
	minHeight: 560,
	padding: 24,
	position: 'relative',
	boxSizing: 'border-box',
	display: 'flex',
	flexDirection: 'column',
	justifyContent: 'flex-end',
	// Story layout only — `.session` supplies resting/active borders (#597)
	margin: 0,
	borderRadius: 28,
	overflow: 'hidden'
};

function ComposerShell({
	activeSession,
	roomMembers,
	userData,
	shellHeight,
	productionSessionFade = false,
	...composerProps
}: {
	activeSession?: any;
	roomMembers?: Array<{
		userId: string;
		name: string;
		membership?: string;
	}>;
	userData?: any;
	/**
	 * T41: the composer never grows past its host minus
	 * `MIN_TIMELINE_VISIBLE`, so a story about growth has to stand in a card
	 * as tall as a real one (852 px at a 900 px window).
	 */
	shellHeight?: number;
	/** Match SessionItemComponent's real transformed reveal ancestor. */
	productionSessionFade?: boolean;
} & Partial<React.ComponentProps<typeof MessageSubmitInterfaceComponent>>) {
	const composer = (
		<ComposerStoryDecorator
			activeSession={activeSession}
			roomMembers={roomMembers}
			userData={userData}
		>
			<MessageSubmitInterfaceComponent
				placeholder="Nachricht an ratsuchende Person"
				onSendButton={() => {}}
				isTyping={() => {}}
				language="de"
				{...composerProps}
			/>
		</ComposerStoryDecorator>
	);
	return (
		<div
			className="session"
			tabIndex={-1}
			onMouseDown={focusSessionChromeOnPointerDown}
			style={
				shellHeight
					? { ...shellStyle, minHeight: shellHeight }
					: shellStyle
			}
		>
			{productionSessionFade ? (
				<div className="session__gameInputFadeTarget session__gameInputFadeTarget--reveal">
					{composer}
				</div>
			) : (
				composer
			)}
		</div>
	);
}

const meta = {
	title: 'Components/Message/MessageSubmitInterface',
	tags: ['autodocs'],
	parameters: {
		layout: 'fullscreen',
		design: [
			{
				type: 'figma',
				name: 'Input Field (Organism)',
				url: INPUT_FIELD_FIGMA_URL
			}
		],
		docs: {
			description: {
				component:
					'The REAL chat composer (`MessageSubmitInterfaceComponent`) mounted with mocked session/user/transport contexts. ' +
					'Every state shown here is produced by the production component — no visual mocks. ' +
					'Interactions (typing, toolbar, send states) behave exactly as in the app layer.'
			}
		}
	}
} satisfies Meta;

export default meta;
type Story = StoryObj<typeof meta>;

/** Assert the public composer-to-session bottom spacing contract in CSS pixels. */
async function expectComposerBottomInset(
	canvasElement: HTMLElement,
	expectedInset: number
) {
	await waitFor(() => {
		const session = canvasElement.querySelector<HTMLElement>('.session');
		const composerCard = canvasElement.querySelector<HTMLElement>(
			'.textarea__wrapper-send-message'
		);
		if (!session || !composerCard) {
			throw new Error('composer layout not mounted yet');
		}

		const sessionInnerBottom =
			session.getBoundingClientRect().bottom -
			Number.parseFloat(
				getComputedStyle(session).borderBottomWidth || '0'
			);
		const composerBottom = composerCard.getBoundingClientRect().bottom;

		expect(Math.round(sessionInnerBottom - composerBottom)).toBe(
			expectedInset
		);
	});
}

/**
 * The absence banner an advice seeker sees when their counsellor is away.
 *
 * It renders inside the composer wrapper, above the card. The composer card used
 * to be `position: absolute; bottom: 0` with an opaque background; that removed
 * it from flow so the wrapper didn’t reserve room for the banner and the card
 * painted over it, making the notice invisible while still present in the DOM.
 */
export const ConsultantAbsent: Story = {
	name: 'Asker — counsellor is absent',
	render: () => (
		<ComposerShell
			userData={mockComposerAskerData}
			activeSession={buildMockActiveSession({
				user: undefined,
				consultant: {
					consultantId: 'consultant-storybook',
					username: 'counsellor_at_qa.invalid',
					absent: true,
					absenceMessage:
						'I am out of office, please contact me later'
				}
			})}
			placeholder="Schreiben Sie uns, was Sie bewegt."
		/>
	),
	play: async ({ canvasElement }) => {
		const canvas = within(canvasElement);
		await canvas.findByText(/^Ihre Beratungsperson\s+ist abwesend$/);
		expect(canvas.queryByText(/counsellor_at_qa/)).toBeNull();
		const banner = await canvas.findByText(
			'I am out of office, please contact me later'
		);

		// Present in the DOM is not enough — that was true throughout the bug.
		// Assert it is actually on screen and not painted over by the card.
		await waitFor(() => {
			const bannerBox = banner.getBoundingClientRect();
			expect(bannerBox.height).toBeGreaterThan(0);

			const composer = canvasElement.querySelector('form.textarea');
			expect(
				composer?.querySelector('[contenteditable="true"]')
			).not.toBeNull();
			const composerBox = (
				composer as HTMLElement
			).getBoundingClientRect();

			// The banner sits above the composer card, not underneath it.
			expect(Math.round(bannerBox.bottom)).toBeLessThanOrEqual(
				Math.round(composerBox.top) + 1
			);
		});
	}
};

export const Default: Story = {
	name: 'Default (empty)',
	render: () => <ComposerShell />
};

/** Empty dock stays compact until a person focuses it, then opens without losing focus to its toolbar. */
export const CompactEmptyComposer: Story = {
	name: 'Empty composer expands on focus',
	globals: desktop1440Globals,
	render: () => <ComposerShell autoFocusEditor={false} />,
	play: async ({ canvasElement }) => {
		const shell = await waitFor(() => {
			const node = canvasElement.querySelector<HTMLElement>(
				'.textarea__wrapper-send-message'
			);
			if (!node) throw new Error('composer not mounted');
			return node;
		});
		await waitFor(() =>
			expect(
				Math.round(shell.getBoundingClientRect().height)
			).toBeLessThan(150)
		);
		const editor = shell.querySelector<HTMLElement>(
			'[contenteditable="true"]'
		)!;
		await userEvent.click(editor);
		await waitFor(() =>
			expect(Math.round(shell.getBoundingClientRect().height)).toBe(196)
		);
		// Product owner, 03.12.2026: the bar is one row above the text.
		await expectToolbarAboveText(shell);
		expect(
			shell.classList.contains('textarea__wrapper-send-message--selected')
		).toBe(true);
		const handle = shell.querySelector<HTMLButtonElement>('.dragHandle')!;
		handle.focus();
		await waitFor(() => expect(document.activeElement).toBe(handle));
		expect(
			shell.classList.contains('textarea__wrapper-send-message--selected')
		).toBe(true);
	}
};

async function expectCompactFirstDrag(
	canvasElement: HTMLElement,
	pointerType: 'mouse' | 'touch'
) {
	const shell = await waitFor(() => {
		const node = canvasElement.querySelector<HTMLElement>(
			'.textarea__wrapper-send-message'
		);
		if (!node) throw new Error('composer not mounted');
		return node;
	});
	await waitFor(() =>
		expect(shell.getBoundingClientRect().height).toBeLessThan(150)
	);
	const initial = shell.getBoundingClientRect().height;
	const handle = shell.querySelector<HTMLButtonElement>('.dragHandle')!;
	// FE#1134: the visible pill must be grabbable, not covered by the
	// format toolbar (synthetic events below would bypass the overlap).
	const pill = handle
		.querySelector('.dragHandle__pill')!
		.getBoundingClientRect();
	expect(
		handle.contains(
			document.elementFromPoint(
				pill.left + pill.width / 2,
				pill.top + pill.height / 2
			)
		),
		'the pill centre hits the drag handle'
	).toBe(true);
	handle.dispatchEvent(
		new PointerEvent('pointerdown', {
			bubbles: true,
			pointerId: 1,
			pointerType,
			button: 0,
			clientY: 100
		})
	);
	if (pointerType === 'touch') {
		await waitFor(() => {
			expect(handle).toHaveClass('dragHandle--touched');
			expect(handle).toHaveFocus();
		});
	}
	await waitFor(() =>
		expect(
			Math.abs(shell.getBoundingClientRect().height - initial)
		).toBeLessThan(2)
	);
	if (pointerType === 'mouse') {
		const session = shell.closest<HTMLElement>('.session')!;
		expect(getComputedStyle(shell).borderTopColor).not.toBe(
			getComputedStyle(session).borderTopColor
		);
	}
	document.dispatchEvent(
		new PointerEvent('pointermove', {
			bubbles: true,
			pointerId: 1,
			pointerType,
			clientY: 80
		})
	);
	await waitFor(() =>
		expect(
			Math.abs(shell.getBoundingClientRect().height - initial - 20)
		).toBeLessThan(2)
	);
	document.dispatchEvent(
		new PointerEvent('pointerup', {
			bubbles: true,
			pointerId: 1,
			pointerType
		})
	);
	await waitFor(() => {
		expect(shell).not.toHaveClass(
			'textarea__wrapper-send-message--resizing'
		);
		expect(
			Math.abs(shell.getBoundingClientRect().height - initial - 20)
		).toBeLessThan(2);
	});
}

/** A first drag starts from the visible compact height without focusing both borders. */
export const CompactComposerFirstDrag: Story = {
	name: 'First drag starts at compact height',
	globals: desktop1440Globals,
	render: () => <ComposerShell autoFocusEditor={false} />,
	play: async ({ canvasElement }) => {
		await expectCompactFirstDrag(canvasElement, 'mouse');
	}
};

export const CompactComposerFirstTouchDrag: Story = {
	name: 'First touch drag starts at compact height',
	globals: phone390Globals,
	render: () => <ComposerShell autoFocusEditor={false} />,
	play: async ({ canvasElement }) => {
		expect(window.innerWidth).toBeLessThanOrEqual(
			COMPOSER_MOBILE_BREAKPOINT
		);
		await expectCompactFirstDrag(canvasElement, 'touch');
	}
};

function ComposerFrameFixture() {
	const [flush, setFlush] = React.useState(true);

	return (
		<>
			<button type="button" onClick={() => setFlush(false)}>
				Use framed composer
			</button>
			<ComposerShell
				compactHeight
				autoFocusEditor={false}
				flushCorner={flush ? 'bottom-left' : undefined}
			/>
		</>
	);
}

export const CompactComposerFrameChange: Story = {
	name: 'Framed composer reclamps a manual height',
	globals: desktop1440Globals,
	render: () => <ComposerFrameFixture />,
	play: async ({ canvasElement }) => {
		const shell = await waitFor(() => {
			const node = canvasElement.querySelector<HTMLElement>(
				'.textarea__wrapper-send-message'
			);
			if (!node) throw new Error('composer not mounted');
			return node;
		});
		shell.querySelector<HTMLButtonElement>('.dragHandle')!.focus();
		await userEvent.keyboard('{Home}');
		await waitFor(() =>
			expect(
				Number.parseFloat(
					shell.style.getPropertyValue('--composer-height')
				)
			).toBeLessThan(138)
		);
		await userEvent.click(
			within(canvasElement).getByRole('button', {
				name: 'Use framed composer'
			})
		);
		await waitFor(() =>
			expect(shell.style.getPropertyValue('--composer-height')).toBe(
				'138px'
			)
		);
	}
};

/** A handle click without movement must not pin the compact height. */
export const CompactHandleClickThenFocus: Story = {
	name: 'Handle click still allows focus expansion',
	globals: desktop1440Globals,
	render: () => <ComposerShell autoFocusEditor={false} />,
	play: async ({ canvasElement }) => {
		const shell = await waitFor(() => {
			const node = canvasElement.querySelector<HTMLElement>(
				'.textarea__wrapper-send-message'
			);
			if (!node) throw new Error('composer not mounted');
			return node;
		});
		await waitFor(() =>
			expect(shell.getBoundingClientRect().height).toBeLessThan(150)
		);
		const handle = shell.querySelector<HTMLButtonElement>('.dragHandle')!;
		await userEvent.click(handle);
		const editor = shell.querySelector<HTMLElement>(
			'[contenteditable="true"]'
		)!;
		await userEvent.click(editor);
		await waitFor(() =>
			expect(Math.round(shell.getBoundingClientRect().height)).toBe(196)
		);
	}
};

export const CompactComposerAfterViewportResize: Story = {
	name: 'Mobile composer reclamps a manual height after rotation',
	globals: phone390Globals,
	render: () => <ComposerShell autoFocusEditor={false} />,
	play: async ({ canvasElement }) => {
		const browser = await import('@vitest/browser/context').catch(
			() => null
		);
		if (!browser) return;

		const initialWidth = window.innerWidth;
		const initialHeight = window.innerHeight;
		const handle = await within(canvasElement).findByRole('button', {
			name: /ziehen, um den editor zu vergrößern/i
		});
		const shell = handle.closest<HTMLElement>(
			'.textarea__wrapper-send-message'
		)!;
		const readHeight = () =>
			Math.round(shell.getBoundingClientRect().height);
		const landscapeHeight = 390;
		const viewportCap = Math.round(
			landscapeHeight * COMPOSER_MAX_VIEWPORT_FRACTION
		);

		handle.dispatchEvent(
			new KeyboardEvent('keydown', { key: 'End', bubbles: true })
		);
		await waitFor(() => expect(readHeight()).toBeGreaterThan(viewportCap));

		try {
			await browser.page.viewport(844, landscapeHeight);
			await waitFor(() => {
				expect(window.innerHeight).toBe(landscapeHeight);
				expect(readHeight()).toBeLessThanOrEqual(viewportCap);
			});
		} finally {
			await browser.page.viewport(initialWidth, initialHeight);
		}
	}
};

export const CompactHandleTapThenFocus: Story = {
	name: 'Mobile handle tap keeps the composer compact until editor focus',
	globals: phone390Globals,
	render: () => <ComposerShell autoFocusEditor={false} />,
	play: async ({ canvasElement }) => {
		const handle = await within(canvasElement).findByRole('button', {
			name: /ziehen, um den editor zu vergrößern/i
		});
		const shell = handle.closest<HTMLElement>(
			'.textarea__wrapper-send-message'
		)!;
		const readHeight = () =>
			Math.round(shell.getBoundingClientRect().height);
		const initialHeight = readHeight();

		await userEvent.pointer([
			{ keys: '[TouchA>]', target: handle },
			{ keys: '[/TouchA]' }
		]);
		expect(shell.style.getPropertyValue('--composer-height')).toBe('');
		expect(readHeight()).toBe(initialHeight);

		await userEvent.click(
			shell.querySelector<HTMLElement>('[contenteditable="true"]')!
		);
		await waitFor(() =>
			expect(readHeight()).toBeGreaterThan(initialHeight)
		);
	}
};

/** App-placed cursor must not paint the enclosing session as user-focused. */
export const AutomaticFocusKeepsSessionUnfocused: Story = {
	name: 'Automatic focus keeps session unfocused',
	globals: desktop1440Globals,
	render: () => <ComposerShell />,
	play: async ({ canvasElement }) => {
		const shell = await waitFor(() => {
			const node = canvasElement.querySelector<HTMLElement>(
				'.textarea__wrapper-send-message[data-auto-focused]'
			);
			if (!node) throw new Error('automatic focus not established');
			return node;
		});
		const session = shell.closest<HTMLElement>('.session')!;
		// Let the existing border-color transition settle; the first frame is the rest color.
		await new Promise((resolve) => setTimeout(resolve, 250));
		expect(shell.contains(document.activeElement)).toBe(true);
		expect(
			shell.classList.contains('textarea__wrapper-send-message--selected')
		).toBe(false);
		const expected = getComputedStyle(document.documentElement)
			.getPropertyValue('--oriso-primary-fixed-dim')
			.trim();
		const swatch = document.createElement('span');
		swatch.style.color = expected;
		document.body.appendChild(swatch);
		const restingColor = getComputedStyle(swatch).color;
		swatch.remove();
		await waitFor(() =>
			expect(getComputedStyle(session).borderTopColor).toBe(restingColor)
		);
		await userEvent.click(session);
		await waitFor(() => expect(document.activeElement).toBe(session));
		const activeSwatch = document.createElement('span');
		activeSwatch.style.color = getComputedStyle(document.documentElement)
			.getPropertyValue('--m3-primary-container')
			.trim();
		document.body.appendChild(activeSwatch);
		const activeColor = getComputedStyle(activeSwatch).color;
		activeSwatch.remove();
		await waitFor(() =>
			expect(getComputedStyle(session).borderTopColor).toBe(activeColor)
		);
	}
};

/**
 * Where the closing animation of every waiting room ends (ORISO-Frontend#1737).
 * The rooms find it by this mark alone, so the composer has to keep carrying it
 * around the field a person types in.
 */
export const MarksTheClosingFocal: Story = {
	name: 'Marks where the closing animation ends',
	render: () => <ComposerShell />,
	play: async ({ canvasElement }) => {
		const focal = await waitFor(() => {
			const node = canvasElement.querySelector<HTMLElement>(
				'[data-closing-focal="message-field"]'
			);
			if (!node || !node.getBoundingClientRect().width) {
				throw new Error('composer focal not on screen yet');
			}
			return node;
		});
		await expect(
			focal.querySelector('[contenteditable="true"]')
		).not.toBeNull();
		await expect(
			canvasElement.querySelectorAll('[data-closing-focal]')
		).toHaveLength(1);
	}
};

/** Desktop chat card contract: the composer card rests on the session's inner edge. */
export const DesktopBottomAnchored: Story = {
	name: 'Desktop — composer anchored to session bottom',
	parameters: {
		viewport: {
			options: {
				desktop1440: {
					name: 'Desktop 1440',
					styles: { width: '1440px', height: '900px' }
				}
			}
		}
	},
	globals: {
		viewport: { value: 'desktop1440' }
	},
	render: () => <ComposerShell />,
	play: async ({ canvasElement }) => {
		await expectComposerBottomInset(canvasElement, 16);
	}
};

/** #597: focus the editor so `--selected` applies (2px primary-container + send styles). */
export const Selected: Story = {
	name: 'Selected (composer focused)',
	render: () => <ComposerShell />,
	play: async ({ canvasElement }) => {
		const editor = await waitFor(() => {
			const node = canvasElement.querySelector<HTMLElement>(
				'[contenteditable="true"]'
			);
			if (!node) {
				throw new Error('composer editor not mounted yet');
			}
			return node;
		});

		await userEvent.click(editor);

		await waitFor(async () => {
			const selected = canvasElement.querySelector(
				'.textarea__wrapper-send-message--selected'
			);
			await expect(selected).toBeTruthy();
		});
	}
};

/**
 * #835: opening the emoji picker in the docked composer must not leave a dark
 * clipped fragment over the emoji / mention controls. The picker is portalled
 * to document.body (outside `.session { overflow: hidden }`).
 */
export const DockedEmojiPickerNoOverlay: Story = {
	name: 'Docked emoji picker — no dark overlay (#835)',
	render: () => (
		<div
			style={{
				// Leave room above the docked composer so the portalled picker
				// (380px) is visible in Storybook screenshots / visual review.
				minHeight: 720,
				display: 'flex',
				flexDirection: 'column',
				justifyContent: 'flex-end'
			}}
		>
			<ComposerShell />
		</div>
	),
	play: async ({ canvasElement }) => {
		const canvas = within(canvasElement);
		// Both languages: the Storybook preview defaults to German
		// (`initialGlobals.locale = FALLBACK_LNG`, and the component test pins
		// the browser to de-DE), but the toolbar can be switched to English.
		const emojiButton = await canvas.findByRole('button', {
			name: /emoji/i
		});
		const mentionButton = await canvas.findByRole('button', {
			name: /mention|erwähnen/i
		});

		await userEvent.click(emojiButton);

		const popup = await waitFor(() => {
			const node = document.querySelector(
				'[data-testid="emoji-picker-popup"]'
			);
			if (!(node instanceof HTMLElement)) {
				throw new Error('emoji picker popup not mounted yet');
			}
			return node;
		});

		await expect(popup.parentElement).toBe(document.body);
		await expect(popup.className).toContain('emojiPickerPopup--portalled');
		await expect(
			canvasElement.querySelector('.session')?.contains(popup)
		).toBe(false);

		// Toolbar controls stay in the layout (not covered by an in-session clip).
		await expect(emojiButton).toBeVisible();
		await expect(mentionButton).toBeVisible();
	}
};

export const ReadyToSend: Story = {
	name: 'Ready to send (typed)',
	render: () => <ComposerShell />,
	play: async ({ canvasElement }) => {
		const canvas = within(canvasElement);
		const editor = await waitFor(() => {
			const node = canvasElement.querySelector<HTMLElement>(
				'[contenteditable="true"]'
			);
			if (!node) {
				throw new Error('composer editor not mounted yet');
			}
			return node;
		});

		await userEvent.click(editor);
		await userEvent.keyboard('Writing');

		await waitFor(async () => {
			const sendButton = canvas.getByRole('button', {
				name: /senden|send/i
			});
			await expect(sendButton).toBeEnabled();
		});
	}
};

/**
 * FE#1134 (Frank, 2026-11-30): the send button sits inside the field's line
 * in every state, so the outline runs unbroken around it and its corner
 * matches the line's inner corner (no stray pixel at the joint).
 */
export const SendButtonInsideFieldLine: Story = {
	name: 'Send button inside the field line (rest, selected, typed)',
	render: () => <ComposerShell />,
	play: async ({ canvasElement }) => {
		const field = await waitFor(() => {
			const node =
				canvasElement.querySelector<HTMLElement>('.textarea__input');
			if (!node) throw new Error('composer field not mounted yet');
			return node;
		});
		const send = () =>
			canvasElement.querySelector<HTMLElement>('.sendButton')!;
		await expectInsideOutline(field, send());

		const editor = canvasElement.querySelector<HTMLElement>(
			'[contenteditable="true"]'
		)!;
		await userEvent.click(editor);
		await waitFor(() =>
			expect(
				canvasElement.querySelector(
					'.textarea__wrapper-send-message--selected'
				)
			).toBeTruthy()
		);
		await expectInsideOutline(field, send());

		await userEvent.keyboard('Writing');
		await waitFor(() => expect(send()).toHaveClass('sendButton--ready'));
		await expectInsideOutline(field, send());
	}
};

/**
 * #1869 / ORISO-UserService#1486: a temporary guest whose platform lets them
 * decide is asked once, before the first message leaves, whether their
 * messages stay after the guest account is deleted.
 */
export const TemporaryGuestAskedBeforeFirstMessage: Story = {
	name: 'Temporary guest — asked once before the first message',
	beforeEach: () => {
		resetTemporaryAccount({
			medium: 'CHAT',
			messageRetention: 'GUEST_DECIDES',
			keepMessages: null
		});
		return () => resetTemporaryAccount();
	},
	render: () => (
		<ComposerShell
			userData={{ ...mockComposerAskerData, temporaryAccount: true }}
		/>
	),
	play: async ({ canvasElement }) => {
		const canvas = within(canvasElement);
		const body = within(canvasElement.ownerDocument.body);
		const editor = await waitFor(() => {
			const node = canvasElement.querySelector<HTMLElement>(
				'[contenteditable="true"]'
			);
			if (!node) throw new Error('composer editor not mounted yet');
			return node;
		});
		await userEvent.click(editor);
		await userEvent.type(editor, 'Hallo');
		await userEvent.click(
			canvas.getByRole('button', { name: /senden|send/i })
		);

		const dialog = await body.findByTestId('keep-messages-dialog');
		// Nothing left yet: the draft waits for the answer.
		await expect(editor).toHaveTextContent('Hallo');
		await expect(
			within(dialog).getByRole('button', { name: 'Weiter' })
		).toBeDisabled();
		await userEvent.click(
			within(dialog).getByText('Auch nach dem Löschen behalten')
		);
		await expect(
			within(dialog).getByRole('button', { name: 'Weiter' })
		).toBeEnabled();

		// Cancel sends nothing and keeps the draft; the next send asks again.
		// (Confirm → PUT → send is covered by useGuestRetentionGate.test.)
		await userEvent.click(
			within(dialog).getByRole('button', { name: 'Abbrechen' })
		);
		await waitFor(() =>
			expect(body.queryByTestId('keep-messages-dialog')).toBeNull()
		);
		await expect(editor).toHaveTextContent('Hallo');
		await userEvent.click(
			canvas.getByRole('button', { name: /senden|send/i })
		);
		const again = await body.findByTestId('keep-messages-dialog');
		await userEvent.click(
			within(again).getByRole('button', { name: 'Abbrechen' })
		);
		await waitFor(() =>
			expect(body.queryByTestId('keep-messages-dialog')).toBeNull()
		);
	}
};

export const LongMessageAutoGrow: Story = {
	name: 'Long message (auto-grows to 6 lines, then scrolls inside)',
	render: () => <ComposerShell shellHeight={852} />,
	play: async ({ canvasElement }) => {
		const editor = await waitFor(() => {
			const node = canvasElement.querySelector<HTMLElement>(
				'[contenteditable="true"]'
			);
			if (!node) throw new Error('composer editor not mounted yet');
			return node;
		});
		await userEvent.click(editor);
		await userEvent.type(
			editor,
			Array.from({ length: 20 }, (_, index) => `Zeile ${index + 1}`).join(
				'{Enter}'
			)
		);

		// Product owner, 03.12.2026 (P0, like Slack): 6 lines × 19.6 px
		// (14 px × 1.4) + 122 px of chrome (dock, toolbar strip, insets,
		// borders) = 240 px — it grew to 14 lines (396 px) before. The rest
		// of the 20 lines scrolls inside the field, the newest line in view.
		await waitFor(() => {
			const shell = canvasElement.querySelector<HTMLElement>(
				'.textarea__wrapper-send-message'
			);
			expect(Math.round(shell?.getBoundingClientRect().height || 0)).toBe(
				240
			);
		});
		const scroller = editor.closest<HTMLElement>(
			'.tiptap-composer__content'
		);
		const scrolling = [editor, scroller].find(
			(node) => node && node.scrollHeight > node.clientHeight + 1
		);
		await expect(
			scrolling,
			'the long text scrolls inside the field'
		).toBeTruthy();
		await waitFor(() => expect(scrolling!.scrollTop).toBeGreaterThan(0));
	}
};

function SessionHeightResetHarness() {
	const [sessionId, setSessionId] = React.useState(360);
	return (
		<div style={{ position: 'relative' }}>
			<button
				type="button"
				style={{ position: 'absolute', top: 8, left: 8, zIndex: 10 }}
				onClick={() => setSessionId(361)}
			>
				Gespräch wechseln
			</button>
			<ComposerShell
				activeSession={buildMockActiveSession({}, { id: sessionId })}
			/>
		</div>
	);
}

export const SessionHeightReset: Story = {
	name: 'Dragged height resets on conversation change',
	render: () => <SessionHeightResetHarness />,
	play: async ({ canvasElement }) => {
		const canvas = within(canvasElement);
		const dragHandle = await canvas.findByRole('button', {
			name: /ziehen, um den editor zu vergrößern/i
		});
		const originalShell = dragHandle.closest<HTMLElement>(
			'.textarea__wrapper-send-message'
		)!;
		dragHandle.focus();
		// Dispatch on the handle rather than via `userEvent.keyboard`, which
		// sends to whatever holds focus. The composer's editor takes focus back
		// asynchronously, so on a slower machine the key landed on the TipTap
		// contenteditable instead and user-event threw "Not implemented" trying
		// to move the caret — green on macOS, red on the Linux CI runner. Same
		// approach as DragHandle.stories.tsx.
		dragHandle.dispatchEvent(
			new KeyboardEvent('keydown', { key: 'End', bubbles: true })
		);
		await waitFor(() =>
			expect(
				originalShell.getBoundingClientRect().height
			).toBeGreaterThan(196)
		);

		await userEvent.click(
			canvas.getByRole('button', { name: 'Gespräch wechseln' })
		);
		await waitFor(() => {
			const shell = canvasElement.querySelector<HTMLElement>(
				'.textarea__wrapper-send-message'
			);
			if (!shell)
				throw new Error(
					'composer not mounted after conversation switch'
				);
			expect(shell).toBe(originalShell);
			expect(
				Math.round(shell.getBoundingClientRect().height)
			).toBeLessThan(150);
		});
	}
};

/** WP-4: pasting an image into the editor routes into the attachment flow
 *  and the pre-send card shows a real thumbnail instead of a file icon. */
export const ImageAttachmentPreview: Story = {
	name: 'Image attachment preview (pasted)',
	// Wrapped in StrictMode: the pre-send thumbnail must survive the
	// mount → cleanup → mount object-URL cycle (the 1146 KB broken-thumb fix).
	render: () => (
		<StrictMode>
			<ComposerShell />
		</StrictMode>
	),
	play: async ({ canvasElement }) => {
		const editor = await waitFor(() => {
			const node = canvasElement.querySelector<HTMLElement>(
				'[contenteditable="true"]'
			);
			if (!node) {
				throw new Error('composer editor not mounted yet');
			}
			return node;
		});

		const pngBytes = Uint8Array.from(
			atob(
				'iVBORw0KGgoAAAANSUhEUgAAAHgAAABICAYAAAA9HjF/AAAAwElEQVR4nO3RsQkAIBDAwK/dfwXn1DGEeMX1gcyedeia1wEYjMEY/CmD4wyOMzjO4DiD4wyOMzjO4DiD4wyOMzjO4DiD4wyOMzjO4DiD4wyOMzjO4DiD4wyOMzjO4DiD4wyOMzjO4DiD4wyOMzjO4DiD4wyOMzjO4DiD4wyOMzjO4DiD4wyOMzjO4DiD4wyOMzjO4DiD4wyOMzjO4DiD4wyOMzjO4DiD4wyOMzjO4DiD4wyOMzjO4DiD4wyOMzjuAl4Hs8nHnWSXAAAAAElFTkSuQmCC'
			),
			(char) => char.charCodeAt(0)
		);
		const clipboardData = new DataTransfer();
		clipboardData.items.add(
			new File([pngBytes], 'pasted.png', { type: 'image/png' })
		);
		editor.dispatchEvent(
			new ClipboardEvent('paste', {
				clipboardData,
				bubbles: true,
				cancelable: true
			})
		);

		await waitFor(() => {
			const thumb = canvasElement.querySelector(
				'.composerAttachmentCard__thumb'
			);
			if (!thumb) {
				throw new Error('attachment thumbnail not rendered yet');
			}
		});
	}
};

export const ReplyingToMessage: Story = {
	name: 'Replying (m.in_reply_to preview)',
	render: () => (
		<ComposerShell
			replyTo={{
				eventId: '$orig:matrix.example.org',
				author: 'Kanguru Mika 554',
				text: 'Ich habe seit letzter Woche große Probleme mit meinem Vermieter und weiß nicht weiter, weil er auf keinen meiner Briefe antwortet und nun auch noch die Kaution einbehalten möchte.'
			}}
			onCancelReply={() => {}}
		/>
	),
	play: async ({ canvasElement }) => {
		await waitFor(() => {
			expect(
				canvasElement.querySelector('.messageSubmit__replyPreview')
			).toBeTruthy();
		});

		const preview = canvasElement.querySelector(
			'.messageSubmit__replyPreview'
		) as HTMLElement;
		const editor = preview
			.closest('form')
			?.querySelector('.textarea__input') as HTMLElement;
		const editorRect = editor.getBoundingClientRect();

		// Figma "Reply Bar_v2": exactly as wide as the editor, one 32px line.
		expect(Math.round(preview.getBoundingClientRect().left)).toBe(
			Math.round(editorRect.left)
		);
		expect(Math.round(preview.getBoundingClientRect().right)).toBe(
			Math.round(editorRect.right)
		);
		expect(Math.round(preview.getBoundingClientRect().height)).toBe(32);

		// Inside the card, above the editor, never overlapping it.
		expect(preview.getBoundingClientRect().bottom).toBeLessThanOrEqual(
			editorRect.top
		);

		// A long quote ends in an ellipsis instead of growing the bar.
		const text = preview.querySelector(
			'.messageSubmit__replyPreviewText'
		) as HTMLElement;
		expect(getComputedStyle(text).textOverflow).toBe('ellipsis');
		expect(getComputedStyle(text).whiteSpace).toBe('nowrap');

		// The X is a real icon and takes the reply back.
		expect(
			preview.querySelector('.messageSubmit__replyPreviewCancel svg')
		).toBeTruthy();
	}
};

/**
 * Side panel open: the main composer is flush, and a reply still needs room.
 * The flush field fills the shell, so without its own rule the bar would sit
 * on top of the first line of text.
 */
export const ReplyingFlush: Story = {
	name: 'Replying in a flush composer (bar above the field)',
	globals: desktop1440Globals,
	render: () => (
		<ComposerShell
			flushCorner="bottom-left"
			replyTo={{
				eventId: '$orig:matrix.example.org',
				author: 'Kanguru Mika 554',
				text: 'Ich habe seit letzter Woche große Probleme mit meinem Vermieter.'
			}}
			onCancelReply={() => {}}
		/>
	),
	play: async ({ canvasElement }) => {
		const bar = await waitFor(() => {
			const found = canvasElement.querySelector(
				'.messageSubmit__replyPreview'
			) as HTMLElement;
			expect(found).toBeTruthy();
			return found;
		});
		const form = bar.closest('form') as HTMLElement;

		// The card animates between heights, so measure everything together.
		await waitFor(() => {
			const barRect = bar.getBoundingClientRect();
			const editorRect = (
				form.querySelector('.textarea__input') as HTMLElement
			).getBoundingClientRect();
			const cardRect = (
				form.querySelector(
					'.textarea__wrapper-send-message'
				) as HTMLElement
			).getBoundingClientRect();
			expect(Math.round(barRect.bottom)).toBeLessThanOrEqual(
				Math.round(editorRect.top)
			);
			// The field keeps its one-line flush height (MIN_HEIGHT_FLUSH_DESKTOP).
			expect(Math.round(editorRect.height)).toBe(106);
			expect(Math.round(cardRect.height)).toBe(158);
			expect(Math.round(barRect.left)).toBe(Math.round(editorRect.left));
			expect(Math.round(barRect.right)).toBe(
				Math.round(editorRect.right)
			);
		});
	}
};

const EDITING_LONG_TEXT =
	'When some text is written meaning their is something the user can send to the chat room, than onlyshow the red sending state and nothing else at all';

/** Shared assertions for the Figma "Reply Bar_v2" edit banner (9354:206458). */
const expectEditBannerMatchesFigma = async (canvasElement: HTMLElement) => {
	const banner = await waitFor(() => {
		const found = canvasElement.querySelector(
			'.messageSubmit__editPreview'
		) as HTMLElement;
		expect(found).toBeTruthy();
		return found;
	});

	// One 32px line, never wrapping, and flush with the *editor* below it.
	// Figma 18:1990 puts the bar and the text component both at x=16 /
	// width 863 — not at the outer card's edges.
	const editor = banner
		.closest('form')
		?.querySelector('.textarea__input') as HTMLElement;
	const bannerRect = banner.getBoundingClientRect();
	const editorRect = editor.getBoundingClientRect();
	expect(Math.round(bannerRect.height)).toBe(32);
	expect(Math.round(bannerRect.left)).toBe(Math.round(editorRect.left));
	expect(Math.round(bannerRect.right)).toBe(Math.round(editorRect.right));

	const text = banner.querySelector(
		'.messageSubmit__editPreviewText'
	) as HTMLElement;
	expect(getComputedStyle(text).textOverflow).toBe('ellipsis');
	expect(getComputedStyle(text).whiteSpace).toBe('nowrap');
	// Ellipsized, not clipped away: the line box stays one line high.
	expect(Math.round(text.getBoundingClientRect().height)).toBe(16);

	// M3 body-small, emphasized lead in secondary, message in primary.
	expect(getComputedStyle(banner).fontSize).toBe('12px');
	expect(getComputedStyle(banner).lineHeight).toBe('16px');
	const label = banner.querySelector(
		'.messageSubmit__editPreviewLabel'
	) as HTMLElement;
	expect(getComputedStyle(label).fontWeight).toBe('500');

	// The cancel glyph is a real 16px icon, not a "×" character.
	const cancel = banner.querySelector(
		'.messageSubmit__editPreviewCancel'
	) as HTMLElement;
	expect(cancel.querySelector('svg')).toBeTruthy();
	expect(Math.round(cancel.getBoundingClientRect().width)).toBe(16);

	// #978 must not come back through the newly visible preview text.
	expect(banner.textContent).not.toMatch(/\[\[/);

	// #1142: an edit replaces text; a voice note can never be sent as one.
	// The microphone stays visible, greyed out and focusable, and says why.
	const mic = await waitFor(() =>
		within(canvasElement).getByRole('button', {
			name: /Sprachaufnahme|Voice recording/
		})
	);
	const reason =
		/Sprachnachrichten sind beim Bearbeiten nicht möglich|Voice messages are not available while editing a message/;
	expect(mic.getAttribute('aria-disabled')).toBe('true');
	// The reason is a MUI Tooltip + aria-describedby, not a native title.
	expect(mic.getAttribute('title')).toBeNull();
	expect(
		document.getElementById(mic.getAttribute('aria-describedby') ?? '')
			?.textContent ?? ''
	).toMatch(reason);
	expect(Number(getComputedStyle(mic).opacity)).toBeLessThan(0.5);
	mic.focus();
	expect(document.activeElement).toBe(mic);
	await userEvent.click(mic);
	// Clicking records nothing: no recording bar with Stop appears.
	expect(
		within(canvasElement).queryByRole('button', { name: /Stopp|Stop/ })
	).toBeNull();
};

export const EditingMessage: Story = {
	name: 'Editing (m.replace preview)',
	render: () => (
		<ComposerShell
			editingMessage={{
				eventId: '$orig:matrix.example.org',
				text: EDITING_LONG_TEXT
			}}
			onCancelEdit={() => {}}
		/>
	),
	play: async ({ canvasElement }) => {
		await expectEditBannerMatchesFigma(canvasElement);
	}
};

/**
 * Mobile counterpart — Figma 18:6713. Same bar, less room for the text.
 *
 * Uses `phone390Globals`, not `parameters.viewport.defaultViewport`: preview.tsx
 * replaces the viewport options with `phone375` / `phone390` only (#849), so
 * naming a built-in preset like `mobile1` silently leaves the story at desktop
 * width — and this story's whole point is the mobile breakpoint.
 */
export const EditingMessageEnglish: Story = {
	name: 'Editing (m.replace preview) — English, voice note unavailable',
	globals: { locale: 'en' },
	render: () => (
		<ComposerShell
			editingMessage={{
				eventId: '$orig:matrix.example.org',
				text: EDITING_LONG_TEXT
			}}
			onCancelEdit={() => {}}
		/>
	),
	play: async ({ canvasElement }) => {
		await expectEditBannerMatchesFigma(canvasElement);
		await expect(
			within(canvasElement).getByRole('button', {
				name: 'Voice recording'
			})
		).toBeTruthy();
	}
};

export const EditingMessageMobile: Story = {
	name: 'Editing (m.replace preview) — mobile',
	globals: phone390Globals,
	render: () => (
		<ComposerShell
			editingMessage={{
				eventId: '$orig:matrix.example.org',
				text: EDITING_LONG_TEXT
			}}
			onCancelEdit={() => {}}
		/>
	),
	play: async ({ canvasElement }) => {
		await expectEditBannerMatchesFigma(canvasElement);
	}
};

export const GroupChat: Story = {
	name: 'Group chat (multiple recipients)',
	render: () => (
		<ComposerShell
			activeSession={buildMockGroupSession()}
			roomMembers={storybookGroupRoomMembers}
		/>
	)
};

export const GroupComposerShortVisualViewport: Story = {
	...GroupChat,
	name: 'Group composer stays within a short visual viewport',
	globals: phone390Globals,
	beforeEach: () => {
		const viewport = window.visualViewport;
		return () => {
			if (!viewport) return;
			delete (viewport as { height?: number }).height;
			viewport.dispatchEvent(new Event('resize'));
		};
	},
	play: async ({ canvas, canvasElement, userEvent }) => {
		const viewport = window.visualViewport;
		if (!viewport) throw new Error('This story needs the visual viewport');
		const audience = await waitFor(() => {
			const selector = canvasElement.querySelector<HTMLElement>(
				'.textarea__audienceSelector'
			);
			expect(selector).toBeVisible();
			return selector!;
		});
		const shell = audience.closest<HTMLElement>(
			'.textarea__wrapper-send-message'
		)!;
		const editor = await canvas.findByRole('textbox');
		await userEvent.click(editor);
		await userEvent.keyboard('Draft above the keyboard');

		// Simulate a phone keyboard without changing the layout viewport.
		const visibleHeight = 180;
		const heightLimit = Math.round(
			visibleHeight * COMPOSER_MAX_VIEWPORT_FRACTION
		);
		Object.defineProperty(viewport, 'height', {
			configurable: true,
			get: () => visibleHeight
		});
		viewport.dispatchEvent(new Event('resize'));
		await waitFor(() => {
			const card = shell.getBoundingClientRect();
			expect(card.height).toBeLessThanOrEqual(heightLimit);
			expect(audience.getBoundingClientRect().bottom).toBeLessThanOrEqual(
				card.bottom + 1
			);

			const line = editor.querySelector('p')!;
			const lineHeight = Number.parseFloat(
				getComputedStyle(line).lineHeight
			);
			const editorRect = editor.getBoundingClientRect();
			expect(editorRect.height).toBeGreaterThanOrEqual(lineHeight);
			const toolButtons = shell.querySelectorAll(
				'.textarea__figmaToolbar .composerToolbar__button'
			);
			expect(toolButtons.length).toBeGreaterThan(0);
			for (const button of toolButtons) {
				expect(
					button.getBoundingClientRect().bottom
				).toBeLessThanOrEqual(editorRect.top);
			}
		});
		await userEvent.click(editor);
		await expect(editor).toHaveFocus();
		const line = editor.querySelector('p')!;
		window.getSelection()?.collapse(line, line.childNodes.length);
		await userEvent.keyboard('!');
		await expect(editor).toHaveTextContent('Draft above the keyboard!');
	}
};

/** Production caller: both split segments must return focus after Escape. */
export const RecipientMenuKeyboard: Story = {
	...GroupChat,
	name: 'Recipient menu — Escape restores keyboard focus',
	play: async ({ canvasElement }) => {
		const canvas = within(canvasElement);
		await waitFor(() =>
			expect(
				canvasElement.querySelectorAll(
					'.textarea__audienceSelector .splitButton > button'
				)
			).toHaveLength(2)
		);
		const triggers = Array.from(
			canvasElement.querySelectorAll<HTMLButtonElement>(
				'.textarea__audienceSelector .splitButton > button'
			)
		);
		for (const trigger of triggers) {
			trigger.focus();
			await userEvent.keyboard('{Enter}');
			await waitFor(() =>
				expect(trigger.getAttribute('aria-expanded')).toBe('true')
			);
			const dialog = await canvas.findByRole('dialog');
			const popupButton =
				dialog.querySelector<HTMLButtonElement>('button')!;
			popupButton.focus();
			await expect(document.activeElement).toBe(popupButton);
			await userEvent.keyboard('{Escape}');
			await waitFor(() =>
				expect(trigger.getAttribute('aria-expanded')).toBe('false')
			);
			await expect(canvas.queryByRole('dialog')).toBeNull();
			await expect(document.activeElement).toBe(trigger);
		}
		const closedEscape = new KeyboardEvent('keydown', {
			key: 'Escape',
			bubbles: true,
			cancelable: true
		});
		document.dispatchEvent(closedEscape);
		await expect(closedEscape.defaultPrevented).toBe(false);
	}
};

/**
 * The recipient picker exists only in the event chat type (a self-help
 * group's chat, ADR-006 SELF_HELP). Product owner, 11 Dec 2026: "This menu
 * only makes sense for the event chat type … take it out everywhere else."
 */
async function expectNoRecipientPicker(canvasElement: HTMLElement) {
	const canvas = within(canvasElement);
	await canvas.findByRole('textbox');
	// Let the roster settle (options rebuild at 700 ms and 1800 ms, the
	// supervisor directory loads async): the picker would appear by then.
	await new Promise((resolve) => setTimeout(resolve, 2500));
	await expect(
		canvasElement.querySelector('.textarea__audienceSelector')
	).toBeNull();
}

/**
 * An archived live chat stays ended and read-only (Frank, 11 Dec 2026): the
 * composer says so and a send neither goes out nor re-opens the chat.
 */
export const ArchivedLiveChat: Story = {
	name: 'Archived live chat — ended, not re-opened',
	render: () => (
		<ComposerShell
			activeSession={buildMockActiveSession(
				{},
				{ status: 4, conversationType: 'LIVE_CHAT' }
			)}
		/>
	),
	play: async ({ canvas, canvasElement }) => {
		await expect(
			await canvas.findByText('Dieser Chat wurde beendet')
		).toBeVisible();
		await expect(
			canvas.getByText(/Ein beendeter Live-Chat bleibt im Archiv lesbar/)
		).toBeVisible();
		// Pressing send neither sends nor re-opens: the text stays and the
		// ended notice keeps showing.
		const editor = await waitFor(() => {
			const node = canvasElement.querySelector<HTMLElement>(
				'[contenteditable="true"]'
			);
			if (!node) throw new Error('composer editor not mounted yet');
			return node;
		});
		await userEvent.click(editor);
		await userEvent.type(editor, 'Hallo');
		await userEvent.click(
			canvas.getByRole('button', { name: /senden|send/i })
		);
		await expect(editor).toHaveTextContent('Hallo');
		await expect(
			canvas.getByText('Dieser Chat wurde beendet')
		).toBeVisible();
	}
};

/**
 * A live chat ended with "Chat beenden" (status 3), or restored from the
 * archive (the server brings it back as ended): read-only like an archived one.
 */
export const FinishedLiveChat: Story = {
	name: 'Ended live chat — read-only, nothing is sent',
	render: () => (
		<ComposerShell
			activeSession={buildMockActiveSession(
				{},
				{ status: 3, conversationType: 'LIVE_CHAT' }
			)}
		/>
	),
	play: async ({ canvas, canvasElement }) => {
		await expect(
			await canvas.findByText('Dieser Chat wurde beendet')
		).toBeVisible();
		await expect(
			canvas.getByText(/Ein beendeter Live-Chat bleibt im Archiv lesbar/)
		).toBeVisible();
		const editor = await waitFor(() => {
			const node = canvasElement.querySelector<HTMLElement>(
				'[contenteditable="true"]'
			);
			if (!node) throw new Error('composer editor not mounted yet');
			return node;
		});
		await userEvent.click(editor);
		await userEvent.type(editor, 'Hallo');
		await userEvent.click(
			canvas.getByRole('button', { name: /senden|send/i })
		);
		await expect(editor).toHaveTextContent('Hallo');
		await expect(
			canvas.getByText('Dieser Chat wurde beendet')
		).toBeVisible();
	}
};

/** For comparison: an archived counselling case re-opens with a message. */
export const ArchivedCase: Story = {
	name: 'Archived case — a message re-opens it',
	render: () => (
		<ComposerShell
			activeSession={buildMockActiveSession({}, { status: 4 })}
		/>
	),
	play: async ({ canvas }) => {
		await expect(
			await canvas.findByText('Die Beratung ist archiviert.')
		).toBeVisible();
	}
};

export const Supervisor: Story = {
	name: 'Supervisor aside — no recipient picker',
	render: () => (
		<ComposerShell
			activeSession={buildMockActiveSession()}
			roomMembers={storybookGroupRoomMembers}
			isSupervisor={true}
		/>
	),
	play: async ({ canvasElement }) => expectNoRecipientPicker(canvasElement)
};

export const SupervisorInEventChat: Story = {
	name: 'Supervisor aside in a self-help group — no recipient picker',
	render: () => (
		<ComposerShell
			activeSession={buildMockGroupSession()}
			roomMembers={storybookGroupRoomMembers}
			isSupervisor={true}
		/>
	),
	play: async ({ canvasElement }) => expectNoRecipientPicker(canvasElement)
};

export const InternalGroupChat: Story = {
	name: 'Colleagues chat (Kolleg:innen) — no recipient picker',
	render: () => (
		<ComposerShell
			activeSession={buildMockInternalGroupSession()}
			roomMembers={storybookGroupRoomMembers}
			placeholder="Nachricht an die Kolleg:innen"
		/>
	),
	play: async ({ canvasElement }) => expectNoRecipientPicker(canvasElement)
};

export const RecipientMenuOpen: Story = {
	name: 'Recipient menu open — event chat, quiet outline, ✕ inside',
	render: () => (
		<ComposerShell
			activeSession={buildMockGroupSession()}
			roomMembers={storybookGroupRoomMembers}
			shellHeight={760}
		/>
	),
	play: async ({ canvasElement }) => {
		const canvas = within(canvasElement);
		const trigger = await waitFor(() => {
			const button = canvasElement.querySelector<HTMLButtonElement>(
				'.textarea__audienceSelector .splitButton > button'
			);
			expect(button).not.toBeNull();
			return button!;
		});
		await userEvent.click(trigger);
		const menu = await canvas.findByRole('dialog');
		const style = getComputedStyle(menu);
		// Quiet outline role, not the brand red frame.
		await expect(style.borderTopWidth).toBe('1px');
		await expect(style.borderTopColor).toBe(
			resolveColour('var(--m3-outline-variant, #c4c7c8)', menu)
		);
		await expect(style.borderTopColor).not.toBe(
			resolveColour('var(--m3-primary-container, #cc1e1c)', menu)
		);
		const close = within(menu).getByRole('button', {
			name: /Senden-an-Menü schließen|Close send-to menu/
		});
		await expectInsideOutline(menu, close);
		// No own colour: the ✕ sits on the menu's own surface.
		await expect(getComputedStyle(close).backgroundColor).toBe(
			style.backgroundColor
		);
		// The heading never slides under the ✕.
		const heading = menu.querySelector<HTMLElement>(
			'.textarea__audienceSelectorMenuHeading'
		)!;
		const headingText = document.createRange();
		headingText.selectNodeContents(heading);
		await expect(
			headingText.getBoundingClientRect().right
		).toBeLessThanOrEqual(close.getBoundingClientRect().left + 0.5);
		// A long roster scrolls inside the line instead of spilling past it.
		// Only the roster scrolls: the ✕ and the heading never scroll, so
		// nothing slides under the ✕ and covers a section's chevron.
		const roster = menu.querySelector<HTMLElement>(
			'.textarea__audienceSelectorMenuSections'
		)!;
		await expect(['auto', 'scroll']).toContain(
			getComputedStyle(roster).overflowY
		);
		menu.style.maxHeight = '220px';
		await waitFor(() =>
			expect(roster.scrollHeight).toBeGreaterThan(roster.clientHeight)
		);
		roster.scrollTop = roster.scrollHeight;
		await waitFor(() => expect(roster.scrollTop).toBeGreaterThan(0));
		await expectInsideOutline(menu, close);
		await expectReachableAtCentre(close);
		const footer = menu.querySelector<HTMLElement>(
			'.textarea__audienceSelectorMenuFooter'
		);
		if (footer) await expectInsideOutline(menu, footer);
	}
};

export const Mobile: Story = {
	// Was `defaultViewport: 'mobile1'`, which has not resolved since #849
	// removed the built-in presets — the story called itself Mobile and
	// rendered at desktop width.
	globals: phone390Globals,
	render: () => <ComposerShell />,
	play: async ({ canvasElement }) => {
		await expectComposerBottomInset(canvasElement, 16);
	}
};

export const Tablet: Story = {
	globals: tablet834Globals,
	render: () => <ComposerShell />,
	play: async ({ canvasElement }) => {
		await expectComposerBottomInset(canvasElement, 16);
	}
};

/**
 * #1248 — mobile + maximised at a keyboard-sized viewport.
 *
 * The gap that let the bug ship: there was no maximised story at all, so the
 * overlay was only ever reviewed at desktop height, where sizing to the layout
 * viewport looks correct.
 *
 * A Storybook iframe has no soft keyboard, so the keyboard is modelled the only
 * way it can be here — a viewport the height of what is left visible when it is
 * up (390x464). The assertion is the one the issue's acceptance asks for: with
 * the editor maximised, the whole box is inside the visible area, so the
 * toolbar and send button are reachable without scrolling the page.
 */
export const MaximisedMobileKeyboardOpen: Story = {
	name: 'Mobile — maximised, keyboard-sized viewport (#1248)',
	parameters: {
		viewport: {
			options: {
				phone390Keyboard: {
					name: 'Phone 390 · keyboard open',
					styles: { width: '390px', height: '464px' }
				}
			}
		}
	},
	globals: { viewport: { value: 'phone390Keyboard' } },
	render: () => <ComposerShell />,
	play: async ({ canvasElement }) => {
		// The toolbar only mounts once the composer is focused, so click into
		// the editor first — the same order a user follows.
		const input = await waitFor(() => {
			const node = canvasElement.querySelector<HTMLElement>(
				'[contenteditable="true"]'
			);
			if (!node) {
				throw new Error('composer editor not mounted yet');
			}
			return node;
		});
		await userEvent.click(input);

		await choosePlusMenuItem(canvasElement, 'Editor vergrößern');

		// The overlay portals out of `canvasElement`, so query the document.
		const editor = await waitFor(() => {
			const node = document.querySelector<HTMLElement>(
				'.textarea__wrapper-send-message--expanded'
			);
			if (!node) {
				throw new Error('composer did not maximise');
			}
			return node;
		});

		const overlay = document.querySelector<HTMLElement>(
			'.messageSubmit__wrapper--expanded'
		) as HTMLElement;
		await expect(overlay).toBeTruthy();

		const rect = editor.getBoundingClientRect();
		// Fully inside the visible area — nothing above the top edge, nothing
		// past the bottom. Before the fix the box was sized from the layout
		// viewport and overhung both.
		await expect(rect.top).toBeGreaterThanOrEqual(0);
		const overlayRect = overlay.getBoundingClientRect();
		await expect(rect.top).toBeGreaterThanOrEqual(overlayRect.top - 1);
		await expect(rect.bottom).toBeLessThanOrEqual(overlayRect.bottom + 1);
		await expect(rect.height).toBeGreaterThan(0);

		/*
		 * Long text scrolls in the editor, not in the box around it (#1319
		 * review). `.ProseMirror` is the scroll container — absolutely
		 * positioned inside a clipped parent — so the outer input box must NOT
		 * become one: an overflow rule there computes overflow-x to auto too
		 * and turns the counter and editing banner into scroll content.
		 */
		const prose = document.querySelector<HTMLElement>(
			'.messageSubmit__wrapper--expanded .ProseMirror'
		);
		await expect(prose).toBeTruthy();
		await expect(window.getComputedStyle(prose!).overflowY).toBe('auto');
		const inputBox = document.querySelector<HTMLElement>(
			'.textarea__wrapper-send-message--expanded .textarea__input'
		);
		await expect(inputBox).toBeTruthy();
		await expect(window.getComputedStyle(inputBox!).overflowY).toBe(
			'visible'
		);

		/*
		 * The part that actually catches #1248.
		 *
		 * A Storybook iframe has no soft keyboard, so the layout/visual
		 * viewport split that causes the bug cannot occur on its own here —
		 * without this the story passes against the unfixed code too. So the
		 * keyboard is simulated the way iOS presents it: the visual viewport
		 * shrinks while the layout viewport (window.innerHeight) does not.
		 * The overlay has to follow the visible height, not the layout one.
		 */
		const viewport = window.visualViewport;
		// No silent skip (#1319 review): without the API this story proves
		// nothing, and a green run would hide that.
		if (!viewport) {
			throw new Error(
				'window.visualViewport is unavailable — this story cannot verify #1248'
			);
		}
		const layoutHeight = window.innerHeight;
		const keyboardHeight = Math.round(layoutHeight / 2);
		Object.defineProperty(viewport, 'height', {
			configurable: true,
			get: () => keyboardHeight
		});
		viewport.dispatchEvent(new Event('resize'));

		try {
			await waitFor(async () => {
				const shrunk = overlay.getBoundingClientRect();
				await expect(Math.round(shrunk.height)).toBe(keyboardHeight);
				// …and the editor stays inside that smaller box.
				const inside = editor.getBoundingClientRect();
				await expect(inside.bottom).toBeLessThanOrEqual(
					shrunk.bottom + 1
				);
				await expect(inside.top).toBeGreaterThanOrEqual(shrunk.top - 1);
			});
		} finally {
			// `delete` puts the prototype's native getter back. Redefining an own
			// property with the captured value would freeze the height for every
			// story that runs after this one in the same page (#1319 review).
			delete (viewport as unknown as { height?: number }).height;
			viewport.dispatchEvent(new Event('resize'));
		}
	}
};

/** The same control at desktop height, which the issue says must not regress. */
export const MaximisedDesktop: Story = {
	name: 'Desktop — maximised (unchanged by #1248)',
	parameters: {
		viewport: {
			options: {
				desktop1440: {
					name: 'Desktop 1440',
					styles: { width: '1440px', height: '900px' }
				}
			}
		}
	},
	globals: { viewport: { value: 'desktop1440' } },
	render: () => <ComposerShell />,
	play: async ({ canvasElement }) => {
		// The toolbar only mounts once the composer is focused, so click into
		// the editor first — the same order a user follows.
		const input = await waitFor(() => {
			const node = canvasElement.querySelector<HTMLElement>(
				'[contenteditable="true"]'
			);
			if (!node) {
				throw new Error('composer editor not mounted yet');
			}
			return node;
		});
		await userEvent.click(input);

		const maximise = await waitFor(() =>
			within(canvasElement).getByRole('button', {
				// Exact: 'Ziehen, um den Editor zu vergrößern' (the drag
				// handle) would also match a loose pattern.
				name: 'Editor vergrößern'
			})
		);
		await userEvent.click(maximise);

		const editor = await waitFor(() => {
			const node = document.querySelector<HTMLElement>(
				'.textarea__wrapper-send-message--expanded'
			);
			if (!node) {
				throw new Error('composer did not maximise');
			}
			return node;
		});

		const overlay = document.querySelector<HTMLElement>(
			'.messageSubmit__wrapper--expanded'
		) as HTMLElement;
		await expect(overlay).toBeTruthy();

		const rect = editor.getBoundingClientRect();
		// Measured against the overlay, which is what the fix sizes to the
		// visible viewport — the runner's window metrics do not agree with its
		// emulated viewport, so they are not a usable reference here.
		const overlayRect = overlay.getBoundingClientRect();
		await expect(rect.bottom).toBeLessThanOrEqual(overlayRect.bottom + 1);
		await expect(rect.top).toBeGreaterThanOrEqual(overlayRect.top - 1);
		// The overlay lays out over a frame or two after the click, so settle
		// before measuring rather than catching the intermediate height.
		await waitFor(async () => {
			const settled = editor.getBoundingClientRect();
			// Desktop keeps the roomy editor: well over half the overlay.
			await expect(settled.height).toBeGreaterThan(
				overlay.getBoundingClientRect().height * 0.5
			);
		});
	}
};

/**
 * #1249 — repeated maximise/restore.
 *
 * The report is that after one or two cycles on an iPhone the composer stops
 * responding to everything but reopening it. This pins the sequence the issue
 * asks for: ten toggles, checking after **every** one that the editor still
 * accepts input and that the toggle control itself is still there.
 *
 * It does NOT reproduce the reported lock-up — see
 * `docs/agent-tasks/2026-09-06_issue-1249-composer-toggle-lockup/` for what was
 * ruled out and how. It is here as the regression guard the acceptance asks
 * for ("covers repeated toggling — not a single toggle"), so that whatever the
 * cause turns out to be, a regression in the toggle path itself is caught.
 */
export const RepeatedMaximiseToggle: Story = {
	name: 'Mobile — ten maximise/restore cycles stay usable (#1249)',
	globals: phone390Globals,
	render: () => <ComposerShell />,
	play: async ({ canvasElement }) => {
		const editor = await waitFor(() => {
			const node = canvasElement.querySelector<HTMLElement>(
				'[contenteditable="true"]'
			);
			if (!node) {
				throw new Error('composer editor not mounted yet');
			}
			return node;
		});
		await userEvent.click(editor);

		for (let cycle = 1; cycle <= 10; cycle += 1) {
			// The control has to still exist — if a toggle leaves the toolbar in
			// a state without it, the user is stranded.
			await choosePlusMenuItem(
				canvasElement,
				cycle % 2 === 1 ? 'Editor vergrößern' : 'Editor verkleinern'
			);

			// …and the editor has to still take input after every single cycle.
			const live = await waitFor(() => {
				const node = document.querySelector<HTMLElement>(
					'[contenteditable="true"]'
				);
				if (!node) {
					throw new Error(`editor gone after cycle ${cycle}`);
				}
				return node;
			});
			await expect(live.getAttribute('contenteditable')).toBe('true');

			await userEvent.click(live);
			await userEvent.type(live, String(cycle % 10));
			await waitFor(async () => {
				await expect(live.textContent ?? '').toContain(
					String(cycle % 10)
				);
			});
		}

		// The toggle survives all ten cycles.
		await choosePlusMenuItem(canvasElement, 'Editor vergrößern');
		await waitFor(() =>
			expect(
				document.querySelector(
					'.textarea__wrapper-send-message--expanded'
				)
			).not.toBeNull()
		);
	}
};

/**
 * #1324 / #1321 — on touch widths (≤ 899 px) the only way out of the
 * maximised editor is the plus menu's "Editor verkleinern". That menu is
 * portalled to <body>; it has to paint above the maximised overlay, or the
 * editor swallows every tap and the person is stuck. Opened from the docked
 * composer it keeps its old layer below dialogs and snackbars.
 *
 * `userEvent` from `storybook/test` skips hit-testing, which is why #1249's
 * ten-toggle story stayed green while the menu was hidden. So this asserts
 * what is actually under each entry's centre, then taps "Editor verkleinern"
 * with a real pointer.
 */
async function openMaximisedPlusMenu(canvasElement: HTMLElement) {
	const editor = await waitFor(() => {
		const node = canvasElement.querySelector<HTMLElement>(
			'[contenteditable="true"]'
		);
		if (!node) throw new Error('composer editor not mounted yet');
		return node;
	});
	await userEvent.click(editor);
	await userEvent.type(editor, 'a');

	const docked = await openPlusMenu();
	await expect(getComputedStyle(docked).zIndex).toBe('1200');
	await userEvent.click(
		within(docked).getByRole('menuitem', { name: 'Editor vergrößern' })
	);
	await waitFor(() =>
		expect(
			document.querySelector('.messageSubmit__wrapper--expanded')
		).not.toBeNull()
	);

	const menu = await openPlusMenu();
	const entries = within(menu).getAllByRole('menuitem');
	await expect(entries.length).toBeGreaterThan(0);
	// Before the fix every entry hit the maximised editor's ProseMirror div.
	await waitFor(() => {
		for (const entry of entries) {
			expectReachableAtCentre(entry, `"${entry.textContent?.trim()}"`);
		}
	});
	return menu;
}

async function expectMaximisedPlusMenuOnTop(canvasElement: HTMLElement) {
	const menu = await openMaximisedPlusMenu(canvasElement);

	// Real Playwright pointer: it refuses to click a covered element.
	const { userEvent: pointer } = await import('vitest/browser');
	await pointer.click(
		within(menu).getByRole('menuitem', { name: 'Editor verkleinern' })
	);
	await waitFor(() =>
		expect(
			document.querySelector('.messageSubmit__wrapper--expanded')
		).toBeNull()
	);
}

/** The same state left open, for screenshots and manual review (#1324). */
export const MaximisedPlusMenuOpen: Story = {
	name: 'Phone — maximised, plus menu open (#1324)',
	globals: phone390Globals,
	render: () => <ComposerShell />,
	play: async ({ canvasElement }) => {
		await openMaximisedPlusMenu(canvasElement);
	}
};

export const MaximisedPlusMenuAboveEditorPhone: Story = {
	name: 'Phone 390 — maximised, plus menu above the editor (#1324)',
	globals: phone390Globals,
	render: () => <ComposerShell />,
	play: async ({ canvasElement }) => {
		await expectMaximisedPlusMenuOnTop(canvasElement);
	}
};

export const MaximisedPlusMenuAboveEditorTablet: Story = {
	name: 'Tablet 820 — maximised, plus menu above the editor (#1324)',
	globals: tablet820Globals,
	render: () => <ComposerShell />,
	play: async ({ canvasElement }) => {
		await expectMaximisedPlusMenuOnTop(canvasElement);
	}
};

const LONG_RECIPIENT = 'P. BouvierMitSehrLangemNachnamen';
const recipientLayoutMembers = [
	...storybookGroupRoomMembers,
	{
		userId: '@andrea:beratung.local',
		name: 'Patty BouvierMitSehrLangemNachnamen'
	}
];
const RecipientLayoutScenario = ({
	productionSessionFade = true
}: {
	productionSessionFade?: boolean;
}) => (
	<ComposerShell
		productionSessionFade={productionSessionFade}
		activeSession={buildMockGroupSession()}
		roomMembers={recipientLayoutMembers}
		autoFocusEditor={false}
	/>
);
const overlaps = (a: DOMRect, b: DOMRect) =>
	Math.min(a.right, b.right) - Math.max(a.left, b.left) > 0.5 &&
	Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top) > 0.5;

async function expectRecipientClearOfComposer(
	canvasElement: HTMLElement,
	reserveEditor: boolean
) {
	await document.fonts.ready;
	await waitFor(() => {
		const card = canvasElement.querySelector<HTMLElement>(
			'.textarea__wrapper-send-message'
		)!;
		expect(
			card
				.getAnimations()
				.some((animation) => animation.playState === 'running')
		).toBe(false);
		const fade = card.closest<HTMLElement>('.session__gameInputFadeTarget');
		if (fade)
			expect(
				fade
					.getAnimations()
					.some((animation) => animation.playState === 'running')
			).toBe(false);
		const selector = canvasElement.querySelector<HTMLElement>(
			'.textarea__audienceSelector'
		)!;
		const chip = selector
			.querySelector<HTMLElement>('.splitButton')!
			.getBoundingClientRect();
		expect(Math.round(chip.height)).toBe(32);
		const cardBox = card.getBoundingClientRect();
		expect(chip.left).toBeGreaterThanOrEqual(cardBox.left - 0.5);
		expect(chip.right).toBeLessThanOrEqual(cardBox.right + 0.5);
		expect(chip.bottom).toBeLessThanOrEqual(cardBox.bottom + 0.5);
		const controls = Array.from(
			canvasElement.querySelectorAll<HTMLElement>(
				'.textarea__figmaToolbar button, .textarea__attachmentSelect button'
			)
		);
		for (const control of controls) {
			const box = control.getBoundingClientRect();
			if (box.width && box.height)
				expect(
					overlaps(chip, box),
					`recipient overlaps ${control.getAttribute('aria-label')}`
				).toBe(false);
		}
		const editor =
			canvasElement.querySelector<HTMLElement>('.ProseMirror')!;
		const text = editor.querySelector<HTMLElement>('p')!;
		expect(editor.getBoundingClientRect().height).toBeGreaterThan(0);
		expect(
			overlaps(
				chip,
				(reserveEditor ? editor : text).getBoundingClientRect()
			),
			'recipient overlaps editable text'
		).toBe(false);
	});
}

async function recipientLayoutJourney(
	canvasElement: HTMLElement,
	reserveEditor: boolean
) {
	await waitFor(() =>
		expect(
			canvasElement.querySelector(
				'.textarea__audienceSelector .splitButton'
			)
		).not.toBeNull()
	);
	const canvas = within(canvasElement);
	const toggle = () =>
		canvasElement.querySelector<HTMLButtonElement>(
			'.textarea__audienceSelector .splitButton__trailing'
		)!;
	// Explicitly choose All so per-chat memory from another scenario cannot
	// substitute a previously narrowed audience for this geometry check.
	await userEvent.click(toggle());
	const allDialog = await canvas.findByRole('dialog');
	await userEvent.click(
		allDialog.querySelector<HTMLButtonElement>(
			'.textarea__audienceSelectorMenuSelectAll'
		)!
	);
	await userEvent.keyboard('{Escape}');
	await waitFor(() =>
		expect(
			canvasElement.querySelector(
				'.textarea__audienceSelector .splitButton__label'
			)?.textContent
		).toBe('Alle')
	);
	await expectRecipientClearOfComposer(canvasElement, reserveEditor);
	await userEvent.click(toggle());
	const dialog = await canvas.findByRole('dialog');
	for (const button of Array.from(
		dialog.querySelectorAll<HTMLButtonElement>(
			'.textarea__audienceSelectorSectionChevron'
		)
	)) {
		if (button.getAttribute('aria-expanded') === 'false')
			await userEvent.click(button);
	}
	await userEvent.click(
		within(dialog).getByRole('button', {
			name: LONG_RECIPIENT
		})
	);
	await userEvent.keyboard('{Escape}');
	await waitFor(() =>
		expect(
			canvasElement.querySelector(
				'.textarea__audienceSelector .splitButton__label'
			)?.textContent
		).toBe(LONG_RECIPIENT)
	);
	await expectRecipientClearOfComposer(canvasElement, reserveEditor);
	const editor = canvasElement.querySelector<HTMLElement>('.ProseMirror')!;
	await userEvent.click(editor);
	await userEvent.keyboard('Eine Nachricht an die Gruppe.');
	await expectRecipientClearOfComposer(canvasElement, reserveEditor);
	const expand =
		canvasElement.querySelector<HTMLButtonElement>(
			'.textarea__figmaToolbar button[aria-label="Maximieren"]'
		) ||
		Array.from(
			canvasElement.querySelectorAll<HTMLButtonElement>(
				'.textarea__figmaToolbar button'
			)
		).find((button) =>
			/maxim|expand|vergröß/i.test(
				button.getAttribute('aria-label') || ''
			)
		);
	// Up to 899 px the control lives in the plus menu (Frank, 03.11.).
	if (expand) {
		await userEvent.click(expand);
	} else {
		await choosePlusMenuItem(canvasElement, 'Editor vergrößern');
	}
	await waitFor(() =>
		expect(
			canvasElement.querySelector(
				'.textarea__wrapper-send-message--expanded'
			)
		).not.toBeNull()
	);
	await expectRecipientClearOfComposer(canvasElement, reserveEditor);
	await expect(
		canvasElement
			.querySelector('.textarea__wrapper-send-message--expanded')!
			.getBoundingClientRect().height
	).toBeGreaterThan(window.innerHeight * 0.5);
	const viewport = window.visualViewport;
	const viewTop = viewport?.offsetTop || 0;
	const viewLeft = viewport?.offsetLeft || 0;
	const viewBottom = viewTop + (viewport?.height || window.innerHeight);
	const viewRight = viewLeft + (viewport?.width || window.innerWidth);
	await waitFor(() => {
		const card = canvasElement.querySelector<HTMLElement>(
			'.textarea__wrapper-send-message--expanded'
		)!;
		const cardBox = card.getBoundingClientRect();
		const recipient = canvasElement
			.querySelector<HTMLElement>('.textarea__audienceSelector')!
			.getBoundingClientRect();
		expect(
			cardBox.top,
			'expanded composer must remain below the viewport top'
		).toBeGreaterThanOrEqual(viewTop - 0.5);
		expect(
			cardBox.bottom,
			'expanded composer must remain above the viewport bottom'
		).toBeLessThanOrEqual(viewBottom + 0.5);
		expect(cardBox.left).toBeGreaterThanOrEqual(viewLeft - 0.5);
		expect(cardBox.right).toBeLessThanOrEqual(viewRight + 0.5);
		expect(
			recipient.bottom,
			'recipient must remain reachable inside the visible viewport'
		).toBeLessThanOrEqual(viewBottom + 0.5);
	});
	const fade = canvasElement.querySelector<HTMLElement>(
		'.session__gameInputFadeTarget'
	);
	if (fade) {
		await expect(getComputedStyle(fade).transform).toBe('none');
		const collapse = Array.from(
			canvasElement.querySelectorAll<HTMLButtonElement>(
				'.textarea__figmaToolbar button'
			)
		).find((button) =>
			/minim|verkleiner/i.test(button.getAttribute('aria-label') || '')
		);
		if (collapse) {
			await userEvent.click(collapse);
		} else {
			await choosePlusMenuItem(canvasElement, 'Editor verkleinern');
		}
		await waitFor(() =>
			expect(
				canvasElement.querySelector(
					'.textarea__wrapper-send-message--expanded'
				)
			).toBeNull()
		);
		await expect(getComputedStyle(fade).transform).not.toBe('none');
	}
}

export const RecipientLayoutPhone: Story = {
	name: 'Recipient layout — 390px All, long target and expanded',
	globals: phone390Globals,
	render: () => <RecipientLayoutScenario />,
	play: async ({ canvasElement }) =>
		recipientLayoutJourney(canvasElement, true)
};
export const RecipientLayoutTablet: Story = {
	name: 'Recipient layout — 820px All, long target and expanded',
	parameters: {
		viewport: {
			options: {
				recipientTablet820: {
					name: 'Recipient tablet 820',
					styles: { width: '820px', height: '1180px' },
					type: 'tablet'
				}
			}
		}
	},
	globals: { viewport: { value: 'recipientTablet820' } },
	render: () => <RecipientLayoutScenario />,
	play: async ({ canvasElement }) =>
		recipientLayoutJourney(canvasElement, true)
};
export const RecipientLayoutDesktop: Story = {
	name: 'Recipient layout — desktop retains the shared control',
	globals: desktop1440Globals,
	render: () => <RecipientLayoutScenario productionSessionFade={false} />,
	play: async ({ canvasElement }) =>
		recipientLayoutJourney(canvasElement, false)
};

/**
 * #1142 — voice note: record, stop, review, then discard or send.
 *
 * Storybook has no microphone, so a minimal `MediaRecorder` and
 * `getUserMedia` stand in for the browser's. The composer itself is the real
 * production component; only the capture device is faked. The fake is removed
 * again when the story ends so it cannot leak into the next story.
 */
class FakeMediaRecorder {
	static isTypeSupported = () => true;
	state: 'inactive' | 'recording' = 'inactive';
	mimeType = 'audio/webm';
	ondataavailable: ((event: { data: Blob }) => void) | null = null;
	onstop: (() => void) | null = null;
	onerror: (() => void) | null = null;
	start() {
		this.state = 'recording';
	}
	stop() {
		this.state = 'inactive';
		this.ondataavailable?.({
			data: new Blob(['recorded audio'], { type: this.mimeType })
		});
		this.onstop?.();
	}
}

const installFakeMicrophone = () => {
	const realRecorder = window.MediaRecorder;
	const mediaDevices = navigator.mediaDevices;
	const realGetUserMedia = mediaDevices?.getUserMedia;
	(window as any).MediaRecorder = FakeMediaRecorder;
	if (mediaDevices) {
		mediaDevices.getUserMedia = (async () => ({
			getTracks: () => [{ stop: () => {} }]
		})) as any;
	}
	return () => {
		(window as any).MediaRecorder = realRecorder;
		if (mediaDevices && realGetUserMedia) {
			mediaDevices.getUserMedia = realGetUserMedia;
		}
	};
};

const voiceMicButton = (canvas: ReturnType<typeof within>) =>
	canvas.getByRole('button', { name: /Sprachaufnahme|Voice recording/ });

async function startVoiceNote(canvasElement: HTMLElement) {
	const canvas = within(canvasElement);
	const mic = await waitFor(() => voiceMicButton(canvas));
	await userEvent.click(mic);
	await canvas.findByRole('button', { name: /^(Stopp|Stop)$/ });
	return canvas;
}

async function recordVoiceNote(canvasElement: HTMLElement) {
	const canvas = await startVoiceNote(canvasElement);
	await userEvent.click(
		canvas.getByRole('button', { name: /^(Stopp|Stop)$/ })
	);
	await canvas.findByRole('button', {
		name: /Sprachnachricht verwerfen|Discard voice message/
	});
	return canvas;
}

export const VoiceNoteIdle: Story = {
	name: 'Voice note — idle (nothing recording)',
	render: () => <ComposerShell />,
	play: async ({ canvasElement }) => {
		const canvas = within(canvasElement);
		const mic = await waitFor(() => voiceMicButton(canvas));
		expect(mic.getAttribute('aria-pressed')).not.toBe('true');
		expect(
			canvas.queryByRole('button', { name: /^(Stopp|Stop)$/ })
		).toBeNull();
	}
};

export const VoiceNoteRecording: Story = {
	// Product owner, 03.12.2026: Send stays live while recording; pressing it
	// stops the take and sends it straight away (the Stop button still opens
	// the review).
	name: 'Voice note — recording (Stop, Cancel; Send ready)',
	beforeEach: installFakeMicrophone,
	render: () => <ComposerShell />,
	play: async ({ canvasElement }) => {
		const canvas = await startVoiceNote(canvasElement);
		expect(
			canvas.getByRole('button', { name: /Abbrechen|Cancel/ })
		).toBeTruthy();
		expect(
			(
				canvas.getByRole('button', {
					name: /Nachricht senden|Send message/
				}) as HTMLButtonElement
			).disabled
		).toBe(false);
	}
};

export const VoiceNoteReview: Story = {
	name: 'Voice note — review after Stop (Play, Discard, Send)',
	beforeEach: installFakeMicrophone,
	render: () => <ComposerShell />,
	play: async ({ canvasElement }) => {
		const canvas = await recordVoiceNote(canvasElement);
		// Stop must not have sent anything: the review is still on screen and
		// Send is an explicit, enabled choice next to Play and Discard.
		expect(
			canvas.getByRole('button', {
				name: /Sprachnachricht abspielen|Play voice message/
			})
		).toBeTruthy();
		expect(
			(
				canvas.getByRole('button', {
					name: /Nachricht senden|Send message/
				}) as HTMLButtonElement
			).disabled
		).toBe(false);
		// Discard is a real button, reachable with the keyboard.
		const discard = canvas.getByRole('button', {
			name: /Sprachnachricht verwerfen|Discard voice message/
		});
		discard.focus();
		expect(document.activeElement).toBe(discard);
		discard.blur();

		// The field keeps all four edges in review, and no extra red line.
		const field = canvasElement.querySelector(
			'.textarea__input'
		) as HTMLElement;
		expect(getComputedStyle(field).borderBottomStyle).toBe('solid');
		expect(getComputedStyle(field, '::after').content).toBe('none');
	}
};

export const VoiceNoteReviewDiscard: Story = {
	name: 'Voice note — Discard returns to idle, re-record possible',
	beforeEach: installFakeMicrophone,
	render: () => <ComposerShell />,
	play: async ({ canvasElement }) => {
		const canvas = await recordVoiceNote(canvasElement);
		await userEvent.click(
			canvas.getByRole('button', {
				name: /Sprachnachricht verwerfen|Discard voice message/
			})
		);
		await waitFor(() =>
			expect(
				canvas.queryByRole('button', {
					name: /Sprachnachricht verwerfen|Discard voice message/
				})
			).toBeNull()
		);
		expect(
			(
				canvas.getByRole('button', {
					name: /Nachricht senden|Send message/
				}) as HTMLButtonElement
			).disabled
		).toBe(true);
		await startVoiceNote(canvasElement);
	}
};

export const VoiceNoteReviewMobile: Story = {
	name: 'Voice note — review at 390 px',
	globals: phone390Globals,
	beforeEach: installFakeMicrophone,
	render: () => <ComposerShell />,
	play: async ({ canvasElement }) => {
		const canvas = await recordVoiceNote(canvasElement);
		const review =
			canvasElement.querySelector<HTMLElement>('.voiceNoteRow');
		const editor =
			canvasElement.querySelector<HTMLElement>('.textarea__input');
		expect(review).toBeTruthy();
		expect(editor).toBeTruthy();
		// The whole review (player and Discard) sits inside the composer at
		// 390 px — nothing is clipped at the top or pushed past the sides.
		const reviewRect = review!.getBoundingClientRect();
		const editorRect = editor!.getBoundingClientRect();
		expect(reviewRect.top).toBeGreaterThanOrEqual(editorRect.top);
		expect(reviewRect.bottom).toBeLessThanOrEqual(editorRect.bottom);
		expect(reviewRect.left).toBeGreaterThanOrEqual(editorRect.left);
		expect(reviewRect.right).toBeLessThanOrEqual(editorRect.right);
		expect(
			canvas.getByRole('button', {
				name: /Sprachnachricht verwerfen|Discard voice message/
			})
		).toBeTruthy();
	}
};

const ReplyExperienceShell = () => {
	const [replying, setReplying] = React.useState(true);
	return (
		<>
			<ComposerShell
				replyTo={
					replying
						? {
								eventId: '$orig:matrix.example.org',
								author: 'Kanguru Mika 554',
								text: 'Ich habe seit letzter Woche große Probleme mit meinem Vermieter und weiß nicht weiter, weil er auf keinen meiner Briefe antwortet und nun auch noch die Kaution einbehalten möchte.'
							}
						: null
				}
				onCancelReply={() => setReplying(false)}
			/>
			{!replying && (
				<button type="button" onClick={() => setReplying(true)}>
					Wieder antworten
				</button>
			)}
		</>
	);
};

/** X nimmt die Antwort zurück, darunter wieder der normale Composer. */
export const ReplyExperience: Story = {
	name: 'Erlebnis — Antworten und zurücknehmen',
	render: () => <ReplyExperienceShell />,
	play: async ({ canvasElement }) => {
		const canvas = within(canvasElement);
		await userEvent.click(
			await canvas.findByRole('button', {
				name: /Antwort verwerfen|discard/i
			})
		);
		await waitFor(() =>
			expect(
				canvasElement.querySelector('.messageSubmit__replyPreview')
			).toBeNull()
		);
		await userEvent.click(
			canvas.getByRole('button', { name: 'Wieder antworten' })
		);
		await waitFor(() =>
			expect(
				canvasElement.querySelector('.messageSubmit__replyPreview')
			).toBeTruthy()
		);
	}
};

/** Auf dem Telefon liegt die Leiste über der Karte, der Composer bleibt unverändert. */
export const ReplyExperienceMobile: Story = {
	name: 'Erlebnis — Antworten, Telefon',
	render: () => <ReplyExperienceShell />,
	globals: phone390Globals
};

/** Zu große Datei: die Meldung steht auf der Karte der Datei, nicht mehr als Snackbar. */
export const AttachmentTooLargeCard: Story = {
	name: 'Erlebnis — Datei zu groß, Meldung auf der Karte',
	render: () => <ComposerShell />,
	play: async ({ canvasElement }) => {
		const canvas = within(canvasElement);
		const input = await waitFor(() => {
			const found = canvasElement.querySelector(
				'.textarea__attachmentInput'
			) as HTMLInputElement;
			expect(found).toBeTruthy();
			return found;
		});
		const tooBig = new File([new ArrayBuffer(10_000_001)], 'scan.pdf', {
			type: 'application/pdf'
		});
		await userEvent.upload(input, tooBig);
		const alert = await canvas.findByRole('alert');
		expect(alert.closest('.composerAttachmentCard')).toBeTruthy();
		expect(
			canvasElement.querySelector('.messageSubmitInfoDock')
		).toBeNull();
		await userEvent.click(
			canvas.getByRole('button', { name: /scan\.pdf entfernen/ })
		);
		await waitFor(() => expect(canvas.queryByRole('alert')).toBeNull());
		// Leave it open for whoever looks at the story.
		await userEvent.upload(input, tooBig);
		await canvas.findByRole('alert');
	}
};

/** The @ button opens the list in the real composer, ready to click through. */
export const MentionExperience: Story = {
	name: 'Erlebnis — @ im echten Composer',
	render: () => <ComposerShell />,
	parameters: {
		a11y: {
			// The list opens at the caret, so it lies over the toolbar until it
			// closes. Axe reads that as a target too small to hit.
			context: { exclude: ['.composerToolbar__button--scrollToNewest'] }
		}
	},
	play: async ({ canvasElement }) => {
		const canvas = within(canvasElement);
		await userEvent.click(
			await canvas.findByRole('button', { name: /erwähnen|mention/i })
		);
		await waitFor(() =>
			expect(document.querySelector('.mentionList')).toBeTruthy()
		);
		// Speaks from the @: right above the caret, its corner square there.
		const list = document.querySelector('.mentionList') as HTMLElement;
		const paragraph = canvasElement.querySelector(
			'.ProseMirror p'
		) as HTMLElement;
		await waitFor(() => {
			const gap =
				paragraph.getBoundingClientRect().top -
				list.getBoundingClientRect().bottom;
			expect(gap).toBeGreaterThanOrEqual(0);
			expect(gap).toBeLessThan(12);
			expect(getComputedStyle(list).borderBottomLeftRadius).toBe('0px');
		});
	}
};

/**
 * A 1:1 counselling chat: the advice seeker reads every message, threads
 * included, so @ offers them and nobody else. A colleague is never named in
 * front of them — not from the centre list, not even one in the room.
 */
export const MentionCounsellingOnlyAdviceSeeker: Story = {
	name: 'Erlebnis — @ im Beratungschat nur die ratsuchende Person',
	render: () => (
		<ComposerShell
			activeSession={buildMockActiveSession(
				{
					user: {
						username: 'sanftes.alpaka.kala',
						displayName: 'Sanftes Alpaka Kala',
						sessionData: {}
					}
				},
				{ askerMatrixUserId: '@sanftes.alpaka.kala:beratung.local' }
			)}
			roomMembers={[
				{
					userId: '@sanftes.alpaka.kala:beratung.local',
					name: 'Sanftes Alpaka Kala'
				},
				{ userId: '@a.kraeger:beratung.local', name: 'A. Kräger' }
			]}
		/>
	),
	parameters: {
		a11y: {
			// Same as MentionExperience: the list opens over the toolbar.
			context: { exclude: ['.composerToolbar__button--scrollToNewest'] }
		}
	},
	play: async ({ canvasElement }) => {
		const canvas = within(canvasElement);
		await userEvent.click(
			await canvas.findByRole('button', { name: /erwähnen|mention/i })
		);
		const body = within(document.body);
		await waitFor(() =>
			expect(body.getAllByRole('checkbox')).toHaveLength(1)
		);
		const list = document.querySelector('.mentionList') as HTMLElement;
		expect(list.textContent).toMatch(/alpaka\.kala/i);
		expect(list.textContent).not.toMatch(/Kräger|Lehmann/);
	}
};

export const MentionGroupOnlyJoinedMembers: Story = {
	...MentionCounsellingOnlyAdviceSeeker,
	name: 'Erlebnis — @ im Gesprächskreis nur beigetretene Personen',
	render: () => {
		const group = buildMockGroupSession();
		return (
			<ComposerShell
				activeSession={{
					...group,
					item: {
						...group.item,
						conversationType: Modality.SELF_HELP
					},
					consultant: {
						...group.consultant,
						username: 'alex.abwesend',
						displayName: 'Alex Abwesend'
					}
				}}
				roomMembers={[
					{
						userId: '@alpaka.leon:beratung.local',
						name: 'Alpaka Leon'
					},
					{ userId: '@bruno.p:beratung.local', name: 'Bruno P.' },
					// Invited, never joined: the joined-member filter keeps
					// them out, so this story fails if that filter goes.
					{
						userId: '@alex.abwesend:beratung.local',
						name: 'Alex Abwesend',
						membership: 'invite'
					}
				]}
			/>
		);
	},
	play: async ({ canvas, userEvent }) => {
		await userEvent.type(await canvas.findByRole('textbox'), '@');
		const body = within(document.body);
		await waitFor(() => {
			expect(body.getAllByRole('checkbox')).toHaveLength(2);
			const list = document.querySelector('.mentionList');
			expect(list?.textContent).toMatch(/A\. Leon/);
			expect(list?.textContent).toMatch(/B\. P\./);
			expect(list?.textContent).not.toMatch(/Abwesend/);
		});
	}
};

/**
 * Several people: tick them, search in between, click beside the list. Set in
 * the supervision side room, where no advice seeker reads along and the
 * centre's colleagues stay mentionable.
 */
export const MentionSeveralPeople: Story = {
	name: 'Erlebnis — @ mehrere Personen auswählen',
	render: () => (
		<ComposerShell
			placeholder="Nachricht an die Supervision"
			targetRoomId="!supervision-storybook:example.org"
			supervisionRoomId="!supervision-storybook:example.org"
		/>
	),
	play: async ({ canvasElement }) => {
		const canvas = within(canvasElement);
		await userEvent.click(
			await canvas.findByRole('button', { name: /erwähnen|mention/i })
		);
		const body = within(document.body);
		const boxes = await body.findAllByRole('checkbox');
		expect(boxes.length).toBeGreaterThan(1);

		await userEvent.click(boxes[0]);
		await userEvent.click(body.getAllByRole('checkbox')[1]);

		// Still open, so a second person can be ticked.
		expect(document.querySelector('.mentionList')).toBeTruthy();
		expect(document.querySelector('.mentionList__hint')).toBeTruthy();
		expect(
			body
				.getAllByRole('checkbox')
				.filter((box) => (box as HTMLInputElement).checked)
		).toHaveLength(2);

		// A click into nothing inserts both and closes the list.
		await userEvent.click(document.body);
		await waitFor(() =>
			expect(document.querySelector('.mentionList')).toBeNull()
		);
		expect(
			canvasElement.querySelectorAll('.ProseMirror .messageItem__mention')
		).toHaveLength(2);
	}
};

/** Up to 899 px, emoji, mention, attachment and maximize live in the plus menu. */
async function choosePlusMenuItem(canvasElement: HTMLElement, name: string) {
	await userEvent.click(
		await within(canvasElement).findByRole('button', {
			name: 'Weitere Werkzeuge'
		})
	);
	await userEvent.click(
		await within(document.body).findByRole('menuitem', { name })
	);
}

/**
 * Open the phone's "+" menu wherever the action bar is (the maximised
 * composer portals it out of the canvas) and return the menu.
 */
async function openPlusMenu() {
	const bar = await waitFor(() => {
		const node = document.querySelector<HTMLElement>(
			'[data-cy="composer-action-bar"]'
		);
		if (!node) throw new Error('action bar not mounted');
		return node;
	});
	await userEvent.click(
		within(bar).getByRole('button', { name: 'Weitere Werkzeuge' })
	);
	return within(document.body).findByRole('menu', {
		name: 'Weitere Werkzeuge'
	});
}

const favouriteProps = {
	onMobileNavigateBack: () => {},
	mobileUnreadCount: 3
};

/** Frank (03.11.): round, calm buttons; the arrow calls when new messages wait. */
export const FavouritePhone: Story = {
	name: 'Favorit — Telefon, neue Nachricht',
	globals: phone390Globals,
	render: () => <ComposerShell {...favouriteProps} />,
	play: async ({ canvasElement }) => {
		const bar = canvasElement.querySelector<HTMLElement>(
			'[data-cy="composer-action-bar"]'
		)!;
		await waitFor(() =>
			expect(bar.querySelectorAll('button')).toHaveLength(5)
		);
		expect(
			bar.querySelector(
				'.composerToolbar__button--scrollToNewest--unread'
			)
		).toBeTruthy();
	}
};

export const FavouritePhoneFormatBox: Story = {
	name: 'Favorit — Telefon, graue Format-Box',
	globals: phone390Globals,
	render: () => <ComposerShell onMobileNavigateBack={() => {}} />,
	play: async ({ canvasElement }) => {
		const canvas = within(canvasElement);
		const toggle = await canvas.findByRole('button', {
			name: /Zurück zu allen Werkzeugen|all tools/i
		});
		await userEvent.click(toggle);
		const tray = canvasElement.querySelector<HTMLElement>(
			'[data-cy="composer-format-tray"]'
		)!;
		expect(tray).toBeTruthy();
		// The action bar stays below the box, the T-pen lit.
		expect(
			canvasElement.querySelector('[data-cy="composer-action-bar"]')
		).toBeTruthy();
		expect(toggle.getAttribute('aria-expanded')).toBe('true');
		expect(
			within(tray).getByRole('button', { name: 'Textstil' })
		).toBeTruthy();
	}
};

export const FavouritePhoneFormatBoxOverReply: Story = {
	name: 'Favorit — Telefon, Format-Box über der Antwort',
	globals: phone390Globals,
	render: () => (
		<ComposerShell
			onMobileNavigateBack={() => {}}
			replyTo={{
				eventId: '$orig:matrix.example.org',
				author: 'Kanguru Mika 554',
				text: 'Ich habe seit letzter Woche große Probleme mit meinem Vermieter.'
			}}
			onCancelReply={() => {}}
		/>
	),
	play: async ({ canvasElement }) => {
		const canvas = within(canvasElement);
		await userEvent.click(
			await canvas.findByRole('button', {
				name: /Zurück zu allen Werkzeugen|all tools/i
			})
		);
		const tray = canvasElement
			.querySelector('[data-cy="composer-format-tray"]')!
			.getBoundingClientRect();
		const reply = canvasElement
			.querySelector('.messageSubmit__contextBar')!
			.getBoundingClientRect();
		expect(tray.bottom).toBeLessThanOrEqual(reply.top);
	}
};

export const FavouritePhonePlusMenu: Story = {
	name: 'Favorit — Telefon, Plus-Menü',
	globals: phone390Globals,
	render: () => <ComposerShell onMobileNavigateBack={() => {}} />,
	play: async ({ canvasElement }) => {
		await userEvent.click(
			await within(canvasElement).findByRole('button', {
				name: 'Weitere Werkzeuge'
			})
		);
		const menu = within(document.body).getByRole('menu');
		for (const name of [
			'Anhang hinzufügen',
			'Emoji-Auswahl',
			'Person erwähnen',
			'Editor vergrößern'
		]) {
			expect(within(menu).getByText(name)).toBeTruthy();
		}
	}
};

export const FavouritePhoneMaximisedFormatBox: Story = {
	name: 'Favorit — Telefon, Format-Box im maximierten Editor',
	globals: phone390Globals,
	render: () => <ComposerShell onMobileNavigateBack={() => {}} />,
	play: async ({ canvasElement }) => {
		await choosePlusMenuItem(canvasElement, 'Editor vergrößern');
		await userEvent.click(
			await within(canvasElement).findByRole('button', {
				name: /Zurück zu allen Werkzeugen|all tools/i
			})
		);
		const card = await waitFor(() => {
			const node = document.querySelector<HTMLElement>(
				'.textarea__wrapper-send-message--expanded'
			);
			if (!node) {
				throw new Error('composer did not maximise');
			}
			return node;
		});
		const tray = card.querySelector<HTMLElement>(
			'[data-cy="composer-format-tray"]'
		)!;
		expect(tray).toBeTruthy();
		// The card clips its children: the box has to sit inside it, and the
		// text must start below the box.
		const cardBox = card.getBoundingClientRect();
		const trayBox = tray.getBoundingClientRect();
		expect(trayBox.top).toBeGreaterThanOrEqual(cardBox.top);
		expect(trayBox.right).toBeLessThanOrEqual(cardBox.right);
		expect(
			card.querySelector('.ProseMirror')!.getBoundingClientRect().top
		).toBeGreaterThanOrEqual(trayBox.bottom);
		expect(
			within(tray).getByRole('button', { name: 'Textstil' })
		).toBeTruthy();
		// Typing must not shrink the maximised card back to one line.
		await userEvent.type(card.querySelector('.ProseMirror')!, 'Hallo');
		await new Promise((resolve) => setTimeout(resolve, 400));
		expect(card.getBoundingClientRect().height).toBeGreaterThan(
			window.innerHeight * 0.5
		);
	}
};

export const FavouritePhoneRecording: Story = {
	name: 'Favorit — Telefon, Aufnahme läuft',
	globals: phone390Globals,
	beforeEach: installFakeMicrophone,
	render: () => <ComposerShell onMobileNavigateBack={() => {}} />,
	play: async ({ canvasElement }) => {
		await startVoiceNote(canvasElement);
		expect(
			canvasElement.querySelector('.composerToolbar__button--recording')
		).toBeTruthy();
	}
};

export const FavouriteDesktop: Story = {
	name: 'Favorit — Desktop, neue Nachricht',
	globals: desktop1440Globals,
	render: () => <ComposerShell mobileUnreadCount={3} />
};

export const FavouriteDesktopRecording: Story = {
	name: 'Favorit — Desktop, Aufnahme läuft',
	globals: desktop1440Globals,
	beforeEach: installFakeMicrophone,
	render: () => <ComposerShell />,
	play: async ({ canvasElement }) => {
		await startVoiceNote(canvasElement);
	}
};

/** The T-pen opens every format in the real composer, ready to click through. */
export const FormatsExperience: Story = {
	name: 'Erlebnis — Formate im echten Composer',
	render: () => <ComposerShell />,
	play: async ({ canvasElement }) => {
		const canvas = within(canvasElement);
		await userEvent.click(
			await canvas.findByRole('button', {
				name: /Zurück zu allen Werkzeugen|all tools/i
			})
		);
		await canvas.findByRole('button', { name: 'Textstil' });
	}
};

/**
 * Selection reply on the phone (PR #2232 review): three queued passages plus
 * a reply stack above the card. The form reserves the whole stack, and the
 * format tray rests above the stack instead of on its lowest bar.
 */
export const PendingQuotesStackMobile: Story = {
	name: 'Queued passage quotes — mobile stack',
	globals: phone390Globals,
	render: () => (
		<ComposerShell
			replyTo={{
				eventId: '$reply:matrix.example.org',
				author: 'Anna',
				text: 'Earlier message'
			}}
			onCancelReply={() => {}}
			pendingQuotes={[1, 2, 3].map((n) => ({
				id: `q${n}`,
				eventId: `$quote${n}:matrix.example.org`,
				author: 'Anna',
				excerpt: `Marked passage ${n}`
			}))}
			onRemovePendingQuote={() => {}}
			onSendPendingQuotes={() => {}}
			onMobileNavigateBack={() => {}}
		/>
	),
	play: async ({ canvasElement }) => {
		const stack = await waitFor(() => {
			const element = canvasElement.querySelector<HTMLElement>(
				'.messageSubmit__contextStack'
			);
			expect(element).toBeTruthy();
			return element!;
		});
		await userEvent.click(
			await within(canvasElement).findByRole('button', {
				name: /Zurück zu allen Werkzeugen|all tools/i
			})
		);
		const tray = await waitFor(() => {
			const element = canvasElement.querySelector<HTMLElement>(
				'.messageSubmit__formatTray'
			);
			expect(element).toBeTruthy();
			return element!;
		});
		const form = canvasElement.querySelector<HTMLElement>('form.textarea')!;
		await waitFor(() => {
			const stackBox = stack.getBoundingClientRect();
			const trayBox = tray.getBoundingClientRect();
			// The tray clears the topmost bar, never covering a remove button.
			expect(Math.round(trayBox.bottom)).toBeLessThanOrEqual(
				Math.round(stackBox.top)
			);
			// The form reserves the stack and the tray above the card.
			expect(
				Math.round(form.getBoundingClientRect().top)
			).toBeLessThanOrEqual(Math.round(trayBox.top));
		});
	}
};
