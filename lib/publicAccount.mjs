// Seules ces colonnes de `users` peuvent être renvoyées au navigateur.
// Liste blanche : une colonne ajoutée plus tard reste privée par défaut.
export const PUBLIC_ACCOUNT_FIELDS = [
  "id", "email", "first_name", "last_name", "full_name", "phone", "date_of_birth",
  "nationality", "country_of_residence", "role", "provider", "google_id",
  "google_picture", "status", "created_at",
];

export function publicAccount(row) {
  if (!row) return null;
  return Object.fromEntries(PUBLIC_ACCOUNT_FIELDS.filter((k) => k in row).map((k) => [k, row[k]]));
}
