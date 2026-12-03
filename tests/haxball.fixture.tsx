import React from "react";
import { createRoot } from "react-dom/client";
import "../src/index.css";
import HaxBallGame from "../src/components/games/haxball/HaxBallGame";

createRoot(document.getElementById("root")!).render(
  <div className="h-screen w-screen overflow-hidden bg-[#0d141c]">
    <HaxBallGame
      username="Emirhan"
      currentUserId={1}
      onBack={() => {
        const root = document.getElementById("root");
        if (root) root.textContent = "Oyunlara Dönüldü";
      }}
    />
  </div>,
);
