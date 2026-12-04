import { ImageResponse } from "next/og";
import { readFile } from "node:fs/promises";
import { join } from "node:path";

export const alt = "Ad Studio: every SurveyMonkey paid ad, previewed and scored";
export const size = { width: 1200, height: 630 };
export const contentType = "image/png";

export default async function Image() {
  const monkey = `data:image/png;base64,${(await readFile(join(process.cwd(), "public/brand/monkey-512.png"))).toString("base64")}`;
  return new ImageResponse(
    (
      <div style={{ width: "100%", height: "100%", display: "flex", alignItems: "center", gap: 64, padding: 96, background: "linear-gradient(135deg, #062317 0%, #08794A 70%, #089B5E 100%)", color: "white" }}>
        <img src={monkey} width={280} height={280} alt="" style={{ borderRadius: 62 }} />
        <div style={{ display: "flex", flexDirection: "column", gap: 24 }}>
          <div style={{ fontSize: 112, fontWeight: 800, lineHeight: 1 }}>Ad Studio</div>
          <div style={{ fontSize: 40, lineHeight: 1.3, color: "#D6F5DE", maxWidth: 640 }}>Every paid ad, previewed in place and scored on performance.</div>
        </div>
      </div>
    ),
    size,
  );
}
