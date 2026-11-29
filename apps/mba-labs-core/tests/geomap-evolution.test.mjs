import {test} from 'node:test';
import assert from 'node:assert/strict';
import 'fake-indexeddb/auto';
import {geometryMeasurement,initialBearing,geographicCoordinate} from '../src/app/apps/geomap/geostudio-metrics.ts';
import {saveWorkspace,readWorkspace,workspaceSchema} from '../src/app/apps/geomap/geostudio-local-store.ts';
import {photoFingerprint,HASH_MAX_BYTES} from '../src/app/apps/geomap/photo-fingerprint.ts';
import Polygon from 'ol/geom/Polygon.js';
import LineString from 'ol/geom/LineString.js';
import Point from 'ol/geom/Point.js';
import {fromLonLat} from 'ol/proj.js';
test('ellipsoidal distance matches official GeographicLib reference',()=>{
 const g=new LineString([[-41.32,174.81], [40.96,-5.50]].map(([lat,lon])=>[lon,lat]));
 assert.ok(Math.abs(geometryMeasurement(g,'EPSG:4326').lengthM-19959679.267)<.001);
 assert.ok(Math.abs(initialBearing([0,0],[1,0],'EPSG:4326')-90)<1e-9);
});
test('polygon holes subtract area, add perimeter, and ignore winding',()=>{
 const outer=[[0,0],[.01,0],[.01,.01],[0,.01],[0,0]],hole=[[.002,.002],[.004,.002],[.004,.004],[.002,.004],[.002,.002]];
 const full=geometryMeasurement(new Polygon([outer]),'EPSG:4326'),cut=geometryMeasurement(new Polygon([outer,hole]),'EPSG:4326');
 assert.ok(cut.areaM2<full.areaM2&&cut.perimeterM>full.perimeterM);
 assert.ok(Math.abs(geometryMeasurement(new Polygon([outer.toReversed(),hole]),'EPSG:4326').areaM2-cut.areaM2)<.001);
});
test('point displays geographic and correct UTM hemisphere',()=>{
 const p=geometryMeasurement(new Point(fromLonLat([-48,-10])));assert.equal(p.epsg,'EPSG:32723');assert.ok(Number.isFinite(p.easting));
 assert.equal(geographicCoordinate(fromLonLat([3,1])).epsg,'EPSG:32631');
});
test('local workspace retains raster Blob and metadata across database reopen',async()=>{
 const geojson=JSON.stringify({type:'FeatureCollection',features:[]});
 const value={schemaVersion:1,savedAt:'2026-11-28T23:00:00Z',center:[0,0],zoom:12,layers:[{name:'Desenhos',kind:'drawings',visible:true,opacity:1,color:'#00e7b4',geojson},{name:'Local TIFF fixture',kind:'raster',visible:false,opacity:.4,color:'#00e7b4',file:new Blob(['TIFF test fixture'])}]};
 await saveWorkspace(value);const restored=await readWorkspace();assert.equal(await restored.layers[1].file.text(),'TIFF test fixture');assert.equal(restored.layers[1].opacity,.4);
 await assert.rejects(()=>saveWorkspace({...value,layers:[]}));assert.equal((await readWorkspace()).layers.length,2);
 assert.equal(workspaceSchema.safeParse({...value,layers:[{...value.layers[0],color:'url(evil)'}]}).success,false);
});
test('fingerprints compare file contents independently of names and respect budgets',async()=>{
 assert.equal(await photoFingerprint(new Blob(['same']),2),await photoFingerprint(new Blob(['same']),2));
 assert.notEqual(await photoFingerprint(new Blob(['same']),2),await photoFingerprint(new Blob(['other']),2));
 assert.equal(await photoFingerprint(new Blob(['small']),61),null);
 assert.equal(await photoFingerprint({size:HASH_MAX_BYTES+1,arrayBuffer(){throw Error('must not read');}},1),null);
});

test('CPU raster renderer maps RGB, grayscale, alpha and nodata byte samples',async()=>{
 const {rasterPixelOperation:op}=await import('../src/app/apps/geomap/geostudio-raster.ts');
 assert.deepEqual(op([[40,190,90]]),[40,190,90,255]);
 assert.deepEqual(op([[120]]),[120,120,120,255]);
 assert.deepEqual(op([[120,0]]),[120,120,120,0]);
 assert.deepEqual(op([[40,190,90,150,0]]),[40,190,90,0]);
 assert.deepEqual(op([[NaN,-1,400,255]]),[0,0,255,255]);
});

test('topographic CSV closes exterior and interior rings and preserves segment lengths',async()=>{
 const {polygonVertices,verticesCsv,preliminaryDescription}=await import('../src/app/apps/geomap/geostudio-metrics.ts');
 const exterior=[[-48.3,-10.2],[-48.29,-10.2],[-48.29,-10.19],[-48.3,-10.19],[-48.3,-10.2]];
 const hole=[[-48.298,-10.198],[-48.296,-10.198],[-48.296,-10.196],[-48.298,-10.198]];
 const g=new Polygon([exterior,hole]),rows=polygonVertices([g],'EPSG:4326');
 assert.equal(rows.length,7);assert.equal(rows[3].nextVertex,1);assert.equal(rows[6].ring,2);assert.equal(rows[6].nextVertex,1);
 assert.ok(rows.every(r=>r.distanceM>0&&r.azimuthDeg>=0&&r.azimuthDeg<360&&r.epsg==='EPSG:32722'));
 assert.ok(Math.abs(rows.reduce((s,r)=>s+r.distanceM,0)-geometryMeasurement(g,'EPSG:4326').perimeterM)<1e-5);
 assert.equal(verticesCsv(rows).trim().split(/\r?\n/).length,8);
 assert.ok(preliminaryDescription([g],'EPSG:4326').includes('NÃO CERTIFICADO'));
 assert.throws(()=>polygonVertices([new Point([0,0])],'EPSG:4326'));
 assert.throws(()=>polygonVertices([new Polygon([[[0,0],[0,0],[0,1],[1,1],[0,0]]])],'EPSG:4326'));
});
