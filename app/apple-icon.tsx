import { ImageResponse } from "next/og";
import { LADLE, LOGO_BOX, PORTION } from "@/components/logo";

export const size = { width: 180, height: 180 };
export const contentType = "image/png";

/** iOS rounds the corners itself, so the background runs to the edge. */
export default function AppleIcon() {
  return new ImageResponse(
    (
      <div style={{ width: "100%", height: "100%", display: "flex", alignItems: "center", justifyContent: "center", background: "#1d1d1f" }}>
        <svg width={81} height={108} viewBox={LOGO_BOX}>
          <path d={LADLE} fill="#ffffff" />
          <path d={PORTION} fill="#4a90f5" />
        </svg>
      </div>
    ),
    size,
  );
}
