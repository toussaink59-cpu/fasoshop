// Accès au Blob dédié aux justificatifs vendeurs stockés dans la région UE (cdg1).
// Les pièces déjà stockées dans l'ancien Blob privé restent lisibles avec leur ancien token.
export const PRIVATE_DOCUMENTS_PATH_PREFIX = "eu-private/";

export function privateDocumentsStoreId() {
  const storeId = String(process.env.KIMOXA_PRIVATE_DOCS_STORE_ID || "").trim();
  return storeId || null;
}

export function privateDocumentsReadOptions(pathname) {
  const path = String(pathname || "");
  if (path.startsWith(PRIVATE_DOCUMENTS_PATH_PREFIX)) {
    // Ne jamais basculer silencieusement vers l'ancien store américain pour un nouveau fichier UE.
    const storeId = privateDocumentsStoreId();
    return storeId ? { storeId } : null;
  }

  const legacyToken = String(
    process.env.PRIVATE_USER_CONTENT_BLOB_READ_WRITE_TOKEN ||
    process.env.BLOB_READ_WRITE_TOKEN ||
    ""
  ).trim();

  return legacyToken ? { token: legacyToken } : null;
}
