# Single entry point for common tasks. See AGENTS.md section 14.
# Uses Docker Compose if docker is installed, otherwise Podman. Override with COMPOSE="...".
COMPOSE ?= $(shell command -v docker >/dev/null 2>&1 && echo "docker compose" || echo "podman compose")
API_DIR := apps/api
ML_DIR := services/ml
WEB_DIR := apps/web

.PHONY: android test-android demo-history prod-up prod-down backup worker rotate-secrets check-reviews forecast synthetic train forecast-data e2e notifications help setup env up down logs migrate seed abo-catalogue commons-photos own-photos sessions expire-payments late-orders check-ledger otp test-db test-db-down test test-api test-ml test-web lint lint-api lint-ml lint-web fmt openapi clean

help: ## List targets
	@grep -E '^[a-zA-Z_-]+:.*?## ' $(MAKEFILE_LIST) | awk 'BEGIN {FS = ":.*?## "}; {printf "  %-12s %s\n", $$1, $$2}'

setup: env ## Install dependencies and git hooks
	cd $(API_DIR) && uv sync
	cd $(ML_DIR) && uv sync
	cd $(WEB_DIR) && npm ci
	uvx pre-commit install

env: ## Create .env from .env.example if missing, with a random JWT secret and database password
	@python3 scripts/dev_secrets.py create

rotate-secrets: ## New random JWT secret and database password (changes the running db, then restarts the stack)
	COMPOSE="$(COMPOSE)" python3 scripts/dev_secrets.py rotate
	$(COMPOSE) up -d

up: env ## Start db, api, ml and web
	$(COMPOSE) up -d --build

down: ## Stop the stack
	$(COMPOSE) down

logs: ## Follow stack logs
	$(COMPOSE) logs -f

migrate: ## Apply Alembic migrations inside the api container
	$(COMPOSE) exec api alembic upgrade head

seed: ## Load the synthetic catalogue (sellers, products, offers, price history) into the dev database
	cd $(API_DIR) && DATABASE_URL="$${SEED_DATABASE_URL:-$$(python3 ../../scripts/dev_secrets.py host-url)}" uv run python ../../scripts/import_catalogue.py

demo-history: ## Give the demo shops twelve weeks of synthetic, finished orders; cannot be undone, so it needs YES=1
	cd $(API_DIR) && DATABASE_URL="$${SEED_DATABASE_URL:-$$(python3 ../../scripts/dev_secrets.py host-url)}" uv run python ../../scripts/demo_history.py $(if $(filter 1,$(YES)),--yes)

commons-photos: ## Download the Wikimedia Commons product photos (needs internet; a few MB)
	cd $(API_DIR) && uv run --with pillow python ../../scripts/fetch_commons_photos.py

own-photos: ## Use your own photos for a product: make own-photos REF=P0186 PHOTOS="front.jpg side.jpg"
	cd $(API_DIR) && uv run python ../../scripts/add_own_photos.py $(REF) $(abspath $(PHOTOS))
	python3 scripts/fetch_unsplash_images.py --attribution-only

abo-catalogue: ## Rebuild data/catalogue/products_abo.json and download its photos (needs internet; ~850 MB once)
	cd $(API_DIR) && uv run --with pillow python ../../scripts/build_abo_catalogue.py

sessions: ## Fill the LOCAL demo shop with what the usability tasks need; before each participant (docs/usability.md)
	python3 scripts/prepare_sessions.py $(or $(SITE),http://localhost:5173)

expire-payments: ## Time out unpaid eSewa/Khalti payments now (T6) and retry refunds; the API also does this every minute
	$(COMPOSE) exec -T api python -m app.jobs.payment_sweep

late-orders: ## Remind sellers of orders to send and end the ones past their last day now; the API also does this every 15 minutes
	$(COMPOSE) exec -T api python -m app.jobs.ship_deadline

check-ledger: ## Check now that the money of every order adds up; the API also does this once a day
	$(COMPOSE) exec -T api python -m app.jobs.ledger_check

check-reviews: ## Check new and edited reviews with the fake-review detector now; the API also does this every 30 s
	$(COMPOSE) exec -T api python -m app.jobs.review_check

forecast: ## Forecast demand and restock needs for every listing now; the API also does this daily
	$(COMPOSE) exec -T api python -m app.jobs.forecast_batch

otp: ## Show the latest development codes and links (delivery codes, sign-in codes, password resets)
	$(COMPOSE) logs api 2>&1 | grep -E "delivery code for order|sign-in code for|password reset link for" | tail -5

notifications: ## Show the latest order notifications the email/SMS stub "sent"
	$(COMPOSE) logs api 2>&1 | grep -E "notification .* for order" | tail -10

synthetic: ## Write every synthetic training dataset to data/synthetic as CSV (kept out of git)
	cd $(ML_DIR) && uv run python -m training.generate_synthetic

train: ## Train the ML models into services/ml/artifacts (then: podman compose restart ml)
	cd $(ML_DIR) && uv run python -m training.cod_risk.train
	cd $(ML_DIR) && uv run python -m training.recommender.train
	cd $(ML_DIR) && uv run python -m training.review_fraud.train
	cd $(ML_DIR) && uv run python -m training.forecast.train

RETAIL_DIR := data/raw/online_retail_ii

forecast-data: ## Download UCI Online Retail II (CC BY 4.0) and turn it into daily units for the forecaster
	mkdir -p $(RETAIL_DIR)
	test -f $(RETAIL_DIR)/online_retail_ii.zip || curl -sSLf -o $(RETAIL_DIR)/online_retail_ii.zip "https://archive.ics.uci.edu/static/public/502/online+retail+ii.zip"
	echo "572e36277c2390fbfde10664750731e0a86f55e33470d91919085f0408e67bfb  $(RETAIL_DIR)/online_retail_ii.zip" | sha256sum -c -
	python3 -I $(ML_DIR)/training/forecast/retail.py $(RETAIL_DIR)/online_retail_ii.zip $(RETAIL_DIR)/daily_units.csv

e2e: ## Run the buy-flow end-to-end test against a throwaway stack (start `make test-db` first)
	./scripts/e2e.sh

prod-up: env ## Start the production-style stack (nginx build, worker, backups) on http://localhost:8080
	$(COMPOSE) -f docker-compose.prod.yml up -d --build

prod-down: ## Stop the production-style stack (volumes kept)
	$(COMPOSE) -f docker-compose.prod.yml down

backup: ## Take a database backup now in the production-style stack (kept with the nightly ones)
	$(COMPOSE) -f docker-compose.prod.yml exec backup /scripts/backup.sh once

worker: ## Run every background job in the foreground, as the worker container does (Ctrl+C stops)
	cd $(API_DIR) && DATABASE_URL="$$(python3 ../../scripts/dev_secrets.py host-url)" uv run python -m app.jobs.worker

android: ## Build the signed Android app of the shop (docs/android.md)
	./scripts/android.sh

test-android: ## Style, lint and tests of the Android app (JDK 21 and the Android SDK, no phone)
	cd apps/android && ./gradlew ktlint lintDebug testDebugUnitTest

load-test: ## Load test the key endpoints on the throwaway e2e database (run `make e2e` first)
	./scripts/load_test_stack.sh --orders 8

test-db: ## Start the throwaway PostgreSQL used by integration tests (port 5433)
	$(COMPOSE) -f docker-compose.test.yml up -d
	@for i in $$(seq 1 30); do $(COMPOSE) -f docker-compose.test.yml exec -T db-test pg_isready -U app -d commerce_test >/dev/null 2>&1 && exit 0; sleep 1; done; echo "test db did not start"; exit 1

test-db-down: ## Stop the integration-test database
	$(COMPOSE) -f docker-compose.test.yml down

test: test-api test-ml test-web ## Run all tests (start `make test-db` first for API integration tests)

test-api:
	cd $(API_DIR) && uv run pytest

test-ml:
	cd $(ML_DIR) && uv run pytest

test-web:
	cd $(WEB_DIR) && npm test

lint: lint-api lint-ml lint-web ## ruff, mypy, eslint, prettier --check, tsc

lint-api:
	cd $(API_DIR) && uv run ruff check . && uv run ruff format --check . && uv run mypy

lint-ml:
	cd $(ML_DIR) && uv run ruff check . && uv run ruff format --check . && uv run mypy

lint-web:
	cd $(WEB_DIR) && npm run lint && npm run format:check && npm run typecheck

fmt: ## Auto-format Python and web code
	cd $(API_DIR) && uv run ruff check --fix . && uv run ruff format .
	cd $(ML_DIR) && uv run ruff check --fix . && uv run ruff format .
	cd $(WEB_DIR) && npm run format

openapi: ## Export OpenAPI and regenerate the frontend client types
	./scripts/export_openapi.sh

clean: ## Remove caches and build output (never touches data/raw)
	find . -type d \( -name __pycache__ -o -name .pytest_cache -o -name .mypy_cache -o -name .ruff_cache -o -name htmlcov \) -prune -exec rm -rf {} +
	rm -rf $(WEB_DIR)/dist $(WEB_DIR)/coverage
	find . -name .coverage -delete
