import { useEffect, useState, useMemo } from "react"
import { ArrowLeft, Printer, Download, User } from "lucide-react"
import { useTranslation } from "react-i18next"
import { useDbTranslation } from "../lib/translator"
import { 
  call, 
  money, 
  cleanTextLines, 
  canPrintFree, 
  getActivePlanDetails, 
  incrementFreePrintCount, 
  getCurrentUserKey, 
  findTemplateMatch,
  removeCachedData,
  invalidateApiCache,
  resetSingleStoredTable,
  getCachedData,
  receiptFooter
} from "../lib/utils"
import { printReceiptElement } from "../lib/printReceipt"
import { usePrinter } from "../hooks/usePrinter"
import { printerHasDevice, connectPrinter, printOnBluetooth, PrinterError } from "../lib/printerService"
import { explainPrinterError } from "../lib/printerErrors"
import { PrinterPanel } from "./common/PrinterPanel"
import { chargeAndSavePdf, hasCredits, spendPrintCredit, printWithHelper } from "../lib/directPrint"
import { claimPrint, releasePrint, markBillPrinted } from "../lib/printClaim"
import { ReceiptSkeleton, ButtonLoader } from "./common/Skeleton"
import { useToast } from "./common/Toast"
import { BUILTIN_TEMPLATES } from "./Templates"
import { RealisticReceiptView } from "./RealisticReceiptView"
import { SimpleBluetoothReceiptPreview } from "./common/SimpleBluetoothReceiptPreview"
import Swal from "sweetalert2"

export function Reprint({ billId, setView, requireAuth, user }) {
  const { t } = useTranslation()
  const { tDb, formatNum, lang } = useDbTranslation()
  const [bill, setBill] = useState(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState(null)
  const [isPrinting, setIsPrinting] = useState(false)

  const { success, error: toastError, info: toastInfo } = useToast()
  const printerState = usePrinter()

  const actualBillId = sessionStorage.getItem("slipzo-reprint-id") || billId

  const handleBack = () => {
    const origin = sessionStorage.getItem("slipzo-print-origin") || "history"
    setView(origin)
  }

  useEffect(() => {
    const loadBill = async () => {
      try {
        setLoading(true)
        if (!actualBillId) {
          setError(t("reprint.noBill", "No bill selected"))
          return
        }
          // always fresh: another device may have changed or printed it
          const data = await call(`/bills/${actualBillId}`, { noCache: true })
          if (data && typeof data === "object") {
            let parsedItems = data.items
            if (typeof parsedItems === "string") {
              try { parsedItems = JSON.parse(parsedItems) } catch(e) { parsedItems = [] }
            }
            if (!Array.isArray(parsedItems)) parsedItems = []
            setBill({ ...data, items: parsedItems })
          } else {
            setBill(null)
          }
      } catch (err) {
        console.error("Failed to load bill:", err)
        setError(err.message || "Failed to load bill")
      } finally {
        setLoading(false)
      }
    }

    loadBill()
  }, [actualBillId])

  const [printFormat, setPrintFormat] = useState(() => {
    const saved = localStorage.getItem("slipzo_print_settings")
    if (saved) {
      try {
        const parsed = JSON.parse(saved)
        if (parsed.pageWidth) {
          if (parsed.pageWidth === "55mm" || parsed.pageWidth === "55") return "55mm"
          if (parsed.pageWidth === "80mm" || parsed.pageWidth === "80") return "80mm"
          if (parsed.pageWidth === "a4") return "a4"
        }
      } catch (_) { }
    }
    return "80mm"
  })

  const handleFormatChange = (fmt) => {
    setPrintFormat(fmt)
    const saved = localStorage.getItem("slipzo_print_settings")
    let settings = {}
    if (saved) {
      try { settings = JSON.parse(saved) } catch (_) { }
    }
    settings.pageWidth = fmt
    localStorage.setItem("slipzo_print_settings", JSON.stringify(settings))
  }

  // Set default print format based on bill template width
  useEffect(() => {
    if (bill) {
      const matched = findTemplateMatch(BUILTIN_TEMPLATES, bill.template_id) || 
                      findTemplateMatch(BUILTIN_TEMPLATES, bill.template_name)
      const width = String(bill.template_width || matched?.width || "").trim().toLowerCase()
      if (width === "58mm" || width === "55mm" || width === "55" || width === "58") {
        setPrintFormat("55mm")
      } else if (width === "a4" || width === "full") {
        setPrintFormat("a4")
      } else if (width === "80mm" || width === "80") {
        setPrintFormat("80mm")
      }
    }
  }, [bill])

  // Resolve template object and populated preview data for dynamic realistic rendering
  const templateForView = useMemo(() => {
    if (!bill) return null
    const matched = findTemplateMatch(BUILTIN_TEMPLATES, bill.template_id) || 
                    findTemplateMatch(BUILTIN_TEMPLATES, bill.template_name) || 
                    BUILTIN_TEMPLATES[0]

    const itemsList = Array.isArray(bill.items)
      ? bill.items.map((it) => {
          const qty = Number(it.quantity !== undefined ? it.quantity : (it.qty !== undefined ? it.qty : 0))
          const rate = Number(it.rate !== undefined ? it.rate : (it.price !== undefined ? it.price : 0))
          const tot = Number(it.total !== undefined ? it.total : (it.amount !== undefined ? it.amount : (qty * rate)))
          return {
            name: it.name || "Item",
            qty,
            rate,
            unit: it.unit || "",
            total: tot
          }
        })
      : []

    const formattedDate = bill.created_at
      ? new Date(bill.created_at).toLocaleDateString(lang === "mr" ? "mr-IN" : lang === "hi" ? "hi-IN" : "en-IN", {
          day: "2-digit",
          month: "short",
          year: "numeric",
          hour: "2-digit",
          minute: "2-digit"
        })
      : ""

    return {
      ...matched,
      id: matched.id,
      templateId: matched.templateId,
      name: bill.template_name || matched.name,
      width: printFormat === "a4" ? "a4" : (printFormat === "55mm" ? "55mm" : "80mm"),
      footer: receiptFooter(getCachedData("/shop"), bill.footer || matched.footer).footer,
      previewData: {
        shopName: bill.shop_name || "BillQT Mart",
        // the shop's logo at the top of the receipt (from the shop profile)
        logo_url: bill.shop_logo || (getCachedData("/shop") || {}).logo_url || "",
        address: bill.shop_address || "",
        phone: bill.shop_phone || "",
        gst: bill.gst || bill.gstin || "",
        tableNumber: bill.table_number || "",
        customerName: bill.customer_name || "",
        customerPhone: bill.customer_phone || "",
        invoiceNo: bill.number || "",
        date: formattedDate,
        items: itemsList,
        subtotal: Number(bill.subtotal || 0),
        discount: Number(bill.discount || 0),
        taxRate: 0,
        tax: 0,
        total: Number(bill.total || (Number(bill.subtotal || 0) - Number(bill.discount || 0))),
        payment: bill.payment_mode || "Cash",
        upiId: bill.upi_id || (getCachedData("/shop") || {}).upi_id || "",
        ...receiptFooter(getCachedData("/shop"), bill.footer || matched.footer)
      }
    }
  }, [bill, printFormat, lang])

  // firstPrint: the bill had not printed before. A copy of an older bill leaves its table alone: new customers may sit there.
  const handleFinalizePrint = (printedBillId, printedBill, firstPrint = true) => {
    if (printedBillId) {
      markBillPrinted(printedBillId).catch(() => {})
    }

    // The server frees the table of this bill (and only when it still holds this bill's order). Other bills of the same
    // table, which another worker may have waiting, are left alone.
    const tableLabel = printedBill?.table_number || printedBill?.table
    if (tableLabel && firstPrint) {
      // Invalidate table caches
      removeCachedData("/restaurant/tables")
      removeCachedData("/tables")
      invalidateApiCache("restaurant")
      invalidateApiCache("tables")

      // Reset table in localStorage
      resetSingleStoredTable(user, tableLabel)
    }

    // Dispatch global event
    window.dispatchEvent(
      new CustomEvent("slipzo_bill_printed", {
        detail: {
          id: printedBillId,
          billId: printedBillId,
          table_number: tableLabel,
          bill: printedBill
        }
      })
    )
  }

  const handlePrinterProblem = async (err) => {
    const action = await explainPrinterError(err)
    if (action === "browser") return printReceipt("browser")
    if (action === "retry") return printReceipt("bluetooth")
    if (action === "connect" || action === "show_all") {
      try {
        await connectPrinter({ showAllDevices: action === "show_all" })
      } catch (e) {
        return handlePrinterProblem(e)
      }
      return printReceipt("bluetooth")
    }
    return null
  }

  const printReceipt = async (viaOverride) => {
    if (isPrinting) return
    const via = viaOverride || (printerState.mode === "bluetooth" ? "bluetooth" : "browser")
    if (via === "bluetooth" && !printerHasDevice()) {
      try {
        await connectPrinter()
      } catch (err) {
        return handlePrinterProblem(err)
      }
    }
    setIsPrinting(true)

    const userAuthKey = getCurrentUserKey(user)

    if (!(user ? await hasCredits(userAuthKey) : canPrintFree(userAuthKey))) {
      const plan = getActivePlanDetails(userAuthKey)
      if (plan?.isFreeTier) {
        window.dispatchEvent(new CustomEvent("slipzo-show-free-reward-expired", { detail: { force: true } }))
      } else {
        Swal.fire({
          title: t("bills.quotaTitle", "Print Quota Limit Reached"),
          text: t("bills.quotaText", "You have used all available prints in your plan. Please view pricing plans to add print credits."),
          icon: "warning",
          confirmButtonText: t("bills.viewPlans", "View Pricing Plans"),
          confirmButtonColor: "#0284c7"
        }).then(() => {
          setView?.("pricing")
        })
      }
      setIsPrinting(false)
      return
    }

    // one device at a time prints a bill
    const claim = user ? await claimPrint({ billId: actualBillId, firstPrint: Number(bill?.is_saved) !== 0, user }) : { ok: true }
    if (!claim.ok) {
      if (claim.quota) {
        Swal.fire({
          title: t("reprint.quotaReached", "Print Quota Reached"),
          text: t("reprint.noCredits", "No print credits available"),
          icon: "warning",
          confirmButtonText: t("reprint.viewPlans", "View Plans"),
          confirmButtonColor: "#0284c7"
        }).then((r) => { if (r.isConfirmed) setView?.("pricing") })
      }
      setIsPrinting(false)
      return
    }
    const firstPrint = claim.printed === undefined ? true : !claim.printed
    let finished = false
    let printerProblem = null

    try {
      const fallbackBrowser58 = via === "browser" && printerState.mode === "bluetooth"
      const browserWidth = fallbackBrowser58 ? "58mm" : (printFormat === "55mm" ? "55mm" : (printFormat === "a4" ? "a4" : "80mm"))

      if (user) {
        let result
        if (via === "bluetooth") {
          await printOnBluetooth(templateForView?.previewData)
          result = { printed: true }
        } else {
          result = fallbackBrowser58 ? null : await printWithHelper(templateForView?.previewData, browserWidth)
          if (!result) result = await printReceiptElement("receipt-to-print", {
            pageWidth: browserWidth,
            fallback58mm: fallbackBrowser58
          })
        }
        if (!result?.printed) {
          if (result?.cancelled) toastInfo(t("bills.printCancelled", "Print cancelled. Nothing was printed."))
          return
        }

        // Finalize print and reset table to AVAILABLE if table bill
        finished = true
        // it printed: only now the credit is used (a cancelled print costs nothing)
        await spendPrintCredit(user, actualBillId)
        handleFinalizePrint(actualBillId, bill, firstPrint)

        success(t("bills.printedSuccess", "Printed successfully!"))
      } else {
        let result
        if (via === "bluetooth") {
          await printOnBluetooth(templateForView?.previewData)
          result = { printed: true }
        } else {
          result = fallbackBrowser58 ? null : await printWithHelper(templateForView?.previewData, browserWidth)
          if (!result) result = await printReceiptElement("receipt-to-print", {
            pageWidth: browserWidth,
            fallback58mm: fallbackBrowser58
          })
        }
        if (!result?.printed) {
          if (result?.cancelled) toastInfo(t("bills.printCancelled", "Print cancelled. Nothing was printed."))
          return
        }
        incrementFreePrintCount(userAuthKey)
        handleFinalizePrint(actualBillId, bill)
        success(t("bills.printedSuccess", "Printed successfully!"))
      }
    } catch (err) {
      if (err instanceof PrinterError) {
        printerProblem = err
      } else {
        console.error("Printing failed:", err)
        toastError?.("Printing failed. Please check printer connection.")
      }
    } finally {
      if (user && !finished) releasePrint({ billId: actualBillId })
      if (printerProblem) {
        setIsPrinting(false)
      } else {
        setTimeout(() => {
          setIsPrinting(false)
        }, 800)
      }
    }
    if (printerProblem) await handlePrinterProblem(printerProblem)
  }

  const handleDownloadPdf = async () => {
    try {
      // saving a PDF counts as a print and uses a print credit
      await chargeAndSavePdf({
        user,
        elementId: "receipt-to-print",
        pageWidth: printFormat === "55mm" ? "55mm" : (printFormat === "a4" ? "a4" : "80mm"),
        billNumber: bill?.number,
        billId: actualBillId,
        onNeedPlan: () => setView?.("pricing")
      })
    } catch (err) {
      console.error("PDF download failed:", err)
      toastError?.("Failed to generate PDF")
    }
  }

  if (loading) {
    return (
      <div className="page reprint-page fade-in">
        <div className="page-intro">
          <div>
            <p className="eyebrow accent">{t("reprint.saved", "SAVED RECEIPT")}</p>
            <h2>{t("reprint.loading", "Loading Receipt...")}</h2>
          </div>
        </div>
        <div style={{ maxWidth: "380px", margin: "0 auto" }}>
          <ReceiptSkeleton />
        </div>
      </div>
    )
  }

  if (error || !bill) {
    return (
      <div className="page reprint-page fade-in">
        <div className="error-message">{error || "Bill not found"}</div>
        <button
          className="secondary-button"
          onClick={handleBack}
          style={{ marginTop: "1rem" }}
        >
          <ArrowLeft size={16} /> {t("common.back", "Back")}
        </button>
      </div>
    )
  }

  return (
    <div className="page reprint-page fade-in">
      <div className="page-intro">
        <div>
          <p className="eyebrow accent">{t("history.savedReceipt", "SAVED RECEIPT")}</p>
          <h2>{bill.number}</h2>
          <p className="subtle">
            {bill.created_at && new Date(bill.created_at).toLocaleString(lang === "mr" ? "mr-IN" : lang === "hi" ? "hi-IN" : "en-IN", {
              day: "2-digit",
              month: "short",
              year: "numeric",
              hour: "2-digit",
              minute: "2-digit"
            })}
          </p>
        </div>
        <div className="bill-header-actions">
          <button className="secondary-button" onClick={handleBack}>
            <ArrowLeft size={16} /> {t("common.back", "Back")}
          </button>
          <button className="secondary-button" onClick={handleDownloadPdf} style={{ display: "inline-flex", alignItems: "center", gap: "0.35rem" }}>
            <Download size={16} /> PDF
          </button>
          <button className="primary-button" onClick={() => printReceipt()} disabled={isPrinting} data-testid="reprint-print-btn">
            {isPrinting ? <ButtonLoader text={t("bills.printing", "Printing...")} /> : <><Printer size={16} /> {t("bills.print", "Print")}</>}
          </button>
        </div>
      </div>

      <div className="reprint-preview-container" style={{ width: "100%", margin: "0 auto", display: "flex", flexDirection: "column", alignItems: "center" }}>
        <div style={{ width: printFormat === "a4" ? "600px" : "320px", maxWidth: "100%", marginBottom: "0.75rem" }}>
          <PrinterPanel compact />
        </div>
        {printerState.mode !== "bluetooth" && (
        <div className="preview-header" style={{
          display: "flex",
          justifyContent: "space-between",
          alignItems: "center",
          flexWrap: "wrap",
          gap: "8px",
          width: printFormat === "a4" ? "600px" : (printFormat === "80mm" ? "80mm" : "55mm"),
          maxWidth: "100%",
          marginBottom: "0.75rem",
          transition: "width 0.2s ease"
        }}>
          <div className="preview-title-wrap">
            <span className="preview-badge" style={{ fontSize: "0.75rem", fontWeight: 700 }}>
              {templateForView?.name ? `${templateForView.name} • ` : ""}
              {printFormat === "a4" ? "A4 Sheet" : `${printFormat} Thermal`}
            </span>
          </div>
          <div className="print-format-toggle-group" role="group" aria-label={t("reprint.printSize", "Print Size")}>
            <button
              type="button"
              className={`format-toggle-btn ${printFormat === "55mm" ? "active" : ""}`}
              onClick={() => handleFormatChange("55mm")}
              title={t("reprint.t55", "55mm Thermal Roll")}
            >
              55mm
            </button>
            <button
              type="button"
              className={`format-toggle-btn ${printFormat === "80mm" ? "active" : ""}`}
              onClick={() => handleFormatChange("80mm")}
              title={t("reprint.t80", "80mm Thermal Roll")}
            >
              80mm
            </button>
            <button
              type="button"
              className={`format-toggle-btn ${printFormat === "a4" ? "active" : ""}`}
              onClick={() => handleFormatChange("a4")}
              title={t("reprint.tA4", "A4 Standard Document")}
            >
              A4
            </button>
          </div>
        </div>
        )}

        {printerState.mode !== "bluetooth" && printFormat !== "a4" && (
          <div className="preview-tip-box reprint-tip-box" style={{
            fontSize: "0.78rem",
            color: "#64748b",
            background: "#f8fafc",
            border: "1px solid #e2e8f0",
            borderRadius: "8px",
            padding: "0.4rem 0.65rem",
            marginBottom: "0.75rem",
            display: "flex",
            alignItems: "center",
            gap: "0.4rem",
            lineHeight: 1.35,
            width: printFormat === "80mm" ? "80mm" : "55mm",
            maxWidth: "100%",
            boxSizing: "border-box"
          }}>
            <span>💡</span>
            <span>
              <span dangerouslySetInnerHTML={{ __html: t("reprint.tip", "<strong>Tip:</strong> Select POS thermal printer or click <strong>PDF</strong> for exact-fit slip.") }} />
            </span>
          </div>
        )}

        <div className="reprint-receipt-scale-box">
          <div 
            id="receipt-to-print" 
            data-receipt-print-area="true"
            className={`receipt-preview-content receipt-print-area format-${printFormat}`}
            style={{
              background: "#ffffff",
              border: "1px solid #cbd5e1",
              borderRadius: "4px",
              boxShadow: "0 4px 20px -2px rgba(0, 0, 0, 0.08), 0 2px 6px -1px rgba(0, 0, 0, 0.04)",
              padding: 0,
              width: printFormat === "a4" ? "100%" : (printFormat === "55mm" ? "55mm" : "80mm"),
              maxWidth: printFormat === "a4" ? "600px" : (printFormat === "55mm" ? "55mm" : "80mm"),
              minWidth: 0,
              margin: "0 auto",
              display: "block",
              boxSizing: "border-box",
              height: "auto",
              overflow: "visible"
            }}
          >
            {printerState.mode === "bluetooth"
              ? <SimpleBluetoothReceiptPreview data={templateForView?.previewData} />
              : <RealisticReceiptView template={templateForView} />}
          </div>
        </div>
      </div>

      <style>{`
        @media screen {
          .reprint-page .page-intro {
            margin-bottom: 0.75rem;
          }

          .reprint-page .preview-header {
            margin-bottom: 0.5rem !important;
          }

          .reprint-page .reprint-tip-box {
            margin-bottom: 0.55rem !important;
          }

          .reprint-page .reprint-receipt-scale-box {
            width: 100%;
            display: block;
          }

          .reprint-page .reprint-receipt-scale-box > .receipt-preview-content.format-55mm {
            zoom: 0.76;
          }

          .reprint-page .reprint-receipt-scale-box > .receipt-preview-content.format-80mm {
            zoom: 0.72;
          }

          .reprint-page .reprint-receipt-scale-box > .receipt-preview-content.format-a4 {
            zoom: 0.68;
          }
        }

        @media (max-width: 640px) {
          .reprint-page {
            width: 100% !important;
            max-width: 100% !important;
            box-sizing: border-box !important;
            overflow-x: hidden !important;
            padding-left: 0.85rem !important;
            padding-right: 0.85rem !important;
            padding-bottom: 5.5rem !important;
          }

          .reprint-page .page-intro {
            width: 100% !important;
            max-width: 100% !important;
            box-sizing: border-box !important;
            display: flex !important;
            flex-direction: column !important;
            align-items: stretch !important;
            gap: 0.75rem !important;
          }

          .reprint-page .page-intro h2 {
            word-break: break-word !important;
            overflow-wrap: break-word !important;
            font-size: 1.35rem !important;
          }

          .reprint-page .bill-header-actions {
            width: 100% !important;
            max-width: 100% !important;
            display: flex !important;
            flex-direction: row !important;
            gap: 0.5rem !important;
            box-sizing: border-box !important;
          }

          .reprint-page .bill-header-actions button {
            flex: 1 1 0% !important;
            width: 50% !important;
            min-width: 0 !important;
            justify-content: center !important;
            min-height: 44px !important;
            white-space: nowrap !important;
          }

          .reprint-page .preview-header {
            display: flex !important;
            flex-direction: row !important;
            justify-content: space-between !important;
            align-items: center !important;
            gap: 0.5rem !important;
            flex-wrap: wrap !important;
            width: 100% !important;
            box-sizing: border-box !important;
          }

          .reprint-page .print-format-toggle-group {
            max-width: 100% !important;
            overflow-x: auto !important;
            flex-wrap: nowrap !important;
            -webkit-overflow-scrolling: touch;
          }

          .reprint-page .receipt-preview-content {
            box-sizing: border-box !important;
            word-break: break-word !important;
            overflow-wrap: break-word !important;
          }

          .reprint-page .receipt-preview-content.format-55mm {
            width: 55mm !important;
            max-width: 100% !important;
            padding: 0 !important;
          }

          .reprint-page .receipt-preview-content.format-80mm {
            width: 80mm !important;
            max-width: 100% !important;
            padding: 0 !important;
          }

          .reprint-page .receipt-preview-content.format-a4 {
            width: 100% !important;
            max-width: 100% !important;
            padding: 0 !important;
          }
        }
      `}</style>

    </div>
  )
}