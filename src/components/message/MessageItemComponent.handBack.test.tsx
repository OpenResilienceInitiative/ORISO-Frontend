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
				username: 'Jacqueline',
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
			screen.getByText(
				'caseHandover.systemMessage.handBackBody|Jacqueline'
			)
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

	// Review on #2963: the card's name is not trusted blindly; a login or a
	// Matrix ID never reaches the advice seeker's text.
	it('words a hand-back neutrally when the card carries a login', () => {
		renderNotice({
			raw: card({
				handBack: true,
				username: 'jacqueline.bouvier_at_trail.ist'
			}),
			senderId: MOCK_CONSULTANT_MATRIX_ID,
			viewer: 'asker'
		});
		expect(
			screen.getByText('caseHandover.systemMessage.handBackBodyNoName')
		).toBeTruthy();
		expect(document.body.textContent).not.toContain('_at_');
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
	});
});
