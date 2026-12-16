import { useEffect, useMemo, useState } from "react"
import readXlsxFile from "read-excel-file/browser"
import writeXlsxFile from "write-excel-file/browser"
import { Upload, Download, FileSpreadsheet, AlertCircle, CheckCircle2, X, Trash2 } from "lucide-react"
import Swal from "sweetalert2"
import { call, money } from "../../lib/utils"
import { lockPageScroll } from "../../lib/scrollLock"

const API = "/admin/catalog-v2"
const blue = "#0284c7"
const ink = "#0C1F41"
const muted = "#74788A"
const line = "#bae6fd"

const btnStyle = (primary) => ({
  display: "inline-flex",
  alignItems: "center",
  gap: 6,
  padding: "0.45rem 0.85rem",
  borderRadius: 8,
  fontWeight: 600,
  fontSize: "0.82rem",
  cursor: "pointer",
  border: primary ? "none" : `1px solid ${line}`,
  background: primary ? blue : "#fff",
  color: primary ? "#fff" : "#0369a1"
})

const selectStyle = {
  width: "100%",
  padding: "0.48rem 0.65rem",
  borderRadius: 8,
  border: "1px solid #cbd5e1",
  fontSize: "0.85rem",
  boxSizing: "border-box",
  background: "#fff",
  color: ink
}

// RFC-4180 CSV parser handling quoted fields, escaped quotes, and CRLF/LF newlines
function parseCsvText(text) {
  const rows = []
  let row = []
  let cell = ""
  let inQuotes = false
  const cleanText = String(text || "").replace(/^\uFEFF/, "")

  for (let i = 0; i < cleanText.length; i += 1) {
    const ch = cleanText[i]
    const next = cleanText[i + 1]
    if (inQuotes) {
      if (ch === '"' && next === '"') {
        cell += '"'
        i += 1
      } else if (ch === '"') {
        inQuotes = false
      } else {
        cell += ch
      }
    } else if (ch === '"') {
      inQuotes = true
    } else if (ch === ",") {
      row.push(cell)
      cell = ""
    } else if (ch === "\r" && next === "\n") {
      row.push(cell)
      rows.push(row)
      row = []
      cell = ""
      i += 1
    } else if (ch === "\n" || ch === "\r") {
      row.push(cell)
      rows.push(row)
      row = []
      cell = ""
    } else {
      cell += ch
    }
  }
  if (cell.length > 0 || row.length > 0) {
    row.push(cell)
    rows.push(row)
  }
  return rows
}

const normalizeHeader = (h) =>
  String(h || "")
    .toLowerCase()
    .replace(/₹|\(%?\)|\(.*?\)/g, " ")
    .replace(/[^a-z0-9]+/g, " ")
    .trim()

const HEADER_ALIASES = {
  name: ["name", "item name", "product name", "product", "item", "title"],
  price: ["price", "base price", "rate", "selling price", "mrp", "amount"],
  category: ["category", "category text", "sub category", "subcategory"],
  group_name: ["menu group", "group", "group name", "product group", "filter group"],
  barcode: ["barcode", "sku", "item code", "product code"],
  unit: ["unit", "uom", "measure"],
  gst_rate: ["gst", "gst rate", "gst percent", "tax", "tax rate"],
  description: ["description", "desc", "details", "notes"],
  aliases: ["alternate names", "alternate name", "alternative names", "aliases", "other names", "also known as"],
  name_hi: ["name in hindi", "hindi name", "hindi", "name hi", "hi"],
  name_mr: ["name in marathi", "marathi name", "marathi", "name mr", "mr"],
  image_url: ["image url", "image", "picture", "picture url", "photo", "photo url"],
  scope: ["who sees it", "scope", "visibility"],
  shop_types: ["shop types", "shop type"],
  is_active: ["status", "is active", "active", "shown", "available"]
}

const buildColumnMap = (headerRow) => {
  const map = {}
  ;(headerRow || []).forEach((raw, idx) => {
    const norm = normalizeHeader(raw)
    if (!norm) return
    for (const [field, aliases] of Object.entries(HEADER_ALIASES)) {
      if (map[field] !== undefined) continue
      if (aliases.includes(norm) || (field === "gst_rate" && norm.startsWith("gst"))) {
        map[field] = idx
      }
    }
  })
  return map
}

const parseActiveCell = (raw) => {
  if (raw === null || raw === undefined || String(raw).trim() === "") return true
  if (typeof raw === "boolean") return raw
  const s = String(raw).trim().toLowerCase()
  if (["false", "0", "no", "inactive", "hidden", "off", "disabled"].includes(s)) return false
  return true
}

const parseScopeCell = (raw) => {
  const s = String(raw ?? "").trim().toLowerCase()
  if (!s) return undefined
  if (s === "common" || s.startsWith("every") || s.includes("all ")) return "common"
  if (s === "dedicated" || s.includes("only") || s.includes("selected")) return "dedicated"
  return undefined
}

const cleanPrice = (raw) => {
  if (typeof raw === "number") return Number.isFinite(raw) ? raw : NaN
  const cleaned = String(raw ?? "").replace(/[₹,\s]/g, "").trim()
  if (!cleaned) return NaN
  return Number(cleaned)
}

const cleanGst = (raw) => {
  if (raw === null || raw === undefined || String(raw).trim() === "") return null
  if (typeof raw === "number") return raw
  const cleaned = String(raw).replace(/[%\s]/g, "").trim()
  return cleaned ? Number(cleaned) : null
}

const isValidOptionalHttpUrl = (raw) => {
  const val = String(raw || "").trim()
  if (!val) return true
  try {
    const u = new URL(val)
    return u.protocol === "http:" || u.protocol === "https:"
  } catch {
    return false
  }
}

function mapSheetRows(rawRows) {
  if (!Array.isArray(rawRows) || rawRows.length === 0) return { error: "This spreadsheet is empty.", items: [] }

  // Find first non-empty row as header
  const headerIdx = rawRows.findIndex((r) => Array.isArray(r) && r.some((c) => String(c ?? "").trim() !== ""))
  if (headerIdx < 0) return { error: "This spreadsheet has no header row.", items: [] }

  const colMap = buildColumnMap(rawRows[headerIdx])
  if (colMap.name === undefined || colMap.price === undefined) {
    return {
      error: "Could not find required 'Name' and 'Base Price' columns. Download the sample Excel file to see the exact column names.",
      items: []
    }
  }

  const parsed = []
  for (let i = headerIdx + 1; i < rawRows.length; i += 1) {
    const r = rawRows[i] || []
    const isEmpty = r.every((c) => c === null || c === undefined || String(c).trim() === "")
    if (isEmpty) continue

    const get = (field) => (colMap[field] !== undefined ? r[colMap[field]] : undefined)
    const str = (field) => {
      const v = get(field)
      return v === null || v === undefined ? "" : String(v).trim()
    }

    const name = str("name")
    const rawPrice = get("price")
    const price = cleanPrice(rawPrice)
    const gstVal = cleanGst(get("gst_rate"))
    const imageUrl = str("image_url")
    const nameHi = str("name_hi")
    const nameMr = str("name_mr")

    const rowErrors = []
    if (!name) rowErrors.push("Name is required")
    if (!Number.isFinite(price) || price < 0) rowErrors.push("Price must be a valid non-negative number")
    if (gstVal !== null && (!Number.isFinite(gstVal) || gstVal < 0 || gstVal > 28)) {
      rowErrors.push("GST % must be between 0 and 28")
    }
    if (!isValidOptionalHttpUrl(imageUrl)) {
      rowErrors.push("Image URL must start with http:// or https://")
    }

    const name_i18n = {}
    if (nameHi) name_i18n.hi = nameHi
    if (nameMr) name_i18n.mr = nameMr

    parsed.push({
      rowNumber: i + 1,
      name,
      price: Number.isFinite(price) ? Math.round(price * 100) / 100 : rawPrice,
      category: str("category") || "General",
      group_name: str("group_name"),
      barcode: str("barcode"),
      unit: str("unit"),
      gst_rate: gstVal,
      description: str("description"),
      aliases: str("aliases"),
      name_i18n,
      image_url: imageUrl,
      scope: parseScopeCell(get("scope")),
      shop_types: str("shop_types"),
      is_active: parseActiveCell(get("is_active")),
      _errors: rowErrors
    })
  }

  return { error: "", items: parsed }
}

export function CatalogExcelUploadModal({ category, shopType, onClose, onDone }) {
  const [fileName, setFileName] = useState("")
  const [sheets, setSheets] = useState([]) // [{ sheet, data }]
  const [selectedSheet, setSelectedSheet] = useState("")
  const [rows, setRows] = useState([])
  const [parseError, setParseError] = useState("")
  const [defaultScope, setDefaultScope] = useState(shopType ? "dedicated" : "common")
  const [duplicateMode, setDuplicateMode] = useState("skip")
  const [uploading, setUploading] = useState(false)
  const [progress, setProgress] = useState({ done: 0, total: 0 })
  const [result, setResult] = useState(null)

  useEffect(() => lockPageScroll(), [])
  useEffect(() => {
    const onKey = (e) => { if (e.key === "Escape" && !uploading) onClose() }
    window.addEventListener("keydown", onKey)
    return () => window.removeEventListener("keydown", onKey)
  }, [onClose, uploading])

  const validRows = useMemo(() => rows.filter((r) => r._errors.length === 0), [rows])
  const invalidRows = useMemo(() => rows.filter((r) => r._errors.length > 0), [rows])

  const loadSheetData = (rawRows) => {
    const { error, items } = mapSheetRows(rawRows)
    setParseError(error)
    setRows(items)
    setResult(null)
  }

  const handleFileChange = async (e) => {
    const file = e.target.files?.[0]
    e.target.value = ""
    if (!file) return

    const lower = file.name.toLowerCase()
    if (lower.endsWith(".xls")) {
      setParseError("Old .xls format is not supported directly. Please save the workbook as .xlsx or .csv and upload again.")
      setRows([])
      setFileName(file.name)
      return
    }
    if (!lower.endsWith(".xlsx") && !lower.endsWith(".csv")) {
      setParseError("Please choose an Excel (.xlsx) or CSV (.csv) file.")
      setRows([])
      setFileName(file.name)
      return
    }

    setFileName(file.name)
    setParseError("")
    setResult(null)

    try {
      if (lower.endsWith(".csv")) {
        const text = await file.text()
        const csvRows = parseCsvText(text)
        setSheets([{ sheet: "CSV", data: csvRows }])
        setSelectedSheet("CSV")
        loadSheetData(csvRows)
        return
      }

      const loaded = await readXlsxFile(file, { worker: false })
      const nonEmpty = (loaded || []).filter((s) => Array.isArray(s.data) && s.data.length > 0)
      if (nonEmpty.length === 0) {
        setSheets([])
        setRows([])
        setParseError("No non-empty worksheet was found in this Excel file.")
        return
      }
      setSheets(nonEmpty)
      setSelectedSheet(nonEmpty[0].sheet)
      loadSheetData(nonEmpty[0].data)
    } catch (err) {
      setSheets([])
      setRows([])
      setParseError(err?.message || "Could not read this Excel file. Make sure it is a valid .xlsx or .csv spreadsheet.")
    }
  }

  const downloadSample = async () => {
    const defaultGroup = shopType?.groups?.find((g) => !g.is_fallback)?.name || shopType?.groups?.[0]?.name || ""
    const targetLabel = shopType ? shopType.name : "All"
    const headers = [
      { value: "Name", fontWeight: "bold" },
      { value: "Base Price", fontWeight: "bold" },
      { value: "Category", fontWeight: "bold" },
      { value: "Menu Group", fontWeight: "bold" },
      { value: "Barcode", fontWeight: "bold" },
      { value: "Unit", fontWeight: "bold" },
      { value: "GST %", fontWeight: "bold" },
      { value: "Description", fontWeight: "bold" },
      { value: "Alternate Names", fontWeight: "bold" },
      { value: "Name (Hindi)", fontWeight: "bold" },
      { value: "Name (Marathi)", fontWeight: "bold" },
      { value: "Image URL", fontWeight: "bold" },
      { value: "Who Sees It", fontWeight: "bold" },
      { value: "Status", fontWeight: "bold" }
    ]
    const sample1 = [
      { value: "Masala Chai", type: String },
      { value: 20, type: Number },
      { value: "Tea & Coffee", type: String },
      { value: defaultGroup, type: String },
      { value: "", type: String },
      { value: "", type: String },
      { value: 5, type: Number },
      { value: "Hot spiced Indian tea", type: String },
      { value: "Chai; Masala Tea", type: String },
      { value: "मसाला चाय", type: String },
      { value: "मसाला चहा", type: String },
      { value: "", type: String },
      { value: shopType ? "dedicated" : "common", type: String },
      { value: "Shown", type: String }
    ]
    const sample2 = [
      { value: "Bun Maska", type: String },
      { value: 30, type: Number },
      { value: "Snacks", type: String },
      { value: "", type: String },
      { value: "", type: String },
      { value: "", type: String },
      { value: 5, type: Number },
      { value: "Soft toasted bun with butter", type: String },
      { value: "Bun Butter; Maska Pav", type: String },
      { value: "बन मस्का", type: String },
      { value: "बन मस्का", type: String },
      { value: "", type: String },
      { value: shopType ? "dedicated" : "common", type: String },
      { value: "Shown", type: String }
    ]
    const columns = [
      { width: 24 }, { width: 12 }, { width: 18 }, { width: 18 }, { width: 16 },
      { width: 10 }, { width: 10 }, { width: 28 }, { width: 24 }, { width: 18 }, { width: 18 },
      { width: 28 }, { width: 14 }, { width: 10 }
    ]
    const slug = targetLabel.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "") || "catalog"
    try {
      await writeXlsxFile([headers, sample1, sample2], { columns, sheet: "Products" }, { worker: false })
        .toFile(`slipzen-${slug}-products-sample.xlsx`)
    } catch (err) {
      Swal.fire({ title: "Could not create sample", text: err?.message || "Try again.", icon: "error", confirmButtonColor: blue })
    }
  }

  const removeRow = (rowNumber) => {
    setRows((prev) => prev.filter((r) => r.rowNumber !== rowNumber))
  }

  const handleImport = async () => {
    if (validRows.length === 0 || uploading) return
    setUploading(true)
    setProgress({ done: 0, total: validRows.length })

    const BATCH_SIZE = 100
    let created = 0
    let updated = 0
    let skipped = 0
    let failed = 0
    const serverErrors = []

    try {
      for (let i = 0; i < validRows.length; i += BATCH_SIZE) {
        const chunk = validRows.slice(i, i + BATCH_SIZE).map((r) => ({
          rowNumber: r.rowNumber,
          name: r.name,
          price: r.price,
          category: r.category,
          group_name: r.group_name,
          barcode: r.barcode,
          unit: r.unit,
          gst_rate: r.gst_rate,
          description: r.description,
          aliases: r.aliases,
          name_i18n: r.name_i18n,
          image_url: r.image_url,
          scope: r.scope,
          shop_types: r.shop_types,
          is_active: r.is_active
        }))

        const res = await call(`${API}/products/bulk`, {
          method: "POST",
          body: JSON.stringify({
            business_category_id: category.id,
            default_shop_type_ids: shopType ? [shopType.id] : [],
            default_scope: defaultScope,
            duplicate_mode: duplicateMode,
            items: chunk
          })
        })

        created += Number(res.created || 0)
        updated += Number(res.updated || 0)
        skipped += Number(res.skipped || 0)
        failed += Number(res.failed || 0)
        if (Array.isArray(res.errors)) serverErrors.push(...res.errors)
        setProgress({ done: Math.min(validRows.length, i + chunk.length), total: validRows.length })
      }

      const summary = { created, updated, skipped, failed, errors: serverErrors }
      setResult(summary)
      if (failed === 0 && serverErrors.length === 0) {
        const parts = []
        if (created) parts.push(`${created} added`)
        if (updated) parts.push(`${updated} updated`)
        if (skipped) parts.push(`${skipped} skipped`)
        Swal.fire({
          title: "Excel import complete",
          text: parts.join(", ") + ".",
          icon: "success",
          confirmButtonColor: blue,
          timer: 2800
        })
        onDone?.({ keepOpen: false })
      } else if (created > 0 || updated > 0) {
        onDone?.({ keepOpen: true })
      }
    } catch (err) {
      Swal.fire({
        title: "Import failed",
        text: err?.detail || err?.message || "Could not upload products from Excel.",
        icon: "error",
        confirmButtonColor: blue
      })
    } finally {
      setUploading(false)
    }
  }

  return (
    <div
      onClick={() => { if (!uploading) onClose() }}
      style={{ position: "fixed", inset: 0, background: "rgba(15,23,42,0.55)", zIndex: 1200, display: "flex", alignItems: "center", justifyContent: "center", padding: "1rem", overscrollBehavior: "contain" }}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        style={{ background: "#fff", border: `1px solid ${line}`, borderRadius: 14, width: 820, maxWidth: "100%", maxHeight: "90vh", display: "flex", flexDirection: "column" }}
      >
        <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", padding: "0.85rem 1.15rem", borderBottom: "1px solid #f1f5f9" }}>
          <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
            <FileSpreadsheet size={18} color={blue} />
            <h4 style={{ margin: 0, fontSize: "1rem", fontWeight: 800, color: ink }}>
              Upload Products from Excel {shopType ? `— ${shopType.name}` : `— ${category.name}`}
            </h4>
          </div>
          <button
            type="button"
            onClick={() => { if (!uploading) onClose() }}
            style={{ background: "none", border: "none", cursor: "pointer", color: "#0369a1", padding: 4, display: "inline-flex" }}
            aria-label="Close"
          >
            <X size={18} />
          </button>
        </div>

        <div style={{ padding: "0.85rem 1.15rem 1rem", overflowY: "auto", flex: 1 }}>
          {/* Step 1: Sample & Upload Picker */}
          <div style={{ display: "flex", flexWrap: "wrap", gap: 10, alignItems: "center", justifyContent: "space-between", background: "#f8fbff", border: `1px solid ${line}`, borderRadius: 10, padding: "0.75rem 0.9rem", marginBottom: 12 }}>
            <div style={{ flex: "1 1 260px" }}>
              <div style={{ fontWeight: 700, color: ink, fontSize: "0.86rem" }}>Upload an Excel (.xlsx) or CSV (.csv) spreadsheet</div>
              <div style={{ fontSize: "0.75rem", color: muted, marginTop: 2 }}>
                Required columns: <b>Name</b> and <b>Base Price</b>. Optional: Category, Menu Group, Barcode, Unit, GST %, Description, Alternate Names (separated by ;), Name (Hindi), Name (Marathi), Image URL, Who Sees It, Status.
              </div>
            </div>
            <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
              <button type="button" style={btnStyle(false)} onClick={downloadSample}>
                <Download size={14} /> Sample Excel
              </button>
              <label style={{ ...btnStyle(true), position: "relative" }}>
                <Upload size={14} /> {fileName ? "Change File" : "Choose Excel / CSV"}
                <input
                  type="file"
                  accept=".xlsx,.csv,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet,text/csv"
                  style={{ position: "absolute", inset: 0, opacity: 0, cursor: "pointer" }}
                  onChange={handleFileChange}
                  disabled={uploading}
                />
              </label>
            </div>
          </div>

          {/* Options row */}
          <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(220px, 1fr))", gap: 10, marginBottom: 12 }}>
            <div>
              <label style={{ display: "block", fontSize: "0.75rem", fontWeight: 700, color: "#475569", marginBottom: 4 }}>
                Default visibility (when column is blank)
              </label>
              <select style={selectStyle} value={defaultScope} onChange={(e) => setDefaultScope(e.target.value)} disabled={uploading}>
                {shopType && <option value="dedicated">Only {shopType.name} (shown first)</option>}
                <option value="common">Every {category.name} shop type</option>
              </select>
            </div>
            <div>
              <label style={{ display: "block", fontSize: "0.75rem", fontWeight: 700, color: "#475569", marginBottom: 4 }}>
                If product name / barcode already exists
              </label>
              <select style={selectStyle} value={duplicateMode} onChange={(e) => setDuplicateMode(e.target.value)} disabled={uploading}>
                <option value="skip">Skip existing product</option>
                <option value="update">Update existing price &amp; details</option>
              </select>
            </div>
            {sheets.length > 1 && (
              <div>
                <label style={{ display: "block", fontSize: "0.75rem", fontWeight: 700, color: "#475569", marginBottom: 4 }}>
                  Worksheet
                </label>
                <select
                  style={selectStyle}
                  value={selectedSheet}
                  onChange={(e) => {
                    const next = sheets.find((s) => s.sheet === e.target.value)
                    setSelectedSheet(e.target.value)
                    if (next) loadSheetData(next.data)
                  }}
                  disabled={uploading}
                >
                  {sheets.map((s) => <option key={s.sheet} value={s.sheet}>{s.sheet}</option>)}
                </select>
              </div>
            )}
          </div>

          {parseError && (
            <div style={{ display: "flex", alignItems: "center", gap: 8, padding: "0.65rem 0.85rem", borderRadius: 10, background: "#fef2f2", border: "1px solid #fecaca", color: "#b91c1c", fontSize: "0.82rem", marginBottom: 12 }}>
              <AlertCircle size={16} style={{ flexShrink: 0 }} />
              <span>{parseError}</span>
            </div>
          )}

          {result && (
            <div style={{ padding: "0.75rem 0.9rem", borderRadius: 10, background: result.failed > 0 ? "#fffbeb" : "#f0fdf4", border: `1px solid ${result.failed > 0 ? "#fde68a" : "#bbf7d0"}`, marginBottom: 12 }}>
              <div style={{ display: "flex", alignItems: "center", gap: 8, fontWeight: 700, fontSize: "0.86rem", color: result.failed > 0 ? "#92400e" : "#166534" }}>
                <CheckCircle2 size={16} />
                <span>
                  Import complete: {result.created} added · {result.updated} updated · {result.skipped} skipped · {result.failed} failed
                </span>
              </div>
              {result.errors?.length > 0 && (
                <ul style={{ margin: "0.45rem 0 0", paddingLeft: "1.1rem", fontSize: "0.76rem", color: "#92400e", maxHeight: 110, overflowY: "auto" }}>
                  {result.errors.map((er, idx) => (
                    <li key={idx}>Row {er.row} ({er.name}): {er.error}</li>
                  ))}
                </ul>
              )}
            </div>
          )}

          {rows.length > 0 && (
            <>
              <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", flexWrap: "wrap", gap: 8, marginBottom: 6, fontSize: "0.78rem" }}>
                <span style={{ color: ink, fontWeight: 600 }}>
                  {fileName}: {rows.length} row{rows.length === 1 ? "" : "s"} found
                </span>
                <span>
                  <span style={{ color: "#15803d", fontWeight: 700 }}>{validRows.length} ready</span>
                  {invalidRows.length > 0 && (
                    <span style={{ color: "#dc2626", fontWeight: 700, marginLeft: 10 }}>
                      {invalidRows.length} need fixing (skipped automatically)
                    </span>
                  )}
                </span>
              </div>

              <div style={{ border: `1px solid ${line}`, borderRadius: 10, maxHeight: 280, overflow: "auto" }}>
                <table style={{ width: "100%", borderCollapse: "collapse", fontSize: "0.79rem" }}>
                  <thead>
                    <tr style={{ background: "#f0f9ff", color: "#475569", textAlign: "left", position: "sticky", top: 0 }}>
                      <th style={{ padding: "6px 8px" }}>Row</th>
                      <th style={{ padding: "6px 8px" }}>Product</th>
                      <th style={{ padding: "6px 8px" }}>Price</th>
                      <th style={{ padding: "6px 8px" }}>Category / Group</th>
                      <th style={{ padding: "6px 8px" }}>Barcode / Unit / GST</th>
                      <th style={{ padding: "6px 8px" }}>Check</th>
                      <th style={{ padding: "6px 8px", width: 32 }} />
                    </tr>
                  </thead>
                  <tbody>
                    {rows.map((r) => {
                      const ok = r._errors.length === 0
                      return (
                        <tr key={r.rowNumber} style={{ borderBottom: "1px solid #f0f9ff", background: ok ? "#fff" : "#fef2f2" }}>
                          <td style={{ padding: "6px 8px", color: muted }}>#{r.rowNumber}</td>
                          <td style={{ padding: "6px 8px", fontWeight: 700, color: ink }}>
                            {r.name || <span style={{ color: "#dc2626" }}>(missing name)</span>}
                            {(r.name_i18n?.hi || r.name_i18n?.mr) && (
                              <div style={{ fontSize: "0.7rem", fontWeight: 400, color: muted }}>
                                {[r.name_i18n.hi, r.name_i18n.mr].filter(Boolean).join(" · ")}
                              </div>
                            )}
                          </td>
                          <td style={{ padding: "6px 8px" }}>
                            {Number.isFinite(r.price) ? money(r.price) : String(r.price ?? "")}
                          </td>
                          <td style={{ padding: "6px 8px", color: "#334155" }}>
                            {r.category}
                            {r.group_name && <span style={{ color: blue }}> · {r.group_name}</span>}
                          </td>
                          <td style={{ padding: "6px 8px", fontSize: "0.72rem", color: muted }}>
                            {[r.barcode, r.unit, r.gst_rate !== null && r.gst_rate !== undefined ? `${r.gst_rate}% GST` : ""].filter(Boolean).join(" · ") || "—"}
                          </td>
                          <td style={{ padding: "6px 8px" }}>
                            {ok
                              ? <span style={{ color: "#15803d", fontWeight: 700 }}>Ready</span>
                              : <span style={{ color: "#dc2626", fontWeight: 600 }}>{r._errors.join(", ")}</span>}
                          </td>
                          <td style={{ padding: "6px 8px", textAlign: "right" }}>
                            <button
                              type="button"
                              onClick={() => removeRow(r.rowNumber)}
                              disabled={uploading}
                              style={{ background: "none", border: "none", cursor: "pointer", color: muted, padding: 2 }}
                              title="Remove row"
                            >
                              <Trash2 size={13} />
                            </button>
                          </td>
                        </tr>
                      )
                    })}
                  </tbody>
                </table>
              </div>
            </>
          )}
        </div>

        <div style={{ padding: "0.75rem 1.15rem", borderTop: "1px solid #f1f5f9", display: "flex", alignItems: "center", justifyContent: "space-between", gap: 8, flexWrap: "wrap" }}>
          <span style={{ fontSize: "0.78rem", color: muted }}>
            {uploading
              ? `Uploading ${progress.done} / ${progress.total} products…`
              : validRows.length > 0
                ? `${validRows.length} valid product${validRows.length === 1 ? "" : "s"} ready to import`
                : "Select a spreadsheet to preview rows"}
          </span>
          <div style={{ display: "flex", gap: 8 }}>
            <button type="button" style={btnStyle(false)} onClick={onClose} disabled={uploading}>
              {result ? "Close" : "Cancel"}
            </button>
            <button
              type="button"
              style={btnStyle(true)}
              onClick={handleImport}
              disabled={uploading || validRows.length === 0}
            >
              <Upload size={14} />
              {uploading ? `Importing ${progress.done}/${progress.total}…` : `Import ${validRows.length || ""} Product${validRows.length === 1 ? "" : "s"}`}
            </button>
          </div>
        </div>
      </div>
    </div>
  )
}
