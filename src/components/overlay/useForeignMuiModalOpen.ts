import { useEffect, useState } from 'react';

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
			? (record.target as Element).classList?.contains(
					MUI_MODAL_ROOT_CLASS
				)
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
export const useForeignMuiModalOpen = () => {
	// Initialised from the DOM, not `false`: with a modal already mounted the very
	// first FocusTrap render must already be inactive, or both traps run for one commit.
	const [foreignModalOpen, setForeignModalOpen] = useState(() =>
		typeof document === 'undefined' ? false : hasForeignMuiModal()
	);
	useEffect(() => {
		setForeignModalOpen(hasForeignMuiModal());
		const observer = new MutationObserver((records) => {
			if (mutationsMayAffectForeignModal(records)) {
				setForeignModalOpen(hasForeignMuiModal());
			}
		});
		observer.observe(document.body, {
			childList: true,
			subtree: true,
			attributes: true,
			attributeFilter: ['class']
		});
		return () => observer.disconnect();
	}, []);
	return foreignModalOpen;
};
