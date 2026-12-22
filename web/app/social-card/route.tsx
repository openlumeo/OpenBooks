import { ImageResponse } from "next/og";
import { stillPaths } from "@/components/paper/pixel-memory";

export const dynamic = "force-static";

const ink: Record<string, string> = {
  "--verified": "#0e6a47",
  "--mint-fill": "#ade6c4",
  "--plum-fill": "#ad8fd5",
  "--accent-2": "#6e4fa6",
};

export async function GET() {
  return new ImageResponse(
    (
      <div style={{
        width: "100%", height: "100%", display: "flex", flexDirection: "column",
        justifyContent: "space-between", padding: "48px 96px", background: "#f7f9f6",
        color: "#0b0f08", fontSize: 24, letterSpacing: -0.8,
      }}>
        <div style={{ display: "flex", justifyContent: "space-between", borderBottom: "1px solid #dbe2da", paddingBottom: 24 }}>
          <span>Open Books by Lumeo</span>
          <span style={{ color: "#0e6a47" }}>books.openlumeo.com</span>
        </div>
        <svg width="1008" height="180" viewBox="0 0 252 45">
          {stillPaths.map(({ fill, d }) => <path key={fill} fill={ink[fill]} d={d} />)}
        </svg>
        <div style={{ display: "flex", borderTop: "1px solid #dbe2da", paddingTop: 24, fontSize: 42, letterSpacing: -1.6 }}>
          Financial data, traceable to the source.
        </div>
      </div>
    ),
    { width: 1200, height: 630 },
  );
}
