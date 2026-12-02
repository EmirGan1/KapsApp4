import React from "react";
import rawAssets from "../../assets/ugurDrawAssets.json";
import { clamp } from "./drawMath";

interface AssetLayer {
  src: string;
  box: number[];
}
interface AssetSequence {
  frames: string[];
  box: number[];
}
interface UgurAssetsSubset {
  head: AssetLayer;
  mouth: AssetSequence;
  eye: AssetSequence;
}

const A = rawAssets as unknown as UgurAssetsSubset;

export type UgurOutfit = "host" | "derby";

export type UgurProp =
  | "none"
  | "folder"
  | "stamp"
  | "crystal"
  | "lamp"
  | "collar";

export interface TheatrePuppetUgurProps {
  /** Stage X position in percentage (0..100) */
  xPct: number;
  /** Stage Y baseline (feet) in percentage (0..100) */
  yPct: number;
  /** Uniform scale multiplier (1 = ~210px tall on desktop stage) */
  scale?: number;
  outfit?: UgurOutfit;
  facing?: "right" | "left" | "camera";
  /** 0..1 smile intensity */
  smile?: number;
  /** Force eyes closed (blinking / brief rest) */
  eyesClosed?: boolean;
  /** Head tilt in degrees */
  headTiltDeg?: number;
  /** Eye/head directional nudge (-1 left .. +1 right) */
  lookX?: number;
  /** Whole body anticipation / weight-shift lean in degrees */
  leanDeg?: number;
  /** Left arm rotation in degrees (0 = resting down, -120 = raised) */
  leftArmDeg?: number;
  /** Right arm rotation in degrees (0 = resting down, -120 = raised) */
  rightArmDeg?: number;
  /** Continuous walk phase in radians (0 = standing still) */
  walkPhase?: number;
  /** Continuous ambient seconds for subtle breathing & natural blinks */
  ambientSec?: number;
  holdingProp?: UgurProp;
  reducedMotion?: boolean;
  opacity?: number;
}

/**
 * Illustrated 2.5D miniature-theatre puppet for Uğur Hoca.
 * Integrates Uğur's exact portrait layers from ugurDrawAssets.json inside an
 * organic contoured head mask (cleanly removing the legacy black collar wedge)
 * paired with richly shaded storybook host & #10 derby outfits.
 */
const TheatrePuppetUgur: React.FC<TheatrePuppetUgurProps> = ({
  xPct,
  yPct,
  scale = 1,
  outfit = "host",
  facing = "right",
  smile = 0.45,
  eyesClosed = false,
  headTiltDeg = 0,
  lookX = 0,
  leanDeg = 0,
  leftArmDeg = 10,
  rightArmDeg = -10,
  walkPhase = 0,
  ambientSec = 0,
  holdingProp = "none",
  reducedMotion = false,
  opacity = 1,
}) => {
  const breath = reducedMotion ? 0 : Math.sin(ambientSec * 2.1) * 1.6;
  const walkStride = reducedMotion ? 0 : Math.sin(walkPhase);
  const walkBob = reducedMotion ? 0 : Math.abs(Math.cos(walkPhase)) * 3.2;

  // Natural periodic blink every ~3.4s
  const blinkCycle = ambientSec % 3.4;
  const isNaturalBlink = !reducedMotion && blinkCycle > 3.24 && blinkCycle < 3.38;

  const mouthIdx = clamp(
    Math.round(clamp(smile, 0, 1) * (A.mouth.frames.length - 1)),
    0,
    A.mouth.frames.length - 1
  );
  const eyeIdx =
    eyesClosed || isNaturalBlink
      ? Math.min(17, A.eye.frames.length - 1)
      : clamp(Math.round(clamp(smile, 0, 1) * 4), 0, 4);

  const flipX = facing === "left" ? -1 : 1;
  const bodyLean = reducedMotion ? 0 : leanDeg;
  const headRot = reducedMotion ? 0 : headTiltDeg + lookX * 3.0;
  const isDerby = outfit === "derby";

  // Head coordinates mapped cleanly to 68px head slot
  const headBox = A.head.box;
  const headScale = 68 / Math.max(1, headBox[2]);
  const headH = Math.round(headBox[3] * headScale);
  const eyeLeft = (A.eye.box[0] - headBox[0]) * headScale;
  const eyeTop = (A.eye.box[1] - headBox[1]) * headScale;
  const eyeW = A.eye.box[2] * headScale;
  const eyeH = A.eye.box[3] * headScale;
  const mouthLeft = (A.mouth.box[0] - headBox[0]) * headScale;
  const mouthTop = (A.mouth.box[1] - headBox[1]) * headScale;
  const mouthW = A.mouth.box[2] * headScale;
  const mouthH = A.mouth.box[3] * headScale;

  return (
    <div
      aria-hidden="true"
      className="pointer-events-none absolute left-0 top-0 select-none"
      style={{
        left: `${xPct}%`,
        top: `${yPct}%`,
        opacity,
        transform: `translate(-50%, -100%) scale(${scale.toFixed(3)})`,
        transformOrigin: "50% 100%",
        willChange: "transform, opacity",
      }}
    >
      {/* Grounded contact floor shadow */}
      <div
        className="mx-auto h-4 w-28 rounded-full blur-[5px]"
        style={{
          position: "absolute",
          bottom: "-5px",
          left: "50%",
          transform: "translateX(-50%)",
          background:
            "radial-gradient(50% 50% at 50% 50%, rgba(4,6,14,0.78), rgba(4,6,14,0) 76%)",
        }}
      />

      <div
        className="relative"
        style={{
          width: "140px",
          height: "220px",
          transform: `translate3d(0, ${(-walkBob).toFixed(2)}px, 0) scaleX(${flipX}) rotate(${bodyLean.toFixed(
            2
          )}deg)`,
          transformOrigin: "70px 212px",
        }}
      >
        <svg
          viewBox="0 0 140 220"
          className="absolute inset-0 h-full w-full overflow-visible drop-shadow-[0_12px_16px_rgba(3,5,12,0.62)]"
        >
          <defs>
            <linearGradient id="ugurJacketRich" x1="15%" y1="0%" x2="85%" y2="100%">
              <stop offset="0%" stopColor="#26334a" />
              <stop offset="50%" stopColor="#172133" />
              <stop offset="100%" stopColor="#0d1321" />
            </linearGradient>
            <linearGradient id="ugurTrouserRich" x1="0%" y1="0%" x2="100%" y2="100%">
              <stop offset="0%" stopColor="#1b2436" />
              <stop offset="100%" stopColor="#0c111d" />
            </linearGradient>
            <linearGradient id="ugurSkinWarm" x1="0%" y1="0%" x2="100%" y2="100%">
              <stop offset="0%" stopColor="#ecc09a" />
              <stop offset="100%" stopColor="#c78a60" />
            </linearGradient>
            <clipPath id="bjkJerseyOrganicClip">
              <path d="M44 82 C48 73 58 70 70 70 C82 70 92 73 96 82 L99 140 C88 145 52 145 41 140 Z" />
            </clipPath>
          </defs>

          {/* Back Leg */}
          <g
            style={{
              transform: `rotate(${(-walkStride * 18).toFixed(1)}deg)`,
              transformOrigin: "61px 142px",
            }}
          >
            {isDerby ? (
              <>
                <path d="M52 136 L68 136 L66 168 L53 168 Z" fill="#101827" />
                <path d="M55 166 L65 166 L64 186 L56 186 Z" fill="#d9a178" />
                <path d="M54 184 L66 184 L65 204 L55 204 Z" fill="#f8fafc" />
                <rect x="54" y="188" width="12" height="3.5" fill="#0f172a" />
                <path
                  d="M52 206 C52 202 68 202 72 206 C74 209 70 212 60 212 C53 212 52 209 52 206 Z"
                  fill="#0f172a"
                  stroke="#eab308"
                  strokeWidth="0.9"
                />
              </>
            ) : (
              <>
                <path
                  d="M53 137 L68 137 L65 204 L54 204 Z"
                  fill="url(#ugurTrouserRich)"
                  stroke="#334155"
                  strokeWidth="0.9"
                />
                <path
                  d="M52 206 C52 202 68 202 73 206 C75 209 70 212 60 212 C53 212 52 209 52 206 Z"
                  fill="#231c18"
                  stroke="#57473c"
                  strokeWidth="0.9"
                />
              </>
            )}
          </g>

          {/* Front Leg */}
          <g
            style={{
              transform: `rotate(${(walkStride * 18).toFixed(1)}deg)`,
              transformOrigin: "79px 142px",
            }}
          >
            {isDerby ? (
              <>
                <path d="M72 136 L88 136 L87 168 L74 168 Z" fill="#162033" />
                <path d="M75 166 L85 166 L84 186 L76 186 Z" fill="#e5af86" />
                <path d="M74 184 L86 184 L85 204 L75 204 Z" fill="#ffffff" />
                <rect x="74" y="188" width="12" height="3.5" fill="#0f172a" />
                <path
                  d="M72 206 C72 202 88 202 93 206 C95 209 90 212 80 212 C73 212 72 209 72 206 Z"
                  fill="#111827"
                  stroke="#facc15"
                  strokeWidth="1"
                />
              </>
            ) : (
              <>
                <path
                  d="M72 137 L87 137 L86 204 L74 204 Z"
                  fill="url(#ugurTrouserRich)"
                  stroke="#3b4963"
                  strokeWidth="0.9"
                />
                <path
                  d="M72 206 C72 202 88 202 94 206 C96 209 91 212 81 212 C73 212 72 209 72 206 Z"
                  fill="#2e241e"
                  stroke="#6b5648"
                  strokeWidth="0.9"
                />
              </>
            )}
          </g>

          {/* Back / Left Arm */}
          <g
            style={{
              transform: `translateY(${breath.toFixed(2)}px) rotate(${leftArmDeg.toFixed(1)}deg)`,
              transformOrigin: "47px 86px",
            }}
          >
            {isDerby ? (
              <>
                <path d="M42 79 C37 83 36 96 36 109 L48 109 L50 82 Z" fill="#f8fafc" stroke="#1e293b" strokeWidth="1" />
                <path d="M37 107 L46 107 L45 134 L37 134 Z" fill="url(#ugurSkinWarm)" />
              </>
            ) : (
              <>
                <path
                  d="M44 79 C38 82 36 98 35 132 L46 133 L50 84 Z"
                  fill="#161f30"
                  stroke="#3b4a66"
                  strokeWidth="1"
                />
                <rect x="36" y="130" width="10" height="4.5" rx="1.5" fill="#f1ece1" />
              </>
            )}
            <path
              d="M36 134 C35 141 37 146 41 146 C45 146 47 141 46 134 Z"
              fill="url(#ugurSkinWarm)"
              stroke="#8f5432"
              strokeWidth="0.8"
            />
          </g>

          {/* Torso — Sculpted Tailored Jacket OR Black-and-White #10 Jersey */}
          <g style={{ transform: `translateY(${breath.toFixed(2)}px)` }}>
            {isDerby ? (
              <>
                <path
                  d="M44 82 C48 73 58 70 70 70 C82 70 92 73 96 82 L99 140 C88 145 52 145 41 140 Z"
                  fill="#ffffff"
                  stroke="#0f172a"
                  strokeWidth="1.4"
                />
                <g clipPath="url(#bjkJerseyOrganicClip)">
                  <rect x="42" y="69" width="11" height="78" fill="#0f172a" />
                  <rect x="64" y="69" width="12" height="78" fill="#0f172a" />
                  <rect x="87" y="69" width="12" height="78" fill="#0f172a" />
                </g>
                <path d="M58 71 L70 84 L82 71" fill="none" stroke="#0f172a" strokeWidth="3.2" strokeLinejoin="round" />
                <circle cx="82" cy="92" r="4.5" fill="#111827" stroke="#facc15" strokeWidth="1.2" />
                <text
                  x="70"
                  y="119"
                  textAnchor="middle"
                  fill="#fbbf24"
                  stroke="#0f172a"
                  strokeWidth="2.4"
                  paintOrder="stroke"
                  fontSize="18"
                  fontWeight="900"
                  fontFamily="var(--font-display)"
                >
                  10
                </text>
              </>
            ) : (
              <>
                <path
                  d="M44 81 C48 73 58 70 70 70 C82 70 92 73 96 81 L100 142 C88 147 52 147 40 142 Z"
                  fill="url(#ugurJacketRich)"
                  stroke="#475569"
                  strokeWidth="1.2"
                />
                {/* Soft ivory shirt & tailored lapels */}
                <path d="M60 70 L70 102 L80 70 Z" fill="#f5efe4" />
                <path d="M57 71 L68 99 L54 96 Z" fill="#233047" stroke="#64748b" strokeWidth="0.8" />
                <path d="M83 71 L72 99 L86 96 Z" fill="#233047" stroke="#64748b" strokeWidth="0.8" />
                {/* Subtle warm pocket square & lapel pin */}
                <path d="M78 96 L87 96 L85 92 Z" fill="#f5c65c" opacity="0.9" />
                <circle cx="70" cy="115" r="2" fill="#475569" />
                <circle cx="70" cy="128" r="2" fill="#475569" />
              </>
            )}

            {/* Smooth anatomical neck connecting torso to head mask */}
            <path d="M62 56 L78 56 L77 73 C74 76 66 76 63 73 Z" fill="url(#ugurSkinWarm)" />
          </g>

          {/* Front / Right Arm + Hand Prop Contact */}
          <g
            style={{
              transform: `translateY(${breath.toFixed(2)}px) rotate(${rightArmDeg.toFixed(1)}deg)`,
              transformOrigin: "93px 86px",
            }}
          >
            {isDerby ? (
              <>
                <path d="M90 82 L98 79 C103 83 104 96 104 109 L92 109 Z" fill="#0f172a" stroke="#334155" strokeWidth="1" />
                <path d="M94 107 L103 107 L103 134 L95 134 Z" fill="url(#ugurSkinWarm)" />
              </>
            ) : (
              <>
                <path
                  d="M90 84 L96 79 C102 82 104 98 105 132 L94 133 Z"
                  fill="#1f2c42"
                  stroke="#475569"
                  strokeWidth="1"
                />
                <rect x="94" y="130" width="10" height="4.5" rx="1.5" fill="#f1ece1" />
              </>
            )}
            <path
              d="M94 134 C93 141 95 146 99 146 C103 146 105 141 104 134 Z"
              fill="url(#ugurSkinWarm)"
              stroke="#8f5432"
              strokeWidth="0.8"
            />

            {holdingProp === "folder" && (
              <g transform="translate(95, 134) rotate(12)">
                <rect x="-4" y="-12" width="24" height="18" rx="2" fill="#e8d3a2" stroke="#92400e" strokeWidth="1.2" />
                <line x1="0" y1="-6" x2="15" y2="-6" stroke="#92400e" strokeWidth="1.1" opacity="0.6" />
                <line x1="0" y1="-1" x2="12" y2="-1" stroke="#92400e" strokeWidth="1.1" opacity="0.5" />
              </g>
            )}
            {holdingProp === "stamp" && (
              <g transform="translate(94, 134)">
                <rect x="0" y="-10" width="14" height="10" rx="3" fill="#92400e" stroke="#f5d078" strokeWidth="1.2" />
                <rect x="-3" y="0" width="20" height="5" rx="1.5" fill="#fbbf24" stroke="#78350f" strokeWidth="1" />
              </g>
            )}
            {holdingProp === "crystal" && (
              <g transform="translate(100, 140)">
                <polygon points="0,-13 9,0 0,13 -9,0" fill="#fde68a" stroke="#f59e0b" strokeWidth="1.5" />
                <polygon points="0,-8 5,0 0,8 -5,0" fill="#fffbeb" opacity="0.85" />
              </g>
            )}
            {holdingProp === "lamp" && (
              <g transform="translate(100, 140)">
                <circle r="10" fill="#fef08a" stroke="#f59e0b" strokeWidth="1.6" />
                <circle r="5" fill="#ffffff" />
              </g>
            )}
          </g>
        </svg>

        {/* Contoured Head Container — clips off legacy black shoulder wedge cleanly */}
        <div
          className="absolute"
          style={{
            left: "36px",
            top: `${(4 + breath).toFixed(2)}px`,
            width: "68px",
            height: `${headH}px`,
            transform: `translate3d(${(lookX * 2.5).toFixed(2)}px, 0, 0) rotate(${headRot.toFixed(
              2
            )}deg)`,
            transformOrigin: "34px 58px",
            filter:
              "saturate(0.95) contrast(1.03) sepia(0.08) drop-shadow(0 4px 8px rgba(3,5,12,0.58))",
          }}
        >
          <div
            className="relative h-full w-full"
            style={{
              // Tight anatomical oval around hair, ears, and chin — removes the dark collar wedge completely!
              clipPath: "ellipse(38% 43% at 50% 44%)",
            }}
          >
            <img
              src={A.head.src}
              alt=""
              draggable={false}
              className="absolute inset-0 h-full w-full object-contain"
            />
            <img
              src={A.eye.frames[eyeIdx]}
              alt=""
              draggable={false}
              className="absolute max-w-none"
              style={{
                left: `${eyeLeft.toFixed(2)}px`,
                top: `${eyeTop.toFixed(2)}px`,
                width: `${eyeW.toFixed(2)}px`,
                height: `${eyeH.toFixed(2)}px`,
              }}
            />
            <img
              src={A.mouth.frames[mouthIdx]}
              alt=""
              draggable={false}
              className="absolute max-w-none"
              style={{
                left: `${mouthLeft.toFixed(2)}px`,
                top: `${mouthTop.toFixed(2)}px`,
                width: `${mouthW.toFixed(2)}px`,
                height: `${mouthH.toFixed(2)}px`,
              }}
            />
          </div>
        </div>
      </div>
    </div>
  );
};

export default React.memo(TheatrePuppetUgur);
