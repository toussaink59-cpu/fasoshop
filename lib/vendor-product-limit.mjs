export const PRODUCT_LIMIT_WITHOUT_KYC = 10;

/**
 * A shop approved by Kimoxa may sell without KYC, but is limited to ten
 * products until the seller's identity has been verified by an administrator.
 */
export function isProductLimitReached(identityVerificationStatus, productCount) {
  if (identityVerificationStatus === "verified") return false;
  const count = Number(productCount);
  if (!Number.isInteger(count) || count < 0) {
    throw new TypeError("productCount must be a non-negative integer");
  }
  return count >= PRODUCT_LIMIT_WITHOUT_KYC;
}
