import React, {
	createContext,
	PropsWithChildren,
	useCallback,
	useMemo
} from 'react';
import {
	AgencyDataInterface,
	ConsultantDataInterface,
	ConsultingTypeInterface,
	TopicsDataInterface
} from '../interfaces';
import useUrlParamsLoader from '../../utils/useUrlParamsLoader';
import { useAppConfig } from '../../hooks/useAppConfig';

export const UrlParamsContext = createContext<{
	agency: AgencyDataInterface | null;
	/** The link's centre, when it is blocked for new counselling (#3068). */
	legallyBlockedAgency?: AgencyDataInterface | null;
	consultingType: ConsultingTypeInterface | null;
	consultant: ConsultantDataInterface | null;
	topic: TopicsDataInterface | null;
	loaded: boolean;
	slugFallback: string;
	zipcode: string;
}>({
	agency: null,
	legallyBlockedAgency: null,
	consultingType: null,
	consultant: null,
	topic: null,
	loaded: false,
	slugFallback: undefined,
	zipcode: undefined
});

export const UrlParamsProvider = ({ children }: PropsWithChildren<{}>) => {
	const settings = useAppConfig();
	const handleBadRequest = useCallback(
		() => (document.location.href = settings.urls.toRegistration),
		[settings.urls.toRegistration]
	);
	const {
		agency,
		legallyBlockedAgency,
		consultingType,
		consultant,
		topic,
		loaded,
		slugFallback,
		zipcode
	} = useUrlParamsLoader(handleBadRequest);

	const context = useMemo(
		() => ({
			agency,
			legallyBlockedAgency,
			consultingType,
			consultant,
			topic,
			loaded,
			slugFallback,
			zipcode
		}),
		[
			agency,
			legallyBlockedAgency,
			consultingType,
			consultant,
			topic,
			loaded,
			slugFallback,
			zipcode
		]
	);

	return (
		<UrlParamsContext.Provider value={context}>
			{children}
		</UrlParamsContext.Provider>
	);
};
