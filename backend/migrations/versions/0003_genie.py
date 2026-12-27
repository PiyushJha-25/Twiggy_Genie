"""One bounded private chat thread per account."""
import sqlalchemy as sa
from alembic import op

revision = "0003_genie"
down_revision = "0002_commerce"


def upgrade():
    op.create_table("genie_conversations",
        sa.Column("user_id", sa.Uuid(), sa.ForeignKey("users.id"), primary_key=True),
        sa.Column("revision", sa.Integer(), nullable=False),
        sa.Column("history", sa.JSON(), nullable=False),
        sa.Column("memory", sa.JSON(), nullable=False),
        sa.Column("pending", sa.JSON()),
        sa.Column("busy_until", sa.Integer(), nullable=False),
        sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False),
        sa.Column("updated_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False))


def downgrade():
    raise RuntimeError("Forward only. Preserve conversations.")
