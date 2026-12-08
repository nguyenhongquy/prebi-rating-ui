# M8 WP7 synthetic lecturer walkthrough

This is a human Gate B walkthrough, not evidence that a lecturer has performed or accepted it. The data are synthetic. Do not generate feedback, contact a backend or use an LLM during this walkthrough.

## Safe setup

1. Use a dedicated test browser profile, never a real research workspace. Restoring a workspace can replace **all** local workspace records. Back up any existing workspace before proceeding, or use a fresh profile.
2. Run `npm run dev` in the repository and open the local Vite URL with `?workflow=g1.1`. Initialize workspace code `wp7-synthetic-lecturer` and select **Arbeitsbereich verwalten**.
3. Use the workspace restore file input (not the reflection-bundle import) to select [`synthetic-workspace.json`](../tests/wp7/synthetic-workspace.json). Read and confirm the replacement prompt only in the dedicated test profile. Verify the restoration notice and ten reflections. Cancel the prompt to keep the existing workspace unchanged.
4. Open **Rückmeldungen** for a reflection and give the requested research consent. Choose **Vergleich und Prüfung öffnen** when available. Do not press a generation action.

## Exercises and expected results

| Reflection | Starting state / walkthrough |
|---|---|
| R001 | Complete comparable pair, not assigned. Start the blinded comparison, rate both candidates, prefer A, submit, select A, skip or complete the baseline, agree to both review outcomes, resolve the final questionnaire, preview and approve without editing. Candidate content appears only after assignment saves; selection and informed review follow their respective durable gates. |
| R002 | Partial paired draft. Complete it, prefer A, select B, resolve baseline, edit **Stärken 1**, resolve final questions and outcomes, preview and approve. Preference and practical selection remain distinct. |
| R003 | Submitted tie. Select B, resolve baseline, edit the feedback and reset that component after confirmation. The original returns without changing the paired originals. |
| R004 | Selected candidate, baseline unresolved. Resolve/skip baseline and final, then reject with a reason; no approval should appear. |
| R005 | Baseline resolved, saved but uncheckpointed draft. Reload and verify the draft remains; edit and leave the field to create a checkpoint. |
| R006 | An earlier final questionnaire and a newer revision coexist. Verify the current revision needs its own final resolution; the earlier answer is historical. |
| R007 | Approved annotated reflection. With consent, inspect the read-only preview; reference **S1** shows the reflection with both `SW` and `UA`. |
| R008 | Rejected terminal record; inspect its decision and read-only state. |
| R009 | Migrated historical approval; its student content remains feedback-only, not a newly invented annotated-reflection approval. |
| R010 | Incomplete pair; generation/retry may be offered, but modern comparison must not open. Do not initiate generation. |

For examples with qualitative feedback, use **S1** to navigate to the corresponding reflection segment; lecturer and preview references should focus their respective panels. Distinguish original, current draft and preview. The exact questionnaire wording and scale labels are authoritative; submission or explicit skip is separate from practical selection and from the two review outcomes. An informed lecturer's edit is not an independent assessment.

To repeat a journey, restore the original synthetic export again in the dedicated profile. To inspect recovery, export the workspace and restore that download in a second fresh profile; do not overwrite real data. Complete the separate Gate B review and record findings without treating this checklist as human acceptance.
