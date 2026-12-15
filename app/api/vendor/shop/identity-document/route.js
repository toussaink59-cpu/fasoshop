export const runtime = "nodejs";

import { randomUUID } from "node:crypto";
import { del, put } from "@vercel/blob";
import { NextResponse } from "next/server";
import sql from "@/lib/db";
import { getCurrentUser } from "@/lib/session";
import { sameOrigin } from "@/lib/csrf";
import { rateLimit, clientKey } from "@/lib/rate-limit";
import { inspectImage } from "@/lib/safeImage";
import { isIdentityDocumentType, isPrivateMediaEnabled } from "@/lib/private-media";

export async function POST(request) {
  if (!sameOrigin(request)) {
    return NextResponse.json({ error: "Origine non autorisée." }, { status: 403 });
  }

  const user = await getCurrentUser();
  if (!user || user.role !== "vendor") {
    return NextResponse.json({ error: "Accès réservé au vendeur connecté." }, { status: 401 });
  }

  if (!isPrivateMediaEnabled()) {
    return NextResponse.json({
      error: "Le dépôt sécurisé des justificatifs est temporairement indisponible. Vous pouvez terminer la création de votre compte ; votre boutique restera en attente.",
    }, { status: 503 });
  }

  const allowed = await rateLimit(
    `vendor-identity-document:${user.id}:${clientKey(request)}`,
    { limit: 4, windowMs: 60_000 }
  );
  if (!allowed) {
    return NextResponse.json({ error: "Trop de tentatives. Réessayez dans une minute." }, { status: 429 });
  }

  const token = process.env.BLOB_READ_WRITE_TOKEN;
  try {
    const form = await request.formData();
    const documentType = form.get("documentType");
    const documentNumber = String(form.get("documentNumber") || "").trim();
    const file = form.get("file");

    if (!isIdentityDocumentType(documentType)) {
      return NextResponse.json({ error: "Type de pièce invalide." }, { status: 400 });
    }
    if (!documentNumber || documentNumber.length > 100) {
      return NextResponse.json({ error: "Numéro de pièce requis (100 caractères maximum)." }, { status: 400 });
    }
    if (!file || typeof file.size !== "number") {
      return NextResponse.json({ error: "Aucun fichier reçu." }, { status: 400 });
    }

    const image = await inspectImage(file);
    if (!image.ok) {
      return NextResponse.json({ error: image.error }, { status: 400 });
    }

    const [shop] = await sql`
      SELECT id, status, id_document_path
      FROM shops
      WHERE vendor_id = ${user.id}
      LIMIT 1
    `;
    if (!shop) {
      return NextResponse.json({ error: "Boutique introuvable." }, { status: 404 });
    }
    if (!["pending", "rejected"].includes(shop.status)) {
      return NextResponse.json({
        error: "La boutique est déjà validée ou suspendue. Contactez l'administration pour toute nouvelle vérification.",
      }, { status: 409 });
    }

    const pathname = `vendor-identity/${shop.id}/${user.id}-${randomUUID()}.${image.ext}`;
    const blob = await put(pathname, file, {
      access: "private",
      contentType: image.type,
      token,
      addRandomSuffix: true,
    });

    try {
      const [updated] = await sql`
        UPDATE shops
        SET id_document_type = ${documentType},
            id_document_number = ${documentNumber},
            id_document_path = ${blob.pathname},
            id_document_url = NULL,
            status = 'pending',
            rejection_reason = NULL,
            verified_at = NULL
        WHERE id = ${shop.id} AND vendor_id = ${user.id}
        RETURNING id, name, status, id_document_type, id_document_number
      `;
      if (!updated) throw new Error("shop_update_failed");

      if (shop.id_document_path && shop.id_document_path !== blob.pathname) {
        await del(shop.id_document_path, { token }).catch(() => {});
      }

      return NextResponse.json({
        shop: { ...updated, has_identity_document: true },
      }, { status: 201 });
    } catch (error) {
      await del(blob.pathname, { token }).catch(() => {});
      throw error;
    }
  } catch (error) {
    console.error("[vendor/identity-document] Dépôt impossible:", error?.message || "unknown");
    return NextResponse.json({ error: "Impossible d'enregistrer le justificatif. Réessayez." }, { status: 500 });
  }
}
