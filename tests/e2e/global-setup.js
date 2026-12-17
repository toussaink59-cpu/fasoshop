import postgres from "postgres";
import { warmUpServer } from "./warmup.js";

export default async function globalSetup(config) {
  const url = process.env.E2E_DATABASE_URL || process.env.DATABASE_URL;
  if (!url) {
    console.warn("[global-setup] DATABASE_URL absente, skip");
    return;
  }

  const sql = postgres(url, {
    max: 1,
    idle_timeout: 10,
    connect_timeout: 30,
    onnotice: () => {}, // Supprimer les NOTICE PostgreSQL
  });

  try {
    console.log("[global-setup] Connexion DB OK");

    // 1. Migration colonnes orders (avec catch)
    try {
      await sql`ALTER TABLE orders ADD COLUMN IF NOT EXISTS subtotal INTEGER DEFAULT 0`;
      await sql`ALTER TABLE orders ADD COLUMN IF NOT EXISTS delivery_fee INTEGER DEFAULT 0`;
      await sql`ALTER TABLE orders ADD COLUMN IF NOT EXISTS promo_code TEXT`;
      await sql`ALTER TABLE orders ADD COLUMN IF NOT EXISTS promo_discount INTEGER DEFAULT 0`;
      await sql`ALTER TABLE orders ADD COLUMN IF NOT EXISTS payment_status TEXT NOT NULL DEFAULT 'pending'`;
      await sql`ALTER TABLE orders ADD COLUMN IF NOT EXISTS expires_at TIMESTAMPTZ`;
      await sql`ALTER TABLE orders ADD COLUMN IF NOT EXISTS dispute_open BOOLEAN NOT NULL DEFAULT FALSE`;
      await sql`ALTER TABLE orders ADD COLUMN IF NOT EXISTS sequestre_at TIMESTAMPTZ`;
      console.log("[global-setup] ✓ Colonnes orders OK");
    } catch (e) {
      console.warn("[global-setup] ⚠ Migration orders:", e.message);
    }

    // 2. Fenêtre de remise 72 h et signalements acheteur (base E2E isolée).
    try {
      await sql`ALTER TABLE shop_commission_ledger ADD COLUMN IF NOT EXISTS handover_notified_at TIMESTAMPTZ`;
      await sql`ALTER TABLE shop_commission_ledger ADD COLUMN IF NOT EXISTS auto_release_at TIMESTAMPTZ`;
      await sql`ALTER TABLE shop_commission_ledger ADD COLUMN IF NOT EXISTS issue_reported_at TIMESTAMPTZ`;
      await sql`CREATE TABLE IF NOT EXISTS order_disputes (
        id SERIAL PRIMARY KEY,
        order_id INTEGER NOT NULL REFERENCES orders(id) ON DELETE CASCADE,
        shop_id INTEGER NOT NULL REFERENCES shops(id),
        buyer_id INTEGER NOT NULL REFERENCES users(id),
        reason TEXT NOT NULL,
        status TEXT NOT NULL DEFAULT 'open'
          CHECK (status IN ('open','under_review','refund_pending','resolved')),
        admin_notes TEXT,
        reviewed_by INTEGER REFERENCES users(id),
        reviewed_at TIMESTAMPTZ,
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      )`;
      await sql`CREATE UNIQUE INDEX IF NOT EXISTS idx_order_disputes_one_active
        ON order_disputes(order_id, shop_id)
        WHERE status IN ('open','under_review','refund_pending')`;
      console.log("[global-setup] ✓ Fenêtre 72 h et litiges OK");
    } catch (e) {
      console.warn("[global-setup] ⚠ Fenêtre 72 h / litiges:", e.message);
    }

    // 3. Demandes de modification des informations sensibles de boutique.
    try {
      await sql`CREATE TABLE IF NOT EXISTS shop_change_requests (
        id SERIAL PRIMARY KEY,
        shop_id INTEGER NOT NULL REFERENCES shops(id) ON DELETE CASCADE,
        vendor_id INTEGER NOT NULL REFERENCES users(id),
        change_type TEXT NOT NULL CHECK (change_type IN ('city','mobile_money')),
        old_value JSONB NOT NULL,
        new_value JSONB NOT NULL,
        reason TEXT NOT NULL,
        status TEXT NOT NULL DEFAULT 'pending'
          CHECK (status IN ('pending','approved','rejected')),
        admin_note TEXT,
        reviewed_by INTEGER REFERENCES users(id),
        reviewed_at TIMESTAMPTZ,
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      )`;
      await sql`CREATE UNIQUE INDEX IF NOT EXISTS idx_shop_change_requests_one_pending
        ON shop_change_requests(shop_id, change_type) WHERE status = 'pending'`;
      await sql`CREATE INDEX IF NOT EXISTS idx_shop_change_requests_status_created
        ON shop_change_requests(status, created_at DESC)`;
      console.log("[global-setup] ✓ Demandes de modification boutique OK");
    } catch (e) {
      console.warn("[global-setup] ⚠ Demandes de modification boutique:", e.message);
    }

    // 4. Tokens de confirmation LigdiCash (sans modifier les données historiques).
    try {
      await sql`ALTER TABLE payments ADD COLUMN IF NOT EXISTS provider_token TEXT`;
      await sql`ALTER TABLE sponsorship_requests ADD COLUMN IF NOT EXISTS duration_days INTEGER NOT NULL DEFAULT 30`;
      await sql`ALTER TABLE sponsorship_requests ADD COLUMN IF NOT EXISTS price_fcfa INTEGER NOT NULL DEFAULT 2000`;
      await sql`ALTER TABLE sponsorship_requests ADD COLUMN IF NOT EXISTS payment_id TEXT`;
      await sql`ALTER TABLE sponsorship_requests ADD COLUMN IF NOT EXISTS provider_token TEXT`;
      await sql`CREATE INDEX IF NOT EXISTS idx_sponsorship_requests_payment_id ON sponsorship_requests(payment_id) WHERE payment_id IS NOT NULL`;
      console.log("[global-setup] ✓ Colonnes et index LigdiCash OK");
    } catch (e) {
      console.warn("[global-setup] ⚠ Colonnes provider_token:", e.message);
    }

    // 5. Table notifications (avec catch)
    try {
      await sql`
        CREATE TABLE IF NOT EXISTS notifications (
          id SERIAL PRIMARY KEY,
          user_id INTEGER NOT NULL,
          type TEXT NOT NULL,
          title TEXT NOT NULL,
          body TEXT,
          message TEXT,
          link TEXT,
          data JSONB,
          read BOOLEAN DEFAULT FALSE,
          read_at TIMESTAMPTZ,
          created_at TIMESTAMPTZ DEFAULT NOW()
        )
      `;
      
      await sql`ALTER TABLE notifications ADD COLUMN IF NOT EXISTS body TEXT`;
      await sql`ALTER TABLE notifications ADD COLUMN IF NOT EXISTS message TEXT`;
      await sql`ALTER TABLE notifications ADD COLUMN IF NOT EXISTS link TEXT`;
      await sql`ALTER TABLE notifications ADD COLUMN IF NOT EXISTS data JSONB`;
      await sql`ALTER TABLE notifications ADD COLUMN IF NOT EXISTS read_at TIMESTAMPTZ`;
      await sql`ALTER TABLE notifications ADD COLUMN IF NOT EXISTS read BOOLEAN DEFAULT FALSE`;
      console.log("[global-setup] ✓ Colonnes notifications OK");
      console.log("[global-setup] ✓ Table notifications OK");
    } catch (e) {
      console.warn("[global-setup] ⚠ Table notifications:", e.message);
    }

    // 6. Vérifier qu'il y a au moins un shop
    try {
      const [shopCount] = await sql`SELECT COUNT(*) as count FROM shops`;
      if (parseInt(shopCount.count) === 0) {
        console.log("[global-setup] Aucun shop, création...");
        // Vérifier schema users
        const [userCols] = await sql`
          SELECT column_name FROM information_schema.columns 
          WHERE table_name = 'users'
        `;
        console.log("[global-setup] Colonnes users:", userCols.map(c => c.column_name).join(', '));
      } else {
        console.log("[global-setup] ✓", shopCount.count, "shop(s) existant(s)");
      }
    } catch (e) {
      console.warn("[global-setup] ⚠ Check shops:", e.message);
    }

    // 7. Vérifier produit 1
    try {
      const [prod] = await sql`SELECT id, stock_quantity FROM products WHERE id = 1`;
      if (prod) {
        await sql`UPDATE products SET stock_quantity = 10000, status = 'active' WHERE id = 1`;
        console.log("[global-setup] ✓ Produit 1 restocké (was:", prod.stock_quantity + ")");
      } else {
        console.log("[global-setup] Produit 1 absent, les tests créeront leurs propres produits");
      }
    } catch (e) {
      console.warn("[global-setup] ⚠ Produit 1:", e.message);
    }

    console.log("[global-setup] ✅ Setup terminé");
  } catch (e) {
    console.error("[global-setup] ❌ ERREUR FATALE:", e.message);
    console.error(e.stack);
  } finally {
    try {
      await sql.end();
    } catch {}
  }

  // Une fois la base prête, compiler les routes avant le premier test (voir warmup.js).
  await warmUpServer(config?.projects?.[0]?.use?.baseURL || "http://localhost:3001")
    .catch((error) => console.warn("[warmup] ignoré :", error?.message));
}
