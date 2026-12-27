"""Persistent customer feedback for delivered orders."""
import sqlalchemy as sa
from alembic import op

revision = "0006_feedback"
down_revision = "0005_address_labels"


def upgrade():
    op.create_table(
        "order_feedback",
        sa.Column("order_id", sa.Uuid(), sa.ForeignKey("orders.id"), primary_key=True),
        sa.Column("user_id", sa.Uuid(), sa.ForeignKey("users.id"), nullable=False),
        sa.Column("overall", sa.Integer(), nullable=True),
        sa.Column("food", sa.Integer(), nullable=True),
        sa.Column("delivery", sa.Integer(), nullable=True),
        sa.Column("dish_ratings", sa.JSON(), nullable=False),
        sa.Column("tags", sa.JSON(), nullable=False),
        sa.Column("review", sa.String(1000), nullable=True),
        sa.Column("dismissed_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False),
        sa.Column("updated_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False),
        sa.CheckConstraint("(overall IS NULL AND food IS NULL AND delivery IS NULL) OR "
                           "(overall BETWEEN 1 AND 5 AND food BETWEEN 1 AND 5 AND delivery BETWEEN 1 AND 5)",
                           name="ck_order_feedback_scores"),
    )
    op.create_index("ix_order_feedback_user_id", "order_feedback", ["user_id"])


def downgrade():
    raise RuntimeError("Forward only. Preserve customer feedback.")
