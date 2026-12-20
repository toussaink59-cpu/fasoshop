import { ImageResponse } from "next/og";

// Image de partage 1200×630 (WhatsApp, Facebook, X, LinkedIn…).
export const alt = "Kimoxa — la marketplace qui connecte l'Afrique";
export const size = { width: 1200, height: 630 };
export const contentType = "image/png";

export default function OpengraphImage() {
  return new ImageResponse(
    (
      <div
        style={{
          width: "100%",
          height: "100%",
          display: "flex",
          flexDirection: "column",
          alignItems: "center",
          justifyContent: "center",
          background: "#0d1220",
          color: "#ffffff",
        }}
      >
        <div style={{ fontSize: 120, fontWeight: 800, color: "#d4af37", letterSpacing: -2 }}>
          Kimoxa
        </div>
        <div style={{ fontSize: 40, marginTop: 24, opacity: 0.92 }}>
          La marketplace multi-vendeurs du Burkina Faso
        </div>
        <div style={{ fontSize: 28, marginTop: 20, opacity: 0.7 }}>
          Achetez local · Paiement Mobile Money sécurisé
        </div>
      </div>
    ),
    size
  );
}
