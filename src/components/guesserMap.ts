import type {
  StyleSpecification,
  LayerSpecification,
  ExpressionSpecification,
} from "maplibre-gl";

// Do not use the bilingual "name" field on the global map.
export const english: ExpressionSpecification = [
  "coalesce",
  ["get", "name:en"],
  ["get", "name_en"],
  ["get", "name:latin"],
  "",
];
const source = "openmaptiles";
function place(
  kind: string,
  minzoom: number,
  size: number,
  color: string,
): LayerSpecification {
  return {
    id: kind,
    type: "symbol",
    source,
    "source-layer": "place",
    minzoom,
    filter: ["==", ["get", "class"], kind],
    layout: {
      "text-field": english,
      "text-font": [
        kind === "country" ? "Noto Sans Bold" : "Noto Sans Regular",
      ],
      "text-size": [
        "interpolate",
        ["linear"],
        ["zoom"],
        minzoom,
        size,
        minzoom + 5,
        size + 3,
      ],
      "text-padding": 3,
      "symbol-sort-key": ["to-number", ["get", "rank"], 100],
      "text-max-width": 9,
    },
    paint: {
      "text-color": color,
      "text-halo-color": "#ffffff",
      "text-halo-width": 1.5,
    },
  };
}
export function guesserStyle(): StyleSpecification {
  return {
    version: 8,
    sources: {
      openmaptiles: {
        type: "vector",
        url: "https://tiles.openfreemap.org/planet",
      },
    },
    glyphs: "https://tiles.openfreemap.org/fonts/{fontstack}/{range}.pbf",
    layers: [
      {
        id: "land",
        type: "background",
        paint: { "background-color": "#f8f6ed" },
      },
      {
        id: "green",
        type: "fill",
        source,
        "source-layer": "landcover",
        filter: ["in", "class", "wood", "grass"],
        paint: { "fill-color": "#cce8c3", "fill-opacity": 0.76 },
      },
      {
        id: "park",
        type: "fill",
        source,
        "source-layer": "park",
        minzoom: 6,
        paint: { "fill-color": "#b9dfae", "fill-opacity": 0.6 },
      },
      {
        id: "water",
        type: "fill",
        source,
        "source-layer": "water",
        paint: { "fill-color": "#a6d9f6" },
      },
      {
        id: "river",
        type: "line",
        source,
        "source-layer": "waterway",
        minzoom: 6,
        paint: { "line-color": "#89c9f3", "line-width": 1.5 },
      },
      {
        id: "buildings",
        type: "fill",
        source,
        "source-layer": "building",
        minzoom: 14,
        paint: { "fill-color": "#e6e2d9" },
      },
      {
        id: "streets",
        type: "line",
        source,
        "source-layer": "transportation",
        minzoom: 10,
        filter: ["!in", "class", "rail", "ferry", "path"],
        paint: {
          "line-color": "#ffffff",
          "line-width": ["interpolate", ["linear"], ["zoom"], 10, 1, 16, 6],
        },
      },
      {
        id: "roads",
        type: "line",
        source,
        "source-layer": "transportation",
        minzoom: 5,
        filter: ["in", "class", "motorway", "trunk", "primary", "secondary"],
        paint: {
          "line-color": "#f5c66d",
          "line-width": [
            "interpolate",
            ["linear"],
            ["zoom"],
            5,
            0.6,
            10,
            2,
            16,
            6,
          ],
        },
      },
      {
        id: "states",
        type: "line",
        source,
        "source-layer": "boundary",
        filter: ["==", "admin_level", 4],
        minzoom: 4,
        paint: {
          "line-color": "#a5a1b3",
          "line-dasharray": [4, 3],
          "line-width": 1,
        },
      },
      {
        id: "borders",
        type: "line",
        source,
        "source-layer": "boundary",
        filter: ["all", ["==", "admin_level", 2], ["!=", "maritime", 1]],
        paint: { "line-color": "#8c869d", "line-width": 1.2 },
      },
      {
        id: "street-name",
        source,
        type: "symbol",
        "source-layer": "transportation_name",
        minzoom: 12,
        layout: {
          "symbol-placement": "line",
          "text-font": ["Noto Sans Regular"],
          "text-size": 12,
          "text-field": english,
        },
        paint: {
          "text-color": "#586270",
          "text-halo-color": "#ffffff",
          "text-halo-width": 1.5,
        },
      },
      {
        id: "seas",
        source,
        type: "symbol",
        "source-layer": "water_name",
        layout: {
          "text-font": ["Noto Sans Italic"],
          "text-field": english,
          "text-size": 12,
        },
        paint: {
          "text-color": "#296794",
          "text-halo-color": "#bce3f9",
          "text-halo-width": 1,
        },
      },
      place("village", 10, 11, "#525b69"),
      place("town", 7, 12, "#4c5565"),
      place("state", 4, 12, "#876b85"),
      place("city", 3, 13, "#263d55"),
      place("country", 0, 13, "#354257"),
    ],
  };
}
