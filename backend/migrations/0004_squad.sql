BEGIN;

-- Running upgrade 0003_genie -> 0004_squad

CREATE TABLE squads (
    name VARCHAR(80) NOT NULL, 
    host_id UUID NOT NULL, 
    city VARCHAR(80) NOT NULL, 
    restaurant_id VARCHAR(4), 
    status VARCHAR(16) NOT NULL, 
    version INTEGER NOT NULL, 
    checkout_stage VARCHAR(16) NOT NULL, 
    latest_confirmation_id UUID, 
    id UUID NOT NULL, 
    created_at TIMESTAMP WITH TIME ZONE DEFAULT now() NOT NULL, 
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT now() NOT NULL, 
    PRIMARY KEY (id), 
    CONSTRAINT ck_squads_status CHECK (status IN ('open', 'placed', 'closed')), 
    CONSTRAINT ck_squads_checkout_stage CHECK (checkout_stage IN ('collecting', 'reviewing', 'placed')), 
    CONSTRAINT ck_squads_version CHECK (version > 0), 
    FOREIGN KEY(host_id) REFERENCES users (id), 
    FOREIGN KEY(restaurant_id) REFERENCES restaurants (id)
);

CREATE INDEX ix_squads_host_id ON squads (host_id);

CREATE TABLE squad_members (
    squad_id UUID NOT NULL, 
    user_id UUID NOT NULL, 
    role VARCHAR(16) NOT NULL, 
    status VARCHAR(16) NOT NULL, 
    diet VARCHAR(16), 
    extra_allergens JSON, 
    budget_paise INTEGER, 
    spice_level INTEGER, 
    ready BOOLEAN NOT NULL, 
    approval_hash VARCHAR(64), 
    id UUID NOT NULL, 
    created_at TIMESTAMP WITH TIME ZONE DEFAULT now() NOT NULL, 
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT now() NOT NULL, 
    PRIMARY KEY (id), 
    CONSTRAINT uq_squad_members_squad_user UNIQUE (squad_id, user_id), 
    CONSTRAINT uq_squad_members_squad_id UNIQUE (squad_id, id), 
    CONSTRAINT ck_squad_members_role CHECK (role IN ('host', 'member')), 
    CONSTRAINT ck_squad_members_status CHECK (status IN ('active', 'left', 'removed')), 
    CONSTRAINT ck_squad_members_diet CHECK (diet IS NULL OR diet IN ('veg', 'jain', 'eggetarian', 'nonveg')), 
    CONSTRAINT ck_squad_members_budget CHECK (budget_paise IS NULL OR budget_paise > 0), 
    CONSTRAINT ck_squad_members_spice CHECK (spice_level IS NULL OR spice_level BETWEEN 0 AND 5), 
    FOREIGN KEY(squad_id) REFERENCES squads (id), 
    FOREIGN KEY(user_id) REFERENCES users (id)
);

CREATE INDEX ix_squad_members_squad_id ON squad_members (squad_id);

CREATE INDEX ix_squad_members_user_id ON squad_members (user_id);

CREATE TABLE squad_invitations (
    squad_id UUID NOT NULL, 
    token_hash VARCHAR(64) NOT NULL, 
    expires_at TIMESTAMP WITH TIME ZONE NOT NULL, 
    revoked_at TIMESTAMP WITH TIME ZONE, 
    uses INTEGER NOT NULL, 
    max_uses INTEGER NOT NULL, 
    id UUID NOT NULL, 
    created_at TIMESTAMP WITH TIME ZONE DEFAULT now() NOT NULL, 
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT now() NOT NULL, 
    PRIMARY KEY (id), 
    CONSTRAINT ck_squad_invitations_expiry CHECK (expires_at > created_at), 
    CONSTRAINT ck_squad_invitations_uses CHECK (uses >= 0 AND uses <= max_uses AND max_uses > 0 AND max_uses <= 50), 
    FOREIGN KEY(squad_id) REFERENCES squads (id), 
    UNIQUE (token_hash)
);

CREATE INDEX ix_squad_invitations_squad_id ON squad_invitations (squad_id);

CREATE INDEX ix_squad_invitations_expires_at ON squad_invitations (expires_at);

CREATE TABLE squad_cart_items (
    squad_id UUID NOT NULL, 
    member_id UUID NOT NULL, 
    dish_id VARCHAR(5) NOT NULL, 
    quantity INTEGER NOT NULL, 
    created_at TIMESTAMP WITH TIME ZONE DEFAULT now() NOT NULL, 
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT now() NOT NULL, 
    PRIMARY KEY (squad_id, member_id, dish_id), 
    CONSTRAINT fk_squad_cart_items_member FOREIGN KEY(squad_id, member_id) REFERENCES squad_members (squad_id, id), 
    CONSTRAINT ck_squad_cart_items_quantity CHECK (quantity > 0 AND quantity <= 50), 
    FOREIGN KEY(dish_id) REFERENCES dishes (id)
);

CREATE TABLE squad_checkout_confirmations (
    squad_id UUID NOT NULL, 
    host_id UUID NOT NULL, 
    squad_version INTEGER NOT NULL, 
    snapshot_hash VARCHAR(64) NOT NULL, 
    amount_paise INTEGER NOT NULL, 
    expires_at TIMESTAMP WITH TIME ZONE NOT NULL, 
    consumed_at TIMESTAMP WITH TIME ZONE, 
    requires_extra_approval BOOLEAN NOT NULL, 
    challenge_hash VARCHAR(64), 
    extra_approved_at TIMESTAMP WITH TIME ZONE, 
    id UUID NOT NULL, 
    created_at TIMESTAMP WITH TIME ZONE DEFAULT now() NOT NULL, 
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT now() NOT NULL, 
    PRIMARY KEY (id), 
    CONSTRAINT uq_squad_checkout_confirmations_id_squad UNIQUE (id, squad_id), 
    CONSTRAINT ck_squad_checkout_confirmations_amount CHECK (amount_paise > 0 AND squad_version > 0), 
    CONSTRAINT ck_squad_checkout_confirmations_extra CHECK (requires_extra_approval = (amount_paise > 200000)), 
    CONSTRAINT ck_squad_checkout_confirmations_expiry CHECK (expires_at > created_at AND (consumed_at IS NULL OR consumed_at < expires_at)), 
    FOREIGN KEY(squad_id) REFERENCES squads (id), 
    FOREIGN KEY(host_id) REFERENCES users (id)
);

CREATE INDEX ix_squad_checkout_confirmations_squad_id ON squad_checkout_confirmations (squad_id);

CREATE INDEX ix_squad_checkout_confirmations_expires_at ON squad_checkout_confirmations (expires_at);

ALTER TABLE orders ALTER COLUMN confirmation_id DROP NOT NULL;

ALTER TABLE orders ADD COLUMN squad_id UUID;

ALTER TABLE orders ADD COLUMN squad_confirmation_id UUID;

ALTER TABLE orders ADD CONSTRAINT uq_orders_squad_id UNIQUE (squad_id);

ALTER TABLE orders ADD CONSTRAINT uq_orders_squad_confirmation_id UNIQUE (squad_confirmation_id);

ALTER TABLE orders ADD CONSTRAINT fk_orders_squad_id FOREIGN KEY(squad_id) REFERENCES squads (id);

ALTER TABLE orders ADD CONSTRAINT fk_orders_squad_confirmation FOREIGN KEY(squad_confirmation_id, squad_id) REFERENCES squad_checkout_confirmations (id, squad_id);

ALTER TABLE orders ADD CONSTRAINT ck_orders_confirmation_kind CHECK ((confirmation_id IS NOT NULL AND squad_confirmation_id IS NULL AND squad_id IS NULL) OR (confirmation_id IS NULL AND squad_confirmation_id IS NOT NULL AND squad_id IS NOT NULL));

CREATE TABLE squad_cancel_confirmations (
    squad_id UUID NOT NULL, 
    order_id UUID NOT NULL, 
    host_id UUID NOT NULL, 
    order_status VARCHAR(16) NOT NULL, 
    expires_at TIMESTAMP WITH TIME ZONE NOT NULL, 
    consumed_at TIMESTAMP WITH TIME ZONE, 
    id UUID NOT NULL, 
    created_at TIMESTAMP WITH TIME ZONE DEFAULT now() NOT NULL, 
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT now() NOT NULL, 
    PRIMARY KEY (id), 
    CONSTRAINT ck_squad_cancel_confirmations_status CHECK (order_status IN ('PLACED', 'ACCEPTED', 'PREPARING', 'OUT_FOR_DELIVERY', 'DELIVERED', 'CANCELLED')), 
    CONSTRAINT ck_squad_cancel_confirmations_expiry CHECK (expires_at > created_at AND (consumed_at IS NULL OR consumed_at < expires_at)), 
    FOREIGN KEY(squad_id) REFERENCES squads (id), 
    FOREIGN KEY(order_id) REFERENCES orders (id), 
    FOREIGN KEY(host_id) REFERENCES users (id)
);

CREATE INDEX ix_squad_cancel_confirmations_squad_id ON squad_cancel_confirmations (squad_id);

CREATE INDEX ix_squad_cancel_confirmations_order_id ON squad_cancel_confirmations (order_id);

CREATE INDEX ix_squad_cancel_confirmations_expires_at ON squad_cancel_confirmations (expires_at);

CREATE TABLE squad_order_allocations (
    order_id UUID NOT NULL, 
    member_id UUID NOT NULL, 
    display_name_snapshot VARCHAR(100) NOT NULL, 
    subtotal_paise INTEGER NOT NULL, 
    delivery_share_paise INTEGER NOT NULL, 
    share_paise INTEGER NOT NULL, 
    budget_paise INTEGER NOT NULL, 
    created_at TIMESTAMP WITH TIME ZONE DEFAULT now() NOT NULL, 
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT now() NOT NULL, 
    PRIMARY KEY (order_id, member_id), 
    CONSTRAINT ck_squad_allocations_amounts CHECK (subtotal_paise > 0 AND delivery_share_paise >= 0 AND share_paise > 0), 
    CONSTRAINT ck_squad_allocations_budget CHECK (budget_paise > 0), 
    CONSTRAINT ck_squad_allocations_sum CHECK (share_paise = subtotal_paise + delivery_share_paise), 
    FOREIGN KEY(order_id) REFERENCES orders (id), 
    FOREIGN KEY(member_id) REFERENCES squad_members (id)
);

CREATE TABLE squad_order_items (
    order_id UUID NOT NULL, 
    member_id UUID NOT NULL, 
    dish_id VARCHAR(5) NOT NULL, 
    name_snapshot VARCHAR NOT NULL, 
    unit_price_paise INTEGER NOT NULL, 
    quantity INTEGER NOT NULL, 
    subtotal_paise INTEGER NOT NULL, 
    id UUID NOT NULL, 
    created_at TIMESTAMP WITH TIME ZONE DEFAULT now() NOT NULL, 
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT now() NOT NULL, 
    PRIMARY KEY (id), 
    CONSTRAINT uq_squad_order_items_member_dish UNIQUE (order_id, member_id, dish_id), 
    CONSTRAINT ck_squad_order_items_amounts CHECK (unit_price_paise > 0 AND quantity > 0), 
    CONSTRAINT ck_squad_order_items_sum CHECK (subtotal_paise = unit_price_paise * quantity), 
    FOREIGN KEY(order_id) REFERENCES orders (id), 
    FOREIGN KEY(member_id) REFERENCES squad_members (id), 
    FOREIGN KEY(dish_id) REFERENCES dishes (id)
);

CREATE INDEX ix_squad_order_items_order_id ON squad_order_items (order_id);

CREATE INDEX ix_squad_order_items_member_id ON squad_order_items (member_id);

UPDATE twiggy_alembic_version SET version_num='0004_squad' WHERE twiggy_alembic_version.version_num = '0003_genie';

COMMIT;

