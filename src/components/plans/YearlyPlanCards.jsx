import { useEffect, useState } from "react"
import { useTranslation } from "react-i18next"
import { Check, Crown, Zap, Layers, ArrowRight, Store, Lock } from "lucide-react"
import { ButtonLoader, Spinner } from "../common/Skeleton"
import { startPrintPurchase } from "../../lib/buyPrints"
import { call, getCachedData, getActivePlanDetails, formatNumberByLang } from "../../lib/utils"
import { shopTypeFor } from "../../lib/shopTypeRegistry"
import "../../styles/YearlyPlans.css"

// The three yearly plans (Plan A / B / C, set up in the API by `npm run plans:migrate`): what each includes, its price,
// and who may buy it. Plan A is only for token-based shops; for any other shop its card says so and cannot be bought
// (the API refuses it too). Used by the "choose a plan" step after sign-up and by the Pricing page.

const asList = (v) => {
  if (Array.isArray(v)) return v
  try { const x = JSON.parse(v || "[]"); return Array.isArray(x) ? x : [] } catch (_) { return [] }
}

// main category of the shop (token_based, inventory, pos, ...): from its shop type, else by its old business type
const OLD_TYPES = {
  small_business: "token_based", cafe: "token_based", tea: "token_based",
  kirana_grocery: "inventory", kirana: "inventory", grocery: "inventory", clothing_garments: "inventory", clothing: "inventory", garments: "inventory",
  hotel_food: "pos", hotel: "pos", restaurant: "pos"
}
export const shopCategoryOf = (shop) => {
  const st = shop ? shopTypeFor(shop) : null
  if (st?.category) return typeof st.category === "string" ? st.category : st.category.code
  return OLD_TYPES[String(shop?.business_type || "").trim().toLowerCase()] || null
}

const ICONS = { plan_a: Layers, plan_b: Zap, plan_c: Crown }
const fmt = (n) => formatNumberByLang(Number(n).toLocaleString("en-IN"))

export function YearlyPlanCards({ user, shop: shopProp, onPurchased, onNeedAuth, disabled = false }) {
  const { t, i18n } = useTranslation()
  const locale = i18n.language === "hi" ? "hi-IN" : i18n.language === "mr" ? "mr-IN" : "en-IN"
  const [plans, setPlans] = useState(null)
  const [error, setError] = useState("")
  const [buying, setBuying] = useState(null)
  const [shop, setShop] = useState(() => shopProp || getCachedData("/shop") || null)
  const current = getActivePlanDetails()?.entitlements || null
  // every plan the account holds now (several can run together), each with its own end date
  const held = current && !current.needs_plan
    ? (Array.isArray(current.active_plans) && current.active_plans.length ? current.active_plans : [{ tier: current.tier, expires_at: current.expires_at }])
    : []

  useEffect(() => {
    let alive = true
    call("/subscriptions/plans", { noCache: true })
      .then((res) => {
        if (!alive) return
        const list = (Array.isArray(res?.plans) ? res.plans : []).filter((p) => p.tier)
        setPlans(list)
        if (!list.length) setError(t("plans.loadFailed", "Plans could not be loaded. Please try again in a moment."))
      })
      .catch(() => { if (alive) { setPlans([]); setError(t("plans.loadFailed", "Plans could not be loaded. Please try again in a moment.")) } })
    // the shop's type decides whether Plan A can be bought
    if (user && !shop?.business_type) call("/shop").then((s) => { if (alive && s) setShop(s) }).catch(() => {})
    return () => { alive = false }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])
  useEffect(() => { if (shopProp) setShop(shopProp) }, [shopProp])

  const category = shopCategoryOf(shop)

  const buy = async (plan) => {
    if (buying || disabled) return
    if (!user) { onNeedAuth?.(); return } // signed out (Pricing page): sign in first
    setBuying(plan.id)
    try {
      await startPrintPurchase({
        planId: plan.id,
        planName: plan.name,
        validity: t("plans.oneYear", "1 year"),
        amountInRupees: Number(plan.price) || 0,
        printCount: 0,
        user,
        onActivated: (updated) => { if (updated) onPurchased?.(updated) },
        onDone: () => onPurchased?.(plan)
      })
    } finally {
      setBuying(null)
    }
  }

  if (!plans) return <div className="yp-loading"><Spinner size={30} /></div>
  if (!plans.length) return <div className="yp-error">{error}</div>

  return (
    <div className="yp-grid">
      {plans.map((plan) => {
        const Icon = ICONS[plan.tier] || Layers
        const allowed = asList(plan.allowed_categories)
        const forShops = asList(plan.allowed_shop_types)
        const notForShop = Boolean(user) && allowed.length > 0 && Boolean(category) && !allowed.includes(category)
        const heldPlan = held.find((h) => h.tier === plan.tier)
        const isCurrent = Boolean(heldPlan)
        const heldUntil = heldPlan?.expires_at ? new Date(heldPlan.expires_at).toLocaleDateString(locale, { day: "numeric", month: "short", year: "numeric" }) : ""
        // only what the plan includes (a "No ..." line, e.g. "No khata", is left off the card)
        const features = asList(plan.features).filter((f) => !/^no\s/i.test(String(f).trim()))
        return (
          <article key={plan.id} className={`yp-card ${plan.is_popular ? "popular" : ""} ${notForShop ? "not-for-shop" : ""} ${isCurrent ? "current" : ""}`} data-testid={`yearly-plan-${plan.id}`}>
            <div className="yp-badges">
              {plan.is_popular && <span className="yp-badge popular"><Crown size={12} /> {t("plans.popular", "Most popular")}</span>}
              {isCurrent && <span className="yp-badge current"><Check size={12} strokeWidth={3} /> {heldUntil ? t("plans.currentUntil", "Your plan · until {{date}}", { date: heldUntil }) : t("plans.current", "Your plan")}</span>}
            </div>
            <div className="yp-head">
              <span className="yp-icon"><Icon size={20} /></span>
              <div className="yp-title-wrap">
                <h2>{plan.name}</h2>
                <p className="yp-desc">{plan.description}</p>
              </div>
            </div>
            <div className="yp-price">
              <strong>₹{fmt(plan.price)}</strong>
              <span>/ {t("plans.year", "year")}</span>
            </div>
            <ul>
              {features.map((f) => {
                const no = /^no\s/i.test(f)
                return (
                  <li key={f} className={no ? "no" : ""}>
                    <span className="yp-check">{no ? <Lock size={11} /> : <Check size={12} strokeWidth={3} />}</span>
                    <span>{f}</span>
                  </li>
                )
              })}
            </ul>
            {forShops.length > 0 && (
              <div className="yp-for">
                <Store size={14} />
                <span>
                  <b>{t("plans.onlyFor", "Only for")}:</b> {forShops.join(", ")}
                </span>
              </div>
            )}
            <button
              type="button"
              className="yp-buy"
              data-testid={`yearly-plan-buy-${plan.id}`}
              onClick={() => buy(plan)}
              disabled={Boolean(buying) || disabled || notForShop}
              title={notForShop ? t("plans.notForShop", "This plan is only for token-based shops") : undefined}
            >
              {buying === plan.id
                ? <ButtonLoader text={t("plans.opening", "Opening payment...")} />
                : notForShop
                  ? <><Lock size={14} /> {t("plans.notForYourShop", "Not for your shop type")}</>
                  : <>{isCurrent ? t("plans.renew", "Renew {{name}}", { name: plan.name }) : t("plans.choose", "Choose {{name}}", { name: plan.name })} <ArrowRight size={15} /></>}
            </button>
          </article>
        )
      })}
    </div>
  )
}

export default YearlyPlanCards
