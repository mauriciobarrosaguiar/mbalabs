import React from 'react';
export default function Link({href,children,prefetch,...props}:any){return <a href={href} {...props}>{children}</a>;}
export const usePathname=()=>location.search.includes('role=pilot')?'/apps/agrovoo/piloto':'/apps/agrovoo/cadastros/clientes';
export const useSearchParams=()=>new URLSearchParams(location.search);
export const useRouter=()=>({push:(url:string)=>location.assign(url),refresh:()=>location.reload()});
