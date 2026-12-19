import test from "node:test";
import assert from "node:assert/strict";
import {
  PRIVATE_DOCUMENTS_PATH_PREFIX,
  privateDocumentsReadOptions,
  privateDocumentsStoreId,
} from "../lib/private-documents-storage.mjs";

test("les nouveaux justificatifs utilisent exclusivement l'identifiant du Blob privé UE via OIDC", () => {
  const previousEu = process.env.KIMOXA_PRIVATE_DOCS_STORE_ID;
  const previousLegacy = process.env.BLOB_READ_WRITE_TOKEN;
  const previousPrivate = process.env.PRIVATE_USER_CONTENT_BLOB_READ_WRITE_TOKEN;

  try {
    process.env.KIMOXA_PRIVATE_DOCS_STORE_ID = "store-eu";
    process.env.BLOB_READ_WRITE_TOKEN = "us-legacy-token";
    process.env.PRIVATE_USER_CONTENT_BLOB_READ_WRITE_TOKEN = "us-private-legacy-token";

    assert.equal(PRIVATE_DOCUMENTS_PATH_PREFIX, "eu-private/");
    assert.equal(privateDocumentsStoreId(), "store-eu");
    assert.deepEqual(
      privateDocumentsReadOptions("eu-private/shops/12/verification/identity/file.jpg"),
      { storeId: "store-eu" }
    );
  } finally {
    if (previousEu === undefined) delete process.env.KIMOXA_PRIVATE_DOCS_STORE_ID;
    else process.env.KIMOXA_PRIVATE_DOCS_STORE_ID = previousEu;
    if (previousLegacy === undefined) delete process.env.BLOB_READ_WRITE_TOKEN;
    else process.env.BLOB_READ_WRITE_TOKEN = previousLegacy;
    if (previousPrivate === undefined) delete process.env.PRIVATE_USER_CONTENT_BLOB_READ_WRITE_TOKEN;
    else process.env.PRIVATE_USER_CONTENT_BLOB_READ_WRITE_TOKEN = previousPrivate;
  }
});

test("un fichier UE ne retombe jamais sur le token américain si son store id est absent", () => {
  const previousEu = process.env.KIMOXA_PRIVATE_DOCS_STORE_ID;
  const previousLegacy = process.env.BLOB_READ_WRITE_TOKEN;
  const previousPrivate = process.env.PRIVATE_USER_CONTENT_BLOB_READ_WRITE_TOKEN;

  try {
    delete process.env.KIMOXA_PRIVATE_DOCS_STORE_ID;
    process.env.BLOB_READ_WRITE_TOKEN = "us-legacy-token";
    process.env.PRIVATE_USER_CONTENT_BLOB_READ_WRITE_TOKEN = "us-private-legacy-token";

    assert.equal(privateDocumentsReadOptions("eu-private/shops/12/file.pdf"), null);
    assert.equal(privateDocumentsStoreId(), null);
  } finally {
    if (previousEu === undefined) delete process.env.KIMOXA_PRIVATE_DOCS_STORE_ID;
    else process.env.KIMOXA_PRIVATE_DOCS_STORE_ID = previousEu;
    if (previousLegacy === undefined) delete process.env.BLOB_READ_WRITE_TOKEN;
    else process.env.BLOB_READ_WRITE_TOKEN = previousLegacy;
    if (previousPrivate === undefined) delete process.env.PRIVATE_USER_CONTENT_BLOB_READ_WRITE_TOKEN;
    else process.env.PRIVATE_USER_CONTENT_BLOB_READ_WRITE_TOKEN = previousPrivate;
  }
});

test("les anciens fichiers et les conversations continuent d'utiliser le token historique", () => {
  const previousEu = process.env.KIMOXA_PRIVATE_DOCS_STORE_ID;
  const previousLegacy = process.env.BLOB_READ_WRITE_TOKEN;
  const previousPrivate = process.env.PRIVATE_USER_CONTENT_BLOB_READ_WRITE_TOKEN;

  try {
    process.env.KIMOXA_PRIVATE_DOCS_STORE_ID = "store-eu";
    process.env.BLOB_READ_WRITE_TOKEN = "us-legacy-token";
    process.env.PRIVATE_USER_CONTENT_BLOB_READ_WRITE_TOKEN = "us-private-legacy-token";

    assert.deepEqual(
      privateDocumentsReadOptions("shops/12/verification/identity/old-file.jpg"),
      { token: "us-private-legacy-token" }
    );
    delete process.env.PRIVATE_USER_CONTENT_BLOB_READ_WRITE_TOKEN;
    assert.deepEqual(
      privateDocumentsReadOptions("shops/12/verification/identity/old-file.jpg"),
      { token: "us-legacy-token" }
    );
  } finally {
    if (previousEu === undefined) delete process.env.KIMOXA_PRIVATE_DOCS_STORE_ID;
    else process.env.KIMOXA_PRIVATE_DOCS_STORE_ID = previousEu;
    if (previousLegacy === undefined) delete process.env.BLOB_READ_WRITE_TOKEN;
    else process.env.BLOB_READ_WRITE_TOKEN = previousLegacy;
    if (previousPrivate === undefined) delete process.env.PRIVATE_USER_CONTENT_BLOB_READ_WRITE_TOKEN;
    else process.env.PRIVATE_USER_CONTENT_BLOB_READ_WRITE_TOKEN = previousPrivate;
  }
});
