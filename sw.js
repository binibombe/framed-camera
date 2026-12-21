const CACHE = "framed-v7";
const ASSETS = [
  "./",
  "./index.html",
  "./manifest.webmanifest",
  "./css/app.css",
  "./js/app.js",
  "./js/looks.js",
  "./js/analyze.js",
  "./icons/icon-192.png",
  "./icons/icon-512.png",
  "./icons/icon-512-maskable.png",
  "./icons/apple-touch-icon.png",
  "./icons/favicon-32.png",
  "./fonts/Inter-Regular.ttf",
  "./fonts/Inter-Medium.ttf",
  "./fonts/Inter-SemiBold.ttf",
  "./fonts/Inter-Bold.ttf",
  "./samples/jacaranda.jpg",
  "./samples/tree.jpg",
  "./samples/mountains.jpg",
  "./samples/flowers.jpg",
  "./samples/street.jpg",
  "./samples/rose.jpg",
  "./samples/valley.jpg",
  "./vendor/tf.min.js",
  "./vendor/coco-ssd.min.js",
  "./vendor/coco/model.json",
  "./vendor/coco/group1-part01", "./vendor/coco/group1-part02", "./vendor/coco/group1-part03", "./vendor/coco/group1-part04", "./vendor/coco/group1-part05", "./vendor/coco/group1-part06", "./vendor/coco/group1-part07", "./vendor/coco/group1-part08", "./vendor/coco/group1-part09",
  
  
  
  
];

self.addEventListener("install", (event) => {
  event.waitUntil(caches.open(CACHE).then((cache) => cache.addAll(ASSETS)));
  self.skipWaiting();
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches.keys().then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k))))
  );
  self.clients.claim();
});

self.addEventListener("fetch", (event) => {
  if (event.request.method !== "GET") return;
  event.respondWith(
    caches.match(event.request).then((cached) => {
      const fetched = fetch(event.request)
        .then((res) => {
          const copy = res.clone();
          caches.open(CACHE).then((cache) => cache.put(event.request, copy));
          return res;
        })
        .catch(() => cached);
      return cached || fetched;
    })
  );
});
