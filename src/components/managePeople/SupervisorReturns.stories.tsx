import * as React from 'react';
import { SupervisorReturns } from './SupervisorReturns';
const meta = {
	title: 'Sessions/Supervisor returns',
	component: SupervisorReturns
};
export const Pending = {
	render: () => (
		<SupervisorReturns
			load={async () => [
				{ id: 1, sessionId: 187, standInName: 'Patty Bouvier' },
				{ id: 2, sessionId: 201, standInName: 'Selma Bouvier' }
			]}
			answer={async () => {}}
		/>
	)
};
export const WithoutStandInName = {
	render: () => (
		<SupervisorReturns
			load={async () => [{ id: 1, sessionId: 187, standInName: null }]}
			answer={async () => {}}
		/>
	)
};
export default meta;
