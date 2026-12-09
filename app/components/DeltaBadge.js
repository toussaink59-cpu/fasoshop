// Badge de variation (%) partagé par les dashboards vendeur et admin.
//
// Dashboards KIMOXA - correctif MET-1/MET-2.
// Avant ce composant, chaque carte KPI recalculait son propre badge, sans
// tenir compte de l'existence d'une période de référence :
//   - un delta absent donnait "NaN%" (Math.abs(undefined)) ;
//   - un delta valant 0 parce que la période précédente était vide
//     s'affichait "▲ 0%", ce qui laisse croire à une stagnation alors
//     qu'aucune comparaison n'est possible.
//
// Règle appliquée ici : une variation n'est affichée QUE si la période de
// référence contient une valeur (> 0). Sinon le badge n'est pas rendu.

const fmtPct = (n) =>
  Math.abs(n).toLocaleString("fr-FR", { maximumFractionDigits: 1 });

/**
 * @param {number|null|undefined} delta      variation en % (peut être négative)
 * @param {number|null|undefined} baseline   valeur de la période de référence
 * @param {string} [title]                   infobulle : ce à quoi on compare
 */
export default function DeltaBadge({ delta, baseline, title }) {
  const d = Number(delta);
  const b = Number(baseline);

  // Pas de référence exploitable -> aucune variation à montrer.
  if (!Number.isFinite(d) || !Number.isFinite(b) || b <= 0) return null;

  // Variation inférieure à 0,05 % : présentée comme stable, sans flèche.
  if (Math.abs(d) < 0.05) {
    return (
      <span className="kpi-delta kpi-delta--flat" title={title}>
        = stable
      </span>
    );
  }

  const up = d > 0;
  return (
    <span
      className={`kpi-delta ${up ? "kpi-delta--up" : "kpi-delta--down"}`}
      title={title}
    >
      {up ? "▲" : "▼"} {fmtPct(d)} %
    </span>
  );
}
