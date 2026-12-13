# Creative bonus: messy address -> structured input (local LLM)

`address-llm/address.sh [data_dir] [--orders] [--model M] [--no-llm]` turns free text such as `F12 Q.Go Vap TPHCM` or
`Saigon Q1` into `{province, district, ward}` from the data folder. It is a separate pre-pass:
`address-llm/address.sh ../data --orders < messy.jsonl | ./run.sh ../data`. `run.sh` and the engine are unchanged, so the
1M-order path never waits for a model.

## Pipeline (`address-llm/src/`, no import from the engine: it gets an `AddressBook` of provinces + mapping rows)

1. **Rules** (`rules.ts`): fold diacritics and case, read unit prefixes (`p.`, `F12`, `q1`, `huyện`), match names from
   `provinces.json` and `mapping.csv` (plus unique initials like `hcm`, built from the data). A mapping row, a new ward,
   or a district and ward both marked by prefixes = done, no LLM.
2. **Cache** (`cache.ts`), keyed by model + mode + folded text. L1: `lru-cache` in the process, bounded by `cacheMax`
   (default 100k); the hot path reads only this. L2: SQLite (`node:sqlite`, no native build), `.address-cache.db`:
   preloaded into L1 at start (newest first), written through on each new LLM answer, read only on an L1 miss after
   L1 has spilled (so a brand-new key never touches disk). Restart = same answers, no new LLM calls. Node without
   `node:sqlite` = L1 only. Several instances would share L2 through Redis instead of a file.
3. **LLM** (`llm.ts`, Ollama `/api/chat`): temperature 0, fixed seed, `keep_alive`, JSON schema in `format` with
   `province` as an enum of the data's provinces + `UNKNOWN`. The prompt lists the 24 known places that look most like
   the text (trigram match); the worked example is built from the data too (R1).
4. **Re-check** (`resolver.ts`): reject `UNKNOWN`, confidence < 0.6, broken JSON, or a province that differs from the
   one the rules already read. District/ward are kept only if known in the data (typos fixed) or written in the text;
   anything else is dropped. A rejected address keeps its text as `province`, so the engine answers `UNKNOWN_PROVINCE`.

Ollama off, not reachable, or model not pulled = rules only (probe 0.8 s, message on stderr). `CC4_LLM=off` or
`--no-llm` turns it off on purpose.

## Eval: does the model infer, or only pick from what we hand it?

`make eval-address [MODELS="qwen2.5:7b llama3.1:8b"] [VERBOSE=1]` runs `address-llm/eval-messy-addresses.jsonl`
(103 addresses with answers, 14 that must be rejected: foreign cities, junk). Each model runs three ways:

- `pure`: the LLM alone. No rules, no province list, no candidates, no worked example. Measures what it infers.
- `enum`: the LLM plus the province list in the JSON schema only.
- `full`: the production pipeline (rules + province list + candidate places + re-check).

Items are split by leakage: **answer shown** = the right place is among the candidates the full prompt lists (the
model only has to pick it); **answer hidden** = it is not (Đà Lạt -> Lâm Đồng, Sapa, BMT): world knowledge.
`full - pure` is what grounding adds; `pure` on hidden items is the model's own reasoning.

| mode | full match | answer shown | answer hidden | wrong accept | neg rejected |
| --- | --- | --- | --- | --- | --- |
| rules only | 59.2% | 84.4% | 20.5% | 0 | 14/14 |
| qwen2.5:7b pure / enum / full | to run on a Mac with Ollama | | | | |
| llama3.1:8b pure / enum / full | to run on a Mac with Ollama | | | | |
