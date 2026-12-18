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
  coords: Coordinates = new Map(),
) {
  const index = ids.indexOf(frame.id);
  const sequence = (dir: number) =>
    frame.sequenceEdges.edges.find((e) => e.data.direction === dir)?.target;
  const next = sequence(0),
    prev = sequence(1);
  let sign = travel === "prev" ? -1 : 1;
  const ahead = routeSamples(ids, index, 1, coords),
    behind = routeSamples(ids, index, -1, coords);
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
    const diff = (samples: typeof ahead) =>
      samples.length
        ? angle((samples.find((p) => p.metres >= 6) ?? samples[0]).bearing)
        : Infinity;
    const forward = diff(ahead),
      back = diff(behind);
    if (
      Math.min(forward, back) <= 70 &&
      (!best || Math.min(forward, back) <= best.diff + 18)
    ) {
      sign = forward <= back ? 1 : -1;
    } else if (best && best.diff <= 70) {
      near = best.id;
      const target = ids.indexOf(near);
      if (index < 0 || target < 0 || Math.abs(target - index) > 12)
        return [near];
      sign = Math.sign(target - index);
    } else {
      if (ahead.length || behind.length) return [];
      sign = angle(frame.compassAngle) > 90 ? -1 : 1;
    }
  }
  const candidates: string[] = [];
  const samples = sign > 0 ? ahead : behind;
  if (samples.length) {
    const goal = stepMetres[step] ?? 30;
    const first = samples.findIndex((p) => p.metres >= goal);
    const segment = first < 0 ? samples : samples.slice(0, first + 1);
    const closest = segment.reduce((a, b) =>
      Math.abs(a.metres - goal) < Math.abs(b.metres - goal) ? a : b,
    );
    candidates.push(closest.id);
    const shorter = segment.filter((p) => p.metres < closest.metres);
    if (shorter.length)
      candidates.push(
        shorter[Math.floor(shorter.length / 2)].id,
        shorter[0].id,
      );
    return [...new Set(candidates)];
  }
  // Never cross a known break in the capture track by falling back to frame count.
  if (coords.has(frame.id) && coords.has(ids[index + sign]) && !samples.length)
    return [];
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

export type Coordinates = Map<string, [number, number]>;
export const stepMetres: Record<number, number> = { 1: 5, 5: 30, 10: 60 };

// Short local segments, with longitude wrapped at the international date line.
function offset(a: [number, number], b: [number, number]) {
  const east =
    (((b[0] - a[0] + 540) % 360) - 180) * Math.cos((a[1] * Math.PI) / 180);
  const north = b[1] - a[1];
  return {
    metres: Math.hypot(east, north) * 111195,
    bearing: ((Math.atan2(east, north) * 180) / Math.PI + 360) % 360,
  };
}

function routeSamples(
  ids: string[],
  index: number,
  sign: number,
  coords: Coordinates,
) {
  const origin = coords.get(ids[index]);
  const points: { id: string; metres: number; bearing: number }[] = [];
  if (!origin) return points;
  for (let k = 1; k <= 24; k++) {
    const id = ids[index + k * sign],
      point = coords.get(id);
    if (!point) break;
    const delta = offset(origin, point);
    if (delta.metres > 95) break;
    if (delta.metres >= 1.5) points.push({ id, ...delta });
  }
  return points;
}

// Coordinate metadata only. Navigation stays usable if the request is slow or unavailable.
export function routeCoordinates(token: string) {
  const points: Coordinates = new Map();
  let active: AbortController | undefined;
  let lastCenter = "";
  return {
    points,
    dispose() {
      active?.abort();
    },
    async warm(ids: string[], id: string) {
      const i = ids.indexOf(id);
      if (i < 0 || !token || id === lastCenter) return;
      const window = ids.slice(Math.max(0, i - 24), i + 25);
      if (
        points.has(id) &&
        [ids[i - 12], ids[i + 12]].every((key) => !key || points.has(key))
      )
        return;
      const missing = window.filter((key) => !points.has(key));
      if (!missing.length) return;
      lastCenter = id;
      active?.abort();
      const controller = (active = new AbortController());
      const timeout = setTimeout(() => controller.abort(), 12000);
      try {
        const response = await fetch(
          "https://graph.mapillary.com/images?image_ids=" +
            missing.join(",") +
            "&fields=id,geometry",
          {
            headers: { Authorization: "OAuth " + token },
            signal: controller.signal,
            credentials: "omit",
          },
        );
        if (!response.ok) return;
        const { data } = await response.json();
        if (controller.signal.aborted || !Array.isArray(data)) return;
        if (points.size > 360)
          for (const key of points.keys())
            if (!window.includes(key)) points.delete(key);
        for (const item of data) {
          const pair = item.geometry?.coordinates;
          if (
            Array.isArray(pair) &&
            pair.length === 2 &&
            pair.every(Number.isFinite)
          )
            points.set(item.id, [pair[0], pair[1]]);
        }
      } catch {
        /* The sequence fallback needs only image IDs. */
      } finally {
        clearTimeout(timeout);
      }
    },
  };
}
