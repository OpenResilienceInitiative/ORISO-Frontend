// @vitest-environment oriso-jsdom
/**
 * #1085 task 4 — an `[image: <url>]` marker must never make the reader's
 * browser fetch from the host the sender named.
 *
 * The composer's "Add image" button inserts the literal text
 * `[image: <url>]`. The reading side used to turn it back into
 * `<img src="<url>">`: in an end-to-end-encrypted conversation the recipient's
 * browser then contacted an arbitrary third party (IP address, user agent, the
 * moment the message was read) and the picture never passed the media scanner
 * (ADR-019). Markers do not carry homeserver media — the composer only ever
 * puts a typed URL into them, and real media is authenticated and scanned —
 * so no marker renders as an image. It stays readable as the text the sender
 * wrote.
 */
import * as React from 'react';
import { cleanup, render } from '@testing-library/react';
import sanitizeHtml from 'sanitize-html';
import { afterEach, describe, expect, it, vi } from 'vite-plus/test';
import { sanitizeHtmlDefaultOptions } from '../messageSubmitInterface/richtextHelpers';
import { collectText } from '../selectionReply/passageRange';

// lottie-web asks for a 2d canvas context at import time, which jsdom does not
// have (same stubs as MessageItemComponent.body.test.tsx).
vi.mock('lottie-react', () => ({ default: () => null }));
vi.mock('lottie-web', () => ({ default: { loadAnimation: () => ({}) } }));

vi.mock('react-i18next', () => ({
	useTranslation: () => ({
		t: (_key: string, fallback?: string) => fallback
	}),
	Trans: ({ children }: { children?: React.ReactNode }) => <>{children}</>
}));

HTMLCanvasElement.prototype.getContext = (() => ({
	fillStyle: '',
	fillRect: () => {},
	drawImage: () => {},
	getImageData: () => ({ data: new Uint8ClampedArray(4) }),
	putImageData: () => {},
	createImageData: () => ({ data: new Uint8ClampedArray(4) }),
	measureText: () => ({ width: 0 }),
	fillText: () => {},
	clearRect: () => {},
	save: () => {},
	restore: () => {},
	beginPath: () => {},
	closePath: () => {},
	arc: () => {},
	fill: () => {},
	translate: () => {},
	scale: () => {}
})) as unknown as HTMLCanvasElement['getContext'];

afterEach(cleanup);

const TRACKER = 'https://tracker.example/x.png';

/** Every element whose attributes would make the browser load something. */
const fetchingElements = (root: ParentNode) =>
	Array.from(
		root.querySelectorAll(
			'img, picture, source, video, audio, iframe, object, embed, [srcset], [poster], [background]'
		)
	);

const renderBody = async (message: string) => {
	const { MessageItemComponent } = await import('./MessageItemComponent');
	const { MessageContextShell } = await import('./messageStoryShell');
	const { mockMessageItemComponentProps } = await import(
		'./MessageItemComponent.mocks'
	);
	const { container } = render(
		<MessageContextShell>
			<MessageItemComponent
				{...(mockMessageItemComponentProps({ message } as any) as any)}
			/>
		</MessageContextShell>
	);
	const body = container.querySelector('.messageItem__message');
	expect(body).not.toBeNull();
	return body as HTMLElement;
};

describe('the message sanitiser', () => {
	it('drops an <img> that points at a third-party host', () => {
		const out = sanitizeHtml(
			`<p>Hallo <img src="${TRACKER}" alt="x"></p>`,
			sanitizeHtmlDefaultOptions
		);
		const root = document.createElement('div');
		root.innerHTML = out;
		expect(fetchingElements(root)).toEqual([]);
		const attributeValues = Array.from(root.querySelectorAll('*')).flatMap(
			(element) =>
				Array.from(element.attributes).map(
					(attribute) => attribute.value
				)
		);
		expect(attributeValues.join(' ')).not.toContain('tracker.example');
		expect(root.textContent).toContain('Hallo');
	});

	it('leaves a readable trace of the image instead of an empty bubble', () => {
		const out = sanitizeHtml(
			`<p><img src="${TRACKER}" alt="Rezept"></p>`,
			sanitizeHtmlDefaultOptions
		);
		const root = document.createElement('div');
		root.innerHTML = out;
		expect(fetchingElements(root)).toEqual([]);
		expect(root.textContent).toBe(`[image: ${TRACKER}]`);
	});

	it('does not echo a non-web image source', () => {
		const out = sanitizeHtml(
			'<img src="javascript:alert(1)"><img src="data:image/png;base64,AAAA">',
			sanitizeHtmlDefaultOptions
		);
		expect(out).not.toMatch(/javascript:|data:/);
		expect(out).toContain('[image]');
	});
});

describe('an [image: …] marker in a received message (#1085)', () => {
	it.each([
		['a plain-text body', `Schau mal [image: ${TRACKER}] hier`],
		[
			'a rich-text body from the composer',
			`<p>Schau mal [image: ${TRACKER}] hier</p>`
		]
	])(
		'in %s loads nothing and stays readable as text',
		{ timeout: 45000 },
		async (_label, message) => {
			const body = await renderBody(message);

			expect(fetchingElements(body)).toEqual([]);
			expect(body.innerHTML).not.toMatch(/src\s*=\s*["']?https?:/i);
			expect(body.textContent).toContain('Schau mal');
			expect(body.textContent).toContain(`[image: ${TRACKER}]`);
		}
	);

	it(
		'cannot inject attributes through quotes in the URL',
		{ timeout: 45000 },
		async () => {
			const hostile = `<p>[image: ${TRACKER}"onerror="alert(1)"class="pwned"width="999]</p>`;
			const body = await renderBody(hostile);

			expect(fetchingElements(body)).toEqual([]);
			expect(body.querySelector('[onerror]')).toBeNull();
			expect(body.querySelector('.pwned')).toBeNull();
			expect(body.querySelector('[width]')).toBeNull();
			expect(body.textContent).toContain('[image: ');
		}
	);
});

/**
 * Passage blurs are stored as offsets into the bubble's text (passageRange's
 * `collectText`). Until #1085 a marker or `<img>` was an image and added no
 * characters, so every blur after it was measured without them. The inert
 * text that replaces it must not count either, or an older blur slides onto
 * the wrong words and shows what a moderator hid.
 */
describe('image placeholders and stored passage blurs (#1085)', () => {
	it.each([
		[
			'a plain-text marker',
			`Schau mal [image: ${TRACKER}] 0171 2345678`,
			'Schau mal 0171 2345678'
		],
		[
			'a rich-text marker',
			`<p>Schau mal [image: ${TRACKER}] 0171 2345678</p>`,
			'Schau mal 0171 2345678'
		],
		[
			'an <img> the sanitiser turned into text',
			`<p>Foto <img src="${TRACKER}"> 0171 2345678</p>`,
			'Foto 0171 2345678'
		]
	])(
		'%s adds no characters to the text blur offsets are measured in',
		{ timeout: 45000 },
		async (_label, message, expected) => {
			const body = await renderBody(message);

			expect(collectText(body).text).toBe(expected);
			expect(body.textContent).toContain('[image');
		}
	);
});

describe('the long-message fold', () => {
	it(
		'never turns escaped text back into markup',
		{ timeout: 45000 },
		async () => {
			// Each `&` serialises as `&amp;`, which pushes the folded HTML past
			// the fold's length check and into its plain-text fallback.
			const message = `<p>${'&amp;amp; '.repeat(40)}&amp;lt;img src=x onerror=alert(1)&amp;gt; ${'lorem '.repeat(100)}</p>`;
			const body = await renderBody(message);

			expect(body.querySelector('img, [onerror]')).toBeNull();
			expect(body.textContent).toContain('<img src=x onerror=alert(1)>');
		}
	);
});
