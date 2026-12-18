import { maplibreGL } from "@maplibre/maplibre-gl-leaflet";
import "maplibre-gl/dist/maplibre-gl.css";
import { guesserStyle } from "./guesserMap";
import type L from "leaflet";
export function englishLayer(map: L.Map, error: () => void) {
  const layer = maplibreGL({
    style: guesserStyle(),
    interactive: false,
    fadeDuration: 0,
    attributionControl: false,
  });
  layer.addTo(map);
  const gl = layer.getMaplibreMap();
  gl.on("error", error);
  return () => {
    gl.off("error", error);
    layer.remove();
  };
}
