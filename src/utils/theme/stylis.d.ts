// stylis ships no types; only the pieces fontPxToRem.ts uses. The element and
// middleware types are Emotion's, so a stylis middleware is an Emotion plugin.
declare module 'stylis' {
	import type { StylisElement, StylisPlugin } from '@emotion/cache';

	export type Element = StylisElement;
	export type Middleware = StylisPlugin;
	export const DECLARATION: string;
	export const prefixer: Middleware;
	export function compile(css: string): Element[];
	export function serialize(
		elements: Element[],
		callback: Middleware
	): string;
	export function middleware(collection: Middleware[]): Middleware;
	export const stringify: Middleware;
}
