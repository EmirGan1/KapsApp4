import React from "react";
import { createRoot } from "react-dom/client";
import "../src/index.css";
import HaxBallGame from "../src/components/games/haxball/HaxBallGame";

import { HaxBallSimulation } from '../src/games/haxball/physics';
const originalStep = HaxBallSimulation.prototype.step;
HaxBallSimulation.prototype.step = function() {
  document.documentElement.dataset.physicsSteps = String(Number(document.documentElement.dataset.physicsSteps || 0) + 1);
  return originalStep.call(this);
};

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
