import type { MetadataRoute } from "next";
import {headers} from "next/headers";

export default async function manifest():Promise<MetadataRoute.Manifest> {
 if((await headers()).get("x-mba-training-only")==="1")return {name:"MBA AGRO DRONES",short_name:"MBA AGRO DRONES",description:"Formação em drones agrícolas e gestão de treinamentos.",start_url:"/mba-treinamentos/admin",scope:"/",display:"standalone",background_color:"#f8f7f0",theme_color:"#173e32",lang:"pt-BR",icons:[{src:"/mba-treinamentos/brand-v2/icon-192.png",sizes:"192x192",type:"image/png",purpose:"any"},{src:"/mba-treinamentos/brand-v2/icon-512.png",sizes:"512x512",type:"image/png",purpose:"any"},{src:"/mba-treinamentos/brand-v2/maskable-512.png",sizes:"512x512",type:"image/png",purpose:"maskable"}],shortcuts:[{name:"Painel administrativo",url:"/mba-treinamentos/admin"},{name:"Site público",url:"/mba-treinamentos"}]};

  return {
    name: "MBA Labs",
    short_name: "MBA Labs",
    description: "Acesse todos os sistemas MBA Labs em um único aplicativo.",
    start_url: "/login?source=pwa",
    scope: "/",
    display: "standalone",
    background_color: "#020617",
    theme_color: "#0f172a",
    orientation: "any",
    lang: "pt-BR",
    categories: ["business", "productivity"],
    icons: [
      {
        src: "/pwa/icon-192",
        sizes: "192x192",
        type: "image/png",
        purpose: "any"
      },
      {
        src: "/pwa/icon-192",
        sizes: "192x192",
        type: "image/png",
        purpose: "maskable"
      },
      {
        src: "/pwa/icon-512",
        sizes: "512x512",
        type: "image/png",
        purpose: "any"
      },
      {
        src: "/pwa/icon-512",
        sizes: "512x512",
        type: "image/png",
        purpose: "maskable"
      }
    ],
    shortcuts: [
      {
        name: "Entrar na MBA Labs",
        short_name: "Entrar",
        description: "Abrir a área de acesso da MBA Labs",
        url: "/login?source=pwa",
        icons: [{ src: "/pwa/icon-192", sizes: "192x192", type: "image/png" }]
      }
    ]
  };
}
