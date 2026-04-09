#!/usr/bin/env node
/**
 * Convert a Tiled TMX (XML) map to the Tiled JSON format consumed by the app.
 * Usage: node scripts/tmx-to-json.mjs <input.tmx> <output.json>
 */
import { readFileSync, writeFileSync } from "node:fs";
import { parseArgs } from "node:util";

const { positionals } = parseArgs({ allowPositionals: true });
const [inputPath, outputPath] = positionals;
if (!inputPath || !outputPath) {
  console.error("Usage: node scripts/tmx-to-json.mjs <input.tmx> <output.json>");
  process.exit(1);
}

const xml = readFileSync(inputPath, "utf-8");

// ── helpers ──

function attr(tag, name) {
  const re = new RegExp(`${name}="([^"]*)"`, "i");
  const m = tag.match(re);
  return m ? m[1] : undefined;
}

function num(tag, name) {
  const v = attr(tag, name);
  return v !== undefined ? Number(v) : undefined;
}

// ── parse <map> root ──

const mapTag = xml.match(/<map[^>]*>/)[0];
const map = {
  compressionlevel: -1,
  height: num(mapTag, "height"),
  infinite: attr(mapTag, "infinite") === "1",
  layers: [],
  nextlayerid: num(mapTag, "nextlayerid"),
  nextobjectid: num(mapTag, "nextobjectid"),
  orientation: attr(mapTag, "orientation"),
  renderorder: attr(mapTag, "renderorder"),
  tiledversion: attr(mapTag, "tiledversion"),
  tileheight: num(mapTag, "tileheight"),
  tilesets: [],
  tilewidth: num(mapTag, "tilewidth"),
  type: "map",
  version: attr(mapTag, "version"),
  width: num(mapTag, "width"),
};

// ── parse tilesets ──

const tilesetRe = /<tileset\b[^>]*\/?\s*>/g;
let m;
while ((m = tilesetRe.exec(xml)) !== null) {
  map.tilesets.push({
    firstgid: num(m[0], "firstgid"),
    source: attr(m[0], "source")?.replace(/^\.\.\//, ""),
  });
}

// ── parse tile layers ──

const layerRe = /<layer\b[^>]*>[\s\S]*?<\/layer>/g;
while ((m = layerRe.exec(xml)) !== null) {
  const block = m[0];
  const openTag = block.match(/<layer[^>]*>/)[0];
  const dataMatch = block.match(/<data[^>]*>([\s\S]*?)<\/data>/);
  const csvText = dataMatch ? dataMatch[1].trim() : "";
  const data = csvText
    .split(/[\s,]+/)
    .filter(Boolean)
    .map(Number);

  map.layers.push({
    data,
    height: num(openTag, "height"),
    id: num(openTag, "id"),
    name: attr(openTag, "name"),
    opacity: 1,
    type: "tilelayer",
    visible: true,
    width: num(openTag, "width"),
    x: 0,
    y: 0,
  });
}

// ── parse object groups ──

const ogRe = /<objectgroup\b[^>]*>[\s\S]*?<\/objectgroup>/g;
while ((m = ogRe.exec(xml)) !== null) {
  const block = m[0];
  const openTag = block.match(/<objectgroup[^>]*>/)[0];

  const objects = [];
  const objRe = /<object\b[^>]*\/?>/g;
  let om;
  while ((om = objRe.exec(block)) !== null) {
    const tag = om[0];
    // A self-closing tag (<object .../>) is a rectangle/ellipse, never a point.
    // For non-self-closing tags, look for <point/> only within this object's own body
    // (between the opening > and the next <object or </objectgroup>), not beyond it.
    const isSelfClosing = tag.endsWith("/>");
    const isPoint =
      !isSelfClosing &&
      (() => {
        const bodyStart = om.index + tag.length;
        const nextObj = block.indexOf("<object", bodyStart);
        const bodyEnd = nextObj === -1 ? block.indexOf("</objectgroup>", bodyStart) : nextObj;
        return block.slice(bodyStart, bodyEnd).includes("<point/>");
      })();
    const obj = {
      height: num(tag, "height") ?? 0,
      id: num(tag, "id"),
      name: attr(tag, "name") ?? "",
      rotation: 0,
      type: "",
      visible: true,
      width: num(tag, "width") ?? 0,
      x: num(tag, "x") ?? 0,
      y: num(tag, "y") ?? 0,
    };
    if (isPoint) obj.point = true;
    objects.push(obj);
  }

  map.layers.push({
    draworder: "topdown",
    id: num(openTag, "id"),
    name: attr(openTag, "name"),
    objects,
    opacity: 1,
    type: "objectgroup",
    visible: true,
    x: 0,
    y: 0,
  });
}

writeFileSync(outputPath, JSON.stringify(map, null, 1));
console.log(`Wrote ${outputPath} (${map.layers.length} layers, ${map.tilesets.length} tilesets)`);
