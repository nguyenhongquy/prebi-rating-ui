# M9-WP8 integrated verification

Status: M9 WP1–WP8 formally accepted at human Gate B on the technical baseline
`3cb058fa8fac274f3569164b5fe73286b203b370`; deployment readiness is not
established. See the [M9 acceptance](https://github.com/nguyenhongquy/prebi-rating-ui/issues/16#issuecomment-7547521276)
and [WP8 acceptance](https://github.com/nguyenhongquy/prebi-rating-ui/issues/49#issuecomment-7547526503).
The WP8 starting baseline was `37eab285c71ca47e5e7c862411a743b85a95d3b0`
on `m5-uat-improvements`. The WP8 verification commit added tests and
documentation only; production code and dependencies were not changed.

The acceptance records a positive human assessment of all four functional
categories, not proof of each individual manual fault-injection or external
M5 mapping subcheck. Independent review inspected source, logs, metrics and
sampled visuals; it did not independently rerun tests or exhaustively verify
hashes. The original [WP8 candidate report](https://github.com/nguyenhongquy/prebi-rating-ui/issues/49#issuecomment-7546975119)
remains historical evidence of its earlier review state.

## Kurzablauf für Lehrende

1. Öffnen Sie den gewünschten Arbeitsbereich und bestätigen Sie die
   Forschungsvoraussetzungen nur, wenn diese tatsächlich erfüllt sind. Für
   lokale Vorschau und PDF-Erstellung ist zusätzlich die eigene Zustimmung im
   Bereich „Export“ erforderlich; sie erlaubt keine externe Verarbeitung.
2. Sichern Sie unter „Forschungsdaten“ den Arbeitsstand als JSON und prüfen Sie
   die externe Sicherung. Die Wiederherstellung finden Sie unter
   „Arbeitsbereich verwalten“. Bei Speicherproblemen verwenden Sie den
   Notexport und beachten die angezeigte Wiederherstellung; ein Download
   bestätigt noch keine sichere Aufbewahrung.
3. Nur dauerhaft gespeicherte Freigaben können als Studierendenbriefe
   exportiert werden. Prüfen Sie die Vorschau und die gespeicherte Briefvorlage.
   Erstellen Sie ein einzelnes PDF, eine Auswahl oder alle Freigaben als ZIP
   (höchstens zehn PDFs). Prüfen Sie Status und heruntergeladene Dateien.
4. Bei Teilerfolg prüfen Sie, welche Dateien fehlen, und wählen
   „Fehlgeschlagene Dateien / ZIP wiederholen“. Nach Entzug der Zustimmung
   oder Wechsel des Arbeitsbereichs müssen Sie den Export neu erstellen.
   Ordnen Sie die Dateikennung über die getrennt aufbewahrte vertrauliche
   M5-Zuordnung zu und verteilen Sie die PDFs selbst über einen geeigneten
   sicheren Weg.

## Trace and results

The focused command is `npm run test:m9-wp8`. Set `M9_WP8_EVIDENCE` to an
empty directory to retain synthetic JSON, PDFs, ZIPs, screenshots and metrics.
The runner's shared temporary schema directories require sequential test runs.
The evidence-only GitHub branch and exact commits are referenced in #49.

| Requirement | Evidence and scope |
| --- | --- |
| I01 | Actual UI JSON download of ten mixed-stage records matches durable IndexedDB records; a fresh context restores identical records and saved configuration. A separate actual v1.3 workspace restore migrates a historical approval to feedback-only. Other historical cases remain covered by `test:cr01` and existing M8 tests. |
| I02–I03 | Durable expanded and historical approvals drive the UI previews and actual individual PDFs. Messages and presentation framing match; expanded segments and named PDF destinations, ordered reference links, historical omission and representative excluded research sentinels are checked. Actual ZIP names equal individual filenames and entries equal the PDF Blobs supplied to that same ZIP operation. Existing WP5/CR01 tests cover additional annotation, Unicode and line-break cases. This is not semantic anonymization of lecturer-entered text. |
| I04 | Actual UI font failure leaves research records unchanged and no individual PDF. Injected PDF-validation and ZIP-assembly failures exercise partial archive, explicit failed-only retry and ZIP-only retry without PDF regeneration; screenshots and archives are retained. `test:m9-wp6` and `test:m9-wp7` cover ownership, authorization withdrawal, replacement, stale artifact suppression, recovery and continued work. Injection and automated actions are not a human walkthrough or a simulation of every storage failure. |
| Reliability | Ten successive two-document exports and three ten-document mixed exports through the UI each produced valid downloadable ZIPs, with a new operation transition and unchanged research records. Two actual 720-word approved documents span three pages each; all words are checked in order. There were no automatic retries. Repeated passes do **not** establish the cause of the earlier intermittent missing archive. |
| I05 | The integrated local Vite application and Playwright Chromium 159.0.8154.6 were observed; same-origin HTTP requests were allowed, other HTTP/API requests blocked and none observed during the checkpoint. This is not a full network or WebSocket audit. Basic keyboard and narrow-viewport checks are in `test:m9-wp7` and `test:wp7-browser`; advanced accessibility, printing, other browsers and devices remain unverified. |
| I06 | Baseline lineage, upstream checks, build and release qualifications are recorded here and in the #49 report. Formal Gate B accepted the category-level human validation; unrecorded individual operational subchecks remain open. |

Final focused run, Node 26.13.1 on macOS: short operations 59–739 ms;
ten-document mixed operations 209–650 ms and ZIPs 99,602 bytes. The browser
timer ran 9–20 times during each mixed operation. Sampled `performance.memory`
reported a constant 56.8 MB against a 3.76 GB heap limit; the coarse samples
do not establish peak memory, worst-case responsiveness or capacity for longer
documents. The ten-document limit remains unchanged.

Sequential regression results: `test:m9-wp6` 12/12, `test:m9-wp7` 18/18,
`test:wp5` 2/2, `test:wp6` 3/3, `test:wp7` 2/2, `test:wp6-browser` 29/29,
`test:wp7-browser` 24/24, `test:cr01` 310/310 and `npm test` 534/534.
`npm run build` and `git diff --check` passed; the build retains its >500 kB
chunk warning. `test:m9-wp8` passed 3/3 including the nested failure test.
These overlapping counts are not distinct cases.

## Release qualifications

- Current `npm audit` exits nonzero: inherited moderate `fast-uri` and high
  Vite findings. No dependency upgrade or security acceptance is implied;
  review advisories and remediation before release.
- PDF uses the locally served Figtree font and text-only branding. Figtree's
  OFL and JSZip's MIT notice are documented in the WP5/WP6 reports. Existing
  institutional assets in the application and institutional authorization
  still require owner confirmation; no authorization was inferred.
- M8 WP6/WP7 were provisionally accepted; their separately outstanding
  lecturer walkthrough, usability evaluation, final annotation approval and M7
  operational/security qualifications are not silently waived by M9. See
  [M8 WP7 verification](M8_WP7_VERIFICATION.md).
- The candidate's automated screenshots were visually inspected by the
  assistant. Gate B also records independent sampled visual review and human
  category confirmation; it does not attest individual fault-injection,
  external mapping or other unrecorded manual subchecks.
- Cross-browser, advanced accessibility, larger batches and broader Unicode
  remain limited to the approved deferrals. The earlier intermittent archive
  failure is unexplained. Gate B does not authorize release, merge, issue
  closure or deployment.
