import * as React from 'react';
import { useContext } from 'react';
import { handleNumericTranslation } from '../../utils/translate';
import { getContact, ActiveSessionContext, useTopic } from '../../globalState';
import {
	convertUserDataObjectToArray,
	getUserDataTranslateBase
} from '../profile/profileHelpers';
import { Text } from '../text/Text';
import { useTranslation } from 'react-i18next';
import { TopicSessionInterface } from '../../globalState/interfaces';

export const AskerInfoData = () => {
	const { t: translate, i18n } = useTranslation([
		'common',
		'consultingTypes'
	]);
	const { activeSession } = useContext(ActiveSessionContext);
	/* A value stored as a code (an age range, a state) has a label; an age in
	   years from a check-in (ADR-040) has none and shows as it is. */
	const valueLabel = (type: string, value: number) => {
		const key = handleNumericTranslation(
			getUserDataTranslateBase(activeSession.item.consultingType),
			type,
			value
		);
		return i18n.exists(key, { ns: ['common', 'consultingTypes'] })
			? translate(key)
			: String(value);
	};

	const topic = useTopic(
		(activeSession.item.topic as TopicSessionInterface).id
	);

	const userSessionData = getContact(activeSession).sessionData;
	const preparedUserSessionData =
		convertUserDataObjectToArray(userSessionData);

	return (
		<>
			<Text text={translate('userProfile.data.title')} type="divider" />
			<div className="askerInfo__data__item">
				<p className="askerInfo__data__label">
					{translate('userProfile.data.resort')}
				</p>
				<p className="askerInfo__data__content">{topic?.name || ''}</p>
			</div>
			{/^[0-9]{5}$/.test(String(activeSession.item.postcode ?? '')) &&
				String(activeSession.item.postcode) !== '00000' && (
					<div className="askerInfo__data__item">
						<p className="askerInfo__data__label">
							{translate('userProfile.data.postcode')}
						</p>
						<p className="askerInfo__data__content">
							{activeSession.item.postcode}
						</p>
					</div>
				)}
			{preparedUserSessionData.map((item, index) =>
				item.type === 'age' && item.value === 'null' ? null : (
					<div className="askerInfo__data__item" key={index}>
						<p className="askerInfo__data__label">
							{translate('userProfile.data.' + item.type)}
						</p>
						<p
							className={
								item.value
									? `askerInfo__data__content`
									: `askerInfo__data__content askerInfo__data__content--empty`
							}
						>
							{item.value
								? valueLabel(item.type, item.value)
								: translate('profile.noContent')}
						</p>
					</div>
				)
			)}
		</>
	);
};
