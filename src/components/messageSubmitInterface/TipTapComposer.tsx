import React, {
	useCallback,
	forwardRef,
	useEffect,
	useImperativeHandle,
	useMemo,
	useRef
} from 'react';
import { EditorContent, useEditor } from '@tiptap/react';
import useMediaQuery from '@mui/material/useMediaQuery';
import { Mark, type AnyExtension } from '@tiptap/core';
import { exitSuggestion } from '@tiptap/suggestion';
import StarterKit from '@tiptap/starter-kit';
import Underline from '@tiptap/extension-underline';
import Link from '@tiptap/extension-link';
import Highlight from '@tiptap/extension-highlight';
import TextAlign from '@tiptap/extension-text-align';
import Placeholder from '@tiptap/extension-placeholder';
import TaskList from '@tiptap/extension-task-list';
import TaskItem from '@tiptap/extension-task-item';
import {
	createMentionExtension,
	mentionSuggestionKey,
	MentionProvider
} from './inputField/extensions/createMentionExtension';
import {
	InsertionMarker,
	insertionMarkerKey
} from './inputField/extensions/insertionMarker';
import {
	createComposerFormatGateExtension,
	FORMAT_OF_ACTION,
	gateExtension,
	type ComposerFormatGate
} from './inputField/extensions/composerFormatGate';
import {
	useChatComposerDisabledFormats,
	type ChatComposerFormat
} from '../message/chatMessageConfig';
import {
	FormatBold,
	FormatListBulleted,
	FilterList,
	Undo,
	Redo,
	ChevronRight
} from '@mui/icons-material';
import { useTranslation } from 'react-i18next';
import { hasDraftContent } from '../../services/draftStore';
import { useChatComposerShortcuts } from '../../features/keyboard-shortcuts/hooks/useChatComposerShortcuts';
import {
	filesFromDataTransfer,
	hasComposerFiles
} from './composerFileDropPaste';
import { flattenPastedTables } from './flattenPastedTables';
import { ComposerSelectionFormatMenu } from './inputField/ComposerFormatMenus';
import {
	createSlashFormatExtension,
	slashFormatSuggestionKey
} from './inputField/extensions/createSlashFormatExtension';
import {
	applyQuickComposerFormat,
	isQuickComposerFormat,
	type QuickComposerFormat
} from './inputField/extensions/quickComposerFormats';
import './TipTapComposer.styles.scss';

export interface HighlightSnippetPayload {
	text: string;
	anchorId?: string | null;
	sourceMessageId?: string | null;
}

export interface TipTapComposerRef {
	clear: () => void;
	focus: () => void;
	setText: (value: string) => void;
	/** Undefined until the editor is available. Empty HTML is a live value. */
	getHTML: () => string | undefined;
	insertText: (value: string) => void;
	/** Inserts '@' so the mention suggestion reliably opens. */
	insertMentionTrigger: () => void;
	/**
	 * Pins a dot at the caret, marking where a voice message will land, and
	 * clears it again (#996).
	 */
	setInsertionMarker: (visible: boolean) => void;
	insertSnippet: (payload: HighlightSnippetPayload) => void;
	runAction: (action: string) => void;
	/** Left-aligns without focusing: `runAction` focuses a frame later. */
	resetTextAlign: () => void;
	isActionActive: (action: string) => boolean;
}

interface TipTapComposerProps {
	value: string;
	/** Conversation, thread, or edit target that owns this value. */
	valueScope?: string;
	placeholder: string;
	showToolbar: boolean;
	readOnly: boolean;
	maxLength?: number;
	onChange: (value: string) => void;
	onSubmitShortcut: () => void;
	onSelectionSnippet?: (payload: HighlightSnippetPayload | null) => void;
	/** Editor gained/lost focus — drives the Figma "Selected" container state. */
	onFocusChange?: (focused: boolean) => void;
	/** Enables Slack-like @-mentions for agency consultants when provided. */
	mentionProvider?: MentionProvider;
	/** Shortcut: edit the last own message (returns true if handled). */
	onEditLast?: () => boolean;
	/** Shortcut: cancel the current reply/edit (returns true if handled). */
	onCancel?: () => boolean;
	/** Shortcut: open the file attachment picker (returns true if handled). */
	onUpload?: () => boolean;
	/** Shortcut: open the emoji picker (returns true if handled). */
	onOpenEmoji?: () => boolean;
	/** True when the composer has no text and no attachment. */
	isComposerEmpty?: boolean;
	/**
	 * Files dropped or pasted into the editor (WP-4): routed into the
	 * existing attachment flow by the parent. Absent = files fall through
	 * to the browser default.
	 */
	onFilesSelected?: (files: File[]) => void;
}

const getEditorPlainTextLength = (editorLike: any): number =>
	(editorLike?.state?.doc?.textContent || '').length;

const isEditorReady = (editorLike: any): boolean =>
	Boolean(editorLike && !editorLike.isDestroyed);

/**
 * Drops the voice-message insertion dot (#996). The marker points at a spot in
 * the text, so a content reset — send, clear, draft switch — must drop it.
 */
const clearInsertionMarker = (editorLike: any): void => {
	if (!isEditorReady(editorLike)) {
		return;
	}
	editorLike.view?.dispatch(
		editorLike.state.tr.setMeta(insertionMarkerKey, null)
	);
};

const getSelectionTextLength = (
	editorLike: any,
	from: number,
	to: number
): number => (editorLike?.state?.doc?.textBetween(from, to, '') || '').length;

const getAvailableInputLength = (
	editorLike: any,
	from: number,
	to: number,
	maxLength?: number
): number | null => {
	if (!maxLength) {
		return null;
	}

	const currentLength = getEditorPlainTextLength(editorLike);
	const selectedLength = getSelectionTextLength(editorLike, from, to);
	return maxLength - (currentLength - selectedLength);
};

/* How many of the editor's own recent states count as echoes. A parent can lag
   a few keystrokes behind under load; more than this would be a stale value
   from long ago, and treating it as news is the lesser harm. */
const OWN_STATES_KEPT = 50;

const enforceEditorMaxLength = (
	editorLike: any,
	maxLength?: number
): boolean => {
	if (!maxLength || !isEditorReady(editorLike)) {
		return false;
	}

	const plainText = editorLike?.state?.doc?.textContent || '';
	if (plainText.length <= maxLength) {
		return false;
	}

	editorLike.commands.setContent(plainText.slice(0, maxLength));
	return true;
};

const Superscript = Mark.create({
	name: 'superscript',
	parseHTML() {
		return [{ tag: 'sup' }];
	},
	renderHTML({ HTMLAttributes }) {
		return ['sup', HTMLAttributes, 0];
	}
});

const Subscript = Mark.create({
	name: 'subscript',
	parseHTML() {
		return [{ tag: 'sub' }];
	},
	renderHTML({ HTMLAttributes }) {
		return ['sub', HTMLAttributes, 0];
	}
});

/**
 * StarterKit with every format extension behind the platform switches. The
 * extensions stay registered whatever the switches say: see composerFormatGate.
 */
const createGatedStarterKit = (gate: ComposerFormatGate) =>
	StarterKit.configure({ link: false, underline: false }).extend({
		addExtensions() {
			const { parent } = this as unknown as {
				parent: () => AnyExtension[];
			};
			return parent().map((extension) => gateExtension(extension, gate));
		}
	});

/** Autolink and link-on-paste both ask `shouldAutoLink`, at the moment they fire. */
const createGatedLink = (gate: ComposerFormatGate) =>
	Link.extend({
		addOptions() {
			const options = this.parent?.();
			return {
				...options,
				shouldAutoLink: (url: string) =>
					gate.isEnabled('link') && options.shouldAutoLink(url)
			};
		}
	}).configure({
		openOnClick: false,
		autolink: true
	});

export const TipTapComposer = forwardRef<
	TipTapComposerRef,
	TipTapComposerProps
>(
	(
		{
			value,
			valueScope,
			placeholder,
			showToolbar,
			readOnly,
			maxLength,
			onChange,
			onSubmitShortcut,
			onSelectionSnippet,
			onFocusChange,
			mentionProvider,
			onEditLast,
			onCancel,
			onUpload,
			onOpenEmoji,
			isComposerEmpty,
			onFilesSelected
		},
		ref
	) => {
		const { t, i18n } = useTranslation();
		// Leave room for the browser's native editing menu on touch devices.
		const supportsSelectionMenu = useMediaQuery(
			'(hover: hover) and (pointer: fine)'
		);
		const formatMenuLanguage = useRef({
			t,
			locale: i18n?.resolvedLanguage
		});
		formatMenuLanguage.current = { t, locale: i18n?.resolvedLanguage };
		const editorAccessibleName =
			placeholder.trim() ||
			t('enquiry.write.input.placeholder.groupChat');
		const isSyncingFromValue = useRef(false);
		/* The editor's own recent states, as it reported them. `value` comes back
		   from the parent a render later — under load, several keystrokes later.
		   Such a value is an echo of where the editor already was, and writing
		   it back erases what was typed since (CI: "Wir besp" → "Wir bes",
		   leaving "Wir besrechen"). Only a value the editor never produced —
		   a draft, a reset — is news. */
		const ownStates = useRef<string[]>([]);
		/* #1613: the value the sync last handled, per editor. A re-run for a
		   new onChange alone carries no news and must not write it back. */
		const lastSynced = useRef<{
			editor: unknown;
			value: string;
			valueScope?: string;
		} | null>(null);
		const emit = useCallback(
			(html: string) => {
				ownStates.current.push(html);
				if (ownStates.current.length > OWN_STATES_KEPT)
					ownStates.current.shift();
				onChange(html);
			},
			[onChange]
		);

		const { handleComposerKeyDown } = useChatComposerShortcuts({
			onSend: onSubmitShortcut,
			disabled: readOnly,
			hasOpenSuggestions: false,
			onEditLast,
			onCancel,
			onUpload,
			onOpenEmoji,
			isComposerEmpty
		});
		const shortcutHandlerRef = useRef(handleComposerKeyDown);
		shortcutHandlerRef.current = handleComposerKeyDown;
		const onFilesSelectedRef = useRef(onFilesSelected);
		onFilesSelectedRef.current = onFilesSelected;

		/* Read at the moment a shortcut or rule fires, so the editor never has to
		   be rebuilt and its content never has to be reloaded when this changes. */
		const disabledFormats = useChatComposerDisabledFormats();
		const disabledFormatsRef = useRef(disabledFormats);
		disabledFormatsRef.current = disabledFormats;
		const formatGate = useRef<ComposerFormatGate>({
			isEnabled: (format: ChatComposerFormat) =>
				!disabledFormatsRef.current.has(format)
		}).current;

		const editor = useEditor({
			extensions: useMemo(
				() => [
					// StarterKit v3 bundles Link + Underline; disable them here so the
					// explicitly-configured standalone extensions below are the only ones
					// (avoids "Duplicate extension names found: ['link', 'underline']").
					createGatedStarterKit(formatGate),
					gateExtension(Underline, formatGate),
					gateExtension(Superscript, formatGate),
					gateExtension(Subscript, formatGate),
					TextAlign.configure({
						types: ['heading', 'paragraph'],
						defaultAlignment: 'left'
					}),
					gateExtension(
						Highlight.configure({ multicolor: true }),
						formatGate
					),
					gateExtension(createGatedLink(formatGate), formatGate),
					Placeholder.configure({
						placeholder
					}),
					gateExtension(TaskList, formatGate),
					// TaskItem owns the `[ ] ` / `[x] ` markdown input rule, so it is gated too.
					gateExtension(
						TaskItem.configure({ nested: true }),
						formatGate
					),
					createComposerFormatGateExtension(formatGate),
					InsertionMarker,
					createSlashFormatExtension(formatGate, () => {
						const { t, locale } = formatMenuLanguage.current;
						return {
							locale: locale?.startsWith('de') ? 'de' : 'en',
							label: t('message.submit.toolbar.slashFormats'),
							getLabel: (id: QuickComposerFormat) =>
								t(`message.submit.toolbar.${id}`)
						};
					}),
					...(mentionProvider
						? [createMentionExtension(mentionProvider)]
						: [])
				],
				// mentionProvider is captured once on mount — the provider reads
				// live data via its closures, so it need not be a dep.
				// eslint-disable-next-line react-hooks/exhaustive-deps
				[placeholder]
			),
			content: value || '',
			editable: !readOnly,
			editorProps: {
				attributes: {
					'role': 'textbox',
					'aria-multiline': 'true',
					'aria-label': editorAccessibleName
				},
				// No table node here: keep pasted tables readable (#2135).
				transformPastedHTML: flattenPastedTables,
				handleTextInput: (view, from, to, text) => {
					const availableLength = getAvailableInputLength(
						view,
						from,
						to,
						maxLength
					);
					if (
						availableLength === null ||
						text.length <= availableLength
					) {
						return false;
					}
					if (availableLength <= 0) {
						return true;
					}
					view.dispatch(
						view.state.tr.insertText(
							text.slice(0, availableLength),
							from,
							to
						)
					);
					return true;
				},
				handleDrop: (_view, event, _slice, moved) => {
					if (moved || !onFilesSelectedRef.current) {
						return false;
					}
					if (!hasComposerFiles(event.dataTransfer)) {
						return false;
					}
					event.preventDefault();
					onFilesSelectedRef.current(
						filesFromDataTransfer(event.dataTransfer)
					);
					return true;
				},
				handlePaste: (view, event) => {
					// Files first (e.g. a pasted screenshot): route into the
					// attachment flow instead of inserting anything.
					if (
						onFilesSelectedRef.current &&
						hasComposerFiles(event.clipboardData)
					) {
						event.preventDefault();
						onFilesSelectedRef.current(
							filesFromDataTransfer(event.clipboardData)
						);
						return true;
					}
					const pastedText =
						event.clipboardData?.getData('text/plain') || '';
					if (!pastedText) {
						return false;
					}

					const { from, to } = view.state.selection;
					const availableLength = getAvailableInputLength(
						view,
						from,
						to,
						maxLength
					);
					if (
						availableLength === null ||
						pastedText.length <= availableLength
					) {
						return false;
					}

					event.preventDefault();
					if (availableLength > 0) {
						view.dispatch(
							view.state.tr.insertText(
								pastedText.slice(0, availableLength),
								from,
								to
							)
						);
					}
					return true;
				},
				handleKeyDown: (view, event) => {
					if (
						mentionSuggestionKey.getState(view.state)?.active ||
						slashFormatSuggestionKey.getState(view.state)?.active
					) {
						return false;
					}
					return shortcutHandlerRef.current(event);
				}
			},
			onFocus: () => {
				onFocusChange?.(true);
			},
			onBlur: ({ editor: currentEditor }) => {
				if (
					slashFormatSuggestionKey.getState(currentEditor.state)
						?.active
				) {
					exitSuggestion(
						currentEditor.view,
						slashFormatSuggestionKey
					);
				}
				onFocusChange?.(false);
				// Deliberately NOT clearing the insertion marker here (#996):
				// pressing the mic button blurs the editor, so a blur-clear
				// would wipe the dot at the exact moment it becomes useful.
				// The parent owns the marker's lifetime; a content reset
				// (send, clear, draft switch) drops it.
			},
			onUpdate: ({ editor: currentEditor }) => {
				if (
					isSyncingFromValue.current ||
					!isEditorReady(currentEditor)
				) {
					return;
				}
				// The truncating setContent emits its own update, which already
				// reports the shortened text.
				if (enforceEditorMaxLength(currentEditor, maxLength)) {
					return;
				}
				emit(currentEditor.getHTML());
			},
			onSelectionUpdate: ({ editor: currentEditor }) => {
				if (!onSelectionSnippet || !isEditorReady(currentEditor)) {
					return;
				}
				const { from, to } = currentEditor.state.selection;
				if (from === to) {
					onSelectionSnippet(null);
					return;
				}
				const text = currentEditor.state.doc.textBetween(from, to, ' ');
				if (!text.trim()) {
					onSelectionSnippet(null);
					return;
				}
				onSelectionSnippet({
					text
				});
			}
		});

		useEffect(() => {
			if (!isEditorReady(editor)) {
				return;
			}
			editor.setEditable(!readOnly);
		}, [editor, readOnly]);

		useEffect(() => {
			if (!isEditorReady(editor)) {
				return;
			}
			const previous = lastSynced.current;
			const sameScope =
				previous?.editor === editor &&
				previous.valueScope === valueScope;
			if (sameScope && previous.value === value) {
				return;
			}
			lastSynced.current = { editor, value, valueScope };
			if (!sameScope) ownStates.current = [];
			// Alignment can serialize the same empty paragraph as new HTML
			// while the parent is still catching up with the first keystroke.
			if (
				sameScope &&
				ownStates.current.length > 0 &&
				!hasDraftContent(previous.value) &&
				!hasDraftContent(value) &&
				editor.state.doc.textContent.trim()
			) {
				return;
			}
			const normalizedValue = (value || '')
				.replace(/text-align\s*:\s*right/gi, 'text-align: left')
				.replace(
					/data-text-align\s*=\s*["']right["']/gi,
					'data-text-align="left"'
				);
			// Always keep default writing flow left-to-right for new/empty content.
			if (!normalizedValue.trim()) {
				editor.commands.setTextAlign('left');
			}
			const current = editor.getHTML();
			if (normalizedValue === current) {
				// The parent has caught up: nothing earlier can still be an echo.
				ownStates.current = [];
				return;
			}
			if (
				ownStates.current.includes(value || '') ||
				ownStates.current.includes(normalizedValue)
			) {
				return;
			}
			isSyncingFromValue.current = true;
			try {
				clearInsertionMarker(editor);
				ownStates.current = [];
				editor.commands.setContent(normalizedValue);
				editor.commands.setTextAlign('left');
				if (enforceEditorMaxLength(editor, maxLength)) {
					emit(editor.getHTML());
				}
			} catch {
				try {
					editor.commands.clearContent();
				} catch {
					// Ignore — a corrupt stored draft must never break the composer.
				}
			} finally {
				isSyncingFromValue.current = false;
			}
		}, [editor, emit, maxLength, value, valueScope]);

		useImperativeHandle(ref, () => ({
			clear: () => {
				if (isEditorReady(editor)) {
					ownStates.current = [];
					editor.commands.clearContent();
				}
			},
			focus: () => {
				if (isEditorReady(editor)) {
					editor.commands.focus();
				}
			},
			setText: (nextValue: string) => {
				if (isEditorReady(editor)) {
					clearInsertionMarker(editor);
					ownStates.current = [];
					editor.commands.setContent(nextValue || '');
				}
			},
			getHTML: () => {
				if (!isEditorReady(editor)) {
					return undefined;
				}
				return editor.getHTML();
			},
			insertText: (nextValue: string) => {
				if (!isEditorReady(editor) || !nextValue) {
					return;
				}
				editor.chain().focus().insertContent(nextValue).run();
			},
			setInsertionMarker: (visible: boolean) => {
				if (!isEditorReady(editor)) {
					return;
				}
				const { state, view } = editor;
				view.dispatch(
					state.tr.setMeta(
						insertionMarkerKey,
						visible ? state.selection.from : null
					)
				);
			},
			insertMentionTrigger: () => {
				if (!isEditorReady(editor)) {
					return;
				}
				// The mention suggestion only fires on '@' at a line start or
				// after whitespace — a bare '@' pasted right behind text would
				// silently do nothing, so pad it when needed.
				const { $from } = editor.state.selection;
				const textBefore = $from.parent.textBetween(
					0,
					$from.parentOffset,
					undefined,
					'￼'
				);
				const needsSpace = /\S$/.test(textBefore);
				editor
					.chain()
					.focus()
					.insertContent(needsSpace ? ' @' : '@')
					.run();
			},
			insertSnippet: (payload: HighlightSnippetPayload) => {
				if (!isEditorReady(editor) || !payload?.text) {
					return;
				}
				const anchorMeta = payload.anchorId
					? ` [anchor:${payload.anchorId}]`
					: '';
				if (!formatGate.isEnabled('highlight')) {
					editor
						.chain()
						.focus()
						.insertContent(payload.text)
						.insertContent(anchorMeta)
						.run();
					return;
				}
				editor
					.chain()
					.focus()
					.setHighlight()
					.insertContent(payload.text)
					.unsetHighlight()
					.insertContent(anchorMeta)
					.run();
			},
			resetTextAlign: () => {
				if (!isEditorReady(editor)) {
					return;
				}
				editor.chain().setTextAlign('left').run();
			},
			runAction: (action: string) => {
				if (!isEditorReady(editor)) {
					return;
				}
				if (isQuickComposerFormat(action)) {
					applyQuickComposerFormat(editor, formatGate, action);
					return;
				}
				const format = FORMAT_OF_ACTION[action];
				if (format && !formatGate.isEnabled(format)) {
					return;
				}

				switch (action) {
					case 'undo':
						editor.chain().focus().undo().run();
						return;
					case 'redo':
						editor.chain().focus().redo().run();
						return;
					case 'paragraph':
						editor.chain().focus().setParagraph().run();
						return;
					case 'heading1':
						editor
							.chain()
							.focus()
							.toggleHeading({ level: 1 })
							.run();
						return;
					case 'heading2':
						editor
							.chain()
							.focus()
							.toggleHeading({ level: 2 })
							.run();
						return;
					case 'heading3':
						editor
							.chain()
							.focus()
							.toggleHeading({ level: 3 })
							.run();
						return;
					case 'heading4':
						editor
							.chain()
							.focus()
							.toggleHeading({ level: 4 })
							.run();
						return;
					case 'taskList':
						editor.chain().focus().toggleTaskList().run();
						return;
					case 'alignLeft':
						editor.chain().focus().setTextAlign('left').run();
						return;
					case 'alignCenter':
						editor.chain().focus().setTextAlign('center').run();
						return;
					case 'alignRight':
						editor.chain().focus().setTextAlign('right').run();
						return;
					case 'underline':
						editor.chain().focus().toggleUnderline().run();
						return;
					case 'highlight':
						editor
							.chain()
							.focus()
							.toggleHighlight({ color: '#fff59d' })
							.run();
						return;
					case 'highlightYellow':
						editor
							.chain()
							.focus()
							.setHighlight({ color: '#fff59d' })
							.run();
						return;
					case 'highlightOrange':
						editor
							.chain()
							.focus()
							.setHighlight({ color: '#ffcc80' })
							.run();
						return;
					case 'highlightRose':
						editor
							.chain()
							.focus()
							.setHighlight({ color: '#ffcdd2' })
							.run();
						return;
					case 'highlightMint':
						editor
							.chain()
							.focus()
							.setHighlight({ color: '#b2f2bb' })
							.run();
						return;
					case 'highlightBlue':
						editor
							.chain()
							.focus()
							.setHighlight({ color: '#b3e5fc' })
							.run();
						return;
					case 'strike':
						editor.chain().focus().toggleStrike().run();
						return;
					case 'code':
						editor.chain().focus().toggleCode().run();
						return;
					case 'codeBlock':
						editor.chain().focus().toggleCodeBlock().run();
						return;
					case 'superscript': {
						editor.chain().focus().toggleMark('superscript').run();
						return;
					}
					case 'subscript': {
						editor.chain().focus().toggleMark('subscript').run();
						return;
					}
					case 'insertEmoji':
						editor.chain().focus().insertContent('🙂').run();
						return;
					case 'insertImageMarker': {
						const imageUrl = window.prompt(
							t('message.submit.toolbar.imageUrlPrompt'),
							''
						);
						if (imageUrl === null || !imageUrl.trim()) {
							return;
						}
						editor
							.chain()
							.focus()
							.insertContent(` [image: ${imageUrl.trim()}] `)
							.run();
						return;
					}
					case 'insertDateTime': {
						const now = new Date();
						const stamp = now.toLocaleString();
						editor
							.chain()
							.focus()
							.insertContent(` ${stamp} `)
							.run();
						return;
					}
					case 'blockquote': {
						const { from, to, empty } = editor.state.selection;
						if (empty) {
							// No explicit selection: toggle quote on the current block only.
							if (editor.isActive('blockquote')) {
								editor.chain().focus().unsetBlockquote().run();
							} else {
								editor.chain().focus().setBlockquote().run();
							}
							return;
						}
						// Explicit selection: quote selected paragraph(s)/lines only.
						editor
							.chain()
							.focus()
							.setTextSelection({ from, to })
							.toggleBlockquote()
							.run();
						return;
					}
					case 'setLink': {
						const previousUrl =
							editor.getAttributes('link').href || '';
						const url = window.prompt(
							t('message.submit.toolbar.urlPrompt'),
							previousUrl
						);
						if (url === null) {
							return;
						}
						if (url === '') {
							editor.chain().focus().unsetLink().run();
							return;
						}
						editor.chain().focus().setLink({ href: url }).run();
						return;
					}
					case 'unsetLink':
						editor.chain().focus().unsetLink().run();
						return;
					case 'clearFormatting':
						editor
							.chain()
							.focus()
							.clearNodes()
							.unsetAllMarks()
							.run();
						return;
					case 'focusEnd':
						editor.commands.focus('end');
						return;
					default:
						return;
				}
			},
			isActionActive: (action: string) => {
				if (!isEditorReady(editor)) {
					return false;
				}
				const activeTextAlign = editor.isActive('heading')
					? editor.getAttributes('heading')?.textAlign || 'left'
					: editor.getAttributes('paragraph')?.textAlign || 'left';
				switch (action) {
					case 'bold':
						return editor.isActive('bold');
					case 'paragraph':
						return editor.isActive('paragraph');
					case 'heading1':
						return editor.isActive('heading', { level: 1 });
					case 'heading2':
						return editor.isActive('heading', { level: 2 });
					case 'heading3':
						return editor.isActive('heading', { level: 3 });
					case 'heading4':
						return editor.isActive('heading', { level: 4 });
					case 'taskList':
						return editor.isActive('taskList');
					case 'alignLeft':
						return (
							activeTextAlign !== 'center' &&
							activeTextAlign !== 'right'
						);
					case 'alignCenter':
						return activeTextAlign === 'center';
					case 'alignRight':
						return activeTextAlign === 'right';
					case 'italic':
						return editor.isActive('italic');
					case 'underline':
						return editor.isActive('underline');
					case 'highlight':
						return editor.isActive('highlight');
					case 'bulletList':
						return editor.isActive('bulletList');
					case 'orderedList':
						return editor.isActive('orderedList');
					case 'strike':
						return editor.isActive('strike');
					case 'code':
						return editor.isActive('code');
					case 'codeBlock':
						return editor.isActive('codeBlock');
					case 'superscript':
						return editor.isActive('superscript');
					case 'subscript':
						return editor.isActive('subscript');
					case 'blockquote':
						return editor.isActive('blockquote');
					case 'link':
						return editor.isActive('link');
					default:
						return false;
				}
			}
		}));

		if (!isEditorReady(editor)) {
			return <div className="tiptap-composer__loading" />;
		}

		return (
			<div
				className="tiptap-composer"
				data-tour-target="session-composer"
			>
				{!readOnly && supportsSelectionMenu && (
					<ComposerSelectionFormatMenu
						editor={editor}
						gate={formatGate}
						disabledFormats={disabledFormats}
					/>
				)}
				{showToolbar && (
					<div className="tiptap-composer__toolbar">
						<button
							type="button"
							onClick={() => editor.chain().focus().undo().run()}
							disabled={!editor.can().undo()}
							aria-label={t('message.submit.toolbar.undo')}
						>
							<Undo fontSize="small" />
						</button>
						<button
							type="button"
							onClick={() => editor.chain().focus().redo().run()}
							disabled={!editor.can().redo()}
							aria-label={t('message.submit.toolbar.redo')}
						>
							<Redo fontSize="small" />
						</button>
						{formatGate.isEnabled('bold') && (
							<button
								type="button"
								onClick={() =>
									applyQuickComposerFormat(
										editor,
										formatGate,
										'bold'
									)
								}
								className={
									editor.isActive('bold') ? 'is-active' : ''
								}
								aria-label={t('message.submit.toolbar.bold')}
							>
								<FormatBold fontSize="small" />
							</button>
						)}
						{formatGate.isEnabled('bulletList') && (
							<button
								type="button"
								onClick={() =>
									applyQuickComposerFormat(
										editor,
										formatGate,
										'bulletList'
									)
								}
								className={
									editor.isActive('bulletList')
										? 'is-active'
										: ''
								}
								aria-label={t(
									'message.submit.toolbar.bulletList'
								)}
							>
								<FormatListBulleted fontSize="small" />
							</button>
						)}
						{formatGate.isEnabled('orderedList') && (
							<button
								type="button"
								onClick={() =>
									applyQuickComposerFormat(
										editor,
										formatGate,
										'orderedList'
									)
								}
								className={
									editor.isActive('orderedList')
										? 'is-active'
										: ''
								}
								aria-label={t(
									'message.submit.toolbar.orderedList'
								)}
							>
								<FilterList fontSize="small" />
							</button>
						)}
						{formatGate.isEnabled('link') && (
							<button
								type="button"
								onClick={() =>
									editor
										.chain()
										.focus()
										.toggleLink({ href: '#' })
										.run()
								}
								className={
									editor.isActive('link') ? 'is-active' : ''
								}
								aria-label={t('message.submit.toolbar.link')}
							>
								<ChevronRight fontSize="small" />
							</button>
						)}
					</div>
				)}
				<EditorContent
					editor={editor}
					className="tiptap-composer__content"
				/>
			</div>
		);
	}
);

TipTapComposer.displayName = 'TipTapComposer';
