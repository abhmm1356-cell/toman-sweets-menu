/* ============================================================================
 * Service Worker — أسطورة الحلويات السورية تومان (Toman Sweets PWA)
 * الإصدار: v2.0.0
 * متوافق بالكامل مع: GitHub Pages | iOS Safari PWA | Android Chrome | Apps Script
 * ============================================================================ */

const CACHE_VERSION = 'v3';
const CORE_CACHE = `toman-core-${CACHE_VERSION}`;
const STATIC_CACHE = `toman-static-${CACHE_VERSION}`;
const CDN_CACHE = `toman-cdn-${CACHE_VERSION}`;

const ACTIVE_CACHES = [CORE_CACHE, STATIC_CACHE, CDN_CACHE];

// الملفات الأساسية للتطبيق (يجب أن تطابق أسماء الملفات في المستودع بحروف صغيرة)
const PRECACHE_ASSETS = [
  './',
  './index.html',
  './manifest.json',
  './logo.png',
  './icon-192.png',
  './icon-512.png',
  './store-bg.jpg'
];

// نطاقات الـ API والبيانات الحية التي يُمنع تخزينها في الكاش نهائياً
const BYPASS_HOSTS = [
  'script.google.com',
  'script.googleusercontent.com',
  'firebaseio.com',
  'firestore.googleapis.com',
  'identitytoolkit.googleapis.com',
  'securetoken.googleapis.com'
];

// نطاقات الخطوط والمكتبات الثابتة المسموح بتسريعها
const ALLOWED_CDN_HOSTS = [
  'fonts.googleapis.com',
  'fonts.gstatic.com',
  'cdn.tailwindcss.com'
];

const MAX_STATIC_ENTRIES = 80;
const NETWORK_TIMEOUT_MS = 3500;

/* ----------------------------------------------------------------------------
 * 1. مرحلة التثبيت (Install): تخزين الملفات الأساسية بأمان دون فشل كلي
 * ---------------------------------------------------------------------------- */
self.addEventListener('install', (event) => {
  event.waitUntil(
    (async () => {
      const cache = await caches.open(CORE_CACHE);
      await Promise.allSettled(
        PRECACHE_ASSETS.map(async (assetUrl) => {
          try {
            const request = new Request(assetUrl, { cache: 'reload' });
            const response = await fetch(request);
            if (response && response.status === 200) {
              await cache.put(assetUrl, response);
            }
          } catch (_) {
            // تجاهل أي ملف غير مرفوع بعد حتى لا يتوقف تثبيت التطبيق
          }
        })
      );
      await self.skipWaiting();
    })()
  );
});

/* ----------------------------------------------------------------------------
 * 2. مرحلة التفعيل (Activate): حذف الكاش القديم وتفعيل التحميل المسبق
 * ---------------------------------------------------------------------------- */
self.addEventListener('activate', (event) => {
  event.waitUntil(
    (async () => {
      const cacheKeys = await caches.keys();
      await Promise.all(
        cacheKeys
          .filter((key) => !ACTIVE_CACHES.includes(key))
          .map((key) => caches.delete(key))
      );

      if (self.registration && 'navigationPreload' in self.registration) {
        try {
          await self.registration.navigationPreload.enable();
        } catch (_) {}
      }

      await self.clients.claim();
    })()
  );
});

/* ----------------------------------------------------------------------------
 * 3. أدوات مساعدة لإدارة الكاش وتجنب امتلاء ذاكرة الهاتف (خاصة iOS Safari)
 * ---------------------------------------------------------------------------- */
async function trimCache(cacheName, maxEntries) {
  try {
    const cache = await caches.open(cacheName);
    const keys = await cache.keys();
    if (keys.length > maxEntries) {
      const deleteCount = keys.length - maxEntries;
      for (let i = 0; i < deleteCount; i++) {
        await cache.delete(keys[i]);
      }
    }
  } catch (_) {}
}

function isCacheableResponse(response) {
  if (!response) return false;
  if (response.status !== 200) return false;
  if (response.type === 'error' || response.type === 'opaqueredirect') return false;
  return true;
}

function fetchWithTimeout(request, timeoutMs, preloadPromise) {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error('NETWORK_TIMEOUT')), timeoutMs);

    Promise.resolve(preloadPromise)
      .then((preloaded) => preloaded || fetch(request))
      .then((response) => {
        clearTimeout(timer);
        resolve(response);
      })
      .catch((err) => {
        clearTimeout(timer);
        reject(err);
      });
  });
}

function buildOfflineFallbackResponse() {
  const html = `<!DOCTYPE html>
<html lang="ar" dir="rtl">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>حلويات تومان | وضع عدم الاتصال</title>
  <style>
    body {
      margin: 0;
      min-height: 100vh;
      display: flex;
      align-items: center;
      justify-content: center;
      background: #0f0f0f;
      color: #f7f2e8;
      font-family: system-ui, -apple-system, sans-serif;
      text-align: center;
      padding: 24px;
    }
    .box {
      max-width: 360px;
      background: #15130f;
      border: 1px solid rgba(212, 175, 55, 0.35);
      border-radius: 18px;
      padding: 28px 20px;
    }
    h1 { color: #d4af37; font-size: 20px; margin: 0 0 10px; }
    p { font-size: 14px; line-height: 1.7; color: #d6cfc2; margin: 0 0 20px; }
    button {
      background: linear-gradient(135deg, #e5c158, #d4af37, #b5891e);
      color: #0f0f0f;
      border: none;
      border-radius: 12px;
      padding: 12px 24px;
      font-size: 15px;
      font-weight: 700;
      cursor: pointer;
    }
  </style>
</head>
<body>
  <div class="box">
    <h1>لا يوجد اتصال بالإنترنت</h1>
    <p>تعذّر تحميل الصفحة حالياً. تأكد من اتصالك بالشبكة ثم أعد المحاولة.</p>
    <button onclick="location.reload()">إعادة المحاولة</button>
  </div>
</body>
</html>`;
  return new Response(html, {
    status: 503,
    headers: { 'Content-Type': 'text/html; charset=utf-8' }
  });
}

/* ----------------------------------------------------------------------------
 * 4. استراتيجيات معالجة الطلبات (Fetch Handler)
 * ---------------------------------------------------------------------------- */

// أ) الشبكة أولاً مع مهلة زمنية سريعة لصفحات HTML لضمان ظهور آخر الأسعار
async function handleNavigationRequest(event) {
  const { request } = event;
  const cache = await caches.open(CORE_CACHE);

  try {
    const networkResponse = await fetchWithTimeout(
      request,
      NETWORK_TIMEOUT_MS,
      event.preloadResponse
    );

    if (isCacheableResponse(networkResponse)) {
      cache.put('./index.html', networkResponse.clone()).catch(() => {});
    }
    return networkResponse;
  } catch (_) {
    const cachedPage =
      (await cache.match(request, { ignoreSearch: true })) ||
      (await cache.match('./index.html')) ||
      (await cache.match('./'));

    return cachedPage || buildOfflineFallbackResponse();
  }
}

// ب) العرض الفوري من الكاش مع التحديث الصامت في الخلفية (Stale-While-Revalidate)
async function handleStaleWhileRevalidate(request, cacheName, shouldTrim = false) {
  const cache = await caches.open(cacheName);
  const cachedResponse = await cache.match(request);

  const networkUpdatePromise = fetch(request)
    .then(async (networkResponse) => {
      if (isCacheableResponse(networkResponse)) {
        await cache.put(request, networkResponse.clone());
        if (shouldTrim) {
          await trimCache(cacheName, MAX_STATIC_ENTRIES);
        }
      }
      return networkResponse;
    })
    .catch(() => null);

  if (cachedResponse) {
    return cachedResponse;
  }

  const freshResponse = await networkUpdatePromise;
  return freshResponse || new Response('', { status: 504, statusText: 'Offline' });
}

self.addEventListener('fetch', (event) => {
  const { request } = event;

  // تجاهل أي طلبات غير GET (مثل إرسال الطلبات POST أو تسجيل التوكن)
  if (request.method !== 'GET') return;

  let url;
  try {
    url = new URL(request.url);
  } catch (_) {
    return;
  }

  // تجاهل البروتوكولات غير المدعومة مثل chrome-extension أو data أو blob
  if (url.protocol !== 'http:' && url.protocol !== 'https:') return;

  // تمرير طلبات Google Apps Script و Firebase مباشرة للشبكة دون كاش
  if (BYPASS_HOSTS.some((host) => url.hostname === host || url.hostname.endsWith(`.${host}`))) {
    return;
  }

  // تجاهل روابط استعلامات API الديناميكية
  if (url.searchParams.has('action') || url.searchParams.has('callback')) {
    return;
  }

  // 1. طلبات التنقل وصفحة المنيو الرئيسية
  const isNavigation =
    request.mode === 'navigate' ||
    (url.origin === self.location.origin &&
      (url.pathname.endsWith('/') || url.pathname.endsWith('/index.html')));

  if (isNavigation) {
    event.respondWith(handleNavigationRequest(event));
    return;
  }

  // 2. خطوط Google ومكتبة Tailwind الخارجية
  if (ALLOWED_CDN_HOSTS.includes(url.hostname)) {
    event.respondWith(handleStaleWhileRevalidate(request, CDN_CACHE, false));
    return;
  }

  // 3. الصور والأيقونات وملفات المستودع الثابتة (نفس النطاق)
  if (url.origin === self.location.origin) {
    event.respondWith(handleStaleWhileRevalidate(request, STATIC_CACHE, true));
  }
});

/* ----------------------------------------------------------------------------
 * 5. أوامر التحكم المباشر من الصفحة أو لوحة الإدارة (Message Events)
 * ---------------------------------------------------------------------------- */
self.addEventListener('message', (event) => {
  const data = event.data || {};

  if (data === 'SKIP_WAITING' || data.type === 'SKIP_WAITING') {
    self.skipWaiting();
    return;
  }

  if (data.type === 'CLEAR_CACHE') {
    event.waitUntil(
      caches.keys().then((keys) => Promise.all(keys.map((key) => caches.delete(key))))
    );
  }
});

/* ----------------------------------------------------------------------------
 * 6. فتح التطبيق بسلاسة عند الضغط على الإشعارات
 * ---------------------------------------------------------------------------- */
self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  const targetUrl = (event.notification.data && event.notification.data.url) || './';

  event.waitUntil(
    self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((clientList) => {
      for (const client of clientList) {
        if ('focus' in client) {
          return client.focus();
        }
      }
      if (self.clients.openWindow) {
        return self.clients.openWindow(targetUrl);
      }
    })
  );
});

