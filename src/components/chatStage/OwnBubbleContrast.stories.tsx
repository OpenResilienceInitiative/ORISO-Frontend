import type { StoryObj } from '@storybook/react-vite';
import { expect, waitFor } from 'storybook/test';
import stageMeta, { SupervisionInsideTheCard } from './ChatStage.stories';
import {
	drawnOpacity,
	illegibleLabels,
	parse,
	renderedContrast
} from '../call/__storybook__/legibleText';

/**
 * The counsellor's own bubble (right side) in three Träger colours, light
 * and dark (Frank, 2 Dec 2026). The fill is the calm brand tint with its
 * own dark ink in light, the derived dark brand fill of the supervision
 * header in dark — never the full brand colour. Text, time and the
 * delivery ticks must each reach 4.5:1 against the rendered bubble, so a
 * light Träger colour (yellow-green) cannot turn the bubble milky and a
 * dark one (navy) cannot swallow its ink.
 */
const meta = {
	...stageMeta,
	title: 'Templates/ConsultantSessionStage/Own bubble contrast'
};
export default meta;
type Story = StoryObj<typeof meta>;

const AA = 4.5;

interface FaintPart {
	part: string;
	ratio: number;
	ink: string;
}

/** Ticks paint their `fill`; measure it as text (4.5:1), not as an icon. */
const faintTicks = (bubble: Element): FaintPart[] =>
	[
		...bubble.querySelectorAll<SVGElement>(
			'.messageItem__deliveryStatus svg path'
		)
	].flatMap((path) => {
		const style = getComputedStyle(path);
		const ink = parse(style.fill) ?? parse(style.color);
		if (!ink) throw new Error(`cannot read tick colour "${style.fill}"`);
		const ratio = renderedContrast(path, ink);
		return ratio < AA
			? [{ part: 'tick', ratio: +ratio.toFixed(2), ink: style.fill }]
			: [];
	});

const ownBubblesRead: Story['play'] = async ({ canvasElement }) => {
	// Bubbles under the timeline's top fade are dimmed on purpose; only
	// fully drawn bubbles are what the counsellor reads.
	const bubbles = () =>
		[
			...canvasElement.querySelectorAll<HTMLElement>(
				'.messageItem--right .messageItem__message'
			)
		].filter(
			(bubble) =>
				drawnOpacity(bubble) === 1 &&
				!bubble.closest('[aria-hidden="true"]') &&
				bubble.getBoundingClientRect().height > 0
		);
	await waitFor(() => expect(bubbles().length).toBeGreaterThanOrEqual(2));
	// The time and the ticks are part of what is measured.
	await waitFor(() =>
		expect(
			bubbles().some((bubble) =>
				bubble.querySelector('.messageItem__messageTime')
			)
		).toBe(true)
	);
	await waitFor(() =>
		expect(
			bubbles().some((bubble) =>
				bubble.querySelector('.messageItem__deliveryStatus svg path')
			)
		).toBe(true)
	);
	for (const bubble of bubbles()) {
		// The fill is a calm tint or the dark brand fill, never transparent.
		await expect(parse(getComputedStyle(bubble).backgroundColor)?.[3]).toBe(
			1
		);
		await expect(illegibleLabels(bubble)).toEqual([]);
		await expect(faintTicks(bubble)).toEqual([]);
	}
};

const BRANDS = {
	Red: '#a5000a',
	YellowGreen: '#d4e157',
	Navy: '#0d2c6c'
} as const;

const mode = (seed: string, scheme: 'light' | 'dark'): Story => ({
	globals: { viewport: { value: 'desktop1440' }, scheme },
	args: SupervisionInsideTheCard.args,
	parameters: { orisoSeed: seed },
	play: ownBubblesRead
});

export const RedLight = mode(BRANDS.Red, 'light');
export const RedDark = mode(BRANDS.Red, 'dark');
export const YellowGreenLight = mode(BRANDS.YellowGreen, 'light');
export const YellowGreenDark = mode(BRANDS.YellowGreen, 'dark');
export const NavyLight = mode(BRANDS.Navy, 'light');
export const NavyDark = mode(BRANDS.Navy, 'dark');
