import * as React from 'react';
import type { Meta, StoryObj } from '@storybook/react-vite';
import { a11yExcept } from '../../../../.storybook/a11yExceptions';
import { expect, fn, userEvent, waitFor, within } from 'storybook/test';
import { createInstance } from 'i18next';
import { I18nextProvider, initReactI18next } from 'react-i18next';
import deCommon from '../../../resources/i18n/de/common.json';
import enCommon from '../../../resources/i18n/en/common.json';
import frCommon from '../../../resources/i18n/fr/common.json';
import { UserDataProvider } from '../../../globalState/provider/UserDataProvider';
import { ModalProvider } from '../../../globalState/provider/ModalProvider';
import { NewRequestDialog, NewRequestDialogProps } from './NewRequestDialog';

type ReviewArgs = NewRequestDialogProps & {
	locale: 'de' | 'en' | 'fr';
	failureStatus: 400 | 403 | 500 | 502;
	/** Answer without a DPA X-Reason: the generic refusal path (#1646). */
	plainFailure?: boolean;
	/** The first centre search answers HTTP 500, the next one succeeds. */
	searchFailsOnce?: boolean;
};

const catalogues = { de: deCommon, en: enCommon, fr: frCommon };
const submittedRequests: unknown[] = [];

/** Real UI/providers and translations; only the HTTP service boundary is replaced. */
const RequestReview = ({
	locale,
	failureStatus,
	plainFailure,
	searchFailsOnce: _searchFailsOnce,
	...args
}: ReviewArgs) => {
	const translations = React.useMemo(() => {
		const instance = createInstance().use(initReactI18next);
		void instance.init({
			lng: locale,
			fallbackLng: 'de',
			defaultNS: 'common',
			initImmediate: false,
			resources: {
				de: { common: deCommon, agencies: {}, consultingTypes: {} },
				en: { common: enCommon, agencies: {}, consultingTypes: {} },
				fr: { common: frCommon, agencies: {}, consultingTypes: {} }
			},
			interpolation: { escapeValue: false }
		});
		return instance;
	}, [locale]);
	return (
		<I18nextProvider i18n={translations}>
			<UserDataProvider>
				<ModalProvider>
					<NewRequestDialog {...args} />
					{/* The app's error overlay portals into #overlay (index.html). */}
					{plainFailure && <div id="overlay" />}
				</ModalProvider>
			</UserDataProvider>
		</I18nextProvider>
	);
};

const installHttpBoundary = (
	status: ReviewArgs['failureStatus'],
	plainFailure = false,
	searchFailsOnce = false
) => {
	const originalFetch = globalThis.fetch;
	let searchFailuresLeft = searchFailsOnce ? 1 : 0;
	submittedRequests.length = 0;
	const fixtureFetch: typeof fetch = async (input, init) => {
		const request = new Request(input, init);
		const url = new URL(request.url);
		if (request.method === 'GET') {
			if (url.pathname === '/service/topic/public') {
				return Response.json([
					{ id: 7, name: 'Social counselling' },
					{ id: 9, name: 'Family counselling' },
					{ id: 11, name: 'Migration' }
				]);
			}
			// FE#2926: no active centre offers "Migration".
			if (url.pathname === '/service/agencies/topics/available') {
				return Response.json([7, 9]);
			}
			if (url.pathname === '/service/agencies/by-tenant') {
				if (searchFailuresLeft > 0) {
					searchFailuresLeft -= 1;
					return new Response('', { status: 500 });
				}
				return Response.json([
					{ id: 42, name: 'Existing centre', consultingType: 1 },
					{ id: 43, name: 'Another centre', consultingType: 1 }
				]);
			}
			if (url.pathname === '/service/users/consultants/languages') {
				return Response.json({ languages: [] });
			}
			if (url.pathname === '/service/users/data') {
				return Response.json({ userId: 'storybook-asker' });
			}
			// FE#1876: the chosen centre's consent sentence (gate 2).
			const legal = url.pathname.match(
				/^\/service\/agencies\/(\d+)\/topics\/(\d+)\/legal$/
			);
			if (legal) {
				return Response.json({
					dpp: {
						content: '<p>Datenschutzhinweise</p>',
						consentText:
							legal[1] === '43'
								? 'Ich willige in die Datenschutzhinweise von Another centre ein.'
								: 'Ich willige in die Datenschutzhinweise von Existing centre ein.',
						versionId: 77
					}
				});
			}
		}
		if (
			request.method === 'POST' &&
			url.pathname === '/service/users/askers/session/new'
		) {
			submittedRequests.push(await request.json());
			return new Response('', {
				status,
				headers: plainFailure
					? {}
					: {
							'X-Reason':
								status === 403
									? 'DPA_NEW_COUNSELLING_NOT_ALLOWED'
									: 'DPA_POLICY_UNAVAILABLE'
						}
			});
		}
		// Framework asset reads may use the preview's fetch. An unexpected
		// service call or mutation must never send synthetic form data outside.
		if (
			url.pathname.startsWith('/service/') ||
			!['GET', 'HEAD'].includes(request.method)
		) {
			throw new Error(
				`Unexpected review-fixture HTTP request: ${request.method} ${url.pathname}`
			);
		}
		return originalFetch(input, init);
	};
	globalThis.fetch = fixtureFetch;
	return () => {
		if (globalThis.fetch === fixtureFetch) globalThis.fetch = originalFetch;
	};
};

const meta = {
	title: 'Organisms/NewRequestDialog',
	component: RequestReview,
	tags: ['autodocs'],
	parameters: {
		// #1338: the dialog's content overlaps its close button's box; the button
		// itself is as designed.
		a11y: a11yExcept({
			'target-size': ['.MuiDialogActions-root .button__item']
		}),
		layout: 'fullscreen',
		docs: {
			description: {
				component:
					'New-request AVV explanations from real HTTP responses. Uses the existing request dialog, fields, providers and bundled German, English and French copy. These local stories do not prove a deployed backend or Matrix enforcement.'
			}
		}
	},
	args: {
		open: true,
		onClose: fn(),
		preselectedTopicId: 7,
		prefilledPostcode: '10115',
		knownAgencyIds: [42],
		locale: 'de',
		failureStatus: 403
	},
	argTypes: {
		locale: { control: 'select', options: ['de', 'en', 'fr'] },
		failureStatus: { control: false },
		plainFailure: { control: false },
		searchFailsOnce: { control: false }
	},
	beforeEach: ({ args }) =>
		installHttpBoundary(
			args.failureStatus,
			args.plainFailure,
			args.searchFailsOnce
		)
} satisfies Meta<ReviewArgs>;

export default meta;
type Story = StoryObj<typeof meta>;

/** Fill in a new request for "Another centre", consent, and send it. */
const submitRequest = async (locale: ReviewArgs['locale']) => {
	const view = within(document.body);
	const catalogue = catalogues[locale];
	await view.findByRole('radio', { name: 'Existing centre' });
	await userEvent.click(
		view.getByRole('combobox', {
			name: catalogue.profile.data.register.consultingTypeSelect.label
		})
	);
	await userEvent.click(
		await view.findByRole('option', { name: 'Family counselling' })
	);
	const postcode = view.getByRole('spinbutton', {
		name: catalogue.registration.agencySelection.postcode.label
	});
	await userEvent.clear(postcode);
	await userEvent.type(postcode, '10117');
	await userEvent.click(
		await view.findByRole('radio', { name: 'Another centre' })
	);
	await userEvent.click(
		view.getByRole('button', {
			name: catalogue.profile.data.register.button.label
		})
	);
	// FE#1876: consent first; nothing is sent before it is confirmed.
	const consent = await view.findByRole('checkbox', {
		name: /Another centre/
	});
	await expect(submittedRequests).toEqual([]);
	await userEvent.click(consent);
	await userEvent.click(
		view.getByRole('button', {
			name: catalogue.profile.data.register.button.label
		})
	);
};

const openFailure: Story['play'] = async ({ args }) => {
	const view = within(document.body);
	const catalogue = catalogues[args.locale];
	await submitRequest(args.locale);
	const copy =
		args.failureStatus === 403
			? catalogue.counselling.dpa.restricted
			: catalogue.counselling.dpa.unavailable;
	const notice = await view.findByRole('dialog', { name: copy.title });
	await waitFor(() =>
		expect(within(notice).getByText(copy.text)).toBeVisible()
	);
	await expect(notice).toHaveAccessibleDescription(copy.text);
	await expect(submittedRequests).toEqual([
		{ agencyId: 43, mainTopicId: 9, postcode: '10117', consultingType: '1' }
	]);
	await userEvent.tab();
	await expect(notice).toContainElement(
		document.activeElement as HTMLElement
	);
};

export const Ready: Story = {};

/**
 * Frank, 11 Dec 2026 (FE#2926): only topics with an active centre are on
 * offer. "Migration" is in the catalogue, but no active centre offers it.
 */
export const OnlyTopicsWithActiveCentre: Story = {
	play: async ({ args, userEvent }) => {
		const view = within(document.body);
		const catalogue = catalogues[args.locale];
		await view.findByRole('radio', { name: 'Existing centre' });
		await userEvent.click(
			view.getByRole('combobox', {
				name: catalogue.profile.data.register.consultingTypeSelect.label
			})
		);
		const family = await view.findByRole('option', {
			name: 'Family counselling'
		});
		// The list opens with a short animation.
		await waitFor(() => expect(family).toBeVisible());
		await expect(
			view.getByRole('option', { name: 'Social counselling' })
		).toBeVisible();
		await expect(
			view.queryByRole('option', { name: 'Migration' })
		).toBeNull();
	}
};

/**
 * #3066: a search that failed says so and can be repeated. "No counselling
 * centre" is kept for a search that answered.
 */
export const CentreSearchFailed: Story = {
	args: { searchFailsOnce: true },
	play: async ({ args }) => {
		const view = within(document.body);
		const copy = catalogues[args.locale].registration.agencySelection;
		const notice = await view.findByText(copy.loadError);
		await waitFor(() => expect(notice).toBeVisible());
		const retry = view.getByRole('button', { name: copy.loadErrorRetry });
		// The dialog scrolls inside; bring the whole notice into the picture.
		retry.scrollIntoView({ block: 'end' });
		await expect(retry).toBeVisible();
		await expect(view.queryByText(copy.noAgencies)).toBeNull();
	}
};

/** #3066: "Try again" repeats the search and lists the centres. */
export const CentreSearchRetried: Story = {
	args: { searchFailsOnce: true },
	play: async ({ args }) => {
		const view = within(document.body);
		const copy = catalogues[args.locale].registration.agencySelection;
		await userEvent.click(
			await view.findByRole('button', { name: copy.loadErrorRetry })
		);
		const centre = await view.findByRole('radio', {
			name: 'Existing centre'
		});
		centre.scrollIntoView({ block: 'center' });
		await expect(view.queryByText(copy.loadError)).toBeNull();
	}
};

/** "Beratung anfragen" slid the centre's consent up; the request waits for it. */
export const ConsentStep: Story = {
	play: async ({ args }) => {
		const view = within(document.body);
		const catalogue = catalogues[args.locale];
		await view.findByRole('radio', { name: 'Existing centre' });
		const request = view.getByRole('button', {
			name: catalogue.profile.data.register.button.label
		});
		await waitFor(() => expect(request).toBeEnabled());
		await userEvent.click(request);
		const consent = await view.findByRole('checkbox', {
			name: /Existing centre/
		});
		await expect(consent).not.toBeChecked();
		await waitFor(() => expect(request).toBeDisabled());
		await expect(
			view.getByText(catalogue.furtherCounselling.request.sameTopicInfo)
		).toBeVisible();
		await expect(submittedRequests).toEqual([]);
	}
};

export const Restricted: Story = { play: openFailure };

export const VerificationUnavailable: Story = {
	args: { failureStatus: 502, locale: 'en' },
	play: openFailure
};

export const RestrictedFrench: Story = {
	args: { locale: 'fr' },
	play: openFailure
};

/**
 * #1646: a refusal without a DPA reason names its cause instead of the
 * generic "Es ist ein Fehler aufgetreten".
 */
const plainFailureHeadline = (
	locale: ReviewArgs['locale'],
	status: ReviewArgs['failureStatus']
) => {
	const overlay = catalogues[locale].profile.data.registerError.overlay;
	if (status === 400) return overlay.badRequest;
	if (status === 403) return overlay.forbidden;
	return overlay.unavailable;
};

const openPlainFailure: Story['play'] = async ({ args }) => {
	await submitRequest(args.locale);
	const headline = await within(document.body).findByText(
		plainFailureHeadline(args.locale, args.failureStatus)
	);
	// The overlay fades in.
	await waitFor(() => expect(headline).toBeVisible());
};

export const RefusedBadRequest: Story = {
	args: { failureStatus: 400, plainFailure: true },
	play: openPlainFailure
};

export const RefusedForbidden: Story = {
	args: { failureStatus: 403, plainFailure: true },
	play: openPlainFailure
};

export const RefusedServerError: Story = {
	args: { failureStatus: 500, plainFailure: true },
	play: openPlainFailure
};
