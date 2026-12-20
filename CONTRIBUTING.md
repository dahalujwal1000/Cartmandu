# Contributing to Cartmandu

Thanks for your interest. Cartmandu is a Final Year Project, so changes are reviewed by the author
before they are merged. Issues and pull requests are welcome.

## Run it

Follow the [Quick start](README.md#quick-start): `make up`, `make migrate`, `make seed`, then open
http://localhost:5173. Without containers, see
[Local development without containers](README.md#local-development-without-containers).

## Before you open a pull request

```bash
make test-db   # throwaway PostgreSQL for the API integration tests
make lint      # ruff, mypy, eslint, prettier, tsc
make test      # API, ML and web tests
```

- Branch from `main` as `feat/<area>-<short-name>`, `fix/...`, `docs/...` or `chore/...`.
- Use [Conventional Commits](https://www.conventionalcommits.org/): `feat(cart): save for later`.
- Keep one concern per pull request and fill in the
  [pull request template](.github/pull_request_template.md).
- Follow the code conventions and quality limits in [AGENTS.md](AGENTS.md) section 13.
- If you change the API, run `make openapi` to update the frontend types.

## Ground rules

- Payments stay sandbox or mock. Never add a real merchant key or move real money.
- Never commit secrets, real personal data or large binaries.
- Record significant design changes as an ADR in [docs/adr](docs/adr/).

By contributing, you agree that your contribution is licensed under the [MIT License](LICENSE).
