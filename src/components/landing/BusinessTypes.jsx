import { useTranslation } from "react-i18next"
import { Ticket, Boxes, MonitorCheck } from "lucide-react"
import { useShopTypes } from "../../lib/shopTypes"
import { localName } from "../../lib/shopTypeRegistry"

// Landing page: every business type BillQT is set up for, in three columns by how they bill. The list is the one
// offered at sign-up (GET /api/shop-types, so a type the admin adds shows here too); until it arrives, or when the
// API is off, the built-in list below (the same types) is shown.

const COLUMNS = [
  { id: "token", icon: Ticket, key: "landing.typesToken", title: "Token billing", subKey: "landing.typesTokenSub", sub: "Quick counter bills with a token number." },
  { id: "stock", icon: Boxes, key: "landing.typesStock", title: "Stock & inventory", subKey: "landing.typesStockSub", sub: "Barcodes, stock alerts and GST bills." },
  { id: "pos", icon: MonitorCheck, key: "landing.typesPos", title: "Tables & rooms", subKey: "landing.typesPosSub", sub: "Running bills for tables and hotel rooms." },
]

// business category -> column (shops that keep stock, Krushi Kendra included, go under stock)
const columnOf = (category) => (category === "token_based" ? "token" : category === "pos" ? "pos" : "stock")

const ICONS = { krushi_kendra: "🌱" }
// names for a type the admin has not translated yet
const NAMES = { krushi_kendra: { hi: "कृषि केंद्र", mr: "कृषी केंद्र" } }

const BUILT_IN = [
  ["token_based", "small_business", "☕", "Cafe, Tea & Snacks"], ["token_based", "chai_shop", "🍵", "Tea Stall"],
  ["token_based", "juice_center", "🧃", "Juice Center"], ["token_based", "chinese_center", "🥡", "Chinese Center"],
  ["token_based", "misal_center", "🍲", "Misal Center"], ["token_based", "snack_shop", "🍿", "Snack Shop"],
  ["token_based", "dosa_shop", "🥞", "Dosa Shop"], ["token_based", "cafe", "☕", "Cafe"], ["token_based", "biryani_shop", "🍛", "Biryani Shop"],
  ["inventory", "kirana_grocery", "🛒", "Kirana"], ["inventory", "grocery", "🥫", "Grocery"], ["inventory", "clothing_garments", "👗", "Cloth & Garments"],
  ["inventory", "shoes_shop", "👟", "Shoes Shop"], ["inventory", "book_stall", "📚", "Book Stall"], ["inventory", "perfume_shop", "🌸", "Perfume Shop"],
  ["fertilizer_shop", "krushi_kendra", "🌱", "Krushi Kendra"],
  ["pos", "hotel_food", "🍽️", "Restaurant"], ["pos", "hotel", "🏨", "Hotel (rooms)"],
].map(([category, code, icon, name]) => ({ category, code, icon, name }))

export function BusinessTypes() {
  const { t, i18n } = useTranslation()
  const { enabled, list } = useShopTypes()
  const lang = (i18n.language || "en").slice(0, 2)

  const live = enabled && Array.isArray(list)
    ? list
      .filter((x) => x.show_at_signup !== false && x.is_active !== false && !x.deleted)
      .sort((a, b) => (a.category_sort_order || 0) - (b.category_sort_order || 0) || (a.sort_order || 0) - (b.sort_order || 0))
      .map((x) => ({ category: x.category || "", code: x.code, icon: x.icon || ICONS[x.code] || "🏪",
        name: (lang !== "en" && !(x.name_i18n && x.name_i18n[lang]) && NAMES[x.code]?.[lang]) || localName(x, lang) || x.name }))
    : []
  const types = live.length >= 3 ? live : BUILT_IN

  return (
    <div className="lp-types" data-reveal>
      <div className="lp-types-head">
        <h3>{t("landing.typesHeading", "Ready for {{count}} kinds of business", { count: types.length })}</h3>
        <p>{t("landing.typesSub", "Pick yours at sign-up and start with a ready-made menu of real products and photos.")}</p>
      </div>
      <div className="lp-types-grid">
        {COLUMNS.map(({ id, icon: Icon, key, title, subKey, sub }) => {
          // the inventory shops first, then other stock-keeping shops (Krushi Kendra)
          const mine = types.filter((x) => columnOf(x.category) === id)
            .sort((a, b) => (a.category === "inventory" ? 0 : 1) - (b.category === "inventory" ? 0 : 1))
          if (!mine.length) return null
          return (
            <section key={id} className="lp-types-col">
              <header>
                <span className="lp-types-icon"><Icon size={18} /></span>
                <div>
                  <h4>{t(key, title)}</h4>
                  <p>{t(subKey, sub)}</p>
                </div>
              </header>
              <ul>
                {mine.map((x) => (
                  <li key={x.code}><span aria-hidden="true">{x.icon}</span>{x.name}</li>
                ))}
              </ul>
            </section>
          )
        })}
      </div>
    </div>
  )
}
