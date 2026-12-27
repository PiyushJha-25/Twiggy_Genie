"""Persist delivery pins, cart policy, checkout challenges and simulator timing."""
import sqlalchemy as sa
from alembic import op

revision = "0002_commerce"
down_revision = "0001_foundation"


def upgrade():
    op.add_column("delivery_addresses", sa.Column("latitude", sa.Float()))
    op.add_column("delivery_addresses", sa.Column("longitude", sa.Float()))
    op.add_column("carts", sa.Column("restrictions", sa.JSON()))
    op.add_column("carts", sa.Column("approval_hash", sa.String(64)))
    op.add_column("carts", sa.Column("latest_preview", sa.Uuid()))
    op.add_column("order_confirmations", sa.Column("challenge_hash", sa.String(64)))
    op.add_column("orders", sa.Column("simulation", sa.JSON()))


def downgrade():
    raise RuntimeError("Forward-only migration. Preserve existing checkout records.")
