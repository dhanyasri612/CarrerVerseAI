import React from "react";
import CyraMascot from "./CyraMascot";

export default function CyraRobotAvatar({
  isSpeaking = false,
  size = 220,
}) {
  return (
    <div
      style={{
        width: "100%",
        height: size,
        borderRadius: "16px",
        background: "radial-gradient(circle at 50% 40%, #1e1b4b 0%, #0f172a 75%, #020617 100%)",
        border: "1px solid rgba(99, 102, 241, 0.3)",
        boxShadow: "inset 0 0 30px rgba(99, 102, 241, 0.15), 0 4px 20px rgba(0, 0, 0, 0.25)",
        display: "flex",
        flexDirection: "column",
        alignItems: "center",
        justifyContent: "center",
        position: "relative",
        overflow: "hidden",
      }}
    >
      <div
        style={{
          position: "absolute",
          width: 140,
          height: 140,
          borderRadius: "50%",
          background: isSpeaking
            ? "radial-gradient(circle, rgba(99, 102, 241, 0.45) 0%, transparent 70%)"
            : "radial-gradient(circle, rgba(56, 189, 248, 0.35) 0%, transparent 70%)",
          filter: "blur(20px)",
          transition: "all 0.3s ease",
        }}
      />
      <CyraMascot
        size={Math.max(64, Math.round(size * 0.78))}
        isSpeaking={isSpeaking}
        style={{ position: "relative", zIndex: 2 }}
      />
    </div>
  );
}
