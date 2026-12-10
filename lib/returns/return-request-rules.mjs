export const RETURN_REQUEST_TYPES = Object.freeze(["withdrawal", "defect", "non_conformity", "other"]);
export const ACTIVE_RETURN_REQUEST_STATUSES = Object.freeze(["submitted", "under_review", "accepted"]);
export function isReturnRequestType(value) { return RETURN_REQUEST_TYPES.includes(value); }
export function isActiveReturnRequestStatus(value) { return ACTIVE_RETURN_REQUEST_STATUSES.includes(value); }
