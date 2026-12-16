// Hotels bill rooms the way restaurants bill tables (the same table system). For a hotel shop, the app's table words
// read as room words: "Tables" -> "Rooms", "Table 3" -> "Room 3" (English), "टेबल" -> "रूम" (Hindi, Marathi).
// The original texts are kept, so switching to a shop of another type puts them back.
import i18n from "../i18n/i18n"

// the in-app parts that talk about tables (the public website keeps its own texts)
const PATHS = ["nav.tables", "home", "multi", "tables", "todayStats", "search.table", "staffShop.tables", "common.resetTable"]
const LANGS = ["en", "hi", "mr"]
const HOTEL_CODES = new Set(["hotel"])

const toRooms = (text) => String(text)
  .replace(/\bTables\b/g, "Rooms").replace(/\btables\b/g, "rooms")
  .replace(/\bTable\b/g, "Room").replace(/\btable\b/g, "room")
  .replace(/टेबलों/g, "रूम").replace(/टेबल्स/g, "रूम").replace(/टेबल/g, "रूम")
  .replace(/restaurant/gi, (m) => (m[0] === "R" ? "Hotel" : "hotel"))

const get = (obj, path) => path.split(".").reduce((o, k) => (o && typeof o === "object" ? o[k] : undefined), obj)
const flatten = (value, path, out) => {
  if (typeof value === "string") out.push([path, value])
  else if (value && typeof value === "object") for (const [k, v] of Object.entries(value)) flatten(v, `${path}.${k}`, out)
  return out
}

let originals = null // { lang: [[path, text]] }
let current = false

/** true while the app shows room words (a hotel shop): its bills say "Room 3", not "Table 3" */
export const isRoomMode = () => current

/** the number (or own name) of the table or room on a bill: "Table 3", "table-3", "टेबल 3", "Room 3" -> "3" */
export const seatNumber = (raw) => String(raw ?? "").trim().replace(/^(?:table|room|टेबल|रूम)[-_\s]*/i, "")

/** "Room: 3" in a hotel, "Table: 3" elsewhere; "" when the bill has none */
export const seatLine = (raw) => {
  const num = seatNumber(raw)
  return num ? `${current ? "Room" : "Table"}: ${num}` : ""
}

export const isRoomShop = (shop) => HOTEL_CODES.has(String(shop?.business_type || "").trim().toLowerCase())

/** room words for a hotel shop, table words otherwise; re-renders the app only when it changes */
export function applyRoomLabels(useRooms) {
  const want = Boolean(useRooms)
  if (want === current) return
  if (!originals) {
    originals = {}
    for (const lng of LANGS) {
      const bundle = i18n.getResourceBundle(lng, "translation") || {}
      originals[lng] = PATHS.flatMap((p) => flatten(get(bundle, p), p, []))
    }
  }
  for (const lng of LANGS) {
    for (const [path, text] of originals[lng]) {
      i18n.addResource(lng, "translation", path, want ? toRooms(text) : text)
    }
  }
  current = want
  i18n.changeLanguage(i18n.language) // the screens pick the new words up
}
