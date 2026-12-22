import { Editor, Range, ReactRenderer } from '@tiptap/react';
import Mention from '@tiptap/extension-mention';
import { PluginKey } from '@tiptap/pm/state';
import { exitSuggestion, SuggestionOptions } from '@tiptap/suggestion';
import { composerSuggestionPosition } from './composerSuggestionPosition';
import {
	MentionDirectoryState,
	MentionList,
	MentionListRef,
	MentionPick
} from './MentionList';
import { filterMentionCandidates, MentionCandidate } from './mentionFiltering';

export interface MentionProvider {
	/**
	 * Returns the people to offer. Called with '' for everyone who may be
	 * mentioned at all; the list filters by the query itself.
	 */
	getCandidates: (query: string) => MentionCandidate[];
	/** The author's id, excluded from the list. */
	selfId?: string;
	notInChatLabel: string;
	/**
	 * Why the directory is the way it is, read live at popup time (#993).
	 * Without it an empty list is silent and a failed request is invisible.
	 */
	getDirectoryState?: () => MentionDirectoryState;
	emptyLabel?: string;
	unavailableLabel?: string;
	forbiddenLabel?: string;
	loadingLabel?: string;
	/** The popup's accessible name. */
	listLabel?: string;
	getCheckLabel?: (name: string) => string;
	getCheckedLabel?: (count: number) => string;
	/**
	 * Called whenever who may be mentioned changes, such as somebody joining
	 * or leaving the conversation, so an open list follows (#2800).
	 */
	subscribe?: (listener: () => void) => () => void;
}

/**
 * Intentional mentions (#435): a resolved Matrix room-member id, stored as
 * `data-mention-matrix-id` alongside the default `id`/`label` attrs. Absent
 * for candidates the composer couldn't resolve to a real room member (a
 * consultant not yet in the chat) — `extractMentionedUserIds` then simply
 * has nothing to read for that pill, which is the correct, safe behavior
 * (never guess a Matrix id from a display name).
 */
const MentionWithMatrixId = Mention.extend({
	addAttributes() {
		return {
			...this.parent?.(),
			matrixUserId: {
				default: null,
				parseHTML: (element: HTMLElement) =>
					element.getAttribute('data-mention-matrix-id'),
				renderHTML: (attributes: { matrixUserId?: string | null }) =>
					attributes.matrixUserId
						? { 'data-mention-matrix-id': attributes.matrixUserId }
						: {}
			}
		};
	}
});

const toPills = (people: MentionPick[]) =>
	people.flatMap((person) => [
		{ type: 'mention', attrs: person },
		{ type: 'text', text: ' ' }
	]);

/** Replaces the typed `@…` with one pill per person, each followed by a space. */
const insertMentions = (
	editor: Editor,
	range: Range,
	people: MentionPick[]
) => {
	const nodeAfter = editor.view.state.selection.$to.nodeAfter;
	const to = nodeAfter?.text?.startsWith(' ') ? range.to + 1 : range.to;
	editor
		.chain()
		.focus()
		.insertContentAt({ from: range.from, to }, toPills(people))
		.run();
};

/**
 * The search ended by itself, for instance on the space in a full name. What
 * was typed may be the message, so it stays, and the people ticked so far go
 * in front of it with the caret left where it was.
 */
const insertMentionsBefore = (
	editor: Editor,
	from: number,
	people: MentionPick[]
) => {
	if (editor.isDestroyed || from > editor.state.doc.content.size) {
		return;
	}
	editor.commands.insertContentAt(from, toPills(people), {
		updateSelection: false
	});
};

export const mentionSuggestionKey = new PluginKey('mentionSuggestion');

/**
 * Configures the TipTap Mention extension with a Slack-like suggestion popup.
 * Candidates come from the injected provider (agency consultants + room
 * membership); the pill stores the consultant id + matrix id so the message
 * layer can serialize m.mentions.
 */
export const createMentionExtension = (provider: MentionProvider) => {
	const itemsFor = (query: string) =>
		filterMentionCandidates(
			provider.getCandidates(query),
			query,
			provider.selfId
		).slice(0, 8);
	/**
	 * Everyone who may be mentioned right now, by id. `null` while the list
	 * is still loading: a briefly empty list (a client swap, a refetch) does
	 * not mean that everybody left.
	 */
	const currentCandidates = (): Map<string, MentionCandidate> | null =>
		provider.getDirectoryState?.() === 'loading'
			? null
			: new Map(
					provider
						.getCandidates('')
						.map((candidate) => [candidate.id, candidate])
				);
	/** Changes whenever somebody's entry would look or insert differently. */
	const candidatesSignature = () =>
		`${provider.getDirectoryState?.() ?? 'ready'}\n${provider
			.getCandidates('')
			.map(
				(candidate) =>
					`${candidate.id}|${candidate.matrixUserId || ''}|${
						candidate.isInRoom ? 1 : 0
					}|${candidate.displayName}`
			)
			.join('\n')}`;
	// Read at the moment of inserting: whoever left meanwhile is not named,
	// and everyone else is inserted as they are now (Matrix id included).
	const stillAvailable = (people: MentionPick[]): MentionPick[] => {
		const current = currentCandidates();
		if (!current) {
			return people;
		}
		return people.flatMap((person) => {
			const candidate = current.get(person.id);
			return candidate
				? [
						{
							...person,
							matrixUserId: candidate.matrixUserId || null
						}
					]
				: [];
		});
	};
	const suggestion: Omit<SuggestionOptions, 'editor'> = {
		char: '@',
		...composerSuggestionPosition,
		dismissOnOutsideClick: false,
		pluginKey: mentionSuggestionKey,
		items: ({ query }) => itemsFor(query),
		render: () => {
			let component: ReactRenderer<MentionListRef> | null = null;
			let popup: HTMLDivElement | null = null;
			let unmountPopup: (() => void) | undefined;
			// Always the newest: the range grows with every typed character.
			let editor: Editor | null = null;
			let range: Range | null = null;
			// The person decided: what is ticked was inserted or thrown away.
			let isSettled = false;
			let query = '';
			let unsubscribe: (() => void) | undefined;
			let lastSignature = '';

			const statusProps = () => ({
				directoryState: provider.getDirectoryState?.() ?? 'ready',
				emptyLabel: provider.emptyLabel,
				unavailableLabel: provider.unavailableLabel,
				forbiddenLabel: provider.forbiddenLabel,
				loadingLabel: provider.loadingLabel,
				listLabel: provider.listLabel,
				getCheckLabel: provider.getCheckLabel,
				getCheckedLabel: provider.getCheckedLabel
			});

			const close = () => {
				if (editor) {
					exitSuggestion(editor.view, mentionSuggestionKey);
				}
			};

			const commandMany = (picked: MentionPick[]) => {
				isSettled = true;
				const people = stillAvailable(picked);
				if (editor && range && people.length) {
					insertMentions(editor, range, people);
				}
				close();
			};

			const commandOne =
				(insert: (item: MentionPick) => void) =>
				(item: MentionPick) => {
					isSettled = true;
					const [current] = stillAvailable([item]);
					if (current) {
						insert(current);
					} else {
						close();
					}
				};

			// Ticking clears the search, so the next name can be typed straight away.
			const clearQuery = () => {
				if (editor && range && range.to > range.from + 1) {
					editor
						.chain()
						.deleteRange({ from: range.from + 1, to: range.to })
						.run();
				}
			};

			// Only an active click beside the list ends it: this is what lets
			// somebody tick a second person.
			const onPointerDownOutside = (event: PointerEvent) => {
				if (popup?.contains(event.target as Node)) {
					return;
				}
				const people = component?.ref?.getChecked() ?? [];
				if (people.length) {
					commandMany(people);
				} else {
					close();
				}
			};

			return {
				onStart: (props) => {
					editor = props.editor;
					range = props.range;
					query = props.query;
					isSettled = false;
					component = new ReactRenderer(MentionList, {
						props: {
							items: props.items,
							command: commandOne(props.command),
							commandMany,
							onCheckedChange: clearQuery,
							notInChatLabel: provider.notInChatLabel,
							available: currentCandidates(),
							...statusProps()
						},
						editor: props.editor
					});
					lastSignature = candidatesSignature();
					// Only a real change re-renders the list: a new but equal
					// list would move the keyboard highlight back to the top.
					unsubscribe = provider.subscribe?.(() => {
						const signature = candidatesSignature();
						if (!component || signature === lastSignature) {
							return;
						}
						lastSignature = signature;
						component.updateProps({
							items: itemsFor(query),
							available: currentCandidates(),
							...statusProps()
						});
					});
					popup = document.createElement('div');
					popup.className = 'mentionList__popup';
					popup.style.position = 'fixed';
					popup.style.visibility = 'hidden';
					popup.style.width = 'max-content';
					popup.appendChild(component.element);
					const mountedPopup = popup;
					unmountPopup = props.mount(mountedPopup, {
						onPosition: ({ x, y, placement }) => {
							Object.assign(mountedPopup.style, {
								left: `${x}px`,
								top: `${y}px`,
								visibility: ''
							});
							mountedPopup.dataset.placement = placement;
						}
					});
					document.addEventListener(
						'pointerdown',
						onPointerDownOutside,
						true
					);
				},
				onUpdate: (props) => {
					range = props.range;
					query = props.query;
					component?.updateProps({
						items: props.items,
						command: commandOne(props.command),
						notInChatLabel: provider.notInChatLabel,
						available: currentCandidates(),
						...statusProps()
					});
				},
				onKeyDown: (props) => {
					if (props.event.key === 'Escape') {
						// The plugin ends the suggestion itself after this.
						isSettled = true;
						return true;
					}
					return component?.ref?.onKeyDown(props.event) ?? false;
				},
				onExit: () => {
					unsubscribe?.();
					unsubscribe = undefined;
					const leftBehind = isSettled
						? []
						: stillAvailable(component?.ref?.getChecked() ?? []);
					if (leftBehind.length && editor && range) {
						const target = editor;
						const { from } = range;
						// Not inside the update that ended the suggestion.
						queueMicrotask(() =>
							insertMentionsBefore(target, from, leftBehind)
						);
					}
					document.removeEventListener(
						'pointerdown',
						onPointerDownOutside,
						true
					);
					unmountPopup?.();
					unmountPopup = undefined;
					popup = null;
					component?.destroy();
					component = null;
				}
			};
		}
	};

	return MentionWithMatrixId.configure({
		HTMLAttributes: { class: 'messageItem__mention' },
		renderHTML({ options, node }) {
			return [
				'span',
				{
					'class': 'messageItem__mention',
					'data-mention-id': node.attrs.id,
					'data-mention-username': node.attrs.label ?? node.attrs.id,
					...(node.attrs.matrixUserId
						? { 'data-mention-matrix-id': node.attrs.matrixUserId }
						: {})
				},
				`@${node.attrs.label ?? node.attrs.id}`
			];
		},
		suggestion
	});
};
