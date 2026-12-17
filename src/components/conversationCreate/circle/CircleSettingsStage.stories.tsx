import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, userEvent, waitFor, within } from 'storybook/test';
import {
	desktop1440Globals,
	phone390Globals,
	tablet820Globals
} from '../../message/messageStoryShell';
import { AuthenticatedBuildIdentityBoundary } from '../../app/BuildIdentity';
import { CircleSettingsStage, COLLEAGUES } from './circleSettingsStage';

/**
 * #1499 items 3 and 4 on the wired stage: the real `CircleSettingsView`
 * ("Einstellungen für den Gesprächskreis") inside the consultant app frame at
 * 1440 and 390.
 *
 * - Co-moderator menu with nobody to pick: a disabled "Keine Person
 *   verfügbar" line and a "Hilfe" entry that opens the post-creation help.
 * - Welcome / rules editor: translate action in the language row (no longer
 *   floating over the field), every tenant language as a chip, and on desktop
 *   the two text boxes grow to fill the card.
 */

const meta = {
	title: 'ConversationCreate/Circle settings stage',
	component: CircleSettingsStage,
	tags: ['autodocs'],
	parameters: {
		layout: 'fullscreen',
		router: { initialPath: '/sessions/consultant/sessionView' }
	},
	args: {
		layout: 'desktop',
		people: [],
		activeLanguages: ['de', 'en', 'ru']
	}
} satisfies Meta<typeof CircleSettingsStage>;

export default meta;
type Story = StoryObj<typeof meta>;

const page = (canvasElement: HTMLElement) =>
	within(canvasElement.ownerDocument.body);

const openModeratorMenu = async (canvasElement: HTMLElement) => {
	const canvas = within(canvasElement);
	const picker = canvasElement.querySelector(
		'.circleSettings__moderatorPicker'
	) as HTMLElement;
	picker.scrollIntoView({ block: 'center' });
	await userEvent.click(
		within(picker).getByRole('button', {
			name: /Liste der Co-Moderator:innen/
		})
	);
	await expect(await page(canvasElement).findByRole('listbox')).toBeVisible();
	return canvas;
};

/** #1499 *3 — nobody to pick: the menu still says so, and offers help. */
export const CoModeratorEmptyDesktop: Story = {
	name: 'Co-moderator menu · nobody available · 1440',
	globals: desktop1440Globals,
	args: { layout: 'desktop', people: [] },
	play: async ({ canvasElement }) => {
		await openModeratorMenu(canvasElement);
		const listbox = page(canvasElement).getByRole('listbox');
		const empty = within(listbox).getByRole('option', {
			name: 'Keine Person verfügbar'
		});
		await expect(empty).toHaveAttribute('aria-disabled', 'true');
		await expect(
			page(canvasElement).getByRole('button', { name: 'Hilfe' })
		).toBeVisible();
		await expect(
			within(listbox).queryByRole('option', { name: 'Hilfe' })
		).toBeNull();
	}
};

export const CoModeratorEmptyMobile: Story = {
	name: 'Co-moderator menu · nobody available · 390',
	globals: phone390Globals,
	args: { layout: 'mobile', people: [] },
	play: CoModeratorEmptyDesktop.play
};

/** "Hilfe" opens the explanation of the post-creation path. */
export const CoModeratorHelpDialog: Story = {
	name: 'Co-moderator help dialog · 1440',
	globals: desktop1440Globals,
	args: { layout: 'desktop', people: [] },
	play: async ({ canvasElement }) => {
		await openModeratorMenu(canvasElement);
		await userEvent.click(
			page(canvasElement).getByRole('button', { name: 'Hilfe' })
		);
		const dialog = await page(canvasElement).findByRole('dialog', {
			name: 'Co-Moderation später einladen'
		});
		await expect(within(dialog).getAllByRole('listitem')).toHaveLength(3);
		await expect(page(canvasElement).queryByRole('listbox')).toBeNull();
		await userEvent.click(
			within(dialog).getByRole('button', { name: 'Verstanden' })
		);
		await waitFor(() =>
			expect(page(canvasElement).queryByRole('dialog')).toBeNull()
		);
	}
};

/** With colleagues the menu is unchanged: names, no empty line, no help. */
export const CoModeratorWithColleagues: Story = {
	name: 'Co-moderator menu · colleagues available · 1440',
	globals: desktop1440Globals,
	args: { layout: 'desktop', people: COLLEAGUES },
	play: async ({ canvasElement }) => {
		await openModeratorMenu(canvasElement);
		const listbox = page(canvasElement).getByRole('listbox');
		await expect(within(listbox).getAllByRole('option')).toHaveLength(3);
		await expect(
			within(listbox).queryByRole('option', { name: 'Hilfe' })
		).toBeNull();
	}
};

/* The navigation rail carries tabs too; count only the editor's languages. */
const languageTabs = (canvasElement: HTMLElement) =>
	within(
		canvasElement.querySelector('.createChat__languageTabs') as HTMLElement
	).getAllByRole('tab');

const rect = (element: Element | null) =>
	(element as HTMLElement).getBoundingClientRect();

/** #1499 *4 — translate action in the row, all languages, boxes fill. */
export const EditorDesktop: Story = {
	name: 'Welcome & rules editor · 1440',
	globals: desktop1440Globals,
	args: { layout: 'desktop', people: COLLEAGUES },
	play: async ({ canvasElement }) => {
		await expect(languageTabs(canvasElement)).toHaveLength(3);

		const bar = rect(
			canvasElement.querySelector('.createChat__languageBar')
		);
		const translate = rect(
			canvasElement.querySelector('.createChat__translateButton')
		);
		const welcome = rect(
			canvasElement.querySelector('.createChat__welcomeInput')
		);
		// In the row, not over the field.
		await expect(translate.top).toBeGreaterThanOrEqual(bar.top - 1);
		await expect(translate.bottom).toBeLessThanOrEqual(bar.bottom + 1);
		await expect(translate.bottom).toBeLessThanOrEqual(welcome.top);

		// Right card as tall as the schedule card, and the boxes took the room.
		const left = rect(canvasElement.querySelector('.circleSettings__card'));
		const right = rect(
			canvasElement.querySelector('.circleSettings__authorColumn')
		);
		await expect(Math.round(right.height)).toBe(Math.round(left.height));
		await expect(welcome.height).toBeGreaterThan(120);
		await expect(
			rect(canvasElement.querySelector('.ruleChipsEditor__input')).height
		).toBeGreaterThan(120);
	}
};

/** Mobile keeps the fixed boxes; only the icon moved into the row. */
export const EditorMobile: Story = {
	name: 'Welcome & rules editor · 390',
	globals: phone390Globals,
	args: { layout: 'mobile', people: COLLEAGUES },
	play: async ({ canvasElement }) => {
		const bar = rect(
			canvasElement.querySelector('.createChat__languageBar')
		);
		const translate = rect(
			canvasElement.querySelector('.createChat__translateButton')
		);
		await expect(translate.bottom).toBeLessThanOrEqual(bar.bottom + 1);
		await expect(
			Math.round(
				rect(canvasElement.querySelector('.createChat__welcomeInput'))
					.height
			)
		).toBe(120);
	}
};

/** A tenant that activated German only: one chip — a configuration, not a bug. */
export const EditorSingleLanguageTenant: Story = {
	name: 'Welcome & rules editor · tenant with DE only · 1440',
	globals: desktop1440Globals,
	args: { layout: 'desktop', people: COLLEAGUES, activeLanguages: ['de'] },
	play: async ({ canvasElement }) => {
		await expect(languageTabs(canvasElement)).toHaveLength(1);
	}
};

export const EditBuildIdentityMobile: Story = {
	name: 'Schedule editor build identity · 390',
	globals: phone390Globals,
	args: {
		layout: 'mobile',
		editChatId: 42,
		prefill: {
			startDate: '2026-11-14',
			startTime: '16:00',
			duration: 60,
			repeatCount: 2,
			interval: 'WEEKLY'
		}
	},
	beforeEach: () => {
		const runtimeWindow: Window & {
			__ORISO_RUNTIME_CONFIG__?: Record<string, string | undefined>;
		} = window;
		const previous = runtimeWindow.__ORISO_RUNTIME_CONFIG__;
		runtimeWindow.__ORISO_RUNTIME_CONFIG__ = {
			...previous,
			REACT_APP_PLATFORM_VERSION: 'v2.0.15'
		};
		return () => {
			runtimeWindow.__ORISO_RUNTIME_CONFIG__ = previous;
		};
	},
	render: (args) => (
		<AuthenticatedBuildIdentityBoundary>
			<CircleSettingsStage {...args} />
		</AuthenticatedBuildIdentityBoundary>
	),
	play: async ({ canvasElement }) => {
		const canvas = within(canvasElement);
		const identity = canvas.getByTestId('build-identity');
		const editor = canvasElement.querySelector('.circleSettings');
		const controls = [/^Text$/, /^Deutsch$/].map((name) =>
			canvas.getByRole('button', { name })
		);
		await expect(editor).toContainElement(identity);
		await expect(
			getComputedStyle(identity.parentElement!).position
		).not.toBe('fixed');
		for (const control of controls) {
			control.scrollIntoView({ block: 'center' });
			control.focus();
			await userEvent.tab();
			const row = control.closest('.splitButton')!;
			const toggle = row.querySelector('.splitButton__trailing');
			await expect(toggle).toHaveFocus();
			await expect(rect(identity).top).toBeGreaterThanOrEqual(
				rect(row).bottom
			);
		}
		identity.scrollIntoView({ block: 'end' });
		await expect(identity).toBeVisible();
	}
};

export const EditBuildIdentityTablet: Story = {
	...EditBuildIdentityMobile,
	name: 'Schedule editor build identity · 820',
	globals: tablet820Globals
};

export const EditBuildIdentityDesktop: Story = {
	...EditBuildIdentityMobile,
	name: 'Schedule editor build identity · 1440',
	globals: desktop1440Globals,
	args: { ...EditBuildIdentityMobile.args, layout: 'desktop' }
};

/*
 * Backend stand-in for the wired create flow: the create POST answers with a
 * room, the session refresh returns the Series behind it. Installed per story
 * on top of the preview's own fetch mock and removed again afterwards.
 */
/** Body of the last create POST, for stories that check what was sent. */
let lastCreateBody: { groupChatRulesTranslations?: Record<string, string[]> } =
	{};

const mockCreateBackend = () => {
	const previous = globalThis.fetch;
	const calls: string[] = [];
	lastCreateBody = {};
	globalThis.fetch = async (input: RequestInfo | URL, init?: RequestInit) => {
		const url = String(input instanceof Request ? input.url : input);
		// fetchData calls `fetch(Request)` with no init; the method lives on
		// the Request (same as `.storybook/preview.tsx`).
		const method = (
			init?.method ||
			(input instanceof Request ? input.method : undefined) ||
			'GET'
		).toUpperCase();
		const json = (body: unknown) =>
			new Response(JSON.stringify(body), {
				status: 201,
				headers: { 'content-type': 'application/json' }
			});
		if (
			method === 'POST' &&
			/\/service\/users\/chat\/(v2\/)?new/.test(url)
		) {
			calls.push('create');
			const body =
				input instanceof Request
					? await input.clone().text()
					: String(init?.body ?? '');
			lastCreateBody = body ? JSON.parse(body) : {};
			return json({ matrixRoomId: '!story-room:matrix.storybook.test' });
		}
		if (url.includes('/service/users/sessions/room')) {
			calls.push('refresh');
			return new Response(
				JSON.stringify({
					sessions: [
						{
							chat: {
								id: 4711,
								inviteToken: 'Ab3_x-Yz',
								matrixRoomId:
									'!story-room:matrix.storybook.test'
							}
						}
					]
				}),
				{ status: 200, headers: { 'content-type': 'application/json' } }
			);
		}
		return previous(input, init);
	};
	return {
		calls,
		restore: () => {
			globalThis.fetch = previous;
		}
	};
};

const createAndOpenShareDialog = async (canvasElement: HTMLElement) => {
	const create = within(canvasElement).getByRole('button', {
		name: 'Erstellen'
	});
	await waitFor(() => expect(create).toBeEnabled());
	await userEvent.click(create);
	const dialog = await page(canvasElement).findByRole(
		'dialog',
		{ name: 'Gesprächskreis angelegt' },
		{ timeout: 8000 }
	);
	await waitFor(() => expect(dialog).toBeVisible());
	return dialog;
};

/**
 * #1499 item 5, wired: "Erstellen" on the real form creates the circle and
 * the share dialog opens with the invite link on THIS host (window.location
 * origin, never a configured production URL). The story stops with the
 * dialog open.
 */
export const CreateOpensShareDialog: Story = {
	name: 'Create → share dialog (wired) · 1440',
	globals: desktop1440Globals,
	args: { layout: 'desktop', people: COLLEAGUES },
	beforeEach: () => mockCreateBackend().restore,
	play: async ({ canvasElement }) => {
		const dialog = await createAndOpenShareDialog(canvasElement);
		await expect(
			within(dialog).getByLabelText('Einladungs-Link')
		).toHaveValue(
			`${window.location.origin}/login?aid=101#gc=4711.Ab3_x-Yz`
		);
		await expect(within(dialog).getByText('Sucht')).toBeVisible();
	}
};

/** The dialog stays until "Fertig"; closing it ends the create flow. */
export const CreateThenCloseShareDialog: Story = {
	name: 'Create → share dialog → Fertig (wired) · 1440',
	globals: desktop1440Globals,
	args: { layout: 'desktop', people: COLLEAGUES },
	beforeEach: () => mockCreateBackend().restore,
	play: async ({ canvasElement }) => {
		const dialog = await createAndOpenShareDialog(canvasElement);
		await userEvent.click(
			within(dialog).getByRole('button', { name: 'Fertig' })
		);
		await waitFor(() =>
			expect(page(canvasElement).queryByRole('dialog')).toBeNull()
		);
	}
};

const TYPED_RULE = 'Handys bleiben während des Treffens stumm.';

/** Types a rule into the rule field and leaves it there — no "+". */
const typeRuleWithoutPlus = async (canvasElement: HTMLElement) => {
	const input = within(canvasElement).getByRole('textbox', {
		name: 'Regel bearbeiten'
	});
	input.scrollIntoView({ block: 'center' });
	await userEvent.type(input, TYPED_RULE);
	// Visible straight away as the third chip, not only after "+".
	await expect(
		within(canvasElement).getByRole('button', {
			name: 'Regel 3 bearbeiten'
		})
	).toBeVisible();
};

/**
 * Dev test of #1499: a rule typed into the field but not confirmed with "+"
 * was dropped on "Erstellen" without a word. Typing now writes the rule
 * through, and its chip appears while it is being written.
 */
export const RuleTypedWithoutPlus1440: Story = {
	name: 'Rule typed without "+" · 1440',
	globals: desktop1440Globals,
	args: { layout: 'desktop', people: COLLEAGUES },
	play: async ({ canvasElement }) => typeRuleWithoutPlus(canvasElement)
};

export const RuleTypedWithoutPlus390: Story = {
	name: 'Rule typed without "+" · 390',
	globals: phone390Globals,
	args: { layout: 'mobile', people: COLLEAGUES },
	play: async ({ canvasElement }) => typeRuleWithoutPlus(canvasElement)
};

/** Wired: the typed rule is in the create request "Erstellen" sends. */
export const RuleTypedWithoutPlusIsCreated: Story = {
	name: 'Rule typed without "+" → Erstellen sends it (wired) · 1440',
	globals: desktop1440Globals,
	args: { layout: 'desktop', people: COLLEAGUES },
	beforeEach: () => mockCreateBackend().restore,
	play: async ({ canvasElement }) => {
		await typeRuleWithoutPlus(canvasElement);
		await createAndOpenShareDialog(canvasElement);
		// The German tab is open, so the rule must arrive under `de`.
		await expect(
			lastCreateBody.groupChatRulesTranslations?.de || []
		).toContain(TYPED_RULE);
	}
};

export const CalendarSchedule: Story = {
	args: {
		calendar: true,
		prefill: {
			modality: 'VIDEO',
			startDate: '2099-12-03',
			startTime: '11:15',
			duration: 45,
			repeatCount: 1
		}
	},
	globals: desktop1440Globals,
	play: async ({ canvasElement }) => {
		const dialog = await page(canvasElement).findByRole('dialog');
		const video = within(dialog).getByRole('button', { name: /^Video/ });
		await waitFor(() => expect(video).toBeVisible());
		const bounds = dialog.getBoundingClientRect();
		const create = within(dialog).getByRole('button', {
			name: /Erstellen/i
		});
		await expect(create.getBoundingClientRect().bottom).toBeLessThanOrEqual(
			bounds.bottom + 1
		);
		await userEvent.click(video);
		const menu = await page(canvasElement).findByRole('listbox');
		await expect(
			within(menu).getByRole('option', { name: 'Text' })
		).toBeVisible();
		await userEvent.click(
			within(menu).getByRole('option', { name: 'Video' })
		);
	}
};
/**
 * Dev, 2026-12-03: the calendar's circle is the create form itself, both
 * cards at once — no two-step copy. One topic is preselected, and the
 * repetition menu opens inside the dialog, so an interval can be picked.
 */
export const CalendarContent: Story = {
	args: {
		calendar: true,
		topics: ['Schulden'],
		prefill: {
			topic: '',
			startDate: '2099-12-03',
			startTime: '11:15',
			duration: 45,
			repeatCount: 1
		}
	},
	globals: desktop1440Globals,
	play: async ({ canvasElement }) => {
		const root = page(canvasElement);
		const dialog = await root.findByRole('dialog');
		// The dialog fades in: wait for it, as the other calendar stories do.
		await waitFor(() =>
			expect(
				within(dialog).getByRole('button', { name: /Schulden/ })
			).toBeVisible()
		);
		await expect(
			within(dialog).queryByRole('button', { name: /weiter|next/i })
		).toBeNull();
		// The second card — welcome text, rules, languages — is there at once.
		await expect(
			dialog.querySelector('.circleSettings__authorColumn')
		).toBeVisible();
		await expect(
			dialog.querySelector('[data-tour-target="groupchat-circle-create"]')
		).not.toBeNull();
		const repeat = dialog.querySelector('.repeatCountField') as HTMLElement;
		await userEvent.click(
			within(repeat).getAllByRole('button')[0] as HTMLElement
		);
		const menu = await root.findByRole('listbox');
		await expect(dialog.contains(menu)).toBe(true);
		await userEvent.click(
			within(menu).getByRole('option', { name: /wöchentlich|weekly/i })
		);
		await expect(repeat).toHaveTextContent(/wöchentlich|weekly/i);
	}
};
export const CalendarSchedulePhone: Story = {
	...CalendarSchedule,
	args: { ...CalendarSchedule.args, layout: 'mobile' },
	globals: phone390Globals
};
export const CalendarContentPhone: Story = {
	...CalendarContent,
	args: { ...CalendarContent.args, layout: 'mobile' },
	globals: phone390Globals
};
export const CalendarScheduleDark: Story = {
	...CalendarSchedule,
	globals: { ...desktop1440Globals, scheme: 'dark' }
};
export const CalendarContentDark: Story = {
	...CalendarContent,
	globals: { ...desktop1440Globals, scheme: 'dark' }
};
export const CalendarSchedulePhoneDark: Story = {
	...CalendarSchedulePhone,
	globals: { ...phone390Globals, scheme: 'dark' }
};
export const CalendarContentPhoneDark: Story = {
	...CalendarContentPhone,
	globals: { ...phone390Globals, scheme: 'dark' }
};

export const Incomplete: Story = { args: { prefill: { topic: '' } } };
export const IncompletePhone: Story = {
	args: { layout: 'mobile', prefill: { topic: '' } }
};
export const MissingTopic: Story = {
	globals: phone390Globals,
	args: { layout: 'mobile', prefill: { topic: '' } },
	play: async ({ canvasElement }) => {
		const root = page(canvasElement);
		const submit = await root.findByRole('button', { name: /Fehlt noch/ });
		await expect(submit.getBoundingClientRect().bottom).toBeLessThanOrEqual(
			canvasElement.ownerDocument.documentElement.clientHeight
		);
		await userEvent.click(submit);
		const topic = root.getByRole('button', { name: 'Thema / Fachbereich' });
		await expect(topic).toHaveFocus();
		await userEvent.click(topic);
		await userEvent.click(
			await root.findByRole('option', { name: 'Schulden' })
		);
		await expect(submit).toHaveAccessibleName('Erstellen');
	}
};

export const MultipleAgenciesPhone: Story = {
	args: { layout: 'mobile', multipleAgencies: true, prefill: { topic: '' } }
};
