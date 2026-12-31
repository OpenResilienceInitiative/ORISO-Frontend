import * as React from 'react';
import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, waitFor, within } from 'storybook/test';
import { Box, ThemeProvider, type Theme } from '@mui/material';
import { Button, BUTTON_TYPES } from '../button/Button';
import { EmptyState, type EmptyStateVariant } from '../emptyState/EmptyState';
import { SearchEmptyStateAnimation } from '../emptyState/SearchEmptyStateAnimation';
import { AiImageScanAnimation } from '../message/AiImageScanAnimation';
import {
	ANIMATION_SPEED,
	CheckAnimation,
	EmailSentAnimation
} from './AnimatedIllustration';
import {
	animationCatalogue,
	type AnimationCatalogueEntry
} from './animationCatalogue';

const meta = {
	title: 'Design principles/Animations',
	parameters: {
		docs: {
			description: {
				component:
					'Every animation of the app with its still picture, how it plays and where it appears. A new file in `resources/animations/` has to be listed in `animationCatalogue.ts`; until then it shows up here as "not listed" and the unit test fails.'
			}
		}
	}
} satisfies Meta;

export default meta;
type Story = StoryObj<typeof meta>;

// Keys only: nothing is loaded until a row asks for it.
const files = Object.keys(
	import.meta.glob('../../resources/animations/**/*.json')
).map((file) => file.replace('../../resources/animations/', ''));

const PICTURE = 176;
const Square = ({ children }: { children: React.ReactNode }) => (
	<Box
		sx={{
			position: 'relative',
			width: PICTURE,
			height: PICTURE,
			mx: 'auto'
		}}
	>
		{children}
	</Box>
);
const emptyState = (variant: EmptyStateVariant) => () => (
	<EmptyState headline="" variant={variant} />
);

/** The components the app itself uses, so the page cannot drift from it. */
const previews: Record<string, React.ComponentType> = {
	'success/check.json': () => (
		<Square>
			<CheckAnimation width="100%" height="100%" />
		</Square>
	),
	'success/email-sent.json': () => (
		<Square>
			<EmailSentAnimation width="100%" height="100%" />
		</Square>
	),
	'emptyStates/inquiry_json.json': emptyState('inquiry'),
	'emptyStates/no_conversations.json': emptyState('no-conversations'),
	'emptyStates/archive.json': emptyState('archive'),
	'emptyStates/conversation_history.json': emptyState('conversation-history'),
	'emptyStates/conversation_nothing_to_do.json': emptyState(
		'conversation-nothing-to-do'
	),
	'emptyStates/search.json': () => (
		<div className="emptyState">
			<SearchEmptyStateAnimation />
		</div>
	),
	'caseHandover/select_cases.json': emptyState('case-handover'),
	'caseHandover/tip_several_cases.json': emptyState(
		'case-handover-several-cases'
	),
	'caseHandover/tip_all_of_person.json': emptyState(
		'case-handover-all-of-person'
	),
	'caseHandover/tip_circle_count.json': emptyState(
		'case-handover-circle-count'
	),
	'caseHandover/tip_mark_name.json': emptyState('case-handover-mark-name'),
	'aiImageCheck/scan.json': () => (
		<Square>
			<AiImageScanAnimation />
		</Square>
	)
};

/**
 * Shows the reduced-motion picture next to the moving one. The players ask
 * MUI's `useMediaQuery`, which takes its `matchMedia` from the theme.
 */
const LessMotion = ({ children }: { children: React.ReactNode }) => (
	<ThemeProvider
		theme={(outer: Theme) => ({
			...outer,
			components: {
				...outer.components,
				MuiUseMediaQuery: {
					defaultProps: {
						matchMedia: (query: string) =>
							({
								matches: query.includes(
									'prefers-reduced-motion'
								),
								media: query,
								addListener: () => undefined,
								removeListener: () => undefined
							}) as unknown as MediaQueryList
					}
				}
			}
		})}
	>
		{children}
	</ThemeProvider>
);

const cell = {
	p: 2,
	textAlign: 'start',
	verticalAlign: 'top',
	borderBottom: '1px solid var(--m3-outline-variant)'
} as const;

const Row = ({ entry }: { entry: AnimationCatalogueEntry }) => {
	const Preview = previews[entry.file];
	const picture = Preview ? <Preview /> : null;
	return (
		<Box component="tr" data-animation-file={entry.file}>
			<Box component="th" scope="row" sx={{ ...cell, fontWeight: 500 }}>
				{entry.title}
				<Box
					component="code"
					sx={{
						display: 'block',
						mt: 1,
						fontSize: 12,
						fontWeight: 400,
						overflowWrap: 'anywhere'
					}}
				>
					{entry.file}
				</Box>
			</Box>
			<Box component="td" data-column="animation" sx={cell}>
				{picture ?? 'Not shown'}
			</Box>
			<Box component="td" data-column="still" sx={cell}>
				{picture ? (
					<>
						<LessMotion>{picture}</LessMotion>
						<Box sx={{ mt: 1, fontSize: 12, textAlign: 'center' }}>
							{entry.fallback}
						</Box>
					</>
				) : (
					'None'
				)}
			</Box>
			<Box component="td" sx={cell}>
				{!picture
					? '–'
					: entry.loops
						? 'Full speed, loops while it is on screen'
						: `${ANIMATION_SPEED * 100} % speed, once`}
			</Box>
			<Box component="td" sx={cell}>
				{entry.usedOn.length ? (
					<Box component="ul" sx={{ m: 0, pl: 2 }}>
						{entry.usedOn.map(({ screen, source }) => (
							<li key={screen} title={source}>
								{screen}
							</li>
						))}
					</Box>
				) : (
					<strong>No screen uses this file.</strong>
				)}
			</Box>
		</Box>
	);
};

const Overview = () => {
	const [round, setRound] = React.useState(0);
	const listed = new Set(animationCatalogue.map(({ file }) => file));
	const notListed = files.filter((file) => !listed.has(file));
	return (
		<Box
			sx={{
				p: 3,
				color: 'var(--m3-on-surface)',
				backgroundColor: 'var(--m3-surface)',
				fontSize: 14
			}}
		>
			<Button
				item={{ label: 'Play again', type: BUTTON_TYPES.SECONDARY }}
				buttonHandle={() => setRound((count) => count + 1)}
			/>
			{notListed.length > 0 && (
				<Box
					role="alert"
					sx={{
						mt: 2,
						p: 2,
						color: 'var(--m3-on-error-container)',
						backgroundColor: 'var(--m3-error-container)'
					}}
				>
					Not listed in animationCatalogue.ts: {notListed.join(', ')}
				</Box>
			)}
			<Box
				sx={{ mt: 2, overflowX: 'auto' }}
				role="region"
				aria-label="All animations"
				tabIndex={0}
			>
				<Box
					component="table"
					key={round}
					sx={{
						'width': '100%',
						'minWidth': 960,
						'borderCollapse': 'collapse',
						// The circle alone. The player draws it at 1.25 of its
						// box, so the padding holds what sticks out.
						'& .emptyState': {
							boxSizing: 'content-box',
							width: PICTURE,
							minHeight: 0,
							p: '22px'
						},
						'& .emptyState__headline': { display: 'none' }
					}}
				>
					<thead>
						<tr>
							{[
								'Animation',
								'Moving',
								'With less motion',
								'Playback',
								'Where'
							].map((label) => (
								<Box
									component="th"
									scope="col"
									key={label}
									sx={{ ...cell, fontWeight: 700 }}
								>
									{label}
								</Box>
							))}
						</tr>
					</thead>
					<tbody>
						{animationCatalogue.map((entry) => (
							<Row key={entry.file} entry={entry} />
						))}
					</tbody>
				</Box>
			</Box>
		</Box>
	);
};

export const AllAnimations: Story = {
	name: 'All animations',
	render: () => <Overview />,
	play: async ({ canvasElement }) => {
		await expect(within(canvasElement).queryByRole('alert')).toBeNull();
		await waitFor(
			() => {
				for (const { file, usedOn } of animationCatalogue) {
					if (!usedOn.length) continue;
					const row = canvasElement.querySelector(
						`[data-animation-file="${file}"]`
					);
					for (const column of ['animation', 'still']) {
						expect(
							row?.querySelector(
								`[data-column="${column}"] svg path`
							),
							`${file}, ${column}`
						).toBeTruthy();
					}
				}
			},
			{ timeout: 10000 }
		);
	}
};
