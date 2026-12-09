import { useEffect, useMemo, useRef, useSyncExternalStore } from 'react';
import type { FocusTrap } from 'focus-trap';
import { appFocusTrapStack } from '../../utils/appFocusTrapStack';

const MUI_MODAL_ROOT_CLASS = 'MuiModal-root';

// A `keepMounted` MUI modal (InfoDrawer, GroupChatInfo) leaves its root in the
// DOM after it closes and marks it `MuiModal-hidden`; that root owns no focus.
// Same rule as useDismissOnOutside.
export const FOREIGN_MUI_MODAL_SELECTOR = `.${MUI_MODAL_ROOT_CLASS}:not(.MuiModal-hidden)`;

export const hasForeignMuiModal = (root: ParentNode = document) =>
	root.querySelector(FOREIGN_MUI_MODAL_SELECTOR) !== null;

export const shouldActivateOverlayFocusTrap = (
	wantsTrap: boolean,
	foreignModalOpen: boolean
) => wantsTrap && !foreignModalOpen;

const touchesMuiModalRoot = (node: Node) =>
	node instanceof Element &&
	(node.classList.contains(MUI_MODAL_ROOT_CLASS) ||
		node.querySelector(`.${MUI_MODAL_ROOT_CLASS}`) !== null);

// Only re-query when a mutation could change the answer: a modal root added or
// removed (MUI portals mount it as a direct body child, but check the subtree
// too), or a modal root's class changing to or from `MuiModal-hidden`. Chat and
// list updates elsewhere in the body then cost no document scan.
export const mutationsMayAffectForeignModal = (records: MutationRecord[]) =>
	records.some((record) =>
		record.type === 'attributes'
			? record.target instanceof Element &&
				record.target.classList.contains(MUI_MODAL_ROOT_CLASS)
			: Array.from(record.addedNodes).some(touchesMuiModalRoot) ||
				Array.from(record.removedNodes).some(touchesMuiModalRoot)
	);

/**
 * #1326: a MUI `Dialog` (e.g. the key-backup recovery prompt) can be open
 * at the same time as Overlay, each running its own focus trap. The two
 * mount from unrelated parts of the tree, so a query at render time can be
 * stale. This observer stays current for both the synchronous Storybook
 * case and the racy real-app case where the MUI dialog appears later.
 */
const subscribeForeignMuiModal = (onChange: () => void) => {
	const observer = new MutationObserver((records) => {
		if (mutationsMayAffectForeignModal(records)) onChange();
	});
	observer.observe(document.body, {
		childList: true,
		subtree: true,
		attributes: true,
		attributeFilter: ['class']
	});
	return () => observer.disconnect();
};

// Read from the DOM on every render, not seeded with `false`: with a modal
// already mounted the very first FocusTrap render must already be inactive,
// or both traps run for one commit. React re-reads it after subscribing, so a
// modal mounted between render and subscription is not missed.
export const useForeignMuiModalOpen = () =>
	useSyncExternalStore(
		subscribeForeignMuiModal,
		() => hasForeignMuiModal(),
		() => false
	);

/**
 * #1326: closes the window `useForeignMuiModalOpen` leaves open. When a MUI
 * modal mounts after Overlay, its own focus trap moves focus into it in an
 * effect that can run before the observer re-renders Overlay with
 * `active={false}`. For that moment both traps enforce focus and pull it back
 * and forth until the stack overflows.
 *
 * A capture listener on `window` runs before focus-trap's own capture
 * listener on `document`. When focus lands in an open foreign MUI modal it
 * pauses Overlay's trap there and then, and a paused trap's listener is gone
 * before the event reaches it, so focus-trap never pulls focus back,
 * whatever order React commits in. The trap resumes once the modal is gone.
 *
 * Spread `trapOptions` into Overlay's `focusTrapOptions` and attach
 * `containerRef` to the trapped element.
 */
export const useForeignModalFocusRelease = (foreignModalOpen: boolean) => {
	const trapRef = useRef<FocusTrap | null>(null);
	const containerRef = useRef<HTMLElement | null>(null);

	useEffect(() => {
		const onFocusIn = (event: FocusEvent) => {
			const trap = trapRef.current;
			if (!trap?.active || trap.paused) return;
			const target = event.target;
			if (!(target instanceof Element)) return;
			const modal = target.closest(FOREIGN_MUI_MODAL_SELECTOR);
			// A modal that holds Overlay itself is not foreign.
			if (
				!modal ||
				(containerRef.current && modal.contains(containerRef.current))
			)
				return;
			trap.pause();
		};
		window.addEventListener('focusin', onFocusIn, true);
		return () => window.removeEventListener('focusin', onFocusIn, true);
	}, []);

	// The observer normally deactivates the trap while the modal is open, so it
	// restarts fresh. If it never saw the modal, resume the paused trap here,
	// but only while it is the top trap, so it cannot run alongside another.
	useEffect(() => {
		const trap = trapRef.current;
		if (
			!foreignModalOpen &&
			trap?.paused &&
			appFocusTrapStack[appFocusTrapStack.length - 1] === trap
		) {
			trap.unpause();
		}
	}, [foreignModalOpen]);

	const trapOptions = useMemo(
		() => ({
			trapStack: appFocusTrapStack,
			// focus-trap pushes the trap onto the stack before onPostActivate.
			onPostActivate: () => {
				trapRef.current =
					appFocusTrapStack[appFocusTrapStack.length - 1] ?? null;
			},
			// focus-trap can run a deactivation's onPostDeactivate after the next
			// activation (a key change remounts the trap, or `active` flips back
			// quickly). focus-trap drops a trap from the stack before this runs,
			// so clear the ref only when it no longer names a trap on the stack;
			// a stale callback then cannot forget the live trap.
			onPostDeactivate: () => {
				const trap = trapRef.current;
				if (trap && !appFocusTrapStack.includes(trap)) {
					trapRef.current = null;
				}
			}
		}),
		[]
	);

	return { trapOptions, containerRef };
};
