import {createHash,createHmac} from "node:crypto";

// Server-side primitive only. Call after ownership, quota and manifest checks.
// It does not grant access to a user or create/confirm a job.
type Method = "PUT" | "GET" | "HEAD" | "DELETE";
const sha = (s:string)=>createHash("sha256").update(s).digest("hex");
const mac = (k:string|Buffer,s:string)=>createHmac("sha256",k).update(s).digest();
const enc = (s:string)=>encodeURIComponent(s).replace(/[!'()*]/g,c=>"%"+c.charCodeAt(0).toString(16).toUpperCase());
export function remotePhotoUrl(env:Record<string,string|undefined>,method:Method,job:string,index:number,size:number,now=new Date()){
 if(!["PUT","GET","HEAD"].includes(method)||!(/^[a-f0-9]{32}$/).test(job)||!Number.isInteger(index)||index<1||index>30||!Number.isInteger(size)||size<4||size>64*1024**2)throw Error("Invalid remote photo");
 return signPath(env,method,"/mba-geomap/remote/"+job+"/photos/"+String(index).padStart(3,"0")+".jpg",size,"image/jpeg",now,300);
}
export function remoteResultUrl(env:Record<string,string|undefined>,method:Method,job:string,size:number,digest:string,now=new Date(),ttl=300){
 if(!/^[a-f0-9]{32}$/.test(job)||!Number.isSafeInteger(size)||size<1||size>1073741824||!/^[a-f0-9]{64}$/.test(digest))throw Error("Invalid result");
 return signPath(env,method,"/mba-geomap/remote/"+job+"/results/"+digest+".zip",size,"application/zip",now,ttl);
}
export function remotePhotoCleanupUrl(env:Record<string,string|undefined>,method:"DELETE"|"HEAD",job:string,index:number,now=new Date()){
 if(!["DELETE","HEAD"].includes(method)||!/^[a-f0-9]{32}$/.test(job)||!Number.isInteger(index)||index<1||index>30)throw Error("Invalid cleanup");
 return signPath(env,method,"/mba-geomap/remote/"+job+"/photos/"+String(index).padStart(3,"0")+".jpg",0,"image/jpeg",now,300);
}
function signPath(env:Record<string,string|undefined>,method:Method,path:string,size:number,contentType:string,now:Date,ttl:number){
 if(env.VERCEL_ENV!=="preview"||!["PUT","GET","HEAD","DELETE"].includes(method)||!Number.isInteger(ttl)||ttl<1||ttl>300)throw Error("Remote storage restricted to preview");
 const endpoint=env.R2_ENDPOINT?.trim().replace(/\/$/,"");
 const access=env.R2_ACCESS_KEY_ID?.trim(),secret=env.R2_SECRET_ACCESS_KEY?.trim();
 if(!endpoint||!/^https:\/\/[a-f0-9]{32}\.r2\.cloudflarestorage\.com$/.test(endpoint)||env.R2_BUCKET_NAME!=="mba-geomap"||!access||!secret)throw Error("Storage not configured");
 const host=new URL(endpoint).host;
 const date=now.toISOString().replace(/[:-]|\.\d{3}/g,""),day=date.slice(0,8),scope=day+"/auto/s3/aws4_request";
 const headers:Record<string,string>=method==="PUT"?{"content-length":String(size),"content-type":contentType,host}:{host};
 const names=Object.keys(headers).sort();
 const signedHeaders=names.join(";");
 const query:Record<string,string>={"X-Amz-Algorithm":"AWS4-HMAC-SHA256","X-Amz-Credential":access+"/"+scope,"X-Amz-Date":date,"X-Amz-Expires":String(ttl),"X-Amz-SignedHeaders":signedHeaders};
 const q=Object.entries(query).sort(([a],[b])=>a<b?-1:a>b?1:0).map(([k,v])=>enc(k)+"="+enc(v)).join("&");
 const canonical=[method,path,q,names.map(k=>k+":"+headers[k]+"\n").join(""),signedHeaders,"UNSIGNED-PAYLOAD"].join("\n");
 const stringToSign=["AWS4-HMAC-SHA256",date,scope,sha(canonical)].join("\n");
 const signing=mac(mac(mac(mac("AWS4"+secret,day),"auto"),"s3"),"aws4_request");
 const signature=mac(signing,stringToSign).toString("hex");
 return {url:endpoint+path+"?"+q+"&X-Amz-Signature="+signature,expiresIn:ttl,contentType:method==="PUT"?contentType:null};
}
