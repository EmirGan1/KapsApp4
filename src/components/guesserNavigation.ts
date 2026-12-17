import type { Image as StreetImage } from "mapillary-js";

export function clickHeading(
  bearing: number,
  verticalFov: number,
  x: number,
  width: number,
  height: number,
) {
  const offset = Math.atan(
    ((2 * x - width) / Math.max(height, 1)) *
      Math.tan((verticalFov * Math.PI) / 360),
  );
  return (bearing + (offset * 180) / Math.PI + 360) % 360;
}

export type Travel = "next" | "prev" | number;
type Frame = Pick<
  StreetImage,
  "id" | "compassAngle" | "spatialEdges" | "sequenceEdges"
>;

// Sequence edges have no azimuth. Prefer measured spatial directions at junctions.
export function destinations(
  frame: Frame,
  ids: string[],
  travel: Travel,
  step: number,
) {
  const index = ids.indexOf(frame.id);
  const sequence = (dir: number) =>
    frame.sequenceEdges.edges.find((e) => e.data.direction === dir)?.target;
  const next = sequence(0),
    prev = sequence(1);
  let sign = travel === "prev" ? -1 : 1;
  let near: string | undefined;
  if (typeof travel === "number") {
    const angle = (bearing: number) =>
      Math.abs(((bearing - travel + 540) % 360) - 180);
    const best = frame.spatialEdges.edges
      .filter(
        (e) =>
          [2, 3, 4, 5, 9].includes(e.data.direction) &&
          Number.isFinite(e.data.worldMotionAzimuth),
      )
      .map((e) => ({
        id: e.target,
        diff: angle(90 - (e.data.worldMotionAzimuth * 180) / Math.PI),
      }))
      .sort((a, b) => a.diff - b.diff)[0];
    if (best && best.diff <= 70) {
      near = best.id;
      const target = ids.indexOf(near);
      if (index < 0 || target < 0 || Math.abs(target - index) > 12)
        return [near];
      sign = Math.sign(target - index);
    } else {
      sign = angle(frame.compassAngle) > 90 ? -1 : 1;
    }
  }
  const candidates: string[] = [];
  if (index >= 0) {
    const jump = Math.min(step, sign > 0 ? ids.length - 1 - index : index);
    if (jump > 0) candidates.push(ids[index + sign * jump]);
    if (jump > 2) candidates.push(ids[index + sign * Math.ceil(jump / 2)]);
    if (jump > 1) candidates.push(ids[index + sign]);
  }
  if (near) candidates.push(near);
  const adjacent = sign > 0 ? next : prev;
  if (adjacent) candidates.push(adjacent);
  return [...new Set(candidates)].filter((id) => id !== frame.id);
}
