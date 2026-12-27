"""Add saved delivery address labels."""
import sqlalchemy as sa
from alembic import op

revision = "0005_address_labels"
down_revision = "0004_squad"


def upgrade():
    op.add_column("delivery_addresses", sa.Column("label", sa.String(8), nullable=False, server_default="Home"))
    op.alter_column("delivery_addresses", "label", server_default=None)


def downgrade():
    raise RuntimeError("Forward only. Preserve saved address labels.")
