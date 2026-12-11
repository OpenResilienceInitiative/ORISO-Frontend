// @vitest-environment oriso-jsdom
import * as React from 'react';
import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vite-plus/test';
import { WaitingRoomTemplate } from './WaitingRoomTemplate';

/**
 * Frank, 2026-12-04: on a phone the step cards pushed the live chat's
 * breathing-game entry behind the bar. The `lead` slot puts one offer between
 * the status line and the middle, where the cards cannot reach it.
 */
describe('WaitingRoomTemplate lead', () => {
	afterEach(cleanup);

	const renderRoom = (
		props: Partial<React.ComponentProps<typeof WaitingRoomTemplate>> = {}
	) =>
		render(
			<WaitingRoomTemplate
				headline="Gleich geht es los."
				status="3 Personen vor Ihnen"
				gate={<button type="button">Warteraum</button>}
				lead={<button type="button">Begleitung</button>}
				aside={<span>Mail</span>}
				{...props}
			>
				<div>Karten</div>
			</WaitingRoomTemplate>
		);

	it('stands after the status line and before the middle and the aside', () => {
		renderRoom();
		const order = [
			'3 Personen vor Ihnen',
			'Begleitung',
			'Karten',
			'Mail'
		].map((text) => screen.getByText(text));
		for (let i = 1; i < order.length; i += 1) {
			expect(
				order[i - 1].compareDocumentPosition(order[i]) &
					Node.DOCUMENT_POSITION_FOLLOWING
			).toBeTruthy();
		}
	});

	it('renders nothing extra without a lead', () => {
		renderRoom({ lead: undefined });
		expect(screen.queryByText('Begleitung')).toBeNull();
		expect(screen.getByText('Karten')).toBeTruthy();
	});
});
