"""Persistent squad group ordering with member allocations and confirmations."""
import sqlalchemy as sa
from alembic import op

revision = "0004_squad"
down_revision = "0003_genie"


def upgrade():
    op.create_table(
        "squads",
        sa.Column("name", sa.String(80), nullable=False),
        sa.Column("host_id", sa.Uuid(), sa.ForeignKey("users.id"), nullable=False),
        sa.Column("city", sa.String(80), nullable=False),
        sa.Column("restaurant_id", sa.String(4), sa.ForeignKey("restaurants.id"), nullable=True),
        sa.Column("status", sa.String(16), nullable=False),
        sa.Column("version", sa.Integer(), nullable=False),
        sa.Column("checkout_stage", sa.String(16), nullable=False),
        sa.Column("latest_confirmation_id", sa.Uuid(), nullable=True),
        sa.Column("id", sa.Uuid(), nullable=False),
        sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False),
        sa.Column("updated_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False),
        sa.PrimaryKeyConstraint("id"),
        sa.CheckConstraint("status IN ('open', 'placed', 'closed')", name="ck_squads_status"),
        sa.CheckConstraint("checkout_stage IN ('collecting', 'reviewing', 'placed')",
                           name="ck_squads_checkout_stage"),
        sa.CheckConstraint("version > 0", name="ck_squads_version"),
    )
    op.create_index("ix_squads_host_id", "squads", ["host_id"])

    op.create_table(
        "squad_members",
        sa.Column("squad_id", sa.Uuid(), sa.ForeignKey("squads.id"), nullable=False),
        sa.Column("user_id", sa.Uuid(), sa.ForeignKey("users.id"), nullable=False),
        sa.Column("role", sa.String(16), nullable=False),
        sa.Column("status", sa.String(16), nullable=False),
        sa.Column("diet", sa.String(16), nullable=True),
        sa.Column("extra_allergens", sa.JSON(), nullable=True),
        sa.Column("budget_paise", sa.Integer(), nullable=True),
        sa.Column("spice_level", sa.Integer(), nullable=True),
        sa.Column("ready", sa.Boolean(), nullable=False),
        sa.Column("approval_hash", sa.String(64), nullable=True),
        sa.Column("id", sa.Uuid(), nullable=False),
        sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False),
        sa.Column("updated_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False),
        sa.PrimaryKeyConstraint("id"),
        sa.UniqueConstraint("squad_id", "user_id", name="uq_squad_members_squad_user"),
        sa.UniqueConstraint("squad_id", "id", name="uq_squad_members_squad_id"),
        sa.CheckConstraint("role IN ('host', 'member')", name="ck_squad_members_role"),
        sa.CheckConstraint("status IN ('active', 'left', 'removed')", name="ck_squad_members_status"),
        sa.CheckConstraint("diet IS NULL OR diet IN ('veg', 'jain', 'eggetarian', 'nonveg')",
                           name="ck_squad_members_diet"),
        sa.CheckConstraint("budget_paise IS NULL OR budget_paise > 0", name="ck_squad_members_budget"),
        sa.CheckConstraint("spice_level IS NULL OR spice_level BETWEEN 0 AND 5",
                           name="ck_squad_members_spice"),
    )
    op.create_index("ix_squad_members_squad_id", "squad_members", ["squad_id"])
    op.create_index("ix_squad_members_user_id", "squad_members", ["user_id"])

    op.create_table(
        "squad_invitations",
        sa.Column("squad_id", sa.Uuid(), sa.ForeignKey("squads.id"), nullable=False),
        sa.Column("token_hash", sa.String(64), nullable=False, unique=True),
        sa.Column("expires_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("revoked_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("uses", sa.Integer(), nullable=False),
        sa.Column("max_uses", sa.Integer(), nullable=False),
        sa.Column("id", sa.Uuid(), nullable=False),
        sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False),
        sa.Column("updated_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False),
        sa.PrimaryKeyConstraint("id"),
        sa.CheckConstraint("expires_at > created_at", name="ck_squad_invitations_expiry"),
        sa.CheckConstraint("uses >= 0 AND uses <= max_uses AND max_uses > 0 AND max_uses <= 50",
                           name="ck_squad_invitations_uses"),
    )
    op.create_index("ix_squad_invitations_squad_id", "squad_invitations", ["squad_id"])
    op.create_index("ix_squad_invitations_expires_at", "squad_invitations", ["expires_at"])

    op.create_table(
        "squad_cart_items",
        sa.Column("squad_id", sa.Uuid(), nullable=False),
        sa.Column("member_id", sa.Uuid(), nullable=False),
        sa.Column("dish_id", sa.String(5), sa.ForeignKey("dishes.id"), nullable=False),
        sa.Column("quantity", sa.Integer(), nullable=False),
        sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False),
        sa.Column("updated_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False),
        sa.PrimaryKeyConstraint("squad_id", "member_id", "dish_id"),
        sa.ForeignKeyConstraint(["squad_id", "member_id"], ["squad_members.squad_id", "squad_members.id"],
                                name="fk_squad_cart_items_member"),
        sa.CheckConstraint("quantity > 0 AND quantity <= 50", name="ck_squad_cart_items_quantity"),
    )

    op.create_table(
        "squad_checkout_confirmations",
        sa.Column("squad_id", sa.Uuid(), sa.ForeignKey("squads.id"), nullable=False),
        sa.Column("host_id", sa.Uuid(), sa.ForeignKey("users.id"), nullable=False),
        sa.Column("squad_version", sa.Integer(), nullable=False),
        sa.Column("snapshot_hash", sa.String(64), nullable=False),
        sa.Column("amount_paise", sa.Integer(), nullable=False),
        sa.Column("expires_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("consumed_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("requires_extra_approval", sa.Boolean(), nullable=False),
        sa.Column("challenge_hash", sa.String(64), nullable=True),
        sa.Column("extra_approved_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("id", sa.Uuid(), nullable=False),
        sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False),
        sa.Column("updated_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False),
        sa.PrimaryKeyConstraint("id"),
        sa.UniqueConstraint("id", "squad_id", name="uq_squad_checkout_confirmations_id_squad"),
        sa.CheckConstraint("amount_paise > 0 AND squad_version > 0",
                           name="ck_squad_checkout_confirmations_amount"),
        sa.CheckConstraint("requires_extra_approval = (amount_paise > 200000)",
                           name="ck_squad_checkout_confirmations_extra"),
        sa.CheckConstraint("expires_at > created_at AND (consumed_at IS NULL OR consumed_at < expires_at)",
                           name="ck_squad_checkout_confirmations_expiry"),
    )
    op.create_index("ix_squad_checkout_confirmations_squad_id", "squad_checkout_confirmations", ["squad_id"])
    op.create_index("ix_squad_checkout_confirmations_expires_at", "squad_checkout_confirmations", ["expires_at"])

    op.alter_column("orders", "confirmation_id", existing_type=sa.Uuid(), nullable=True)
    op.add_column("orders", sa.Column("squad_id", sa.Uuid(), nullable=True))
    op.add_column("orders", sa.Column("squad_confirmation_id", sa.Uuid(), nullable=True))
    op.create_unique_constraint("uq_orders_squad_id", "orders", ["squad_id"])
    op.create_unique_constraint("uq_orders_squad_confirmation_id", "orders", ["squad_confirmation_id"])
    op.create_foreign_key("fk_orders_squad_id", "orders", "squads", ["squad_id"], ["id"])
    op.create_foreign_key("fk_orders_squad_confirmation", "orders", "squad_checkout_confirmations",
                          ["squad_confirmation_id", "squad_id"], ["id", "squad_id"])
    op.create_check_constraint(
        "ck_orders_confirmation_kind",
        "orders",
        "(confirmation_id IS NOT NULL AND squad_confirmation_id IS NULL AND squad_id IS NULL) OR "
        "(confirmation_id IS NULL AND squad_confirmation_id IS NOT NULL AND squad_id IS NOT NULL)",
    )

    op.create_table(
        "squad_cancel_confirmations",
        sa.Column("squad_id", sa.Uuid(), sa.ForeignKey("squads.id"), nullable=False),
        sa.Column("order_id", sa.Uuid(), sa.ForeignKey("orders.id"), nullable=False),
        sa.Column("host_id", sa.Uuid(), sa.ForeignKey("users.id"), nullable=False),
        sa.Column("order_status", sa.String(16), nullable=False),
        sa.Column("expires_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("consumed_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("id", sa.Uuid(), nullable=False),
        sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False),
        sa.Column("updated_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False),
        sa.PrimaryKeyConstraint("id"),
        sa.CheckConstraint("order_status IN ('PLACED', 'ACCEPTED', 'PREPARING', 'OUT_FOR_DELIVERY', "
                           "'DELIVERED', 'CANCELLED')", name="ck_squad_cancel_confirmations_status"),
        sa.CheckConstraint("expires_at > created_at AND (consumed_at IS NULL OR consumed_at < expires_at)",
                           name="ck_squad_cancel_confirmations_expiry"),
    )
    op.create_index("ix_squad_cancel_confirmations_squad_id", "squad_cancel_confirmations", ["squad_id"])
    op.create_index("ix_squad_cancel_confirmations_order_id", "squad_cancel_confirmations", ["order_id"])
    op.create_index("ix_squad_cancel_confirmations_expires_at", "squad_cancel_confirmations", ["expires_at"])

    op.create_table(
        "squad_order_allocations",
        sa.Column("order_id", sa.Uuid(), sa.ForeignKey("orders.id"), nullable=False),
        sa.Column("member_id", sa.Uuid(), sa.ForeignKey("squad_members.id"), nullable=False),
        sa.Column("display_name_snapshot", sa.String(100), nullable=False),
        sa.Column("subtotal_paise", sa.Integer(), nullable=False),
        sa.Column("delivery_share_paise", sa.Integer(), nullable=False),
        sa.Column("share_paise", sa.Integer(), nullable=False),
        sa.Column("budget_paise", sa.Integer(), nullable=False),
        sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False),
        sa.Column("updated_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False),
        sa.PrimaryKeyConstraint("order_id", "member_id"),
        sa.CheckConstraint("subtotal_paise > 0 AND delivery_share_paise >= 0 AND share_paise > 0",
                           name="ck_squad_allocations_amounts"),
        sa.CheckConstraint("budget_paise > 0", name="ck_squad_allocations_budget"),
        sa.CheckConstraint("share_paise = subtotal_paise + delivery_share_paise",
                           name="ck_squad_allocations_sum"),
    )

    op.create_table(
        "squad_order_items",
        sa.Column("order_id", sa.Uuid(), sa.ForeignKey("orders.id"), nullable=False),
        sa.Column("member_id", sa.Uuid(), sa.ForeignKey("squad_members.id"), nullable=False),
        sa.Column("dish_id", sa.String(5), sa.ForeignKey("dishes.id"), nullable=False),
        sa.Column("name_snapshot", sa.String(), nullable=False),
        sa.Column("unit_price_paise", sa.Integer(), nullable=False),
        sa.Column("quantity", sa.Integer(), nullable=False),
        sa.Column("subtotal_paise", sa.Integer(), nullable=False),
        sa.Column("id", sa.Uuid(), nullable=False),
        sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False),
        sa.Column("updated_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False),
        sa.PrimaryKeyConstraint("id"),
        sa.UniqueConstraint("order_id", "member_id", "dish_id", name="uq_squad_order_items_member_dish"),
        sa.CheckConstraint("unit_price_paise > 0 AND quantity > 0", name="ck_squad_order_items_amounts"),
        sa.CheckConstraint("subtotal_paise = unit_price_paise * quantity", name="ck_squad_order_items_sum"),
    )
    op.create_index("ix_squad_order_items_order_id", "squad_order_items", ["order_id"])
    op.create_index("ix_squad_order_items_member_id", "squad_order_items", ["member_id"])


def downgrade():
    raise RuntimeError("Forward only. Preserve squad data.")
