import { ShoppingBag, BedDouble, Utensils, ConciergeBell, Clock, Sparkles } from "lucide-react"
import { money, saneAmount, getTableDisplayName } from "../../lib/utils"
import { useTranslation } from "react-i18next"
import { useDbTranslation } from "../../lib/translator"

/**
 * TableCard Component
 * Displays individual restaurant dining table status, active items count, and order subtotal.
 */
// pending: { total, count } when a printed bill of this room or table is not paid yet ("Not collected yet" after printing)
export function TableCard({ table, onSelectTable, isOpening = false, asRoom = false, pending = null }) {
  const { t } = useTranslation()
  const { formatNum } = useDbTranslation()

  let currentItems = []
  if (Array.isArray(table.current_items)) {
    currentItems = table.current_items
  } else if (typeof table.current_items === "string") {
    try {
      const parsed = JSON.parse(table.current_items)
      if (Array.isArray(parsed)) currentItems = parsed
    } catch (_) {}
  }

  const isOccupied = table.status === "OCCUPIED" || currentItems.length > 0
  const itemsCount = currentItems.reduce((sum, it) => {
    const q = Number(it.quantity !== undefined ? it.quantity : (it.qty !== undefined ? it.qty : 1))
    return sum + (isNaN(q) || q <= 0 ? 1 : q)
  }, 0)

  const computedTotal = currentItems.reduce((sum, it) => {
    const q = Number(it.quantity !== undefined ? it.quantity : (it.qty !== undefined ? it.qty : 1)) || 1
    const r = saneAmount(it.rate !== undefined ? it.rate : (it.price !== undefined ? it.price : 0), 1e6)
    return sum + (q * r)
  }, 0)

  const totalAmount = saneAmount(table.total_amount) || computedTotal

  const name = getTableDisplayName(table, t, formatNum)
  // used and not cleaned yet: not ready for the next guest
  const notReady = Boolean(table.needs_cleaning) && !isOccupied
  const since = table.cleaning_since
    ? new Date(table.cleaning_since).toLocaleTimeString(undefined, { hour: "numeric", minute: "2-digit" })
    : ""

  // Hotel: a room card. Vacant rooms show what can go on the room's bill (food, services); an occupied room shows its
  // running bill. Same colours as the tables: white with a blue edge when free, blue when occupied.
  if (asRoom) {
    const itemsText = `${formatNum(itemsCount)} ${itemsCount === 1 ? t("history.item", "item") : t("history.items", "items")}`
    return (
      <button
        type="button"
        className={`rm-card ${isOccupied ? "busy" : "free"}${pending && !isOccupied ? " pending" : notReady ? " not-ready" : ""}${isOpening ? " opening" : ""}`}
        onClick={() => onSelectTable(table)}
        data-testid={`table-card-${table.table_number}`}
        title={isOccupied ? t("tables.viewOrder", "View Bill") : t("tables.openTable", "Open Table")}
      >
        <span className="rm-head">
          <span className="rm-icon" aria-hidden="true"><BedDouble size={18} /></span>
          <span className="rm-status"><i className="rm-dot" aria-hidden="true" />
            {isOccupied ? t("tables.roomOccupied", "Occupied") : pending ? t("common.pending", "Pending") : notReady ? t("tables.notReady", "Not ready") : t("tables.roomVacant", "Vacant")}
          </span>
        </span>
        <span className="rm-name">{name}</span>
        {pending && !isOccupied ? (
          <span className="rm-bill">
            <span className="rm-amount">{money(pending.total)}</span>
            <span className="rm-items"><Clock size={12} aria-hidden="true" />{t("payPrompt.due", "due")}</span>
          </span>
        ) : notReady ? (
          <span className="rm-clean">
            <Sparkles size={13} aria-hidden="true" />
            {since ? t("tables.cleaningSince", "Needs cleaning · since {{time}}", { time: since }) : t("tables.needsCleaning", "Needs cleaning")}
          </span>
        ) : isOccupied ? (
          <span className="rm-bill">
            <span className="rm-amount">{money(totalAmount)}</span>
            <span className="rm-items"><ShoppingBag size={12} aria-hidden="true" />{itemsText}</span>
          </span>
        ) : (
          <span className="rm-offer">
            <span><Utensils size={12} aria-hidden="true" />{t("tables.roomFood", "Food")}</span>
            <span><ConciergeBell size={12} aria-hidden="true" />{t("tables.roomServices", "Services")}</span>
          </span>
        )}
      </button>
    )
  }

  // Floor-plan view: the table seen from above with its chairs. Every table is round.
  // A free table is white with a green edge; an occupied one is blue with the bill amount on it.
  return (
    <button
      type="button"
      className={`fp-table ${isOccupied ? "busy" : "free"}${pending && !isOccupied ? " pending" : notReady ? " not-ready" : ""} round${isOpening ? " opening" : ""}`}
      onClick={() => onSelectTable(table)}
      data-testid={`table-card-${table.table_number}`}
      title={isOccupied ? t("tables.viewOrder", "View Bill") : t("tables.openTable", "Open Table")}
    >
      <span className="fp-seat-area" aria-hidden="true">
        <i className="fp-chair top" />
        <i className="fp-chair bottom" />
        <i className="fp-chair left" />
        <i className="fp-chair right" />
      </span>
      <span className="fp-top">
        <span className="fp-name">{name}</span>
        {isOccupied
          ? <span className="fp-amount">{money(totalAmount)}</span>
          : pending
            ? <span className="fp-amount">{money(pending.total)}</span>
            : notReady
              ? <span className="fp-free fp-notready"><Sparkles size={11} aria-hidden="true" />{t("tables.notReady", "Not ready")}</span>
              : <span className="fp-free"><i className="fp-dot" aria-hidden="true" />{t("tables.available", "Available")}</span>}
      </span>
      {isOccupied && (
        <span className="fp-meta">
          <ShoppingBag size={12} aria-hidden="true" />
          {formatNum(itemsCount)} {itemsCount === 1 ? t("history.item", "item") : t("history.items", "items")}
        </span>
      )}
    </button>
  )
}
