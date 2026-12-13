import { ImageResponse } from "next/og";

export const dynamic = "force-static";

export async function GET() {
  return new ImageResponse(
    (
      <div
        style={{
          width: "100%",
          height: "100%",
          display: "flex",
          flexDirection: "column",
          justifyContent: "space-between",
          padding: "64px 72px",
          background: "#10201d",
          color: "#f5f4ed",
          fontFamily: "Arial, sans-serif",
          position: "relative",
          overflow: "hidden",
        }}
      >
        <div
          style={{
            position: "absolute",
            right: -110,
            top: -250,
            width: 690,
            height: 690,
            borderRadius: 345,
            border: "1px solid rgba(145, 218, 187, 0.18)",
            display: "flex",
          }}
        />
        <div style={{ display: "flex", alignItems: "center", gap: 16 }}>
          <div
            style={{
              width: 46,
              height: 46,
              borderRadius: 14,
              background: "#91dabb",
              color: "#10201d",
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              fontSize: 24,
              fontWeight: 800,
              letterSpacing: -2,
            }}
          >
            OB
          </div>
          <div style={{ display: "flex", flexDirection: "column", gap: 2 }}>
            <div style={{ fontSize: 22, fontWeight: 700, letterSpacing: -0.5 }}>Open Books</div>
            <div style={{ fontSize: 11, color: "#91dabb", letterSpacing: 2.5 }}>BY LUMEO</div>
          </div>
        </div>

        <div style={{ display: "flex", flexDirection: "column", gap: 22, maxWidth: 900 }}>
          <div style={{ fontSize: 62, fontWeight: 700, lineHeight: 1.08, letterSpacing: -2.7 }}>
            Turn your financial statements into verifiable data.
          </div>
          <div style={{ fontSize: 25, color: "#c1d1ca", lineHeight: 1.4, maxWidth: 820 }}>
            Trace each value to its source. Check the arithmetic before export.
          </div>
        </div>

        <div style={{ display: "flex", alignItems: "center", gap: 12 }}>
          <div style={{ width: 32, height: 3, background: "#91dabb", display: "flex" }} />
          <div style={{ fontSize: 14, color: "#91dabb", letterSpacing: 2 }}>SOURCE TRACE  /  VERIFIED OUTPUT</div>
        </div>
      </div>
    ),
    { width: 1200, height: 630 },
  );
}
