// Pictures for products that have none, in the BillQT blues (public/default-*.svg and public/item-art/*.svg).
// The item's own name and category pick a fitting drawing (a perfume bottle, a shoe, a book, a juice glass...); when
// they say nothing, the shop's type decides: a covered dish for food shops, a box for everything else.
const BASE = import.meta.env.BASE_URL || "/"
export const DEFAULT_FOOD_IMAGE = `${BASE}default-food.svg`
export const DEFAULT_ITEM_IMAGE = `${BASE}default-item.svg`
const art = (name) => `${BASE}item-art/${name}.svg`

// first match wins; tested on "name category" in lower case
const KINDS = [
  [/\battar|ittar|agarbatti|dhoop|bakhoor/, "attar"],
  [/perfume|parfum|deodorant|\bdeo\b|roll-on|body mist|car perfume|room freshener|fragrance/, "perfume"],
  [/shoe|sneaker|loafer|sandal|chappal|slipper|flip flop|jutti|bellies|heels|footwear|socks/, "shoe"],
  [/\bbook|notebook|register|diary|dictionary|guide|a4 paper|drawing book/, "book"],
  [/\bpens?\b|pencil|eraser|sharpener|geometry|scale|crayon|marker|highlighter|glue|stapler|clipboard|stationery/, "stationery"],
  [/\broom\b|extra bed|suite/, "room"],
  [/laundry|ironing|pickup|check-in|check-out|checkout|services?\b/, "service"],
  [/juice|shake|lassi|sharbat|soda|panna|falooda|mojito|thandai|jaljeera|nimbu|smoothie|mineral water|rose milk|badam milk|cold coffee/, "drink"],
  [/\bchai\b|\btea\b|coffee|kahwa|latte|cappuccino|espresso|mocha|americano|hot chocolate|kesar milk/, "cup"],
  [/\batta\b|flour|maida|besan|sooji|\brice\b \(|basmati|\bdal\b \(|dal \(|pulses|chana \(|rajma \(|\boil\b \(|ghee|\bsalt\b|sugar|jaggery|masala \(|powder|jeera \(|seeds|poha \(|tea powder|grocery|staples/, "grocery"]
]

const FOOD_SHOP = /hotel|restaurant|food|cafe|tea|chai|snack|token|small_business|bakery|juice|sweet|dhaba|canteen|tiffin|chinese|misal|dosa/i
const GOODS_SHOP = /kirana|grocery|cloth|garment|inventory|hardware|electronic|stationery|shoe|book|perfume|fertili|krushi/i
const FOOD_WORDS = /food|snack|starter|main course|bread|roti|rice|biryani|dessert|sweet|beverage|chai|tea|coffee|juice|soup|noodle|pasta|pizza|salad|breakfast|thali|curry|dal|paneer/i

/** the default picture for an item: from its name / category, else from the shop's type, else from the category */
export function defaultImageFor({ name = "", businessType = "", category = "" } = {}) {
  const text = `${name} ${category}`.toLowerCase()
  for (const [re, file] of KINDS) if (re.test(text)) return art(file)
  if (GOODS_SHOP.test(String(businessType))) return DEFAULT_ITEM_IMAGE
  if (FOOD_SHOP.test(String(businessType))) return DEFAULT_FOOD_IMAGE
  return FOOD_WORDS.test(String(category)) ? DEFAULT_FOOD_IMAGE : DEFAULT_ITEM_IMAGE
}

/* How a product photo sits in its picture box. A pack shot (a product on a plain white background, e.g. a rice bag)
   shows whole, so its label is not cut; any other photo (a scene, a plate of food, shoes on a floor) fills the box.
   Told apart by the photo's edge: mostly white or see-through means a pack shot. A photo whose host does not let the
   page read its pixels fills the box. Results are kept per address, so each photo is looked at once. */
const photoFitCache = new Map()

function edgeIsPlain(img) {
  const n = 24
  const c = document.createElement("canvas")
  c.width = n; c.height = n
  const ctx = c.getContext("2d", { willReadFrequently: true })
  ctx.drawImage(img, 0, 0, n, n)
  const d = ctx.getImageData(0, 0, n, n).data
  const plainAt = (x, y) => {
    const i = (y * n + x) * 4
    return d[i + 3] < 40 || (d[i] > 232 && d[i + 1] > 232 && d[i + 2] > 232)
  }
  // share of plain pixels along one edge (two pixels deep)
  const side = (pick) => {
    let plain = 0
    for (let k = 0; k < n; k++) for (let depth = 0; depth < 2; depth++) if (plainAt(...pick(k, depth))) plain += 1
    return plain / (n * 2)
  }
  const left = side((k, t) => [t, k]), right = side((k, t) => [n - 1 - t, k])
  const top = side((k, t) => [k, t]), bottom = side((k, t) => [k, n - 1 - t])
  // a pack shot: the product may touch two opposite edges (a tall bag touches top and bottom), the other two are plain
  return (left >= 0.8 && right >= 0.8) || (top >= 0.8 && bottom >= 0.8)
}

function readFit(src) {
  if (photoFitCache.has(src)) return photoFitCache.get(src)
  const job = new Promise((resolve) => {
    const probe = new Image()
    probe.crossOrigin = "anonymous"
    probe.onload = () => {
      try { resolve(edgeIsPlain(probe) ? "whole" : "cover") } catch (_) { resolve("cover") }
    }
    probe.onerror = () => resolve("cover")
    probe.src = src
  })
  photoFitCache.set(src, job)
  return job
}

/** onLoad for a product photo: adds .photo-whole (pack shot, shown whole) or .photo-cover (fills the box). */
export function fitProductPhoto(e) {
  const img = e?.currentTarget || e?.target
  const src = img?.currentSrc || img?.src
  if (!img || !src) return
  readFit(src).then((fit) => {
    if ((img.currentSrc || img.src) !== src) return // the box shows another product by now
    img.classList.toggle("photo-whole", fit === "whole")
    img.classList.toggle("photo-cover", fit === "cover")
  })
}
