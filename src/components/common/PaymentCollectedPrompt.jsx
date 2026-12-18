import { useEffect, useState } from "react"
import { createPortal } from "react-dom"
import { useTranslation } from "react-i18next"
import { Banknote, Smartphone, CreditCard, Clock, X } from "lucide-react"
import { call, getCachedData, shortMoney } from "../../lib/utils"
import { shopPaymentModes } from "../../lib/paymentModes"
import { isOfflineBillId, setQueuedBillPayment } from "../../lib/offlineBills"
import { useToast } from "./Toast"
import { usePageScrollLock } from "../../hooks/usePageScrollLock"
import "./PaymentCollectedPrompt.css"

// "Payment collected?" after a bill has printed, for every kind of shop (New Bill, rooms and tables).
// Yes: Cash or UPI (and Card, when the shop takes cards) is saved on the bill. Not yet: the bill is saved as Credit, which
// History shows as Pending. Mounted once in App.jsx, so it stays open when the billing screen closes after printing.
// A billing screen asks for it with askPaymentCollected(bill) right after the first print (never for a reprint).

const EVENT = "billqt_ask_payment"
const asked = new Set() // each bill is asked once: a reprint does not ask again

/**
 * asks "Payment collected?" for a bill that has just printed: { id, number, total, payment_mode }.
 * collect: true opens it for a bill that is still pending (the Collect button on a room or table), whatever its mode.
 */
export const askPaymentCollected = (bill, { collect = false, place = "" } = {}) => {
  if (!bill?.id) return
  const mode = String(bill.payment_mode || "").trim()
  if (!collect) {
    if (asked.has(bill.id)) return
    // the person already chose credit (khata) or split the payment: nothing to ask
    if (/^credit$/i.test(mode) || /\+|split/i.test(mode)) return
    asked.add(bill.id)
  }
  window.dispatchEvent(new CustomEvent(EVENT, { detail: { id: bill.id, number: bill.number || "", total: Number(bill.total) || 0, payment_mode: mode, collect, place } }))
}

/** saves how a printed bill was paid: Cash / UPI / Card, or Credit (pending). Offline bills keep it in the send queue. */
export const saveBillPayment = async (billId, mode) => {
  if (isOfflineBillId(billId)) setQueuedBillPayment(billId, mode)
  else await call(`/bills/${billId}/payment`, { method: "PATCH", body: JSON.stringify({ payment_mode: mode }) })
}

/** the modes offered when collecting: Cash and UPI always, Card too when the shop takes cards */
export const collectModes = () => {
  const offered = shopPaymentModes(getCachedData("/shop")).map((m) => m.id)
  return ["Cash", "UPI", ...(offered.includes("Card") ? ["Card"] : [])]
}

export const PAY_ICON = { Cash: Banknote, UPI: Smartphone, Card: CreditCard }
const ICON = PAY_ICON

export function PaymentCollectedPrompt() {
  const { t } = useTranslation()
  const toast = useToast()
  const [queue, setQueue] = useState([])
  const [saving, setSaving] = useState(null)
  const bill = queue[0] || null
  const next = () => setQueue((q) => q.slice(1))

  usePageScrollLock(Boolean(bill))

  useEffect(() => {
    const onAsk = (e) => {
      const b = e?.detail
      if (b?.id) setQueue((q) => (q.some((x) => x.id === b.id) ? q : [...q, b]))
    }
    window.addEventListener(EVENT, onAsk)
    return () => window.removeEventListener(EVENT, onAsk)
  }, [])

  useEffect(() => {
    if (!bill) return undefined
    const onKey = (e) => { if (e.key === "Escape" && !saving) next() }
    window.addEventListener("keydown", onKey)
    return () => window.removeEventListener("keydown", onKey)
  })

  if (!bill) return null

  const modes = collectModes()
  const label = (m) => (m === "Cash" ? t("bills.cash", "Cash") : m === "UPI" ? "UPI" : t("bills.card", "Card"))

  const choose = async (mode) => {
    if (saving) return
    if (mode.toLowerCase() === String(bill.payment_mode || "").toLowerCase()) {
      if (mode !== "Credit") toast.success(t("payPrompt.savedPaid", "Payment saved: {{mode}}", { mode: label(mode) }))
      next()
      return
    }
    setSaving(mode)
    try {
      await saveBillPayment(bill.id, mode)
      window.dispatchEvent(new CustomEvent("slipzo_bill_printed", { detail: {} })) // History and the dashboard refresh
      toast.success(mode === "Credit"
        ? t("payPrompt.savedPending", "Saved as pending. You can collect it later.")
        : t("payPrompt.savedPaid", "Payment saved: {{mode}}", { mode: label(mode) }))
      next()
    } catch (err) {
      toast.error(err?.detail || err?.message || t("payPrompt.failed", "Could not save the payment. Please try again."))
    } finally {
      setSaving(null)
    }
  }

  return createPortal(
    <div className="pcp-backdrop" role="presentation" onMouseDown={(e) => { if (e.target === e.currentTarget && !saving) next() }}>
      <div className="pcp-sheet" role="dialog" aria-modal="true" aria-labelledby="pcp-title">
        <button type="button" className="pcp-close" onClick={next} disabled={Boolean(saving)} aria-label={t("common.close", "Close")}>
          <X size={18} />
        </button>
        <div className="pcp-head">
          <span className="pcp-eyebrow">
            {bill.collect ? t("payPrompt.pending", "Payment pending") : t("payPrompt.printed", "Bill printed")}
            {bill.place ? ` · ${bill.place}` : ""}{bill.number ? ` · #${bill.number}` : ""}
          </span>
          <h2 id="pcp-title">{t("payPrompt.title", "Payment collected?")}</h2>
          {bill.total > 0 && <div className="pcp-amount">{shortMoney(bill.total)}</div>}
        </div>
        <p className="pcp-q">{t("payPrompt.yesHow", "Yes, received by")}</p>
        <div className={`pcp-modes n${modes.length}`}>
          {modes.map((m) => {
            const Icon = ICON[m]
            return (
              <button key={m} type="button" className={`pcp-mode ${m === bill.payment_mode ? "on-bill" : ""}`} onClick={() => choose(m)} disabled={Boolean(saving)}>
                <Icon size={24} />
                <span>{saving === m ? t("payPrompt.saving", "Saving...") : label(m)}</span>
              </button>
            )
          })}
        </div>
        <button type="button" className="pcp-later" onClick={() => choose("Credit")} disabled={Boolean(saving)}>
          <Clock size={17} />
          <span>{saving === "Credit" ? t("payPrompt.saving", "Saving...") : bill.collect ? t("payPrompt.keepPending", "Not yet, keep it pending") : t("payPrompt.notYet", "Not collected yet, mark as pending")}</span>
        </button>
      </div>
    </div>,
    document.body
  )
}

export default PaymentCollectedPrompt
