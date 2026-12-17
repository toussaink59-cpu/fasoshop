import test from "node:test";
import assert from "node:assert/strict";
import {
  PRIVATE_DOCUMENTS_PATH_PREFIX,
  privateDocumentsReadToken,
  privateDocumentsWriteToken,
} from "../lib/private-documents-storage.mjs";

test("les nouveaux justificatifs utilisent exclusivement le token du Blob privé UE", () => {
  const previousEu = process.env.KIMOXA_PRIVATE_DOCS_READ_WRITE_TOKEN;
  const previousLegacy = process.env.BLOB_READ_WRITE_TOKEN;
  const previousPrivate = process.env.PRIVATE_USER_CONTENT_BLOB_READ_WRITE_TOKEN;

  try {
    process.env.KIMOXA_PRIVATE_DOCS_READ_WRITE_TOKEN = "eu-token";
    process.env.BLOB_READ_WRITE_TOKEN = "us-legacy-token";
    process.env.PRIVATE_USER_CONTENT_BLOB_READ_WRITE_TOKEN = "us-private-legacy-token";

    assert.equal(PRIVATE_DOCUMENTS_PATH_PREFIX, "eu-private/");
    assert.equal(privateDocumentsWriteToken(), "eu-token");
    assert.equal(privateDocumentsReadToken("eu-private/shops/12/verification/identity/file.jpg"), "eu-token");
  } finally {
    if (previousEu === undefined) delete process.env.KIMOXA_PRIVATE_DOCS_READ_WRITE_TOKEN;
    else process.env.KIMOXA_PRIVATE_DOCS_READ_WRITE_TOKEN = previousEu;
    if (previousLegacy === undefined) delete process.env.BLOB_READ_WRITE_TOKEN;
    else process.env.BLOB_READ_WRITE_TOKEN = previousLegacy;
    if (previousPrivate === undefined) delete process.env.PRIVATE_USER_CONTENT_BLOB_READ_WRITE_TOKEN;
    else process.env.PRIVATE_USER_CONTENT_BLOB_READ_WRITE_TOKEN = previousPrivate;
  }
});

test("un fichier UE ne retombe jamais sur le token américain si son token est absent", () => {
  const previousEu = process.env.KIMOXA_PRIVATE_DOCS_READ_WRITE_TOKEN;
  const previousLegacy = process.env.BLOB_READ_WRITE_TOKEN;
  const previousPrivate = process.env.PRIVATE_USER_CONTENT_BLOB_READ_WRITE_TOKEN;

  try {
    delete process.env.KIMOXA_PRIVATE_DOCS_READ_WRITE_TOKEN;
    process.env.BLOB_READ_WRITE_TOKEN = "us-legacy-token";
    process.env.PRIVATE_USER_CONTENT_BLOB_READ_WRITE_TOKEN = "us-private-legacy-token";

    assert.equal(privateDocumentsReadToken("eu-private/shops/12/file.pdf"), null);
    assert.equal(privateDocumentsWriteToken(), null);
  } finally {
    if (previousEu === undefined) delete process.env.KIMOXA_PRIVATE_DOCS_READ_WRITE_TOKEN;
    else process.env.KIMOXA_PRIVATE_DOCS_READ_WRITE_TOKEN = previousEu;
    if (previousLegacy === undefined) delete process.env.BLOB_READ_WRITE_TOKEN;
    else process.env.BLOB_READ_WRITE_TOKEN = previousLegacy;
    if (previousPrivate === undefined) delete process.env.PRIVATE_USER_CONTENT_BLOB_READ_WRITE_TOKEN;
    else process.env.PRIVATE_USER_CONTENT_BLOB_READ_WRITE_TOKEN = previousPrivate;
  }
});

test("les anciens fichiers et les conversations continuent d'utiliser le token historique", () => {
  const previousEu = process.env.KIMOXA_PRIVATE_DOCS_READ_WRITE_TOKEN;
  const previousLegacy = process.env.BLOB_READ_WRITE_TOKEN;
  const previousPrivate = process.env.PRIVATE_USER_CONTENT_BLOB_READ_WRITE_TOKEN;

  try {
    process.env.KIMOXA_PRIVATE_DOCS_READ_WRITE_TOKEN = "eu-token";
    process.env.BLOB_READ_WRITE_TOKEN = "us-legacy-token";
    process.env.PRIVATE_USER_CONTENT_BLOB_READ_WRITE_TOKEN = "us-private-legacy-token";

    assert.equal(privateDocumentsReadToken("shops/12/verification/identity/old-file.jpg"), "us-private-legacy-token");
    delete process.env.PRIVATE_USER_CONTENT_BLOB_READ_WRITE_TOKEN;
    assert.equal(privateDocumentsReadToken("shops/12/verification/identity/old-file.jpg"), "us-legacy-token");
  } finally {
    if (previousEu === undefined) delete process.env.KIMOXA_PRIVATE_DOCS_READ_WRITE_TOKEN;
    else process.env.KIMOXA_PRIVATE_DOCS_READ_WRITE_TOKEN = previousEu;
    if (previousLegacy === undefined) delete process.env.BLOB_READ_WRITE_TOKEN;
    else process.env.BLOB_READ_WRITE_TOKEN = previousLegacy;
    if (previousPrivate === undefined) delete process.env.PRIVATE_USER_CONTENT_BLOB_READ_WRITE_TOKEN;
    else process.env.PRIVATE_USER_CONTENT_BLOB_READ_WRITE_TOKEN = previousPrivate;
  }
});
