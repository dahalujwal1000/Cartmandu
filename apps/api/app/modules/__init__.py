"""The feature modules. Each keeps its own tables in `models.py`."""

import pkgutil
from importlib import import_module
from importlib.util import find_spec


def load_models() -> None:
    """Import the tables of every module, so that SQLAlchemy can follow their foreign keys."""
    for module in pkgutil.iter_modules(__path__):
        name = f"{__name__}.{module.name}.models"
        if find_spec(name) is not None:
            import_module(name)
