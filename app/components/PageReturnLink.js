import Link from "next/link";

export default function PageReturnLink({
  href = "/",
  label = "Retour à l’accueil",
  dark = false,
}) {
  return (
    <Link
      href={href}
      style={{
        display: "inline-flex",
        alignItems: "center",
        gap: 8,
        minHeight: 40,
        marginBottom: 16,
        fontSize: "0.88rem",
        fontWeight: 600,
        lineHeight: 1.2,
        color: dark ? "#d4af37" : "var(--ink-700, #2a3348)",
        textDecoration: "none",
      }}
    >
      <span aria-hidden="true">←</span>
      {label}
    </Link>
  );
}
