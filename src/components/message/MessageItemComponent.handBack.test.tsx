// @vitest-environment oriso-jsdom
import * as React from 'react';
import { cleanup, render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, describe, expect, it, vi } from 'vite-plus/test';
import {
	ActiveSessionContext,
	AUTHORITIES,
	E2EEContext,
	ServerSettingsContext,
	TenantContext,
	UserDataContext
} from '../../globalState';
import { MessageItemComponent } from './MessageItemComponent';
import {
	MOCK_ASKER_MATRIX_ID,
	MOCK_CONSULTANT_MATRIX_ID,
	mockActiveSession1on1,
	mockE2EEContext,
	mockE2eeParams,
	mockMessageItemComponentProps,
	mockServerSettingsContext,
	mockUserData
} from './MessageItemComponent.mocks';

vi.mock('react-i18next', () => ({
	useTranslation: () => ({
		t: (key: string, options?: Record<string, unknown>) =>
			options?.advisor ? `${key}|${options.advisor}` : key,
		i18n: { language: 'de' }
	})
}));
vi.mock('lottie-react', () => ({ default: () => null }));
vi.mock('lottie-web', () => ({ default: {} }));

const renderNotice = ({
	raw,
	senderId,
	viewer,
	consultantMatrixUserId = MOCK_CONSULTANT_MATRIX_ID
}: {
	raw: string;
	senderId: string;
	viewer: 'asker' | 'consultant';
	consultantMatrixUserId?: string;
}) =>
	render(
		<MemoryRouter>
			<TenantContext.Provider
				value={{
					tenant: { id: 1, settings: {} } as any,
					setTenant: () => {}
				}}
			>
				<ServerSettingsContext.Provider
					value={mockServerSettingsContext() as any}
				>
					<E2EEContext.Provider value={mockE2EEContext() as any}>
						<UserDataContext.Provider
							value={
								{
									userData: mockUserData(
										viewer === 'asker'
											? {
													userId: MOCK_ASKER_MATRIX_ID,
													grantedAuthorities: [
														AUTHORITIES.ASKER_DEFAULT
													]
												}
											: {}
									),
									setUserData: () => {},
									reloadUserData: async () => null as any
								} as any
							}
						>
							<ActiveSessionContext.Provider
								value={
									{
										activeSession: {
											...mockActiveSession1on1(),
											item: {
												...mockActiveSession1on1().item,
												conversationType:
													'AGENCY_COUNSELLING',
												consultantMatrixUserId
											}
										},
										reloadActiveSession: () => {},
										readActiveSession: () => {}
									} as any
								}
							>
								<MessageItemComponent
									{...mockMessageItemComponentProps({
										message: raw,
										userId: senderId,
										messageTime: '1',
										t: null
									})}
									handleDecryptionErrors={() => {}}
									handleDecryptionSuccess={() => {}}
									e2eeParams={mockE2eeParams() as any}
								/>
							</ActiveSessionContext.Provider>
						</UserDataContext.Provider>
					</E2EEContext.Provider>
				</ServerSettingsContext.Provider>
			</TenantContext.Provider>
		</MemoryRouter>
	);

afterEach(cleanup);

const card = (payload: Record<string, unknown>) =>
	`[SYSTEM_NOTIFICATION]${JSON.stringify({
		type: 'CASE_HANDOVER_GRANTED',
		...payload
	})}`;

/*
 * ORISO-Frontend#2934, product owner 11 Dec: when the case goes back to a
 * counsellor who had it before, the advice seeker reads their own hand-back
 * card ("Ihre Beratungsperson {Name} ist wieder für Sie da."), never the
 * "new counsellor took over" card or the absence text of the offer reason.
 */
describe('MessageItemComponent — case hand-back card (#2934)', () => {
	it('words a hand-back as the counsellor being back, with their name', () => {
		renderNotice({
			raw: card({
				handBack: true,
				username: 'Karina P',
				description:
					'Ihre bisherige Beratungsperson ist vorübergehend abwesend.',
				handover: {
					requestId: 42,
					clientConsent: 'NONE',
					accessType: 'TAKEOVER'
				}
			}),
			senderId: MOCK_CONSULTANT_MATRIX_ID,
			viewer: 'asker'
		});
		expect(
			screen.getAllByText('caseHandover.systemMessage.handBackTitle')
				.length
		).toBeGreaterThan(0);
		expect(
			screen.getByText('caseHandover.systemMessage.handBackBody|Karina P')
		).toBeTruthy();
		expect(document.body.textContent).not.toContain('abwesend');
		expect(document.body.textContent).not.toContain(
			'caseHandover.systemMessage.tookOverTitle'
		);
	});

	it('words a hand-back without a public name neutrally', () => {
		renderNotice({
			raw: card({ handBack: true }),
			senderId: MOCK_CONSULTANT_MATRIX_ID,
			viewer: 'asker'
		});
		expect(
			screen.getByText('caseHandover.systemMessage.handBackBodyNoName')
		).toBeTruthy();
	});

	/*
	 * Follow-up to ORISO-Frontend#2963: any room member can post this card,
	 * so its name is shown only when it is the case owner's configured
	 * display name. A login or a made-up name gets the neutral wording.
	 */
	it('drops a card name that is not the case owner display name', () => {
		renderNotice({
			raw: card({ handBack: true, username: 'beraterin1' }),
			senderId: MOCK_CONSULTANT_MATRIX_ID,
			viewer: 'asker'
		});
		expect(
			screen.getByText('caseHandover.systemMessage.handBackBodyNoName')
		).toBeTruthy();
		expect(document.body.textContent).not.toContain('beraterin1');
	});

	it('keeps the takeover card for a counsellor who is new to the case', () => {
		renderNotice({
			raw: card({ username: 'Mona' }),
			senderId: MOCK_CONSULTANT_MATRIX_ID,
			viewer: 'asker'
		});
		expect(
			screen.getAllByText('caseHandover.systemMessage.tookOverTitle')
				.length
		).toBeGreaterThan(0);
		expect(
			screen.queryByText('caseHandover.systemMessage.handBackTitle')
		).toBeNull();
		// "Mona" is not the case owner's display name ("Karina P").
		expect(document.body.textContent).not.toContain('Mona');
		expect(
			screen.getByText(
				'caseHandover.systemMessage.tookOverBody|consultant.assignedLabel'
			)
		).toBeTruthy();
	});

	it('names the new counsellor on the takeover card by display name', () => {
		renderNotice({
			raw: card({ username: 'Karina P' }),
			senderId: MOCK_CONSULTANT_MATRIX_ID,
			viewer: 'asker'
		});
		expect(
			screen.getByText('caseHandover.systemMessage.tookOverBody|Karina P')
		).toBeTruthy();
	});
});

/*
 * ORISO-Frontend#2934 (Frank, 11 Dec): cards stored before the fix still name
 * the counsellor by login. The stored message stays; the advice seeker reads
 * the neutral label (or the display name) in its place. Counsellors still see
 * the stored text.
 */
describe('MessageItemComponent — old handover cards with a login (#2934)', () => {
	const legacy = card({
		username: 'mona.simpson_at_trail.ist',
		description:
			'Ihre bisherige Beratungsperson ist vorübergehend abwesend. mona.simpson_at_trail.ist übernimmt in dieser Zeit Ihre Beratung.',
		handover: {
			requestId: 7,
			clientConsent: 'NONE',
			accessType: 'TAKEOVER'
		}
	});

	it('shows the advice seeker no login in the card body', () => {
		const { container } = renderNotice({
			raw: legacy,
			senderId: MOCK_CONSULTANT_MATRIX_ID,
			viewer: 'asker'
		});
		expect(container.textContent).not.toMatch(/mona\.simpson|_at_/i);
		expect(container.textContent).toContain(
			'Eine andere Beratungsperson übernimmt in dieser Zeit Ihre Beratung.'
		);
	});

	it('words a hand-back stored with a login without any name', () => {
		const { container } = renderNotice({
			raw: card({
				handBack: true,
				username: 'mona.simpson_at_trail.ist',
				handover: {
					requestId: 8,
					clientConsent: 'NONE',
					accessType: 'TAKEOVER'
				}
			}),
			senderId: MOCK_CONSULTANT_MATRIX_ID,
			viewer: 'asker'
		});
		expect(container.textContent).toContain(
			'caseHandover.systemMessage.handBackBodyNoName'
		);
		expect(container.textContent).not.toMatch(/mona|_at_|eine andere/i);
	});

	it('words a takeover stored with a login and no text with the neutral label', () => {
		const { container } = renderNotice({
			raw: card({
				username: 'mona.simpson_at_trail.ist',
				handover: {
					requestId: 9,
					clientConsent: 'NONE',
					accessType: 'TAKEOVER'
				}
			}),
			senderId: MOCK_CONSULTANT_MATRIX_ID,
			viewer: 'asker'
		});
		expect(container.textContent).toContain(
			'caseHandover.systemMessage.tookOverBody|consultant.assignedLabel'
		);
		expect(container.textContent).not.toMatch(/mona|_at_/i);
	});

	it("words a hand-back stored with the counsellor's plain login without a name", () => {
		const { container } = renderNotice({
			raw: card({
				handBack: true,
				// The session counsellor's login is karina.p@oriso.invalid.
				username: 'karina.p',
				handover: {
					requestId: 10,
					clientConsent: 'NONE',
					accessType: 'TAKEOVER'
				}
			}),
			senderId: MOCK_CONSULTANT_MATRIX_ID,
			viewer: 'asker'
		});
		expect(container.textContent).toContain(
			'caseHandover.systemMessage.handBackBodyNoName'
		);
	});

	it('leaves the stored text for a counsellor', () => {
		const { container } = renderNotice({
			raw: legacy,
			senderId: MOCK_CONSULTANT_MATRIX_ID,
			viewer: 'consultant'
		});
		expect(container.textContent).toContain(
			'mona.simpson_at_trail.ist übernimmt'
		);
	});
});
