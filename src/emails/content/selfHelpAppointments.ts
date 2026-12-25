import { EmailFooterContent } from '../kit/emailMolecules';
import { EmailContent } from '../kit/emailTemplate';
import { EmailId, EmailLocale } from './emailCatalogue';

type Occasion = 'bestaetigt' | 'verschoben' | 'abgesagt' | 'erinnerung';
type Role = 'teilnahme' | 'beratung';
type SelfHelpId = Extract<EmailId, `selbsthilfe-termin-${Occasion}-${Role}`>;

interface OccasionCopy {
	subject: string;
	preheader: string;
	headline: string;
	paragraph: string;
}

interface LocaleCopy {
	occasions: Record<Occasion, OccasionCopy>;
	role: Record<Role, string>;
	open: string;
}

// ORISO-UserService#1874: e-mail is not end-to-end encrypted and is stored by
// providers outside ORISO, so these mails name no date, time or kind of
// appointment — not in the subject, the preheader or the body. The person
// signs in to see them.
// German formal is the authored source. Other languages follow the catalogue's
// provenance/review status; these copies do not assert human review.
const copy: Record<EmailLocale, LocaleCopy> = {
	'de-sie': {
		occasions: {
			bestaetigt: {
				subject: 'Ihr Termin wurde bestätigt',
				preheader: 'Datum und Uhrzeit sehen Sie nach der Anmeldung.',
				headline: 'Ihr Termin steht fest',
				paragraph: 'Ein Termin wurde für Sie eingetragen.'
			},
			verschoben: {
				subject: 'Ihr Termin wurde verschoben',
				preheader: 'Die neue Zeit sehen Sie nach der Anmeldung.',
				headline: 'Ihr Termin hat sich geändert',
				paragraph:
					'Der Termin hat ein neues Datum oder eine neue Uhrzeit.'
			},
			abgesagt: {
				subject: 'Ihr Termin wurde abgesagt',
				preheader: 'Einzelheiten sehen Sie nach der Anmeldung.',
				headline: 'Ihr Termin entfällt',
				paragraph: 'Der geplante Termin findet nicht statt.'
			},
			erinnerung: {
				subject: 'Erinnerung an Ihren Termin',
				preheader: 'Datum und Uhrzeit sehen Sie nach der Anmeldung.',
				headline: 'Ihr Termin steht bevor',
				paragraph:
					'Dies ist eine Erinnerung an Ihren bevorstehenden Termin.'
			}
		},
		role: {
			teilnahme:
				'Sie nehmen an diesem Termin teil. Weitere Informationen sehen Sie nach der Anmeldung.',
			beratung:
				'Sie begleiten diesen Termin als Fachkraft. Weitere Informationen sehen Sie nach der Anmeldung.'
		},
		open: 'Termin ansehen'
	},
	'de-du': {
		occasions: {
			bestaetigt: {
				subject: 'Dein Termin wurde bestätigt',
				preheader: 'Datum und Uhrzeit siehst du nach der Anmeldung.',
				headline: 'Dein Termin steht fest',
				paragraph: 'Ein Termin wurde für dich eingetragen.'
			},
			verschoben: {
				subject: 'Dein Termin wurde verschoben',
				preheader: 'Die neue Zeit siehst du nach der Anmeldung.',
				headline: 'Dein Termin hat sich geändert',
				paragraph:
					'Der Termin hat ein neues Datum oder eine neue Uhrzeit.'
			},
			abgesagt: {
				subject: 'Dein Termin wurde abgesagt',
				preheader: 'Mehr siehst du nach der Anmeldung.',
				headline: 'Dein Termin entfällt',
				paragraph: 'Der geplante Termin findet nicht statt.'
			},
			erinnerung: {
				subject: 'Erinnerung an deinen Termin',
				preheader: 'Datum und Uhrzeit siehst du nach der Anmeldung.',
				headline: 'Dein Termin steht bevor',
				paragraph:
					'Dies ist eine Erinnerung an deinen bevorstehenden Termin.'
			}
		},
		role: {
			teilnahme:
				'Du nimmst an diesem Termin teil. Mehr siehst du nach der Anmeldung.',
			beratung:
				'Du begleitest diesen Termin als Fachkraft. Mehr siehst du nach der Anmeldung.'
		},
		open: 'Termin ansehen'
	},
	'en': {
		occasions: {
			bestaetigt: {
				subject: 'Your appointment is confirmed',
				preheader: 'Sign in to see the date and time.',
				headline: 'Your appointment is confirmed',
				paragraph: 'An appointment has been scheduled for you.'
			},
			verschoben: {
				subject: 'Your appointment has changed',
				preheader: 'Sign in to see the new time.',
				headline: 'Your appointment has changed',
				paragraph: 'The appointment has a new date or time.'
			},
			abgesagt: {
				subject: 'Your appointment was cancelled',
				preheader: 'Sign in for details.',
				headline: 'Your appointment was cancelled',
				paragraph: 'The planned appointment will not take place.'
			},
			erinnerung: {
				subject: 'Appointment reminder',
				preheader: 'Sign in to see the date and time.',
				headline: 'Your appointment is coming up',
				paragraph: 'This is a reminder about your upcoming appointment.'
			}
		},
		role: {
			teilnahme:
				'You are attending this appointment. Sign in to see more information.',
			beratung:
				'You are supporting this appointment as a counselor. Sign in to see more information.'
		},
		open: 'View appointment'
	},
	'fr': {
		occasions: {
			bestaetigt: {
				subject: 'Votre rendez-vous est confirmé',
				preheader: 'Connectez-vous pour voir la date et l’heure.',
				headline: 'Votre rendez-vous est confirmé',
				paragraph: 'Un rendez-vous a été fixé pour vous.'
			},
			verschoben: {
				subject: 'Votre rendez-vous a été déplacé',
				preheader: 'Connectez-vous pour voir le nouvel horaire.',
				headline: 'Votre rendez-vous a changé',
				paragraph:
					'Le rendez-vous a une nouvelle date ou un nouvel horaire.'
			},
			abgesagt: {
				subject: 'Votre rendez-vous a été annulé',
				preheader: 'Connectez-vous pour plus de détails.',
				headline: 'Votre rendez-vous est annulé',
				paragraph: 'Le rendez-vous prévu n’aura pas lieu.'
			},
			erinnerung: {
				subject: 'Rappel de votre rendez-vous',
				preheader: 'Connectez-vous pour voir la date et l’heure.',
				headline: 'Votre rendez-vous approche',
				paragraph: 'Voici un rappel de votre prochain rendez-vous.'
			}
		},
		role: {
			teilnahme:
				'Vous participez à ce rendez-vous. Connectez-vous pour en savoir plus.',
			beratung:
				'Vous accompagnez ce rendez-vous en tant que professionnel. Connectez-vous pour en savoir plus.'
		},
		open: 'Voir le rendez-vous'
	},
	'ru': {
		occasions: {
			bestaetigt: {
				subject: 'Ваша встреча подтверждена',
				preheader: 'Войдите, чтобы увидеть дату и время.',
				headline: 'Встреча подтверждена',
				paragraph: 'Для Вас назначена встреча.'
			},
			verschoben: {
				subject: 'Время вашей встречи изменилось',
				preheader: 'Войдите, чтобы увидеть новое время.',
				headline: 'Встреча перенесена',
				paragraph: 'У встречи новая дата или новое время.'
			},
			abgesagt: {
				subject: 'Ваша встреча отменена',
				preheader: 'Подробности доступны после входа.',
				headline: 'Встреча отменена',
				paragraph: 'Запланированная встреча не состоится.'
			},
			erinnerung: {
				subject: 'Напоминание о встрече',
				preheader: 'Войдите, чтобы увидеть дату и время.',
				headline: 'Встреча скоро состоится',
				paragraph: 'Это напоминание о предстоящей встрече.'
			}
		},
		role: {
			teilnahme:
				'Вы участвуете в этой встрече. Войдите в систему, чтобы узнать больше.',
			beratung:
				'Вы сопровождаете эту встречу как специалист. Войдите в систему, чтобы узнать больше.'
		},
		open: 'Посмотреть встречу'
	},
	'ti': {
		occasions: {
			bestaetigt: {
				subject: 'ቆጸራኹም ተረጋጊጹ',
				preheader: 'ዕለትን ሰዓትን ድሕሪ ምእታው ክትርእዩ ኢኹም።',
				headline: 'ቆጸራኹም ተረጋጊጹ',
				paragraph: 'ንዓኹም ቆጸራ ተመዲቡ ኣሎ።'
			},
			verschoben: {
				subject: 'ቆጸራኹም ተቐይሩ',
				preheader: 'ሓድሽ ግዜ ድሕሪ ምእታው ክትርእዩ ኢኹም።',
				headline: 'ቆጸራኹም ተቐይሩ',
				paragraph: 'እቲ ቆጸራ ሓድሽ ዕለት ወይ ሰዓት ኣለዎ።'
			},
			abgesagt: {
				subject: 'ቆጸራኹም ተሰሪዙ',
				preheader: 'ዝርዝር ድሕሪ ምእታው ክትርእዩ ኢኹም።',
				headline: 'ቆጸራኹም ተሰሪዙ',
				paragraph: 'እቲ ተመዲቡ ዝነበረ ቆጸራ ኣይካየድን እዩ።'
			},
			erinnerung: {
				subject: 'መዘኻኸሪ ቆጸራ',
				preheader: 'ዕለትን ሰዓትን ድሕሪ ምእታው ክትርእዩ ኢኹም።',
				headline: 'ቆጸራኹም ቀሪቡ ኣሎ',
				paragraph: 'እዚ ናይ ዝመጽእ ቆጸራኹም መዘኻኸሪ እዩ።'
			}
		},
		role: {
			teilnahme: 'ኣብዚ ቆጸራ ትሳተፉ ኢኹም። ተወሳኺ ሓበሬታ ንምርኣይ እተዉ።',
			beratung: 'ነዚ ቆጸራ ከም ኣማኻሪ ትድግፉ ኢኹም። ተወሳኺ ሓበሬታ ንምርኣይ እተዉ።'
		},
		open: 'ቆጸራ ርኣዩ'
	},
	'tr': {
		occasions: {
			bestaetigt: {
				subject: 'Randevunuz onaylandı',
				preheader: 'Tarih ve saati görmek için giriş yapın.',
				headline: 'Randevunuz onaylandı',
				paragraph: 'Sizin için bir randevu planlandı.'
			},
			verschoben: {
				subject: 'Randevunuz değiştirildi',
				preheader: 'Yeni zamanı görmek için giriş yapın.',
				headline: 'Randevunuz değişti',
				paragraph: 'Randevunun tarihi veya saati değişti.'
			},
			abgesagt: {
				subject: 'Randevunuz iptal edildi',
				preheader: 'Ayrıntılar için giriş yapın.',
				headline: 'Randevunuz iptal edildi',
				paragraph: 'Planlanan randevu yapılmayacak.'
			},
			erinnerung: {
				subject: 'Randevu hatırlatması',
				preheader: 'Tarih ve saati görmek için giriş yapın.',
				headline: 'Randevunuz yaklaşıyor',
				paragraph: 'Bu, yaklaşan randevunuz için bir hatırlatmadır.'
			}
		},
		role: {
			teilnahme:
				'Bu randevuya katılıyorsunuz. Daha fazla bilgi için giriş yapın.',
			beratung:
				'Bu randevuya danışman olarak destek veriyorsunuz. Daha fazla bilgi için giriş yapın.'
		},
		open: 'Randevuyu görüntüle'
	}
};

export const selfHelpAppointmentContent = (
	locale: EmailLocale,
	footer: EmailFooterContent,
	participantAssurance: string,
	counselorAssurance: string
): Record<SelfHelpId, EmailContent> => {
	const wording = copy[locale];
	const result = {} as Record<SelfHelpId, EmailContent>;
	for (const occasion of [
		'bestaetigt',
		'verschoben',
		'abgesagt',
		'erinnerung'
	] as const) {
		for (const role of ['teilnahme', 'beratung'] as const) {
			const id: SelfHelpId = `selbsthilfe-termin-${occasion}-${role}`;
			const event = wording.occasions[occasion];
			result[id] = {
				subject: event.subject,
				preheader: event.preheader,
				headline: event.headline,
				paragraphs: [event.paragraph, wording.role[role]],
				cta: { label: wording.open, href: '{{appointmentUrl}}' },
				assurance:
					role === 'teilnahme'
						? participantAssurance
						: counselorAssurance,
				footer
			};
		}
	}
	return result;
};
