# One entry point for humans, git hooks, CI and agents. Agents run `make gate`, never the scripts directly.
DATA_DIR ?= $(if $(wildcard data),data,../data)
EXAMPLES ?= $(if $(wildcard examples),examples/worked-examples.json,../examples/worked-examples.json)
LOAD_DIR ?= $(if $(wildcard load),load,../load)
MODELS ?= qwen2.5:7b llama3.1:8b
export DATA_DIR EXAMPLES LOAD_DIR
SHELL := /bin/bash

.PHONY: install build gate gate-static test-visible examples perf hooks selftest build-address eval-address

install:          ## install deps
	npm ci || npm install
build:            ## compile src/ to dist/
	npx tsc -p tsconfig.build.json
gate:             ## lint + typecheck + literal guard + protected paths + AC coverage + all tests (filtered); verdict kept in .gate/last.log
	@mkdir -p .gate; scripts/gate/run.sh 2>&1 | tee .gate/last.log; exit $${PIPESTATUS[0]}
gate-static:      ## gate without tests (red commits, spec-test role)
	@GATE_MODE=static scripts/gate/run.sh
test-visible:     ## full vitest output, holdout excluded (safe for agents)
	npx vitest run --exclude 'tests/holdout/**'
examples: build   ## run examples/worked-examples.json through ./run.sh (deliverable: one command)
	@node scripts/examples.mjs "$(EXAMPLES)" "$(DATA_DIR)"
perf: build       ## AC-09: 1,000,000 orders in < 60 s
	@scripts/perf.sh
hooks:            ## install git hooks (pre-commit + commit-msg)
	git config core.hooksPath "$$(git rev-parse --show-prefix).githooks"
	@echo "git hooks -> .githooks"
selftest:         ## prove the harness works (gate, guards, hooks, workflow)
	@scripts/selftest.sh
build-address:    ## compile address-llm/ (creative bonus) to address-llm/dist/
	npx tsc -p address-llm/tsconfig.json
eval-address: build-address ## messy-address accuracy: rules only, then pure/enum/full per model (MODELS="qwen2.5:7b llama3.1:8b", VERBOSE=1)
	@node address-llm/eval.mjs address-llm/eval-messy-addresses.jsonl "$(DATA_DIR)" $(MODELS)
