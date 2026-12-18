import { useEffect, useState } from "react"
import { createPortal } from "react-dom"
import { useTranslation } from "react-i18next"
import { X, DoorOpen } from "lucide-react"
import { call, money } from "../../lib/utils"
import { useDbTranslation } from "../../lib/translator"
import { useToast } from "../common/Toast"
import { usePageScrollLock } from "../../hooks/usePageScrollLock"
import { saveBillPayment, collectModes, PAY_ICON } from "../common/PaymentCollectedPrompt"
import "../common/PaymentCollectedPrompt.css"

// A room or table whose printed bill is not paid yet: tapping it (or its Collect button) shows that bill's items and
// total, and takes the payment (Cash / UPI, and Card when the shop takes cards). "Open room" opens it for a new guest.
// bills: the pending bills of this room or table, as GET /bills lists them (usually one).

const lineQty = (it) => Number(it.quantity ?? it.qty ?? 1) || 1
const lineRate = (it) => Number(it.rate ?? it.price ?? 0) || 0
const lineAmount = (it) => (it.amount !== undefined && it.amount !== null ? Number(it.amount) : lineQty(it) * lineRate(it))

export function PendingBillModal({ place, bills, onClose, onOpenRoom }) {
  const { t, i18n } = useTranslation()
  const { tDb, formatNum } = useDbTranslation()
  const toast = useToast()
  const [full, setFull] = useState(bills)
  const [saving, setSaving] = useState(null)

  usePageScrollLock()

  // the list may come without items: fetch each bill whole when it does
  useEffect(() => {
    let alive = true
    if (bills.some((b) => !Array.isArray(b.items) || !b.items.length)) {
      Promise.all(bills.map((b) => (Array.isArray(b.items) && b.items.length ? b : call(`/bills/${b.id}`).catch(() => b))))
        .then((list) => { if (alive) setFull(list.map((x, i) => x || bills[i])) })
    }
    return () => { alive = false }
  }, [bills])

  useEffect(() => {
    const onKey = (e) => { if (e.key === "Escape" && !saving) onClose() }
    window.addEventListener("keydown", onKey)
    return () => window.removeEventListener("keydown", onKey)
  }, [saving, onClose])

  const total = full.reduce((s, b) => s + (Number(b.total) || 0), 0)
  const label = (m) => (m === "Cash" ? t("bills.cash", "Cash") : m === "UPI" ? "UPI" : t("bills.card", "Card"))
  const when = (d) => {
    if (!d) return ""
    const locale = i18n.language === "hi" ? "hi-IN" : i18n.language === "mr" ? "mr-IN" : "en-IN"
    return new Date(d).toLocaleString(locale, { day: "numeric", month: "short", hour: "numeric", minute: "2-digit" })
  }

  const collect = async (mode) => {
    if (saving) return
    setSaving(mode)
    try {
      for (const b of full) await saveBillPayment(b.id, mode)
      window.dispatchEvent(new CustomEvent("slipzo_bill_printed", { detail: {} })) // rooms, History and dashboard refresh
      toast.success(t("payPrompt.savedPaid", "Payment saved: {{mode}}", { mode: label(mode) }))
      onClose()
    } catch (err) {
      toast.error(err?.detail || err?.message || t("payPrompt.failed", "Could not save the payment. Please try again."))
    } finally {
      setSaving(null)
    }
  }

  const modes = collectModes()
  return createPortal(
    <div className="pcp-backdrop" role="presentation" onMouseDown={(e) => { if (e.target === e.currentTarget && !saving) onClose() }}>
      <div className="pcp-sheet pbm-sheet" role="dialog" aria-modal="true" aria-labelledby="pbm-title">
        <button type="button" className="pcp-close" onClick={onClose} disabled={Boolean(saving)} aria-label={t("common.close", "Close")}>
          <X size={18} />
        </button>
        <div className="pcp-head">
          <span className="pcp-eyebrow">{t("payPrompt.pending", "Payment pending")}{place ? ` · ${place}` : ""}</span>
          <h2 id="pbm-title">{t("payPrompt.billItems", "Bill items")}</h2>
        </div>

        <div className="pbm-bills">
          {full.map((b) => {
            const items = Array.isArray(b.items) ? b.items : []
            const discount = Number(b.discount) || 0
            return (
              <section key={b.id} className="pbm-bill">
                <div className="pbm-meta">
                  <span>#{b.number}</span>
                  <span>{when(b.created_at)}</span>
                </div>
                {items.length ? (
                  <ul className="pbm-items">
                    {items.map((it, i) => (
                      <li key={it.id || i}>
                        <span className="pbm-name">{tDb(it.name || "")}</span>
                        <span className="pbm-qty">{formatNum(lineQty(it))} × {money(lineRate(it))}</span>
                        <span className="pbm-amt">{money(lineAmount(it))}</span>
                      </li>
                    ))}
                  </ul>
                ) : (
                  <p className="pbm-loading">{t("common.loading", "Loading...")}</p>
                )}
                {discount > 0 && (
                  <div className="pbm-row"><span>{t("bills.discount", "Discount")}</span><span>−{money(discount)}</span></div>
                )}
                {full.length > 1 && (
                  <div className="pbm-row"><span>{t("bills.total", "Total")}</span><b>{money(b.total)}</b></div>
                )}
              </section>
            )
          })}
        </div>

        <div className="pbm-total">
          <span>{t("payPrompt.dueTotal", "Amount due")}</span>
          <strong>{money(total)}</strong>
        </div>

        <p className="pcp-q">{t("payPrompt.collectBy", "Collect payment by")}</p>
        <div className={`pcp-modes n${modes.length}`}>
          {modes.map((m) => {
            const Icon = PAY_ICON[m]
            return (
              <button key={m} type="button" className="pcp-mode" onClick={() => collect(m)} disabled={Boolean(saving)}>
                <Icon size={22} />
                <span>{saving === m ? t("payPrompt.saving", "Saving...") : label(m)}</span>
              </button>
            )
          })}
        </div>
        {onOpenRoom && (
          <button type="button" className="pcp-later" onClick={onOpenRoom} disabled={Boolean(saving)}>
            <DoorOpen size={17} />
            <span>{t("payPrompt.openRoom", "Open room for a new order")}</span>
          </button>
        )}
      </div>
    </div>,
    document.body
  )
}

export default PendingBillModal
