-- =====================================================
-- KIMOXA — schema.sql : SOURCE DE VÉRITÉ
-- Consolidé le 2026-12-08 à partir de Neon + migrations 001 à 042
-- + migration 001 intégrée (marquée [M001])
-- + migrations 002 à 042 intégrées selon l'état canonique du projet
-- Règle : tout changement futur = fichier dans migrations/
-- =====================================================

-- ---------- USERS ----------
CREATE TABLE users (
  id SERIAL PRIMARY KEY,
  email VARCHAR NOT NULL,
  password_hash VARCHAR NOT NULL,
  full_name VARCHAR NOT NULL,
  phone VARCHAR,
  role VARCHAR NOT NULL DEFAULT 'buyer',
  created_at TIMESTAMP NOT NULL DEFAULT now(),
  first_name VARCHAR,
  last_name VARCHAR,
  date_of_birth DATE,
  nationality VARCHAR,
  country_of_residence VARCHAR,
  status TEXT NOT NULL DEFAULT 'active',
  email_verified_at TIMESTAMP,
  token_version INTEGER NOT NULL DEFAULT 0,
  CONSTRAINT users_email_key UNIQUE (email),
  CONSTRAINT users_role_check CHECK (role IN ('buyer','vendor','admin'))
);

-- ---------- ADDRESSES ----------
CREATE TABLE addresses (
  id SERIAL PRIMARY KEY,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  libelle VARCHAR NOT NULL,
  adresse_texte TEXT NOT NULL,
  phone VARCHAR,
  par_defaut BOOLEAN NOT NULL DEFAULT false,
  created_at TIMESTAMP NOT NULL DEFAULT now(),
  latitude NUMERIC,
  longitude NUMERIC
);
CREATE INDEX idx_addresses_user_id ON addresses(user_id);

-- ---------- CATEGORIES ----------
CREATE TABLE categories (
  id SERIAL PRIMARY KEY,
  name VARCHAR NOT NULL,
  slug VARCHAR NOT NULL,
  parent_id INTEGER REFERENCES categories(id),
  emoji VARCHAR,
  sort_order INTEGER NOT NULL DEFAULT 0,
  CONSTRAINT categories_slug_key UNIQUE (slug)
);
CREATE INDEX idx_categories_parent ON categories(parent_id);

-- ---------- SHOPS ----------
CREATE TABLE shops (
  id SERIAL PRIMARY KEY,
  vendor_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  name VARCHAR NOT NULL,
  description TEXT,
  status VARCHAR NOT NULL DEFAULT 'active',
  created_at TIMESTAMP NOT NULL DEFAULT now(),
  mobile_money_number VARCHAR,
  mobile_money_operator VARCHAR,  -- DEPRECATED : conservé pour compat, lire mobile_money_provider
  id_document_type VARCHAR,
  id_document_number TEXT,
  id_document_number_last4 VARCHAR(4),
  rejection_reason TEXT,
  verified_at TIMESTAMP,
  city VARCHAR,
  main_category_id INTEGER REFERENCES categories(id),
  id_document_url TEXT,
  mobile_money_provider TEXT,
  delivers_own_orders BOOLEAN NOT NULL DEFAULT false,
  delivery_fee NUMERIC(10,2) DEFAULT 0,
  offers_delivery BOOLEAN NOT NULL DEFAULT false,
  offers_pickup BOOLEAN NOT NULL DEFAULT true,
  legal_entity_type VARCHAR(24),
  activity_nature VARCHAR(24),
  activity_description TEXT,
  business_name VARCHAR(200),
  business_address TEXT,
  is_regulated_activity BOOLEAN NOT NULL DEFAULT FALSE,
  regulated_activity_details TEXT,
  rccm_number VARCHAR(100),
  ifu_number VARCHAR(100),
  professional_authorization_type VARCHAR(120),
  professional_authorization_number VARCHAR(120),
  professional_authorization_expires_at DATE,
  identity_verification_status VARCHAR(24) NOT NULL DEFAULT 'not_started',
  identity_profile_submitted_at TIMESTAMPTZ,
  identity_reviewed_at TIMESTAMPTZ,
  identity_reviewed_by INTEGER REFERENCES users(id) ON DELETE SET NULL,
  identity_review_note TEXT,
  public_seller_information_acknowledged BOOLEAN NOT NULL DEFAULT FALSE,
  public_seller_information_acknowledged_at TIMESTAMPTZ,
  CONSTRAINT shops_public_seller_information_acknowledgement_check CHECK (
    (public_seller_information_acknowledged = FALSE AND public_seller_information_acknowledged_at IS NULL)
    OR
    (public_seller_information_acknowledged = TRUE AND public_seller_information_acknowledged_at IS NOT NULL)
  ),
  CONSTRAINT shops_legal_entity_type_check CHECK (legal_entity_type IS NULL OR legal_entity_type IN ('individual','company')),
  CONSTRAINT shops_activity_nature_check CHECK (activity_nature IS NULL OR activity_nature IN ('non_professional','professional','to_review')),
  CONSTRAINT shops_identity_verification_status_check CHECK (identity_verification_status IN ('not_started','pending','needs_information','verified','restricted','rejected','legacy_review')),
  CONSTRAINT shops_status_check CHECK (status IN ('pending','active','suspended','rejected')),
  CONSTRAINT shops_mobile_money_operator_check CHECK (mobile_money_operator IN ('orange_money','moov_money')),
  CONSTRAINT shops_mobile_money_provider_check CHECK (mobile_money_provider IN ('orange_money','moov_money')) -- [M001]
);
CREATE INDEX idx_shops_offers_delivery ON shops(offers_delivery) WHERE offers_delivery = true;
CREATE INDEX idx_shops_offers_pickup ON shops(offers_pickup) WHERE offers_pickup = true;
CREATE UNIQUE INDEX idx_shops_vendor_unique ON shops(vendor_id);

-- ---------- PRIVATE SELLER VERIFICATION DOCUMENTS ----------
CREATE TABLE shop_verification_documents (
  id BIGSERIAL PRIMARY KEY,
  shop_id INTEGER NOT NULL REFERENCES shops(id) ON DELETE CASCADE,
  document_type VARCHAR(40) NOT NULL
    CHECK (document_type IN ('identity','business_registration','tax_registration','activity_authorization','other')),
  document_subtype VARCHAR(40),
  document_reference TEXT,
  document_reference_last4 VARCHAR(4),
  storage_path TEXT NOT NULL UNIQUE,
  content_type VARCHAR(80) NOT NULL
    CHECK (content_type IN ('image/jpeg','image/png','image/webp','application/pdf')),
  size_bytes INTEGER NOT NULL CHECK (size_bytes BETWEEN 12 AND 5242880),
  original_filename VARCHAR(180),
  status VARCHAR(20) NOT NULL DEFAULT 'pending'
    CHECK (status IN ('pending','approved','rejected','superseded')),
  uploaded_by INTEGER NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
  uploaded_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  reviewed_by INTEGER REFERENCES users(id) ON DELETE SET NULL,
  reviewed_at TIMESTAMPTZ,
  review_note TEXT
);
CREATE INDEX idx_shop_verification_documents_shop_type_date
  ON shop_verification_documents(shop_id, document_type, uploaded_at DESC);
CREATE INDEX idx_shop_verification_documents_shop_status
  ON shop_verification_documents(shop_id, status);

-- ---------- PRODUCTS ----------
CREATE TABLE products (
  id SERIAL PRIMARY KEY,
  shop_id INTEGER NOT NULL REFERENCES shops(id) ON DELETE CASCADE,
  name VARCHAR NOT NULL,
  description TEXT,
  price NUMERIC NOT NULL,
  sku VARCHAR,
  stock_quantity INTEGER NOT NULL DEFAULT 0,
  low_stock_threshold INTEGER NOT NULL DEFAULT 5,
  status VARCHAR NOT NULL DEFAULT 'active',
  created_at TIMESTAMP NOT NULL DEFAULT now(),
  updated_at TIMESTAMP NOT NULL DEFAULT now(),
  category_id INTEGER REFERENCES categories(id),
  compare_at_price NUMERIC,
  flash_sale_ends_at TIMESTAMP,
  flash_sale_stock_snapshot INTEGER,
  images JSONB NOT NULL DEFAULT '[]',
  condition VARCHAR NOT NULL DEFAULT 'neuf',
  brand VARCHAR,
  search_vector tsvector,
  is_sponsored BOOLEAN NOT NULL DEFAULT false,
  sponsored_until TIMESTAMP,
  CONSTRAINT products_status_check CHECK (status IN ('active','draft','archived')),
  CONSTRAINT products_condition_check CHECK (condition IN ('neuf','quasi_neuf','occasion'))
);
CREATE INDEX idx_products_shop_id ON products(shop_id);
CREATE INDEX idx_products_category ON products(category_id);
CREATE INDEX idx_products_flash_sale ON products(flash_sale_ends_at);
CREATE INDEX idx_products_status ON products(status); -- [M001]
-- ---------- FULLTEXT SEARCH ----------
CREATE OR REPLACE FUNCTION products_search_vector_update() RETURNS trigger AS $$
BEGIN
  NEW.search_vector :=
    setweight(to_tsvector('french', COALESCE(NEW.name, '')), 'A') ||
    setweight(to_tsvector('french', COALESCE(NEW.brand, '')), 'B') ||
    setweight(to_tsvector('french', COALESCE(NEW.description, '')), 'C');
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS trg_products_search_vector ON products;
CREATE TRIGGER trg_products_search_vector
  BEFORE INSERT OR UPDATE OF name, brand, description ON products
  FOR EACH ROW EXECUTE FUNCTION products_search_vector_update();

CREATE INDEX idx_products_search_vector
  ON products USING GIN (search_vector);

-- ---------- ORDERS ----------
CREATE TABLE orders (
  id SERIAL PRIMARY KEY,
  buyer_id INTEGER NOT NULL REFERENCES users(id),
  status VARCHAR NOT NULL DEFAULT 'pending',
  total NUMERIC NOT NULL DEFAULT 0,
  created_at TIMESTAMP NOT NULL DEFAULT now(),
  shipping_address TEXT,
  phone VARCHAR,
  payment_method VARCHAR NOT NULL DEFAULT 'mobile_money',
  delivery_fee NUMERIC NOT NULL DEFAULT 0,
  delivery_method TEXT NOT NULL DEFAULT 'delivery',
  fulfilled_by TEXT NOT NULL DEFAULT 'kimoxa',
  expires_at TIMESTAMPTZ,
  promo_code VARCHAR(50),
  discount_amount NUMERIC(10,2) NOT NULL DEFAULT 0,
  subtotal INTEGER,
  promo_discount INTEGER DEFAULT 0,
  payment_status TEXT NOT NULL DEFAULT 'pending',
  sequestre_at TIMESTAMPTZ,
  released_at TIMESTAMPTZ,
  auto_release_at TIMESTAMPTZ,
  dispute_open BOOLEAN DEFAULT false,
  cgv_accepted_version VARCHAR(20),
  cgv_accepted_at TIMESTAMPTZ,
  cgv_acceptance_method VARCHAR(40),
  CONSTRAINT orders_cgv_acceptance_complete_check CHECK (
    (cgv_accepted_version IS NULL AND cgv_accepted_at IS NULL AND cgv_acceptance_method IS NULL)
    OR
    (cgv_accepted_version IS NOT NULL AND cgv_accepted_at IS NOT NULL
      AND cgv_acceptance_method = 'checkout_checkbox')
  ),
  CONSTRAINT orders_status_check CHECK (status IN ('pending','paid','shipped','delivered','cancelled'))
);

-- Le trigger cible uniquement les nouvelles commandes et les changements
-- explicites du moyen de paiement. Les commandes COD historiques peuvent
-- continuer à être mises à jour pour leur traitement sans convertir l'historique.
CREATE INDEX idx_orders_cgv_acceptance_version
  ON orders(cgv_accepted_version, cgv_accepted_at)
  WHERE cgv_accepted_version IS NOT NULL;

CREATE OR REPLACE FUNCTION enforce_orders_online_payment_method()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
BEGIN
  IF NEW.payment_method IS DISTINCT FROM 'mobile_money' THEN
    RAISE EXCEPTION
      'Le paiement en ligne Mobile Money est obligatoire pour toute nouvelle commande.'
      USING
        ERRCODE = '23514',
        CONSTRAINT = 'orders_payment_method_online_only';
  END IF;

  RETURN NEW;
END;
$$;
CREATE TRIGGER trg_orders_online_payment_method
  BEFORE INSERT OR UPDATE OF payment_method
  ON orders
  FOR EACH ROW
  EXECUTE FUNCTION enforce_orders_online_payment_method();

CREATE INDEX idx_orders_buyer_id ON orders(buyer_id);
CREATE INDEX idx_orders_status ON orders(status);
CREATE INDEX idx_orders_created_at ON orders(created_at DESC);
CREATE INDEX idx_orders_expires_at ON orders(expires_at) WHERE status = 'pending';

-- ---------- ORDER ITEMS ----------
CREATE TABLE order_items (
  id SERIAL PRIMARY KEY,
  order_id INTEGER NOT NULL REFERENCES orders(id) ON DELETE CASCADE,
  product_id INTEGER NOT NULL REFERENCES products(id),
  quantity INTEGER NOT NULL,
  price_at_purchase NUMERIC NOT NULL
);
CREATE INDEX idx_order_items_order_id ON order_items(order_id);
CREATE INDEX idx_order_items_product_id ON order_items(product_id); -- [M001]

-- ---------- PAYMENTS (collecte Mobile Money) ----------
CREATE TABLE payments (
  id SERIAL PRIMARY KEY,
  order_id INTEGER NOT NULL REFERENCES orders(id),
  provider VARCHAR NOT NULL DEFAULT 'cinetpay',
  transaction_id VARCHAR NOT NULL,
  status VARCHAR NOT NULL DEFAULT 'initiated',
  amount NUMERIC NOT NULL,
  provider_token TEXT,
  provider_last_checked_at TIMESTAMPTZ,
  provider_reconciliation_paused_at TIMESTAMPTZ,
  raw_response JSONB,
  created_at TIMESTAMP NOT NULL DEFAULT now(),
  updated_at TIMESTAMP NOT NULL DEFAULT now(),
  CONSTRAINT payments_transaction_id_key UNIQUE (transaction_id),
  CONSTRAINT payments_status_check CHECK (status IN ('initiated','success','failed'))
);
CREATE INDEX idx_payments_order_id ON payments(order_id);
CREATE INDEX idx_payments_ligdicash_pending_reconcile
  ON payments(provider_last_checked_at, created_at, id)
  WHERE provider = 'ligdicash'
    AND status = 'initiated'
    AND provider_token IS NOT NULL
    AND provider_reconciliation_paused_at IS NULL;

-- ---------- PAYOUTS (DEPRECATED — remplacé par shop_commission_ledger, conservé pour historique) ----------
CREATE TABLE payouts (
  id SERIAL PRIMARY KEY,
  order_id INTEGER NOT NULL REFERENCES orders(id),
  shop_id INTEGER NOT NULL REFERENCES shops(id),
  subtotal NUMERIC NOT NULL,
  commission_amount NUMERIC NOT NULL,
  vendor_amount NUMERIC NOT NULL,
  status VARCHAR NOT NULL DEFAULT 'pending',
  transfer_transaction_id VARCHAR,
  failure_reason TEXT,
  created_at TIMESTAMP NOT NULL DEFAULT now(),
  updated_at TIMESTAMP NOT NULL DEFAULT now(),
  CONSTRAINT payouts_status_check CHECK (status IN ('pending','success','failed'))
);
CREATE INDEX idx_payouts_shop_id ON payouts(shop_id);
CREATE INDEX idx_payouts_order_id ON payouts(order_id);

-- ---------- SHOP COMMISSION LEDGER (cœur financier) ----------
CREATE TABLE shop_commission_ledger (
  id SERIAL PRIMARY KEY,
  shop_id INTEGER NOT NULL REFERENCES shops(id),
  order_id INTEGER NOT NULL REFERENCES orders(id),
  commission_amount NUMERIC NOT NULL,
  status VARCHAR NOT NULL DEFAULT 'due',
  settled_at TIMESTAMP,
  created_at TIMESTAMP NOT NULL DEFAULT now(),
  gross_amount NUMERIC NOT NULL DEFAULT 0,
  delivery_status VARCHAR NOT NULL DEFAULT 'preparation',
  commission_rate NUMERIC DEFAULT 8,
  payout_amount NUMERIC DEFAULT 0,
  payout_status TEXT DEFAULT 'held',
  payout_released_at TIMESTAMPTZ,
  handover_notified_at TIMESTAMPTZ,
  auto_release_at TIMESTAMPTZ,
  issue_reported_at TIMESTAMPTZ,
  payout_paid_at TIMESTAMPTZ,
  delivery_fee_amount NUMERIC NOT NULL DEFAULT 0,
  payout_request_id INTEGER,
  CONSTRAINT shop_commission_ledger_status_check CHECK (status IN ('due','settled','voided')),
  CONSTRAINT shop_commission_ledger_delivery_status_check CHECK (delivery_status IN ('preparation','shipped','delivered','cancelled')),
  CONSTRAINT ledger_payout_status_check CHECK (payout_status IN ('held','released','paid','cod_pending'))
);
CREATE INDEX idx_ledger_shop_id ON shop_commission_ledger(shop_id);
CREATE INDEX idx_ledger_order_id ON shop_commission_ledger(order_id);       -- [M001]
CREATE INDEX idx_ledger_payout_status ON shop_commission_ledger(payout_status); -- [M001]

-- ---------- ADMIN PAYOUT TRANSACTIONS ----------
CREATE TABLE admin_payout_transactions (
  id SERIAL PRIMARY KEY,
  ledger_id INTEGER NOT NULL REFERENCES shop_commission_ledger(id),
  admin_id INTEGER NOT NULL REFERENCES users(id),
  amount_paid NUMERIC NOT NULL,
  payment_method TEXT NOT NULL,
  transaction_reference TEXT NOT NULL,
  notes TEXT,
  ip_address TEXT,
  created_at TIMESTAMP DEFAULT now(),
  CONSTRAINT admin_payout_transactions_payment_method_check
    CHECK (payment_method IN ('orange_money','moov_money','bank_transfer','cash'))
);
CREATE INDEX idx_payout_tx_ledger ON admin_payout_transactions(ledger_id);
CREATE INDEX idx_payout_tx_admin ON admin_payout_transactions(admin_id);
CREATE INDEX idx_payout_tx_created ON admin_payout_transactions(created_at);

-- ---------- COURIER PAYOUTS (argent de livraison) ----------
CREATE TABLE courier_payouts (
  id SERIAL PRIMARY KEY,
  order_id INTEGER NOT NULL REFERENCES orders(id),
  shop_id INTEGER REFERENCES shops(id),
  amount NUMERIC NOT NULL,
  status TEXT NOT NULL DEFAULT 'due',
  payment_reference TEXT,
  paid_at TIMESTAMP,
  voided_at TIMESTAMP,
  void_reason TEXT,
  created_at TIMESTAMP DEFAULT now(),
  CONSTRAINT courier_status_check CHECK (status IN ('due','paid','voided')) -- [M001]
);
CREATE INDEX idx_courier_status ON courier_payouts(status);
CREATE INDEX idx_courier_order_id ON courier_payouts(order_id); -- [M001]
CREATE INDEX idx_courier_shop_status ON courier_payouts(shop_id, status, created_at DESC);
CREATE UNIQUE INDEX idx_courier_order_shop_unique
  ON courier_payouts(order_id, shop_id)
  WHERE shop_id IS NOT NULL;

-- ---------- PAYOUT ATTEMPTS (idempotence financière) ----------
CREATE TABLE payout_attempts (
  id SERIAL PRIMARY KEY,
  idempotency_key TEXT NOT NULL,
  resource_type TEXT NOT NULL,
  resource_id INTEGER NOT NULL,
  amount INTEGER NOT NULL,
  phone TEXT NOT NULL,
  provider TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'pending',
  provider_reference TEXT,
  error_message TEXT,
  created_at TIMESTAMP DEFAULT now(),
  updated_at TIMESTAMP DEFAULT now(),
  CONSTRAINT payout_attempts_idempotency_key_key UNIQUE (idempotency_key)
);
CREATE INDEX idx_payout_attempts_resource ON payout_attempts(resource_type, resource_id);
CREATE INDEX idx_payout_attempts_status ON payout_attempts(status, updated_at);

-- ---------- CONVERSATIONS / MESSAGES ----------
CREATE TABLE conversations (
  id SERIAL PRIMARY KEY,
  order_id INTEGER REFERENCES orders(id) ON DELETE CASCADE,
  shop_id INTEGER NOT NULL REFERENCES shops(id) ON DELETE CASCADE,
  buyer_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  last_message_at TIMESTAMP NOT NULL DEFAULT now(),
  created_at TIMESTAMP NOT NULL DEFAULT now(),
  product_id INTEGER REFERENCES products(id) ON DELETE SET NULL,
  CONSTRAINT conversations_order_id_shop_id_key UNIQUE (order_id, shop_id)
);
CREATE INDEX idx_conversations_shop_id ON conversations(shop_id);
CREATE INDEX idx_conversations_buyer_id ON conversations(buyer_id);
CREATE UNIQUE INDEX conversations_presale_unique
  ON conversations (buyer_id, shop_id, product_id)
  WHERE order_id IS NULL AND product_id IS NOT NULL;

CREATE TABLE messages (
  id SERIAL PRIMARY KEY,
  conversation_id INTEGER NOT NULL REFERENCES conversations(id) ON DELETE CASCADE,
  sender_id INTEGER NOT NULL REFERENCES users(id),
  sender_role VARCHAR NOT NULL,
  body TEXT NOT NULL,
  created_at TIMESTAMP NOT NULL DEFAULT now(),
  read_at TIMESTAMP,
  image_url TEXT,
  CONSTRAINT messages_sender_role_check CHECK (sender_role IN ('buyer','vendor'))
);
CREATE INDEX idx_messages_conversation ON messages(conversation_id);
CREATE INDEX idx_messages_conv_created ON messages(conversation_id, created_at DESC);

-- ---------- FAVORITES / REVIEWS ----------
CREATE TABLE favorites (
  id SERIAL PRIMARY KEY,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  product_id INTEGER NOT NULL REFERENCES products(id) ON DELETE CASCADE,
  created_at TIMESTAMP NOT NULL DEFAULT now(),
  CONSTRAINT favorites_user_id_product_id_key UNIQUE (user_id, product_id)
);

CREATE TABLE reviews (
  id SERIAL PRIMARY KEY,
  product_id INTEGER NOT NULL REFERENCES products(id) ON DELETE CASCADE,
  buyer_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  order_item_id INTEGER REFERENCES order_items(id),
  rating INTEGER NOT NULL,
  comment TEXT,
  created_at TIMESTAMP NOT NULL DEFAULT now(),
  CONSTRAINT reviews_rating_check CHECK (rating >= 1 AND rating <= 5),
  CONSTRAINT reviews_product_id_buyer_id_key UNIQUE (product_id, buyer_id)
);
CREATE INDEX idx_reviews_product_id ON reviews(product_id);

-- ---------- SECURITY AUDIT LOG (sans FK user_id : l'audit survit aux comptes supprimés) ----------
CREATE TABLE security_audit_log (
  id SERIAL PRIMARY KEY,
  user_id INTEGER NOT NULL,
  action TEXT NOT NULL,
  resource_type TEXT NOT NULL,
  resource_id INTEGER,
  ip_address TEXT,
  user_agent TEXT,
  created_at TIMESTAMP DEFAULT now()
);
CREATE INDEX idx_audit_user ON security_audit_log(user_id);
CREATE INDEX idx_audit_action ON security_audit_log(action);
CREATE INDEX idx_audit_created ON security_audit_log(created_at DESC); -- [M001]

-- ---------- SPONSORSHIP REQUESTS ----------
CREATE TABLE sponsorship_requests (
  id SERIAL PRIMARY KEY,
  product_id INTEGER NOT NULL REFERENCES products(id) ON DELETE CASCADE,
  shop_id INTEGER NOT NULL REFERENCES shops(id) ON DELETE CASCADE,
  status VARCHAR NOT NULL DEFAULT 'pending',
  admin_notes TEXT,
  duration_days INTEGER NOT NULL DEFAULT 30,
  price_fcfa INTEGER NOT NULL DEFAULT 2000,
  payment_id TEXT,
  provider_token TEXT,
  provider_last_checked_at TIMESTAMPTZ,
  provider_reconciliation_paused_at TIMESTAMPTZ,
  requested_at TIMESTAMP NOT NULL DEFAULT now(),
  reviewed_at TIMESTAMP,
  CONSTRAINT sponsorship_requests_status_check CHECK (status IN ('pending','approved','rejected'))
);
CREATE INDEX idx_sponsor_status ON sponsorship_requests(status); -- [M001]
CREATE INDEX idx_sponsorship_requests_payment_id ON sponsorship_requests(payment_id) WHERE payment_id IS NOT NULL;
CREATE INDEX idx_sponsorship_ligdicash_pending_reconcile
  ON sponsorship_requests(provider_last_checked_at, requested_at, id)
  WHERE status = 'pending'
    AND payment_id IS NOT NULL
    AND provider_token IS NOT NULL
    AND provider_reconciliation_paused_at IS NULL;

-- ---------- STOCK MOVEMENTS ----------
CREATE TABLE stock_movements (
  id SERIAL PRIMARY KEY,
  product_id INTEGER NOT NULL REFERENCES products(id) ON DELETE CASCADE,
  type VARCHAR NOT NULL,
  quantity INTEGER NOT NULL,
  reason VARCHAR,
  created_by INTEGER REFERENCES users(id),
  created_at TIMESTAMP NOT NULL DEFAULT now(),
  CONSTRAINT stock_movements_type_check CHECK (type IN ('restock','sale','adjustment'))
);
CREATE INDEX idx_stock_movements_product_id ON stock_movements(product_id);

-- ---------- ABANDONED CARTS ----------
CREATE TABLE abandoned_carts (
  user_id INTEGER PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  email VARCHAR NOT NULL,
  items JSONB NOT NULL DEFAULT '[]'::jsonb,
  total_cents INTEGER NOT NULL DEFAULT 0,
  last_seen TIMESTAMP NOT NULL DEFAULT now(),
  reminded_at TIMESTAMP,
  converted_at TIMESTAMP,
  created_at TIMESTAMP NOT NULL DEFAULT now()
);
CREATE INDEX idx_abandoned_carts_last_seen
  ON abandoned_carts(last_seen)
  WHERE reminded_at IS NULL AND converted_at IS NULL;

-- ---------- PASSWORD RESET TOKENS ----------
CREATE TABLE password_reset_tokens (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  token_hash VARCHAR(128) NOT NULL,
  expires_at TIMESTAMP NOT NULL,
  used_at TIMESTAMP,
  created_at TIMESTAMP NOT NULL DEFAULT now()
);
CREATE INDEX idx_password_reset_tokens_user
  ON password_reset_tokens(user_id);
CREATE INDEX idx_password_reset_tokens_expires
  ON password_reset_tokens(expires_at);
CREATE INDEX idx_password_reset_tokens_hash
  ON password_reset_tokens(token_hash);

CREATE TABLE email_verification_tokens (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  token_hash VARCHAR(128) NOT NULL,
  expires_at TIMESTAMP NOT NULL,
  used_at TIMESTAMP,
  created_at TIMESTAMP NOT NULL DEFAULT now()
);
CREATE INDEX idx_email_verification_tokens_user ON email_verification_tokens(user_id);
CREATE INDEX idx_email_verification_tokens_hash ON email_verification_tokens(token_hash);
CREATE INDEX idx_email_verification_tokens_expires ON email_verification_tokens(expires_at);

-- ---------- NOTIFICATIONS ----------
CREATE TABLE notifications (
  id SERIAL PRIMARY KEY,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  type TEXT NOT NULL,
  title TEXT NOT NULL,
  body TEXT,
  link TEXT,
  data JSONB,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  read_at TIMESTAMPTZ
);
CREATE INDEX idx_notif_user_created
  ON notifications(user_id, created_at DESC);
CREATE INDEX idx_notif_user_unread
  ON notifications(user_id)
  WHERE read_at IS NULL;
CREATE INDEX idx_notifications_user_read
  ON notifications(user_id, read_at, created_at DESC);

-- ---------- PUSH SUBSCRIPTIONS ----------
CREATE TABLE push_subscriptions (
  id SERIAL PRIMARY KEY,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  endpoint TEXT NOT NULL UNIQUE,
  p256dh TEXT NOT NULL,
  auth TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX idx_push_user
  ON push_subscriptions(user_id);

-- ---------- ORDER STATUS HISTORY ----------
CREATE TABLE order_status_history (
  id SERIAL PRIMARY KEY,
  order_id INTEGER NOT NULL REFERENCES orders(id) ON DELETE CASCADE,
  shop_id INTEGER REFERENCES shops(id) ON DELETE CASCADE,
  from_status TEXT,
  to_status TEXT NOT NULL,
  actor_id INTEGER NOT NULL,
  actor_role TEXT NOT NULL,
  reason TEXT,
  metadata JSONB,
  created_at TIMESTAMPTZ DEFAULT NOW()
);
CREATE INDEX idx_order_status_history_order
  ON order_status_history(order_id);
CREATE INDEX idx_osh_order
  ON order_status_history(order_id, created_at DESC);
CREATE INDEX idx_osh_shop
  ON order_status_history(shop_id, created_at DESC);

-- ---------- OUTBOX EMAILS — EXPIRATION DE PAIEMENT COMMANDE ----------
CREATE TABLE order_payment_expiration_emails (
  id SERIAL PRIMARY KEY,
  order_id INTEGER NOT NULL UNIQUE REFERENCES orders(id) ON DELETE CASCADE,
  recipient_email TEXT NOT NULL,
  recipient_name TEXT,
  order_total NUMERIC NOT NULL DEFAULT 0,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  sent_at TIMESTAMPTZ,
  attempt_count INTEGER NOT NULL DEFAULT 0,
  next_attempt_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  locked_until TIMESTAMPTZ,
  last_error TEXT,
  resend_message_id TEXT
);
CREATE INDEX idx_order_payment_expiration_email_pending
  ON order_payment_expiration_emails(next_attempt_at, created_at, id)
  WHERE sent_at IS NULL;


-- ---------- ORDER DISPUTES ----------
CREATE TABLE order_disputes (
  id SERIAL PRIMARY KEY,
  order_id INTEGER NOT NULL REFERENCES orders(id) ON DELETE CASCADE,
  shop_id INTEGER NOT NULL REFERENCES shops(id),
  buyer_id INTEGER NOT NULL REFERENCES users(id),
  reason TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'open' CHECK (status IN ('open','under_review','refund_pending','resolved')),
  admin_notes TEXT,
  reviewed_by INTEGER REFERENCES users(id),
  reviewed_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE UNIQUE INDEX idx_order_disputes_one_active
  ON order_disputes(order_id, shop_id)
  WHERE status IN ('open','under_review','refund_pending');
CREATE INDEX idx_order_disputes_status_created
  ON order_disputes(status, created_at DESC);

-- ---------- SHOP CHANGE REQUESTS ----------
CREATE TABLE shop_change_requests (
  id SERIAL PRIMARY KEY,
  shop_id INTEGER NOT NULL REFERENCES shops(id) ON DELETE CASCADE,
  vendor_id INTEGER NOT NULL REFERENCES users(id),
  change_type TEXT NOT NULL CHECK (change_type IN ('city','mobile_money')),
  old_value JSONB NOT NULL,
  new_value JSONB NOT NULL,
  reason TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','approved','rejected')),
  admin_note TEXT,
  reviewed_by INTEGER REFERENCES users(id),
  reviewed_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE UNIQUE INDEX idx_shop_change_requests_one_pending
  ON shop_change_requests(shop_id, change_type) WHERE status = 'pending';
CREATE INDEX idx_shop_change_requests_status_created
  ON shop_change_requests(status, created_at DESC);

-- ---------- PAYOUT REQUESTS ----------
CREATE TABLE payout_requests (
  id SERIAL PRIMARY KEY,
  shop_id INTEGER NOT NULL REFERENCES shops(id) ON DELETE CASCADE,
  amount INTEGER NOT NULL,
  status TEXT NOT NULL DEFAULT 'pending',
  admin_notes TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  processed_at TIMESTAMPTZ,
  processed_by INTEGER REFERENCES users(id)
);
CREATE INDEX idx_payout_requests_shop
  ON payout_requests(shop_id);
CREATE INDEX idx_payout_requests_shop_created
  ON payout_requests(shop_id, created_at DESC);
CREATE INDEX idx_payout_requests_status
  ON payout_requests(status);
CREATE UNIQUE INDEX idx_payout_requests_one_pending_per_shop
  ON payout_requests(shop_id)
  WHERE status = 'pending';
CREATE INDEX idx_payout_requests_shop_status
  ON payout_requests(shop_id, status, created_at DESC);
CREATE UNIQUE INDEX idx_payout_requests_id_shop
  ON payout_requests(id, shop_id);

ALTER TABLE shop_commission_ledger
  ADD CONSTRAINT shop_commission_ledger_payout_request_shop_fk
  FOREIGN KEY (payout_request_id, shop_id)
  REFERENCES payout_requests(id, shop_id);
CREATE INDEX idx_ledger_payout_request
  ON shop_commission_ledger(payout_request_id)
  WHERE payout_request_id IS NOT NULL;

-- ---------- PROMO CODES ----------
CREATE TABLE promo_codes (
  id SERIAL PRIMARY KEY,
  shop_id INTEGER NOT NULL REFERENCES shops(id) ON DELETE CASCADE,
  code TEXT NOT NULL,
  discount_type TEXT NOT NULL
    CHECK (discount_type IN ('percent', 'fixed')),
  discount_value INTEGER NOT NULL,
  min_amount INTEGER DEFAULT 0,
  max_uses INTEGER,
  used_count INTEGER DEFAULT 0,
  expires_at TIMESTAMPTZ,
  active BOOLEAN DEFAULT TRUE,
  created_at TIMESTAMPTZ DEFAULT NOW(),
  CONSTRAINT promo_codes_shop_id_code_key UNIQUE (shop_id, code)
);
CREATE INDEX idx_promo_codes_code
  ON promo_codes(code);
CREATE INDEX idx_promo_codes_code_active
  ON promo_codes(code, active)
  WHERE active = TRUE;
CREATE INDEX idx_promo_codes_shop
  ON promo_codes(shop_id);

-- ---------- RATE LIMIT WINDOWS (Preview/local non-production) ----------
CREATE TABLE IF NOT EXISTS public.api_rate_limit_windows (
  bucket_key TEXT PRIMARY KEY CHECK (length(bucket_key) = 64),
  window_started_at TIMESTAMPTZ NOT NULL,
  request_count INTEGER NOT NULL CHECK (request_count > 0),
  window_expires_at TIMESTAMPTZ NOT NULL,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_api_rate_limit_windows_expires_at
  ON public.api_rate_limit_windows (window_expires_at);
