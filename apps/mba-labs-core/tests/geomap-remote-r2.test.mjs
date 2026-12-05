import test from "node:test";
import assert from "node:assert/strict";
import {remotePhotoUrl} from "../src/app/apps/geomap/remote-r2.ts";
const env={VERCEL_ENV:"preview",R2_ENDPOINT:"https://"+"a".repeat(32)+".r2.cloudflarestorage.com",R2_BUCKET_NAME:"mba-geomap",R2_ACCESS_KEY_ID:"test-access",R2_SECRET_ACCESS_KEY:"test-secret"};
const job="b".repeat(32), date=new Date("2026-12-04T18:00:00Z");
test("short, scoped URLs and signed upload length and content type",()=>{
 const put=remotePhotoUrl(env,"PUT",job,1,1024,date);
 const u=new URL(put.url);
 assert.equal(u.pathname,"/mba-geomap/remote/"+job+"/photos/001.jpg");
 assert.equal(u.searchParams.get("X-Amz-Expires"),"300");
 assert.equal(u.searchParams.get("X-Amz-SignedHeaders"),"content-length;content-type;host");
 assert.match(u.searchParams.get("X-Amz-Signature"),/^[0-9a-f]{64}$/);
 assert.ok(!put.url.includes("test-secret"));
 assert.equal(put.contentType,"image/jpeg");
 assert.notEqual(put.url,remotePhotoUrl(env,"PUT",job,1,1025,date).url);
 assert.notEqual(put.url,remotePhotoUrl(env,"GET",job,1,1024,date).url);
 assert.equal(new URL(remotePhotoUrl(env,"GET",job,1,1024,date).url).searchParams.get("X-Amz-SignedHeaders"),"host");
});
test("rejects production, untrusted endpoint, arbitrary path and invalid size",()=>{
 for(const bad of [{VERCEL_ENV:"production"},{R2_ENDPOINT:"https://evil.example"},{R2_BUCKET_NAME:"other"}])assert.throws(()=>remotePhotoUrl({...env,...bad},"PUT",job,1,1024,date));
 for(const [j,i,s] of [["../secret",1,10],[job,91,10],[job,1,64*1024**2+1]])assert.throws(()=>remotePhotoUrl(env,"PUT",j,i,s,date));
 assert.throws(()=>remotePhotoUrl(env,"DELETE",job,1,1024,date));
});

test("photo 90 uses its fixed object key",()=>{assert.ok(new URL(remotePhotoUrl(env,"PUT",job,90,1024,date).url).pathname.endsWith("/090.jpg"));});
