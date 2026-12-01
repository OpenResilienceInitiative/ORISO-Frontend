import type { OrisoPersonOption } from './OrisoPersonSelect';

/**
 * The list from Frank's Dev screenshot (1 Dec 2026): the same names twice,
 * told apart only by the second line and the avatar.
 */
export const SPRINGFIELD_COLLEAGUES: OrisoPersonOption[] = [
	{
		id: 'u-bart',
		name: 'Bart Simpson',
		secondary: 'bart.simpson · Beratungsstelle Nord'
	},
	{
		id: 'u-blinky',
		name: 'Blinky Fish',
		secondary: 'blinky.fish · Supervisor:in'
	},
	{
		id: 'u-clancy-1',
		name: 'Clancy Bouvier',
		secondary: 'clancy.bouvier · Beratungsstelle Nord'
	},
	{
		id: 'u-clancy-2',
		name: 'Clancy Bouvier',
		secondary: 'clancy.bouvier2 · Beratungsstelle Süd'
	},
	{
		id: 'u-edna',
		name: 'Edna Krabappel',
		secondary: 'edna.krabappel · Beratungsstelle Nord'
	},
	{
		id: 'u-homer',
		name: 'Homer Simpson',
		secondary: 'homer.simpson · Beratungsstelle Nord',
		disabled: true
	},
	{
		id: 'u-hugo-1',
		name: 'Hugo Simpson',
		secondary: 'hugo.simpson · Beratungsstelle Nord',
		keywords: ['hugo.simpson@example.org']
	},
	{
		id: 'u-hugo-2',
		name: 'Hugo Simpson',
		secondary: 'hugo.simpson.trail · Beratungsstelle Süd',
		keywords: ['hugo.trail@example.org']
	},
	{
		id: 'u-jacqueline',
		name: 'Jacqueline Bouvier',
		secondary: 'jacqueline.bouvier · Beratungsstelle Nord'
	},
	{
		id: 'u-krusty',
		name: 'Krusty Clown',
		secondary: 'krusty.clown · Beratungsstelle Süd'
	},
	{
		id: 'u-lisa',
		name: 'Lisa Simpson',
		secondary: 'lisa.simpson · Beratungsstelle Nord'
	},
	{
		id: 'u-marge-1',
		name: 'Marge Simpson',
		secondary: 'marge.simpson · Beratungsstelle Nord'
	},
	{
		id: 'u-marge-2',
		name: 'Marge Simpson',
		secondary: 'marge.simpson.trail · Beratungsstelle Süd'
	},
	{
		id: 'u-mona',
		name: 'Mona Simpson',
		secondary: 'mona.simpson · Beratungsstelle Nord'
	},
	{
		id: 'u-ned',
		name: 'Ned Flanders',
		secondary: 'ned.flanders · Beratungsstelle Süd'
	},
	{
		id: 'u-pinchy',
		name: 'Pinchy Lobster',
		secondary: 'pinchy.lobster · Beratungsstelle Nord'
	}
];
