import React from "react";
import type { StudioVisualSpec } from "../../../shared/germanStudio";

interface StudioVisualCardProps {
  visual: StudioVisualSpec;
  size?: "sm" | "md" | "lg";
  className?: string;
}

const STROKE = "#1E293B";
const STROKE_SOFT = "#475569";

function isVeryDark(hex?: string | null): boolean {
  if (!hex || !hex.startsWith("#") || hex.length < 7) return false;
  const r = parseInt(hex.slice(1, 3), 16);
  const g = parseInt(hex.slice(3, 5), 16);
  const b = parseInt(hex.slice(5, 7), 16);
  return 0.299 * r + 0.587 * g + 0.114 * b < 55;
}

function isVeryLight(hex?: string | null): boolean {
  if (!hex || !hex.startsWith("#") || hex.length < 7) return false;
  const r = parseInt(hex.slice(1, 3), 16);
  const g = parseInt(hex.slice(3, 5), 16);
  const b = parseInt(hex.slice(5, 7), 16);
  return 0.299 * r + 0.587 * g + 0.114 * b > 225;
}

function renderVisualSvg(visual: StudioVisualSpec): React.ReactNode {
  const fill = visual.colorHex || "#3B82F6";
  const accent = visual.secondaryColorHex || (isVeryDark(fill) ? "#52525B" : "#CBD5E1");
  const outline = isVeryDark(fill) ? "#64748B" : STROKE;
  const detailStroke = isVeryDark(fill) ? "#CBD5E1" : "#1E293B";

  switch (visual.objectKey) {
    case "color_swatch":
      return (
        <g>
          <rect
            x="24"
            y="24"
            width="112"
            height="112"
            rx="28"
            fill={fill}
            stroke={isVeryLight(fill) ? "#64748B" : outline}
            strokeWidth="4"
          />
          <path
            d="M42 42 C58 34, 86 34, 114 42"
            fill="none"
            stroke={isVeryLight(fill) ? "#CBD5E1" : "rgba(255,255,255,0.45)"}
            strokeWidth="6"
            strokeLinecap="round"
          />
          <circle
            cx="48"
            cy="112"
            r="6"
            fill={isVeryLight(fill) ? "#CBD5E1" : "rgba(255,255,255,0.35)"}
          />
        </g>
      );

    /* ---------- CLOTHING ---------- */
    case "tshirt":
      return (
        <g stroke={outline} strokeWidth="3.5" strokeLinejoin="round">
          <path
            d="M54 32 L30 46 L18 72 L40 82 L46 66 L46 132 L114 132 L114 66 L120 82 L142 72 L130 46 L106 32 Q80 46 54 32 Z"
            fill={fill}
          />
          <path d="M62 36 Q80 50 98 36" fill="none" stroke={detailStroke} strokeWidth="3" />
        </g>
      );

    case "shirt":
      return (
        <g stroke={outline} strokeWidth="3.5" strokeLinejoin="round">
          <path
            d="M56 30 L30 44 L16 86 L34 92 L46 66 L46 132 L114 132 L114 66 L126 92 L144 86 L130 44 L104 30 L80 44 Z"
            fill={fill}
          />
          <path d="M56 30 L72 52 L80 44 L88 52 L104 30" fill={accent} />
          <line x1="80" y1="44" x2="80" y2="132" stroke={detailStroke} strokeWidth="2.5" />
          <circle cx="80" cy="64" r="2.6" fill={detailStroke} stroke="none" />
          <circle cx="80" cy="84" r="2.6" fill={detailStroke} stroke="none" />
          <circle cx="80" cy="104" r="2.6" fill={detailStroke} stroke="none" />
          <rect x="90" y="64" width="16" height="16" rx="2" fill="none" stroke={detailStroke} strokeWidth="2" />
        </g>
      );

    case "jacket":
      return (
        <g stroke={outline} strokeWidth="3.5" strokeLinejoin="round">
          <path
            d="M56 26 L30 42 L16 98 L36 104 L46 70 L46 134 L114 134 L114 70 L124 104 L144 98 L130 42 L104 26 L94 34 L66 34 Z"
            fill={fill}
          />
          <path d="M64 26 L80 46 L96 26" fill={accent} />
          <line x1="80" y1="46" x2="80" y2="134" stroke={detailStroke} strokeWidth="3" />
          <path d="M54 96 L70 96 L70 116 L54 116 Z" fill={accent} opacity="0.55" />
          <path d="M90 96 L106 96 L106 116 L90 116 Z" fill={accent} opacity="0.55" />
        </g>
      );

    case "coat":
      return (
        <g stroke={outline} strokeWidth="3.5" strokeLinejoin="round">
          <path
            d="M58 22 L32 36 L18 106 L36 110 L46 72 L42 142 L118 142 L114 72 L124 110 L142 106 L128 36 L102 22 L80 44 Z"
            fill={fill}
          />
          <path d="M58 22 L70 54 L80 44 L90 54 L102 22" fill={accent} />
          <line x1="80" y1="44" x2="80" y2="142" stroke={detailStroke} strokeWidth="2.5" />
          <circle cx="71" cy="70" r="3" fill={detailStroke} stroke="none" />
          <circle cx="89" cy="70" r="3" fill={detailStroke} stroke="none" />
          <circle cx="71" cy="92" r="3" fill={detailStroke} stroke="none" />
          <circle cx="89" cy="92" r="3" fill={detailStroke} stroke="none" />
        </g>
      );

    case "pants":
      return (
        <g stroke={outline} strokeWidth="3.5" strokeLinejoin="round">
          <path
            d="M46 24 L114 24 L120 138 L92 138 L80 74 L68 138 L40 138 Z"
            fill={fill}
          />
          <line x1="46" y1="36" x2="114" y2="36" stroke={detailStroke} strokeWidth="3" />
          <line x1="80" y1="24" x2="80" y2="56" stroke={detailStroke} strokeWidth="2.5" />
          <path d="M48 44 Q58 50 62 62" fill="none" stroke={detailStroke} strokeWidth="2" />
          <path d="M112 44 Q102 50 98 62" fill="none" stroke={detailStroke} strokeWidth="2" />
        </g>
      );

    case "dress":
      return (
        <g stroke={outline} strokeWidth="3.5" strokeLinejoin="round">
          <path
            d="M60 26 L70 26 L74 42 L86 42 L90 26 L100 26 L106 54 L96 72 L124 136 L36 136 L64 72 L54 54 Z"
            fill={fill}
          />
          <line x1="63" y1="72" x2="97" y2="72" stroke={detailStroke} strokeWidth="3" />
        </g>
      );

    case "sweater":
      return (
        <g stroke={outline} strokeWidth="3.5" strokeLinejoin="round">
          <path
            d="M54 30 L28 46 L16 102 L36 108 L46 72 L46 132 L114 132 L114 72 L124 108 L144 102 L132 46 L106 30 Q80 42 54 30 Z"
            fill={fill}
          />
          <rect x="46" y="120" width="68" height="12" fill={accent} />
          <path d="M56 30 Q80 44 104 30 L102 38 Q80 50 58 38 Z" fill={accent} />
          <line x1="52" y1="74" x2="108" y2="74" stroke={detailStroke} strokeWidth="2.5" strokeDasharray="6 4" />
        </g>
      );

    case "skirt":
      return (
        <g stroke={outline} strokeWidth="3.5" strokeLinejoin="round">
          <rect x="52" y="34" width="56" height="14" rx="3" fill={accent} />
          <path d="M52 48 L108 48 L128 128 L32 128 Z" fill={fill} />
          <line x1="70" y1="48" x2="62" y2="128" stroke={detailStroke} strokeWidth="2" opacity="0.6" />
          <line x1="90" y1="48" x2="98" y2="128" stroke={detailStroke} strokeWidth="2" opacity="0.6" />
        </g>
      );

    case "shoe":
      return (
        <g stroke={outline} strokeWidth="3.5" strokeLinejoin="round">
          <path
            d="M28 66 L54 66 L70 86 L122 92 Q138 95 138 110 L138 118 L24 118 L24 72 Z"
            fill={fill}
          />
          <rect x="22" y="112" width="118" height="12" rx="5" fill={accent} />
          <line x1="66" y1="82" x2="78" y2="76" stroke={detailStroke} strokeWidth="2.5" />
          <line x1="74" y1="88" x2="86" y2="82" stroke={detailStroke} strokeWidth="2.5" />
        </g>
      );

    case "scarf":
      return (
        <g stroke={outline} strokeWidth="3.5" strokeLinejoin="round">
          <rect x="34" y="42" width="92" height="28" rx="14" fill={fill} />
          <path d="M50 66 L76 66 L72 132 L46 132 Z" fill={fill} />
          <path d="M88 66 L112 66 L116 114 L92 114 Z" fill={fill} />
          <line x1="48" y1="118" x2="72" y2="118" stroke={accent} strokeWidth="5" />
          <line x1="48" y1="132" x2="48" y2="142" stroke={outline} strokeWidth="3" />
          <line x1="56" y1="132" x2="56" y2="142" stroke={outline} strokeWidth="3" />
          <line x1="64" y1="132" x2="64" y2="142" stroke={outline} strokeWidth="3" />
          <line x1="72" y1="132" x2="72" y2="142" stroke={outline} strokeWidth="3" />
        </g>
      );

    case "hat":
      return (
        <g stroke={outline} strokeWidth="3.5" strokeLinejoin="round">
          <path d="M44 96 C44 50, 116 50, 116 96 Z" fill={fill} />
          <rect x="44" y="84" width="72" height="12" fill={accent} />
          <ellipse cx="80" cy="100" rx="60" ry="14" fill={fill} />
        </g>
      );

    case "socks":
      return (
        <g stroke={outline} strokeWidth="3.5" strokeLinejoin="round">
          <path
            d="M46 28 L76 28 L76 86 L96 104 Q108 116 96 128 Q84 138 70 126 L46 102 Z"
            fill={fill}
          />
          <rect x="46" y="28" width="30" height="14" fill={accent} />
          <path
            d="M84 36 L110 36 L110 88 L128 104 Q138 114 128 124 Q118 134 106 124 L84 104 Z"
            fill={fill}
            opacity="0.92"
          />
          <rect x="84" y="36" width="26" height="12" fill={accent} />
        </g>
      );

    /* ---------- ANIMALS ---------- */
    case "dog":
      return (
        <g stroke={outline} strokeWidth="3.5" strokeLinejoin="round">
          <ellipse cx="40" cy="72" rx="14" ry="28" transform="rotate(14 40 72)" fill={accent} />
          <ellipse cx="120" cy="72" rx="14" ry="28" transform="rotate(-14 120 72)" fill={accent} />
          <circle cx="80" cy="78" r="40" fill={fill} />
          <ellipse cx="80" cy="94" rx="20" ry="15" fill="#F8FAFC" />
          <ellipse cx="80" cy="87" rx="8" ry="6" fill="#1E293B" />
          <circle cx="65" cy="70" r="4.5" fill="#1E293B" stroke="none" />
          <circle cx="95" cy="70" r="4.5" fill="#1E293B" stroke="none" />
          <path d="M72 99 Q80 106 88 99" fill="none" stroke="#1E293B" strokeWidth="3" strokeLinecap="round" />
        </g>
      );

    case "cat":
      return (
        <g stroke={outline} strokeWidth="3.5" strokeLinejoin="round">
          <polygon points="44,64 42,26 72,46" fill={fill} />
          <polygon points="116,64 118,26 88,46" fill={fill} />
          <circle cx="80" cy="84" r="38" fill={fill} />
          <circle cx="66" cy="78" r="4.5" fill="#1E293B" stroke="none" />
          <circle cx="94" cy="78" r="4.5" fill="#1E293B" stroke="none" />
          <polygon points="75,88 85,88 80,94" fill="#F472B6" />
          <path d="M72 99 Q80 104 88 99" fill="none" stroke={detailStroke} strokeWidth="2.5" strokeLinecap="round" />
          <line x1="26" y1="86" x2="54" y2="90" stroke={detailStroke} strokeWidth="2.5" />
          <line x1="26" y1="98" x2="54" y2="96" stroke={detailStroke} strokeWidth="2.5" />
          <line x1="134" y1="86" x2="106" y2="90" stroke={detailStroke} strokeWidth="2.5" />
          <line x1="134" y1="98" x2="106" y2="96" stroke={detailStroke} strokeWidth="2.5" />
        </g>
      );

    case "bird":
      return (
        <g stroke={outline} strokeWidth="3.5" strokeLinejoin="round">
          <polygon points="122,66 142,72 122,78" fill="#F59E0B" />
          <path d="M36 92 C36 56, 86 44, 114 62 C128 72, 122 108, 86 112 L42 112 L22 98 Z" fill={fill} />
          <path d="M58 84 C74 70, 96 74, 98 92 C82 98, 66 96, 58 84 Z" fill={accent} />
          <circle cx="104" cy="68" r="4" fill="#1E293B" stroke="none" />
          <line x1="74" y1="112" x2="70" y2="132" stroke="#1E293B" strokeWidth="3" />
          <line x1="92" y1="112" x2="96" y2="132" stroke="#1E293B" strokeWidth="3" />
        </g>
      );

    case "fish":
      return (
        <g stroke={outline} strokeWidth="3.5" strokeLinejoin="round">
          <polygon points="48,80 20,54 20,106" fill={accent} />
          <ellipse cx="88" cy="80" rx="46" ry="30" fill={fill} />
          <path d="M84 52 C92 38, 104 42, 102 54" fill={accent} />
          <circle cx="114" cy="74" r="4.5" fill="#1E293B" stroke="none" />
          <path d="M98 62 Q90 80 98 98" fill="none" stroke={detailStroke} strokeWidth="2.5" />
        </g>
      );

    case "rabbit":
      return (
        <g stroke={outline} strokeWidth="3.5" strokeLinejoin="round">
          <ellipse cx="64" cy="44" rx="11" ry="28" fill={fill} />
          <ellipse cx="96" cy="44" rx="11" ry="28" fill={fill} />
          <ellipse cx="64" cy="46" rx="5" ry="18" fill="#FBCFE8" stroke="none" />
          <ellipse cx="96" cy="46" rx="5" ry="18" fill="#FBCFE8" stroke="none" />
          <circle cx="80" cy="94" r="34" fill={fill} />
          <circle cx="68" cy="88" r="4" fill="#1E293B" stroke="none" />
          <circle cx="92" cy="88" r="4" fill="#1E293B" stroke="none" />
          <circle cx="80" cy="97" r="4" fill="#F472B6" stroke="none" />
          <path d="M72 106 Q80 112 88 106" fill="none" stroke="#1E293B" strokeWidth="2.5" strokeLinecap="round" />
        </g>
      );

    case "bear":
      return (
        <g stroke={outline} strokeWidth="3.5" strokeLinejoin="round">
          <circle cx="48" cy="48" r="16" fill={fill} />
          <circle cx="112" cy="48" r="16" fill={fill} />
          <circle cx="48" cy="48" r="8" fill={accent} stroke="none" />
          <circle cx="112" cy="48" r="8" fill={accent} stroke="none" />
          <circle cx="80" cy="86" r="42" fill={fill} />
          <ellipse cx="80" cy="98" rx="18" ry="14" fill="#FDE68A" />
          <ellipse cx="80" cy="92" rx="7" ry="5" fill="#1E293B" />
          <circle cx="64" cy="76" r="4.5" fill="#1E293B" stroke="none" />
          <circle cx="96" cy="76" r="4.5" fill="#1E293B" stroke="none" />
        </g>
      );

    /* ---------- FOOD & DRINK ---------- */
    case "apple":
      return (
        <g stroke={outline} strokeWidth="3.5" strokeLinejoin="round">
          <path d="M80 46 C78 30, 86 24, 92 24" fill="none" stroke="#78350F" strokeWidth="4" strokeLinecap="round" />
          <ellipse cx="96" cy="34" rx="14" ry="7" transform="rotate(-22 96 34)" fill="#22C55E" />
          <path
            d="M80 50 C58 38, 34 56, 38 88 C42 120, 62 136, 80 128 C98 136, 118 120, 122 88 C126 56, 102 38, 80 50 Z"
            fill={fill}
          />
          <path d="M54 68 C50 78, 52 90, 58 98" fill="none" stroke="rgba(255,255,255,0.5)" strokeWidth="4" strokeLinecap="round" />
        </g>
      );

    case "banana":
      return (
        <g stroke={outline} strokeWidth="3.5" strokeLinejoin="round">
          <path
            d="M34 106 C56 128, 114 116, 126 42 L116 36 C104 86, 68 104, 38 94 Z"
            fill={fill}
          />
          <rect x="116" y="30" width="10" height="10" rx="2" fill="#78350F" />
        </g>
      );

    case "bread":
      return (
        <g stroke={outline} strokeWidth="3.5" strokeLinejoin="round">
          <path
            d="M26 98 C26 56, 50 44, 80 44 C110 44, 134 56, 134 98 L134 114 C134 120, 128 124, 122 124 L38 124 C32 124, 26 120, 26 114 Z"
            fill={fill}
          />
          <path d="M56 52 L48 76" stroke="#FEF3C7" strokeWidth="4" strokeLinecap="round" />
          <path d="M82 50 L74 74" stroke="#FEF3C7" strokeWidth="4" strokeLinecap="round" />
          <path d="M106 54 L98 76" stroke="#FEF3C7" strokeWidth="4" strokeLinecap="round" />
        </g>
      );

    case "cheese":
      return (
        <g stroke={outline} strokeWidth="3.5" strokeLinejoin="round">
          <polygon points="24,116 136,116 136,68 24,84" fill={fill} />
          <polygon points="24,84 136,68 96,38" fill="#FEF08A" />
          <circle cx="56" cy="98" r="8" fill="#CA8A04" stroke="none" />
          <circle cx="94" cy="96" r="10" fill="#CA8A04" stroke="none" />
          <circle cx="118" cy="102" r="5" fill="#CA8A04" stroke="none" />
        </g>
      );

    case "coffee":
      return (
        <g stroke={outline} strokeWidth="3.5" strokeLinejoin="round">
          <path d="M62 34 Q56 44 64 52" fill="none" stroke={STROKE_SOFT} strokeWidth="3" strokeLinecap="round" />
          <path d="M84 30 Q78 40 86 50" fill="none" stroke={STROKE_SOFT} strokeWidth="3" strokeLinecap="round" />
          <path d="M114 70 L126 70 C138 70, 138 102, 126 102 L114 102" fill="none" strokeWidth="6" />
          <path d="M40 62 L114 62 L108 118 C106 126, 98 130, 77 130 C56 130, 48 126, 46 118 Z" fill={fill} />
          <ellipse cx="77" cy="62" rx="37" ry="8" fill="#451A03" />
          <ellipse cx="77" cy="134" rx="48" ry="6" fill={accent} />
        </g>
      );

    case "water":
      return (
        <g stroke={outline} strokeWidth="3.5" strokeLinejoin="round">
          <polygon points="48,34 112,34 102,132 58,132" fill="#E0F2FE" />
          <polygon points="52,66 108,66 102,130 58,130" fill={fill} stroke="none" />
          <ellipse cx="80" cy="66" rx="28" ry="6" fill="#7DD3FC" />
          <polygon points="48,34 112,34 102,132 58,132" fill="none" />
        </g>
      );

    case "tomato":
      return (
        <g stroke={outline} strokeWidth="3.5" strokeLinejoin="round">
          <circle cx="80" cy="88" r="44" fill={fill} />
          <path d="M80 46 L68 34 L76 46 L60 44 L76 52 L80 34 L84 52 L100 44 L84 46 L92 34 Z" fill="#16A34A" />
        </g>
      );

    case "carrot":
      return (
        <g stroke={outline} strokeWidth="3.5" strokeLinejoin="round">
          <path d="M104 42 C112 24, 126 24, 124 38 C134 36, 138 50, 120 56" fill="#22C55E" />
          <path d="M100 44 C112 44, 122 54, 118 66 L44 134 C36 140, 26 130, 32 122 Z" fill={fill} />
          <line x1="88" y1="62" x2="100" y2="74" stroke={detailStroke} strokeWidth="2.5" />
          <line x1="70" y1="80" x2="82" y2="92" stroke={detailStroke} strokeWidth="2.5" />
        </g>
      );

    case "cake":
      return (
        <g stroke={outline} strokeWidth="3.5" strokeLinejoin="round">
          <rect x="32" y="76" width="96" height="48" rx="8" fill={fill} />
          <path d="M32 76 Q48 92 64 76 Q80 92 96 76 Q112 92 128 76 L128 66 L32 66 Z" fill="#FFFBEB" />
          <rect x="76" y="42" width="8" height="24" fill="#3B82F6" />
          <ellipse cx="80" cy="34" rx="5" ry="9" fill="#F59E0B" />
        </g>
      );

    /* ---------- FURNITURE & HOME ---------- */
    case "table":
      return (
        <g stroke={outline} strokeWidth="3.5" strokeLinejoin="round">
          <rect x="20" y="54" width="120" height="18" rx="4" fill={fill} />
          <rect x="30" y="72" width="12" height="60" fill={accent} />
          <rect x="118" y="72" width="12" height="60" fill={accent} />
          <rect x="42" y="72" width="76" height="10" fill={fill} />
        </g>
      );

    case "chair":
      return (
        <g stroke={outline} strokeWidth="3.5" strokeLinejoin="round">
          <rect x="46" y="26" width="68" height="52" rx="6" fill={fill} />
          <rect x="42" y="78" width="76" height="14" rx="4" fill={fill} />
          <rect x="48" y="92" width="10" height="42" fill={accent} />
          <rect x="102" y="92" width="10" height="42" fill={accent} />
        </g>
      );

    case "bed":
      return (
        <g stroke={outline} strokeWidth="3.5" strokeLinejoin="round">
          <rect x="22" y="52" width="12" height="72" rx="3" fill="#78350F" />
          <rect x="126" y="76" width="12" height="48" rx="3" fill="#78350F" />
          <rect x="34" y="88" width="92" height="22" fill={accent} />
          <rect x="36" y="70" width="28" height="18" rx="6" fill="#F8FAFC" />
          <path d="M66 74 L126 74 L126 96 L66 96 Z" fill={fill} />
        </g>
      );

    case "sofa":
      return (
        <g stroke={outline} strokeWidth="3.5" strokeLinejoin="round">
          <rect x="30" y="52" width="100" height="42" rx="12" fill={fill} />
          <rect x="18" y="74" width="20" height="40" rx="8" fill={fill} />
          <rect x="122" y="74" width="20" height="40" rx="8" fill={fill} />
          <rect x="38" y="86" width="84" height="28" rx="6" fill={fill} />
          <line x1="80" y1="54" x2="80" y2="112" stroke={detailStroke} strokeWidth="2.5" />
          <rect x="30" y="114" width="10" height="12" fill="#475569" />
          <rect x="120" y="114" width="10" height="12" fill="#475569" />
        </g>
      );

    case "lamp":
      return (
        <g stroke={outline} strokeWidth="3.5" strokeLinejoin="round">
          <polygon points="50,30 110,30 124,78 36,78" fill={fill} />
          <rect x="75" y="78" width="10" height="46" fill="#94A3B8" />
          <rect x="52" y="122" width="56" height="12" rx="5" fill="#475569" />
        </g>
      );

    case "cup":
      return (
        <g stroke={outline} strokeWidth="3.5" strokeLinejoin="round">
          <path d="M108 62 L122 62 C136 62, 136 98, 122 98 L108 98" fill="none" strokeWidth="6" />
          <rect x="40" y="52" width="68" height="68" rx="12" fill={fill} />
          <line x1="40" y1="68" x2="108" y2="68" stroke={accent} strokeWidth="5" />
        </g>
      );

    case "clock":
      return (
        <g stroke={outline} strokeWidth="3.5" strokeLinejoin="round">
          <circle cx="80" cy="80" r="50" fill={fill} />
          <circle cx="80" cy="80" r="40" fill="#FFFFFF" />
          <line x1="80" y1="80" x2="80" y2="52" stroke="#1E293B" strokeWidth="4" strokeLinecap="round" />
          <line x1="80" y1="80" x2="102" y2="86" stroke="#1E293B" strokeWidth="4" strokeLinecap="round" />
          <circle cx="80" cy="80" r="4" fill="#1E293B" />
        </g>
      );

    case "key":
      return (
        <g stroke={outline} strokeWidth="3.5" strokeLinejoin="round">
          <circle cx="50" cy="80" r="24" fill={fill} />
          <circle cx="50" cy="80" r="9" fill="#FFFFFF" />
          <path d="M74 74 L136 74 L136 86 L122 86 L122 100 L110 100 L110 86 L98 86 L98 96 L88 96 L88 86 L74 86 Z" fill={fill} />
        </g>
      );

    case "window":
      return (
        <g stroke={outline} strokeWidth="3.5" strokeLinejoin="round">
          <rect x="30" y="28" width="100" height="104" rx="6" fill={accent} />
          <rect x="40" y="38" width="80" height="84" fill={fill} />
          <line x1="80" y1="38" x2="80" y2="122" stroke={outline} strokeWidth="4" />
          <line x1="40" y1="80" x2="120" y2="80" stroke={outline} strokeWidth="4" />
        </g>
      );

    case "door":
      return (
        <g stroke={outline} strokeWidth="3.5" strokeLinejoin="round">
          <rect x="42" y="22" width="76" height="116" rx="4" fill={fill} />
          <rect x="54" y="36" width="52" height="36" rx="2" fill={accent} opacity="0.45" />
          <rect x="54" y="84" width="52" height="40" rx="2" fill={accent} opacity="0.45" />
          <circle cx="104" cy="82" r="5" fill="#FACC15" />
        </g>
      );

    /* ---------- SCHOOL ---------- */
    case "book":
      return (
        <g stroke={outline} strokeWidth="3.5" strokeLinejoin="round">
          <path d="M36 30 L116 30 C122 30, 126 34, 126 40 L126 124 L42 124 C34 124, 30 118, 30 112 L30 38 C30 34, 32 30, 36 30 Z" fill={fill} />
          <path d="M36 112 L124 112 L124 128 L40 128 C34 128, 30 124, 30 118 C30 114, 32 112, 36 112 Z" fill="#FFFFFF" />
          <line x1="46" y1="30" x2="46" y2="112" stroke={detailStroke} strokeWidth="3" />
          <rect x="62" y="52" width="46" height="18" rx="3" fill={accent} />
        </g>
      );

    case "pen":
      return (
        <g stroke={outline} strokeWidth="3.5" strokeLinejoin="round">
          <path d="M114 30 L130 46 L56 120 L32 128 L40 104 Z" fill={fill} />
          <polygon points="32,128 40,104 56,120" fill="#FEF3C7" />
          <polygon points="32,128 35,119 41,125" fill="#1E293B" />
          <line x1="100" y1="44" x2="116" y2="60" stroke={detailStroke} strokeWidth="3" />
        </g>
      );

    case "backpack":
      return (
        <g stroke={outline} strokeWidth="3.5" strokeLinejoin="round">
          <path d="M62 34 C62 20, 98 20, 98 34" fill="none" strokeWidth="6" />
          <rect x="38" y="36" width="84" height="96" rx="22" fill={fill} />
          <rect x="50" y="84" width="60" height="36" rx="10" fill={accent} />
          <line x1="56" y1="96" x2="104" y2="96" stroke={detailStroke} strokeWidth="3" />
        </g>
      );

    case "notebook":
      return (
        <g stroke={outline} strokeWidth="3.5" strokeLinejoin="round">
          <rect x="40" y="24" width="84" height="112" rx="8" fill={fill} />
          <rect x="54" y="42" width="54" height="24" rx="4" fill="#FFFFFF" />
          {[36, 56, 76, 96, 116].map((y) => (
            <rect key={y} x="30" y={y} width="18" height="6" rx="3" fill="#475569" />
          ))}
        </g>
      );

    /* ---------- TRANSPORT ---------- */
    case "car":
      return (
        <g stroke={outline} strokeWidth="3.5" strokeLinejoin="round">
          <path d="M36 82 L52 52 L108 52 L124 82 Z" fill={fill} />
          <path d="M46 80 L58 60 L102 60 L114 80 Z" fill="#E0F2FE" />
          <rect x="20" y="80" width="120" height="32" rx="10" fill={fill} />
          <circle cx="48" cy="114" r="14" fill="#1E293B" />
          <circle cx="48" cy="114" r="6" fill="#CBD5E1" />
          <circle cx="112" cy="114" r="14" fill="#1E293B" />
          <circle cx="112" cy="114" r="6" fill="#CBD5E1" />
          <rect x="128" y="88" width="10" height="8" rx="2" fill="#FACC15" />
        </g>
      );

    case "bus":
      return (
        <g stroke={outline} strokeWidth="3.5" strokeLinejoin="round">
          <rect x="20" y="42" width="120" height="68" rx="12" fill={fill} />
          <rect x="30" y="54" width="28" height="24" rx="3" fill="#E0F2FE" />
          <rect x="66" y="54" width="28" height="24" rx="3" fill="#E0F2FE" />
          <rect x="102" y="54" width="28" height="24" rx="3" fill="#E0F2FE" />
          <circle cx="48" cy="114" r="13" fill="#1E293B" />
          <circle cx="112" cy="114" r="13" fill="#1E293B" />
          <circle cx="48" cy="114" r="5" fill="#CBD5E1" />
          <circle cx="112" cy="114" r="5" fill="#CBD5E1" />
        </g>
      );

    case "train":
      return (
        <g stroke={outline} strokeWidth="3.5" strokeLinejoin="round">
          <rect x="36" y="28" width="88" height="88" rx="16" fill={fill} />
          <rect x="48" y="42" width="64" height="34" rx="6" fill="#E0F2FE" />
          <circle cx="56" cy="96" r="6" fill="#FACC15" />
          <circle cx="104" cy="96" r="6" fill="#FACC15" />
          <line x1="48" y1="116" x2="34" y2="136" stroke="#334155" strokeWidth="5" strokeLinecap="round" />
          <line x1="112" y1="116" x2="126" y2="136" stroke="#334155" strokeWidth="5" strokeLinecap="round" />
          <line x1="38" y1="128" x2="122" y2="128" stroke="#334155" strokeWidth="4" />
        </g>
      );

    case "bicycle":
      return (
        <g stroke={outline} strokeWidth="3.5" strokeLinejoin="round" fill="none">
          <circle cx="44" cy="108" r="24" stroke="#1E293B" strokeWidth="5" />
          <circle cx="116" cy="108" r="24" stroke="#1E293B" strokeWidth="5" />
          <path d="M44 108 L74 72 L106 72 L116 108 M74 72 L80 108 L44 108 M106 72 L80 108" stroke={fill} strokeWidth="5" />
          <line x1="64" y1="64" x2="82" y2="64" stroke="#1E293B" strokeWidth="5" strokeLinecap="round" />
          <path d="M102 58 L114 58" stroke="#1E293B" strokeWidth="5" strokeLinecap="round" />
          <line x1="106" y1="72" x2="108" y2="58" stroke="#1E293B" strokeWidth="4" />
        </g>
      );

    case "airplane":
      return (
        <g stroke={outline} strokeWidth="3.5" strokeLinejoin="round">
          <path
            d="M22 86 L68 74 L92 34 L106 38 L94 74 L132 70 C142 70, 144 82, 132 86 L94 90 L106 126 L92 128 L68 90 L38 96 L28 110 L20 108 L26 90 Z"
            fill={fill}
          />
        </g>
      );

    case "ship":
      return (
        <g stroke={outline} strokeWidth="3.5" strokeLinejoin="round">
          <rect x="66" y="34" width="28" height="22" rx="3" fill={accent} />
          <rect x="48" y="56" width="64" height="24" rx="4" fill="#FFFFFF" />
          <polygon points="24,80 136,80 120,114 40,114" fill={fill} />
          <path d="M22 126 Q42 116 62 126 T102 126 T140 126" fill="none" stroke="#0EA5E9" strokeWidth="5" strokeLinecap="round" />
        </g>
      );

    /* ---------- WEATHER ---------- */
    case "sun":
      return (
        <g stroke={outline} strokeWidth="3.5" strokeLinecap="round">
          <circle cx="80" cy="80" r="30" fill={fill} />
          {[0, 45, 90, 135, 180, 225, 270, 315].map((deg) => {
            const rad = (deg * Math.PI) / 180;
            const x1 = 80 + Math.cos(rad) * 40;
            const y1 = 80 + Math.sin(rad) * 40;
            const x2 = 80 + Math.cos(rad) * 54;
            const y2 = 80 + Math.sin(rad) * 54;
            return <line key={deg} x1={x1} y1={y1} x2={x2} y2={y2} stroke="#F59E0B" strokeWidth="5" />;
          })}
        </g>
      );

    case "cloud":
      return (
        <g stroke={outline} strokeWidth="3.5" strokeLinejoin="round">
          <path
            d="M44 108 L116 108 C130 108, 138 98, 138 86 C138 74, 128 64, 114 64 C110 46, 94 36, 76 38 C60 40, 48 52, 46 66 C32 68, 22 78, 22 90 C22 100, 32 108, 44 108 Z"
            fill={fill}
          />
        </g>
      );

    case "rain":
      return (
        <g stroke={outline} strokeWidth="3.5" strokeLinejoin="round">
          <path
            d="M44 92 L116 92 C128 92, 136 84, 136 74 C136 62, 126 54, 114 54 C110 38, 94 30, 78 32 C62 34, 52 44, 50 56 C36 58, 26 66, 26 76 C26 86, 34 92, 44 92 Z"
            fill="#94A3B8"
          />
          <line x1="52" y1="104" x2="44" y2="124" stroke={fill} strokeWidth="5" strokeLinecap="round" />
          <line x1="78" y1="104" x2="70" y2="128" stroke={fill} strokeWidth="5" strokeLinecap="round" />
          <line x1="104" y1="104" x2="96" y2="124" stroke={fill} strokeWidth="5" strokeLinecap="round" />
        </g>
      );

    case "snow":
      return (
        <g stroke={outline} strokeWidth="3.5" strokeLinejoin="round">
          <path
            d="M44 88 L116 88 C128 88, 136 80, 136 70 C136 60, 126 50, 114 50 C110 36, 94 28, 78 30 C62 32, 52 42, 50 52 C36 54, 26 62, 26 72 C26 82, 34 88, 44 88 Z"
            fill="#CBD5E1"
          />
          {[52, 80, 108].map((cx, i) => (
            <g key={cx} stroke="#38BDF8" strokeWidth="3" strokeLinecap="round">
              <line x1={cx} y1={102 + (i % 2) * 8} x2={cx} y2={122 + (i % 2) * 8} />
              <line x1={cx - 9} y1={112 + (i % 2) * 8} x2={cx + 9} y2={112 + (i % 2) * 8} />
            </g>
          ))}
        </g>
      );

    case "wind":
      return (
        <g fill="none" stroke={fill} strokeWidth="6" strokeLinecap="round">
          <path d="M24 64 L96 64 C112 64, 112 44, 96 44 C86 44, 82 52, 86 58" />
          <path d="M24 88 L122 88 C138 88, 138 110, 120 110 C110 110, 106 102, 110 96" />
          <path d="M36 112 L84 112" />
        </g>
      );

    /* ---------- PLACES & BODY ---------- */
    case "house":
      return (
        <g stroke={outline} strokeWidth="3.5" strokeLinejoin="round">
          <polygon points="80,24 22,72 138,72" fill="#EF4444" />
          <rect x="36" y="72" width="88" height="62" fill={fill} />
          <rect x="68" y="94" width="24" height="40" fill="#78350F" />
          <rect x="46" y="84" width="16" height="16" fill="#E0F2FE" />
          <rect x="98" y="84" width="16" height="16" fill="#E0F2FE" />
        </g>
      );

    case "tree":
      return (
        <g stroke={outline} strokeWidth="3.5" strokeLinejoin="round">
          <rect x="70" y="92" width="20" height="42" rx="3" fill="#78350F" />
          <circle cx="80" cy="56" r="30" fill={fill} />
          <circle cx="56" cy="76" r="24" fill={fill} />
          <circle cx="104" cy="76" r="24" fill={fill} />
        </g>
      );

    case "flower":
      return (
        <g stroke={outline} strokeWidth="3.5" strokeLinejoin="round">
          <line x1="80" y1="74" x2="80" y2="136" stroke="#16A34A" strokeWidth="6" strokeLinecap="round" />
          <ellipse cx="96" cy="112" rx="14" ry="7" transform="rotate(-24 96 112)" fill="#22C55E" />
          {[0, 60, 120, 180, 240, 300].map((deg) => {
            const rad = (deg * Math.PI) / 180;
            return (
              <circle
                key={deg}
                cx={80 + Math.cos(rad) * 22}
                cy={58 + Math.sin(rad) * 22}
                r="14"
                fill={fill}
              />
            );
          })}
          <circle cx="80" cy="58" r="14" fill="#FACC15" />
        </g>
      );

    case "heart":
      return (
        <g stroke={outline} strokeWidth="3.5" strokeLinejoin="round">
          <path
            d="M80 128 C76 124, 28 94, 28 62 C28 42, 44 30, 60 30 C70 30, 76 36, 80 44 C84 36, 90 30, 100 30 C116 30, 132 42, 132 62 C132 94, 84 124, 80 128 Z"
            fill={fill}
          />
        </g>
      );

    case "hand":
      return (
        <g stroke={outline} strokeWidth="3.5" strokeLinejoin="round">
          <path
            d="M52 132 L52 78 L42 66 C36 60, 44 50, 52 56 L58 64 L58 36 C58 28, 70 28, 70 36 L70 62 L74 30 C74 22, 86 22, 86 30 L86 62 L92 34 C92 26, 104 26, 104 34 L104 68 L110 46 C112 38, 122 42, 120 50 L114 96 C112 118, 100 132, 82 132 Z"
            fill={fill}
          />
        </g>
      );

    case "eye":
      return (
        <g stroke={outline} strokeWidth="3.5" strokeLinejoin="round">
          <path d="M18 80 Q80 30 142 80 Q80 130 18 80 Z" fill="#FFFFFF" />
          <circle cx="80" cy="80" r="24" fill={fill} />
          <circle cx="80" cy="80" r="10" fill="#1E293B" />
          <circle cx="88" cy="72" r="4" fill="#FFFFFF" stroke="none" />
        </g>
      );

    default:
      return (
        <g stroke={outline} strokeWidth="3.5" strokeLinejoin="round">
          <rect x="34" y="34" width="92" height="92" rx="22" fill={fill} />
          <circle cx="80" cy="80" r="20" fill={accent} />
        </g>
      );
  }
}

export const StudioVisualCard: React.FC<StudioVisualCardProps> = ({
  visual,
  size = "lg",
  className = "",
}) => {
  const dimCls =
    size === "sm"
      ? "h-20 w-20 p-2"
      : size === "md"
        ? "h-28 w-28 sm:h-32 sm:w-32 p-2.5"
        : "h-40 w-40 sm:h-44 sm:w-44 p-3";

  return (
    <div
      role="img"
      aria-label={visual.accessibleDescTr}
      className={`inline-flex items-center justify-center rounded-2xl border border-[var(--kg-border)] bg-white/95 shadow-sm ${dimCls} ${className}`}
    >
      <svg
        viewBox="0 0 160 160"
        className="h-full w-full"
        aria-hidden="true"
        focusable="false"
      >
        {renderVisualSvg(visual)}
      </svg>
    </div>
  );
};
