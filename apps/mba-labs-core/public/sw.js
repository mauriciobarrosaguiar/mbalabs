// Isolate training offline behavior on the official Agro Drones host.
const trainingHost=["mbaagrodrones.com.br","www.mbaagrodrones.com.br"].includes(self.location.hostname);
if(trainingHost){
 self.addEventListener("install",event=>event.waitUntil(self.skipWaiting()));
 self.addEventListener("activate",event=>event.waitUntil((async()=>{
  for(const key of await caches.keys())if(key.startsWith("mba-labs-pwa-"))await caches.delete(key);
  await self.clients.claim();
 })()));
 self.addEventListener("fetch",event=>{
  const req=event.request,url=new URL(req.url);
  if(req.method!=="GET"||req.mode!=="navigate"||url.origin!==self.location.origin)return;
  event.respondWith(fetch(req).catch(()=>new Response("<!doctype html><html lang=\"pt-BR\"><meta charset=\"utf-8\"><meta name=\"viewport\" content=\"width=device-width,initial-scale=1\"><title>MBA AGRO DRONES — conexão indisponível</title><body style=\"margin:0;background:#f8f7f0;color:#173e32;font-family:Arial,sans-serif\"><main style=\"max-width:440px;margin:12vh auto;padding:24px\"><strong style=\"font-size:20px\">MBA AGRO DRONES</strong><h1>Conexão indisponível</h1><p>Verifique a conexão com a internet e tente acessar novamente.</p><a href=\"/mba-treinamentos/admin\" style=\"display:block;background:#173e32;color:#fff;text-align:center;padding:15px;border-radius:8px;text-decoration:none;font-weight:bold\">Tentar novamente</a><p><a href=\"/mba-treinamentos\" style=\"color:#173e32\">Site público</a></p><small>Os dados de alunos e documentos não são armazenados offline.</small></main></body></html>",{status:503,headers:{"Content-Type":"text/html; charset=utf-8","Cache-Control":"no-store"}})));
 });
}else{
const CACHE_VERSION = "mba-labs-pwa-v3";
const STATIC_CACHE = `${CACHE_VERSION}-static`;
const ELSHADAY_PAGE_CACHE = `${CACHE_VERSION}-elshaday-pages`;
const BIBLE_CACHE = `${CACHE_VERSION}-bible`;
const MEDIA_CACHE = `${CACHE_VERSION}-media`;
const OFFLINE_URL = "/offline";

const SAFE_ELSHADAY_PAGES = new Set([
  "/elshaday/biblia",
  "/elshaday/eventos",
  "/elshaday/pregacoes"
]);

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches
      .open(STATIC_CACHE)
      .then((cache) =>
        cache.addAll([
          new Request(OFFLINE_URL, { cache: "reload" }),
          new Request("/manifest.webmanifest", { cache: "reload" })
        ])
      )
      .then(() => self.skipWaiting())
  );
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(
          keys
            .filter((key) => !key.startsWith(CACHE_VERSION))
            .map((key) => caches.delete(key))
        )
      )
      .then(() => self.clients.claim())
  );
});

self.addEventListener("message", (event) => {
  if (event.data?.type !== "CLEAR_PRIVATE_CACHES") return;

  event.waitUntil(
    caches.delete(ELSHADAY_PAGE_CACHE)
  );
});

self.addEventListener("fetch", (event) => {
  const request = event.request;
  const url = new URL(request.url);

  const isElshadayPublicMedia =
    request.method === "GET" &&
    url.protocol === "https:" &&
    url.pathname.includes("/storage/v1/object/public/igreja-midia/");

  if (isElshadayPublicMedia) {
    event.respondWith(cacheFirstMedia(request));
    return;
  }

  if (url.origin !== self.location.origin) return;

  if (
    url.pathname.startsWith("/_next/webpack-hmr") ||
    url.pathname.includes("supabase")
  ) {
    return;
  }

  if (request.method === "GET" && url.pathname === "/api/elshaday/biblia") {
    event.respondWith(networkFirstBible(request));
    return;
  }

  if (request.method !== "GET") return;

  if (request.mode === "navigate") {
    if (SAFE_ELSHADAY_PAGES.has(url.pathname)) {
      event.respondWith(networkFirstSafePage(request));
      return;
    }

    event.respondWith(
      fetch(request).catch(async () => {
        const cache = await caches.open(STATIC_CACHE);
        return (await cache.match(OFFLINE_URL)) || Response.error();
      })
    );
    return;
  }

  const isSafeStaticAsset =
    url.pathname.startsWith("/_next/static/") ||
    url.pathname.startsWith("/pwa/") ||
    url.pathname === "/manifest.webmanifest" ||
    /\.(?:css|js|woff2?|png|jpg|jpeg|svg|webp|ico)$/i.test(url.pathname);

  if (!isSafeStaticAsset) return;

  event.respondWith(cacheFirstStatic(request));
});

async function networkFirstBible(request) {
  const cache = await caches.open(BIBLE_CACHE);

  try {
    const response = await fetch(request);
    if (response.ok) {
      await cache.put(request, response.clone());
    }
    return response;
  } catch {
    const cached = await cache.match(request);
    if (cached) return cached;

    return new Response(
      JSON.stringify({
        error: "Este capítulo ainda não foi aberto neste aparelho e não está disponível offline."
      }),
      {
        status: 503,
        headers: { "Content-Type": "application/json; charset=utf-8" }
      }
    );
  }
}

async function networkFirstSafePage(request) {
  const cache = await caches.open(ELSHADAY_PAGE_CACHE);

  try {
    const response = await fetch(request);
    if (response.ok) {
      await cache.put(request, response.clone());
    }
    return response;
  } catch {
    const cached = await cache.match(request);
    if (cached) return cached;

    const staticCache = await caches.open(STATIC_CACHE);
    return (await staticCache.match(OFFLINE_URL)) || Response.error();
  }
}

async function cacheFirstStatic(request) {
  const cached = await caches.match(request);
  if (cached) return cached;

  const response = await fetch(request);
  if (!response || response.status !== 200 || response.type !== "basic") {
    return response;
  }

  const copy = response.clone();
  void caches.open(STATIC_CACHE).then((cache) => cache.put(request, copy));
  return response;
}


async function cacheFirstMedia(request) {
  const cache = await caches.open(MEDIA_CACHE);
  const cached = await cache.match(request);
  if (cached) return cached;

  try {
    const response = await fetch(request);
    if (response && (response.ok || response.type === "opaque")) {
      await cache.put(request, response.clone());
    }
    return response;
  } catch {
    return cached || Response.error();
  }
}

}
