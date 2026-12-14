import { useState } from "react"
import { useTranslation } from "react-i18next"
import { X, Printer, Copy, Check, Barcode as BarcodeIcon, Tag } from "lucide-react"
import { Code128Barcode } from "../../lib/code128"
import { printBarcodeLabel, LABEL_FORMATS } from "../../lib/printBarcodeLabel"
import { printerHasDevice, printBarcodeOnBluetooth } from "../../lib/printerService"
import { usePrinter } from "../../hooks/usePrinter"
import { useToast } from "./Toast"
import { PrinterPanel } from "./PrinterPanel"
import { usePageScrollLock } from "../../hooks/usePageScrollLock"

export function BarcodeModal({ item, isOpen, onClose }) {
  const { t } = useTranslation()
  const [labelSize, setLabelSize] = useState("50x25mm")
  const [copies, setCopies] = useState(1)
  const [copied, setCopied] = useState(false)
  const [isPrinting, setIsPrinting] = useState(false)
  const printerState = usePrinter()
  const { success: toastSuccess, error: toastError } = useToast()

  usePageScrollLock(Boolean(isOpen && item))

  if (!isOpen || !item) return null

  const barcodeValue = item.barcode || "SLP-000001"
  const itemName = item.name || "Menu Item"
  // the preview shows the number only when the label has it (58 mm labels are bars only; Bluetooth always prints 58 mm)
  const onBluetooth = printerState.mode === "bluetooth" && printerHasDevice()
  const labelHasNumber = !onBluetooth && LABEL_FORMATS[labelSize]?.showText !== false

  const handleCopyBarcode = () => {
    if (navigator?.clipboard?.writeText) {
      navigator.clipboard.writeText(barcodeValue)
      setCopied(true)
      toastSuccess(t("barcode.copiedClip", "Copied \"{{code}}\" to clipboard", { code: barcodeValue }))
      setTimeout(() => setCopied(false), 2000)
    }
  }

  const handlePrint = async () => {
    const numCopies = parseInt(copies, 10) || 1

    if (printerState.mode === "bluetooth" && printerHasDevice()) {
      setIsPrinting(true)
      try {
        await printBarcodeOnBluetooth(item, { copies: numCopies })
        toastSuccess(t("barcode.printed", "Barcode label printed successfully"))
      } catch (err) {
        toastError(err?.message || t("barcode.printFailed", "Could not print the barcode label"))
      } finally {
        setIsPrinting(false)
      }
      return
    }

    printBarcodeLabel(item, {
      labelSize,
      copies: numCopies
    })
  }

  return (
    <div
      style={{
        position: "fixed",
        top: 0,
        left: 0,
        right: 0,
        bottom: 0,
        backgroundColor: "rgba(15, 23, 42, 0.65)",
        backdropFilter: "blur(4px)",
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
        zIndex: 9999,
        padding: "1rem"
      }}
      onClick={onClose}
    >
      <div
        style={{
          background: "#ffffff",
          borderRadius: "16px",
          width: "100%",
          maxWidth: "440px",
          // never taller than the window: the middle scrolls, the title and the buttons stay in view
          maxHeight: "100%",
          display: "flex",
          flexDirection: "column",
          boxShadow: "0 25px 50px -12px rgba(0, 0, 0, 0.25)",
          overflow: "hidden",
          border: "1px solid #e2e8f0",
          animation: "modalFadeIn 0.2s ease-out"
        }}
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div
          style={{
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
            padding: "0.65rem 1rem",
            flex: "none",
            borderBottom: "1px solid #f1f5f9",
            background: "#f8fafc"
          }}
        >
          <div style={{ display: "flex", alignItems: "center", gap: "0.5rem" }}>
            <div
              style={{
                width: "32px",
                height: "32px",
                borderRadius: "8px",
                background: "#e0f2fe",
                color: "#0284c7",
                display: "flex",
                alignItems: "center",
                justifyContent: "center"
              }}
            >
              <BarcodeIcon size={18} />
            </div>
            <div>
              <h3 style={{ fontSize: "1rem", fontWeight: "700", color: "#0f172a", margin: 0 }}>
                {t("barcode.title", "Item Barcode Label")}
              </h3>
              <p style={{ fontSize: "0.78rem", color: "#64748b", margin: 0 }}>
                {itemName}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            style={{
              background: "transparent",
              border: "none",
              cursor: "pointer",
              padding: "6px",
              color: "#64748b",
              borderRadius: "8px",
              display: "flex",
              alignItems: "center",
              justifyContent: "center"
            }}
          >
            <X size={18} />
          </button>
        </div>

        {/* Body */}
        <div style={{ padding: "0.8rem 1rem 0", overflowY: "auto", minHeight: 0 }}>
          {/* Label Card Preview */}
          <div
            style={{
              background: "#ffffff",
              border: "2px solid #0f172a",
              borderRadius: "10px",
              padding: "0.6rem",
              textAlign: "center",
              boxShadow: "0 4px 6px -1px rgba(0, 0, 0, 0.05)",
              marginBottom: "0.65rem",
              position: "relative"
            }}
          >
            {/* Render Code 128 Barcode */}
            <div style={{ display: "flex", justifyContent: "center" }}>
              <Code128Barcode value={barcodeValue} height={60} barWidth={3} showText={labelHasNumber} style={{ padding: 0, border: "none" }} />
            </div>
          </div>

          {/* Quick Barcode Value & Copy Row */}
          <div
            style={{
              display: "flex",
              alignItems: "center",
              justifyContent: "space-between",
              background: "#f8fafc",
              padding: "0.35rem 0.5rem 0.35rem 0.75rem",
              borderRadius: "8px",
              border: "1px solid #e2e8f0",
              marginBottom: "0.65rem"
            }}
          >
            <div style={{ display: "flex", alignItems: "center", gap: "0.5rem" }}>
              <Tag size={15} style={{ color: "#0284c7" }} />
              <span style={{ fontSize: "0.82rem", color: "#64748b" }}>{t("barcode.code", "Code:")}</span>
              <strong style={{ fontFamily: "monospace", fontSize: "0.92rem", color: "#0f172a" }}>
                {barcodeValue}
              </strong>
            </div>

            <button
              type="button"
              onClick={handleCopyBarcode}
              style={{
                display: "inline-flex",
                alignItems: "center",
                gap: "0.3rem",
                fontSize: "0.78rem",
                fontWeight: "600",
                padding: "0.3rem 0.65rem",
                borderRadius: "6px",
                border: "1px solid #cbd5e1",
                background: copied ? "#f0fdf4" : "#ffffff",
                color: copied ? "#16a34a" : "#334155",
                cursor: "pointer"
              }}
            >
              {copied ? <Check size={13} /> : <Copy size={13} />}
              {copied ? t("barcode.copied", "Copied") : t("barcode.copy", "Copy")}
            </button>
          </div>

          {/* Label Print Size & Copies Config */}
          <div style={{ display: "grid", gridTemplateColumns: "2fr 1fr", gap: "0.75rem", marginBottom: "0.65rem" }}>
            <div>
              <label style={{ display: "block", fontSize: "0.78rem", fontWeight: "600", color: "#475569", marginBottom: "0.2rem" }}>
                {t("barcode.format", "Label Format")}
              </label>
              <select
                value={labelSize}
                onChange={(e) => setLabelSize(e.target.value)}
                style={{
                  width: "100%",
                  padding: "0.4rem 0.75rem",
                  borderRadius: "8px",
                  border: "1px solid #cbd5e1",
                  fontSize: "0.85rem",
                  background: "#ffffff",
                  color: "#0f172a",
                  fontWeight: "500"
                }}
              >
                {Object.values(LABEL_FORMATS).map((fmt) => (
                  <option key={fmt.id} value={fmt.id}>
                    {fmt.name}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label style={{ display: "block", fontSize: "0.78rem", fontWeight: "600", color: "#475569", marginBottom: "0.2rem" }}>
                {t("barcode.copies", "Copies")}
              </label>
              <select
                value={copies}
                onChange={(e) => setCopies(Number(e.target.value))}
                style={{
                  width: "100%",
                  padding: "0.4rem 0.75rem",
                  borderRadius: "8px",
                  border: "1px solid #cbd5e1",
                  fontSize: "0.85rem",
                  background: "#ffffff",
                  color: "#0f172a",
                  fontWeight: "500"
                }}
              >
                <option value={1}>1 Copy</option>
                <option value={2}>{t("barcode.copiesN", "{{n}} Copies", { n: 2 })}</option>
                <option value={5}>{t("barcode.copiesN", "{{n}} Copies", { n: 5 })}</option>
                <option value={10}>{t("barcode.copiesPage", "{{n}} Copies (Single A4 Page)", { n: 10 })}</option>
                <option value={15}>{t("barcode.copiesPage", "{{n}} Copies (Single A4 Page)", { n: 15 })}</option>
                <option value={20}>{t("barcode.copiesPage", "{{n}} Copies (Single A4 Page)", { n: 20 })}</option>
                <option value={24}>{t("barcode.copiesSheet", "{{n}} Copies (Full A4 Sheet)", { n: 24 })}</option>
                <option value={30}>{t("barcode.copiesSheet", "{{n}} Copies (Full A4 Sheet)", { n: 30 })}</option>
              </select>
            </div>
          </div>

          {/* Receipt rolls print at the right size only when the printer's paper is the roll, not A4.
              Over Bluetooth there is no print window, so nothing to set */}
          {!onBluetooth && LABEL_FORMATS[labelSize]?.kind === "roll" && (
            <div
              style={{
                margin: "0 0 0.65rem",
                padding: "0.5rem 0.7rem",
                borderRadius: "8px",
                background: "#f0f9ff",
                border: "1px solid #bae6fd",
                color: "#075985",
                fontSize: "0.78rem",
                lineHeight: 1.45
              }}
            >
              {t("barcode.rollHint", "In the print window open More settings and set Margins to Default and Scale to Default. That removes the date and web address, and the labels print centred on your {{w}} roll. Your browser remembers this.", { w: labelSize })}
            </div>
          )}

          <PrinterPanel compact />
        </div>

        {/* Action Buttons */}
        <div style={{ padding: "0.65rem 1rem 0.8rem", flex: "none" }}>
          <div style={{ display: "flex", gap: "0.75rem" }}>
            <button
              type="button"
              onClick={handlePrint}
              disabled={isPrinting}
              style={{
                flex: 1,
                display: "inline-flex",
                alignItems: "center",
                justifyContent: "center",
                gap: "0.5rem",
                padding: "0.6rem 1rem",
                borderRadius: "10px",
                border: "none",
                background: "linear-gradient(135deg, #0284c7 0%, #0369a1 100%)",
                color: "#ffffff",
                fontSize: "0.92rem",
                fontWeight: "700",
                cursor: "pointer",
                boxShadow: "0 4px 12px rgba(2, 132, 199, 0.25)"
              }}
            >
              <Printer size={18} /> {t("barcode.print", "Print Barcode Label")}
            </button>

            <button
              type="button"
              onClick={onClose}
              style={{
                padding: "0.6rem 1rem",
                borderRadius: "10px",
                border: "1px solid #cbd5e1",
                background: "#f8fafc",
                color: "#475569",
                fontSize: "0.9rem",
                fontWeight: "600",
                cursor: "pointer"
              }}
            >
              {t("barcode.close", "Close")}
            </button>
          </div>
        </div>
      </div>
    </div>
  )
}
