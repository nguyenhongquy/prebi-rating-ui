# M10 B0 — Benchmark fixture specification

Planning only under the [B0 handoff](https://github.com/nguyenhongquy/prebi-rating-ui/issues/51#issuecomment-7522550300).
No fixture generator or data files were created. These specifications must
be validated against accepted final contracts before B1; do not invent
provenance, records or approval eligibility.

## B-MIX20

Reuse the exact allocation, transitions and constraints of
[A0's mixed fixture](m10-a0-synthetic-fixtures.md#twenty-session-mixed-workspace)
without replacing or duplicating it. A0-N01 remains open: preparation state
and a valid twenty-session representation depend on accepted A1/A2 contracts.
Imported setup may seed performance tests but does not prove continuous
J01–J04 journeys or twenty transitioned sessions. WP4 export eligibility
must be checked before using the workspace as a benchmark input.

## B-PDF20: separate eligible approvals

One separate workspace of 20 distinct durable, eligible approvals, each with
a unique synthetic reflection label `R101`–`R120`; records are independent
of B-MIX20. Primary categories below are disjoint; characteristics may overlap
and do not define research conditions.

| Labels | Count | Primary construction and scope |
| --- | ---: | --- |
| R101–R108 | 8 | Standard expanded, unchanged selected checkpoint revision 0; complete locked reflection and exact approved qualitative feedback. |
| R109–R112 | 4 | Revised expanded: selected artifact → revision 1 → resolved final evaluation → durable approval referencing exactly R1; preserve original and R1 lineage. |
| R113–R116 | 4 | Long/multipage expanded, unchanged revision 0; long segments and approved feedback, include segment crossing page boundaries, preserve complete text and references. |
| R117–R118 | 2 | Annotation/Unicode stress expanded, unchanged revision 0; cover zero, one, two and three labels and independent uncertainty markers, combining marks, emoji, German punctuation and meaningful whitespace. |
| R119–R120 | 2 | Historical modern feedback-only migrated from accepted populated historical example; preserve exact prior approval and unknown provenance; feedback only, no reflection, legend or structured references. |
| **Total** | **20** | **8 + 4 + 4 + 2 + 2 = 20**. |

### Reproducible construction contract

For `n=101..120`, assign label `R<n>`, stable distinct valid UUIDs generated
with UUIDv5 namespace `6ba7b810-9dad-11d1-80b4-00c04fd430c8` and names
`prebi-m10-b0/session/<n>`, `prebi-m10-b0/reflection/<n>` and
`prebi-m10-b0/bundle/<n>`; fixed UTC test clock `2026-12-01T10:00:00.000Z`
and assignment draw `0`. Distinct test-only attempts/artifacts use the same namespace and
unambiguous name including label, condition and attempt; never surface those
internal names in lecturer-facing content. Use accepted domain transitions
to construct, validate and persist each modern approval; use established
migration for historical records rather than fabricating a modern pair or
provenance. Confirm selected artifact identity, revision and approval
reference before freezing the student-facing input. Final admissibility and
available data fields must be rechecked; stop if impossible.

For expanded `n`, construct three exact ordered synthetic segments:
`"In Stunde " + n + " beobachtete ich verschiedene Lösungswege.\n"`,
`"Ein Beispiel zeigte einen nachvollziehbaren Schritt.\n"` and
`"Beim nächsten Mal plane ich eine gezielte Nachfrage."`. Concatenate without
normalization; deterministic IDs `segment/<n>/1..3`, offsets computed in
Unicode code points. Neutral feedback contains exact ordered messages:
`"Die Beobachtung nennt ein konkretes Beispiel."`,
`"Der Zusammenhang könnte genauer erläutert werden."`,
`"Vergleichen Sie beim nächsten Mal zwei Lösungswege."` with ordered valid
references to the corresponding source segments. Revision 1 changes only
the third message to `"Planen Sie beim nächsten Mal zwei gezielte Nachfragen."`;
approval must bind that exact revision. No condition/model/provenance
sentinels may appear in blinded lecturer-facing wording.

For R113–R116 append to segment 2 exactly 50/100/150/200 repetitions,
respectively, of `" Ein weiterer erfundener Beobachtungssatz beschreibt einen Lernschritt."`
before its terminal newline. Record code-point and UTF-8 byte lengths of
each finalized input; B1 must verify actual pagination and contract limits,
not assume text length guarantees a page break. For R117/R118 replace
segment 2 with `"  Grüße\t😀 e\u0301 — zweiter Absatz.\r\n"`; append a
fourth segment `"Eine weitere Beobachtung bleibt sichtbar."`. Here `\n`,
`\t`, `\r` and `\u0301` denote LF, tab, CR and combining acute respectively,
not literal backslash characters. In both R117/R118 assign segments 1–4
respectively zero labels, SW, SW+UA and SW+UA+HA. Exercise in-focus,
out-of-focus and uncertain scope, uncertain scope assignment, uncertain
label and uncertain boundary across these segments, preserving all text.
Use valid final schema values and explicitly record each assignment. Segment
metadata follows final accepted schema and ranges; preserve text and compute
boundaries without trimming.
If accepted historical source differs, record its exact migrated bytes and
lineage without rewriting it to match modern synthetic strings.

Freeze an RFC 8785 JSON canonical UTF-8 serialization of each input: retain
array order and do not normalize Unicode. Record SHA-256 and byte count of the actual
canonical bytes and each full workspace snapshot. The definition fixes
encoding, not generated hashes; no actual hash is claimed here. Never use
random IDs, real participant material, credentials or confidential mappings.
`tests/wp7/fixtures.mjs` at FE `0b9b975…` contains condition-interpolated
visible feedback and `randomUUID` attempt IDs; reuse its state transitions,
not its unmodified text or identity construction.

## Approval, annotations and artifacts

Expanded letters preserve complete locked confirmed reflection, exact
approved feedback and ordered individually clickable references to segment
beginnings. Approved [WP5 annotation specification](https://github.com/nguyenhongquy/prebi-rating-ui/issues/46#issuecomment-7522209166):
black text; SW pale red `#F6D6D6`, UA pale green `#D8ECD9`, HA pale blue
`#D8E6FA`; one label has colored background and marker, multiple have
separate colored markers and neutral background, zero is neutral with
`Keine Prozesskategorie zugeordnet`. Independently preserve
`Im Fokus` / `Außerhalb des Fokus` / `Fokus ungewiss`,
`Fokus-Zuordnung ungewiss`, `label · ungewiss` and
`Segmentgrenze ungewiss`; none suppresses content. Sequential S1… IDs,
legend, exact ordered links and continuation context are required; consult
the full WP5 specification for fidelity and layout, not this summary alone.
Historical modern feedback-only keeps its narrower approved scope.

Inspect individual PDFs and ZIP: exactly 20 correctly associated eligible
documents, correct names under final accepted contract, exact scope and
approved source, complete visible fidelity, navigation destinations,
annotations, exclusion of scores/research metadata/mappings/credentials and
no network/backend/LLM requests or persistent PDFs. Verify actual renderer
and collective processing under accepted WP5/WP6/WP8, not assumed here.
Add rejected, incomplete and legacy-ineligible cases in a separate
supplementary scenario; assert excluded and separately test processing
failure/partial results. They do not count toward the twenty eligible PDFs.
