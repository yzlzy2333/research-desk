"use strict";

const CACHE_PREFIX = "research-desk-pwa-shell-";
const CACHE_VERSION = "v1.1-preview.1";
const STATIC_ASSETS = Object.freeze([
  "./",
  "./index.html",
  "./manifest.webmanifest",
  "./icons/icon-192.png",
  "./icons/icon-512.png",
  "./icons/icon-192-maskable.png",
  "./icons/icon-512-maskable.png",
  "./icons/apple-touch-icon.png"
]);

function normalizeScope(scopeUrl) {
  const u = new URL(scopeUrl);
  const path = u.pathname.endsWith("/") ? u.pathname : u.pathname + "/";
  return { origin: u.origin, pathname: path, href: u.origin + path };
}

function resolveAllowlist(scopeUrl, assets = STATIC_ASSETS) {
  const scope = normalizeScope(scopeUrl);
  const allowed = new Set();
  for (const rel of assets) {
    const resolved = new URL(rel, scope.href);
    if (resolved.origin === scope.origin && resolved.pathname.startsWith(scope.pathname)) {
      allowed.add(resolved.origin + resolved.pathname);
    }
  }
  return allowed;
}

function shouldHandleRequest(request, scopeUrl, allowlist) {
  if (!request || request.method !== "GET") return false;
  let url;
  try {
    url = new URL(request.url);
  } catch {
    return false;
  }
  const scope = normalizeScope(scopeUrl);
  if (url.origin !== scope.origin) return false;
  if (!url.pathname.startsWith(scope.pathname)) return false;
  if (url.search) return false;
  return allowlist.has(url.origin + url.pathname);
}

function scopeCachePrefix(scopeUrl) {
  return CACHE_PREFIX + encodeURIComponent(normalizeScope(scopeUrl).href) + ":";
}
function cacheNameForScope(scopeUrl) {
  return scopeCachePrefix(scopeUrl) + CACHE_VERSION;
}
function isOwnedOldCache(cacheName, scopeUrl) {
  return typeof cacheName === "string" &&
    cacheName.startsWith(scopeCachePrefix(scopeUrl)) &&
    cacheName !== cacheNameForScope(scopeUrl);
}

if (typeof self !== "undefined" && typeof self.addEventListener === "function") {
  const scopeUrl = self.registration.scope;
  const cacheName = cacheNameForScope(scopeUrl);
  self.addEventListener("install", (event) => {
    // Do not call self.skipWaiting() automatically so active sessions are never disrupted mid-edit.
    event.waitUntil(
      caches.open(cacheName).then((cache) =>
        cache.addAll(STATIC_ASSETS.map(rel => new Request(new URL(rel, scopeUrl).href, {cache:"reload", redirect:"error"})))
      )
    );
  });

  self.addEventListener("activate", (event) => {
    event.waitUntil(
      caches.keys().then((keys) =>
        Promise.all(keys.filter(k => isOwnedOldCache(k, scopeUrl)).map((k) => caches.delete(k)))
      ).then(() => self.clients.claim())
    );
  });

  self.addEventListener("message", (event) => {
    if (event.data && event.data.type === "SKIP_WAITING") {
      self.skipWaiting();
    }
  });

  self.addEventListener("fetch", (event) => {
    const allowlist = resolveAllowlist(scopeUrl);
    if (!shouldHandleRequest(event.request, scopeUrl, allowlist)) {
      return;
    }
    const url = new URL(event.request.url);
    const cacheKey = url.origin + url.pathname;
    event.respondWith(
      caches.open(cacheName).then(async (cache) => {
        const cached = await cache.match(cacheKey);
        if (cached) return cached;
        try {
          const response = await fetch(event.request);
          return response;
        } catch (err) {
          if (event.request.mode === "navigate") {
            const indexKey = new URL("./index.html", normalizeScope(scopeUrl).href).href;
            const fallback = await cache.match(indexKey);
            if (fallback) return fallback;
          }
          throw err;
        }
      })
    );
  });
}
