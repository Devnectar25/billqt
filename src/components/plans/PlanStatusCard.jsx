import { useEffect, useState } from "react"
import { useTranslation } from "react-i18next"
import { Crown, CalendarDays, Clock, Check, Lock, ArrowRight } from "lucide-react"
import { getActivePlanDetails, formatNumberByLang } from "../../lib/utils"
import { PLANS_ENABLED } from "../../lib/features"
import "../../styles/YearlyPlans.css"

// The shop's yearly plan (Plan A / B / C): its name, the day it ends, days left and what it includes. Shown at the top of
// Shop profile and of the Pricing page. Nothing for accounts from before the plans, or while the plans are switched off.

const fmtDate = (d, locale) => d.toLocaleDateString(locale, { day: "numeric", month: "short", year: "numeric" })

export function PlanStatusCard({ onRenew, showButton = true }) {
  const { t, i18n } = useTranslation()
  const locale = i18n.language === "hi" ? "hi-IN" : i18n.language === "mr" ? "mr-IN" : "en-IN"
  const [ent, setEnt] = useState(() => getActivePlanDetails()?.entitlements || null)

  useEffect(() => {
    const onQuota = (e) => {
      const next = e?.detail?.quota?.entitlements
      if (next) setEnt(next)
    }
    window.addEventListener("slipzo-quota-update", onQuota)
    return () => window.removeEventListener("slipzo-quota-update", onQuota)
  }, [])

  if (!PLANS_ENABLED || !ent || ent.tier === "legacy" || !ent.expires_at) return null

  const ends = new Date(ent.expires_at)
  const days = Math.ceil((ends.getTime() - Date.now()) / 86400000)
  const ended = Boolean(ent.needs_plan) || days < 0
  const warn = ended || days <= 7
  const yearStart = ent.period_start ? new Date(ent.period_start) : null
  // the other plans this account holds at the same time (the card shows the best one; access is their sum)
  const others = (Array.isArray(ent.active_plans) ? ent.active_plans : []).filter((p) => p.tier !== ent.tier && p.expires_at)

  const history = ent.history === "year"
    ? t("planCard.historyYear", "Bill history for the whole plan year")
    : ent.history === "month"
      ? t("planCard.historyMonth", "Bill history month by month")
      : t("planCard.historyDay", "Today's bill history")
  const features = [
    [true, history],
    [ent.analytics !== "day", ent.analytics_ranges ? t("planCard.analyticsRanges", "Analysis for 1, 3, 6 months and the full year") : t("planCard.analyticsMonth", "Monthly analysis")],
    [ent.inventory, t("planCard.stock", "Stock management")],
    [ent.khata, ent.khata_year ? t("planCard.khataYear", "Khata for the whole year") : t("planCard.khata", "Khata (this month and last month)")],
    [ent.gst_report, ent.gst_year ? t("planCard.gstYear", "GST report for the whole year") : t("planCard.gst", "GST report for last month")],
    [ent.multi_branch, t("planCard.branches", "Branches")]
  ]

  return (
    <section className={`plan-status ${warn ? "warn" : ""}`} aria-label={t("planCard.aria", "Your plan")}>
      <div className="plan-status-main">
        <span className="plan-status-icon"><Crown size={20} /></span>
        <div className="plan-status-text">
          <span className="plan-status-label">{t("planCard.yourPlan", "Your plan")}</span>
          <strong>{ent.plan_name || ""}</strong>
          <span className="plan-status-dates">
            <CalendarDays size={13} />
            {ended
              ? t("planCard.endedOn", "Ended on {{date}}", { date: fmtDate(ends, locale) })
              : t("planCard.validUntil", "Valid until {{date}}", { date: fmtDate(ends, locale) })}
            {yearStart && !ended && <> · {t("planCard.yearFrom", "plan year from {{date}}", { date: fmtDate(yearStart, locale) })}</>}
          </span>
          {!ended && others.length > 0 && (
            <span className="plan-status-dates">
              {t("planCard.alsoActive", "Also active")}: {others.map((p) => `${p.plan_name || p.tier} (${t("planCard.until", "until {{date}}", { date: fmtDate(new Date(p.expires_at), locale) })})`).join(", ")}
            </span>
          )}
        </div>
        <div className="plan-status-days">
          <Clock size={14} />
          <b>{ended ? t("planCard.ended", "Ended") : formatNumberByLang(String(days), i18n.language)}</b>
          {!ended && <span>{t("planCard.daysLeft", "days left")}</span>}
        </div>
        {showButton && onRenew && (
          <button type="button" className="plan-status-btn" onClick={onRenew}>
            {ended || days <= 30 ? t("planCard.renew", "Renew") : t("planCard.change", "Upgrade / renew")} <ArrowRight size={14} />
          </button>
        )}
      </div>
      <ul className="plan-status-features">
        {features.map(([on, text]) => (
          <li key={text} className={on ? "" : "off"}>{on ? <Check size={13} strokeWidth={3} /> : <Lock size={12} />} {text}</li>
        ))}
      </ul>
    </section>
  )
}

export default PlanStatusCard
