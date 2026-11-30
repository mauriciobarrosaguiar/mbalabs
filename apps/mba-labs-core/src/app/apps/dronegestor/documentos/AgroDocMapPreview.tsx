"use client";

import { useEffect, useState } from "react";
import { readMapEvidenceKml } from "@/lib/agrovoo-map-evidence";

type Coordinate = [longitude: number, latitude: number];
type Shape = { kind: "point" | "line" | "polygon"; rings: Coordinate[][] };

function coordinates(node: Element): Coordinate[] {
  const text = node.getElementsByTagNameNS("*", "coordinates")[0]?.textContent?.trim();
  if (!text) throw new Error("O mapa contém uma geometria sem coordenadas.");
  return text.split(/\s+/).map(tuple => {
    const [lon, lat] = tuple.split(",");
    const longitude = Number(lon);
    const latitude = Number(lat);
    if (!lon || !lat || !Number.isFinite(longitude) || !Number.isFinite(latitude) ||
        Math.abs(longitude) > 180 || Math.abs(latitude) > 90) {
      throw new Error("O mapa contém coordenadas inválidas.");
    }
    return [longitude, latitude];
  });
}

function extractShapes(kml: string): Shape[] {
  const xml = new DOMParser().parseFromString(kml, "application/xml");
  if (xml.getElementsByTagNameNS("*", "parsererror").length) throw new Error("O mapa contém XML inválido.");
  const polygons: Shape[] = Array.from(xml.getElementsByTagNameNS("*", "Polygon"), polygon => {
    const outer = polygon.getElementsByTagNameNS("*", "outerBoundaryIs")[0];
    if (!outer) throw new Error("O mapa contém um polígono sem contorno.");
    const holes = Array.from(polygon.getElementsByTagNameNS("*", "innerBoundaryIs"));
    return { kind: "polygon", rings: [outer, ...holes].map(coordinates) };
  });
  const lines: Shape[] = Array.from(xml.getElementsByTagNameNS("*", "LineString"), line =>
    ({ kind: "line", rings: [coordinates(line)] }));
  const points: Shape[] = Array.from(xml.getElementsByTagNameNS("*", "Point"), point =>
    ({ kind: "point", rings: [coordinates(point)] }));
  const shapes = [...polygons, ...lines, ...points];
  const vertices = shapes.reduce((total, shape) => total + shape.rings.reduce((count, ring) => count + ring.length, 0), 0);
  if (!shapes.length) throw new Error("O arquivo não contém pontos, trajetos ou polígonos disponíveis para prévia.");
  if (shapes.length > 500 || vertices > 25000) throw new Error("Mapa detalhado demais para a prévia. Baixe o arquivo para abrir no Google Earth.");
  return shapes;
}

function Geometry({ shapes }: { shapes: Shape[] }) {
  let west = 180, east = -180, south = 90, north = -90;
  for (const shape of shapes) {
    for (const ring of shape.rings) {
      for (const [longitude, latitude] of ring) {
        west = Math.min(west, longitude);
        east = Math.max(east, longitude);
        south = Math.min(south, latitude);
        north = Math.max(north, latitude);
      }
    }
  }
  const lonScale = Math.max(0.001, Math.cos((north + south) * Math.PI / 360));
  const scale = 240 / Math.max((east - west) * lonScale, north - south, 0.000001);
  const x = (lon: number) => 160 + (lon - (east + west) / 2) * lonScale * scale;
  const y = (lat: number) => 140 - (lat - (north + south) / 2) * scale;
  return (
    <figure className="overflow-hidden rounded-xl border border-emerald-200 bg-emerald-50">
      <svg viewBox="0 0 320 280" role="img" aria-label="Geometria do mapa anexado"
        className="mx-auto block max-h-80 w-full">
        {shapes.map(({ kind, rings }, index) => kind === "point" ? (
          <circle key={index} cx={x(rings[0][0][0])} cy={y(rings[0][0][1])} r="5" fill="#047857" />
        ) : (
          <path key={index} stroke="#047857" strokeWidth="2" fillRule="evenodd" strokeLinejoin="round"
            fill={kind === "polygon" ? "#a7f3d0" : "none"}
            d={rings.map(ring => "M" + ring.map(([lon, lat]) => `${x(lon)},${y(lat)}`).join(" L") + (kind === "polygon" ? " Z" : "")).join(" ")} />
        ))}
      </svg>
      <figcaption className="px-3 pb-3 text-center text-xs text-emerald-900">Geometria do anexo, sem mapa base.</figcaption>
    </figure>
  );
}

export function AgroDocMapPreview({ name, url }: { name: string; url: string }) {
  const [preview, setPreview] = useState<{ url: string; shapes?: Shape[]; error?: string } | null>(null);
  useEffect(() => {
    const controller = new AbortController();
    async function load() {
      try {
        const response = await fetch(url, { cache: "no-store", signal: controller.signal });
        if (!response.ok) throw new Error("Não foi possível carregar o mapa. Atualize os documentos e tente novamente.");
        const kml = await readMapEvidenceKml(name, new Uint8Array(await response.arrayBuffer()));
        if (!kml) throw new Error("Não foi possível interpretar este mapa.");
        if (!controller.signal.aborted) setPreview({ url, shapes: extractShapes(kml) });
      } catch (error) {
        if (!controller.signal.aborted) setPreview({ url, error: error instanceof Error ? error.message : "Prévia indisponível." });
      }
    }
    void load();
    return () => controller.abort();
  }, [name, url]);
  if (preview?.url !== url) return <p role="status">Carregando geometria do mapa…</p>;
  if (preview.error) return <p role="status">Prévia do mapa indisponível. {preview.error}</p>;
  return preview.shapes ? <Geometry shapes={preview.shapes} /> : null;
}
