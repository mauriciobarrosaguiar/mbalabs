// Only authenticated PDF responses may be framed by the same origin.
// Keep the platform-wide DENY policy for every other resource.
export function agroVooPdfHeaders(mime:string):Record<string,string>{
 return mime==="application/pdf"?{
  "X-Frame-Options":"SAMEORIGIN",
  "Content-Security-Policy":"default-src 'none'; frame-ancestors 'self'; object-src 'none'; base-uri 'none'",
 }:{};
}
