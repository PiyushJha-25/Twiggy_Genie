from alembic import context

from database import build_engine
from models import Base


def run(connection):
    context.configure(
        connection=connection,
        dialect_name="postgresql" if connection is None else None,
        target_metadata=Base.metadata,
        version_table="twiggy_alembic_version",
    )
    with context.begin_transaction():
        context.run_migrations()


def migrate():
    if context.is_offline_mode():
        run(None)
    elif context.config.attributes.get("connection") is not None:
        run(context.config.attributes["connection"])
    else:
        with build_engine(migrations=True).begin() as conn:
            run(conn)


try:
    migrate()
except Exception:
    raise SystemExit("Migration failed. Check dependencies, schema permissions and direct connection settings.") from None
