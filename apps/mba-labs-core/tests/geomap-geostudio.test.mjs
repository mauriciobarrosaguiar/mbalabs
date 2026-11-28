import {test} from 'node:test';
import assert from 'node:assert/strict';
import Polygon from 'ol/geom/Polygon.js';
import LineString from 'ol/geom/LineString.js';
import {fromLonLat,toLonLat,transform} from 'ol/proj.js';
import {getArea,getLength} from 'ol/sphere.js';
import GeoJSON from 'ol/format/GeoJSON.js';
test('geodesic area and distance use geographic units',()=>{
 const ring=[[0,0],[.001,0],[.001,.001],[0,.001],[0,0]].map(p=>fromLonLat(p));
 assert.ok(Math.abs(getArea(new Polygon([ring]))-12364.35)<1);
 assert.ok(Math.abs(getLength(new LineString(ring.slice(0,2)))-111.195)<.01);
});
test('UTM 22S synthetic fixture transforms and roundtrips',()=>{
 const original=[500000,8800000];const ll=transform(original,'EPSG:32722','EPSG:4326');
 assert.ok(ll[0]>-52&&ll[0]<-50&&ll[1]>-12&&ll[1]<-9);
 const back=transform(ll,'EPSG:4326','EPSG:32722');assert.ok(Math.hypot(back[0]-original[0],back[1]-original[1])<.01);
});
test('GeoJSON drawing export retains WGS84 coordinates',()=>{
 const format=new GeoJSON();const input={type:'FeatureCollection',features:[{type:'Feature',properties:{name:'test fixture'},geometry:{type:'LineString',coordinates:[[-48,-10],[-48.001,-10.001]]}}]};
 const features=format.readFeatures(input,{featureProjection:'EPSG:3857'});
 const result=JSON.parse(format.writeFeatures(features,{featureProjection:'EPSG:3857',dataProjection:'EPSG:4326'}));
 assert.ok(Math.abs(result.features[0].geometry.coordinates[0][0]+48)<1e-8);
 assert.ok(Math.abs(toLonLat(features[0].getGeometry().getCoordinates()[1])[1]+10.001)<1e-8);
});
