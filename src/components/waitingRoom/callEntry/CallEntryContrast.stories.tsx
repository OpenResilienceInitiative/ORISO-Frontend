import type { StoryObj } from '@storybook/react-vite';
import { expect } from 'storybook/test';
import entryMeta, {
	CallEnded,
	PermissionDenied,
	VideoGuestChoosesWithoutAccount
} from './callEntryRoom.stories';
import {
	illegibleIcons,
	illegibleLabels
} from '../../call/__storybook__/legibleText';

/**
 * The guest's call entry, measured as rendered for a light Träger colour
 * and the dark scheme (call audit, FE#2618). The brand fill is a fill: as
 * text or icon ink on paper a yellow Träger read 1.7:1 ("Konto anlegen", the
 * device pickers, the notice icons), and the legal links stayed white on
 * the yellow stage (2.3:1). Every label must reach 4.5:1 (large 3:1) and
 * every icon 3:1 against what is really behind it.
 */
const meta = {
	...entryMeta,
	title: 'Entry flows/Call entry/Device check/Contrast'
};
export default meta;
type Story = StoryObj<typeof meta>;

const everythingReads: Story['play'] = async (context) => {
	const doc = context.canvasElement.ownerDocument;
	const body = doc.body;
	// Colour transitions (scheme switch, the account-choice reveal) must
	// have landed: under load a mid-transition ink reads as a false finding.
	await Promise.all(
		doc
			.getAnimations()
			.filter(
				(animation) =>
					animation.effect?.getTiming().iterations !== Infinity
			)
			.map((animation) => animation.finished.catch(() => undefined))
	);
	await expect(illegibleLabels(body)).toEqual([]);
	await expect(illegibleIcons(body)).toEqual([]);
};

const seeded = (
	story: Story,
	seed: string | undefined,
	scheme: 'light' | 'dark'
): Story => ({
	...story,
	globals: { ...story.globals, scheme },
	parameters: {
		...story.parameters,
		...(seed ? { orisoSeed: seed } : {})
	},
	play: async (context) => {
		await story.play?.(context);
		await everythingReads(context);
	}
});

export const AccountChoiceYellowLight = seeded(
	VideoGuestChoosesWithoutAccount as Story,
	'#f9a825',
	'light'
);
export const AccountChoiceDefaultDark = seeded(
	VideoGuestChoosesWithoutAccount as Story,
	undefined,
	'dark'
);
export const CallEndedYellowLight = seeded(
	CallEnded as Story,
	'#f9a825',
	'light'
);
export const CallEndedDefaultDark = seeded(
	CallEnded as Story,
	undefined,
	'dark'
);
export const PermissionDeniedYellowLight = seeded(
	PermissionDenied as Story,
	'#f9a825',
	'light'
);
export const PermissionDeniedDefaultDark = seeded(
	PermissionDenied as Story,
	undefined,
	'dark'
);
