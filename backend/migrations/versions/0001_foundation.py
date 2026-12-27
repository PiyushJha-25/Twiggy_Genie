"""Initial identity, catalogue and order storage. Forward-only to protect live data."""
from alembic import op

revision = "0001_foundation"
down_revision = None
branch_labels = None
depends_on = None


def upgrade():
    op.execute("""
CREATE TABLE restaurants (
	id VARCHAR(4) NOT NULL, 
	name VARCHAR NOT NULL, 
	city VARCHAR NOT NULL, 
	cuisine VARCHAR NOT NULL, 
	description TEXT NOT NULL, 
	lat FLOAT NOT NULL, 
	lng FLOAT NOT NULL, 
	rating FLOAT NOT NULL, 
	open_hours VARCHAR NOT NULL, 
	is_open BOOLEAN NOT NULL, 
	price_band INTEGER NOT NULL, 
	created_at TIMESTAMP WITH TIME ZONE DEFAULT now() NOT NULL, 
	updated_at TIMESTAMP WITH TIME ZONE DEFAULT now() NOT NULL, 
	PRIMARY KEY (id), 
	CHECK (lat BETWEEN -90 AND 90 AND lng BETWEEN -180 AND 180), 
	CHECK (rating BETWEEN 0 AND 5 AND price_band BETWEEN 1 AND 4)
)
""")
    op.execute("CREATE INDEX ix_restaurants_city ON restaurants (city)")
    op.execute("CREATE INDEX ix_restaurants_cuisine ON restaurants (cuisine)")
    op.execute("CREATE INDEX ix_restaurants_name ON restaurants (name)")
    op.execute("""
CREATE TABLE users (
	email VARCHAR(254), 
	password_hash TEXT, 
	is_evaluation BOOLEAN NOT NULL, 
	id UUID NOT NULL, 
	created_at TIMESTAMP WITH TIME ZONE DEFAULT now() NOT NULL, 
	updated_at TIMESTAMP WITH TIME ZONE DEFAULT now() NOT NULL, 
	PRIMARY KEY (id), 
	CHECK ((is_evaluation AND email IS NULL AND password_hash IS NULL) OR (NOT is_evaluation AND email IS NOT NULL AND password_hash IS NOT NULL)), 
	CHECK (email = lower(email)), 
	UNIQUE (email)
)
""")
    op.execute("""
CREATE TABLE carts (
	user_id UUID NOT NULL, 
	version INTEGER NOT NULL, 
	id UUID NOT NULL, 
	created_at TIMESTAMP WITH TIME ZONE DEFAULT now() NOT NULL, 
	updated_at TIMESTAMP WITH TIME ZONE DEFAULT now() NOT NULL, 
	PRIMARY KEY (id), 
	UNIQUE (id, user_id), 
	CHECK (version > 0), 
	UNIQUE (user_id), 
	FOREIGN KEY(user_id) REFERENCES users (id)
)
""")
    op.execute("""
CREATE TABLE delivery_addresses (
	user_id UUID NOT NULL, 
	city VARCHAR(80) NOT NULL, 
	delivery_address VARCHAR(500), 
	is_default BOOLEAN NOT NULL, 
	id UUID NOT NULL, 
	created_at TIMESTAMP WITH TIME ZONE DEFAULT now() NOT NULL, 
	updated_at TIMESTAMP WITH TIME ZONE DEFAULT now() NOT NULL, 
	PRIMARY KEY (id), 
	FOREIGN KEY(user_id) REFERENCES users (id)
)
""")
    op.execute("CREATE INDEX ix_delivery_addresses_user_id ON delivery_addresses (user_id)")
    op.execute("CREATE UNIQUE INDEX one_default_address ON delivery_addresses (user_id) WHERE is_default IS true")
    op.execute("""
CREATE TABLE dishes (
	id VARCHAR(5) NOT NULL, 
	restaurant_id VARCHAR(4) NOT NULL, 
	name VARCHAR NOT NULL, 
	veg_type VARCHAR NOT NULL, 
	jain_friendly BOOLEAN NOT NULL, 
	spice_level INTEGER NOT NULL, 
	price_paise INTEGER NOT NULL, 
	prep_minutes INTEGER NOT NULL, 
	rating FLOAT NOT NULL, 
	created_at TIMESTAMP WITH TIME ZONE DEFAULT now() NOT NULL, 
	updated_at TIMESTAMP WITH TIME ZONE DEFAULT now() NOT NULL, 
	PRIMARY KEY (id), 
	CHECK (veg_type IN ('veg', 'egg', 'nonveg')), 
	CHECK (NOT jain_friendly OR veg_type = 'veg'), 
	CHECK (spice_level BETWEEN 0 AND 5 AND rating BETWEEN 0 AND 5), 
	CHECK (price_paise > 0 AND prep_minutes > 0), 
	FOREIGN KEY(restaurant_id) REFERENCES restaurants (id)
)
""")
    op.execute("CREATE INDEX ix_dishes_name ON dishes (name)")
    op.execute("CREATE INDEX ix_dishes_price_paise ON dishes (price_paise)")
    op.execute("CREATE INDEX ix_dishes_restaurant_id ON dishes (restaurant_id)")
    op.execute("""
CREATE TABLE user_profiles (
	user_id UUID NOT NULL, 
	full_name VARCHAR(100), 
	diet VARCHAR(16), 
	budget_paise INTEGER, 
	spice_level INTEGER, 
	language VARCHAR(32) NOT NULL, 
	version INTEGER NOT NULL, 
	created_at TIMESTAMP WITH TIME ZONE DEFAULT now() NOT NULL, 
	updated_at TIMESTAMP WITH TIME ZONE DEFAULT now() NOT NULL, 
	PRIMARY KEY (user_id), 
	CHECK (diet IN ('veg', 'jain', 'eggetarian', 'nonveg')), 
	CHECK (budget_paise > 0 AND version > 0), 
	CHECK (spice_level BETWEEN 0 AND 5), 
	FOREIGN KEY(user_id) REFERENCES users (id)
)
""")
    op.execute("""
CREATE TABLE cart_items (
	cart_id UUID NOT NULL, 
	dish_id VARCHAR(5) NOT NULL, 
	quantity INTEGER NOT NULL, 
	created_at TIMESTAMP WITH TIME ZONE DEFAULT now() NOT NULL, 
	updated_at TIMESTAMP WITH TIME ZONE DEFAULT now() NOT NULL, 
	PRIMARY KEY (cart_id, dish_id), 
	CHECK (quantity > 0), 
	FOREIGN KEY(cart_id) REFERENCES carts (id), 
	FOREIGN KEY(dish_id) REFERENCES dishes (id)
)
""")
    op.execute("""
CREATE TABLE dish_allergens (
	dish_id VARCHAR(5) NOT NULL, 
	label VARCHAR(32) NOT NULL, 
	created_at TIMESTAMP WITH TIME ZONE DEFAULT now() NOT NULL, 
	updated_at TIMESTAMP WITH TIME ZONE DEFAULT now() NOT NULL, 
	PRIMARY KEY (dish_id, label), 
	CHECK (label IN ('dairy', 'egg', 'gluten', 'peanut', 'shellfish', 'soy', 'tree_nut')), 
	FOREIGN KEY(dish_id) REFERENCES dishes (id)
)
""")
    op.execute("CREATE INDEX ix_dish_allergens_label ON dish_allergens (label)")
    op.execute("""
CREATE TABLE order_confirmations (
	user_id UUID NOT NULL, 
	cart_id UUID NOT NULL, 
	cart_version INTEGER NOT NULL, 
	profile_version INTEGER NOT NULL, 
	snapshot_hash VARCHAR(64) NOT NULL, 
	amount_paise INTEGER NOT NULL, 
	expires_at TIMESTAMP WITH TIME ZONE NOT NULL, 
	consumed_at TIMESTAMP WITH TIME ZONE, 
	requires_extra_approval BOOLEAN NOT NULL, 
	extra_approved_at TIMESTAMP WITH TIME ZONE, 
	id UUID NOT NULL, 
	created_at TIMESTAMP WITH TIME ZONE DEFAULT now() NOT NULL, 
	updated_at TIMESTAMP WITH TIME ZONE DEFAULT now() NOT NULL, 
	PRIMARY KEY (id), 
	FOREIGN KEY(cart_id, user_id) REFERENCES carts (id, user_id), 
	UNIQUE (id, user_id), 
	CHECK (amount_paise > 0 AND cart_version > 0 AND profile_version > 0), 
	CHECK (requires_extra_approval = (amount_paise > 200000)), 
	CHECK (expires_at > created_at AND (consumed_at IS NULL OR consumed_at < expires_at)), 
	FOREIGN KEY(user_id) REFERENCES users (id)
)
""")
    op.execute("CREATE INDEX confirmation_owner_cart ON order_confirmations (user_id, cart_id)")
    op.execute("CREATE INDEX ix_order_confirmations_expires_at ON order_confirmations (expires_at)")
    op.execute("""
CREATE TABLE profile_allergens (
	user_id UUID NOT NULL, 
	label VARCHAR(32) NOT NULL, 
	created_at TIMESTAMP WITH TIME ZONE DEFAULT now() NOT NULL, 
	updated_at TIMESTAMP WITH TIME ZONE DEFAULT now() NOT NULL, 
	PRIMARY KEY (user_id, label), 
	CHECK (label IN ('dairy', 'egg', 'gluten', 'peanut', 'shellfish', 'soy', 'tree_nut')), 
	FOREIGN KEY(user_id) REFERENCES user_profiles (user_id)
)
""")
    op.execute("""
CREATE TABLE orders (
	user_id UUID NOT NULL, 
	restaurant_id VARCHAR(4) NOT NULL, 
	confirmation_id UUID NOT NULL, 
	placement_key VARCHAR(100) NOT NULL, 
	address_snapshot VARCHAR NOT NULL, 
	total_paise INTEGER NOT NULL, 
	status VARCHAR NOT NULL, 
	id UUID NOT NULL, 
	created_at TIMESTAMP WITH TIME ZONE DEFAULT now() NOT NULL, 
	updated_at TIMESTAMP WITH TIME ZONE DEFAULT now() NOT NULL, 
	PRIMARY KEY (id), 
	FOREIGN KEY(confirmation_id, user_id) REFERENCES order_confirmations (id, user_id), 
	UNIQUE (user_id, placement_key), 
	CHECK (status IN ('PLACED', 'ACCEPTED', 'PREPARING', 'OUT_FOR_DELIVERY', 'DELIVERED', 'CANCELLED')), 
	CHECK (total_paise > 0), 
	FOREIGN KEY(user_id) REFERENCES users (id), 
	FOREIGN KEY(restaurant_id) REFERENCES restaurants (id), 
	UNIQUE (confirmation_id)
)
""")
    op.execute("CREATE INDEX ix_orders_user_id ON orders (user_id)")
    op.execute("""
CREATE TABLE order_items (
	order_id UUID NOT NULL, 
	dish_id VARCHAR(5) NOT NULL, 
	name_snapshot VARCHAR NOT NULL, 
	unit_price_paise INTEGER NOT NULL, 
	quantity INTEGER NOT NULL, 
	created_at TIMESTAMP WITH TIME ZONE DEFAULT now() NOT NULL, 
	updated_at TIMESTAMP WITH TIME ZONE DEFAULT now() NOT NULL, 
	PRIMARY KEY (order_id, dish_id), 
	CHECK (unit_price_paise > 0 AND quantity > 0), 
	FOREIGN KEY(order_id) REFERENCES orders (id), 
	FOREIGN KEY(dish_id) REFERENCES dishes (id)
)
""")
    op.execute("""
CREATE TABLE order_status_events (
	order_id UUID NOT NULL, 
	status VARCHAR NOT NULL, 
	id UUID NOT NULL, 
	created_at TIMESTAMP WITH TIME ZONE DEFAULT now() NOT NULL, 
	updated_at TIMESTAMP WITH TIME ZONE DEFAULT now() NOT NULL, 
	PRIMARY KEY (id), 
	CHECK (status IN ('PLACED', 'ACCEPTED', 'PREPARING', 'OUT_FOR_DELIVERY', 'DELIVERED', 'CANCELLED')), 
	UNIQUE (order_id, status), 
	FOREIGN KEY(order_id) REFERENCES orders (id)
)
""")
    op.execute("CREATE INDEX ix_order_status_events_order_id ON order_status_events (order_id)")

def downgrade():
    raise RuntimeError("Initial tables may contain user data. Use a reviewed forward migration.")
