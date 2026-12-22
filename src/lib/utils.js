import { clsx } from "clsx"
import { PRICING_ENABLED, PLANS_ENABLED } from "./features"
import { twMerge } from "tailwind-merge"
import { translateApiMessage, networkErrorMessage, offlineMessage } from "./apiMessages"
import { isOnline, markOnline, markOffline, setConnectionProbe } from "./connection"
import { featuresFor, rememberShopType } from "./shopTypeRegistry"

export function cn(...inputs) {
  return twMerge(clsx(inputs))
}

export const escapeHtml = (value) =>
  String(value ?? "").replace(/[&<>"']/g, (c) => ({
    "&": "&amp;",
    "<": "&lt;",
    ">": "&gt;",
    '"': "&quot;",
    "'": "&#39;"
  }[c]))

export const safeExternalUrl = (raw) => {
  const value = String(raw || "").trim()
  if (!value) return ""
  if (/^[a-zA-Z][a-zA-Z0-9+.-]*:/.test(value) && !/^https?:/i.test(value)) {
    return ""
  }
  try {
    const parsed = new URL(/^https?:\/\//i.test(value) ? value : `https://${value}`)
    if ((parsed.protocol === "http:" || parsed.protocol === "https:") && parsed.hostname.includes(".")) {
      return parsed.href
    }
  } catch (_) {}
  return ""
}

let customApi = import.meta.env.DEV && typeof window !== 'undefined' ? localStorage.getItem('slipzo_custom_api_url') : null
let envApi = (import.meta.env.VITE_API_URL || '').trim()

// Detect if running inside Capacitor Android/iOS Native Webview
export const isNativeApp = typeof window !== 'undefined' && (
  Boolean(window.Capacitor?.isNativePlatform?.()) ||
  window.location.protocol === 'capacitor:' ||
  (window.location.protocol === 'http:' && window.location.hostname === 'localhost' && !window.location.port)
)

const isLocalhost = typeof window !== 'undefined' && (
  window.location.hostname === 'localhost' ||
  window.location.hostname === '127.0.0.1'
)

if (typeof window !== 'undefined' && typeof document !== 'undefined') {
  if (isNativeApp) {
    document.body?.classList?.add('is-native-app')
  }
}

const PROD_API_URL = 'https://api.billqt.com/api'
const isHostedWebOrigin = typeof window !== 'undefined' && (
  /^(?:www\.)?billqt\.com$/i.test(window.location.hostname) ||
  /^(?:www\.)?slipzo\.in$/i.test(window.location.hostname) ||
  /^(?:billqt|slipzo)\.vercel\.app$/i.test(window.location.hostname)
)

let rawApi = customApi || envApi

if (isNativeApp) {
  // If a full HTTP(S) URL is explicitly provided, use it
  if (rawApi && rawApi.startsWith('http')) {
    // use configured rawApi
  } else {
    // Default to the live production custom domain API connected to Supabase PostgreSQL database
    rawApi = PROD_API_URL
  }
} else if (isLocalhost) {
  // Running in local browser (localhost:3000) - use Vite proxy /api to communicate with backend on port 8000
  if (!customApi || customApi.includes('vercel.app') || customApi.includes('billqt.com')) {
    rawApi = '/api'
    try {
      if (customApi?.includes('vercel.app') || customApi?.includes('billqt.com')) {
        localStorage.removeItem('slipzo_custom_api_url')
      }
    } catch (e) { }
  }
} else {
  // Running in web browser: fall back to the production custom domain on deployed sites if no external URL is injected
  if (!rawApi || rawApi === '/api') {
    rawApi = isHostedWebOrigin ? PROD_API_URL : '/api'
  }
}

// Strip trailing slash
if (rawApi.endsWith('/')) {
  rawApi = rawApi.slice(0, -1)
}

// Ensure /api is at the end of external domain URLs if missing
if (rawApi.startsWith('http') && !rawApi.endsWith('/api') && !rawApi.includes('/api/')) {
  rawApi = `${rawApi}/api`
}

export const API = rawApi

// ============ HIGH-PERFORMANCE API CLIENT-SIDE CACHE ============
const memoryCache = new Map()
const CACHE_FRESH_MS = 30 * 1000 // 30 seconds fresh
const CACHE_STALE_MS = 5 * 60 * 1000 // 5 minutes stale (can serve while revalidating)

const signedInUser = () => {
  try { return JSON.parse(localStorage.getItem('slipzo_user_info') || 'null') } catch (e) { return null }
}

/** Whose data is on screen: the shop's id (a worker: the owner's). "" when signed out or not known (older server) */
export const actingShopId = () => {
  const u = signedInUser()
  if (!u?.id) return ""
  return u.staff_of ? String(u.staff_of.shop_id || "") : String(u.id)
}

// ---------- Plan C branches ----------
// The main owner works in one branch at a time. The branch is kept on this device; every request carries it (header
// X-Billqt-Branch, the API then acts as that branch's shop) and everything kept on the phone is kept per branch.
const BRANCH_KEY = "slipzo_active_branch"

/** the branch the owner is working in: { id, name } or null (the main shop; workers: always null) */
export const activeBranch = () => {
  if (typeof window === "undefined") return null
  const u = signedInUser()
  if (!u?.id || u.staff_of) return null
  try {
    const b = JSON.parse(localStorage.getItem(BRANCH_KEY) || "null")
    return b && b.id && b.owner === String(u.id) ? b : null
  } catch (_) {
    return null
  }
}

/** work in a branch (null: the main shop). The page starts again so every screen loads that shop's data. */
export const switchBranch = (branch) => {
  const u = signedInUser()
  try {
    if (branch && branch.id && branch.id !== "main" && u?.id) {
      localStorage.setItem(BRANCH_KEY, JSON.stringify({ id: branch.id, name: branch.name || "", owner: String(u.id) }))
    } else {
      localStorage.removeItem(BRANCH_KEY)
    }
  } catch (_) { /* storage unavailable */ }
  clearApiCache()
  if (typeof window !== "undefined") window.location.reload()
}

const branchSuffix = () => {
  const b = activeBranch()
  return b ? `|branch:${b.id}` : ""
}

/** The signed-in person together with the shop they work for: what is kept on the phone for one is never used for another */
export const accountScope = () => {
  const u = signedInUser()
  return u?.id ? `${u.id}|${u.staff_of ? u.staff_of.shop_id || u.staff_of.shop_name || "staff" : ""}${branchSuffix()}` : ""
}

const getApiCacheScope = () => {
  if (typeof window === 'undefined') return 'ssr'
  try {
    const userRaw = localStorage.getItem('slipzo_user_info')
    if (userRaw) {
      const u = JSON.parse(userRaw)
      const idPart = u?.id || u?.email
      if (idPart) {
        const staffPart = u?.staff_of ? `staff:${u.staff_of.shop_id || u.staff_of.shop_name}` : 'self'
        return `${String(idPart).trim().toLowerCase()}:${staffPart}${branchSuffix()}`
      }
    }
    const token = localStorage.getItem('slipzo_token')
    if (token) return `tok:${token.slice(-12)}`
  } catch (e) { }
  return 'guest'
}

const getScopedCacheKey = (path) => {
  const cleanPath = path.startsWith('/') ? path : `/${path}`
  return `${getApiCacheScope()}::${cleanPath}`
}

export const clearApiCache = () => {
  memoryCache.clear()
  try {
    for (const k of Object.keys(localStorage)) {
      if (k.startsWith(OFFLINE_PREFIX)) localStorage.removeItem(k)
    }
  } catch (e) { }
  try {
    const sKeys = Object.keys(sessionStorage)
    for (const k of sKeys) {
      if (k.startsWith('slipzo_cache_')) sessionStorage.removeItem(k)
    }
    const lKeys = Object.keys(localStorage)
    for (const k of lKeys) {
      if (k.startsWith('slipzo_cache_')) localStorage.removeItem(k)
    }
  } catch (e) { }
}

export const invalidateApiCache = (pattern) => {
  for (const key of memoryCache.keys()) {
    if (!pattern || key.includes(pattern)) {
      memoryCache.delete(key)
    }
  }
  try {
    const sKeys = Object.keys(sessionStorage)
    for (const k of sKeys) {
      if (k.startsWith('slipzo_cache_') && (!pattern || k.includes(pattern))) {
        sessionStorage.removeItem(k)
      }
    }
    const lKeys = Object.keys(localStorage)
    for (const k of lKeys) {
      if (k.startsWith('slipzo_cache_') && (!pattern || k.includes(pattern))) {
        localStorage.removeItem(k)
      }
    }
  } catch (e) { }
}

// The shop is kept on the phone for longer, so the app can open with it at once after it was closed for hours; it is
// loaded again right after. (The day's bill lists: see knownBills.js.)
const keepFor = (path) => {
  if (path === '/shop') return 7 * 24 * 60 * 60 * 1000
  return CACHE_STALE_MS * 6
}

export const getCachedData = (path) => {
  const cacheKey = getScopedCacheKey(path)
  const mem = memoryCache.get(cacheKey)
  if (mem && (Date.now() - mem.timestamp < CACHE_STALE_MS)) {
    return mem.data
  }
  try {
    const raw = sessionStorage.getItem(`slipzo_cache_${cacheKey}`) || localStorage.getItem(`slipzo_cache_${cacheKey}`)
    if (raw) {
      const parsed = JSON.parse(raw)
      // A stale copy is fine for an instant first screen while it is loaded again (see keepFor)
      if (Date.now() - parsed.timestamp < keepFor(path)) {
        memoryCache.set(cacheKey, parsed)
        return parsed.data
      }
    }
  } catch (e) { }
  return null
}

export const setCachedData = (path, data) => {
  if (!path) return
  const cacheKey = getScopedCacheKey(path)
  if (data === null || data === undefined) {
    memoryCache.delete(cacheKey)
    try {
      sessionStorage.removeItem(`slipzo_cache_${cacheKey}`)
      localStorage.removeItem(`slipzo_cache_${cacheKey}`)
    } catch (e) { }
    return
  }
  const cacheItem = { data, timestamp: Date.now() }
  memoryCache.set(cacheKey, cacheItem)
  if (path === "/shop" && data && data.shop_type) rememberShopType(data)
  try {
    sessionStorage.setItem(`slipzo_cache_${cacheKey}`, JSON.stringify(cacheItem))
  } catch (e) { }
  try {
    localStorage.setItem(`slipzo_cache_${cacheKey}`, JSON.stringify(cacheItem))
  } catch (e) { }
}

export const removeCachedData = (path) => {
  if (!path) return
  const cacheKey = getScopedCacheKey(path)
  memoryCache.delete(cacheKey)
  try {
    sessionStorage.removeItem(`slipzo_cache_${cacheKey}`)
    localStorage.removeItem(`slipzo_cache_${cacheKey}`)
  } catch (e) { }
}

// ---------- Offline copies ----------
// The last answer of every request that reads data (shop, items, templates, bills...) is kept on the device, however
// old, so the app still shows them with no internet. Admin pages are left out.
const OFFLINE_PREFIX = 'slipzo_offline_'
const OFFLINE_MAX_CHARS = 400 * 1024 // one answer; bigger ones are only kept for the session
const keepsOfflineCopy = (cleanPath) => !/^\/(admin|health|auth\/(login|register|otp|forgot|reset))/.test(cleanPath)

const saveOfflineCopy = (cacheKey, cleanPath, data) => {
  if (!keepsOfflineCopy(cleanPath)) return
  let text
  try { text = JSON.stringify({ data, timestamp: Date.now() }) } catch (e) { return }
  if (text.length > OFFLINE_MAX_CHARS) return
  const key = `${OFFLINE_PREFIX}${cacheKey}`
  try {
    localStorage.setItem(key, text)
  } catch (e) {
    // the device's storage is full: drop the older half of the offline copies and try once more
    try {
      const list = Object.keys(localStorage).filter((k) => k.startsWith(OFFLINE_PREFIX))
        .map((k) => { try { return [k, JSON.parse(localStorage.getItem(k)).timestamp || 0] } catch (_) { return [k, 0] } })
        .sort((a, b) => a[1] - b[1])
      list.slice(0, Math.ceil(list.length / 2)).forEach(([k]) => localStorage.removeItem(k))
      localStorage.setItem(key, text)
    } catch (_) { /* no room: this answer is not kept */ }
  }
}

/** the last known answer for this request, however old (null when there is none) */
const readOfflineCopy = (cacheKey) => {
  const mem = memoryCache.get(cacheKey)
  if (mem) return mem
  for (const raw of [
    (() => { try { return sessionStorage.getItem(`slipzo_cache_${cacheKey}`) } catch (e) { return null } })(),
    (() => { try { return localStorage.getItem(`slipzo_cache_${cacheKey}`) } catch (e) { return null } })(),
    (() => { try { return localStorage.getItem(`${OFFLINE_PREFIX}${cacheKey}`) } catch (e) { return null } })()
  ]) {
    if (!raw) continue
    try { return JSON.parse(raw) } catch (e) { }
  }
  return null
}

/** what a request that needs the server throws while the device is offline */
const offlineError = () => {
  const err = new Error(offlineMessage())
  err.code = 'OFFLINE'
  err.offline = true
  err.rawMessage = 'Failed to fetch'
  return err
}

/** true when the error means the server could not be reached (no internet, or no answer in time) */
export const isOfflineError = (err) => Boolean(err && (err.offline || err.code === 'OFFLINE' || err.rawMessage === 'Failed to fetch' || err.rawMessage === 'AbortError'))

export const call = async (path, options = {}) => {
  // Ensure path starts with slash
  const normalizedPath = path.startsWith('/') ? path : `/${path}`

  // Strip duplicate /api prefix if path already includes it
  let cleanPath = normalizedPath
  if (API.endsWith('/api') && cleanPath.startsWith('/api/')) {
    cleanPath = cleanPath.substring(4)
  }

  const method = (options.method || 'GET').toUpperCase()
  const isGet = method === 'GET'
  const cacheKey = getScopedCacheKey(cleanPath)

  // Invalidate cache on mutations
  if (!isGet) {
    if (cleanPath.startsWith('/templates')) invalidateApiCache('/templates')
    else if (cleanPath.startsWith('/bills')) {
      invalidateApiCache('/bills')
      invalidateApiCache('/bills/stats')
    }
    else if (cleanPath.startsWith('/products') || cleanPath.startsWith('/admin/products') || cleanPath.startsWith('/menu')) {
      invalidateApiCache('/products')
      invalidateApiCache('/admin/products')
      invalidateApiCache('/menu')
    }
    else if (cleanPath.startsWith('/shop')) invalidateApiCache('/shop')
    else if (cleanPath.startsWith('/subscriptions')) invalidateApiCache('/subscriptions')
    else if (cleanPath.startsWith('/customers')) invalidateApiCache('/customers')
    else if (cleanPath.startsWith('/subscriptions')) {
      invalidateApiCache('/subscriptions')
      invalidateApiCache('/subscriptions/my')
    }
    else if (cleanPath.startsWith('/restaurant') || cleanPath.startsWith('/tables')) {
      invalidateApiCache('/restaurant')
      invalidateApiCache('/tables')
    }
    else if (cleanPath.startsWith('/staff/join') || cleanPath.startsWith('/staff/leave')) {
      clearApiCache()
    }
    else if (cleanPath.startsWith('/auth/logout')) clearApiCache()
  }

  // Offline: data that was read before is shown from the copy kept on the device; anything that changes data
  // needs the server (a bill has its own offline queue: offlineBills.js)
  if (!isOnline() && !options.ignoreOffline) {
    if (isGet) {
      const copy = readOfflineCopy(cacheKey)
      if (copy) return copy.data
    }
    throw offlineError()
  }

  // SWR: Check cache for GET requests
  if (isGet && !options.noCache) {
    let cached = memoryCache.get(cacheKey)
    if (!cached) {
      try {
        const raw = sessionStorage.getItem(`slipzo_cache_${cacheKey}`)
        if (raw) {
          cached = JSON.parse(raw)
          memoryCache.set(cacheKey, cached)
        }
      } catch (e) { }
    }

    if (cached) {
      const age = Date.now() - cached.timestamp
      // If data is still completely fresh (< 30s), return immediately
      if (age < CACHE_FRESH_MS) {
        return cached.data
      }

      // If data is stale (< 5 mins), return stale data immediately and revalidate in background
      if (age < CACHE_STALE_MS) {
        // Trigger background revalidation without blocking caller
        revalidateInBackground(cleanPath, options)
        return cached.data
      }
    }
  }

  try {
    return await executeFetch(cleanPath, options)
  } catch (err) {
    // the connection dropped just now: show what was read before
    if (isGet && err?.offline) {
      const copy = readOfflineCopy(cacheKey)
      if (copy) return copy.data
    }
    throw err
  }
}

const revalidateInBackground = async (cleanPath, options) => {
  try {
    await executeFetch(cleanPath, { ...options, isRevalidation: true })
  } catch (e) {
    if (cleanPath.startsWith('/menu')) {
      try {
        const fallbackPath = cleanPath.replace('/menu', '/products')
        await executeFetch(fallbackPath, { ...options, isRevalidation: true })
      } catch (e2) { }
    }
  }
}

// Tells the top progress bar how many requests are running. Background cache refreshes are left out.
let activeRequests = 0
const reportNetworkActivity = (change) => {
  activeRequests += change
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent('slipzo-network-activity', { detail: { active: activeRequests } }))
  }
}

const executeFetch = async (cleanPath, options = {}) => {
  if (options.isRevalidation) return performFetch(cleanPath, options)
  reportNetworkActivity(1)
  try {
    return await performFetch(cleanPath, options)
  } finally {
    reportNetworkActivity(-1)
  }
}

// Billing requests say which shop they are for, so the server can refuse one that would land on another account
// (a worker who was removed, or joined another shop, while a bill was open)
const SHOP_PATHS = /^\/(bills|restaurant|tables|subscriptions\/consume-print)(\/|\?|$)/
const withActingShop = (cleanPath, method, body) => {
  if ((method !== 'POST' && method !== 'PUT') || !SHOP_PATHS.test(cleanPath)) return body
  if (body !== undefined && typeof body !== 'string') return body
  const shopId = actingShopId()
  if (!shopId) return body
  try {
    const data = body ? JSON.parse(body) : {}
    return data && typeof data === 'object' && !Array.isArray(data) ? JSON.stringify({ ...data, acting_shop: shopId }) : body
  } catch (e) {
    return body
  }
}

const performFetch = async (cleanPath, options = {}) => {
  const url = `${API}${cleanPath}`
  const method = (options.method || 'GET').toUpperCase()
  const isGet = method === 'GET'

  const isAdminPath = cleanPath === '/admin' || cleanPath.startsWith('/admin/') || cleanPath === '/subscriptions/all'
  const token = typeof window !== 'undefined'
    ? (isAdminPath
        ? (localStorage.getItem('slipzo_admin_token') || localStorage.getItem('slipzo_token'))
        : localStorage.getItem('slipzo_token'))
    : null

  const { headers: customHeaders, ...restOptions } = options
  const shopBody = withActingShop(cleanPath, method, options.body)
  if (shopBody !== undefined) restOptions.body = shopBody

  const branch = isAdminPath ? null : activeBranch()
  const defaultHeaders = {
    "Content-Type": "application/json",
    ...(token ? { "Authorization": `Bearer ${token}` } : {}),
    ...(branch ? { "X-Billqt-Branch": branch.id } : {}),
    ...(customHeaders || {})
  }

  const controller = new AbortController()
  const timeoutMs = options.timeout || 30000
  const timeoutId = setTimeout(() => controller.abort(), timeoutMs)
  let answered = false // a TypeError after the server answered is a bug in reading the answer, not a lost connection

  try {
    const response = await fetch(url, {
      // The app keeps its own sign-in token and sends it in the header. A cookie kept in the phone's browser could
      // outlive a sign-out (when the server cannot be reached) and sign the person back in, so the app sends none.
      credentials: isNativeApp ? "omit" : "include",
      method,
      signal: options.signal || controller.signal,
      ...restOptions,
      headers: defaultHeaders
    })

    markOnline() // the server answered
    answered = true

    // Check if server returned HTML (e.g. Vercel SPA index.html fallback) instead of JSON
    const contentType = response.headers.get("content-type") || ""
    if (contentType.includes("text/html")) {
      console.warn(`⚠️ API returned HTML instead of JSON for ${url}`)
      const htmlError = new Error("Unable to connect to BillQT backend API server. Please check deployment URL.")
      htmlError.code = "HTML_RESPONSE"
      htmlError.status = response.status
      throw htmlError
    }

    // Handle empty responses
    let data
    const text = await response.text()
    if (text) {
      try {
        data = JSON.parse(text)
      } catch (e) {
        data = { message: text }
      }
    } else {
      data = {}
    }

    if (!response.ok) {
      const errorMsg = Array.isArray(data.detail) ? data.detail[0]?.msg : data.detail || data.message || "Something went wrong"
      console.error(`❌ API Error (${response.status}):`, errorMsg)

      // keepSession: a background request that may be refused without it meaning that the person is signed out
      if (response.status === 401 && !options.keepSession) {
        try {
          localStorage.removeItem('slipzo_token')
          localStorage.removeItem('slipzo_user_info')
          localStorage.removeItem('slipzo_admin_token')
          sessionStorage.clear()
          clearApiCache()
          if (typeof window !== 'undefined') {
            window.dispatchEvent(new CustomEvent('slipzo_auth_unauthorized'))
          }
        } catch (e) { }
      }

      // The screen shows the translated text; the server's own wording stays available as rawMessage
      const apiError = new Error(translateApiMessage(errorMsg))
      apiError.rawMessage = errorMsg
      apiError.status = response.status
      apiError.code = data && data.code
      apiError.data = data // e.g. tries_left / retry_after for phone codes
      // yearly plans: no plan yet / plan ended -> the plan screen opens (App.jsx); a feature outside the plan -> upgrade
      if (typeof window !== 'undefined' && (apiError.code === 'PLAN_REQUIRED' || apiError.code === 'PLAN_EXPIRED')) {
        window.dispatchEvent(new CustomEvent('slipzo-plan-required', { detail: { code: apiError.code } }))
      }
      // the branch was removed, or the plan no longer has branches: back to the main shop
      if ((apiError.code === 'BRANCH_GONE' || apiError.code === 'BRANCH_PLAN') && typeof window !== 'undefined' && activeBranch()) {
        switchBranch(null)
      }
      if (apiError.code === 'SHOP_CHANGED' && typeof window !== 'undefined') {
        window.dispatchEvent(new CustomEvent('slipzo_shop_changed'))
      }
      throw apiError
    }

    if (data && data.token) {
      try {
        if (cleanPath.startsWith('/admin')) {
          localStorage.setItem('slipzo_admin_token', data.token)
        } else {
          if (cleanPath.startsWith('/auth/login') || cleanPath.startsWith('/auth/register')) {
            clearApiCache()
            if (data.id || data.email) {
              const { token: _ignoredToken, ...userWithoutToken } = data
              localStorage.setItem('slipzo_user_info', JSON.stringify(userWithoutToken))
            }
          }
          localStorage.setItem('slipzo_token', data.token)
        }
      } catch (e) { }
    }

    // every answer that reads data is also kept for offline use (see saveOfflineCopy)
    if (isGet && response.ok) saveOfflineCopy(getScopedCacheKey(cleanPath), cleanPath, data)

    // the shop's type and features (dynamic catalog): lib/shopTypeRegistry.js
    if (response.ok && cleanPath === '/shop' && data && data.shop_type) {
      rememberShopType(data)
      import('./shopTypes').then((m) => m.loadProductGroups(data.shop_type.code)).catch(() => null)
    }

    // Store successful GET responses in cache
    if (isGet && !options.noCache && response.ok) {
      const cacheKey = getScopedCacheKey(cleanPath)
      const cacheItem = { data, timestamp: Date.now() }
      memoryCache.set(cacheKey, cacheItem)
      try {
        sessionStorage.setItem(`slipzo_cache_${cacheKey}`, JSON.stringify(cacheItem))
      } catch (e) { }

      // When background revalidation for /menu finishes, broadcast so active views refresh immediately.
      // Only the shop's own menu (/menu, /menu?business_type=...): other lists under /menu (the catalog of products
      // to add, a product's stock history) are not the menu, and New Bill showed the whole catalog for a moment.
      if (options.isRevalidation && cleanPath.split('?')[0] === '/menu' && Array.isArray(data)) {
        try {
          const uKey = getCurrentUserKey()
          localStorage.setItem(`slipzo_menu_items_${uKey}`, JSON.stringify(data))
          if (typeof window !== 'undefined') {
            window.dispatchEvent(new CustomEvent('slipzo-menu-update', { detail: { userKey: uKey, items: data, fromRevalidation: true } }))
          }
        } catch (_) {}
      }
    }

    return data
  } catch (err) {
    if (err.name === 'AbortError') {
      const timeoutError = new Error("Connection timed out. Please check your internet connection and try again.")
      timeoutError.rawMessage = "AbortError"
      timeoutError.offline = true
      throw timeoutError
    }
    // no answer at all (Chrome: "Failed to fetch", Safari: "Load failed", Firefox: "NetworkError ..."): offline
    if (!answered && (err.name === 'TypeError' || err.message === 'Failed to fetch')) {
      console.warn(`Failed to connect to backend server (${API}).`)
      markOffline()
      const networkError = new Error(networkErrorMessage())
      networkError.rawMessage = 'Failed to fetch'
      networkError.offline = true
      throw networkError
    }
    throw err
  } finally {
    clearTimeout(timeoutId)
  }
}

// While offline, connection.js asks the server's health check now and then to find out when it is back
setConnectionProbe(() => performFetch('/health', { timeout: 6000, keepSession: true, isRevalidation: true }))

const DEVANAGARI_DIGITS = ['०', '१', '२', '३', '४', '५', '६', '७', '८', '९']

export const toDevanagariNumerals = (val) => {
  if (val === undefined || val === null) return ""
  return String(val).replace(/[0-9]/g, (d) => DEVANAGARI_DIGITS[Number(d)])
}

export const getAppLanguage = () => {
  if (typeof window === "undefined") return "en"
  try {
    return (localStorage.getItem("slipzo_language") || localStorage.getItem("i18nextLng") || "en").toLowerCase()
  } catch (_) {
    return "en"
  }
}

export const formatNumberByLang = (val, customLang) => {
  const lang = (customLang || getAppLanguage()).toLowerCase()
  if (lang.startsWith("mr") || lang.startsWith("hi")) {
    return toDevanagariNumerals(val)
  }
  return String(val ?? "")
}

export const getItemRate = (item) => {
  if (!item) return 0
  if (item.rate !== undefined && item.rate !== null && Number(item.rate) > 0) return Number(item.rate)
  if (item.custom_price !== undefined && item.custom_price !== null && Number(item.custom_price) > 0) return Number(item.custom_price)
  if (item.price !== undefined && item.price !== null && Number(item.price) > 0) return Number(item.price)
  const val = Number(item.rate ?? item.custom_price ?? item.price ?? 0)
  return isNaN(val) ? 0 : val
}

/** An amount a table order can really have, else 0 (an old price bug stored values like 8e+262 or Infinity) */
export const saneAmount = (n, limit = 1e7) => {
  const v = Number(n)
  return v > 0 && v < limit ? v : 0
}

export const money = (n, customLang) => {
  const formatted = Number(n || 0).toFixed(2)
  const lang = (customLang || getAppLanguage()).toLowerCase()
  if (lang.startsWith("mr") || lang.startsWith("hi")) {
    return `₹${toDevanagariNumerals(formatted)}`
  }
  return `₹${formatted}`
}

/** A price without the zeros nobody needs: ₹168.00 → ₹168 (₹35.70 stays ₹35.70) */
export const shortMoney = (n, customLang) => money(n, customLang).replace(/\.(00|००)$/, "")

export const now = () => new Date().toISOString()

// A worker's balance, items and tables are the shop's, not those of their own account: kept under a key of their own
const withShop = (key) => {
  if (!key || key.includes('@shop:') || key.includes('@branch:')) return key
  const u = typeof window !== 'undefined' ? signedInUser() : null
  // Plan C: an owner working in a branch keeps that branch's things apart from the main shop's
  const branch = activeBranch()
  if (branch && u) {
    const mine = [u.email, u.id, u.phone, u.mobile].filter(Boolean).map((v) => String(v).trim().toLowerCase())
    if (mine.includes(key)) return `${key}@branch:${branch.id}`
  }
  if (!u?.staff_of) return key
  const mine = [u.email, u.id, u.phone, u.mobile].filter(Boolean).map((v) => String(v).trim().toLowerCase())
  return mine.includes(key) ? `${key}@shop:${String(u.staff_of.shop_id || u.staff_of.shop_name).toLowerCase()}` : key
}

export const getCurrentUserKey = (user) => withShop(plainUserKey(user))

const plainUserKey = (user) => {
  if (typeof user === 'number') return String(user)
  if (typeof user === 'string' && user.trim()) return user.trim().toLowerCase()
  if (user && typeof user === 'object') {
    // email, then id: the same order as the many callers that pass user.email || user.id directly,
    // so one shop never ends up with two keys (and two different saved credit counts)
    if (user.email) return String(user.email).trim().toLowerCase()
    if (user.id !== undefined && user.id !== null && user.id !== "") return String(user.id).trim().toLowerCase()
    if (user.phone) return String(user.phone).trim().toLowerCase()
    if (user.mobile) return String(user.mobile).trim().toLowerCase()
  }
  try {
    const userRaw = typeof window !== 'undefined' ? localStorage.getItem('slipzo_user_info') : null
    if (userRaw) {
      const u = JSON.parse(userRaw)
      if (u?.email) return String(u.email).trim().toLowerCase()
      if (u?.id !== undefined && u?.id !== null && u?.id !== "") return String(u.id).trim().toLowerCase()
      if (u?.phone) return String(u.phone).trim().toLowerCase()
      if (u?.mobile) return String(u.mobile).trim().toLowerCase()
    }
  } catch (e) { }
  return "guest"
}

export const DEFAULT_SHOP_MENU_ITEMS = [
  {
    id: "menu_croissant",
    name: "Butter Croissant",
    category: "Bakery",
    price: 70.00,
    image_url: "https://images.unsplash.com/photo-1555507036-ab1f4038808a?auto=format&fit=crop&w=400&q=80",
    is_active: true
  },
  {
    id: "menu_badam_milk",
    name: "Badam Milk",
    category: "Beverages",
    price: 60.00,
    image_url: "https://images.unsplash.com/photo-1550583724-b2692b85b150?auto=format&fit=crop&w=400&q=80",
    is_active: true
  },
  {
    id: "menu_cappuccino",
    name: "Cappuccino",
    category: "Beverages",
    price: 90.00,
    image_url: "https://images.unsplash.com/photo-1534778101976-62847782c213?auto=format&fit=crop&w=400&q=80",
    is_active: true
  },
  {
    id: "menu_club_sandwich",
    name: "Club Sandwich",
    category: "Snacks",
    price: 110.00,
    image_url: "https://images.unsplash.com/photo-1528735602780-2552fd46c7af?auto=format&fit=crop&w=400&q=80",
    is_active: true
  },
  {
    id: "menu_chocolate_muffin",
    name: "Chocolate Muffin",
    category: "Bakery",
    price: 80.00,
    image_url: "https://images.unsplash.com/photo-1607958996333-41aef7caefaa?auto=format&fit=crop&w=400&q=80",
    is_active: true
  },
  {
    id: "menu_fresh_orange_juice",
    name: "Fresh Orange Juice",
    category: "Beverages",
    price: 100.00,
    image_url: "https://images.unsplash.com/photo-1613478223719-2ab802602423?auto=format&fit=crop&w=400&q=80",
    is_active: true
  }
]

export const DEFAULT_KIRANA_MENU_ITEMS = [
  {
    id: "kirana_001_aashirvaad-superior-mp-atta-5kg",
    name: "Aashirvaad Superior MP Atta (5kg)",
    category: "Atta & Flour",
    price: 245.00,
    image_url: "https://apzabspkfpuszlduyoqv.supabase.co/storage/v1/object/public/menu-item-images/items/aashirvaad-superior-mp-atta-5kg.jpg?v=kirana_1",
    is_veg: true,
    barcode: "8901058852317",
    is_active: true
  },
  {
    id: "kirana_006_india-gate-basmati-rice-5kg",
    name: "India Gate Basmati Rice Feast Rozzana (5kg)",
    category: "Rice",
    price: 420.00,
    image_url: "https://apzabspkfpuszlduyoqv.supabase.co/storage/v1/object/public/menu-item-images/items/india-gate-basmati-rice-5kg.jpg?v=kirana_6",
    is_veg: true,
    barcode: "8901194200021",
    is_active: true
  },
  {
    id: "kirana_012_tata-sampann-toor-dal-1kg",
    name: "Tata Sampann Unpolished Toor Dal (1kg)",
    category: "Dal & Pulses",
    price: 185.00,
    image_url: "https://apzabspkfpuszlduyoqv.supabase.co/storage/v1/object/public/menu-item-images/items/tata-sampann-toor-dal-1kg.jpg?v=kirana_12",
    is_veg: true,
    barcode: "8901058001128",
    is_active: true
  },
  {
    id: "kirana_019_fortune-sunflower-oil-1l",
    name: "Fortune Sunlite Refined Sunflower Oil (1L)",
    category: "Oil & Ghee",
    price: 145.00,
    image_url: "https://apzabspkfpuszlduyoqv.supabase.co/storage/v1/object/public/menu-item-images/items/fortune-sunflower-oil-1l.jpg?v=kirana_19",
    is_veg: true,
    barcode: "8906007280014",
    is_active: true
  },
  {
    id: "kirana_025_mdh-deggi-mirch-100g",
    name: "MDH Deggi Mirch Powder (100g)",
    category: "Spices & Masala",
    price: 82.00,
    image_url: "https://apzabspkfpuszlduyoqv.supabase.co/storage/v1/object/public/menu-item-images/items/mdh-deggi-mirch-100g.jpg?v=kirana_25",
    is_veg: true,
    barcode: "8901648000122",
    is_active: true
  },
  {
    id: "kirana_033_tata-salt-iodized-1kg",
    name: "Tata Salt Vacuum Evaporated Iodized Salt (1kg)",
    category: "Salt & Sugar",
    price: 28.00,
    image_url: "https://apzabspkfpuszlduyoqv.supabase.co/storage/v1/object/public/menu-item-images/items/tata-salt-iodized-1kg.jpg?v=kirana_33",
    is_veg: true,
    barcode: "8901058000107",
    is_active: true
  },
  {
    id: "kirana_037_parle-g-glucose-biscuits-250g",
    name: "Parle-G Original Glucose Biscuits (250g)",
    category: "Biscuits & Cookies",
    price: 25.00,
    image_url: "https://apzabspkfpuszlduyoqv.supabase.co/storage/v1/object/public/menu-item-images/items/parle-g-glucose-biscuits-250g.jpg?v=kirana_37",
    is_veg: true,
    barcode: "8901030000019",
    is_active: true
  },
  {
    id: "kirana_052_tata-tea-premium-500g",
    name: "Tata Tea Premium Leaf Tea (500g)",
    category: "Tea & Coffee",
    price: 240.00,
    image_url: "https://apzabspkfpuszlduyoqv.supabase.co/storage/v1/object/public/menu-item-images/items/tata-tea-premium-500g.jpg?v=kirana_52",
    is_veg: true,
    barcode: "8901058002019",
    is_active: true
  },
  {
    id: "kirana_073_maggi-2-minute-masala-noodles-4pack",
    name: "Maggi 2-Minute Masala Noodles (Pack of 4)",
    category: "Instant Food",
    price: 56.00,
    image_url: "https://apzabspkfpuszlduyoqv.supabase.co/storage/v1/object/public/menu-item-images/items/maggi-2-minute-masala-noodles-4pack.jpg?v=kirana_73",
    is_veg: true,
    barcode: "8901058850023",
    is_active: true
  },
  {
    id: "kirana_095_vim-dishwash-bar-lemon-300g",
    name: "Vim Dishwash Bar with Lemon (300g)",
    category: "Cleaning & Household",
    price: 35.00,
    image_url: "https://apzabspkfpuszlduyoqv.supabase.co/storage/v1/object/public/menu-item-images/items/vim-dishwash-bar-lemon-300g.jpg?v=kirana_95",
    is_veg: true,
    barcode: "8901030029010",
    is_active: true
  }
]

export const DEFAULT_CLOTHING_MENU_ITEMS = [
  { id: "cloth_001", name: "Men's Cotton Casual Shirt", category: "Men's Wear", price: 699.00, is_active: true },
  { id: "cloth_002", name: "Men's Denim Jeans", category: "Men's Wear", price: 1199.00, is_active: true },
  { id: "cloth_003", name: "Women's Designer Saree", category: "Women's Wear", price: 1499.00, is_active: true },
  { id: "cloth_004", name: "Women's Kurti Set", category: "Women's Wear", price: 899.00, is_active: true },
  { id: "cloth_005", name: "Kids T-Shirt & Shorts Combo", category: "Kids Wear", price: 499.00, is_active: true }
]

export const DEFAULT_HOTEL_MENU_ITEMS = [
  { id: "hotel_001", name: "Special Veg Thali", category: "Thali & Meals", price: 160.00, is_active: true },
  { id: "hotel_002", name: "Paneer Butter Masala", category: "Main Course", price: 220.00, is_active: true },
  { id: "hotel_003", name: "Butter Naan", category: "Breads", price: 40.00, is_active: true },
  { id: "hotel_004", name: "Chicken Biryani", category: "Biryani & Rice", price: 240.00, is_active: true },
  { id: "hotel_005", name: "Gulab Jamun (2 pcs)", category: "Desserts", price: 60.00, is_active: true }
]

export const getFallbackCatalogForCategory = (businessType) => {
  const type = String(businessType || "").toLowerCase()
  if (type.includes("kirana") || type.includes("grocery")) {
    return DEFAULT_KIRANA_MENU_ITEMS
  }
  if (type.includes("clothing") || type.includes("garment")) {
    return DEFAULT_CLOTHING_MENU_ITEMS
  }
  if (type.includes("hotel") || type.includes("restaurant") || type.includes("food")) {
    return DEFAULT_HOTEL_MENU_ITEMS
  }
  return DEFAULT_SHOP_MENU_ITEMS
}

export const getStoredMenuItems = (user) => {
  const key = getCurrentUserKey(user)
  try {
    const raw = localStorage.getItem(`slipzo_menu_items_${key}`)
    if (raw) {
      const parsed = JSON.parse(raw)
      if (Array.isArray(parsed)) return parsed
    }
  } catch (e) { }
  return []
}

export const saveStoredMenuItems = (items, user) => {
  const key = getCurrentUserKey(user)
  const safeItems = Array.isArray(items) ? items : []
  try {
    localStorage.setItem(`slipzo_menu_items_${key}`, JSON.stringify(safeItems))
  } catch (e) { }

  // Keep API cache and session storage in sync with new items
  invalidateApiCache("/menu")
  invalidateApiCache("/products")
  if (safeItems.length > 0) {
    setCachedData("/menu", safeItems)
  }

  if (typeof window !== "undefined") {
    window.dispatchEvent(new CustomEvent("slipzo-menu-update", { detail: { userKey: key, items: safeItems } }))
  }
}

export const updateItemStockInStorageAndCache = (updatedItem, user) => {
  if (!updatedItem || !updatedItem.id) return []
  const key = getCurrentUserKey(user)
  let updatedList = []
  try {
    const raw = localStorage.getItem(`slipzo_menu_items_${key}`)
    if (raw) {
      const list = JSON.parse(raw)
      if (Array.isArray(list)) {
        updatedList = list.map((it) => {
          if (String(it.id) === String(updatedItem.id)) {
            return {
              ...it,
              stock_qty: updatedItem.stock_qty !== undefined ? updatedItem.stock_qty : it.stock_qty,
              track_stock: updatedItem.track_stock !== undefined ? updatedItem.track_stock : it.track_stock,
              low_stock_alert: updatedItem.low_stock_alert !== undefined ? updatedItem.low_stock_alert : it.low_stock_alert
            }
          }
          return it
        })
        localStorage.setItem(`slipzo_menu_items_${key}`, JSON.stringify(updatedList))
      }
    }
  } catch (e) { }

  // Invalidate any stale GET cached responses
  invalidateApiCache("/menu")
  invalidateApiCache("/products")

  // Update memoryCache and session cache with the fresh list
  if (updatedList.length > 0) {
    setCachedData("/menu", updatedList)
  }

  if (typeof window !== "undefined") {
    window.dispatchEvent(new CustomEvent("slipzo-stock-updated", {
      detail: {
        id: updatedItem.id,
        stock_qty: updatedItem.stock_qty,
        track_stock: updatedItem.track_stock,
        low_stock_alert: updatedItem.low_stock_alert,
        userKey: key
      }
    }))
    window.dispatchEvent(new CustomEvent("slipzo-menu-update", {
      detail: {
        userKey: key,
        items: updatedList,
        updatedItem
      }
    }))
  }
  return updatedList
}

// Cross-tab synchronization for menu and stock items
if (typeof window !== "undefined") {
  window.addEventListener("storage", (e) => {
    if (e.key && e.key.startsWith("slipzo_menu_items_")) {
      try {
        const items = JSON.parse(e.newValue || "[]")
        invalidateApiCache("/menu")
        invalidateApiCache("/products")
        if (Array.isArray(items) && items.length > 0) {
          setCachedData("/menu", items)
        }
        window.dispatchEvent(new CustomEvent("slipzo-menu-update", {
          detail: { items, isCrossTab: true }
        }))
      } catch (_) {}
    }
  })
}

export const clearStoredMenuItems = (user) => {
  const key = getCurrentUserKey(user)
  try {
    localStorage.removeItem(`slipzo_menu_items_${key}`)
    if (typeof window !== "undefined") {
      window.dispatchEvent(new CustomEvent("slipzo-menu-update", { detail: { userKey: key, items: [] } }))
    }
  } catch (e) { }
}

export const getActivePlanDetails = (userKey) => {
  const key = getCurrentUserKey(userKey)
  try {
    const raw = localStorage.getItem(`slipzo_active_plan_${key}`)
    if (raw) {
      return JSON.parse(raw)
    }
  } catch (e) { }

  // No pack bought yet and no free prints: the real numbers arrive from the server (syncUserQuota)
  return {
    name: "No Plan",
    printsRemaining: 0,
    totalPrints: 0,
    usedPrints: getFreePrintCount(key),
    isFreeTier: true
  }
}

export const activatePlan = (planName, printCount, userKey) => {
  const key = getCurrentUserKey(userKey)
  try {
    const planData = {
      name: planName,
      printsRemaining: printCount,
      totalPrints: printCount,
      usedPrints: 0,
      isFreeTier: false,
      activatedAt: new Date().toISOString()
    }
    localStorage.setItem(`slipzo_active_plan_${key}`, JSON.stringify(planData))
    if (typeof window !== "undefined") {
      window.dispatchEvent(new CustomEvent("slipzo-quota-update", { detail: { quota: planData, plan: planData, userKey: key } }))
    }
    return planData
  } catch (e) {
    console.error("Failed to activate plan:", e)
  }
}

export const syncUserQuota = (quotaData, userKey) => {
  if (!quotaData) return null
  const key = getCurrentUserKey(userKey)
  try {
    const current = getActivePlanDetails(key)
    const totalPrints = quotaData.totalPrints !== undefined ? Number(quotaData.totalPrints) : (current?.totalPrints ?? 0)
    const usedPrints = quotaData.usedPrints !== undefined ? Number(quotaData.usedPrints) : (current?.usedPrints ?? 0)
    const printsRemaining = quotaData.printsRemaining !== undefined
      ? Number(quotaData.printsRemaining)
      : Math.max(0, totalPrints - usedPrints)
    const planName = quotaData.activePlanName || quotaData.planName || current?.name || (quotaData.isFreeTier === false ? "Purchased Plan" : "No Plan")
    const planType = quotaData.planType || (quotaData.expiresAt ? 'time' : (current?.planType || 'print'))
    const expiresAt = quotaData.expiresAt !== undefined ? quotaData.expiresAt : (current?.expiresAt || null)
    const daysRemaining = quotaData.daysRemaining !== undefined
      ? (quotaData.daysRemaining !== null ? Number(quotaData.daysRemaining) : null)
      : (expiresAt ? Math.ceil((new Date(expiresAt) - new Date()) / (1000 * 60 * 60 * 24)) : (current?.daysRemaining ?? null))
    const hasActiveTimePlan = quotaData.hasActiveTimePlan !== undefined
      ? Boolean(quotaData.hasActiveTimePlan)
      : (daysRemaining !== null && daysRemaining >= 0)
    const isExpired = quotaData.isExpired !== undefined
      ? Boolean(quotaData.isExpired)
      : (daysRemaining !== null && daysRemaining < 0)
    const isExpiringSoon = quotaData.isExpiringSoon !== undefined
      ? Boolean(quotaData.isExpiringSoon)
      : (daysRemaining !== null && daysRemaining <= 3 && daysRemaining >= 0)

    const updatedPlan = {
      name: planName,
      printsRemaining,
      totalPrints,
      usedPrints,
      isFreeTier: quotaData.isFreeTier !== undefined ? Boolean(quotaData.isFreeTier) : totalPrints <= 10,
      onboardingRewardClaimed: quotaData.onboardingRewardClaimed,
      planType,
      expiresAt,
      daysRemaining,
      isExpiringSoon,
      isExpired,
      hasActiveTimePlan,
      // what the shop's yearly plan unlocks (Plan A / B / C), from the server; kept when an answer has none
      entitlements: quotaData.entitlements !== undefined ? quotaData.entitlements : (current?.entitlements || null),
      updatedAt: new Date().toISOString()
    }
    localStorage.setItem(`slipzo_active_plan_${key}`, JSON.stringify(updatedPlan))
    if (typeof window !== "undefined") {
      window.dispatchEvent(new CustomEvent("slipzo-quota-update", { detail: { quota: updatedPlan, plan: updatedPlan, userKey: key } }))
      if (printsRemaining <= 10 && printsRemaining > 0 && !hasActiveTimePlan) {
        window.dispatchEvent(new CustomEvent("slipzo-low-prints-reminder", { detail: { quota: updatedPlan, printsRemaining, userKey: key } }))
      }
      if (daysRemaining !== null && (isExpiringSoon || isExpired)) {
        window.dispatchEvent(new CustomEvent("slipzo-plan-expiry-reminder", { detail: { quota: updatedPlan, daysRemaining, expiresAt, isExpiringSoon, isExpired, planName, userKey: key } }))
      }
    }
    return updatedPlan
  } catch (e) {
    console.error("Failed to sync user quota:", e)
  }
}


export const getFreePrintCount = (userKey) => {
  const key = userKey || getCurrentUserKey()
  try {
    const val = localStorage.getItem(`slipzo_free_print_count_${key}`)
    return val ? parseInt(val, 10) || 0 : 0
  } catch {
    return 0
  }
}

export const incrementFreePrintCount = (userKey) => {
  const key = userKey || getCurrentUserKey()
  try {
    const current = getActivePlanDetails(key)
    if (current.isFreeTier) {
      const freeUsed = getFreePrintCount(key)
      const next = freeUsed + 1
      localStorage.setItem(`slipzo_free_print_count_${key}`, String(next))
      if (typeof window !== "undefined") {
        window.dispatchEvent(new CustomEvent("slipzo-quota-update", { detail: { quota: current, userKey: key } }))
      }
      return next
    } else {
      const updatedRemaining = Math.max(0, current.printsRemaining - 1)
      const updatedUsed = (current.usedPrints || 0) + 1
      const updatedPlan = {
        ...current,
        printsRemaining: updatedRemaining,
        usedPrints: updatedUsed
      }
      localStorage.setItem(`slipzo_active_plan_${key}`, JSON.stringify(updatedPlan))
      if (typeof window !== "undefined") {
        window.dispatchEvent(new CustomEvent("slipzo-quota-update", { detail: { quota: updatedPlan, plan: updatedPlan, userKey: key } }))
      }
      return updatedRemaining
    }
  } catch {
    return 1
  }
}

export const getRemainingFreePrints = (userKey) => {
  const plan = getActivePlanDetails(userKey)
  return plan.printsRemaining
}

export const canPrintFree = (userKey) => {
  // pricing switched off (lib/features.js): printing never needs print credits
  if (!PRICING_ENABLED) return true
  return getRemainingFreePrints(userKey) > 0
}

export const getTemplateUsage = (templateId) => {
  const key = `template_usage_${templateId}`
  const data = localStorage.getItem(key)
  if (data) {
    try {
      return JSON.parse(data)
    } catch {
      return { edits: 0, prints: getFreePrintCount() }
    }
  }
  return { edits: 0, prints: getFreePrintCount() }
}

export const incrementTemplateEdit = (templateId) => {
  const usage = getTemplateUsage(templateId)
  usage.edits += 1
  localStorage.setItem(`template_usage_${templateId}`, JSON.stringify(usage))
  return usage
}

export const incrementTemplatePrint = (templateId) => {
  incrementFreePrintCount()
  const usage = getTemplateUsage(templateId)
  usage.prints = getFreePrintCount()
  localStorage.setItem(`template_usage_${templateId}`, JSON.stringify(usage))
  return usage
}

export const canEditTemplate = (templateId) => {
  const usage = getTemplateUsage(templateId)
  return usage.edits < 2
}

export const canPrintTemplate = (templateId) => {
  return canPrintFree()
}

export const getRemainingEdits = (templateId) => {
  const usage = getTemplateUsage(templateId)
  return Math.max(0, 2 - usage.edits)
}

export const getRemainingPrints = (templateId) => {
  return getRemainingFreePrints()
}

export const getTemplateUsageStatus = (templateId) => {
  const usage = getTemplateUsage(templateId)
  return {
    edits: usage.edits,
    prints: getFreePrintCount(),
    remainingEdits: Math.max(0, 2 - usage.edits),
    remainingPrints: getRemainingFreePrints(),
    canEdit: usage.edits < 2,
    canPrint: canPrintFree()
  }
}

export function cleanTextLines(text) {
  if (!text) return []
  return String(text)
    .split(/\r?\n/)
    .map(line => {
      let cleaned = line.trim()
      // Remove leading commas or symbols e.g. ", CHOPDA" -> "CHOPDA"
      cleaned = cleaned.replace(/^[\s,]+/, '')
      // Remove trailing commas
      cleaned = cleaned.replace(/[\s,]+$/, '')
      // Clean spaces before commas: "Shop no:12 , Hated" -> "Shop no:12, Hated"
      cleaned = cleaned.replace(/\s+,/g, ', ')
      // Fix multiple spaces
      cleaned = cleaned.replace(/\s{2,}/g, ' ')
      return cleaned
    })
    .filter(Boolean)
}

export function cleanTextString(text) {
  return cleanTextLines(text).join(', ')
}

// The last line of a bill: the shop's own message (Shop Profile) when it wrote one, else the receipt template's.
// footerIsCustom: the owner's own words are printed exactly as typed, never translated.
export const MAX_RECEIPT_FOOTER = 120
export function receiptFooter(shop, templateFooter, fallback = "Thank you for shopping with us! Please come again.") {
  const own = String(shop?.receipt_footer || "").replace(/\s+/g, " ").trim()
  return own ? { footer: own, footerIsCustom: true } : { footer: templateFooter || fallback, footerIsCustom: false }
}

export function findTemplateMatch(templatesList, targetId) {
  if (!Array.isArray(templatesList) || templatesList.length === 0 || !targetId) return null
  const targetStr = String(targetId).trim().toLowerCase()

  // 1. Direct ID match or templateId match
  let matched = templatesList.find(t =>
    String(t.id || "").toLowerCase() === targetStr ||
    String(t.templateId || "").toLowerCase() === targetStr
  )
  if (matched) return matched

  // 2. Name exact match
  matched = templatesList.find(t => (t.name || "").trim().toLowerCase() === targetStr)
  if (matched) return matched

  // 3. Known aliases / key mappings between builtin template keys & DB template names/IDs/UUIDs
  const aliasGroups = [
    {
      key: "classic",
      aliases: ["classic", "1", "classic receipt", "0442d846-0a89-4d90-800a-48278ec089d7"]
    },
    {
      key: "minimal",
      aliases: ["minimal", "2", "minimal clean bill", "minimal bill", "bcaa2c28-0aeb-468e-8789-d5edfd2eee0c"]
    },
    {
      key: "pro",
      aliases: ["pro", "3", "shop pro", "shop pro (80mm)", "b55d6642-d218-43c3-b8a8-918e87d9712d"]
    },
    {
      key: "eco",
      aliases: ["eco", "4", "eco print", "eco thermal", "cc510d5f-07bf-4ce4-8c50-6ec1995c85f4"]
    },
    {
      key: "modern",
      aliases: ["modern", "5", "modern shop", "modern store", "4638c377-7094-4325-bf15-eb7c6de54ff6"]
    },
    {
      key: "elite",
      aliases: ["elite", "6", "business elite", "elite retail", "ee17a09d-5b86-47bc-b862-2fc6bbcba2b9"]
    }
  ]

  // Direct alias match
  const matchedGroup = aliasGroups.find(g =>
    g.aliases.some(a => a === targetStr || targetStr.includes(a) || a.includes(targetStr))
  )

  if (matchedGroup) {
    matched = templatesList.find(t => {
      const tId = String(t.id || "").toLowerCase()
      const tTplId = String(t.templateId || "").toLowerCase()
      const tName = String(t.name || "").toLowerCase()
      return matchedGroup.aliases.some(a => tId === a || tTplId === a || tName === a || tName.includes(a))
    })
    if (matched) return matched
  }

  // 4. Partial name match
  matched = templatesList.find(t =>
    (t.name || "").toLowerCase().includes(targetStr) ||
    targetStr.includes((t.name || "").toLowerCase())
  )
  if (matched) return matched

  return null
}

// ============ RESTAURANT / HOTEL HELPERS ============
export const isHotelRestaurant = (shopOrCategory) => {
  if (!shopOrCategory) return false
  // dynamic catalog: shop types with table billing (lib/shopTypeRegistry.js); the names below otherwise
  const features = featuresFor(shopOrCategory)
  if (features) return Boolean(features.tables)
  const cat = typeof shopOrCategory === "string"
    ? shopOrCategory
    : (shopOrCategory.business_type || shopOrCategory.category || "")
  const clean = String(cat).trim().toLowerCase()
  return clean === "hotel_food" ||
    clean === "hotel or food restaurant" ||
    clean.includes("hotel") ||
    clean.includes("restaurant")
}

// Khata (customers who pay at the end of the month) is for every kind of shop. With the dynamic catalog the admin can
// switch it off for a shop type (its "khata" feature, lib/shopTypeRegistry.js).
// ---------- Yearly plans (Plan A / B / C): what the shop's plan unlocks ----------
// From the server (GET /subscriptions/my -> quota.entitlements), kept with the plan on this device. null: plans are off,
// or not known yet. `tier: "legacy"`: an account from before the plans, which keeps working as it did.

export const planEntitlements = () => {
  if (!PLANS_ENABLED) return null
  const ent = getActivePlanDetails()?.entitlements
  return ent && typeof ent === "object" ? ent : null
}

/** whether the shop's plan includes a feature (true when plans are off, unknown, or for accounts from before them) */
export const planAllows = (feature) => {
  const ent = planEntitlements()
  if (!ent || ent.tier === "legacy") return true
  if (ent.needs_plan) return false
  if (feature === "downloads") return ent.downloads === "all"
  if (feature === "gst_download") return ent.downloads === "all" || ent.downloads === "gst"
  return Boolean(ent[feature])
}

/**
 * How far back the History page goes, from the shop's yearly plan:
 *   "day"   (Plan A, and accounts from before the plans): today's bills
 *   "month" (Plan B): the plan year, one month at a time (Jul, Aug, Sep...)
 *   "year"  (Plan C): the whole plan year, or one month of it
 * The plan year starts on the day the account was registered. `from` / `to`: the list shown first (Plan B this month,
 * Plan C the whole year). `months`: the months of the plan year so far, oldest first: { key, start, end }.
 */
export const historyWindow = () => {
  const ent = planEntitlements()
  const active = ent && ent.tier !== "legacy" && !ent.needs_plan
  const scope = active && (ent.history === "month" || ent.history === "year") ? ent.history : "day"
  const today = new Date()
  today.setHours(0, 0, 0, 0)
  const plan = active ? { name: ent.plan_name || "", expiresAt: ent.expires_at ? new Date(ent.expires_at) : null } : null
  if (scope === "day") return { scope, from: today, to: null, periodStart: null, periodEnd: null, months: [], plan }

  let periodStart = ent.period_start ? new Date(ent.period_start) : null
  if (!periodStart || Number.isNaN(periodStart.getTime())) {
    periodStart = new Date(today)
    periodStart.setFullYear(periodStart.getFullYear() - 1)
  }
  const periodEnd = ent.period_end ? new Date(ent.period_end) : null
  const months = []
  const m = new Date(periodStart.getFullYear(), periodStart.getMonth(), 1)
  while (m.getTime() <= Date.now()) {
    const next = new Date(m.getFullYear(), m.getMonth() + 1, 1)
    months.push({
      key: `${m.getFullYear()}-${String(m.getMonth() + 1).padStart(2, "0")}`,
      start: new Date(Math.max(m.getTime(), periodStart.getTime())),
      end: next
    })
    m.setMonth(m.getMonth() + 1)
  }
  const current = months[months.length - 1]
  return {
    scope,
    from: scope === "month" && current ? current.start : periodStart,
    to: null,
    periodStart,
    periodEnd,
    months,
    plan
  }
}

export const hasKhataBook = (shopOrCategory) => {
  // Plan A has no khata (yearly plans)
  if (!planAllows("khata")) return false
  const features = featuresFor(shopOrCategory)
  if (features) return Boolean(features.khata)
  return true
}

// Small-business and hotel/restaurant categories call their catalog "Menu";
// clothing/garments and kirana/grocery categories call it "Item".
export const isMenuCategory = (shopOrCategory) => {
  if (!shopOrCategory) return true
  const cat = typeof shopOrCategory === "string"
    ? shopOrCategory
    : (shopOrCategory.business_type || shopOrCategory.category || "")
  const clean = String(cat).trim().toLowerCase()
  if (!clean) return true
  // dynamic catalog: shops that keep stock call their products "Items"
  const features = featuresFor(shopOrCategory)
  if (features) return !features.inventory
  if (
    clean === "clothing_garments" ||
    clean === "kirana_grocery" ||
    clean.includes("cloth") ||
    clean.includes("garment") ||
    clean.includes("kirana") ||
    clean.includes("grocer")
  ) {
    return false
  }
  return true
}

export const getStoredTables = (user) => {
  const userKey = getCurrentUserKey(user)
  try {
    const raw = localStorage.getItem(`slipzo_tables_${userKey}`)
    if (raw) return JSON.parse(raw)
  } catch (e) { }
  return null
}

export const saveStoredTables = (user, tables) => {
  const userKey = getCurrentUserKey(user)
  try {
    localStorage.setItem(`slipzo_tables_${userKey}`, JSON.stringify(tables))
  } catch (e) { }
}

export const clearStoredTables = (user) => {
  const userKey = getCurrentUserKey(user)
  try {
    localStorage.removeItem(`slipzo_tables_${userKey}`)
    localStorage.removeItem("slipzo_tables")
  } catch (e) { }
}

export const createDefaultTables = (count = 10) => {
  const safeCount = Math.max(1, Math.min(Number(count) || 10, 200))
  return Array.from({ length: safeCount }, (_, i) => ({
    id: `table-${i + 1}`,
    table_number: i + 1,
    name: `Table ${i + 1}`,
    status: "AVAILABLE",
    current_items: [],
    total_amount: 0
  }))
}

export const resetStoredTables = (user, count = 10) => {
  const userKey = getCurrentUserKey(user)
  const defaultTables = createDefaultTables(count)
  try {
    localStorage.setItem(`slipzo_tables_${userKey}`, JSON.stringify(defaultTables))
  } catch (e) { }
  return defaultTables
}

export const isTableMatch = (t, identifier) => {
  if (!t || identifier === undefined || identifier === null) return false
  if (String(t.id) === String(identifier)) return true
  if (String(t.table_number) === String(identifier)) return true

  const extractNum = (val) => {
    if (val === undefined || val === null) return null
    if (!isNaN(Number(val))) return Number(val)
    const m = String(val).trim().match(/^table[-_\s]?(\d+)$/i)
    return m ? Number(m[1]) : null
  }

  const idNum = extractNum(identifier)
  const tNum = extractNum(t.table_number)
  if (idNum !== null && tNum !== null && idNum === tNum) return true

  const tIdNum = extractNum(t.id)
  if (idNum !== null && tIdNum !== null && idNum === tIdNum) return true

  return false
}

export const resetSingleStoredTable = (user, tableIdentifier) => {
  if (!tableIdentifier) return []
  const stored = getStoredTables(user)
  if (!Array.isArray(stored)) return []
  const updated = stored.map((t) => {
    if (isTableMatch(t, tableIdentifier)) {
      return {
        ...t,
        status: "AVAILABLE",
        current_items: [],
        total_amount: 0,
        editing_bill_id: null,
        editing_bill_number: null
      }
    }
    return t
  })
  saveStoredTables(user, updated)
  return updated
}

export const getTableDisplayName = (tableOrName, t, formatNum) => {
  if (!tableOrName && tableOrName !== 0) return ""

  let rawName = ""
  if (typeof tableOrName === "object" && tableOrName !== null) {
    rawName = tableOrName.name || (tableOrName.table_number !== undefined && tableOrName.table_number !== null ? `Table ${tableOrName.table_number}` : "")
  } else {
    rawName = String(tableOrName).trim()
    if (!isNaN(Number(rawName)) && Number(rawName) > 0) {
      rawName = `Table ${rawName}`
    }
  }

  if (!rawName) return ""

  const tablePrefix = typeof t === "function" ? t("tables.table", "Table") : "Table"

  // Check if it matches "Table <number>", "table <number>", "टेबल <number>", "table-<number>", etc.
  const match = rawName.match(/^(?:table|टेबल)[-_\s]*(\d+)$/i)
  if (match) {
    const num = match[1]
    const formattedNum = typeof formatNum === "function" ? formatNum(num) : num
    return `${tablePrefix} ${formattedNum}`
  }

  // If table is an object with table_number
  if (typeof tableOrName === "object" && tableOrName !== null && tableOrName.table_number !== undefined && tableOrName.table_number !== null) {
    const formattedNum = typeof formatNum === "function" ? formatNum(tableOrName.table_number) : tableOrName.table_number
    return `${tablePrefix} ${formattedNum}`
  }

  // If it starts with "Table " or "table " with a suffix
  const prefixMatch = rawName.match(/^table[-_\s]+(.+)$/i)
  if (prefixMatch) {
    const suffix = prefixMatch[1]
    const formattedSuffix = /^\d+$/.test(suffix) && typeof formatNum === "function" ? formatNum(suffix) : suffix
    return `${tablePrefix} ${formattedSuffix}`
  }

  return rawName
}

// Locale for dates and times, following the language the app is showing
export const getDateLocale = () => {
  const lang = getAppLanguage().slice(0, 2)
  return lang === "hi" ? "hi-IN" : lang === "mr" ? "mr-IN" : "en-IN"
}

// ---------------- Inventory (kirana / grocery and cloth shops keep stock) ----------------
export const isInventoryShop = (shopOrType) => {
  // stock management is part of Plan B and Plan C (yearly plans)
  if (!planAllows("inventory")) return false
  const features = featuresFor(shopOrType)
  if (features) return Boolean(features.inventory)
  const raw = typeof shopOrType === "string"
    ? shopOrType
    : (shopOrType && (shopOrType.business_type || shopOrType.category)) || ""
  const t = String(raw).toLowerCase()
  return t.includes("kirana") || t.includes("grocery") || t.includes("cloth") || t.includes("garment")
}

const truthy = (v) => v === true || v === 1 || v === "1" || v === "t" || v === "true"

// Stock state of one menu item: { tracked, qty, alert, level: "none" | "ok" | "low" | "out" }
export const stockInfo = (item) => {
  const tracked = Boolean(item) && truthy(item.track_stock) && item.stock_qty !== null && item.stock_qty !== undefined
  const qty = tracked ? Number(item.stock_qty) || 0 : null
  const alert = item && item.low_stock_alert !== null && item.low_stock_alert !== undefined && item.low_stock_alert !== ""
    ? Number(item.low_stock_alert) || 0
    : 5
  let level = "none"
  if (tracked) level = qty <= 0 ? "out" : qty <= alert ? "low" : "ok"
  return { tracked, qty, alert, level }
}

// 12 -> "12", 2.5 -> "2.5", 0.125 -> "0.125" (loose items keep 3 decimals: 125 ml = 0.125 L)
export const formatQty = (n) => {
  const v = Number(n) || 0
  return Number.isInteger(v) ? String(v) : String(Math.round(v * 1000) / 1000)
}
