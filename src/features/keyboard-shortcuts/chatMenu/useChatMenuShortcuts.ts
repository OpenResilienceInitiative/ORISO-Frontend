import { useContext, useEffect, useMemo, useRef } from 'react';
import { useMediaQuery } from 'react-responsive';
import { ModalContext } from '../../../globalState/context/ModalContext';
import { getPlatform } from '../utils/platform';
import { hasOpenModalDialog } from '../utils/resolveAction';
import {
	type ChatMenuShortcutId,
	matchChatMenuShortcut
} from './chatMenuShortcuts';

export type ChatMenuShortcutHandlers = Partial<
	Record<ChatMenuShortcutId, () => void>
>;

/**
 * Desktop: a wide window with a mouse or trackpad. Phones and tablets get
 * neither the hints nor the bindings.
 */
export const useChatMenuShortcutsAvailable = (override?: boolean): boolean => {
	const wide = useMediaQuery({ minWidth: 900 });
	const finePointer = useMediaQuery({
		query: '(hover: hover) and (pointer: fine)'
	});
	return override ?? (wide && finePointer);
};

export const useChatMenuPlatform = () => useMemo(() => getPlatform(), []);

/**
 * Binds the chat-menu shortcuts on the window while the chat view is open.
 * Only the actions in `handlers` respond — the caller passes exactly the
 * rows the menu shows. While a modal dialog is open the shortcuts do nothing.
 */
export const useChatMenuShortcuts = (
	handlers: ChatMenuShortcutHandlers,
	enabled: boolean
) => {
	const platform = useChatMenuPlatform();
	const hasOpenOverlay = Boolean(useContext(ModalContext)?.overlays.length);
	const handlersRef = useRef(handlers);
	useEffect(() => {
		handlersRef.current = handlers;
	});

	useEffect(() => {
		if (!enabled || hasOpenOverlay) return;
		const onKeyDown = (event: KeyboardEvent) => {
			const id = matchChatMenuShortcut(event, platform);
			if (!id) return;
			const handler = handlersRef.current[id];
			if (!handler || hasOpenModalDialog()) return;
			event.preventDefault();
			event.stopPropagation();
			handler();
		};
		// Capture: the composer and browser accesskeys must not see it first.
		window.addEventListener('keydown', onKeyDown, true);
		return () => window.removeEventListener('keydown', onKeyDown, true);
	}, [enabled, hasOpenOverlay, platform]);
};

/**
 * Render-less binder: lets a component with an early return (SessionMenu)
 * bind handlers it only defines after that return.
 */
export const ChatMenuShortcutBinder = ({
	handlers,
	enabled
}: {
	handlers: ChatMenuShortcutHandlers;
	enabled: boolean;
}) => {
	useChatMenuShortcuts(handlers, enabled);
	return null;
};
