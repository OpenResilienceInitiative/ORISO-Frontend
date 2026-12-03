/**
 * WP-B2 — lets the session header menu (`SessionMenu`, three components deep)
 * expand the panel without threading props through `SessionHeaderComponent`.
 * Provided by `SessionItemComponent`; absent (null) everywhere else.
 */
import { createContext, useContext } from 'react';

export interface SupervisionPanelContextValue {
	/** The viewer may see the entry at all (consultant or supervisor, never an asker). */
	visible: boolean;
	/**
	 * A side room exists → the entry is enabled. Disabled otherwise (never
	 * hidden) — except in the chat-room menu (`SessionMenu`), which hides the
	 * row while it is unavailable (Frank, 2 Dec 2026, Variant A).
	 */
	available: boolean;
	isExpanded: boolean;
	unreadCount: number;
	expand: () => void;
	/**
	 * Closes the open side panel (supervision or team chat), so the chat-room
	 * menu's row and shortcut can jump back out. Absent: open only.
	 */
	collapse?: () => void;
	/** The team chat (Teamberatung) is the open side panel. */
	teamExpanded?: boolean;
}

export const SupervisionPanelContext =
	createContext<SupervisionPanelContextValue | null>(null);

export const useSupervisionPanel = () => useContext(SupervisionPanelContext);
