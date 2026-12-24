// @vitest-environment jsdom
import * as React from 'react';
import { render } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { useScrollToTopOnNavigation } from './useScrollToTopOnNavigation';

const calls: string[] = [];

/** Stands for a settings row that a mail link scrolls to when it mounts. */
const Target = () => {
	React.useEffect(() => {
		calls.push('target');
	}, []);
	return null;
};

const at = (pathname: string) => ({
	pathname,
	search: '',
	hash: '',
	state: null,
	key: pathname
});
const a = at('/a');
const b = at('/b');

const Page = ({ location }: { location: typeof a | typeof b }) => {
	const ref = React.useRef<HTMLDivElement>(null);
	useScrollToTopOnNavigation(ref, location);
	const attach = React.useCallback((node: HTMLDivElement | null) => {
		ref.current = node;
		if (node) node.scrollTo = () => calls.push('top');
	}, []);
	return (
		<div ref={attach}>
			<Target key={location.pathname} />
		</div>
	);
};

describe('useScrollToTopOnNavigation', () => {
	it('resets before the new page scrolls to its own target', () => {
		calls.length = 0;
		const view = render(<Page location={a} />);
		view.rerender(<Page location={b} />);
		expect(calls).toEqual(['top', 'target', 'top', 'target']);
	});
});
