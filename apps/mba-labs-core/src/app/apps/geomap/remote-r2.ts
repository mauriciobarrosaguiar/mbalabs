import {createHash,createHmac} from "node:crypto";

// Server-side primitive only. Call after ownership, quota and manifest checks.
// It does not grant access to a user or create/confirm a job.
type Method = "PUT" | "GET" | "HEAD";
const sha = (s:string)=>createHash("sha256").update(s).digest("hex");
const mac = (k:string|Buffer,s:string)=>createHmac("sha256",k).update(s).digest();
const enc = (s:string)=>encodeURIComponent(s).replace(/[!'()*]/g,c=>"%"+c.charCodeAt(0).toString(16).toUpperCase());
export function remotePhotoUrl(env:Record<string,string|undefined>,method:Method,job:string,index:number,size:number,now=new Date()){
 if(env.VERCEL_ENV!=="preview")throw Error("Remote storage restricted to preview");
 const endpoint=env.R2_ENDPOINT?.trim().replace(/\/$/,"");
 const access=env.R2_ACCESS_KEY_ID?.trim(),secret=env.R2_SECRET_ACCESS_KEY?.trim();
 if(!endpoint||!/^https:\/\/[a-f0-9]{32}\.r2\.cloudflarestorage\.com$/.test(endpoint)||env.R2_BUCKET_NAME!=="mba-geomap"||!access||!secret)throw Error("Storage not configured");
 if(!["PUT","GET","HEAD"].includes(method)||!(/^[a-f0-9]{32}$/).test(job)||!Number.isInteger(index)||index<1||index>30||!Number.isInteger(size)||size<4||size>64*1024**2)throw Error("Invalid remote photo");
 const path="/mba-geomap/remote/"+job+"/photos/"+String(index).padStart(3,"0")+".jpg";
 const host=new URL(endpoint).host;
 const date=now.toISOString().replace(/[:-]|\.\d{3}/g,""),day=date.slice(0,8),scope=day+"/auto/s3/aws4_request";
 const headers:Record<string,string>=method==="PUT"?{"content-length":String(size),"content-type":"image/jpeg",host}:{host};
 const names=Object.keys(headers).sort();
 const signedHeaders=names.join(";");
 const query:Record<string,string>={"X-Amz-Algorithm":"AWS4-HMAC-SHA256","X-Amz-Credential":access+"/"+scope,"X-Amz-Date":date,"X-Amz-Expires":"300","X-Amz-SignedHeaders":signedHeaders};
 const q=Object.entries(query).sort(([a],[b])=>a<b?-1:a>b?1:0).map(([k,v])=>enc(k)+"="+enc(v)).join("&");
 const canonical=[method,path,q,names.map(k=>k+":"+headers[k]+"\n").join(""),signedHeaders,"UNSIGNED-PAYLOAD"].join("\n");
 const stringToSign=["AWS4-HMAC-SHA256",date,scope,sha(canonical)].join("\n");
 const signing=mac(mac(mac(mac("AWS4"+secret,day),"auto"),"s3"),"aws4_request");
 const signature=mac(signing,stringToSign).toString("hex");
 return {url:endpoint+path+"?"+q+"&X-Amz-Signature="+signature,expiresIn:300,contentType:method==="PUT"?"image/jpeg":null};
}
