import { useCallback, useEffect, useMemo, useRef, useState } from "react"
import { useTranslation } from "react-i18next"
import Swal from "sweetalert2"
import {
  BookOpen, ChevronLeft, ChevronRight, Plus, Search, ArrowLeft, Phone, MessageCircle,
  ArrowUpRight, ArrowDownLeft, Trash2, Pencil, Users, Wallet, X, FileText, ChevronDown
} from "lucide-react"
import { call, money, planEntitlements } from "../lib/utils"
import { useToast } from "./common/Toast"
import { KhataStatement, useLockPageScroll } from "./KhataStatement"
import "../styles/KhataBook.css"
import { KhataYear } from "./KhataYear"

// Khata book for cafe / tea / snack shops: regular customers who take things on credit through the month and pay at
// the end of it. A month shows what each customer owed from before (opening), what they took (credit), what they paid,
// and what they owe now. The server keeps the entries (api /khata); this page only shows and adds them.

const pad = (n) => String(n).padStart(2, "0")
const todayStr = () => { const d = new Date(); return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}` }
const thisMonth = () => todayStr().slice(0, 7)
const shiftMonth = (month, by) => {
  const [y, m] = month.split("-").map(Number)
  const d = new Date(y, m - 1 + by, 1)
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}`
}
const lastDayOf = (month) => {
  const [y, m] = month.split("-").map(Number)
  return `${month}-${pad(new Date(y, m, 0).getDate())}`
}
const QUICK_AMOUNTS = [10, 20, 50, 100, 200]

export function KhataBook({ user, shop }) {
  const { t, i18n } = useTranslation()
  const toast = useToast()
  const isOwner = !user?.staff_of
  const locale = i18n.language === "hi" ? "hi-IN" : i18n.language === "mr" ? "mr-IN" : "en-IN"

  const [month, setMonth] = useState(thisMonth)
  const [summary, setSummary] = useState(null)
  const [loading, setLoading] = useState(true)
  const [search, setSearch] = useState("")
  const [openId, setOpenId] = useState(null)
  const [detail, setDetail] = useState(null)
  const [detailLoading, setDetailLoading] = useState(false)
  const [customerForm, setCustomerForm] = useState(null) // { id?, name, phone }
  const [entryForm, setEntryForm] = useState(null) // { kind, amount, note, date }
  const [saving, setSaving] = useState(false)
  const [openEntryId, setOpenEntryId] = useState(null) // an entry made from a bill, opened to show the bill's items
  const [showStatement, setShowStatement] = useState(false)
  // Yearly plans: Plan B opens last month and this month, Plan C every month of its plan year and the whole-year view.
  // null: any month (plans off, or an account from before the plans). The server checks the same.
  const ent = planEntitlements()
  const [allowedMonths, setAllowedMonths] = useState(() => (Array.isArray(ent?.khata_months) ? ent.khata_months : null))
  const hasYear = Boolean(ent?.khata_year)
  const [yearView, setYearView] = useState(false)
  const monthOpen = (m) => !allowedMonths || allowedMonths.includes(m)

  const monthLabel = useMemo(() => {
    const [y, m] = month.split("-").map(Number)
    return new Date(y, m - 1, 1).toLocaleDateString(locale, { month: "long", year: "numeric" })
  }, [month, locale])
  const dayLabel = (date) => {
    const [y, m, d] = date.split("-").map(Number)
    return new Date(y, m - 1, d).toLocaleDateString(locale, { weekday: "short", day: "numeric", month: "short" })
  }
  const isCurrentMonth = month === thisMonth()

  const loadSummary = useCallback(async () => {
    setLoading(true)
    try {
      const data = await call(`/khata?month=${month}`, { noCache: true })
      setSummary(data)
      if (data && "allowed_months" in data) setAllowedMonths(Array.isArray(data.allowed_months) ? data.allowed_months : null)
    } catch (err) {
      // a month outside the plan (e.g. opened from an old link): back to this month
      if (err?.code === "PLAN_KHATA_MONTH") {
        const months = err.data?.months
        if (Array.isArray(months)) setAllowedMonths(months)
        if (month !== thisMonth()) { setMonth(thisMonth()); return }
      }
      toast.error(err.message || t("khata.loadFailed", "Could not load the khata."))
    } finally {
      setLoading(false)
    }
  }, [month]) // eslint-disable-line react-hooks/exhaustive-deps

  const loadDetail = useCallback(async (id) => {
    setDetailLoading(true)
    try {
      setDetail(await call(`/khata/customers/${id}?month=${month}`, { noCache: true }))
    } catch (err) {
      toast.error(err.message || t("khata.loadFailed", "Could not load the khata."))
      setOpenId(null)
    } finally {
      setDetailLoading(false)
    }
  }, [month]) // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => { loadSummary() }, [loadSummary])
  useEffect(() => { if (openId) loadDetail(openId); else setDetail(null) }, [openId, loadDetail])

  const customers = summary?.customers || []
  const totals = summary?.totals || { closing: 0, credit: 0, paid: 0, owing: 0, customers: 0 }
  const shown = useMemo(() => {
    const q = search.trim().toLowerCase()
    const list = q ? customers.filter((c) => c.name.toLowerCase().includes(q) || c.phone.includes(q)) : customers
    // who owes most first, then by name
    return [...list].sort((a, b) => (b.closing - a.closing) || a.name.localeCompare(b.name))
  }, [customers, search])

  // ---------- customers ----------
  const saveCustomer = async (e) => {
    e?.preventDefault()
    if (saving || !customerForm) return
    if (!customerForm.name.trim()) {
      toast.error(t("khata.nameRequired", "Please enter the customer's name."))
      return
    }
    setSaving(true)
    try {
      const body = JSON.stringify({ name: customerForm.name.trim(), phone: customerForm.phone.trim() })
      const saved = customerForm.id
        ? await call(`/khata/customers/${customerForm.id}`, { method: "PUT", body })
        : await call("/khata/customers", { method: "POST", body })
      toast.success(customerForm.id ? t("khata.customerUpdated", "Customer updated.") : t("khata.customerAdded", "{{name}} added to the khata.", { name: saved.name }))
      setCustomerForm(null)
      await loadSummary()
      if (customerForm.id && openId) loadDetail(openId)
    } catch (err) {
      toast.error(err.message)
    } finally {
      setSaving(false)
    }
  }

  const removeCustomer = async () => {
    const c = detail?.customer
    if (!c) return
    const answer = await Swal.fire({
      title: t("khata.deleteCustomerTitle", "Delete {{name}}?", { name: c.name }),
      text: t("khata.deleteCustomerText", "Their whole khata (every entry, all months) will be deleted. This cannot be undone."),
      icon: "warning",
      showCancelButton: true,
      confirmButtonText: t("common.delete", "Delete"),
      cancelButtonText: t("common.cancel", "Cancel"),
      confirmButtonColor: "#dc2626",
      reverseButtons: true
    })
    if (!answer.isConfirmed) return
    try {
      await call(`/khata/customers/${c.id}`, { method: "DELETE" })
      toast.success(t("khata.customerDeleted", "Customer deleted."))
      setOpenId(null)
      loadSummary()
    } catch (err) {
      toast.error(err.message)
    }
  }

  // ---------- entries ----------
  const openEntry = (kind) => {
    const today = todayStr()
    // an entry for an earlier month is dated inside that month
    const date = today.startsWith(month) ? today : (month < thisMonth() ? lastDayOf(month) : `${month}-01`)
    setEntryForm({ kind, amount: "", note: "", date })
  }

  const saveEntry = async (e) => {
    e?.preventDefault()
    if (saving || !entryForm || !openId) return
    const amount = Number(entryForm.amount)
    if (!Number.isFinite(amount) || amount <= 0) {
      toast.error(t("khata.amountRequired", "Please enter an amount more than 0."))
      return
    }
    setSaving(true)
    try {
      await call(`/khata/customers/${openId}/entries`, {
        method: "POST",
        body: JSON.stringify({ kind: entryForm.kind, amount, note: entryForm.note.trim(), date: entryForm.date })
      })
      toast.success(entryForm.kind === "credit"
        ? t("khata.creditSaved", "{{amount}} added to {{name}}'s khata.", { amount: money(amount), name: detail?.customer?.name || "" })
        : t("khata.paymentSaved", "{{amount}} payment received from {{name}}.", { amount: money(amount), name: detail?.customer?.name || "" }))
      setEntryForm(null)
      // the entry may be for another month than the one on screen: show that month
      const entryMonth = entryForm.date.slice(0, 7)
      if (entryMonth !== month) setMonth(entryMonth)
      else { loadDetail(openId); loadSummary() }
    } catch (err) {
      toast.error(err.message)
    } finally {
      setSaving(false)
    }
  }

  const removeEntry = async (entry) => {
    const answer = await Swal.fire({
      title: t("khata.deleteEntryTitle", "Delete this entry?"),
      text: `${entry.kind === "credit" ? t("khata.credit", "Credit") : t("khata.payment", "Payment")} · ${money(entry.amount)} · ${dayLabel(entry.entry_date)}`,
      icon: "warning",
      showCancelButton: true,
      confirmButtonText: t("common.delete", "Delete"),
      cancelButtonText: t("common.cancel", "Cancel"),
      confirmButtonColor: "#dc2626",
      reverseButtons: true
    })
    if (!answer.isConfirmed) return
    try {
      await call(`/khata/entries/${entry.id}`, { method: "DELETE" })
      loadDetail(openId)
      loadSummary()
    } catch (err) {
      toast.error(err.message)
    }
  }

  const whatsappReminder = () => {
    const c = detail?.customer
    if (!c?.phone) return
    const digits = c.phone.replace(/\D/g, "")
    const to = digits.length === 10 ? `91${digits}` : digits
    const shopName = shop?.name || t("khata.ourShop", "our shop")
    const text = t("khata.reminderText",
      "Namaste {{name}}, your khata balance at {{shop}} for {{month}} is {{amount}}. Please pay when convenient. Thank you!",
      { name: c.name, shop: shopName, month: monthLabel, amount: money(detail.closing) })
    window.open(`https://wa.me/${to}?text=${encodeURIComponent(text)}`, "_blank", "noopener")
  }

  // entries grouped by day, newest day first
  const days = useMemo(() => {
    const map = new Map()
    for (const e of detail?.entries || []) {
      if (!map.has(e.entry_date)) map.set(e.entry_date, [])
      map.get(e.entry_date).push(e)
    }
    return [...map.entries()].sort((a, b) => b[0].localeCompare(a[0]))
  }, [detail])

  const prevMonth = shiftMonth(month, -1)
  const monthBar = (
    <div className="khata-month-bar">
      <button type="button" className="khata-month-btn" onClick={() => { setYearView(false); setMonth(prevMonth) }}
        disabled={!yearView && !monthOpen(prevMonth)} aria-label={t("khata.prevMonth", "Previous month")}>
        <ChevronLeft size={17} />
      </button>
      <div className="khata-month-label">
        <strong>{yearView ? t("khata.wholeYear", "Whole year") : monthLabel}</strong>
        {(yearView || !isCurrentMonth) && (
          <button type="button" className="khata-month-today" onClick={() => { setYearView(false); setMonth(thisMonth()) }}>{t("khata.thisMonth", "This month")}</button>
        )}
        {hasYear && !yearView && (
          <button type="button" className="khata-month-today" onClick={() => setYearView(true)}>{t("khata.wholeYear", "Whole year")}</button>
        )}
      </div>
      <button type="button" className="khata-month-btn" onClick={() => setMonth((m) => shiftMonth(m, 1))} disabled={yearView || isCurrentMonth} aria-label={t("khata.nextMonth", "Next month")}>
        <ChevronRight size={17} />
      </button>
    </div>
  )
  const planNote = allowedMonths && !hasYear && (
    <p className="khata-plan-note">{t("khata.planTwoMonths", "Your plan keeps this month and last month's full khata (as a backup of the month that closed).")}</p>
  )

  return (
    <div className="khata-page fade-in">
      {!openId ? (
        <>
          <div className="khata-head">
            <div className="khata-head-titles">
              <span className="khata-head-icon"><BookOpen size={24} /></span>
              <div>
                <h1>{t("khata.title", "Khata")}</h1>
                <p>{t("khata.subtitle", "Regular customers who take on credit and pay at the end of the month.")}</p>
              </div>
            </div>
            <div className="khata-head-right">
              <svg className="khata-banner-art" viewBox="0 0 180 76" fill="none" aria-hidden="true">
                <rect x="12" y="10" width="96" height="58" rx="12" fill="#ffffff" stroke="#bae6fd" strokeWidth="1.5" />
                <rect x="24" y="22" width="44" height="6" rx="3" fill="#bae6fd" />
                <rect x="24" y="34" width="68" height="5" rx="2.5" fill="#e2e8f0" />
                <rect x="24" y="45" width="52" height="5" rx="2.5" fill="#e2e8f0" />
                <rect x="92" y="18" width="76" height="48" rx="12" fill="#0284c7" />
                <rect x="103" y="29" width="28" height="5" rx="2.5" fill="rgba(255,255,255,0.45)" />
                <rect x="103" y="40" width="52" height="8" rx="4" fill="#ffffff" />
                <circle cx="152" cy="31" r="7" fill="rgba(255,255,255,0.22)" />
              </svg>
              <button type="button" className="khata-primary-btn" onClick={() => setCustomerForm({ name: "", phone: "" })}>
                <Plus size={17} /> {t("khata.addCustomer", "Add customer")}
              </button>
            </div>
          </div>

          <div className="khata-toolbar">
            {monthBar}
            {!yearView && customers.length > 0 && (
              <div className="khata-search">
                <Search size={16} />
                <input
                  type="search"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder={t("khata.searchPlaceholder", "Search customer by name or mobile")}
                />
              </div>
            )}
          </div>
          {planNote}

          {yearView ? (
            <KhataYear locale={locale} onOpenMonth={(m) => { setYearView(false); setMonth(m) }} />
          ) : <>
          <section className="khata-stats">
            <div className="khata-stat due">
              <div className="khata-stat-top">
                <span className="khata-stat-icon"><Wallet size={17} /></span>
                <span className="khata-stat-label">{t("khata.toCollect", "To collect")}</span>
              </div>
              <strong>{money(totals.closing)}</strong>
              <small>{t("khata.owingCount", "{{n}} of {{total}} customers owe", { n: totals.owing, total: totals.customers })}</small>
            </div>
            <div className="khata-stat">
              <div className="khata-stat-top">
                <span className="khata-stat-icon credit"><ArrowUpRight size={17} /></span>
                <span className="khata-stat-label">{t("khata.creditThisMonth", "Given on credit")}</span>
              </div>
              <strong>{money(totals.credit)}</strong>
              <small>{monthLabel}</small>
            </div>
            <div className="khata-stat got">
              <div className="khata-stat-top">
                <span className="khata-stat-icon got"><ArrowDownLeft size={17} /></span>
                <span className="khata-stat-label">{t("khata.receivedThisMonth", "Received")}</span>
              </div>
              <strong>{money(totals.paid)}</strong>
              <small>{monthLabel}</small>
            </div>
          </section>

          {loading && !summary ? (
            <div className="khata-empty">{t("common.loading", "Loading…")}</div>
          ) : customers.length === 0 ? (
            <div className="khata-empty">
              <span className="khata-empty-icon"><Users size={30} /></span>
              <h3>{t("khata.emptyTitle", "No khata customers yet")}</h3>
              <p>{t("khata.emptyText", "Add the regulars who take tea and snacks daily and pay at the end of the month.")}</p>
              <button type="button" className="khata-primary-btn" onClick={() => setCustomerForm({ name: "", phone: "" })}>
                <Plus size={17} /> {t("khata.addFirst", "Add your first customer")}
              </button>
            </div>
          ) : shown.length === 0 ? (
            <div className="khata-empty">{t("khata.noMatch", "No customer matches your search.")}</div>
          ) : (
            <ul className="khata-list">
              {shown.map((c) => (
                <li key={c.id}>
                  <button type="button" className="khata-row" onClick={() => setOpenId(c.id)}>
                    <span className="khata-avatar">{c.name.trim().charAt(0).toUpperCase()}</span>
                    <span className="khata-row-main">
                      <strong>{c.name}</strong>
                      <small>
                        {c.phone ? `+91 ${c.phone}` : t("khata.noPhone", "No mobile number")}
                        {c.credit > 0 && <> · {t("khata.tookThisMonth", "took {{amount}} this month", { amount: money(c.credit) })}</>}
                      </small>
                    </span>
                    <span className={`khata-row-balance ${c.closing > 0 ? "due" : c.closing < 0 ? "advance" : "clear"}`}>
                      <strong>{money(Math.abs(c.closing))}</strong>
                      <small>{c.closing > 0 ? t("khata.due", "Due") : c.closing < 0 ? t("khata.advance", "Advance") : t("khata.settled", "Settled")}</small>
                    </span>
                    <ChevronRight size={18} className="khata-row-chev" />
                  </button>
                </li>
              ))}
            </ul>
          )}
          </>}
        </>
      ) : (
        <>
          <div className="khata-detail-top">
            <button type="button" className="khata-back" onClick={() => setOpenId(null)}>
              <ArrowLeft size={18} /> {t("khata.allCustomers", "All customers")}
            </button>
          </div>

          {detailLoading && !detail ? (
            <div className="khata-empty">{t("common.loading", "Loading…")}</div>
          ) : detail && (
            <>
              <header className="khata-person">
                <span className="khata-avatar lg">{detail.customer.name.trim().charAt(0).toUpperCase()}</span>
                <div className="khata-person-info">
                  <h1>{detail.customer.name}</h1>
                  <p>{detail.customer.phone ? `+91 ${detail.customer.phone}` : t("khata.noPhone", "No mobile number")}</p>
                </div>
                <div className="khata-person-actions">
                  {detail.customer.phone && (
                    <>
                      <a className="khata-icon-btn" href={`tel:${detail.customer.phone}`} aria-label={t("khata.call", "Call")}><Phone size={17} /></a>
                      <button type="button" className="khata-icon-btn wa" onClick={whatsappReminder} disabled={detail.closing <= 0} title={t("khata.remind", "Send reminder on WhatsApp")} aria-label={t("khata.remind", "Send reminder on WhatsApp")}>
                        <MessageCircle size={17} />
                      </button>
                    </>
                  )}
                  <button type="button" className="khata-icon-btn" onClick={() => setCustomerForm({ id: detail.customer.id, name: detail.customer.name, phone: detail.customer.phone })} aria-label={t("khata.editCustomer", "Edit customer")}>
                    <Pencil size={16} />
                  </button>
                  {isOwner && (
                    <button type="button" className="khata-icon-btn danger" onClick={removeCustomer} aria-label={t("khata.deleteCustomer", "Delete customer")}>
                      <Trash2 size={16} />
                    </button>
                  )}
                </div>
              </header>

              <div className="khata-toolbar">
                {monthBar}
              </div>
              {planNote}

              <section className="khata-balance">
                <div><small>{t("khata.opening", "From earlier")}</small><strong>{money(detail.opening)}</strong></div>
                <span className="khata-op">+</span>
                <div><small>{t("khata.credit", "Credit")}</small><strong className="red">{money(detail.credit)}</strong></div>
                <span className="khata-op">−</span>
                <div><small>{t("khata.paid", "Paid")}</small><strong className="green">{money(detail.paid)}</strong></div>
                <span className="khata-op">=</span>
                <div className={`khata-balance-total ${detail.closing > 0 ? "due" : detail.closing < 0 ? "advance" : "clear"}`}>
                  <small>{detail.closing > 0 ? t("khata.balanceDue", "Balance due") : detail.closing < 0 ? t("khata.advance", "Advance") : t("khata.settled", "Settled")}</small>
                  <strong>{money(Math.abs(detail.closing))}</strong>
                </div>
              </section>

              <div className="khata-entry-actions">
                <button type="button" className="khata-entry-btn credit" onClick={() => openEntry("credit")}>
                  <ArrowUpRight size={18} /> {t("khata.addCredit", "Gave on credit")}
                </button>
                <button type="button" className="khata-entry-btn payment" onClick={() => openEntry("payment")}>
                  <ArrowDownLeft size={18} /> {t("khata.addPayment", "Payment received")}
                </button>
              </div>

              <button type="button" className="khata-statement-btn" onClick={() => setShowStatement(true)} disabled={(detail.entries || []).length === 0 && !detail.opening}>
                <FileText size={17} />
                <span>
                  <strong>{t("khata.statement", "Month statement")}</strong>
                  <small>{t("khata.statementHint", "The month's bill for {{name}}: print, PDF or WhatsApp", { name: detail.customer.name })}</small>
                </span>
              </button>

              {days.length === 0 ? (
                <div className="khata-empty small">{t("khata.noEntries", "No entries in {{month}}.", { month: monthLabel })}</div>
              ) : (
                <div className="khata-days">
                  {days.map(([date, list]) => (
                    <section key={date} className="khata-day">
                      <h4>{dayLabel(date)}</h4>
                      {list.map((e) => {
                        const opened = openEntryId === e.id && e.bill
                        return (
                        <div key={e.id} className={`khata-entry-wrap${opened ? " open" : ""}`}>
                        <div
                          className={`khata-entry ${e.kind}${e.bill ? " has-bill" : ""}`}
                          onClick={e.bill ? () => setOpenEntryId(opened ? null : e.id) : undefined}
                          role={e.bill ? "button" : undefined}
                          tabIndex={e.bill ? 0 : undefined}
                          onKeyDown={e.bill ? (ev) => { if (ev.key === "Enter" || ev.key === " ") { ev.preventDefault(); setOpenEntryId(opened ? null : e.id) } } : undefined}
                        >
                          <span className="khata-entry-icon">{e.kind === "credit" ? <ArrowUpRight size={15} /> : <ArrowDownLeft size={15} />}</span>
                          <span className="khata-entry-main">
                            <strong>{e.kind === "credit" ? t("khata.credit", "Credit") : t("khata.payment", "Payment")}</strong>
                            {e.note && <small>{e.note}{e.bill ? ` · ${t("khata.itemsCount", "{{n}} items", { n: e.bill.items.length })}` : ""}</small>}
                          </span>
                          <span className="khata-entry-amount">{e.kind === "credit" ? "+" : "−"} {money(e.amount)}</span>
                          {e.bill && <ChevronDown size={16} className="khata-entry-chevron" />}
                          {isOwner && (
                            <button type="button" className="khata-entry-del" onClick={(ev) => { ev.stopPropagation(); removeEntry(e) }} aria-label={t("common.delete", "Delete")}>
                              <Trash2 size={14} />
                            </button>
                          )}
                        </div>
                        {opened && (
                          <div className="khata-bill-items">
                            {e.bill.items.map((it, i) => (
                              <div key={i} className="khata-bill-item">
                                <span>{Number.isInteger(it.quantity) ? it.quantity : Number(it.quantity.toFixed(3))}{it.unit ? ` ${it.unit}` : ""} × {it.name}</span>
                                <span>{money(it.amount)}</span>
                              </div>
                            ))}
                            {e.bill.discount > 0 && (
                              <div className="khata-bill-item muted"><span>{t("khata.stmtDiscount", "Discount")}</span><span>− {money(e.bill.discount)}</span></div>
                            )}
                            <div className="khata-bill-item total"><span>{t("khata.billTotal", "Bill total")}</span><span>{money(e.bill.total)}</span></div>
                          </div>
                        )}
                        </div>
                        )
                      })}
                    </section>
                  ))}
                </div>
              )}
            </>
          )}
        </>
      )}

      {showStatement && detail && (
        <KhataStatement shop={shop} detail={detail} monthLabel={monthLabel} dayLabel={dayLabel} onClose={() => setShowStatement(false)} />
      )}

      {customerForm && (
        <KhataModal title={customerForm.id ? t("khata.editCustomer", "Edit customer") : t("khata.addCustomer", "Add customer")} onClose={() => setCustomerForm(null)}>
          <form onSubmit={saveCustomer} className="khata-form">
            <label>
              <span>{t("khata.name", "Name")} <i>*</i></span>
              <input autoFocus value={customerForm.name} maxLength={80} onChange={(e) => setCustomerForm((f) => ({ ...f, name: e.target.value }))} placeholder={t("khata.namePlaceholder", "e.g. Ramesh (bank office)")} />
            </label>
            <label>
              <span>{t("khata.mobile", "Mobile number")}</span>
              <input inputMode="numeric" value={customerForm.phone} maxLength={10} onChange={(e) => setCustomerForm((f) => ({ ...f, phone: e.target.value.replace(/\D/g, "") }))} placeholder={t("khata.mobilePlaceholder", "For WhatsApp reminders (optional)")} />
            </label>
            <button type="submit" className="khata-primary-btn full" disabled={saving}>
              {saving ? t("common.saving", "Saving…") : t("common.save", "Save")}
            </button>
          </form>
        </KhataModal>
      )}

      {entryForm && (
        <KhataModal
          title={entryForm.kind === "credit" ? t("khata.addCredit", "Gave on credit") : t("khata.addPayment", "Payment received")}
          subtitle={detail?.customer?.name}
          tone={entryForm.kind}
          onClose={() => setEntryForm(null)}
        >
          <form onSubmit={saveEntry} className="khata-form">
            <label>
              <span>{t("khata.amount", "Amount")} <i>*</i></span>
              <div className="khata-amount-input">
                <b>₹</b>
                <input autoFocus inputMode="decimal" value={entryForm.amount} onChange={(e) => setEntryForm((f) => ({ ...f, amount: e.target.value.replace(/[^\d.]/g, "") }))} placeholder="0" />
              </div>
            </label>
            <div className="khata-quick">
              {QUICK_AMOUNTS.map((a) => (
                <button type="button" key={a} onClick={() => setEntryForm((f) => ({ ...f, amount: String(a) }))}>₹{a}</button>
              ))}
              {entryForm.kind === "payment" && detail?.closing > 0 && (
                <button type="button" className="full-due" onClick={() => setEntryForm((f) => ({ ...f, amount: String(detail.closing) }))}>
                  {t("khata.fullBalance", "Full balance")} {money(detail.closing)}
                </button>
              )}
            </div>
            <label>
              <span>{t("khata.note", "Note")}</span>
              <input value={entryForm.note} maxLength={200} onChange={(e) => setEntryForm((f) => ({ ...f, note: e.target.value }))}
                placeholder={entryForm.kind === "credit" ? t("khata.creditNotePlaceholder", "e.g. 2 tea, 1 samosa") : t("khata.paymentNotePlaceholder", "e.g. Cash / UPI")} />
            </label>
            <label>
              <span>{t("khata.date", "Date")}</span>
              <input type="date" value={entryForm.date} max={todayStr()} min={allowedMonths ? `${allowedMonths[0]}-01` : undefined} onChange={(e) => setEntryForm((f) => ({ ...f, date: e.target.value || f.date }))} />
            </label>
            <button type="submit" className={`khata-primary-btn full ${entryForm.kind}`} disabled={saving}>
              {saving ? t("common.saving", "Saving…") : t("common.save", "Save")}
            </button>
          </form>
        </KhataModal>
      )}
    </div>
  )
}

function KhataModal({ title, subtitle, tone, onClose, children }) {
  const ref = useRef(null)
  useLockPageScroll()
  useEffect(() => {
    const onKey = (e) => { if (e.key === "Escape") onClose() }
    window.addEventListener("keydown", onKey)
    return () => window.removeEventListener("keydown", onKey)
  }, [onClose])
  return (
    <div className="khata-modal-backdrop" onMouseDown={(e) => { if (e.target === e.currentTarget) onClose() }}>
      <div className={`khata-modal ${tone || ""}`} role="dialog" aria-modal="true" ref={ref}>
        <div className="khata-modal-head">
          <div>
            <h3>{title}</h3>
            {subtitle && <p>{subtitle}</p>}
          </div>
          <button type="button" className="khata-icon-btn" onClick={onClose} aria-label="Close"><X size={17} /></button>
        </div>
        {children}
      </div>
    </div>
  )
}

export default KhataBook
