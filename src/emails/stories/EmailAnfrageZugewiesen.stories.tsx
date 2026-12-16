import { verifyEmailLogoVariants } from '../../../.storybook/emailLogoAssertions';
import * as React from 'react';
import { Meta, StoryObj } from '@storybook/react-vite';
import { buildEmail } from '../index';
import { EmailPreview } from '../preview/EmailPreview';
import { emailLogoFixtures, emailLogoFixtureBrand } from './emailLogoFixtures';
import {
	EmailPage,
	EmailToneRow,
	emailPageArgTypes
} from '../preview/EmailPage';

const meta = {
	title: 'Email/Pages/AnfrageZugewiesen',
	component: EmailPage,
	argTypes: emailPageArgTypes,
	args: { id: 'anfrage-zugewiesen' as const, locale: 'de-sie' as const },
	tags: ['autodocs'],
	parameters: {
		docs: {
			description: {
				component:
					'The only mail in this set that goes to a counsellor rather than an asker. It still shows no personal data — topic, postcode and time of arrival are all a counsellor needs to decide whether to accept.'
			}
		}
	}
} satisfies Meta<typeof EmailPage>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Formal: Story = {
	name: 'Deutsch (Sie)',
	args: { locale: 'de-sie' }
};

export const Informal: Story = {
	name: 'Deutsch (du)',
	args: { locale: 'de-du' }
};

export const English: Story = {
	name: 'English',
	args: { locale: 'en' }
};

export const AllTones: Story = {
	name: 'All three tones',
	render: (args) => <EmailToneRow id={args.id} />
};

export const PlainText: Story = {
	name: 'text/plain part',
	args: { view: 'text' }
};

export const OnPhone: Story = {
	name: 'Phone (375px)',
	args: { width: 375 }
};

export const OnNarrowPhone: Story = {
	name: 'Narrow phone (320px)',
	args: { width: 320 }
};

export const TenantColours: Story = {
	name: 'Other tenant colours',
	args: { primaryColor: '#1c4f8f', accentColor: '#3a7bd0' }
};

export const AsTemplateFile: Story = {
	name: 'Template file (placeholders)',
	args: { filled: false }
};

const logoPages = (width: number) => (
	<div style={{ display: 'flex', gap: 24, flexWrap: 'wrap' }}>
		{emailLogoFixtures.map((fixture) => {
			const built = buildEmail('anfrage-zugewiesen', 'de-sie', {
				brand: emailLogoFixtureBrand(fixture)
			});
			return (
				<section key={fixture.file} aria-label={fixture.name}>
					<h2 style={{ fontSize: 16 }}>
						{fixture.name} · {width}px viewport
					</h2>
					<EmailPreview
						html={built.html}
						width={width}
						subject={built.subject}
						preheader={built.preheader}
					/>
				</section>
			);
		})}
	</div>
);

export const LogoVariantsDesktop: Story = {
	render: () => logoPages(700),
	play: verifyEmailLogoVariants
};
// One width per layout: the mail has one breakpoint (620px), so 700 covers
// tablets and 320 covers every phone. The header alone is also checked at 820
// and 375 in Email/Atoms/LogoLockup.
/** A complete page proves that the header cannot widen the card on phones. */
export const LogoVariantsNarrowPhone: Story = {
	render: () => logoPages(320),
	play: verifyEmailLogoVariants
};
