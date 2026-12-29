/* Repo Cockpit — 오프라인 앱 셸 Service Worker
 *
 * 범위:
 *  - 같은 출처(origin)의 GET 요청: 페이지(index.html)와 빌드 산출물(/assets/*)
 *  - 웹 폰트: Pretendard(jsDelivr), JetBrains Mono(Google Fonts)
 *
 * 절대 다루지 않는 것:
 *  - api.github.com 등 그 밖의 모든 요청 (PAT가 담긴 요청은 캐시하지 않고 그대로 통과)
 *
 * 데이터(저장소 메타·문서)는 IndexedDB에 있으므로, 여기서는 앱을 띄우는 파일만 캐시한다.
 */

const SHELL_CACHE = 'rc-shell-v1';
const FONT_CACHE = 'rc-fonts-v1';
const KNOWN_CACHES = [SHELL_CACHE, FONT_CACHE];
const NAVIGATION_TIMEOUT_MS = 3000;

const FONT_ORIGINS = new Set([
  'https://cdn.jsdelivr.net',
  'https://fonts.googleapis.com',
  'https://fonts.gstatic.com',
]);

/** index.html에서 참조하는 /assets/* 경로 목록을 뽑는다. */
function extractAssetPaths(html) {
  const paths = new Set(['/favicon.svg', '/manifest.webmanifest']);
  const pattern = /(?:src|href)="(\/assets\/[^"]+)"/g;
  let match;
  while ((match = pattern.exec(html)) !== null) {
    paths.add(match[1]);
  }
  return Array.from(paths);
}

/** 새 index.html을 캐시하고, 그 HTML이 참조하는 자산을 채운 뒤 더 이상 쓰지 않는 자산을 지운다. */
async function refreshShell(response) {
  const cache = await caches.open(SHELL_CACHE);
  const html = await response.clone().text();
  const assetPaths = extractAssetPaths(html);

  await cache.put('/', response.clone());

  const missing = [];
  for (const path of assetPaths) {
    if (!(await cache.match(path))) missing.push(path);
  }
  if (missing.length > 0) {
    await cache.addAll(missing);
  }

  const keep = new Set(assetPaths);
  for (const request of await cache.keys()) {
    const { pathname } = new URL(request.url);
    if (pathname.startsWith('/assets/') && !keep.has(pathname)) {
      await cache.delete(request);
    }
  }
}

self.addEventListener('install', (event) => {
  event.waitUntil(
    (async () => {
      const response = await fetch('/', { cache: 'no-cache' });
      if (response.ok) {
        await refreshShell(response);
      }
      await self.skipWaiting();
    })(),
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    (async () => {
      for (const name of await caches.keys()) {
        if (!KNOWN_CACHES.includes(name)) {
          await caches.delete(name);
        }
      }
      await self.clients.claim();
    })(),
  );
});

function fetchWithTimeout(request, timeoutMs) {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error('timeout')), timeoutMs);
    fetch(request).then(
      (response) => {
        clearTimeout(timer);
        resolve(response);
      },
      (error) => {
        clearTimeout(timer);
        reject(error);
      },
    );
  });
}

/** 페이지: 네트워크 우선(새 배포 반영), 실패·지연 시 캐시된 셸. */
async function handleNavigation(event) {
  try {
    const response = await fetchWithTimeout(event.request, NAVIGATION_TIMEOUT_MS);
    if (response.ok) {
      event.waitUntil(refreshShell(response.clone()).catch(() => {}));
    }
    return response;
  } catch {
    const cached = await caches.match('/', { cacheName: SHELL_CACHE });
    if (cached) return cached;
    throw new Error('offline and no cached shell');
  }
}

/** 해시가 붙은 빌드 산출물: 캐시 우선(파일 이름이 바뀌면 내용도 바뀜). */
async function handleAsset(request) {
  const cache = await caches.open(SHELL_CACHE);
  const { pathname } = new URL(request.url);
  const cached = await cache.match(pathname);
  if (cached) return cached;
  const response = await fetch(request);
  if (response.ok) {
    await cache.put(pathname, response.clone());
  }
  return response;
}

/** 폰트: 캐시 우선, 백그라운드에서 갱신. */
async function handleFont(event) {
  const cache = await caches.open(FONT_CACHE);
  const cached = await cache.match(event.request);
  const network = fetch(event.request)
    .then((response) => {
      if (response.ok || response.type === 'opaque') {
        cache.put(event.request, response.clone()).catch(() => {});
      }
      return response;
    })
    .catch(() => undefined);

  if (cached) {
    event.waitUntil(network);
    return cached;
  }
  const response = await network;
  if (response) return response;
  return new Response('', { status: 504, statusText: 'offline' });
}

self.addEventListener('fetch', (event) => {
  const { request } = event;
  if (request.method !== 'GET') return;

  const url = new URL(request.url);

  if (url.origin === self.location.origin) {
    if (request.mode === 'navigate') {
      event.respondWith(handleNavigation(event));
      return;
    }
    if (
      url.pathname.startsWith('/assets/') ||
      url.pathname === '/favicon.svg' ||
      url.pathname === '/manifest.webmanifest'
    ) {
      event.respondWith(handleAsset(request));
    }
    // 나머지 같은 출처 요청은 브라우저 기본 동작에 맡긴다.
    return;
  }

  if (FONT_ORIGINS.has(url.origin)) {
    event.respondWith(handleFont(event));
  }
  // 그 외(api.github.com 포함)는 respondWith를 호출하지 않아 Service Worker를 거치지 않는다.
});
