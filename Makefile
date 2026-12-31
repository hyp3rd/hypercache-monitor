include .project-settings.env

# The project's quality gates and helper commands. `make help` lists them;
# `make ci` runs every gate and is what the CI workflow calls. The target
# names match the cache repository's.

REPO_PREFIX ?= github.com/hyp3rd/hypercache-monitor
NODE_VERSION ?= 26
SMOKE_TESTS_PATH ?=./scripts/tests/smoke/

NPM ?= npm
NPX ?= npx

help: ## Print available targets and their descriptions.
	@awk 'BEGIN {FS = ":.*##"} /^[a-zA-Z_-]+:.*##/ { printf "  \033[36m%-22s\033[0m %s\n", $$1, $$2 }' $(MAKEFILE_LIST)

# Development. The build needs no environment variables: they are
# validated when the server starts, not during `next build`.

dev: .env.local ## Run the dev server (next dev) on :3000.
	$(NPM) run dev

# Written once, for the cluster `make start-dev-scaled` starts, with a
# session secret of its own. An existing file is left alone, and variables
# set in the shell win over it.
.env.local:
	@secret="$$(openssl rand -base64 48)" && umask 077 && printf '%s\n' \
		"HYPERCACHE_API_URL=http://localhost:8081" \
		"HYPERCACHE_MGMT_URL=http://localhost:9081" \
		"IRON_SESSION_SECRET=$$secret" > $@
	@echo "wrote $@ for the local cluster (make start-dev-scaled, token: dev-token)"

build: ## Production build (next build, standalone output).
	$(NPM) run build

start: ## Run the production server (requires a prior `make build`).
	$(NPM) run start

# Quality gates.

fmt: lint ## Auto-format with Prettier.
	$(NPM) run format

fmt-check: ## Verify Prettier formatting (CI-friendly; non-zero on diff).
	$(NPX) prettier --ignore-unknown --check .

lint: ## Run ESLint flat config.
	$(NPM) run lint

lint-fix: ## ESLint with --fix.
	$(NPM) run lint:fix
	$(NPM) run format

typecheck: ## TypeScript type-check (no emit).
	$(NPX) tsc --noEmit

test: ## Vitest unit + component tests.
	$(NPX) vitest run

test-watch: ## Vitest in watch mode (interactive).
	$(NPX) vitest

e2e: ## Playwright end-to-end suite.
	$(NPX) playwright test

sec: ## npm audit; fails on findings of high severity or above.
	$(NPM) audit --audit-level=high

# Runs the pre-commit hooks that check text files. They need the pyenv
# environment named `pre-commit`; without pyenv the target prints a note
# and succeeds.
pre-commit: ## Run the whitespace, Markdown, YAML and spelling hooks.
	@if command -v pyenv >/dev/null 2>&1; then \
		eval "$$(pyenv init -)" && \
		pyenv activate pre-commit && \
		pre-commit run -a trailing-whitespace && \
		pre-commit run -a end-of-file-fixer && \
		pre-commit run -a markdownlint && \
		pre-commit run -a yamllint && \
		pre-commit run -a cspell && \
		pre-commit run -a cspell; \
	else \
		echo "pyenv command not found"; \
	fi

# Every gate, quickest first, stopping at the first failure.
ci: pre-commit fmt-check lint typecheck test sec build ## Run every quality gate.

# A local cache cluster, from the cache repository checked out beside this
# one at ../hypercache.

start-dev-scaled: ## Boot a local 5-node hypercache cluster (sibling repo).
	@if [ ! -f ../hypercache/docker-compose.cluster.yml ]; then \
		echo "expected ../hypercache/docker-compose.cluster.yml; clone the cache repo as a sibling"; \
		exit 1; \
	fi
	cd ../hypercache && docker compose -f docker-compose.cluster.yml up -d

stop-dev-scaled: ## Tear down the local cluster.
	@if [ ! -f ../hypercache/docker-compose.cluster.yml ]; then exit 0; fi
	cd ../hypercache && docker compose -f docker-compose.cluster.yml down

# The OIDC example: Keycloak, a cache cluster and the monitor, defined in
# examples/oidc/docker-compose.yml. See examples/oidc/README.md, also for
# the /etc/hosts entry it needs. The cache image is built from ../hypercache.

OIDC_COMPOSE := -f examples/oidc/docker-compose.yml
OIDC_PROJECT := --project-name hypercache-oidc

start-oidc: ## Boot the full OIDC stack (cache cluster + Keycloak + monitor).
	@if [ ! -d ../hypercache/cmd/hypercache-server ]; then \
		echo "expected ../hypercache/cmd/hypercache-server; clone the cache repo as a sibling"; \
		exit 1; \
	fi
	@if ! grep -q "^[^#]*[[:space:]]keycloak\([[:space:]]\|$$\)" /etc/hosts 2>/dev/null; then \
		echo "warning: /etc/hosts has no 'keycloak' entry — see examples/oidc/README.md"; \
		echo "         add this line and re-run:    127.0.0.1   keycloak"; \
	fi
	@# The compose file refers to the monitor image by tag; build it here.
	docker build -t hypercache-monitor:oidc-example .
	@# Build the cache image once. The five cache services share its tag,
	@# and `up --build` would build it for each of them at the same time.
	docker compose $(OIDC_PROJECT) $(OIDC_COMPOSE) build hypercache-1
	docker compose $(OIDC_PROJECT) $(OIDC_COMPOSE) up -d
	@echo ""
	@echo "Stack up. Open http://localhost:3000/login and click 'Sign in with Keycloak (dev)'."
	@echo "Test users (see examples/oidc/README.md): admin/admin, ops/ops, viewer/viewer."

oidc-logs: ## Tail logs from the OIDC stack (Keycloak + monitor + cache).
	docker compose $(OIDC_PROJECT) $(OIDC_COMPOSE) logs -f --tail 50

stop-oidc: ## Stop the OIDC stack (preserves volumes and Keycloak realm state).
	docker compose $(OIDC_PROJECT) $(OIDC_COMPOSE) stop

clean-oidc: ## Stop the OIDC stack AND drop volumes (full teardown).
	docker compose $(OIDC_PROJECT) $(OIDC_COMPOSE) down --volumes --remove-orphans

# Smoke tests against a running cache, called directly and not through
# the monitor. They check that the cache answers in the format the monitor
# reads. Run them after `make start-dev-scaled`, or point them at another
# cluster with HYPERCACHE_API_URL, HYPERCACHE_MGMT_URL and HYPERCACHE_TOKEN.
# They are not part of `make ci`.

smoke-keys: ## Smoke-test the single-key endpoints against a live cluster.
	$(SMOKE_TESTS_PATH)/10-smoke-keys.sh

smoke-bulk: ## Smoke-test the batch endpoints against a live cluster.
	$(SMOKE_TESTS_PATH)/20-smoke-bulk.sh

smoke-mgmt: ## Smoke-test the mgmt-port endpoints against a live cluster.
	$(SMOKE_TESTS_PATH)/30-smoke-mgmt.sh

smoke: smoke-mgmt smoke-keys smoke-bulk ## Run every smoke script in order.


.PHONY: help dev build start fmt fmt-check lint lint-fix typecheck \
	test test-watch e2e sec ci \
	start-dev-scaled stop-dev-scaled \
	start-oidc stop-oidc clean-oidc oidc-logs \
	smoke smoke-bulk smoke-keys smoke-mgmt
