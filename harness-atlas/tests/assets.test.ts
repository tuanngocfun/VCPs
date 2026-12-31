import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { products } from "@/data/catalog";

describe("Blender exports", () => {
  for (const name of new Set(["harness", ...products.map(p => p.visual)])) {
    it(`ships a WebP and a complete, self-contained ${name} model`, () => {
      const poster = readFileSync(`public/renders/${name}.webp`);
      expect(poster.toString("ascii", 8, 12)).toBe("WEBP");
      const model = readFileSync(`public/models/${name}.glb`);
      expect(model.toString("ascii", 0, 4)).toBe("glTF");
      expect(model.readUInt32LE(8)).toBe(model.length);
      const jsonLength = model.readUInt32LE(12);
      const gltf = JSON.parse(model.toString("utf8", 20, 20 + jsonLength));
      const layers = ["sleeve", "conductors", "insulation"];
      if (name === "harness") layers.push("jacket", "shield");
      const nodes = gltf.nodes.map((node: { name?: string }) => node.name);
      expect(nodes).toEqual(expect.arrayContaining(layers));
      expect(gltf.buffers.every((buffer: { uri?: string }) => !buffer.uri)).toBe(true);
    });
  }
});
