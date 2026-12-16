import { useEffect, useState } from "react"
import { parseSplitPayment } from "../../lib/paymentModes"
import { cropLogo } from "../../lib/printerService"
import { seatLine } from "../../lib/roomLabels"
import "./SimpleBluetoothReceiptPreview.css"

const formatAmount = (value) => `Rs.${(Math.round((Number(value) || 0) * 100) / 100).toFixed(2)}`

const formatQuantity = (item) => {
  const quantity = Math.round((Number(item.qty ?? item.quantity) || 0) * 1000) / 1000
  const units = { kg: "kg", g: "g", l: "L", ml: "ml", m: "m", dozen: "dozen" }
  const unit = units[String(item.unit || "").toLowerCase()]
  return unit ? `${quantity} ${unit}` : String(quantity)
}

// The logo with its blank edges cut off, as the printer prints it (the picture as it is when its pixels cannot be read)
function useTrimmedLogo(src) {
  const [trimmed, setTrimmed] = useState({ src: "", url: "" })
  useEffect(() => {
    if (!src) return undefined
    let live = true
    const img = new Image()
    img.crossOrigin = "anonymous"
    img.onload = () => {
      const cv = cropLogo(img)
      let url = ""
      try { url = cv ? cv.toDataURL("image/png") : "" } catch { url = "" }
      if (live) setTrimmed({ src, url })
    }
    img.src = src
    return () => { live = false }
  }, [src])
  return trimmed.src === src && trimmed.url ? trimmed.url : src
}

// What the 58 mm Bluetooth printer prints: buildBluetoothReceipt in lib/printerService.js is the paper copy. Change the two together.
export function SimpleBluetoothReceiptPreview({ data = {} }) {
  const items = Array.isArray(data.items) ? data.items : []
  const payment = String(data.payment || "Cash")
  const paid = !/credit/i.test(payment)
  const split = parseSplitPayment(payment)
  const logoSrc = useTrimmedLogo(data.logo_url || data.logo || "")

  return (
    <article className="simple-bt-receipt" aria-label="Bluetooth receipt preview">
      <header className="simple-bt-receipt-header">
        {/* the shop logo, as the printer prints it: centred above the name, in black and white */}
        {logoSrc && (
          <img className="simple-bt-receipt-logo" src={logoSrc} alt="" onError={(e) => { e.currentTarget.style.display = "none" }} />
        )}
        <strong>{data.shopName || "Shop"}</strong>
        {data.address && <span>{data.address}</span>}
        {data.phone && <span>Ph: {data.phone}</span>}
        {data.gst && <span>GSTIN: {data.gst}</span>}
      </header>

      <div className="simple-bt-receipt-meta">
        {data.invoiceNo && <span>#{data.invoiceNo}</span>}
        {seatLine(data.tableNumber) && <span>{seatLine(data.tableNumber)}</span>}
        {data.date && <span>{data.date}</span>}
        {data.customerName && (
          <span>
            {data.customerName}{data.customerPhone ? ` (${data.customerPhone})` : ""}
          </span>
        )}
      </div>

      <section className="simple-bt-receipt-items">
        {items.map((item, index) => {
          const rate = Number(item.rate ?? item.price ?? 0)
          const quantity = Number(item.qty ?? item.quantity) || 0
          const total = item.total ?? quantity * rate
          return (
            <div className="simple-bt-receipt-item" key={`${item.name || "item"}-${index}`}>
              <span className="simple-bt-receipt-item-name">{item.name || "Item"}</span>
              <div className="simple-bt-receipt-item-detail">
                <span>{formatQuantity(item)} x {formatAmount(rate)}</span>
                <span>{formatAmount(total)}</span>
              </div>
            </div>
          )
        })}
      </section>

      <div className="simple-bt-receipt-totals">
        <div><span>Subtotal ({items.length} items)</span><span>{formatAmount(data.subtotal)}</span></div>
        {Number(data.discount) > 0 && (
          <div><span>Discount</span><span>-{formatAmount(data.discount)}</span></div>
        )}
        {data.showGstOnBill && Number(data.gstSummary?.gst) > 0 && (
          <>
            <div><span>Incl. CGST</span><span>{formatAmount(data.gstSummary.cgst)}</span></div>
            <div><span>Incl. SGST</span><span>{formatAmount(data.gstSummary.sgst)}</span></div>
          </>
        )}
        <div className="simple-bt-receipt-total"><strong>TOTAL</strong><strong>{formatAmount(data.total)}</strong></div>
      </div>

      <div className="simple-bt-receipt-payment">
        <div><span>Payment</span><span>{split ? "Split" : payment}{paid ? " (PAID)" : ""}</span></div>
        {split?.map((part) => (
          <div key={part.mode}><span>&nbsp;&nbsp;{part.mode}</span><span>{formatAmount(part.amount)}</span></div>
        ))}
      </div>
      <footer>{data.footer || "Thank you! Visit again."}</footer>
    </article>
  )
}
