#!/usr/bin/env node
/* Shrinks a model from Blender: shared points, rounded numbers, meshopt compression.
   node scripts/pack-glb.mjs in.glb out.glb [groups.json]   (art/scenes/bake.py runs it)
   `groups` renames materials, such as {"alu":"brushed"}: the baked texture sheet already holds each
   one's colour, so parts that share a surface grain can be drawn in one go.
   src/ui/three/base.ts unpacks it with meshoptimizer's plain JavaScript decoder, so the site needs
   no WebAssembly and its security policy stays strict. */
import { NodeIO, PropertyType } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import { dedup, joinPrimitives, meshopt, prune, weld } from '@gltf-transform/functions';
import { MeshoptEncoder } from 'meshoptimizer';
import { readFileSync } from 'node:fs';

const [from, to, table] = process.argv.slice(2);
const groups = table ? JSON.parse(readFileSync(table, 'utf8')) : {};
await MeshoptEncoder.ready;
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({ 'meshopt.encoder': MeshoptEncoder });
const doc = await io.read(from);
doc.setLogger({ debug() {}, info() {}, warn() {}, error: console.error });

const shared = new Map();
for (const m of doc.getRoot().listMaterials()) {
  const name = groups[m.getName()] ?? m.getName();
  // With no table there is no baked sheet, so each material keeps its own colour.
  if (!shared.has(name)) shared.set(name, table ? doc.createMaterial(name) : m);
}
for (const mesh of doc.getRoot().listMeshes()) {
  const byGroup = new Map();
  for (const p of mesh.listPrimitives()) {
    const name = p.getMaterial()?.getName() ?? '';
    const g = groups[name] ?? name;
    byGroup.set(g, [...(byGroup.get(g) ?? []), p]);
  }
  for (const [g, prims] of byGroup) {
    for (const p of prims) p.setMaterial(shared.get(g) ?? null);
    if (prims.length < 2) continue;
    mesh.addPrimitive(joinPrimitives(prims));
    for (const p of prims) { mesh.removePrimitive(p); p.dispose(); }
  }
}
// Light baked into points, 0 to 1, in 128 steps, or 64 for the glow of small lamps: small whole numbers pack far better than bytes that use their whole range. The page scales them back up.
let baked = false;
for (const [a, top] of doc.getRoot().listMeshes().flatMap((m) => m.listPrimitives()).flatMap((p) => p.listSemantics().filter((s) => s.startsWith('_')).map((s) => [p.getAttribute(s), /glow/i.test(s) ? 63 : 127]))) {
  const v = a.getArray();
  if (v instanceof Float32Array) { baked = true; a.setNormalized(true).setArray(Uint8Array.from(v, (x) => Math.round(Math.min(1, Math.max(0, x)) * top))); }
}
await doc.transform(
  // Not materials: they differ only by name here, and the site needs the names.
  dedup({ propertyTypes: [PropertyType.ACCESSOR, PropertyType.MESH] }), weld(), prune({ propertyTypes: [PropertyType.NODE, PropertyType.MESH, PropertyType.PRIMITIVE, PropertyType.ACCESSOR, PropertyType.BUFFER, PropertyType.MATERIAL], keepAttributes: true, keepLeaves: true }),
  meshopt({ encoder: MeshoptEncoder, level: 'high', quantizePosition: baked ? 13 : 14, quantizeNormal: baked ? 8 : 10, quantizeTexcoord: 14 }));
await io.write(to, doc);
