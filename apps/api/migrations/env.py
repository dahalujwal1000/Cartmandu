from logging.config import fileConfig

from alembic import context
from sqlalchemy import engine_from_config, pool

from app.core.config import get_settings
from app.core.db import Base
from app.modules.admin import models as admin_models  # noqa: F401
from app.modules.ads import models as ads_models  # noqa: F401
from app.modules.analytics import models as analytics_models  # noqa: F401
from app.modules.auth import models as auth_models  # noqa: F401

# Import every models module so autogenerate sees all tables.
from app.modules.cart import models as cart_models  # noqa: F401
from app.modules.catalog import models as catalog_models  # noqa: F401
from app.modules.chat import models as chat_models  # noqa: F401
from app.modules.checkout import models as checkout_models  # noqa: F401
from app.modules.delivery import models as delivery_models  # noqa: F401
from app.modules.escrow import models as escrow_models  # noqa: F401
from app.modules.festival import models as festival_models  # noqa: F401
from app.modules.forecasts import models as forecasts_models  # noqa: F401
from app.modules.media import models as media_models  # noqa: F401
from app.modules.notifications import models as notifications_models  # noqa: F401
from app.modules.orders import models as orders_models  # noqa: F401
from app.modules.payments import models as payments_models  # noqa: F401
from app.modules.pickup import models as pickup_models  # noqa: F401
from app.modules.questions import models as questions_models  # noqa: F401
from app.modules.reviews import models as reviews_models  # noqa: F401
from app.modules.search import models as search_models  # noqa: F401
from app.modules.users import models as users_models  # noqa: F401
from app.modules.wishlist import models as wishlist_models  # noqa: F401

config = context.config
config.set_main_option("sqlalchemy.url", get_settings().database_url.replace("%", "%%"))

if config.config_file_name is not None:
    # Keep loggers that already exist (the app's), or running migrations in-process silences them.
    fileConfig(config.config_file_name, disable_existing_loggers=False)

target_metadata = Base.metadata


def run_migrations_offline() -> None:
    context.configure(
        url=config.get_main_option("sqlalchemy.url"),
        target_metadata=target_metadata,
        literal_binds=True,
        dialect_opts={"paramstyle": "named"},
        compare_type=True,
    )
    with context.begin_transaction():
        context.run_migrations()


def run_migrations_online() -> None:
    connectable = engine_from_config(
        config.get_section(config.config_ini_section, {}),
        prefix="sqlalchemy.",
        poolclass=pool.NullPool,
    )
    with connectable.connect() as connection:
        context.configure(connection=connection, target_metadata=target_metadata, compare_type=True)
        with context.begin_transaction():
            context.run_migrations()


if context.is_offline_mode():
    run_migrations_offline()
else:
    run_migrations_online()
