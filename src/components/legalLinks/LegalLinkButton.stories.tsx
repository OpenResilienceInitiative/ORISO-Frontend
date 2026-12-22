import * as React from 'react';
import { expect, userEvent, waitFor, within } from 'storybook/test';
import type { Meta, StoryObj } from '@storybook/react-vite';
import { LegalLinkButton } from './LegalLinkButton';
import '../stageLayout/StageLayout.styles.scss';

/**
 * The Imprint / Privacy entries in the login stage footer.
 *
 * Before this, they were `window.open(url, '_blank')`: the configured legal URL
 * points at `/impressum` and `/datenschutz`, which are routes of this very app,
 * so clicking one booted the whole SPA a second time in a new tab. They now open
 * the shared {@link ../m3Dialog/M3Dialog}, the Admin panel's dialog anatomy. The
 * note is the whole dialog: there is no "open the full text" link under it
 * (Frank, 2026-12-01).
 *
 * Click an entry in the story to see the dialog — it is the real component, with
 * the real platform-level placeholder text from the translation catalogue.
 */
const meta = {
	title: 'Login/Legal link button',
	component: LegalLinkButton,
	parameters: { layout: 'centered' },
	/* No router here: `.storybook/preview.tsx` already wraps every story in one,
	   and a nested router throws. */
	decorators: [
		(Story) => (
			/* The footer strip's own class is `position: absolute` inside the
			   stage, which would park the entry off-canvas here; its inner
			   `stageLayout__legalLinks` carries the same typography and lays the
			   entries out without taking the positioning with it. Spacing comes
			   from the story layout, not from one-off values. */
			<div className="stageLayout__legalLinks">
				<Story />
			</div>
		)
	]
} satisfies Meta<typeof LegalLinkButton>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Imprint: Story = {
	args: {
		label: 'Impressum',
		rawLabel: 'login.legal.infoText.impressum',
		url: '/impressum',
		textClassName: 'stageLayout__legalLinksItem'
	}
};

export const Privacy: Story = {
	args: {
		label: 'Datenschutzerklärung',
		rawLabel: 'login.legal.infoText.dataprotection',
		url: '/datenschutz',
		textClassName: 'stageLayout__legalLinksItem'
	}
};

export const PrivacyOpen: Story = {
	...Privacy,
	play: async ({ canvas, canvasElement }) => {
		await userEvent.click(canvas.getByRole('button'));
		const body = within(canvasElement.ownerDocument.body);
		const paper = await body.findByTestId('legal-modal-privacy');
		const container = paper.parentElement!;
		// Model the reduced space available between the mobile browser bars.
		const previousHeight = container.style.height;
		try {
			container.style.height = 'min(100%, 540px)';
			await waitFor(() => {
				const frame = container.getBoundingClientRect();
				const sheet = paper.getBoundingClientRect();
				expect(sheet.top).toBeGreaterThanOrEqual(frame.top + 15);
				expect(sheet.bottom).toBeLessThanOrEqual(frame.bottom - 15);
				expect(body.getByTestId('m3-dialog-close')).toBeVisible();
				expect(body.getByTestId('legal-modal-confirm')).toBeVisible();
			});
		} finally {
			container.style.height = previousHeight;
		}
	}
};
