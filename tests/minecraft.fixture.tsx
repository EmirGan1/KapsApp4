import React from "react";
import { createRoot } from "react-dom/client";
import MinecraftPanel from "../src/components/MinecraftPanel";
import "../src/index.css";
localStorage.setItem("lan_token", "mc-browser-fixture");
createRoot(document.getElementById("root")!).render(
  <div
    style={{
      background: "#0b1018",
      minHeight: "100vh",
      padding: "12px",
      fontFamily: "Inter, system-ui, sans-serif",
    }}
  >
    <div style={{ maxWidth: 1280, margin: "auto" }}>
      <MinecraftPanel />
    </div>
  </div>,
);
