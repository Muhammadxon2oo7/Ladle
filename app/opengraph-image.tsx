import { ImageResponse } from "next/og";
import { LADLE, LOGO_BOX, PORTION } from "@/components/logo";
import example from "@/data/site/example.json";

export const alt = "Ladle: cook for who is coming";
export const size = { width: 1200, height: 630 };
export const contentType = "image/png";

/** The same 88 kitchens as the home page: orange is left over, a ring is an order that was short. */
export default function Image() {
  const largest = Math.max(...example.list.map((k) => Math.abs(k.planned - k.served)));
  return new ImageResponse(
    (
      <div style={{ width: "100%", height: "100%", display: "flex", background: "#ffffff", color: "#1d1d1f", padding: 72, alignItems: "center", justifyContent: "space-between" }}>
        <div style={{ display: "flex", flexDirection: "column", width: 500 }}>
          <div style={{ display: "flex", alignItems: "center", gap: 20, fontSize: 44, letterSpacing: -1 }}>
            <svg width={48} height={64} viewBox={LOGO_BOX}>
              <path d={LADLE} fill="#1d1d1f" />
              <path d={PORTION} fill="#1466e0" />
            </svg>
            Ladle
          </div>
          <div style={{ fontSize: 84, lineHeight: 1.04, letterSpacing: -3, marginTop: 32, display: "flex" }}>Cook for who is coming.</div>
        </div>
        <div style={{ display: "flex", flexWrap: "wrap", width: 484 }}>
          {example.list.map((kitchen) => {
            const gap = kitchen.planned - kitchen.served;
            const diameter = Math.max(4, Math.sqrt(Math.abs(gap) / largest) * 46);
            return (
              <div key={kitchen.name} style={{ width: 44, height: 56, display: "flex", alignItems: "center", justifyContent: "center" }}>
                <div style={{ width: diameter, height: diameter, borderRadius: 99, background: gap >= 0 ? "#e0601a" : "transparent", border: gap < 0 ? "3px solid #1d1d1f" : "none" }} />
              </div>
            );
          })}
        </div>
      </div>
    ),
    size,
  );
}
