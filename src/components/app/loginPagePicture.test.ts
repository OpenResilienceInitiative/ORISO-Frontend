// @vitest-environment oriso-jsdom
import {
	afterEach,
	beforeEach,
	describe,
	expect,
	it,
	vi
} from 'vite-plus/test';
import { captureLoginPage } from './loginPagePicture';

const page = (form: string) => {
	const root = document.createElement('div');
	root.className = 'stageLayout';
	root.innerHTML = `<div class="loginForm">${form}</div>`;
	document.body.append(root);
	return root;
};

describe('captureLoginPage', () => {
	beforeEach(() => {
		const box = DOMRect.fromRect({ x: 100, y: 90, width: 120, height: 18 });
		vi.spyOn(Element.prototype, 'getBoundingClientRect').mockReturnValue(
			box
		);
		// jsdom lays nothing out, so its ranges have no boxes.
		Range.prototype.getBoundingClientRect = () => box;
		Range.prototype.getClientRects = () => [box] as unknown as DOMRectList;
	});
	afterEach(() => {
		document.body.innerHTML = '';
		vi.restoreAllMocks();
	});

	it('keeps the public words and never what the person typed', () => {
		const root = page(`
			<h2>Anmelden</h2>
			<label>Benutzername</label>
			<input value="hugo.simpson" />
			<input type="password" value="geheim-123" />
			<p>Code an hugo.simpson gesendet</p>
			<p class="loginForm__error">Falsches Passwort</p>
			<span role="status">Zugang prüfen</span>`);
		const sent = JSON.stringify(captureLoginPage(root, false));
		expect(sent).toContain('Anmelden');
		expect(sent).toContain('Benutzername');
		for (const secret of ['hugo', 'geheim', 'Falsches', 'Zugang'])
			expect(sent).not.toContain(secret);
	});

	it('looks the same whatever the password is', () => {
		const root = page(`
			<h2>Anmelden</h2>
			<input type="password" autocomplete="current-password" />`);
		const before = captureLoginPage(root, false);
		root.querySelector('input')!.value = 'Anmelden';
		expect(captureLoginPage(root, false)).toEqual(before);
	});

	it('keeps the words of a button the thread has already hidden', () => {
		const root = page(
			'<div class="loginForm--thread"><div class="loginForm__actions"><button><span style="opacity: 0">Los</span></button></div></div>'
		);
		expect(JSON.stringify(captureLoginPage(root, false))).toContain('Los');
	});

	it('leaves the button out only where the thread goes on', () => {
		const actions =
			'<div class="loginForm__actions"><button>Los</button></div>';
		const root = page(actions);
		expect(JSON.stringify(captureLoginPage(root, false))).toContain('Los');
		expect(JSON.stringify(captureLoginPage(root, true))).not.toContain(
			'Los'
		);
	});
});
