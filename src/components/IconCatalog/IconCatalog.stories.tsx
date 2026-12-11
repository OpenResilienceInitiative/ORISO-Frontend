import type { Meta, StoryObj } from '@storybook/react-vite';
import * as React from 'react';
import { useMemo, useState } from 'react';
import { getEventIcon } from '../notificationsCenter/eventDescriptors/icons';
import { ReactComponent as PlaceholderIcon } from '../../resources/img/icons/placeholder.svg';
import catalog from './iconCatalog.generated.json';
import { AnimalAvatar } from '../pseudonym/AnimalAvatar';
import { generateAvatarForUser } from '../../utils/pseudonymGenerator';
import {
	avatarFilesOfSet,
	type AskerAvatarSetId
} from '../../utils/avatarSets';
import { LANGUAGE_DATA } from '../../utils/anonName/data';
import { animalFileOfAskerName } from '../../utils/askerName';
import { toRegistrationUsername } from '../registration/accountData/registrationUsername';
import { expect } from 'storybook/test';
import './iconCatalog.styles.scss';

type CatalogEntry = (typeof catalog)[number];
type FilterValue =
	| 'all'
	| CatalogEntry['kind']
	| CatalogEntry['state']
	| CatalogEntry['usage'];

const uiIconUrls = import.meta.glob(
	'../../resources/img/icons/**/*.{svg,png,jpg,jpeg,webp}',
	{
		eager: true,
		query: '?url',
		import: 'default'
	}
) as Record<string, string>;
const topicIconUrls = import.meta.glob(
	'../../resources/img/registration-md3/icons/**/*.{svg,png,jpg,jpeg,webp}',
	{
		eager: true,
		query: '?url',
		import: 'default'
	}
) as Record<string, string>;
const legacyAvatarUrls = import.meta.glob(
	'../pseudonym/animals/**/*.{svg,png,jpg,jpeg,webp}',
	{
		eager: true,
		query: '?url',
		import: 'default'
	}
) as Record<string, string>;

const toSourcePath = (globPath: string) => {
	if (globPath.startsWith('../../'))
		return `src/${globPath.slice('../../'.length)}`;
	if (globPath.startsWith('../'))
		return `src/components/${globPath.slice('../'.length)}`;
	return globPath;
};

const assetUrls = new Map(
	Object.entries({
		...uiIconUrls,
		...topicIconUrls,
		...legacyAvatarUrls
	}).map(([globPath, url]) => [toSourcePath(globPath), url])
);

const figmaReferences = [
	{
		label: '24px icon baseline (431 Figma symbols)',
		href: 'https://www.figma.com/design/RTUi1rcrEWECXz8rNFmj7Q/Design-System-M3_ORISO?node-id=55594-2485&m=dev'
	},
	{
		label: 'Sidebar icons, including 200 / 400 / filled (32 symbols)',
		href: 'https://www.figma.com/design/RTUi1rcrEWECXz8rNFmj7Q/Design-System-M3_ORISO?node-id=61102-6480&m=dev'
	},
	{
		label: 'Default topic icons (29 assets)',
		href: 'https://www.figma.com/design/RTUi1rcrEWECXz8rNFmj7Q/Design-System-M3_ORISO?node-id=61093-22600&m=dev'
	},
	{
		label: 'Client avatar source set (64 animals)',
		href: 'https://www.figma.com/design/RTUi1rcrEWECXz8rNFmj7Q/Design-System-M3_ORISO?node-id=61391-5229&m=dev'
	},
	{
		label: 'Consultant avatar source set (64 animals)',
		href: 'https://www.figma.com/design/RTUi1rcrEWECXz8rNFmj7Q/Design-System-M3_ORISO?node-id=61391-5556&m=dev'
	}
];

const aiPrompt = `Use only an asset from the ORISO Storybook icon catalog.

Selection rules:
1. Use the exact catalog ID or sourcePath named in the task; do not substitute a similar MUI icon, emoji, Unicode glyph, or hand-written SVG.
2. For ordinary UI, prefer the 400 variant as the default outline state. Use filled for selected/active. Use 200 only when the linked Figma component or an existing ORISO interaction explicitly calls for the lighter outline.
3. Sidebar items are the exception: verify all available 200, 400, and filled states against the sidebar Figma node before editing the navigation.
4. Topic icons and client/consultant avatars are separate asset families; do not replace them with ordinary UI icons.
5. Before changing code, confirm the exact sourcePath and inspect the listed usageFiles. Reuse the existing export name when one is available.
6. After implementation, verify the component in Storybook and, when it affects a real flow, in the running app as a separate evidence step.

Return the chosen catalog ID, sourcePath, state mapping, and verification performed.`;

const kindLabels: Record<CatalogEntry['kind'], string> = {
	'ui-icon': 'UI icon',
	'sidebar-icon': 'Sidebar',
	'topic-icon': 'Topic',
	'client-avatar': 'Client avatar',
	'legacy-client-avatar': 'Legacy avatar'
};

const resolveAssetUrl = (entry: CatalogEntry) => {
	if (entry.sourcePath.startsWith('public/')) {
		return `/${entry.sourcePath.slice('public/'.length)}`;
	}
	return assetUrls.get(entry.sourcePath);
};

const copyText = async (text: string) => {
	await navigator.clipboard.writeText(text);
};

function IconCatalog() {
	const [query, setQuery] = useState('');
	const [kind, setKind] = useState<FilterValue>('all');
	const [state, setState] = useState<FilterValue>('all');
	const [usage, setUsage] = useState<FilterValue>('all');
	const [copied, setCopied] = useState<string | null>(null);

	const visibleEntries = useMemo(() => {
		const normalizedQuery = query.trim().toLowerCase();
		return catalog.filter((entry) => {
			const matchesQuery =
				!normalizedQuery ||
				[
					entry.id,
					entry.family,
					entry.fileName,
					entry.sourcePath,
					...entry.exportNames
				]
					.join(' ')
					.toLowerCase()
					.includes(normalizedQuery);
			return (
				matchesQuery &&
				(kind === 'all' || entry.kind === kind) &&
				(state === 'all' || entry.state === state) &&
				(usage === 'all' || entry.usage === usage)
			);
		});
	}, [kind, query, state, usage]);

	const appUsedCount = catalog.filter(
		(entry) => entry.usage === 'app-used'
	).length;

	const handleCopy = async (key: string, value: string) => {
		await copyText(value);
		setCopied(key);
		window.setTimeout(() => setCopied(null), 1600);
	};

	return (
		<main className="iconCatalog">
			<header className="iconCatalog__header">
				<div>
					<p className="iconCatalog__eyebrow">
						ORISO Frontend · generated from the repository
					</p>
					<h1>Icons, topics and avatars</h1>
					<p>
						<strong>400</strong> is the normal outline baseline,{' '}
						<strong>filled</strong> is selected/active, and{' '}
						<strong>200</strong> is an explicit lighter outline.
						Sidebar components may define all three.
					</p>
				</div>
				<button
					type="button"
					className="iconCatalog__primaryAction"
					onClick={() => handleCopy('ai-prompt', aiPrompt)}
				>
					{copied === 'ai-prompt'
						? 'Prompt copied'
						: 'Copy AI selection prompt'}
				</button>
			</header>

			<section
				className="iconCatalog__summary"
				aria-label="Catalog summary"
			>
				<div>
					<strong>{catalog.length}</strong>
					<span>repository assets</span>
				</div>
				<div>
					<strong>{appUsedCount}</strong>
					<span>referenced by app source</span>
				</div>
				<div>
					<strong>{catalog.length - appUsedCount}</strong>
					<span>catalogued only</span>
				</div>
				<div>
					<strong>{visibleEntries.length}</strong>
					<span>currently shown</span>
				</div>
			</section>

			<details className="iconCatalog__references">
				<summary>Figma reference sets</summary>
				<ul>
					{figmaReferences.map((reference) => (
						<li key={reference.href}>
							<a
								href={reference.href}
								target="_blank"
								rel="noreferrer"
							>
								{reference.label}
							</a>
						</li>
					))}
				</ul>
			</details>

			<section
				className="iconCatalog__filters"
				aria-label="Filter icon catalog"
			>
				<label>
					Search
					<input
						value={query}
						onChange={(event) => setQuery(event.target.value)}
						placeholder="ID, filename, export or path"
					/>
				</label>
				<label>
					Family
					<select
						value={kind}
						onChange={(event) =>
							setKind(event.target.value as FilterValue)
						}
					>
						<option value="all">All</option>
						{Object.entries(kindLabels).map(([value, label]) => (
							<option key={value} value={value}>
								{label}
							</option>
						))}
					</select>
				</label>
				<label>
					State
					<select
						value={state}
						onChange={(event) =>
							setState(event.target.value as FilterValue)
						}
					>
						<option value="all">All</option>
						{[
							'base',
							'200',
							'400',
							'filled',
							'outline',
							'hover'
						].map((value) => (
							<option key={value} value={value}>
								{value}
							</option>
						))}
					</select>
				</label>
				<label>
					Usage
					<select
						value={usage}
						onChange={(event) =>
							setUsage(event.target.value as FilterValue)
						}
					>
						<option value="all">All</option>
						<option value="app-used">App-used</option>
						<option value="catalogued-only">Catalogued only</option>
					</select>
				</label>
			</section>

			<section className="iconCatalog__grid" aria-live="polite">
				{visibleEntries.map((entry) => {
					const assetUrl = resolveAssetUrl(entry);
					const selectionPrompt = `Use ORISO icon ${entry.id} from ${entry.sourcePath}. Treat it as ${entry.role}. Do not substitute or redraw it.`;
					return (
						<article
							className="iconCatalog__card"
							key={entry.sourcePath}
						>
							<div
								className={`iconCatalog__preview iconCatalog__preview--${entry.kind}`}
							>
								{assetUrl ? (
									<img src={assetUrl} alt="" />
								) : (
									<span>Preview unavailable</span>
								)}
							</div>
							<div className="iconCatalog__badges">
								<span>{kindLabels[entry.kind]}</span>
								<span>{entry.state}</span>
								<span>{entry.usage}</span>
							</div>
							<h2>{entry.id}</h2>
							<code>{entry.sourcePath}</code>
							{entry.exportNames.length > 0 && (
								<p>Export: {entry.exportNames.join(', ')}</p>
							)}
							<p>
								{entry.usageFiles.length} app reference
								{entry.usageFiles.length === 1 ? '' : 's'}
							</p>
							<button
								type="button"
								onClick={() =>
									handleCopy(
										entry.sourcePath,
										selectionPrompt
									)
								}
							>
								{copied === entry.sourcePath
									? 'Copied'
									: 'Copy selection'}
							</button>
						</article>
					);
				})}
			</section>
		</main>
	);
}

const meta = {
	title: 'Design System/Icons & Avatars',
	component: IconCatalog,
	parameters: {
		layout: 'fullscreen',
		design: { type: 'figma', url: figmaReferences[0].href },
		docs: {
			description: {
				component:
					'Searchable, machine-readable catalog generated from ORISO Frontend assets. App-used excludes tests and Storybook-only references. Data lives in `src/components/IconCatalog/iconCatalog.generated.json`; regenerate it with `npm run generate:icon-catalog` (runs automatically before `storybook` and `build-storybook`) and commit the result whenever assets or their usages change.'
			}
		}
	}
} satisfies Meta<typeof IconCatalog>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Catalog: Story = {};

/** The approved event assets and the supplied, currently unassigned placeholder. */
export const ApprovedTimelineAssets: Story = {
	render: () => {
		const examples = [
			{
				label: 'Thread reply',
				file: 'fab-menu-thread.svg',
				Icon: getEventIcon('threadReply'),
				note: 'Existing ORISO library asset; approved for thread replies.'
			},
			{
				label: 'Message',
				file: 'messages_outline.svg',
				Icon: getEventIcon('message'),
				note: 'Existing ORISO outline asset; shared message event glyph.'
			},
			{
				label: 'Scheduled appointment',
				file: 'calendar-check.svg',
				Icon: getEventIcon('appointmentScheduled'),
				note: 'Existing two-colour calendar asset. Preserve the contrasting check.'
			},
			{
				label: 'Placeholder',
				file: 'placeholder.svg',
				Icon: PlaceholderIcon,
				note: 'Supplied by Frank on 2026-10-27; original library provenance unverified. Catalogue example only. Account-deletion assignment remains open.'
			}
		];
		return (
			<main className="iconCatalog">
				<header className="iconCatalog__header">
					<div>
						<h1>Approved timeline assets</h1>
						<p>
							Selected controls use Full; unselected controls use
							Outline where the pair exists. Missing variants
							remain later design work. Icons without a selection
							state do not need a second variant.
						</p>
					</div>
				</header>
				<section
					className="iconCatalog__grid"
					aria-label="Approved icons and supplied placeholder"
				>
					{examples.map(({ label, file, Icon, note }) => (
						<article className="iconCatalog__card" key={file}>
							<div className="iconCatalog__preview">
								<Icon aria-hidden="true" />
							</div>
							<h2>{label}</h2>
							<code>{file}</code>
							<p>{note}</p>
						</article>
					))}
				</section>
			</main>
		);
	},
	parameters: {
		docs: {
			description: {
				story: 'Confirmed in the interactive icon review. These examples resolve the same event components as the runtime timeline; the placeholder is deliberately not assigned to an event. See Organisms/NotificationsCenter/Approved Event Icons for row, selected and detail rendering.'
			}
		}
	}
};

const AVATAR_SET_LABELS: Record<AskerAvatarSetId, string> = {
	animals: 'Tiere (animals)',
	geometry: 'Geometrie (geometry)',
	persons: 'Personen (persons)'
};

/**
 * ORISO-Admin#1527 / FE#1630: the three avatar sets an admin can choose, each
 * drawing on a palette colour as the app renders it. All files live flat in
 * `public/static/anon-animals` (the folder ORISO-ElementCall reads, FE#1825);
 * the set is in the name: `geometry-*`, `person-*`, everything else an animal.
 */
export const AvatarSets: Story = {
	render: () => (
		<main className="iconCatalog">
			<header className="iconCatalog__header">
				<div>
					<h1>Avatar sets</h1>
					<p>
						Chosen per audience in Admin → Erscheinungsbild.
						Counsellors may additionally get initials (no drawing).
						Geometry and persons: Noun Project, Noun Pro licence.
					</p>
				</div>
			</header>
			{(['animals', 'geometry', 'persons'] as const).map((set) => {
				const files = avatarFilesOfSet(set);
				return (
					<section
						key={set}
						aria-label={AVATAR_SET_LABELS[set]}
						className="iconCatalog__avatarSet"
					>
						<h2>
							{AVATAR_SET_LABELS[set]} · {files.length}
						</h2>
						<div
							style={{
								display: 'flex',
								flexWrap: 'wrap',
								gap: 8
							}}
						>
							{files.map((file) => (
								<span key={file} title={file}>
									<AnimalAvatar
										avatar={{
											...generateAvatarForUser(file),
											file
										}}
										size={40}
									/>
								</span>
							))}
						</div>
					</section>
				);
			})}
		</main>
	),
	parameters: {
		docs: {
			description: {
				story: 'Every drawing of every avatar set, rendered through the same AnimalAvatar the chat uses. A missing file shows initials there, so a gap here is a bug.'
			}
		}
	}
};

/** The animal part of a generated username, without the four-digit suffix. */
const usernameWordOf = (lang: string, label: string, svg: string) =>
	toRegistrationUsername({
		displayName: label,
		avatar: { file: svg, bg: '#000000', iconColor: '#ffffff' },
		animalLabel: label,
		name: LANGUAGE_DATA[lang].names[0]
	}).replace(/_\d{4}$/, '');

/**
 * #1849: every name type the username generator rolls, per language, with
 * the icon the app reads back from the username. A ✗ means the username
 * names no animal, so every surface draws one derived from the id instead.
 */
export const AnimalNamesPerLanguage: Story = {
	render: () => {
		const langs = Object.keys(LANGUAGE_DATA);
		const files = avatarFilesOfSet('animals');
		return (
			<main className="iconCatalog">
				<header className="iconCatalog__header">
					<div>
						<h1>Animal names → icons</h1>
						<p>
							Label, then the start of the username the generator
							builds from it, per language. ✓: the app reads this
							icon back from the username.
						</p>
					</div>
				</header>
				<table style={{ borderCollapse: 'collapse', fontSize: 12 }}>
					<thead>
						<tr>
							<th scope="col">Icon</th>
							{langs.map((lang) => (
								<th key={lang} scope="col">
									{lang}
								</th>
							))}
						</tr>
					</thead>
					<tbody>
						{files.map((svg) => (
							<tr
								key={svg}
								style={{ borderTop: '1px solid #ddd' }}
							>
								<th scope="row" title={svg}>
									<AnimalAvatar
										avatar={{
											...generateAvatarForUser(svg),
											file: svg
										}}
										size={32}
									/>
									<div>{svg.replace(/\.svg$/, '')}</div>
								</th>
								{langs.map((lang) => {
									const animals = LANGUAGE_DATA[lang].groups
										.flatMap((group) => group.animals)
										.filter((animal) => animal.svg === svg);
									return (
										<td key={lang} style={{ padding: 4 }}>
											{animals.map((animal) => {
												const word = usernameWordOf(
													lang,
													animal.label,
													svg
												);
												const ok =
													animalFileOfAskerName(
														word
													) === svg;
												return (
													<div
														key={animal.label}
														data-name-ok={ok}
													>
														{ok ? '✓' : '✗'}{' '}
														{animal.label} →{' '}
														<code>{word}</code>
													</div>
												);
											})}
										</td>
									);
								})}
							</tr>
						))}
					</tbody>
				</table>
			</main>
		);
	},
	play: async ({ canvasElement }) => {
		await expect(
			canvasElement.querySelectorAll('[data-name-ok]').length
		).toBeGreaterThan(300);
		await expect(
			[...canvasElement.querySelectorAll('[data-name-ok="false"]')].map(
				(node) => node.textContent
			)
		).toEqual([]);
	}
};
