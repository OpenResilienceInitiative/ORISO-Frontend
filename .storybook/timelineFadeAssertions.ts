import { expect } from 'storybook/test';

/**
 * FE#2731: the chat timeline fades out over its top 24 px under the header
 * pennants (`src/resources/styles/_timelineTopFade.scss`). On Dev the mask
 * rule targeted `.session > .session__content`, while in ChatStage the
 * timeline sits inside `.chatStage__mainPane`; the computed mask stayed
 * `none` and the fade was never visible. Assert the computed style on the
 * main pane's timeline, not the rule in the stylesheet.
 */
export const expectTimelineTopFade = async (canvasElement: HTMLElement) => {
	const timeline = canvasElement.querySelector(
		'.chatStage__mainPane > .session__content'
	);
	await expect(timeline).not.toBeNull();
	await expect(getComputedStyle(timeline!).maskImage).toMatch(
		/linear-gradient\(.*24px\)/
	);
};
