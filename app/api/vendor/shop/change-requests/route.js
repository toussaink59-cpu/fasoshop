import { NextResponse } from "next/server";
import sql from "@/lib/db";
import { getCurrentUser } from "@/lib/session";
import { sameOrigin } from "@/lib/csrf";
import { rateLimit, clientKey } from "@/lib/rate-limit";
import { createNotification } from "@/lib/notifications";

const cleanReason = (value) => typeof value === "string"
  ? value.replace(/[<>\x00-\x1F]/g, " ").trim().slice(0, 1000)
  : "";

export async function GET() {
  const user = await getCurrentUser();
  if (!user || !["vendor", "admin"].includes(user.role)) {
    return NextResponse.json({ error: "Non autorisé." }, { status: 401 });
  }
  const [shop] = await sql`SELECT id FROM shops WHERE vendor_id = ${user.id} LIMIT 1`;
  if (!shop) return NextResponse.json({ requests: [] });
  const requests = await sql`
    SELECT id, change_type, old_value, new_value, reason, status, admin_note,
           created_at, reviewed_at
    FROM shop_change_requests
    WHERE shop_id = ${shop.id}
    ORDER BY created_at DESC
    LIMIT 30
  `;
  return NextResponse.json({ requests });
}

export async function POST(request) {
  if (!sameOrigin(request)) return NextResponse.json({ error: "Origine non autorisée." }, { status: 403 });
  const user = await getCurrentUser();
  if (!user || user.role !== "vendor") return NextResponse.json({ error: "Accès refusé." }, { status: 403 });

  const ipAllowed = await rateLimit(`shop-change:ip:${clientKey(request)}`, { limit: 5, windowMs: 60_000 });
  const userAllowed = await rateLimit(`shop-change:user:${user.id}`, { limit: 3, windowMs: 60_000 });
  if (!ipAllowed || !userAllowed) return NextResponse.json({ error: "Trop de demandes. Réessayez dans une minute." }, { status: 429 });

  const body = await request.json().catch(() => null);
  const changeType = String(body?.changeType || "");
  const reason = cleanReason(body?.reason);
  if (!["city", "mobile_money"].includes(changeType)) {
    return NextResponse.json({ error: "Type de modification invalide." }, { status: 400 });
  }
  if (reason.length < 10) return NextResponse.json({ error: "Expliquez le motif en au moins 10 caractères." }, { status: 400 });

  try {
    const [shop] = await sql`
      SELECT id, city, mobile_money_number, mobile_money_operator,
             COALESCE(mobile_money_provider, mobile_money_operator) AS mobile_money_provider
      FROM shops WHERE vendor_id = ${user.id} LIMIT 1
    `;
    if (!shop) return NextResponse.json({ error: "Boutique introuvable." }, { status: 404 });

    let oldValue;
    let newValue;
    if (changeType === "city") {
      const nextCity = typeof body?.newValue === "string" ? body.newValue.trim() : "";
      if (!shop.city) return NextResponse.json({ error: "Enregistrez d'abord la ville initiale de votre boutique." }, { status: 409 });
      if (!nextCity || nextCity.length > 80) return NextResponse.json({ error: "Nouvelle ville invalide." }, { status: 400 });
      oldValue = { city: shop.city };
      newValue = { city: nextCity };
    } else {
      const nextNumber = String(body?.newValue?.number || "").replace(/\s+/g, "");
      const nextOperator = String(body?.newValue?.operator || "");
      if (!shop.mobile_money_number) return NextResponse.json({ error: "Enregistrez d'abord vos coordonnées Mobile Money initiales." }, { status: 409 });
      if (!/^\d{8,15}$/.test(nextNumber)) return NextResponse.json({ error: "Numéro Mobile Money invalide (8-15 chiffres)." }, { status: 400 });
      if (!["orange_money", "moov_money"].includes(nextOperator)) return NextResponse.json({ error: "Opérateur Mobile Money invalide." }, { status: 400 });
      oldValue = { number: shop.mobile_money_number, operator: shop.mobile_money_provider };
      newValue = { number: nextNumber, operator: nextOperator };
    }

    const [created] = await sql.begin(async (tx) => {
      const [lockedShop] = await tx`SELECT id FROM shops WHERE id = ${shop.id} FOR UPDATE`;
      if (!lockedShop) return [];
      const [pending] = await tx`
        SELECT id FROM shop_change_requests
        WHERE shop_id = ${shop.id} AND change_type = ${changeType} AND status = 'pending'
        LIMIT 1
      `;
      if (pending) return [];
      const rows = await tx`
        INSERT INTO shop_change_requests (shop_id, vendor_id, change_type, old_value, new_value, reason)
        VALUES (${shop.id}, ${user.id}, ${changeType},
                ${JSON.stringify(oldValue)}::jsonb, ${JSON.stringify(newValue)}::jsonb, ${reason})
        ON CONFLICT DO NOTHING
        RETURNING id, status, created_at
      `;
      if (!rows[0]) return [];
      await tx`
        INSERT INTO security_audit_log (user_id, action, resource_type, resource_id)
        VALUES (${user.id}, 'shop_change_requested', 'shop', ${shop.id})
      `;
      return rows;
    });

    if (!created) return NextResponse.json({ error: "Une demande de ce type est déjà en attente." }, { status: 409 });

    const admins = await sql`SELECT id FROM users WHERE role = 'admin' AND status <> 'suspended'`;
    for (const admin of admins) {
      await createNotification({
        userId: admin.id,
        type: "shop_change_request",
        title: "Demande de modification boutique",
        body: `Le vendeur demande la modification de ${changeType === "city" ? "la ville" : "ses coordonnées Mobile Money"}.`,
        link: "/admin/shop-change-requests",
        data: { requestId: Number(created.id), shopId: Number(shop.id), changeType },
      });
    }

    return NextResponse.json({ ok: true, request: created }, { status: 201 });
  } catch (err) {
    console.error("[vendor/shop/change-requests POST]", err);
    return NextResponse.json({ error: "Impossible d'enregistrer la demande." }, { status: 500 });
  }
}
