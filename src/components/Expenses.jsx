import { useCallback, useEffect, useMemo, useState } from "react"
import { useTranslation } from "react-i18next"
import Swal from "sweetalert2"
import { Receipt, Plus, Pencil, Trash2, RefreshCw, X, TrendingUp, TrendingDown, CalendarDays, BarChart3, Lock, Search } from "lucide-react"
import { call, money, formatNumberByLang } from "../lib/utils"
import { lockPageScroll } from "../lib/scrollLock"
import "../styles/Expenses.css"

// The shop's other expenses (api /expenses): rent, electricity, transport... Month: every expense, the total, the change
// from last month, by category and by day. Year (April to March): every month, by category, and sales against expenses.
// Every shop, the owner only; a Plan C branch keeps its own. The checks here are the same as the API's.

const CATEGORY_RE = /^[\p{L}\p{N}][\p{L}\p{N}\p{M} .,&'()\-/]*$/u
const MODE_LABELS = { cash: "Cash", upi: "UPI", card: "Card", bank: "Bank transfer", cheque: "Cheque" }
const NEW_CATEGORY = "__new__"
const isRealDate = (d) => {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(d || "")) return false
  const [y, m, day] = d.split("-").map(Number)
  const x = new Date(Date.UTC(y, m - 1, day))
  return x.getUTCFullYear() === y && x.getUTCMonth() === m - 1 && x.getUTCDate() === day
}

export function Expenses({ user }) {
  const { t, i18n } = useTranslation()
  const locale = i18n.language === "hi" ? "hi-IN" : i18n.language === "mr" ? "mr-IN" : "en-IN"
  const formatNum = (v) => formatNumberByLang(v, i18n.language)
  const allowed = Boolean(user) && !user?.staff_of

  const [view, setView] = useState("month") // "month" | "year"
  const [month, setMonth] = useState(null)
  const [fy, setFy] = useState(null)
  const [data, setData] = useState(null)
  const [year, setYear] = useState(null)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState("")
  const [filter, setFilter] = useState("all")
  const [search, setSearch] = useState("")
  const [form, setForm] = useState(null) // { id?, category, newCategory, amount, date, mode, note }
  const [touched, setTouched] = useState({})
  const [serverError, setServerError] = useState(null)
  const [saving, setSaving] = useState(false)

  const loadMonth = useCallback(async () => {
    setLoading(true)
    try {
      setData(await call(`/expenses${month ? `?month=${month}` : ""}`, { noCache: true }))
      setError("")
    } catch (err) {
      setError(err.message || t("expenses.loadFailed", "Could not load expenses."))
    } finally {
      setLoading(false)
    }
  }, [month]) // eslint-disable-line react-hooks/exhaustive-deps
  const loadYear = useCallback(async () => {
    setLoading(true)
    try {
      setYear(await call(`/expenses/year${fy ? `?fy=${fy}` : ""}`, { noCache: true }))
      setError("")
    } catch (err) {
      setError(err.message || t("expenses.loadFailed", "Could not load expenses."))
    } finally {
      setLoading(false)
    }
  }, [fy]) // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { if (allowed && view === "month") loadMonth() }, [allowed, view, loadMonth])
  useEffect(() => { if (allowed && view === "year") loadYear() }, [allowed, view, loadYear])
  useEffect(() => (form ? lockPageScroll() : undefined), [form])

  const today = data?.today || new Date().toISOString().slice(0, 10)
  const monthName = (key, long = true) => {
    if (!key) return ""
    const [y, m] = key.split("-").map(Number)
    return new Date(y, m - 1, 1).toLocaleDateString(locale, { month: long ? "long" : "short", year: long ? "numeric" : undefined })
  }
  const dateText = (d) => new Date(`${d}T00:00:00`).toLocaleDateString(locale, { weekday: "short", day: "numeric", month: "short" })
  const catLabel = (c) => t(`expenses.cat_${c.replace(/[^a-z]/gi, "").toLowerCase()}`, c)

  const shown = useMemo(() => {
    const q = search.trim().toLowerCase()
    return (data?.expenses || []).filter((e) => (filter === "all" || e.category === filter) && (!q || e.category.toLowerCase().includes(q) || e.note.toLowerCase().includes(q)))
  }, [data, filter, search])
  const grouped = useMemo(() => {
    const map = new Map()
    for (const e of shown) {
      if (!map.has(e.date)) map.set(e.date, [])
      map.get(e.date).push(e)
    }
    return [...map.entries()]
  }, [shown])

  if (!allowed) {
    return (
      <div className="page expenses-page fade-in">
        <div className="exp-locked"><Lock size={22} /><h2>{t("expenses.ownerOnly", "Only the shop owner can see expenses")}</h2></div>
      </div>
    )
  }

  // ---------------------------------------------------------------- add / edit
  const categories = data?.categories || []
  const formCategory = (f) => (f.category === NEW_CATEGORY ? f.newCategory : f.category)
  const problems = (f) => {
    const out = {}
    const cat = String(formCategory(f) || "").trim().replace(/\s+/g, " ")
    const catKey = f.category === NEW_CATEGORY ? "newCategory" : "category"
    if (!cat) out[catKey] = f.category === NEW_CATEGORY ? t("expenses.errNewCategory", "Please type the new category.") : t("expenses.errCategory", "Please choose a category.")
    else if (cat.length > 40) out[catKey] = t("expenses.errCategoryLong", "Keep the category within 40 characters.")
    else if (!CATEGORY_RE.test(cat)) out[catKey] = t("expenses.errCategoryChars", "Use letters, numbers, spaces and . , & ' ( ) - / only.")
    const amount = Number(f.amount)
    if (String(f.amount).trim() === "" || !Number.isFinite(amount) || amount <= 0) out.amount = t("expenses.errAmount", "Please enter an amount more than 0.")
    else if (amount > 10000000) out.amount = t("expenses.errAmountMax", "The amount can be at most ₹1,00,00,000.")
    else if (Math.round(amount * 100) !== amount * 100) out.amount = t("expenses.errDecimals", "Use at most 2 decimals.")
    if (!isRealDate(f.date)) out.date = t("expenses.errDate", "Please choose the date of the expense.")
    else if (f.date > today) out.date = t("expenses.errDateFuture", "The date cannot be in the future.")
    else if (f.date < `${Number(today.slice(0, 4)) - 3}-01-01`) out.date = t("expenses.errDateOld", "The date is too far back (at most 3 years).")
    if (String(f.note || "").length > 200) out.note = t("expenses.errNote", "Keep the note within 200 characters.")
    return out
  }
  const openForm = (e = null) => {
    setTouched({})
    setServerError(null)
    const shownMonth = data?.month || today.slice(0, 7)
    const defaultDate = shownMonth === today.slice(0, 7) ? today : `${shownMonth}-01`
    setForm(e
      ? { id: e.id, category: categories.includes(e.category) ? e.category : NEW_CATEGORY, newCategory: categories.includes(e.category) ? "" : e.category, amount: String(e.amount), date: e.date, mode: e.mode, note: e.note }
      : { category: filter !== "all" ? filter : "", newCategory: "", amount: "", date: defaultDate, mode: "cash", note: "" })
  }
  const save = async (ev) => {
    ev?.preventDefault()
    if (saving || !form) return
    const found = problems(form)
    if (Object.keys(found).length) {
      setTouched({ all: true })
      document.getElementById(`exp-${Object.keys(found)[0]}`)?.focus()
      return
    }
    setSaving(true)
    setServerError(null)
    try {
      const body = { category: String(formCategory(form)).trim().replace(/\s+/g, " "), amount: Number(form.amount), date: form.date, mode: form.mode, note: form.note.trim() }
      await call(form.id ? `/expenses/${form.id}` : "/expenses", { method: form.id ? "PUT" : "POST", body: JSON.stringify(body) })
      const savedMonth = form.date.slice(0, 7)
      setForm(null)
      if (savedMonth !== (data?.month || "")) setMonth(savedMonth)
      else loadMonth()
    } catch (err) {
      setServerError({ field: err.data?.field, detail: err.message })
    } finally {
      setSaving(false)
    }
  }
  const remove = async (e) => {
    const ok = await Swal.fire({
      icon: "warning",
      title: t("expenses.deleteTitle", "Delete this expense?"),
      text: `${catLabel(e.category)} · ${money(e.amount)} · ${dateText(e.date)}`,
      showCancelButton: true,
      confirmButtonText: t("expenses.delete", "Delete"),
      confirmButtonColor: "#dc2626",
      reverseButtons: true
    })
    if (!ok.isConfirmed) return
    try {
      await call(`/expenses/${e.id}`, { method: "DELETE" })
      setForm(null)
      loadMonth()
    } catch (err) {
      Swal.fire({ icon: "error", title: t("expenses.notSaved", "Not saved"), text: err.message, confirmButtonColor: "#0284c7" })
    }
  }

  const errs = form ? { ...problems(form), ...(serverError?.field ? { [serverError.field === "category" && form.category === NEW_CATEGORY ? "newCategory" : serverError.field]: serverError.detail } : {}) } : {}
  const show = (k) => (touched.all || touched[k] || serverError?.field === k || (k === "newCategory" && serverError?.field === "category")) && errs[k]
  const touch = (k) => () => setTouched((x) => ({ ...x, [k]: true }))

  const change = data && data.last_month.total > 0 ? Math.round(((data.total - data.last_month.total) / data.last_month.total) * 1000) / 10 : null
  const maxCat = Math.max(0, ...(data?.by_category || []).map((c) => c.amount))
  const yearMax = Math.max(0, ...(year?.months || []).map((m) => Math.max(m.expenses, m.sales)))

  return (
    <div className="page expenses-page fade-in">
      <div className="page-intro exp-intro">
        <div>
          <span className="menu-eyebrow"><Receipt size={13} /> {t("expenses.eyebrow", "SHOP")}</span>
          <h1 className="menu-main-title">{t("expenses.title", "Expenses")}</h1>
          <p className="menu-sub-title">{t("expenses.subtitle", "Rent, electricity, transport and every other shop expense, month by month.")}</p>
        </div>
        <button type="button" className="exp-primary" onClick={() => { if (view !== "month") setView("month"); openForm() }} disabled={view === "month" && !data}><Plus size={16} /> {t("expenses.add", "Add expense")}</button>
      </div>

      <div className="exp-toolbar">
        <div className="exp-seg" role="tablist">
          <button type="button" role="tab" aria-selected={view === "month"} className={view === "month" ? "on" : ""} onClick={() => setView("month")}><CalendarDays size={14} /> {t("expenses.monthly", "Monthly")}</button>
          <button type="button" role="tab" aria-selected={view === "year"} className={view === "year" ? "on" : ""} onClick={() => setView("year")}><BarChart3 size={14} /> {t("expenses.yearly", "Yearly")}</button>
        </div>
        {view === "month" ? (
          <select className="exp-select" value={data?.month || month || ""} onChange={(e) => { setMonth(e.target.value); setFilter("all") }} aria-label={t("expenses.month", "Month")}>
            {(data?.months || []).map((m) => <option key={m} value={m}>{monthName(m)}</option>)}
          </select>
        ) : (
          <select className="exp-select" value={year?.fy || fy || ""} onChange={(e) => setFy(Number(e.target.value))} aria-label={t("expenses.year", "Year")}>
            {(year?.years || []).map((y) => <option key={y} value={y}>{t("expenses.fyLabel", "FY {{a}}-{{b}} (Apr–Mar)", { a: y, b: String(y + 1).slice(2) })}</option>)}
          </select>
        )}
        <button type="button" className="exp-icon" onClick={() => (view === "month" ? loadMonth() : loadYear())} disabled={loading} aria-label={t("todayStats.refresh", "Refresh")}><RefreshCw size={15} className={loading ? "spin" : ""} /></button>
      </div>

      {error && <div className="exp-error">{error}</div>}

      {/* ---------------------------------------------------------------- the month */}
      {view === "month" && !data && !error && <div className="exp-loading">{t("common.loading", "Loading…")}</div>}
      {view === "month" && data && (
        <>
          <div className="exp-kpis">
            <div className="exp-kpi hero">
              <span>{t("expenses.spentIn", "Spent in {{month}}", { month: monthName(data.month) })}</span>
              <b>{money(data.total)}</b>
              <small>{data.count === 1 ? t("expenses.entryOne", "{{n}} expense", { n: formatNum(data.count) }) : t("expenses.entries", "{{n}} expenses", { n: formatNum(data.count) })}</small>
            </div>
            <div className="exp-kpi">
              <span>{t("expenses.lastMonth", "Last month ({{month}})", { month: monthName(data.last_month.month, false) })}</span>
              <b>{money(data.last_month.total)}</b>
              {change !== null && (
                <small className={change > 0 ? "up" : "down"}>
                  {change > 0 ? <TrendingUp size={13} /> : <TrendingDown size={13} />} {t("expenses.change", "{{n}}% {{dir}} than last month", { n: formatNum(Math.abs(change)), dir: change > 0 ? t("expenses.more", "more") : t("expenses.less", "less") })}
                </small>
              )}
            </div>
            <div className="exp-kpi">
              <span>{t("expenses.biggest", "Biggest expense")}</span>
              <b>{data.by_category[0] ? catLabel(data.by_category[0].category) : "—"}</b>
              <small>{data.by_category[0] ? `${money(data.by_category[0].amount)} · ${formatNum(data.by_category[0].share)}%` : ""}</small>
            </div>
          </div>

          <div className="exp-grid">
            <div className="exp-card">
              <div className="exp-card-head">
                <h3>{t("expenses.list", "Expenses")}</h3>
                <div className="exp-search"><Search size={14} /><input value={search} onChange={(e) => setSearch(e.target.value)} placeholder={t("expenses.search", "Search")} /></div>
              </div>
              {data.by_category.length > 1 && (
                <div className="exp-chips">
                  <button type="button" className={filter === "all" ? "on" : ""} onClick={() => setFilter("all")}>{t("expenses.all", "All")}</button>
                  {data.by_category.map((c) => <button key={c.category} type="button" className={filter === c.category ? "on" : ""} onClick={() => setFilter(c.category)}>{catLabel(c.category)}</button>)}
                </div>
              )}
              {data.count === 0 ? (
                <div className="exp-empty">
                  <Receipt size={30} />
                  <p>{t("expenses.empty", "No expenses in {{month}} yet.", { month: monthName(data.month) })}</p>
                  <button type="button" className="exp-primary" onClick={() => openForm()}><Plus size={15} /> {t("expenses.add", "Add expense")}</button>
                </div>
              ) : grouped.length === 0 ? (
                <p className="exp-muted">{t("expenses.noMatch", "No expense matches.")}</p>
              ) : (
                <div className="exp-days">
                  {grouped.map(([date, list]) => (
                    <div key={date} className="exp-day">
                      <div className="exp-day-head"><span>{dateText(date)}</span><b>{money(list.reduce((a, e) => a + e.amount, 0))}</b></div>
                      {list.map((e) => (
                        <div key={e.id} className="exp-row">
                          <span className="exp-cat">{catLabel(e.category)}</span>
                          <span className="exp-note">{[t(`expenses.mode_${e.mode}`, MODE_LABELS[e.mode] || e.mode), e.note].filter(Boolean).join(" · ")}</span>
                          <b>{money(e.amount)}</b>
                          <button type="button" className="exp-icon" onClick={() => openForm(e)} aria-label={t("expenses.edit", "Edit")}><Pencil size={14} /></button>
                          <button type="button" className="exp-icon danger" onClick={() => remove(e)} aria-label={t("expenses.delete", "Delete")}><Trash2 size={14} /></button>
                        </div>
                      ))}
                    </div>
                  ))}
                </div>
              )}
            </div>

            <div className="exp-card">
              <div className="exp-card-head"><h3>{t("expenses.byCategory", "By category")}</h3><b>{money(data.total)}</b></div>
              {data.by_category.length === 0 ? (
                <p className="exp-muted">{t("expenses.noneYet", "Nothing yet.")}</p>
              ) : (
                <ul className="exp-cats">
                  {data.by_category.map((c) => (
                    <li key={c.category}>
                      <div className="exp-cats-line"><span>{catLabel(c.category)}</span><b>{money(c.amount)}</b></div>
                      <div className="exp-bar"><i style={{ width: `${maxCat > 0 ? Math.max(3, (c.amount / maxCat) * 100) : 0}%` }} /></div>
                      <small>{formatNum(c.share)}%</small>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </div>
        </>
      )}

      {/* ---------------------------------------------------------------- the year */}
      {view === "year" && !year && !error && <div className="exp-loading">{t("common.loading", "Loading…")}</div>}
      {view === "year" && year && (
        <>
          <div className="exp-kpis four">
            <div className="exp-kpi hero"><span>{t("expenses.yearSpent", "Expenses in FY {{label}}", { label: year.label })}</span><b>{money(year.total)}</b><small>{t("expenses.avg", "{{v}} a month on average", { v: money(year.average) })}</small></div>
            <div className="exp-kpi"><span>{t("expenses.sales", "Sales")}</span><b>{money(year.sales)}</b><small>{t("expenses.fromBills", "from your bills")}</small></div>
            <div className={`exp-kpi ${year.left >= 0 ? "good" : "bad"}`}><span>{t("expenses.left", "Left after expenses")}</span><b>{money(year.left)}</b><small>{t("expenses.salesMinus", "sales − expenses")}</small></div>
            <div className="exp-kpi"><span>{t("expenses.biggest", "Biggest expense")}</span><b>{year.by_category[0] ? catLabel(year.by_category[0].category) : "—"}</b><small>{year.by_category[0] ? `${money(year.by_category[0].amount)} · ${formatNum(year.by_category[0].share)}%` : ""}</small></div>
          </div>

          <div className="exp-card">
            <div className="exp-card-head">
              <h3>{t("expenses.byMonth", "Month by month")}</h3>
              <span className="exp-legend"><i className="exp-sw exp" /> {t("expenses.expensesWord", "Expenses")} <i className="exp-sw sales" /> {t("expenses.sales", "Sales")}</span>
            </div>
            <div className="exp-chart">
              {year.months.map((m) => (
                <button key={m.month} type="button" className={`exp-col ${m.future ? "future" : ""}`} disabled={m.future}
                  title={`${monthName(m.month)} · ${t("expenses.expensesWord", "Expenses")} ${money(m.expenses)} · ${t("expenses.sales", "Sales")} ${money(m.sales)}`}
                  onClick={() => { setView("month"); setMonth(m.month); setFilter("all") }}>
                  <div className="exp-col-bars">
                    <i className="sales" style={{ height: `${yearMax > 0 ? (m.sales / yearMax) * 100 : 0}%` }} />
                    <i className="exp" style={{ height: `${yearMax > 0 ? (m.expenses / yearMax) * 100 : 0}%` }} />
                  </div>
                  <span>{monthName(m.month, false)}</span>
                </button>
              ))}
            </div>
            <div className="exp-table-wrap">
              <table className="exp-table">
                <thead><tr><th className="l">{t("expenses.monthCol", "Month")}</th><th>{t("expenses.expensesWord", "Expenses")}</th><th>{t("expenses.sales", "Sales")}</th><th>{t("expenses.leftShort", "Left")}</th><th className="l top">{t("expenses.topCategory", "Biggest")}</th></tr></thead>
                <tbody>
                  {year.months.filter((m) => !m.future).map((m) => (
                    <tr key={m.month} onClick={() => { setView("month"); setMonth(m.month); setFilter("all") }}>
                      <td className="l">
                        <b className="long">{monthName(m.month)}</b>
                        {/* phones: short month, with the biggest category under it instead of in its own column */}
                        <b className="short">{monthName(m.month, false)}</b>
                        {m.top_category && <small className="short">{catLabel(m.top_category)}</small>}
                      </td>
                      <td>{money(m.expenses)}</td>
                      <td>{money(m.sales)}</td>
                      <td className={m.left >= 0 ? "good" : "bad"}>{money(m.left)}</td>
                      <td className="l top">{m.top_category ? catLabel(m.top_category) : "—"}</td>
                    </tr>
                  ))}
                  <tr className="total"><td className="l"><b>{t("expenses.total", "Total")}</b></td><td><b>{money(year.total)}</b></td><td><b>{money(year.sales)}</b></td><td className={year.left >= 0 ? "good" : "bad"}><b>{money(year.left)}</b></td><td className="top" /></tr>
                </tbody>
              </table>
            </div>
          </div>

          {year.by_category.length > 0 && (
            <div className="exp-card">
              <div className="exp-card-head"><h3>{t("expenses.byCategoryYear", "By category this year")}</h3><b>{money(year.total)}</b></div>
              <ul className="exp-cats wide">
                {year.by_category.map((c) => (
                  <li key={c.category}>
                    <div className="exp-cats-line"><span>{catLabel(c.category)}</span><b>{money(c.amount)}</b></div>
                    <div className="exp-bar"><i style={{ width: `${year.by_category[0].amount > 0 ? Math.max(3, (c.amount / year.by_category[0].amount) * 100) : 0}%` }} /></div>
                    <small>{formatNum(c.share)}%</small>
                  </li>
                ))}
              </ul>
            </div>
          )}
        </>
      )}

      {/* ---------------------------------------------------------------- add / edit */}
      {form && (
        <div className="exp-modal-back" onClick={() => !saving && setForm(null)}>
          <form className="exp-modal" onClick={(e) => e.stopPropagation()} onSubmit={save} noValidate>
            <div className="exp-modal-head">
              <h3>{form.id ? t("expenses.editTitle", "Edit expense") : t("expenses.add", "Add expense")}</h3>
              <button type="button" className="exp-icon" onClick={() => setForm(null)} aria-label={t("common.close", "Close")}><X size={18} /></button>
            </div>
            <div className="exp-modal-body">
              <label htmlFor="exp-category">{t("expenses.category", "Category")} *</label>
              <select id="exp-category" className={show("category") ? "invalid" : ""} value={form.category} onChange={(e) => setForm((f) => ({ ...f, category: e.target.value }))} onBlur={touch("category")}>
                <option value="">{t("expenses.chooseCategory", "Choose a category")}</option>
                {categories.map((c) => <option key={c} value={c}>{catLabel(c)}</option>)}
                <option value={NEW_CATEGORY}>{t("expenses.newCategory", "+ New category…")}</option>
              </select>
              {show("category") && <span className="exp-field-error">{errs.category}</span>}
              {form.category === NEW_CATEGORY && (
                <>
                  <input id="exp-newCategory" className={show("newCategory") ? "invalid" : ""} value={form.newCategory} maxLength={40} autoFocus
                    onChange={(e) => setForm((f) => ({ ...f, newCategory: e.target.value }))} onBlur={touch("newCategory")} placeholder={t("expenses.newCategoryPh", "e.g. Diesel for generator")} style={{ marginTop: 8 }} />
                  {show("newCategory") && <span className="exp-field-error">{errs.newCategory}</span>}
                </>
              )}
              <div className="exp-two">
                <div>
                  <label htmlFor="exp-amount">{t("expenses.amount", "Amount (₹)")} *</label>
                  <input id="exp-amount" className={show("amount") ? "invalid" : ""} value={form.amount} inputMode="decimal" autoFocus={form.category !== NEW_CATEGORY && Boolean(form.category)}
                    onChange={(e) => setForm((f) => ({ ...f, amount: e.target.value.replace(/[^\d.]/g, "") }))} onBlur={touch("amount")} placeholder="0.00" />
                  {show("amount") && <span className="exp-field-error">{errs.amount}</span>}
                </div>
                <div>
                  <label htmlFor="exp-date">{t("expenses.date", "Date")} *</label>
                  <input id="exp-date" type="date" className={show("date") ? "invalid" : ""} value={form.date} max={today}
                    onChange={(e) => setForm((f) => ({ ...f, date: e.target.value }))} onBlur={touch("date")} />
                  {show("date") && <span className="exp-field-error">{errs.date}</span>}
                </div>
              </div>
              <label>{t("expenses.paidBy", "Paid by")}</label>
              <div className="exp-modes" role="radiogroup">
                {Object.entries(MODE_LABELS).map(([k, v]) => (
                  <button key={k} type="button" role="radio" aria-checked={form.mode === k} className={form.mode === k ? "on" : ""} onClick={() => setForm((f) => ({ ...f, mode: k }))}>{t(`expenses.mode_${k}`, v)}</button>
                ))}
              </div>
              <label htmlFor="exp-note">{t("expenses.note", "Note")}</label>
              <input id="exp-note" className={show("note") ? "invalid" : ""} value={form.note} maxLength={200} onChange={(e) => setForm((f) => ({ ...f, note: e.target.value }))} onBlur={touch("note")} placeholder={t("expenses.notePh", "e.g. December rent, bill no. 123")} />
              {show("note") && <span className="exp-field-error">{errs.note}</span>}
              {serverError && !serverError.field && <div className="exp-error">{serverError.detail}</div>}
            </div>
            <div className="exp-modal-actions">
              {form.id && <button type="button" className="exp-danger" onClick={() => remove({ ...form, category: formCategory(form), amount: Number(form.amount) })} disabled={saving}><Trash2 size={14} /> {t("expenses.delete", "Delete")}</button>}
              <button type="button" className="exp-secondary" onClick={() => setForm(null)} disabled={saving}>{t("common.cancel", "Cancel")}</button>
              <button type="submit" className="exp-primary" disabled={saving}>{saving ? t("common.saving", "Saving…") : t("common.save", "Save")}</button>
            </div>
          </form>
        </div>
      )}
    </div>
  )
}

export default Expenses
