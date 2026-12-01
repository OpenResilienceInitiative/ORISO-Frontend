// stylis ships no types; only the pieces fontPxToRem.ts uses.
declare module 'stylis' {
	export interface Element {
		type: string;
		value: string;
		props: string | string[];
		children: string | Element[];
		return: string;
		length: number;
		parent: Element | null;
	}
	export type Middleware = (
		element: Element,
		index: number,
		children: Element[],
		callback: Middleware
	) => string | void;
	export const DECLARATION: string;
	export const prefixer: Middleware;
}
declare module 'stylis' {
	export function compile(css: string): Element[];
	export function serialize(
		elements: Element[],
		callback: Middleware
	): string;
	export function middleware(collection: Middleware[]): Middleware;
	export const stringify: Middleware;
}
