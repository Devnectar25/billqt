// Shop types and their features, as the API's dynamic catalog describes them (Slipzo_api docs/multi-business-architecture.md).
// Filled from GET /api/shop-types and from the shop itself (GET /api/shop answers with shop.shop_type). Kept on the device so
// the app knows a shop's features offline too.
//
// While the API's dynamic catalog is off this stays empty, and every helper falls back to today's checks by type name
// (lib/utils.js isInventoryShop, hasKhataBook, ...). No imports from utils here: utils imports this file.

const KEY = "slipzo_shop_types"

const read = () => {
  try {
    const raw = JSON.parse(localStorage.getItem(KEY) || "null")
    if (raw && Array.isArray(raw.list)) return raw
  } catch (_) { }
  return { enabled: false, list: [], at: 0 }
}

let state = typeof window === "undefined" ? { enabled: false, list: [], at: 0 } : read()
const listeners = new Set()

const save = () => {
  try { localStorage.setItem(KEY, JSON.stringify(state)) } catch (_) { }
  listeners.forEach((fn) => { try { fn(state) } catch (_) { } })
}

export const shopTypesState = () => state

export const subscribeShopTypes = (fn) => {
  listeners.add(fn)
  return () => listeners.delete(fn)
}

/** the API's full list (enabled: whether the dynamic catalog is on) */
export function setShopTypes(enabled, list) {
  state = { enabled: Boolean(enabled), list: enabled && Array.isArray(list) ? list : [], at: Date.now(), groups: enabled ? state.groups || {} : {} }
  save()
}

/** a shop answer from the API: keeps its type (it may be one not offered at sign-up any more) */
export function rememberShopType(shop) {
  const st = shop && shop.shop_type
  if (!st || !st.code) return
  const others = state.list.filter((x) => x.code !== st.code)
  const same = state.list.find((x) => x.code === st.code)
  if (same && JSON.stringify(same.features) === JSON.stringify(st.features) && same.name === st.name) return
  state = { ...state, enabled: true, list: [...others, { ...same, ...st }] }
  save()
}

// the old names shops were saved with (the API accepts the same). A shop type whose code is exactly the name wins:
// "hotel" and "grocery" are shop types of their own now.
const ALIASES = { kirana: "kirana_grocery", grocery: "kirana_grocery", clothing: "clothing_garments", garments: "clothing_garments", hotel: "hotel_food", restaurant: "hotel_food" }
const codeOf = (shopOrType) => {
  const raw = typeof shopOrType === "string" ? shopOrType : (shopOrType && (shopOrType.business_type || shopOrType.category)) || ""
  const c = String(raw).trim().toLowerCase()
  if (state.enabled && state.list.some((x) => x.code === c)) return c
  return ALIASES[c] || c
}

/** the shop type of a shop (object) or a business_type code (string); null when unknown or the catalog is off */
export function shopTypeFor(shopOrType) {
  if (shopOrType && typeof shopOrType === "object" && shopOrType.shop_type && shopOrType.shop_type.features) return shopOrType.shop_type
  if (!state.enabled) return null
  const code = codeOf(shopOrType)
  return (code && state.list.find((x) => x.code === code)) || null
}

/** { inventory, tables, khata, token } or null (then the caller uses its name-based check) */
export const featuresFor = (shopOrType) => shopTypeFor(shopOrType)?.features || null

/** the menu groups of a shop type, as the admin set them (GET /api/shop-types/:code/groups), or null */
export const groupsOf = (shopOrType) => {
  if (!state.enabled) return null
  const st = shopTypeFor(shopOrType)
  const code = st ? st.code : codeOf(shopOrType)
  const list = state.groups && state.groups[code]
  return Array.isArray(list) && list.length ? list : null
}

export function setGroups(code, list) {
  state = { ...state, groups: { ...(state.groups || {}), [code]: Array.isArray(list) ? list : [] } }
  save()
}

/** the business_type code of a shop or string, aliases resolved */
export const shopTypeCode = (shopOrType) => codeOf(shopOrType)

/** a name in the app's language, from { name, name_i18n } */
export const localName = (obj, lang, field = "name") => {
  if (!obj) return ""
  const l = String(lang || "en").slice(0, 2)
  const i18n = obj[`${field}_i18n`] || {}
  return (l !== "en" && i18n[l]) || obj[field] || ""
}
