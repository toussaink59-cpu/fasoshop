import test from "node:test";
import assert from "node:assert/strict";
import { RETURN_REQUEST_TYPES, ACTIVE_RETURN_REQUEST_STATUSES, isReturnRequestType, isActiveReturnRequestStatus } from "../lib/returns/return-request-rules.mjs";

test("les motifs de retour sont limités aux cas prévus", () => {
  assert.deepEqual(RETURN_REQUEST_TYPES, ["withdrawal", "defect", "non_conformity", "other"]);
  for (const type of RETURN_REQUEST_TYPES) assert.equal(isReturnRequestType(type), true);
  assert.equal(isReturnRequestType("refund_now"), false);
  assert.equal(isReturnRequestType(null), false);
});

test("une demande active bloque la libération jusqu'à son rejet ou sa clôture", () => {
  assert.deepEqual(ACTIVE_RETURN_REQUEST_STATUSES, ["submitted", "under_review", "accepted"]);
  for (const status of ACTIVE_RETURN_REQUEST_STATUSES) assert.equal(isActiveReturnRequestStatus(status), true);
  assert.equal(isActiveReturnRequestStatus("rejected"), false);
  assert.equal(isActiveReturnRequestStatus("closed"), false);
});
