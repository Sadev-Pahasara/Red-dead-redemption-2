const CACHE_NAME = 'rdr2-pwa-v11';
const APP_SHELL = [
    './',
    './index.html',
    './manifest.json',
    './css/style.css',
    './js/preloader.js',
    './js/script.js',
    './js/journey-tracker.js',
    './js/music-player.js',
    './assets/logo.png',
    './assets/icons/icon-192.png',
    './assets/icons/icon-512.png'
];

function cacheAndReturn(request, response) {
    if (!response.ok || response.type !== 'basic') {
        return Promise.resolve(response);
    }

    return caches.open(CACHE_NAME)
        .then((cache) => cache.put(request, response.clone()))
        .then(
            () => response,
            (error) => {
                console.error('Unable to cache app resource:', request.url, error);
                return response;
            }
        );
}

self.addEventListener('install', (event) => {
    event.waitUntil(
        caches.open(CACHE_NAME)
            .then((cache) => cache.addAll(APP_SHELL))
            .then(() => self.skipWaiting())
    );
});

self.addEventListener('activate', (event) => {
    event.waitUntil(
        caches.keys()
            .then((keys) => Promise.all(
                keys
                    .filter((key) => key.startsWith('rdr2-pwa-') && key !== CACHE_NAME)
                    .map((key) => caches.delete(key))
            ))
            .then(() => self.clients.claim())
    );
});

self.addEventListener('fetch', (event) => {
    const request = event.request;
    const url = new URL(request.url);

    if (request.method !== 'GET' || url.origin !== self.location.origin) {
        return;
    }

    if (request.mode === 'navigate') {
        event.respondWith(
            fetch(request)
                .then((response) => cacheAndReturn(request, response))
                .catch(async (error) => {
                    const cachedPage = await caches.match(request);
                    if (cachedPage) {
                        return cachedPage;
                    }

                    const appShell = await caches.match('./index.html');
                    if (appShell) {
                        return appShell;
                    }

                    throw error;
                })
        );
        return;
    }

    if (!/\.(?:css|js|json|png|jpe?g|svg|webp|ico)$/i.test(url.pathname)) {
        return;
    }

    event.respondWith(
        caches.match(request).then((cachedResponse) => {
            if (cachedResponse) {
                return cachedResponse;
            }

            return fetch(request).then((response) => cacheAndReturn(request, response));
        })
    );
});
