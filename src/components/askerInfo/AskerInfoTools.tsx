import * as React from 'react';
import { useContext, useEffect, useState } from 'react';
import { apiGetUserDataBySessionId } from '../../api/apiGetUserDataBySessionId';
import { ActiveSessionContext } from '../../globalState';
import { AskerInfoToolsOptions } from './AskerInfoToolsOptions';

export const AskerInfoTools = () => {
	const { activeSession } = useContext(ActiveSessionContext);
	const [askerId, setAskerId] = useState<string>();

	useEffect(() => {
		apiGetUserDataBySessionId(activeSession.item.id).then((resp) => {
			setAskerId(resp.askerId);
		});
	}, [activeSession?.item?.id, setAskerId]); // eslint-disable-line react-hooks/exhaustive-deps

	return <AskerInfoToolsOptions askerId={askerId} />;
};
