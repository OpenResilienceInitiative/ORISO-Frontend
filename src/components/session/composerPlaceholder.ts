import {
	getModalityIfKnown,
	Modality,
	type ModalityInput
} from './getModality';

const KEY = 'enquiry.write.input.placeholder';

export interface ComposerPlaceholderInput {
	activeSession: ModalityInput & { isGroup?: boolean };
	isAsker: boolean;
	isConsultant: boolean;
}

/**
 * The translation key for the main composer's placeholder.
 *
 * The kind of conversation decides first (ADR-006 modality), then whether it
 * is a group, then the reader's role. A circle or an internal conversation
 * can open as a session without a group chat (`isGroup` false), so `isGroup`
 * alone sent "Write a message to client" into them (C-W2, Frank's Dev flow
 * test of 1 Dec 2026).
 */
export const composerPlaceholderKey = ({
	activeSession,
	isAsker,
	isConsultant
}: ComposerPlaceholderInput): string => {
	const modality = getModalityIfKnown(activeSession);
	if (modality === Modality.SELF_HELP) {
		return `${KEY}.circle`;
	}
	if (modality === Modality.INTERNAL_GROUP) {
		return `${KEY}.internal`;
	}
	if (activeSession.isGroup) {
		return `${KEY}.groupChat`;
	}
	if (isAsker) {
		return `${KEY}.asker`;
	}
	if (isConsultant) {
		return `${KEY}.consultant`;
	}
	return `${KEY}.asker`;
};
