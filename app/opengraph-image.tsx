import { ImageResponse } from "next/og";

export const size = { width: 1200, height: 630 };
export const contentType = "image/png";
export const alt = "Roblox Pulse: what's moving on Roblox";

// The link preview Discord, Slack and X show for every page that has no image of its own.
export default function OpengraphImage() {
  return new ImageResponse(
    (
      <div style={{ width: "100%", height: "100%", display: "flex", flexDirection: "column", justifyContent: "center", padding: 80, background: "#0b0d10", color: "#e8ecf1" }}>
        <div style={{ display: "flex", alignItems: "center", gap: 24 }}>
          <svg width="96" height="96" viewBox="0 0 28 28">
            <rect x="1" y="1" width="26" height="26" rx="7" fill="#4a8be8" transform="rotate(-6 14 14)" />
            <polyline points="5,15 9,15 11.5,8 15,20 17.5,12 23,12" fill="none" stroke="#0b0d10" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round" />
          </svg>
          <div style={{ fontSize: 56, fontWeight: 700 }}>Roblox Pulse</div>
        </div>
        <div style={{ fontSize: 76, fontWeight: 800, marginTop: 48 }}>What&apos;s moving on Roblox</div>
        <div style={{ fontSize: 34, color: "#8c95a3", marginTop: 28 }}>Player history and revenue estimates for every game in Roblox&apos;s discovery lists.</div>
        <div style={{ fontSize: 30, color: "#4a8be8", marginTop: 56 }}>pulse.shipfox.me</div>
      </div>
    ),
    size,
  );
}
