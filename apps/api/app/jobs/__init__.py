"""Background jobs. Each can also run on its own (`python -m app.jobs.…`), so the tables that the
API gets to know through its routers are loaded here."""

from app.modules import load_models

load_models()
