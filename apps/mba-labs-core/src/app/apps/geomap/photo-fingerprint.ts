export const HASH_MAX_BYTES=25*1024**2;
export const HASH_MAX_FILES=60;
export async function photoFingerprint(file:Blob,count:number):Promise<string|null>{
 if(count>HASH_MAX_FILES||file.size>HASH_MAX_BYTES)return null;
 const hash=await crypto.subtle.digest('SHA-256',await file.arrayBuffer());
 return Array.from(new Uint8Array(hash),b=>b.toString(16).padStart(2,'0')).join('');
}
