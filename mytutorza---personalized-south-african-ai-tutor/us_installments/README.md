# Verified State Curriculum Installments

This folder holds the 50-state curriculum reference series — one file per state.

## Convention

- Filename: `<state>.md` in lowercase (e.g. `alabama.md`, `alaska.md`, `arizona.md`)
- Content: the full installment in the AI-tutor-reference format
  (framework overview → assessment map → K-5 / 6-8 / 9-12 breakdown → consolidated guidance)

## How it flows into the app

1. The **compact state card** for each state lives in `serverUsStateProfiles.ts`.
   It is always injected into the prompt for learners in that state (~500 tokens).
2. The **full installment text** in these files is ingested into Supabase
   `state_reference` with Voyage embeddings. It is retrieved on demand only
   when a question needs state-specific depth — never injected wholesale.
3. Exact standard codes are verified live from the state's `.gov` sources
   via the research lock in `serverUsStandardsNotes.ts`.

## Ingest

Run the SQL first:
```
supabase/state_reference.sql
```

Then:
```
bun scripts/ingest-state-installments.ts
```

## Verification rule

Before a file is ingested, its high-risk claims (assessment grades, framework
names, graduation requirements) must be checked against the state's official
Department of Education site. Installments 1-3 were verified on 2026-12-02;
two errors were found and corrected in the state cards:
- Alabama: no verified statewide high-school EOC (corrected)
- Arizona: ACT Aspire in Grade 9 was missing (corrected)
