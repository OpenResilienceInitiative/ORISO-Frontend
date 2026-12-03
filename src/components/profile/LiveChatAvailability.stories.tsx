import * as React from 'react';
import { useEffect, useRef } from 'react';
import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, waitFor, within } from 'storybook/test';
import { UserDataContext } from '../../globalState';
import {
	effectiveBackground,
	wcagContrast
} from '../../utils/theme/wcagContrast';
import { LiveChatAvailability } from './LiveChatAvailability';
import './profile.styles';

/**
 * "Meine Live-Chat Verfügbarkeit" in Mein Profil (Frank, 2 Dec 2026):
 * switch and label on one centre line, one short checkbox label with one
 * supporting line, and both controls drawn from the scheme roles so the card
 * works in light and dark.
 */
type Args = { liveChatViaSidebar: boolean; available: boolean };

/** Answers the availability GET; nothing leaves the story. */
const useAvailabilityStub = (available: boolean) => {
	const restore = useRef<(() => void) | null>(null);
	if (!restore.current) {
		const original = globalThis.fetch;
		globalThis.fetch = async (input, init) => {
			const url =
				typeof input === 'string'
					? input
					: input instanceof URL
						? input.toString()
						: input.url;
			if (url.includes('/consultants/availability')) {
				return new Response(JSON.stringify({ available }), {
					status: 200,
					headers: { 'Content-Type': 'application/json' }
				});
			}
			return original(input, init);
		};
		restore.current = () => {
			globalThis.fetch = original;
		};
	}
	useEffect(() => () => restore.current?.(), []);
};

const Stage = ({ liveChatViaSidebar, available }: Args) => {
	useAvailabilityStub(available);
	const userData = { agencies: [], liveChatViaSidebar };
	return (
		<UserDataContext.Provider
			value={
				{
					userData,
					setUserData: () => undefined,
					reloadUserData: async () => userData
				} as never
			}
		>
			<div
				className="profile__content"
				style={{
					maxWidth: 560,
					padding: 24,
					background: 'var(--m3-surface-container, #f0edee)',
					borderRadius: 24
				}}
			>
				<LiveChatAvailability />
			</div>
		</UserDataContext.Provider>
	);
};

const meta: Meta<typeof Stage> = {
	title: 'Components/Profile/Meine Live-Chat Verfügbarkeit',
	component: Stage,
	globals: { locale: 'de' },
	args: { liveChatViaSidebar: false, available: false },
	parameters: {
		docs: {
			description: {
				component:
					'Live-chat availability card. The switch and the M3 checkbox draw from the scheme roles (`--m3-*`), so the card follows light and dark. Guarded by `schemeControlTokens.test.ts` and the dark story assertions.'
			}
		}
	}
};
export default meta;
type Story = StoryObj<typeof meta>;

const token = (name: string) =>
	getComputedStyle(document.documentElement).getPropertyValue(name).trim();

/** `#373738` and `rgb(55, 55, 56)` compare equal. */
const sameColour = (a: string, b: string) => {
	const probe = document.createElement('span');
	document.body.append(probe);
	probe.style.color = a;
	const left = getComputedStyle(probe).color;
	probe.style.color = b;
	const right = getComputedStyle(probe).color;
	probe.remove();
	return left === right;
};

const centreY = (element: Element) => {
	const box = element.getBoundingClientRect();
	return box.top + box.height / 2;
};

const expectCardLayout = async (canvasElement: HTMLElement) => {
	const canvas = within(canvasElement);
	const toggle = canvas.getByRole('switch');
	const label = canvas.getByText('Bin verfügbar');
	const track = toggle.nextElementSibling as HTMLElement;
	// One centre line for switch and label.
	await expect(Math.abs(centreY(track) - centreY(label))).toBeLessThanOrEqual(
		1
	);
	// The checkbox is the M3 one, described by one short line.
	const checkbox = canvas.getByRole('checkbox', {
		name: 'Live-Chat über die Menüleiste schalten'
	});
	await expect(checkbox).toHaveAccessibleDescription(
		'„Bin verfügbar“ schalten Sie dann in der Menüleiste statt hier.'
	);
	return { toggle, track, checkbox };
};

/** Light scheme: switch off, rail option off. */
export const Hell: Story = {
	play: async ({ canvasElement }) => {
		await waitFor(() => expectCardLayout(canvasElement));
	}
};

/**
 * Dark scheme (the regression Frank saw): the off track takes the dark
 * `surface-container-highest`, the handle the `outline` role, and the
 * checkbox outline is visible on the card.
 */
export const Dunkel: Story = {
	globals: { scheme: 'dark' },
	play: async ({ canvasElement }) => {
		await waitFor(async () => {
			const { track, checkbox } = await expectCardLayout(canvasElement);
			await expect(
				sameColour(
					getComputedStyle(track).backgroundColor,
					token('--m3-surface-container-highest')
				)
			).toBe(true);
			const handle = track.querySelector(
				':scope > span > span'
			) as HTMLElement;
			await expect(
				sameColour(
					getComputedStyle(handle).backgroundColor,
					token('--m3-outline')
				)
			).toBe(true);
			const box = checkbox.nextElementSibling as HTMLElement;
			await expect(
				wcagContrast(
					getComputedStyle(box).borderTopColor,
					effectiveBackground(box)
				)
			).toBeGreaterThanOrEqual(3);
			const label = within(canvasElement).getByText(
				'Live-Chat über die Menüleiste schalten'
			);
			await expect(
				wcagContrast(
					getComputedStyle(label).color,
					effectiveBackground(label)
				)
			).toBeGreaterThanOrEqual(4.5);
		});
	}
};

/** Dark, rail option on: the switch here is disabled and only mirrors. */
export const DunkelUeberMenueleiste: Story = {
	globals: { scheme: 'dark' },
	args: { liveChatViaSidebar: true, available: true },
	play: async ({ canvasElement }) => {
		await waitFor(async () => {
			const { toggle, checkbox } = await expectCardLayout(canvasElement);
			await expect(toggle).toBeDisabled();
			await expect(checkbox).toBeChecked();
		});
	}
};
