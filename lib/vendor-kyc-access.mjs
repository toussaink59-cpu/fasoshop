const VENDOR_KYC_ALLOWED_METHODS = new Map([
  ["/api/vendor/shop", new Set(["GET", "PATCH"])],
  ["/api/vendor/shop/documents", new Set(["GET", "POST"])],
]);

export function isVendorKycRouteAllowed(pathname, method) {
  return VENDOR_KYC_ALLOWED_METHODS.get(pathname)?.has(method) ?? false;
}
