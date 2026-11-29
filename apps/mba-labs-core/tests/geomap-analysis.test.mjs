import test from "node:test";
import assert from "node:assert/strict";
import {parseGrid,gridStats,volume,profile,parseCloud,rgbIndex,csvProfile} from "../src/app/apps/geomap/analysis-metrics.ts";
const g=parseGrid({kind:"geomap-elevation-grid",version:1,width:3,height:2,x0:0,y0:10,dx:2,dy:3,crs:"32722",unit:"m",method:"nearest",values:[10,12,14,null,8,10]});
test("volume preserves units, separate cut and fill, excludes nodata",()=>{const v=volume(g,10);assert.equal(v.cut,36);assert.equal(v.fill,12);assert.equal(v.net,24);assert.equal(v.area,30);assert.equal(gridStats(g).valid,5);});
test("straight profile distance and net; gap is never bridged",()=>{const p=profile(g,[0,0],[2,0]);assert.equal(p.distance,4);assert.equal(p.net,4);assert.equal(p.ascent,4);assert.equal(p.missing,0);assert.ok(csvProfile(p.samples).includes("4,000;14,000"));const q=profile(g,[0,0],[0,1]);assert.equal(q.net,null);assert.ok(q.missing>0);assert.throws(()=>profile(g,[0,0],[0,0]));});
test("strict grid and XYZ input",()=>{assert.throws(()=>parseGrid({...g,dx:0}));assert.throws(()=>parseGrid({...g,values:[NaN]}));assert.deepEqual(parseCloud('"X","Y","Z"\n100,200,3\n101,201,4'),[[100,200,3],[101,201,4]]);assert.throws(()=>parseCloud("1,NaN,2"));});
test("normalized RGB indices and invalid denominator",()=>{assert.equal(rgbIndex(0,255,0,"ExG"),2);assert.equal(rgbIndex(0,255,0,"VARI"),1);assert.equal(rgbIndex(10,10,20,"VARI"),null);assert.equal(rgbIndex(0,0,0,"ExG"),null);assert.equal(rgbIndex(100,100,100,"ExG"),0);});
