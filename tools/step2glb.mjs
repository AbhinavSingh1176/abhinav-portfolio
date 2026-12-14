// STEP -> GLB for the portfolio's 3D viewers.
//
//   node step2glb.mjs <in.step> <out.glb> [--material copper] [--up y|z]
//        [--deflection 0.02] [--angular 0.35] [--copyright "text"]
//
// Tessellates the B-rep with OpenCascade (occt-import-js), builds a glTF
// with one physically based material, then welds, dedups and quantizes the
// mesh (KHR_mesh_quantization, which needs no decoder in the browser).
// --deflection is the chordal tolerance in mm; --angular is in radians.

import fs from "node:fs";
import path from "node:path";
import occtFactory from "occt-import-js";
import { Document, NodeIO } from "@gltf-transform/core";
import { ALL_EXTENSIONS } from "@gltf-transform/extensions";
import { dedup, prune, quantize, weld } from "@gltf-transform/functions";

// Base colors are linear RGB (glTF baseColorFactor is linear).
const MATERIALS = {
  copper: { color: [0.955, 0.638, 0.538], metallic: 1, roughness: 0.3 },
  "alsi10mg-printed": { color: [0.3, 0.3, 0.29], metallic: 1, roughness: 0.55 },
  aluminum: { color: [0.913, 0.922, 0.924], metallic: 1, roughness: 0.38 },
  steel: { color: [0.56, 0.57, 0.58], metallic: 1, roughness: 0.42 },
  plastic: { color: [0.08, 0.08, 0.09], metallic: 0, roughness: 0.55 },
};

function parseArgs(argv) {
  const args = { material: "aluminum", up: "y", deflection: 0.02, angular: 0.35, copyright: "" };
  const pos = [];
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a.startsWith("--")) args[a.slice(2)] = argv[++i];
    else pos.push(a);
  }
  if (pos.length !== 2) {
    console.error("usage: node step2glb.mjs <in.step> <out.glb> [--material name] [--up y|z]");
    process.exit(1);
  }
  if (!MATERIALS[args.material]) {
    console.error(`unknown material "${args.material}"; use one of: ${Object.keys(MATERIALS).join(", ")}`);
    process.exit(1);
  }
  return { ...args, input: pos[0], output: pos[1], deflection: Number(args.deflection), angular: Number(args.angular) };
}

const opts = parseArgs(process.argv.slice(2));
const occt = await occtFactory();
const result = occt.ReadStepFile(new Uint8Array(fs.readFileSync(opts.input)), {
  linearUnit: "millimeter",
  linearDeflectionType: "absolute_value",
  linearDeflection: opts.deflection,
  angularDeflection: opts.angular,
});
if (!result.success || !result.meshes.length) {
  console.error("STEP import failed or produced no meshes");
  process.exit(1);
}

const doc = new Document();
const buffer = doc.createBuffer();
const preset = MATERIALS[opts.material];
const material = doc
  .createMaterial(opts.material)
  .setBaseColorFactor([...preset.color, 1])
  .setMetallicFactor(preset.metallic)
  .setRoughnessFactor(preset.roughness);

// CAD is in mm; glTF is in meters. Z-up CAD is turned to glTF's Y-up.
const toMeters = 0.001;
const zUp = opts.up === "z";
const root = doc.createNode(path.basename(opts.input, path.extname(opts.input)));
let tris = 0;

for (const m of result.meshes) {
  const src = m.attributes.position.array;
  const pos = new Float32Array(src.length);
  for (let i = 0; i < src.length; i += 3) {
    const [x, y, z] = [src[i], src[i + 1], src[i + 2]];
    pos[i] = x * toMeters;
    pos[i + 1] = (zUp ? z : y) * toMeters;
    pos[i + 2] = (zUp ? -y : z) * toMeters;
  }
  const prim = doc
    .createPrimitive()
    .setMaterial(material)
    .setAttribute("POSITION", doc.createAccessor().setType("VEC3").setArray(pos).setBuffer(buffer));
  if (m.attributes.normal) {
    const ns = m.attributes.normal.array;
    const nor = new Float32Array(ns.length);
    for (let i = 0; i < ns.length; i += 3) {
      const [x, y, z] = [ns[i], ns[i + 1], ns[i + 2]];
      nor[i] = x;
      nor[i + 1] = zUp ? z : y;
      nor[i + 2] = zUp ? -y : z;
    }
    prim.setAttribute("NORMAL", doc.createAccessor().setType("VEC3").setArray(nor).setBuffer(buffer));
  }
  const idx = m.index.array;
  const IndexArray = pos.length / 3 > 65535 ? Uint32Array : Uint16Array;
  prim.setIndices(doc.createAccessor().setType("SCALAR").setArray(IndexArray.from(idx)).setBuffer(buffer));
  tris += idx.length / 3;
  root.addChild(doc.createNode(m.name || "body").setMesh(doc.createMesh(m.name || "body").addPrimitive(prim)));
}

doc.createScene("scene").addChild(root);
doc.getRoot().getAsset().generator = "portfolio tools/step2glb.mjs (occt-import-js + glTF Transform)";
if (opts.copyright) doc.getRoot().getAsset().copyright = opts.copyright;

await doc.transform(weld(), dedup(), prune(), quantize({ quantizePosition: 14, quantizeNormal: 8 }));

const io = new NodeIO().registerExtensions(ALL_EXTENSIONS);
await io.write(opts.output, doc);

// Report what was written, for the README and the size budget.
const bbox = { min: [Infinity, Infinity, Infinity], max: [-Infinity, -Infinity, -Infinity] };
for (const m of result.meshes) {
  const a = m.attributes.position.array;
  for (let i = 0; i < a.length; i += 3)
    for (let k = 0; k < 3; k++) {
      bbox.min[k] = Math.min(bbox.min[k], a[i + k]);
      bbox.max[k] = Math.max(bbox.max[k], a[i + k]);
    }
}
const size = (k) => (bbox.max[k] - bbox.min[k]).toFixed(2);
console.log(
  `${path.basename(opts.output)}: ${result.meshes.length} bodies, ${tris} triangles, ` +
    `CAD extents ${size(0)} x ${size(1)} x ${size(2)} mm, ${(fs.statSync(opts.output).size / 1024).toFixed(0)} KB`
);
