import test from "node:test";import assert from "node:assert/strict";import {meshVertices,validateTexture} from "../src/app/apps/geomap/terrain-mesh.ts";
const g={width:2,height:2,dx:1,dy:1,values:[1,2,3,4]};
test("terrain triangulates valid cells and preserves UVs",()=>{const m=meshVertices(g);assert.equal(m.triangles,2);assert.equal(m.vertices.length,36);assert.equal(m.vertices[3],.25);assert.equal(m.vertices[4],.25);assert.equal(meshVertices({...g,values:[null,2,3,4]}).triangles,1);assert.throws(()=>meshVertices({...g,values:[null,null,3,4]}));});
test("RGBA size and range validated",()=>{assert.equal(validateTexture(g,Array(16).fill(255)).length,16);assert.throws(()=>validateTexture(g,[1,2,3]));assert.throws(()=>validateTexture(g,Array(16).fill(256)));});
