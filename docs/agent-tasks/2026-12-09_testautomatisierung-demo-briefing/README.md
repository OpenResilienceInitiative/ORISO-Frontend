# ORISO Testautomatisierung — Demo-Briefing

Für die Demo gibt es eine private Präsentationsseite mit Grafik und Screenshots (nur für Frank freigegeben). Dieses Dokument enthält denselben Inhalt.

Stand: 9. Dezember 2026. Gemessen aus einer Cloud-Sitzung, nur lesend.
Quellen: GitHub REST API (`actions/runs`), die Repositories ORISO-E2E (`dev`,
Commit `e33895f`), ORISO-Docs, ORISO-Helm, ORISO-Frontend (`dev`, `b8474ea`),
dazu eine kleine Probe gegen den Testmail-Dienst und den Evidence-Dienst.
Es wurden keine Tests gestartet, keine Konten angelegt und keine Mails ausgelöst.
OTPs, Passwörter und Schlüssel stehen nirgends in diesem Dokument.

## Das Wichtigste in einem Satz

Die Testbibliothek ist gut gebaut und der Nachtlauf gegen Dev ist fertig
beschrieben. Er hat aber noch **keine einzige Nacht** gelaufen. GitHub startet
zeitgesteuerte Abläufe nur vom Standard-Branch `main`, und dort fehlen beide
Dev-Nachtlauf-Dateien. `main` liegt 504 Commits hinter `dev`.

---

## 1. Nächtliche Testläufe

### Tabelle

| Job (Repository)                                                | Was läuft                                                                                                                                                                   | Wann (UTC / Berlin) | Umgebung                                            | Letzte 8 Nächte (2.–9.12.)                                                                                                                                                           | Wo landen Ergebnisse                                              | Wer wird benachrichtigt                                                                                                                  |
| --------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------- | --------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ----------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------- |
| **nightly-dev-e2e** (ORISO-E2E)                                 | Smoke-Test im Browser, Live-Chat-Gast-Prüfung, Bereitschaft für Videoanrufe, Telemetrie-Prüfung in SigNoz                                                                   | 02:30 / 03:30       | Dev (`dev.oriso.org`), technisch auf Dev festgelegt | **0 Läufe.** Die Datei liegt nur auf `dev`, nicht auf `main`. GitHub kennt den Ablauf deshalb gar nicht                                                                              | GitHub-Artefakte (14 Tage), Spans in SigNoz, JUnit-Datei          | Niemand. Ein Monitor-Skript (`scripts/dev-nightly-monitor.mjs`) existiert, läuft aber nur von Hand und würde heute „unregistered“ melden |
| **required-dev-journeys** (ORISO-E2E)                           | Die 8 Pflicht-Reisen J01–J08 (Chat, Live-Chat, Konto-Einrichtung, AVV, Medien, Vertraulichkeit/Übergabe, Video, Telemetrie)                                                 | 03:45 / 04:45       | Dev                                                 | **0 Nachtläufe.** Gleiche Ursache. 16 Läufe bei Pull Requests, alle grün, aber dort läuft nur die Vertragsprüfung (Median 21 s), nicht die Reisen selbst                             | GitHub-Artefakte (30 Tage)                                        | Niemand. Das Gate ist zusätzlich ausgeschaltet (`ORISO_DEV_GATE_ENABLED`)                                                                |
| nightly-e2e (ORISO-E2E)                                         | Alte Suite gegen Pre-Dev                                                                                                                                                    | 02:30 / 03:30       | Pre-Dev (nicht Teil dieses Auftrags)                | Von Hand abgeschaltet seit 14.8. Davor 44 Läufe, 39 grün. Achtung: lief im „Einlaufmodus“, rot wurde trotzdem als grün gewertet                                                      | GitHub-Artefakte (14 Tage)                                        | Niemand                                                                                                                                  |
| **Health runs** (ORISO-Docs)                                    | Misst den Gesundheitszustand der Fähigkeiten-Karte (Lint, Abdeckung) auf den Dev-Quellständen, ein Modell bewertet                                                          | 03:43 / 04:43       | Quellcode der Dev-Branches, keine laufende Umgebung | **8 von 8 „grün“, aber leer.** Jeder Lauf bricht nach ca. 8 s ab, weil ein alter Bot-PR (ORISO-Docs#260, seit 7.11. offen) neue Läufe blockiert. Seit über einem Monat keine Messung | Pull Request gegen `dev` mit Datensätzen unter `health/runs/`     | Indirekt über den Pull Request; der hängt seit 7.11.                                                                                     |
| **Understand release alarm** (ORISO-Docs)                       | Prüft, ob understand.oriso.org die neueste Release zeigt                                                                                                                    | 06:23 / 07:23       | understand.oriso.org                                | Ablauf seit 2.12. vorhanden, aber nur 1 geplanter Lauf (9.12.), **rot**. Die Seite zeigt noch v2.0.18 vom 2.12.                                                                      | Ein Issue: ORISO-Docs#318 „understand.oriso.org release not live“ | Über dieses Issue                                                                                                                        |
| Planning board sync (ORISO-Docs), AI PR review (ORISO-Frontend) | Keine Tests: stündliche Synchronisation bzw. KI-Review                                                                                                                      | stündlich           | –                                                   | jeweils 100 von 100 geprüften Läufen grün                                                                                                                                            | –                                                                 | –                                                                                                                                        |
| Kubernetes-CronJobs (ORISO-Helm)                                | Keine Produkttests: SMTP-Abgleich in Keycloak (alle 5 min), SigNoz-Sicherung (02:30), Signal-Sicherung (03:15, aus), Browser-Vitals-Prüfung (alle 5 min, standardmäßig aus) | siehe links         | Cluster                                             | Von hier nicht messbar (kein Cluster-Zugang in dieser Sitzung)                                                                                                                       | Im Cluster                                                        | –                                                                                                                                        |

### Zusammenfassung in 5 Zeilen

1. Der Dev-Nachtlauf ist sorgfältig gebaut, hat aber noch nie gelaufen: Die Dateien liegen auf `dev`, GitHub startet Zeitpläne nur von `main`.
2. Die 8 Pflicht-Reisen laufen nachts ebenfalls nicht; bei Pull Requests wird nur geprüft, dass der Ablauf richtig verdrahtet ist.
3. Die nächtlichen Health-Läufe in ORISO-Docs zeigen grün, messen aber seit dem 7.11. nichts, weil ein offener Bot-PR sie blockiert („falsches Grün“).
4. Niemand wird automatisch benachrichtigt, wenn ein Nachtlauf fehlt oder scheitert; nur der Release-Alarm schreibt ein Issue.
5. Ob die Tests „flaky“ sind, lässt sich für Dev nicht sagen, weil es keine Nachtläufe gibt; die Prüfläufe bei Pull Requests (Workflow „E2E merge candidate contracts“) sind zu 93 % grün (2 Fehler, 5 abgebrochen von 100).

### Bewertung

- **Gut aufgesetzt:** Der Dev-Nachtlauf schützt sich selbst. Er prüft vorher,
  welche Einstellungen fehlen, und nennt sie mit Namen. Er beweist, dass er nur
  Dev erreichen kann. Er wird rot statt still grün, wenn etwas übersprungen
  wird. Er nutzt einen festen, geprüften Quellstand (`DEV_NIGHTLY_SOURCE_SHA`).
- **Was fehlt:**
    1. Die Nachtlauf-Dateien müssen auf `main` von ORISO-E2E (oder `dev` wird
       Standard-Branch). Ohne das startet nichts.
    2. Ob die Umgebung `dev-e2e` alle Geheimnisse und Variablen hat, ist unbekannt.
       Der erste Lauf sagt es (Preflight-Tabelle).
    3. Eine Benachrichtigung: Das vorhandene Monitor-Skript sollte selbst nachts
       laufen und bei „rot“ oder „fehlt“ ein Issue öffnen, wie der Release-Alarm.
    4. ORISO-Docs#260 schließen oder mergen, damit Health-Läufe wieder messen.
    5. Nachtlauf-Belege landen nur in GitHub (14 Tage), nicht im Evidence-Dienst.
- **Flaky:** Für Dev nicht messbar. Historisch Pre-Dev: 5 rote von 44 Nächten
  (Juli/August), aber damals im Einlaufmodus. Das ist das Ergebnis des ganzen
  Workflows, keine Erfolgsquote der einzelnen Tests.

**Beispiel mit und ohne:** Heute bricht eine Änderung am Dev-Chat in der Nacht
J01 (verschlüsselter Chat). Mit laufendem Nachtlauf steht morgens um 05:30 (Berlin) ein
rotes Ergebnis mit Trace-ID in SigNoz, und das Team weiß, welcher Commit es war.
Ohne Nachtlauf (heute) merkt es erst eine Person beim manuellen Testen oder
Caritas im Betrieb, oft Tage später, und die Suche nach der Ursache beginnt bei
allen Änderungen seit dem letzten manuellen Test.

---

## 2. Die E2E-Bibliothek

### Folie „Was es kann“

- Spielt echte Wege durch ORISO im Browser (Chromium, Playwright) gegen
  `dev.oriso.org`.
- Kennt alle Rollen: Ratsuchende, Beratende (A und B), Supervision,
  Träger-Admin, Beratungsstellen-Admin, Plattform-Admin, Live-Chat-Gast.
- Fester Pool synthetischer Testpersonen aus „Springfield“
  (z. B. „Herb Powell — ORISO Dev counsellor“), keine echten Menschen.
- Login über einen Test-Zugangs-Broker: der Test bekommt eine fertige
  Browser-Sitzung und sieht das Passwort nie.
- Liest Mails und Einmal-Codes selbst: Einladungslinks aus dem Testpostfach,
  App-TOTP-Codes über den Hub; wartet sauber auf das nächste 30-s-Fenster.
- Deckt 8 Pflicht-Reisen ab: Chat, Live-Chat, Konto-Einrichtung mit 2FA,
  AVV-Unterschrift, verschlüsselte Medien, Supervision und Fallübergabe,
  Videoanruf, Telemetrie.
- Weitere Themen: Registrierung, Gruppenchat, 11 Specs zur Fallübergabe,
  Rechtstexte/AVV, Benachrichtigungen/Mails, Anrufe, Tutorials, Admin.
- Belege: Screenshot bei Fehler, JSON- und JUnit-Bericht, ein Trace je Test in
  SigNoz, Datenschutz-Filter für Berichte.

### Folie „Was es (noch) nicht kann“

- Läuft nachts noch nicht (siehe Teil 1).
- Nur 2 von 8 Pflicht-Reisen sind laut Doku auf Dev nachweislich grün (J01, J02);
  J03–J08 sind gebaut, ihr Dev-Ergebnis ist nicht dokumentiert.
- Keine Konten-Fabrik und keine Aufräum-Schnittstelle: neue Ratsuchende entstehen
  nur über die echte Oberfläche, Aufräumen macht jeder Test selbst.
- Im Dev-Pool sind 8 Konten „failed“ und 15 „pending“ (von 57).
- Viele Tests überspringen sich bei fehlenden Einstellungen
  (53 von 151 Testfällen haben eine Skip-Bedingung).
- Geplante Kernwege M1 und M3–M9 haben noch keinen Test.
- Pre-Dev und Produktion: bewusst ausgeschlossen; Pre-Dev-Reisen J05–J08
  brauchen private Runner mit Freigabe.
- Manuelle Schritte bleiben: Akteursliste, Passkey-Anmeldung am Hub.

### Folie „Wie ein Nachtlauf abläuft“ (so ist er gebaut; Zeiten in UTC, Berlin = +1 h)

```
02:30  Start (GitHub)
  → Vorprüfung: fehlen Einstellungen? (nur Namen, nie Werte)
  → Beweis: dieser Lauf erreicht nur Dev
  → Test-Zugang prüfen (Hub)
  → Browser-Tests gegen dev.oriso.org
  → Traces in SigNoz ablegen und gegenprüfen
  → Live-Chat-Gast-Prüfung, Video-Bereitschaft
  → Bericht + Belege (GitHub, 14 Tage)
03:45  8 Pflicht-Reisen J01–J08
04:30  Monitor: grün / rot / fehlt (Skript vorhanden, läuft noch nicht automatisch)
```

### Folie „Zahlen“

| Kennzahl                    | Wert                                                                               | Quelle                                   |
| --------------------------- | ---------------------------------------------------------------------------------- | ---------------------------------------- |
| Test-Dateien                | 73 (davon 13 Reise-Dateien)                                                        | ORISO-E2E `dev`                          |
| Testfälle                   | 151 (53 mit Skip-Bedingung)                                                        | ORISO-E2E `dev`                          |
| Pflicht-Reisen              | 8, davon 2 dokumentiert grün auf Dev                                               | `docs/required-dev-journeys.md`          |
| Nachtläufe gegen Dev        | 0                                                                                  | GitHub `actions/runs`                    |
| Prüfläufe bei Pull Requests | 100 Läufe, 93 % grün, Median 4 min                                                 | Workflow „E2E merge candidate contracts“ |
| Alte Pre-Dev-Nachtläufe     | 44, 39 grün, Median 2,3 min (Einlaufmodus)                                         | Workflow „nightly-e2e“, Juli–August      |
| Testkonten im Hub           | 161: 57 Dev, 104 Testpostfächer                                                    | Testmail-Dienst                          |
| Dev-Konten nach Rolle       | 23 Beratende, 11 Ratsuchende, 11 Träger-Admin, 10 Stellen-Admin, 2 Plattform-Admin | Testmail-Dienst                          |

---

## 3. Dreambau Testmails und Evidence

### Gemessene Fakten (Probe am 9.12.2026, nur lesend)

| Prüfung                                                | Ergebnis                                                                                                           | Antwortzeit |
| ------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------ | ----------- |
| Kontoliste abrufen                                     | 161 Einträge, Rollen und Status lesbar, keine Geheimnisse in der Liste                                             | 1,0 s       |
| Neueste Mail lesen (4 unverschlüsselte Testpostfächer) | 3 mit Mail, 1 leer (saubere Meldung „mail_not_found“)                                                              | 0,30–0,40 s |
| Inhalt einer Mail                                      | Absender, Betreff, Vorschau, Text, Empfangszeit; 2 Mails mit Link, 1 mit 6-stelligem Code (Werte nicht ausgegeben) | –           |
| Einmal-Code (App-TOTP) für einen Dev-Beratenden        | 6 Ziffern mit Ablaufzeit; Wert sofort verworfen                                                                    | 0,45 s      |
| Lauf-Leases                                            | 15 Läufe, alle sauber freigegeben, letzter am 7.10.                                                                | 0,19 s      |
| Evidence-Dienst                                        | Gesund, Lesezugriff erteilt; öffentliche Belegseiten laden in 0,16–0,46 s                                          | –           |

- **Verzögerung:** Lesend nicht messbar, denn dafür müsste eine Mail ausgelöst
  werden. Die Mail-Schnittstelle liefert nur die Empfangszeit, keine Sendezeit.
  Dokumentiert ist 1 s für eine SMTP-Testmail (6.9.).
- **Nutzung:** Die neuesten Mails sind vom 5.11., 11.11. und 8.12.; der Dienst
  wird also eher von Hand als von Nachtläufen genutzt.
- **Sicherheit:** Antworten werden nicht zwischengespeichert, jeder Zugriff wird
  protokolliert.
- **Lücke:** Der Evidence-Dienst hat keine Liste aller Läufe; man findet Belege
  nur über Links in Pull Requests. Die GitHub-Suche findet nur wenige
  Frontend-PRs mit solchen Links (mindestens 4), und keinen Nachtlauf.

### Zwei Beispiel-Belege

1. **ORISO-Frontend#1451**, 16.9.2026, Ergebnis PASS: drei Chat-Menüs
   (Einzelchat, Gruppe, Supervision) auf dem Handy, aus Storybook.
   <https://evidence.dreambau.com/r/niiivrwrfi74ivwys3oghotqmiekurhh>
2. **ORISO-Frontend#1721**, Fallübergabe-Formular: „vorher“ FAIL, „nachher“ PASS,
   dazu Aufnahmen mit lokalem Docker gegen echte Dev-Dienste und ein Video.
   <https://evidence.dreambau.com/r/vcrsho34epf7bfo34keotparxs46p6q4>

Beide Seiten sind für alle mit Link lesbar und enthalten nur synthetische Daten.

---

## Was gemessen wurde und was nicht

```text
gemessen:     GitHub actions/runs (ORISO-E2E, ORISO-Docs, ORISO-Frontend),
              Workflow-Dateien auf main und dev, Testmail-API (accounts, runs,
              mail/latest x4, otp x1), öffentliche Evidence-Seiten x2,
              dreambau-cloud-doctor --browser (Chromium erreicht Dev; kein Produkt-Login geprüft)
nicht gemessen: Kubernetes-CronJob-Läufe (kein Cluster-Zugang), Mail-Zustelldauer
              (würde eine Mail auslösen), Pass-Rate der Dev-Nachtläufe (es gibt keine),
              Ergebnisse von J03–J08 auf Dev
Graph:        understand.oriso.org Generation vom 2.12. (v2.0.18); ORISO-E2E ist
              dort nicht enthalten; Frontend-Checkout ist neuer (dev b8474ea, 9.12.)
```
