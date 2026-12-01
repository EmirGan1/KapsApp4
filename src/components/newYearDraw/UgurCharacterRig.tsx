import React, { forwardRef, useImperativeHandle, useRef } from "react";
import rawAssets from "../../assets/ugurDrawAssets.json";
import {
  RAD,
  UGUR_ELBOW,
  UGUR_REST_TIP,
  UGUR_SHOULDER,
  clamp,
  clampHandTarget,
  fbm,
  solveUgurIk,
} from "./drawMath";

interface AssetLayer {
  src: string;
  box: number[];
  scale?: number;
}

interface AssetSequence {
  frames: string[];
  box: number[];
}

interface UgurAssetsData {
  body: AssetLayer;
  upper: AssetLayer;
  fore: AssetLayer;
  head: AssetLayer;
  mouth: AssetSequence;
  eye: AssetSequence;
  rig: {
    shoulder: number[];
    elbow: number[];
    imgW: number;
    imgH: number;
  };
  palette: Record<string, string>;
}

const A = rawAssets as unknown as UgurAssetsData;

export interface UgurFrameInput {
  /** Monotonic wall time in seconds for breathing, sway, blinking */
  ambientTime: number;
  /** Frame delta in seconds (clamped <= 0.05) */
  dt: number;
  /** Smile amount 0..1 */
  smile: number;
  /** Wink amount 0..1 */
  wink: number;
  /** Horizontal lean in rig-scaled pixels (0..22) */
  leanPx: number;
  /** Torso lean rotation in degrees toward the draw table (0..8) */
  leanRotDeg: number;
  /** Extra head turn in degrees toward the table */
  headTurnExtraDeg: number;
  /** Extra head nod in rig pixels */
  headNodExtraPx?: number;
  /** Target hand position in figure space (1024x1536), defaults to rest tip */
  handGoalFig?: [number, number] | null;
  /** Amplitude multiplier for idle arm swing (0 when actively reaching) */
  idleArmSwingWeight: number;
  /** If true, freezes subtle motion for prefers-reduced-motion */
  reducedMotion?: boolean;
}

export interface UgurRigHandle {
  updateFrame: (input: UgurFrameInput) => void;
  resetSpring: () => void;
  /** Returns screen-space (client) coordinates of a point in figure space (1024x1536) */
  figPointToClient: (figPt: readonly [number, number]) => { x: number; y: number } | null;
  /** Returns current hand tip in client coordinates */
  getHandClientPos: () => { x: number; y: number } | null;
  /** Returns Uğur's eye glint point [536, 128] in client coordinates */
  getEyeGlintClientPos: () => { x: number; y: number } | null;
  /** Returns Uğur's face focal point [510, 175] in client coordinates */
  getFaceClientPos: () => { x: number; y: number } | null;
  /** Converts a client-space coordinate into current figure space (1024x1536) */
  clientToFigPoint: (clientX: number, clientY: number) => [number, number] | null;
}

export interface UgurCharacterRigProps {
  /** Scale factor applied to the 1024x1536 rig coordinate system */
  rigScale: number;
  /** Optional horizontal pixel offset inside the slot */
  offsetX?: number;
  /** Optional vertical pixel offset inside the slot */
  offsetY?: number;
  className?: string;
}

function setCrossfade(
  els: Array<HTMLImageElement | null>,
  a: number,
  b: number,
  f: number
) {
  for (let i = 0; i < els.length; i++) {
    const el = els[i];
    if (!el) continue;
    const o = a === b ? (i === a ? 1 : 0) : i === a ? 1 - f : i === b ? f : 0;
    const str = o <= 0.001 ? "0" : o >= 0.999 ? "1" : o.toFixed(3);
    if (el.style.opacity !== str) {
      el.style.opacity = str;
    }
  }
}

const UgurCharacterRig = forwardRef<UgurRigHandle, UgurCharacterRigProps>(
  function UgurCharacterRig({ rigScale, offsetX = 0, offsetY = 0, className = "" }, ref) {
    const figRef = useRef<HTMLDivElement | null>(null);
    const figInnerRef = useRef<HTMLDivElement | null>(null);
    const shadowRef = useRef<HTMLDivElement | null>(null);
    const armRootRef = useRef<HTMLDivElement | null>(null);
    const elbowRef = useRef<HTMLDivElement | null>(null);
    const headRootRef = useRef<HTMLDivElement | null>(null);
    const mouthRefs = useRef<Array<HTMLImageElement | null>>([]);
    const eyeRefs = useRef<Array<HTMLImageElement | null>>([]);

    // Imperative animation state (zero React re-renders per frame)
    const stateRef = useRef({
      ikT: [UGUR_REST_TIP[0], UGUR_REST_TIP[1]] as [number, number],
      ikV: [0, 0] as [number, number],
      blinkNext: 2.1,
      blinkPhase: -1,
      lastBodyRot: 0,
      lastSwayX: 0,
      lastBreathY: 0,
      lastLeanPx: 0,
      lastScale: rigScale,
      lastOffsetX: offsetX,
      lastOffsetY: offsetY,
    });

    stateRef.current.lastScale = rigScale;
    stateRef.current.lastOffsetX = offsetX;
    stateRef.current.lastOffsetY = offsetY;

    const figPointToClient = (
      figPt: readonly [number, number]
    ): { x: number; y: number } | null => {
      const figEl = figRef.current;
      if (!figEl) return null;
      const rect = figEl.getBoundingClientRect();
      // Derive effective scale on screen (includes any parent camera zoom!)
      const effScaleX = rect.width / A.rig.imgW;
      const effScaleY = rect.height / A.rig.imgH;
      const st = stateRef.current;
      const rad = st.lastBodyRot * RAD;
      const ca = Math.cos(rad);
      const sa = Math.sin(rad);
      const pvx = 512;
      const pvy = 1500;
      const rx = figPt[0] + st.lastSwayX - pvx;
      const ry = figPt[1] + st.lastBreathY - pvy;
      const fx = pvx + rx * ca - ry * sa;
      const fy = pvy + rx * sa + ry * ca;
      return {
        x: rect.left + fx * effScaleX,
        y: rect.top + fy * effScaleY,
      };
    };

    const clientToFigPoint = (
      clientX: number,
      clientY: number
    ): [number, number] | null => {
      const figEl = figRef.current;
      if (!figEl) return null;
      const rect = figEl.getBoundingClientRect();
      if (rect.width <= 1 || rect.height <= 1) return null;
      const effScaleX = rect.width / A.rig.imgW;
      const effScaleY = rect.height / A.rig.imgH;
      const st = stateRef.current;
      const rad = st.lastBodyRot * RAD;
      const ca = Math.cos(rad);
      const sa = Math.sin(rad);
      const pvx = 512;
      const pvy = 1500;
      const fx = (clientX - rect.left) / effScaleX - pvx;
      const fy = (clientY - rect.top) / effScaleY - pvy;
      return [
        pvx + (fx * ca + fy * sa) - st.lastSwayX,
        pvy + (-fx * sa + fy * ca) - st.lastBreathY,
      ];
    };

    useImperativeHandle(ref, () => ({
      resetSpring() {
        stateRef.current.ikT = [UGUR_REST_TIP[0], UGUR_REST_TIP[1]];
        stateRef.current.ikV = [0, 0];
      },
      figPointToClient,
      clientToFigPoint,
      getHandClientPos() {
        return figPointToClient(stateRef.current.ikT);
      },
      getEyeGlintClientPos() {
        return figPointToClient([536, 128]);
      },
      getFaceClientPos() {
        return figPointToClient([512, 178]);
      },
      updateFrame(input: UgurFrameInput) {
        const st = stateRef.current;
        const t = input.ambientTime;
        const dt = clamp(input.dt, 0.001, 0.05);
        const rm = Boolean(input.reducedMotion);

        // Breathing & natural sway (exact reference HTML frequencies)
        const breath = rm ? 0 : Math.sin(t * 1.42) * 0.9 + Math.sin(t * 0.63 + 1) * 0.5;
        const sway = rm ? 0 : Math.sin(t * 0.37) * 1.05 + fbm(t * 0.22 + 7) * 0.7;
        const leanPx = rm ? 0 : input.leanPx;
        const leanRot = rm ? 0 : input.leanRotDeg;
        const bodyRot = sway * 0.5 + leanRot;
        const swayX = sway * 1.6;
        const breathY = breath * 2.6;

        st.lastBodyRot = bodyRot;
        st.lastSwayX = swayX;
        st.lastBreathY = breathY;
        st.lastLeanPx = leanPx;

        if (figRef.current) {
          const tx = st.lastOffsetX + leanPx;
          const ty = st.lastOffsetY + breath * 0.5;
          figRef.current.style.transform = `translate3d(${tx.toFixed(2)}px, ${ty.toFixed(
            2
          )}px, 0) scale(${st.lastScale.toFixed(4)})`;
        }
        if (figInnerRef.current) {
          figInnerRef.current.style.transform = `rotate(${bodyRot.toFixed(
            3
          )}deg) translate3d(${swayX.toFixed(2)}px, ${breathY.toFixed(2)}px, 0)`;
        }
        if (shadowRef.current) {
          const shX = st.lastOffsetX + leanPx + 512 * st.lastScale;
          shadowRef.current.style.transform = `translate3d(${(shX - 105).toFixed(1)}px, 0, 0)`;
        }

        // Head micro-motion
        const headTurn =
          (rm ? 0 : fbm(t * 0.31 + 3) * 1.5) + (rm ? 0 : input.headTurnExtraDeg);
        const headNod =
          (rm ? 0 : fbm(t * 0.27 + 19) * 1.1) + (rm ? 0 : input.headNodExtraPx ?? 0);
        if (headRootRef.current) {
          headRootRef.current.style.transform = `rotate(${headTurn.toFixed(
            3
          )}deg) translate3d(${(headTurn * 1.2).toFixed(2)}px, ${headNod.toFixed(2)}px, 0)`;
        }

        // Mouth smile crossfade (all 7 WebP mouth frames)
        const mLen = A.mouth.frames.length;
        const mx = clamp(input.smile, 0, 1) * (mLen - 1);
        const mi = Math.floor(mx);
        setCrossfade(mouthRefs.current, mi, Math.min(mLen - 1, mi + 1), mx - mi);

        // Eye expression: natural random blinks + wink + smile squint (all 18 WebP eye frames)
        const wink = clamp(input.wink, 0, 1);
        if (!rm) {
          if (st.blinkPhase < 0) {
            if (t > st.blinkNext && wink < 0.01) {
              st.blinkPhase = 0;
            }
          }
          if (st.blinkPhase >= 0) {
            st.blinkPhase += dt / 0.19;
            if (st.blinkPhase >= 1) {
              st.blinkPhase = -1;
              st.blinkNext = t + 2.0 + Math.random() * 3.4;
            }
          }
        } else {
          st.blinkPhase = -1;
        }
        const blink = st.blinkPhase < 0 ? 0 : Math.sin(clamp(st.blinkPhase, 0, 1) * Math.PI);
        const eLen = A.eye.frames.length;
        let ea = 0;
        let eb = 0;
        let ef = 0;
        if (blink > 0.002) {
          const x = blink * 5;
          const i = Math.floor(x);
          const mapIdx = (k: number) => (k <= 0 ? 4 : 12 + k);
          ea = mapIdx(i);
          eb = mapIdx(Math.min(5, i + 1));
          ef = x - i;
        } else if (wink > 0.002) {
          const x = wink * 8;
          const i = Math.floor(x);
          const mapIdx = (k: number) => (k <= 0 ? 4 : 4 + k);
          ea = mapIdx(i);
          eb = mapIdx(Math.min(8, i + 1));
          ef = x - i;
        } else {
          const x = clamp(input.smile, 0, 1) * 4;
          const i = Math.floor(x);
          ea = i;
          eb = Math.min(4, i + 1);
          ef = x - i;
        }
        setCrossfade(eyeRefs.current, clamp(ea, 0, eLen - 1), clamp(eb, 0, eLen - 1), ef);

        // 2-Bone IK Arm + Spring Damper (exact reference HTML spring: stiff=150, damp=22)
        const rawGoal = input.handGoalFig ?? [UGUR_REST_TIP[0], UGUR_REST_TIP[1]];
        const goal = clampHandTarget(rawGoal[0], rawGoal[1]);

        if (rm) {
          st.ikT[0] = goal[0];
          st.ikT[1] = goal[1];
          st.ikV[0] = 0;
          st.ikV[1] = 0;
        } else {
          // Snappy, energetic 2-bone IK spring for responsive broadcast gestures
          const stiff = 260;
          const damp = 27;
          for (let i = 0; i < 2; i++) {
            const acc = (goal[i] - st.ikT[i]) * stiff - st.ikV[i] * damp;
            st.ikV[i] += acc * dt;
            st.ikT[i] += st.ikV[i] * dt;
          }
        }

        const [a1, a2] = solveUgurIk(st.ikT[0], st.ikT[1]);
        const swing = rm ? 0 : Math.sin(t * 1.1) * 1.5 * clamp(input.idleArmSwingWeight, 0, 1);

        if (armRootRef.current) {
          armRootRef.current.style.transform = `rotate(${(a1 + swing).toFixed(3)}deg)`;
        }
        if (elbowRef.current) {
          elbowRef.current.style.transform = `rotate(${a2.toFixed(3)}deg)`;
        }
      },
    }));

    return (
      <div
        className={`relative select-none pointer-events-none ${className}`}
        aria-label="Uğur Uğurlu - Yılbaşı Çekilişi Sunucusu"
      >
        {/* Ground studio floor contact shadow */}
        <div
          ref={shadowRef}
          aria-hidden="true"
          className="absolute bottom-0 left-0 h-8 w-[210px] rounded-full blur-[5px]"
          style={{
            background:
              "radial-gradient(50% 50% at 50% 50%, rgba(0,0,0,0.78), rgba(0,0,0,0) 70%)",
            willChange: "transform",
          }}
        />

        {/* Exact 1024x1536 multi-layer WebP character rig */}
        <div
          ref={figRef}
          className="absolute left-0 top-0 origin-top-left"
          style={{
            width: `${A.rig.imgW}px`,
            height: `${A.rig.imgH}px`,
            transform: `translate3d(${offsetX}px, ${offsetY}px, 0) scale(${rigScale})`,
            willChange: "transform",
          }}
        >
          <div
            ref={figInnerRef}
            className="absolute inset-0"
            style={{
              transformOrigin: "512px 1500px",
              willChange: "transform",
            }}
          >
            {/* Layer 1: Body WebP */}
            <img
              src={A.body.src}
              alt=""
              draggable={false}
              className="absolute block max-w-none select-none pointer-events-none"
              style={{
                left: `${A.body.box[0]}px`,
                top: `${A.body.box[1]}px`,
                width: `${A.body.box[2]}px`,
                height: `${A.body.box[3]}px`,
              }}
            />

            {/* Layer 2: Right Arm 2-bone IK rig (forearm inside elbow, upper sleeve above elbow seam) */}
            <div
              ref={armRootRef}
              className="absolute left-0 top-0 h-0 w-0"
              style={{
                transformOrigin: `${UGUR_SHOULDER[0]}px ${UGUR_SHOULDER[1]}px`,
                willChange: "transform",
              }}
            >
              <div
                ref={elbowRef}
                className="absolute left-0 top-0 h-0 w-0"
                style={{
                  transformOrigin: `${UGUR_ELBOW[0]}px ${UGUR_ELBOW[1]}px`,
                  willChange: "transform",
                }}
              >
                <img
                  src={A.fore.src}
                  alt=""
                  draggable={false}
                  className="absolute block max-w-none select-none pointer-events-none"
                  style={{
                    left: `${A.fore.box[0]}px`,
                    top: `${A.fore.box[1]}px`,
                    width: `${A.fore.box[2]}px`,
                    height: `${A.fore.box[3]}px`,
                  }}
                />
              </div>
              <img
                src={A.upper.src}
                alt=""
                draggable={false}
                className="absolute block max-w-none select-none pointer-events-none"
                style={{
                  left: `${A.upper.box[0]}px`,
                  top: `${A.upper.box[1]}px`,
                  width: `${A.upper.box[2]}px`,
                  height: `${A.upper.box[3]}px`,
                }}
              />
            </div>

            {/* Layer 3: Head + 7 Mouth WebP frames + 18 Eye WebP frames */}
            <div
              ref={headRootRef}
              className="absolute left-0 top-0 h-0 w-0"
              style={{
                transformOrigin: "505px 300px",
                willChange: "transform",
              }}
            >
              <img
                src={A.head.src}
                alt=""
                draggable={false}
                className="absolute block max-w-none select-none pointer-events-none"
                style={{
                  left: `${A.head.box[0]}px`,
                  top: `${A.head.box[1]}px`,
                  width: `${A.head.box[2]}px`,
                  height: `${A.head.box[3]}px`,
                }}
              />

              {A.mouth.frames.map((src, idx) => (
                <img
                  key={`m-${idx}`}
                  ref={(el) => {
                    mouthRefs.current[idx] = el;
                  }}
                  src={src}
                  alt=""
                  draggable={false}
                  className="absolute block max-w-none select-none pointer-events-none"
                  style={{
                    left: `${A.mouth.box[0]}px`,
                    top: `${A.mouth.box[1]}px`,
                    width: `${A.mouth.box[2]}px`,
                    height: `${A.mouth.box[3]}px`,
                    opacity: idx === 0 ? 1 : 0,
                    willChange: "opacity",
                  }}
                />
              ))}

              {A.eye.frames.map((src, idx) => (
                <img
                  key={`e-${idx}`}
                  ref={(el) => {
                    eyeRefs.current[idx] = el;
                  }}
                  src={src}
                  alt=""
                  draggable={false}
                  className="absolute block max-w-none select-none pointer-events-none"
                  style={{
                    left: `${A.eye.box[0]}px`,
                    top: `${A.eye.box[1]}px`,
                    width: `${A.eye.box[2]}px`,
                    height: `${A.eye.box[3]}px`,
                    opacity: idx === 0 ? 1 : 0,
                    willChange: "opacity",
                  }}
                />
              ))}
            </div>
          </div>
        </div>
      </div>
    );
  }
);

export default React.memo(UgurCharacterRig);
