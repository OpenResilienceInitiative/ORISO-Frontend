/**
 * Turkish. Machine-translated from `de-sie`, not yet read by a native speaker.
 *
 * See `translationManifest.json` for what this was translated from and
 * `translationReview.json` for which strings still need a human. Until the
 * strings marked in `emailProtectedPaths` are signed off, this locale is
 * `pending-human-review` and its review status remains visible in the catalogue.
 *
 * Terminology, decided once so the 22 occasions agree with each other:
 *   Beratung            → danışmanlık (the relationship), görüşme (the session)
 *   Beratungsstelle     → danışma merkezi
 *   Fachkraft           → uzman
 *   Träger              → kurum
 *   ratsuchende Person  → danışan
 *   Fachaustausch       → uzmanlar arası paylaşım
 *   AVV                 → veri işleme sözleşmesi
 *
 * The address form is the formal `siz` throughout — Turkish has a T–V
 * distinction, but whether a second, informal tone is needed is deliberately
 * out of scope (ORISO-Frontend#1065, scope note).
 */

import { EmailContent } from '../kit/emailTemplate';
import { EmailId } from './emailCatalogue';
import { selfHelpAppointmentContent } from './selfHelpAppointments';

/** Lead-in for a URL spelled out under a button, for mail clients that break the button. */
const copyLinkHint = 'Düğme çalışmazsa bu bağlantıyı tarayıcınıza kopyalayın:';

const footer = {
	offeredBy:
		'{{platformName}}, {{orgName}} tarafından sunulan bir hizmettir.',
	links: [
		{ label: 'Ayarlar', href: '{{settingsUrl}}' },
		{ label: 'Veri koruma', href: '{{privacyUrl}}' },
		{ label: 'Künye', href: '{{imprintUrl}}' },
		{ label: 'Bildirimlerden çık', href: '{{unsubscribeUrl}}' }
	],
	automatedNote:
		'Bu e-posta otomatik olarak gönderilmiştir. Lütfen yanıtlamayınız.'
};

const assurance =
	'Mesajlarınız uçtan uca şifrelenmiştir. Sizden ve danışmanlığınızdan başka kimse onları okuyamaz – biz de okuyamayız.';

/** See `de-sie` — no unsubscribe link, because nothing switches these off. */
const securityFooter = {
	offeredBy:
		'{{platformName}}, {{orgName}} tarafından sunulan bir hizmettir.',
	links: [
		{ label: 'Veri koruma', href: '{{privacyUrl}}' },
		{ label: 'Künye', href: '{{imprintUrl}}' }
	],
	automatedNote:
		'Bu e-posta oturum açma sürecinin bir parçasıdır ve iptal edilemez. Lütfen yanıtlamayınız.'
};

const legalFooter = {
	...securityFooter,
	automatedNote:
		'Bu e-posta sözleşme ilişkisinin bir parçasıdır ve iptal edilemez. Lütfen yanıtlamayınız.'
};

const staffAssurance =
	'Danışmanlık içerikleri hiçbir zaman e-postada yer almaz. Onları yalnızca oturum açtıktan sonra şifreli olarak görürsünüz.';

const securityAssurance =
	'Şifrenizi hiçbir zaman e-postayla sormayız. Bu bağlantıyı kimseyle paylaşmayın.';

/**
 * Data-protection notice for invitees (US#1029), Art. 14 GDPR / § 16 KDG.
 * PROVISIONAL, pending legal review (Daniel): Frank chose to ship this draft
 * on 10 Dec 2026. This constant is the one place to swap the wording for
 * this language; translated from the German source; pending human language review.
 */
const inviteDataNotice = {
	heading: 'Veri koruma bilgilendirmesi (Art. 14 GDPR / § 16 KDG)',
	text: '{{dataControllerName}}, {{offeringName}} üzerinde bir hesap alabilmeniz için adınızı ve iş e-posta adresinizi bize iletti. Bu işlemeden {{dataControllerName}} sorumludur. Bu verileri yalnızca size bu daveti göndermek ve hesabınızı oluşturmak için kullanırız. Daveti kabul etmezseniz davet verileri, sürenin dolmasından 90 gün sonra silinir. Erişim, düzeltme, silme, işlemenin kısıtlanması ve itiraz haklarına ve yetkili veri koruma denetim makamına şikâyette bulunma hakkına sahipsiniz.',
	link: {
		href: '{{privacyUrl}}',
		label: 'Gizlilik politikasında daha fazla bilgi'
	}
};

/**
 * The same notice for `konto-einrichten`, the setup link for an account an
 * administrator already created: the account stays, so this variant promises
 * no deletion date and points to the privacy policy instead. Also PROVISIONAL,
 * pending legal review (Daniel).
 */
const accountSetupDataNotice = {
	...inviteDataNotice,
	text: '{{dataControllerName}}, {{offeringName}} üzerinde bir hesap alabilmeniz için adınızı ve iş e-posta adresinizi bize iletti. Bu işlemeden {{dataControllerName}} sorumludur. Bu verileri size bu e-postayı göndermek ve hesabınızı sağlamak için kullanırız. Ne kadar süre saklandıkları gizlilik politikasında belirtilmiştir. Erişim, düzeltme, silme, işlemenin kısıtlanması ve itiraz haklarına ve yetkili veri koruma denetim makamına şikâyette bulunma hakkına sahipsiniz.'
};

const codeAssurance =
	'Şifrenizi hiçbir zaman e-postayla sormayız. Bu kodu kimseyle paylaşmayın.';

const accountAssurance =
	'Şifrenizi hiçbir zaman e-postayla sormayız. Erişiminizdeki değişiklikleri size her zaman bildiririz.';

const legalAssurance =
	'Bu e-posta, {{orgName}} ile {{tenantNameDative}} arasındaki sözleşme ilişkisine aittir.';

export const tr: Record<EmailId, EmailContent> = {
	...selfHelpAppointmentContent('tr', footer, assurance, staffAssurance),
	'neue-nachricht': {
		subject: 'Yeni bir mesajınız var',
		preheader: 'Danışmanlığınızda sizin için yeni bir mesaj hazır.',
		headline: 'Yeni bir mesajınız var',
		paragraphs: [
			'{{platformName}} üzerindeki danışmanlığınızda sizin için yeni bir mesaj hazır.',
			'Veri koruma nedeniyle burada ne içerik ne de isim gösteriyoruz. Mesajı oturum açtıktan sonra şifreli olarak okursunuz.'
		],
		cta: { label: 'Mesaja git', href: '{{messageUrl}}' },
		footnote:
			'Hemen yanıtlamak zorunda değilsiniz. Mesaj, ihtiyacınız olduğu sürece posta kutunuzda kalır.',
		assurance,
		footer
	},

	'neue-nachricht-beratung': {
		subject: '{{platformName}} bünyesinde yeni mesaj',
		preheader: 'Lütfen giriş yapın.',
		headline: 'Sizin için yeni bir mesaj',
		paragraphs: [
			'Yürüttüğünüz danışmanlıklardan birinde yeni bir mesaj var.',
			'Mesajı güvenli danışmanlık alanında okumak için giriş yapın.'
		],
		cta: { label: 'Mesajı aç', href: '{{messageUrl}}' },
		assurance: staffAssurance,
		footer
	},

	'willkommen': {
		subject: '{{platformName}} platformuna hoş geldiniz',
		preheader: 'Anonim erişiminiz hazır – bundan sonrası şöyle.',
		headline: 'Erişiminiz hazır',
		paragraphs: [
			'{{platformName}} platformuna anonim olarak kaydoldunuz. Aramızda olmanıza sevindik.',
			'Lütfen kullanıcı adınızı iyi saklayın. Veri koruma nedeniyle onu geri getiremeyiz.'
		],
		panel: [{ label: 'Kullanıcı adı', value: '{{username}}' }],
		cta: { label: 'Danışmanlığa giriş yap', href: '{{loginUrl}}' },
		footnote: 'Danışmanınız 2 iş günü içinde yanıt verir.',
		assurance,
		footer
	},

	'passwort-zuruecksetzen': {
		subject: 'Yeni şifre belirleyin',
		preheader: 'Bağlantı {{expiryHours}} saat geçerlidir.',
		headline: 'Yeni şifre belirleyin',
		paragraphs: [
			'{{platformName}} erişiminiz için yeni bir şifre talep ettiniz.',
			'Bağlantı {{expiryHours}} saat geçerlidir ve yalnızca bir kez kullanılabilir.'
		],
		cta: { label: 'Şifreyi yeniden belirle', href: '{{resetUrl}}' },
		footnote:
			'Bunu siz talep etmediyseniz bu e-postayı dikkate almayın. Şifreniz değişmeden kalır.',
		assurance,
		footer: {
			...securityFooter,
			automatedNote:
				'Bu e-posta şifrenizi sıfırlamak içindir ve iptal edilemez. Lütfen yanıtlamayınız.'
		}
	},

	'termin': {
		subject: 'Randevunuz onaylandı',
		preheader: 'Tarih, saat ve yeri görmek için giriş yapın.',
		headline: 'Randevunuz onaylandı',
		paragraphs: [
			'Randevunuzu kaydettik. Tarih, saat ve yeri görmek için giriş yapın.'
		],
		cta: { label: 'Randevuyu görüntüle', href: '{{appointmentUrl}}' },
		footnote:
			'24 saat önce bir hatırlatma alırsınız. İptal etmek her zaman mümkündür.',
		assurance,
		footer
	},

	'beraterin-kontakt': {
		subject: 'Danışmanlığınıza nasıl ulaşırsınız',
		preheader: 'Danışmanlığınızın iletişim bilgileri bir arada.',
		headline: 'Danışmanlığınıza nasıl ulaşırsınız',
		paragraphs: [
			'Danışmanlığınızın iletişim bilgilerini istediniz. Kullanılabilir iletişim yolları aşağıdadır.'
		],
		panel: [
			{ label: 'Danışmanlık', value: '{{consultantName}}' },
			{ label: 'Doğrudan hat', value: '{{consultantPhone}}' },
			{ label: 'Görüşme saatleri', value: '{{consultantHours}}' },
			{ label: 'E-posta', value: '{{consultantEmail}}' }
		],
		cta: { label: 'Korumalı sohbete git', href: '{{messageUrl}}' },
		assurance,
		footer
	},

	'anfrage-zugewiesen': {
		subject: 'Yeni danışmanlık talebi',
		preheader: 'Yeni bir talep sizi bekliyor.',
		headline: 'Yeni bir talep sizi bekliyor',
		paragraphs: [
			'Size yeni bir danışmanlık talebi atandı. Ayrıntıları oturum açtıktan sonra danışmanlık alanında görürsünüz.'
		],
		panel: [
			{ label: 'Konu', value: '{{requestTopic}}' },
			{ label: 'Posta kodu', value: '{{requestPostcode}}' },
			{ label: 'Geliş', value: '{{requestReceivedAt}}' }
		],
		cta: { label: 'Talebi aç', href: '{{requestUrl}}' },
		footnote: 'Lütfen talebi 2 iş günü içinde kabul edin.',
		assurance,
		footer
	},

	'systemhinweis': {
		subject: '{{maintenanceDate}} tarihinde planlı bakım',
		preheader:
			'{{maintenanceStart}} – {{maintenanceEnd}} arasında erişilemez.',
		headline: 'Kısa bir bakım molası',
		paragraphs: [
			'{{maintenanceDate}} tarihinde {{platformName}}, {{maintenanceStart}} ile {{maintenanceEnd}} arasında erişilemez olacak.',
			'Sonrasında her zamanki gibi yazmaya devam edebilirsiniz.'
		],
		cta: { label: 'Durum sayfasını görüntüle', href: '{{statusUrl}}' },
		footnote: 'Daha önce yazdığınız mesajlar kaybolmaz.',
		assurance,
		footer
	},

	'neue-anfrage': {
		subject: 'Danışma merkezinizde yeni talep',
		preheader: 'Bir talep kabul edilmeyi bekliyor.',
		headline: 'Yeni bir talep geldi',
		paragraphs: [
			'Danışma merkezinize yeni bir danışmanlık talebi geldi. Henüz kimseye atanmadı.',
			'Talebi kabul eden kişi danışmanlığı üstlenir.'
		],
		panel: [
			{ label: 'Konu', value: '{{requestTopic}}' },
			{ label: 'Posta kodu', value: '{{requestPostcode}}' },
			{ label: 'Geliş', value: '{{requestReceivedAt}}' }
		],
		cta: { label: 'Talebi görüntüle', href: '{{requestUrl}}' },
		footnote: 'Lütfen talebi 2 iş günü içinde kabul edin.',
		assurance: staffAssurance,
		footer
	},

	'direkte-anfrage': {
		subject: 'Bir talep doğrudan size yönelik',
		preheader: 'Bu talep sizin için yazıldı.',
		headline: 'Bir talep doğrudan size yönelik',
		paragraphs: [
			'Bir danışan, talebini yazarken açıkça sizi seçti.',
			'Talebi üstlenemiyorsanız lütfen danışma merkezine geri verin, böylece bekleyip kalmaz.'
		],
		panel: [
			{ label: 'Konu', value: '{{requestTopic}}' },
			{ label: 'Geliş', value: '{{requestReceivedAt}}' }
		],
		cta: { label: 'Talebi aç', href: '{{requestUrl}}' },
		footnote: 'Lütfen 2 iş günü içinde yanıt verin.',
		assurance: staffAssurance,
		footer
	},

	'tagesuebersicht': {
		subject: 'Günlük özetiniz',
		preheader: 'Danışma merkezinizdeki açık talepler.',
		headline: 'Günlük özetiniz',
		paragraphs: [
			'Danışma merkezinizde kabul edilmeyi bekleyen açık talepler var.'
		],
		panel: [
			{ label: 'Açık talepler', value: '{{openRequestCount}}' },
			{ label: 'En uzun bekleme', value: '{{oldestRequestAge}}' },
			{ label: 'Durum', value: '{{digestGeneratedAt}}' }
		],
		cta: { label: 'Talepleri görüntüle', href: '{{requestUrl}}' },
		footnote:
			'Bu özet günde bir kez gelir. Ayarlardan aboneliğinizi iptal edebilirsiniz.',
		assurance: staffAssurance,
		footer
	},

	'einsicht-angefragt': {
		subject: 'Yeni bildirim',
		preheader: 'Lütfen giriş yapın.',
		headline: 'Danışmanlığınızla ilgili bir talep',
		paragraphs: [
			'Danışmanlık merkezinizdeki başka bir uzman, görüşmenize geçici erişim için onayınızı istiyor.',
			'Talebi korumalı alanda inceleyin. Mevcut danışmanınız danışmanlığınızdan sorumlu olmaya devam eder.'
		],
		cta: { label: 'Talebi incele', href: '{{requestUrl}}' },
		assurance,
		footer: { ...footer, links: securityFooter.links }
	},

	'uebergabe-angefragt': {
		subject: 'Yeni bildirim',
		preheader: 'Lütfen giriş yapın.',
		headline: 'Danışmanlığınızla ilgili bir talep',
		paragraphs: [
			'Bir danışman, danışmanlığınızdaki bir değişiklik için onayınızı istiyor.',
			'Talebi güvenli alanda incelemek için giriş yapın.'
		],
		cta: { label: 'Talebi incele', href: '{{requestUrl}}' },
		assurance,
		footer: { ...footer, links: securityFooter.links }
	},

	'uebergabe-bestaetigt': {
		subject: 'Devir onaylandı',
		preheader: 'Devir onaylandı',
		headline: 'Devir onaylandı',
		paragraphs: [
			'Artık bu danışmanlıktan siz sorumlusunuz.',
			'Dosyayı güvenli danışmanlık alanında açın.'
		],
		cta: { label: 'Dosyayı aç', href: '{{requestUrl}}' },
		assurance: staffAssurance,
		footer
	},

	'rueckmeldung': {
		subject: '{{platformName}} bünyesinde yeni mesaj',
		preheader: 'Lütfen giriş yapın.',
		headline: 'Uzmanlar arası paylaşımda yeni geri bildirim',
		paragraphs: [
			'Danışmanlıklarınızdan biriyle ilgili korumalı uzmanlar arası paylaşımda yeni bir geri bildirim var.',
			'İçeriği oturum açtıktan sonra şifreli olarak görürsünüz.'
		],
		cta: { label: 'Geri bildirimi oku', href: '{{messageUrl}}' },
		footnote: 'Uzmanlar arası paylaşım danışana görünmez.',
		assurance: staffAssurance,
		footer
	},

	'mitteilung': {
		subject: 'Yeni bir mesajınız var',
		preheader: 'Lütfen giriş yapın.',
		headline: '{{messageHeadline}}',
		paragraphs: ['{{messageBody}}'],
		cta: {
			label: '{{platformName}} platformuna git',
			href: '{{loginUrl}}'
		},
		assurance,
		footer
	},

	'mitteilung-beratung': {
		subject: '{{platformName}} bünyesinde yeni mesaj',
		preheader: 'Lütfen giriş yapın.',
		headline: '{{messageHeadline}}',
		paragraphs: ['{{messageBody}}'],
		cta: {
			label: '{{platformName}} platformuna git',
			href: '{{loginUrl}}'
		},
		assurance,
		footer
	},

	'addon-nachricht': {
		// Subject, body and the button label are an add-on's, checked and
		// filled in by UserService (contract oriso-addon/v1, notifications);
		// only the frame around them is this kit's. The URL is spelled out
		// under the button too: survey invitations must show the whole link
		// (delphi, DigiSucht Nachbefragung). Unlike the free-text invite it reaches
		// advice seekers and counsellors as an ordinary service mail: it shares
		// the new-message switch and carries the unsubscribe link.
		subject: '{{subject}}',
		preheader: '{{preheader}}',
		headline: '{{subject}}',
		paragraphs: [],
		authoredBody: { html: '{{bodyHtml}}', text: '{{bodyText}}' },
		cta: {
			label: '{{actionLabel}}',
			href: '{{actionUrl}}',
			fallbackHint: copyLinkHint
		},
		// The promise covers chat messages, not what an add-on such as a survey collects.
		withoutAssurance: true,
		footer
	},

	'konto-einrichten': {
		subject: '{{platformName}} erişiminizi ayarlayın',
		preheader: 'Kendi şifrenizi belirleyin.',
		headline: 'Hesabınız zaten oluşturuldu',
		paragraphs: [
			'{{platformName}} üzerinde sizin için bir hesap zaten oluşturuldu.',
			'Kendi şifrenizi belirlemek için bu bağlantıyı kullanın. Ardından her zamanki gibi giriş yapın; gerekli güvenlik kontrolleri uygulanmaya devam eder.'
		],
		panel: [
			{
				label: 'Bağlantının geçerlilik sonu',
				value: '{{inviteExpiresAt}}'
			}
		],
		cta: { label: 'Şifre belirle', href: '{{setupUrl}}' },
		footnote:
			'Bu kurulumu beklemiyorsanız bağlantıyı kullanmayın ve yöneticinizle iletişime geçin.',
		dataNotice: accountSetupDataNotice,
		assurance: securityAssurance,
		footer: {
			...securityFooter,
			offeredBy: securityFooter.offeredBy
				.replace('{{platformName}}', '{{offeringName}}')
				.replace('{{orgName}}', '{{operatorName}}')
		}
	},

	'anmeldelink': {
		subject: '{{platformName}} için giriş bağlantınız',
		preheader: 'Bağlantı {{expiryMinutes}} dakika geçerlidir.',
		headline: 'Giriş bağlantınız',
		paragraphs: [
			'Bu bağlantıyla şifresiz giriş yaparsınız.',
			'Bağlantı {{expiryMinutes}} dakika geçerlidir ve tam olarak bir kez çalışır.'
		],
		cta: { label: 'Şimdi giriş yap', href: '{{loginUrl}}' },
		footnote:
			'Giriş yapmak istemediyseniz bu e-postayı dikkate almayın. Bağlantı olmadan hiçbir şey olmaz.',
		assurance: securityAssurance,
		footer: securityFooter
	},

	'einmalcode': {
		subject: 'Tek kullanımlık kodunuz',
		preheader: 'Kod {{expiryMinutes}} dakika geçerlidir.',
		headline: 'Tek kullanımlık kodunuz',
		paragraphs: ['Bu kodu {{platformName}} platformuna girin.'],
		code: { label: 'Kod', value: '{{otpCode}}' },
		cta: {
			label: '{{platformName}} platformunu açın',
			href: '{{loginUrl}}'
		},
		footnote:
			'Bu kodu siz talep etmediyseniz bu e-postayı dikkate almayın.',
		assurance: codeAssurance,
		footer: {
			...securityFooter,
			automatedNote:
				'Bu e-posta bir güvenlik kodu içerir ve iptal edilemez. Lütfen yanıtlamayınız.'
		}
	},

	'einladung-traeger': {
		subject: 'Davet: {{platformName}} üzerinde {{tenantName}}',
		preheader: 'Yönetim erişiminizi kurun.',
		headline: '{{platformName}} platformuna hoş geldiniz',
		paragraphs: [
			'{{tenantName}} için {{platformName}} yönetimine erişim oluşturuldu.',
			'Bağlantı üzerinden şifrenizi belirler ve kurulumu tamamlarsınız.'
		],
		panel: [
			{ label: 'Kurum', value: '{{tenantName}}' },
			{ label: 'Bağlantı geçerlilik sonu', value: '{{inviteExpiresAt}}' }
		],
		cta: { label: 'Erişimi kur', href: '{{inviteUrl}}' },
		footnote:
			'Bu daveti beklemiyorduysanız lütfen sizi davet eden kişiyle iletişime geçin.',
		assurance: securityAssurance,
		footer: securityFooter
	},

	'einladung-fachkraft': {
		subject: '{{platformName}} üzerinde danışmanlığa davet',
		preheader: 'Uzman erişiminizi kurun.',
		headline: 'Danışmanlığa davet edildiniz',
		paragraphs: [
			'{{agencyName}}, sizi uzman olarak {{platformName}} platformuna davet etti.',
			'Bağlantı üzerinden şifrenizi belirler ve iki faktörlü girişi kurarsınız.'
		],
		panel: [
			{ label: 'Danışma merkezi', value: '{{agencyName}}' },
			{ label: 'Bağlantı geçerlilik sonu', value: '{{inviteExpiresAt}}' }
		],
		cta: { label: 'Erişimi kur', href: '{{inviteUrl}}' },
		footnote:
			'İki faktörlü giriş olmadan danışmanlıklara erişim mümkün değildir.',
		assurance: securityAssurance,
		footer: securityFooter
	},

	'avv-unterschrift': {
		subject: '{{tenantName}} için sözleşme belgeleri',
		preheader: '{{tenantName}} için sözleşme belgeleri hazır.',
		headline: 'Sözleşme belgeleri onaylanmaya hazır',
		paragraphs: [
			'{{tenantName}} için sözleşme belgeleri hazırlandı.',
			'Lütfen belgeleri inceleyin ve dijital olarak onaylayın.'
		],
		panel: [
			{ label: 'Kurum', value: '{{tenantName}}' },
			{ label: 'Hazırlanma tarihi', value: '{{dpaProvidedAt}}' },
			{ label: 'Son onay tarihi', value: '{{dpaExpiresAt}}' }
		],
		cta: {
			label: 'Sözleşmeyi aç',
			href: '{{dpaUrl}}',
			fallbackHint: copyLinkHint
		},
		footnote:
			'Sözleşme belgeleri onaylanmadan bu kurum için danışmanlık hizmeti kapalı kalır.',
		assurance: legalAssurance,
		footer: {
			...legalFooter,
			offeredBy: '{{offeringName}}, {{operatorName}} tarafından sunulur.'
		}
	},

	'einladung-freitext': {
		subject: '{{subject}}',
		preheader: '{{preheader}}',
		headline: '{{subject}}',
		paragraphs: [],
		authoredBody: { html: '{{bodyHtml}}', text: '{{bodyText}}' },
		actionSlot: '{{ctaBlock}}',
		// US#1029: UserService fills this with the notice below for an
		// invitation only; a plain notice in this frame gets nothing.
		dataNotice: inviteDataNotice,
		dataNoticeSlot: '{{dataNoticeBlock}}',
		assuranceSlot: '{{assuranceBlock}}',
		footer: {
			...securityFooter,
			offeredBy: '{{offeringName}}, {{operatorName}} tarafından sunulur.',
			automatedNote: '{{footerNote}}'
		}
	},
	'team-aenderung': {
		subject: 'Ekibinizde değişiklik',
		preheader: 'Sorumluluklarınız değişti.',
		headline: 'Ekibinizde bir şey değişti',
		paragraphs: [
			'{{teamChangeStatement}}',
			'Bunun sorumluluklarınız için ne anlama geldiğini danışmanlık alanında görürsünüz.'
		],
		panel: [
			{ label: 'İşlem', value: '{{caseReference}}' },
			{ label: 'Değişiklik tarihi', value: '{{teamChangedAt}}' }
		],
		cta: { label: 'Danışmanlık alanına git', href: '{{appUrl}}' },
		footnote:
			'Bu bildirimin gönderilip gönderilmeyeceğine kurumunuz karar verir.',
		assurance: staffAssurance,
		footer
	},

	'smtp-test': {
		subject: 'SMTP testi başarılı',
		preheader: '{{smtpHost}} üzerinden gönderim çalışıyor.',
		headline: 'SMTP testi ulaştı',
		paragraphs: [
			'Bu e-postayı okuyorsanız, kayıtlı SMTP bilgileriyle gönderim çalışıyor demektir.'
		],
		panel: [
			{ label: 'Sunucu', value: '{{smtpHost}}' },
			{ label: 'Gönderen', value: '{{smtpFrom}}' },
			{ label: 'Gönderim', value: '{{sentAt}}' }
		],
		cta: { label: 'Yönetime git', href: '{{appUrl}}' },
		footnote:
			'Bu e-posta yalnızca yönetimden talep edildiğinde gönderilir.',
		assurance: staffAssurance,
		footer
	},

	'email-geaendert': {
		wrapLongTokens: true,
		subject: 'E-posta adresiniz değiştirildi',
		preheader: 'Değişiklik şu andan itibaren geçerli.',
		headline: 'E-posta adresiniz değiştirildi',
		paragraphs: [
			'{{username}} erişimine ait e-posta adresi değiştirildi. Bildirimler bundan böyle bu adrese gidiyor.',
			'Bunu siz yapmadıysanız lütfen hemen şifrenizi değiştirin.'
		],
		cta: { label: 'Profile git', href: '{{appUrl}}' },
		assurance: accountAssurance,
		footer: {
			...securityFooter,
			automatedNote:
				'Bu e-posta, e-posta adresinizin değiştiğini bildirir. Bu güvenlik bildiriminden çıkamazsınız. Lütfen yanıtlamayınız.'
		}
	},
	'anruf-erinnerung': {
		subject: 'Bir oturum yakında başlayacak',
		preheader: 'Ayrıntıları görmek için giriş yapın.',
		headline: 'Oturumunuz yakında başlayacak',
		paragraphs: [
			'Planlanmış bir sesli veya görüntülü oturum yakında başlayacak. Diğer tüm ayrıntıları giriş yaptıktan sonra güvenli şekilde görebilirsiniz.'
		],
		cta: { label: 'Oturumu aç', href: '{{callUrl}}' },
		footnote:
			'Bu e-posta kasıtlı olarak konu, ad veya katılımcı bilgisi içermez.',
		assurance,
		footer
	},

	'anruf-einladung': {
		subject: 'Bir oturuma davet edildiniz',
		preheader: 'Davet, hesabınızda güvenli şekilde sizi bekliyor.',
		headline: 'Yeni davet',
		paragraphs: [
			'Bir sesli veya görüntülü oturuma davet edildiniz. Ayrıntıları giriş yaptıktan sonra güvenli şekilde görebilirsiniz.'
		],
		cta: { label: 'Daveti görüntüle', href: '{{callUrl}}' },
		footnote:
			'Bu e-posta kasıtlı olarak konu, ad veya katılımcı bilgisi içermez.',
		assurance,
		footer
	},

	'anruf-verpasst': {
		subject: 'Bir aramayı kaçırdınız',
		preheader: 'Korunan geçmişi açmak için giriş yapın.',
		headline: 'Cevapsız arama',
		paragraphs: [
			'Siz yokken bir sesli veya görüntülü arama gerçekleşti. Diğer ayrıntıları giriş yaptıktan sonra güvenli şekilde görebilirsiniz.'
		],
		cta: { label: 'Korunan geçmişi aç', href: '{{callUrl}}' },
		footnote:
			'Bu e-posta kasıtlı olarak konu, ad veya katılımcı bilgisi içermez.',
		assurance,
		footer
	},

	'calendar-move-proposal': {
		subject: 'Randevu için yeni zaman önerisi',
		preheader:
			'{{proposerName}}, randevularınızdan biri için yeni bir zaman öneriyor.',
		headline: 'Randevu için yeni zaman önerisi',
		paragraphs: [
			'{{proposerName}}, randevularınızdan birinin zamanını değiştirmeyi öneriyor. Mevcut ve önerilen zamanı giriş yaptıktan sonra takviminizde görebilirsiniz.',
			'Öneriyi takviminizde kabul edebilir veya reddedebilirsiniz. O zamana kadar randevu yerinde kalır.'
		],
		cta: { label: 'Takvimde görüntüle', href: '{{calendarUrl}}' },
		assurance: staffAssurance,
		footer
	},

	// Once a year, the counselling-centre admin's list of counsellors whose
	// absence has no end date (#2500). Names counsellors only, never an
	// advice seeker; UserService builds the rows from the absence-row fragment.
	'absence-yearly-check': {
		subject: 'Bitiş tarihi olmayan bir devamsızlığı olan uzmanlar',
		preheader:
			'Danışma merkezinizde bitiş tarihi olmayan devamsızlıklar: {{absentCount}}.',
		headline: 'Bitiş tarihi olmayan devamsızlıklar',
		paragraphs: [
			'Yılda bir kez, danışma merkezinizde devamsızlığının bitiş tarihi olmayan uzmanları listeliyoruz. Lütfen hesaplarının devre dışı bırakılması veya silinmesi gerekip gerekmediğini kontrol edin.'
		],
		listSlot: {
			header: ['Uzman', 'Devamsızlık başlangıcı'],
			html: '{{absentCounsellorRowsHtml}}',
			text: '{{absentCounsellorRowsText}}'
		},
		cta: { label: 'Uzmanları Admin’de aç', href: '{{adminUrl}}' },
		footnote:
			'Tarihsiz bir devamsızlık, sona erdirilene kadar her pazartesi bir hafta uzar.',
		assurance: staffAssurance,
		footer
	}
};
