// Échappement d'une cellule CSV (séparateur « ; »).
// Un texte commençant par = + - @, tabulation ou retour chariot serait exécuté
// comme formule par Excel : on le préfixe d'une apostrophe. Les nombres
// (dont les montants négatifs) ne sont pas modifiés.
export function csvCell(value) {
  let s = String(value ?? "");
  if (typeof value === "string" && /^[=+\-@\t\r]/.test(s)) s = `'${s}`;
  return /[";\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}
