import { useEffect, useState, useMemo } from "react"
import { usePageScrollLock } from "../hooks/usePageScrollLock"
import { 
  Receipt, ArrowRight, Search, X, Check, Sparkles, Printer, Eye,
  Crown, Wand2, FileText, Layers
} from "lucide-react"
import { useTranslation } from "react-i18next"
import { useDbTranslation } from "../lib/translator"
import { call, getCachedData } from "../lib/utils"
import { CardSkeleton } from "./common/Skeleton"
import { useToast } from "./common/Toast"
import { MiniReceiptPreview } from "./MiniReceiptPreview"
import { RealisticReceiptView } from "./RealisticReceiptView"
import { VoiceInputButton } from "./common/VoiceInputButton"
import "../styles/Templates.css"

export const BUILTIN_TEMPLATES = [
  {
    id: "classic",
    templateId: "1",
    name: "Classic Receipt",
    category: "Standard",
    badge: "STANDARD",
    badgeClass: "badge-standard-blue",
    width: "58mm",
    paperSize: "58mm Thermal",
    topBarColor: "#0284c7",
    accentColor: "#0284c7",
    btnClass: "template-btn-blue",
    description: "Clean and professional receipt template with itemized table, clear rates, and totals.",
    features: [
      "Shop header & contact",
      "Itemized table (Qty, Rate, Total)",
      "Payment mode & barcode",
      "Custom footer note"
    ],
    previewData: {
      shopName: "CLASSIC MART & GROCERY",
      address: "Shop 14, Main Market, Connaught Place, New Delhi",
      phone: "+91 11 2341 5678",
      gst: "",
      invoiceNo: "CM-2026-8821",
      date: "09 Mar 2026, 01:15 PM",
      items: [
        { name: "Basmati Rice 1kg", qty: 2, rate: 120, total: 240 },
        { name: "Refined Sunflower Oil 1L", qty: 1, rate: 195, total: 195 }
      ],
      subtotal: 435,
      tax: 0,
      discount: 0,
      total: 435,
      payment: "Cash",
      footer: "Thank you for shopping with us! Please come again."
    },
    is_builtin: true,
    is_default: true
  },
  {
    id: "minimal",
    templateId: "2",
    name: "Minimal Clean Bill",
    category: "Minimal",
    badge: "MOST POPULAR",
    hasCrown: true,
    badgeClass: "badge-standard-blue",
    width: "58mm",
    paperSize: "58mm Thermal",
    topBarColor: "#0284c7",
    accentColor: "#0284c7",
    btnClass: "template-btn-blue",
    description: "Streamlined layout engineered to reduce paper roll consumption while maintaining clarity.",
    features: [
      "Compact receipt layout",
      "Large legible totals",
      "Zero-waste spacing",
      "Thermal optimized"
    ],
    previewData: {
      shopName: "MINIMAL CAFE & BAKERY",
      address: "MG Road, Indiranagar, Bengaluru",
      phone: "+91 98765 43210",
      gst: "",
      invoiceNo: "MC-INV-102",
      date: "09 Mar 2026, 02:45 PM",
      items: [
        { name: "Espresso Single Shot", qty: 1, rate: 120, total: 120 },
        { name: "Butter Croissant", qty: 1, rate: 100, total: 100 }
      ],
      subtotal: 220,
      tax: 0,
      discount: 0,
      total: 220,
      payment: "UPI / PhonePe",
      footer: "Thank you for visiting! Please come again."
    },
    is_builtin: true
  },
  {
    id: "pro",
    templateId: "3",
    name: "Shop Pro",
    category: "Business",
    badge: "RETAIL CHOICE",
    badgeClass: "badge-standard-blue",
    width: "80mm",
    paperSize: "80mm POS",
    topBarColor: "#0284c7",
    accentColor: "#0284c7",
    btnClass: "template-btn-blue",
    description: "Professional high-volume retail POS receipt with clean column headers, item discounts, and net totals.",
    features: [
      "Retail store header",
      "Itemized table with quantity",
      "Net total calculation",
      "Editable footer note"
    ],
    previewData: {
      shopName: "URBAN FASHION PRO",
      address: "Level 2, Phoenix Marketcity, Mumbai",
      phone: "+91 22 6789 0011",
      gst: "",
      invoiceNo: "UFP-INV-4401",
      date: "09 Mar 2026, 04:30 PM",
      items: [
        { name: "Pure Linen Casual Shirt", qty: 1, rate: 1499, total: 1499 },
        { name: "Slim Fit Chino Trousers", qty: 1, rate: 1899, total: 1899 }
      ],
      subtotal: 3398,
      tax: 0,
      discount: 300,
      total: 3098,
      payment: "Credit / Debit Card",
      footer: "Thank you for shopping with us! Please come again."
    },
    is_builtin: true
  },
  {
    id: "eco",
    templateId: "4",
    name: "Eco Print",
    category: "Thermal",
    badge: "PAPER SAVER",
    badgeClass: "badge-standard-blue",
    width: "58mm",
    paperSize: "58mm Ultra Compact",
    topBarColor: "#0284c7",
    accentColor: "#0284c7",
    btnClass: "template-btn-blue",
    description: "Ultra-compact monospace thermal bill layout engineered specifically to maximize speed and save paper.",
    features: [
      "58mm compact layout",
      "Monospace font alignment",
      "High density item lines",
      "Paper saving spacing"
    ],
    previewData: {
      shopName: "KRISHNA JUICE & SHAKES",
      address: "Near Metro Station Gate 2, Hyderabad",
      phone: "+91 40 5544 3322",
      gst: "",
      invoiceNo: "KJ-7734",
      date: "09 Mar 2026, 11:30 AM",
      items: [
        { name: "Fresh Pomegranate Juice", qty: 2, rate: 80, total: 160 },
        { name: "Special Fruit Salad Bowl", qty: 1, rate: 120, total: 120 }
      ],
      subtotal: 280,
      tax: 0,
      discount: 0,
      total: 280,
      payment: "UPI QR",
      footer: "Save paper, save trees! Thank you."
    },
    is_builtin: true
  },
  {
    id: "modern",
    templateId: "5",
    name: "Modern Shop",
    category: "Modern",
    badge: "TRENDY",
    badgeClass: "badge-standard-blue",
    width: "58mm",
    paperSize: "58mm Thermal",
    topBarColor: "#0284c7",
    accentColor: "#0284c7",
    btnClass: "template-btn-blue",
    description: "Contemporary aesthetic for boutiques, cafes, and modern shops with clean typography and spacing.",
    features: [
      "Modern typography",
      "Clean item list with rates",
      "Clear amount due card",
      "Custom footer note"
    ],
    previewData: {
      shopName: "LUMINA BEAUTY & SPA",
      address: "3rd Block, Koramangala, Bengaluru",
      phone: "+91 80 9988 7766",
      gst: "",
      invoiceNo: "LUM-2026-55",
      date: "09 Mar 2026, 05:15 PM",
      items: [
        { name: "Organic Rose Water Toner 100ml", qty: 1, rate: 450, total: 450 },
        { name: "Hydrating Facial Serum 50ml", qty: 1, rate: 890, total: 890 }
      ],
      subtotal: 1340,
      tax: 0,
      discount: 0,
      total: 1340,
      payment: "UPI / Card",
      footer: "Thank you for your visit! Please come again."
    },
    is_builtin: true
  },
  {
    id: "elite",
    templateId: "6",
    name: "Business Elite",
    category: "Business",
    badge: "PREMIUM",
    badgeClass: "badge-standard-blue",
    width: "80mm",
    paperSize: "80mm Standard / A4",
    topBarColor: "#0284c7",
    accentColor: "#0284c7",
    btnClass: "template-btn-blue",
    description: "Formal business invoice template designed for retail and services with clear totals, signatory, and terms.",
    features: [
      "Formal Invoice header",
      "Seller contact details",
      "Itemized table with rates",
      "Clear amount due & totals"
    ],
    previewData: {
      shopName: "TECHNO COMPUTERS & PERIPHERALS",
      address: "Plot 88, Electronic City Phase 1, Bengaluru",
      phone: "+91 80 4123 9900",
      gst: "",
      invoiceNo: "TC-INV-2026-904",
      date: "09 Mar 2026, 03:00 PM",
      items: [
        { name: "Wireless Ergonomic Mouse", qty: 1, rate: 850, total: 850 },
        { name: "Mechanical RGB Keyboard", qty: 1, rate: 2400, total: 2400 }
      ],
      subtotal: 3250,
      tax: 0,
      discount: 0,
      total: 3250,
      payment: "Bank / Online",
      footer: "Thank you for your business. Terms & conditions apply."
    },
    is_builtin: true
  }
]

/* Two drawn receipts for the page banner (decoration only, BillQT blues) */
function ReceiptStackArt() {
  const zig = (x, y, w) => {
    let d = ""
    for (let i = 0; i <= w; i += 10) d += `L${x + w - i},${y + (i / 10) % 2 * 6} `
    return d
  }
  return (
    <svg className="templates-receipt-art" viewBox="0 0 260 180" focusable="false">
      <ellipse cx="130" cy="170" rx="104" ry="7" fill="#0284c7" opacity="0.12" />
      <g transform="rotate(-8 92 92)">
        <path d={`M40 24h104v122 ${zig(40, 146, 104)}Z`} fill="#ffffff" stroke="#bae6fd" strokeWidth="2" strokeLinejoin="round" />
        <rect x="56" y="38" width="72" height="8" rx="4" fill="#0284c7" opacity="0.85" />
        <rect x="68" y="52" width="48" height="5" rx="2.5" fill="#bae6fd" />
        {[70, 82, 94, 106].map((y) => (
          <g key={y}><rect x="56" y={y} width="44" height="5" rx="2.5" fill="#e0f2fe" /><rect x="108" y={y} width="20" height="5" rx="2.5" fill="#bae6fd" /></g>
        ))}
        <rect x="56" y="124" width="72" height="10" rx="3" fill="#0c4a6e" />
      </g>
      <g transform="rotate(6 172 96)">
        <path d={`M120 30h104v124 ${zig(120, 154, 104)}Z`} fill="#ffffff" stroke="#7dd3fc" strokeWidth="2" strokeLinejoin="round" />
        <circle cx="172" cy="48" r="8" fill="#e0f2fe" stroke="#0284c7" strokeWidth="2" />
        <rect x="144" y="62" width="56" height="6" rx="3" fill="#0c4a6e" opacity="0.85" />
        {[78, 90, 102, 114].map((y) => (
          <g key={y}><rect x="136" y={y} width="44" height="5" rx="2.5" fill="#e0f2fe" /><rect x="188" y={y} width="20" height="5" rx="2.5" fill="#7dd3fc" /></g>
        ))}
        <rect x="136" y="128" width="72" height="12" rx="3" fill="#0284c7" />
        <rect x="150" y="144" width="44" height="4" rx="2" fill="#bae6fd" />
      </g>
      <path d="M232 26l3 7 7 3-7 3-3 7-3-7-7-3 7-3z" fill="#38bdf8" />
      <path d="M24 60l2 5 5 2-5 2-2 5-2-5-5-2 5-2z" fill="#7dd3fc" />
    </svg>
  )
}

export function Templates({ setView, user }) {
  const { t } = useTranslation()
  const { tDb, formatNum } = useDbTranslation()
  const [items, setItems] = useState(() => {
    const cached = getCachedData("/templates")
    return Array.isArray(cached) ? cached : []
  })
  const [initialLoading, setInitialLoading] = useState(() => {
    const cached = getCachedData("/templates")
    return !(Array.isArray(cached) && cached.length > 0)
  })
  const [search, setSearch] = useState("")
  const [activeFilter, setActiveFilter] = useState("all") // "all" | "58mm" | "80mm" | "default"
  const [previewTemplate, setPreviewTemplate] = useState(null)

  // Keep the page behind still while this is open. The shared, counted lock (lib/scrollLock.js): a lock of its own
  // that saved and restored overflow could put back "hidden" when it overlapped another popup (e.g. the sign-out
  // question), leaving the page unable to scroll until the app was restarted.
  usePageScrollLock(Boolean(previewTemplate))

  const { success, error: toastError } = useToast()

  const load = async () => {
    try {
      const data = await call("/templates")
      setItems(Array.isArray(data) ? data : [])
    } catch (err) {
      console.error("Failed to load templates:", err)
      if (!getCachedData("/templates")) {
        toastError(t("templatesPage.err_load", "Failed to load templates"))
      }
      setItems([])
    } finally {
      setInitialLoading(false)
    }
  }

  useEffect(() => {
    load()
  }, [])

  // Combined list of database items + built-in home page templates
  const allItems = useMemo(() => {
    const dbItems = Array.isArray(items) ? items : []
    const dbNames = new Set(dbItems.map(i => (i.name || "").toLowerCase()))

    const enrichedDbItems = dbItems.map(item => {
      const match = BUILTIN_TEMPLATES.find(b =>
        (b.name || "").toLowerCase() === (item.name || "").toLowerCase() ||
        String(b.templateId) === String(item.id) ||
        (b.id && item.preview && b.id === item.preview)
      )
      if (match) {
        return {
          ...match,
          ...item,
          builtin_id: match.id,
          preview: match.id,
          features: match.features || item.features,
          badge: match.badge || item.badge,
          badgeClass: match.badgeClass || item.badgeClass,
          topBarColor: match.topBarColor || item.accentColor,
          btnClass: match.btnClass,
          paperSize: match.paperSize || item.paperSize,
          is_builtin: false
        }
      }
      return {
        ...item,
        badge: item.badge || "CUSTOM",
        badgeClass: "badge-standard-blue",
        topBarColor: item.accentColor || "#0284c7",
        btnClass: "template-btn-blue",
        category: item.category || "Custom",
        paperSize: item.paperSize || `${item.width || "58mm"} Thermal`,
        features: item.features || [
          `${item.width || "58mm"} thermal print layout`,
          item.show_tax ? `GST / Tax (${item.tax_rate || 18}%) calculation` : "Zero tax / simple billing",
          item.footer || "Thank you for shopping with us!"
        ],
        description: item.description || `Custom ${item.width || "58mm"} receipt template created by you.`
      }
    })

    const extraBuiltins = BUILTIN_TEMPLATES.filter(
      b => !dbNames.has((b.name || "").toLowerCase())
    )

    return [...enrichedDbItems, ...extraBuiltins]
  }, [items])

  // Filtered templates based on search & category chip
  const filteredTemplates = useMemo(() => {
    return allItems.filter((t) => {
      const matchesSearch =
        !search.trim() ||
        t.name.toLowerCase().includes(search.toLowerCase()) ||
        (t.width && t.width.toLowerCase().includes(search.toLowerCase())) ||
        (t.badge && t.badge.toLowerCase().includes(search.toLowerCase())) ||
        (t.category && t.category.toLowerCase().includes(search.toLowerCase())) ||
        (t.footer && t.footer.toLowerCase().includes(search.toLowerCase()))

      if (!matchesSearch) return false
      if (activeFilter === "58mm") return t.width === "58mm"
      if (activeFilter === "80mm") return t.width === "80mm"
      if (activeFilter === "default") return Boolean(t.is_default)
      return true
    })
  }, [allItems, search, activeFilter])

  return (
    <div className="templates-page-root">
      {/* 1. Hero Section Banner */}
      <section className="templates-hero-banner">
        <div className="templates-hero-grid">
          <div className="templates-hero-left">
            <span className="templates-eyebrow">{t("templates.eyebrow", "REUSABLE RECEIPTS")}</span>
            <h1 className="templates-hero-heading">
              {t("templatesPage.heroA", "Templates that")} <span className="templates-hero-accent">{t("templatesPage.heroB", "save time.")}</span>
            </h1>
            <p className="templates-hero-subtext">
              {t("templates.subtitle", "Pick from our pre-designed receipt styles or create your own custom layout for your business.")}
            </p>
          </div>

          <div className="templates-hero-center-art" aria-hidden="true">
            <ReceiptStackArt />
          </div>

          <div className="templates-hero-badges-col">
            <div className="hero-feature-badge-card">
              <div className="feature-icon-circle feat-circle-green">
                <Sparkles size={16} />
              </div>
              <span className="feature-badge-label">{t("templatesPage.professional", "Professional")}</span>
            </div>

            <div className="hero-feature-badge-card">
              <div className="feature-icon-circle feat-circle-purple">
                <Wand2 size={16} />
              </div>
              <span className="feature-badge-label">{t("templatesPage.customizable", "Customizable")}</span>
            </div>

            <div className="hero-feature-badge-card">
              <div className="feature-icon-circle feat-circle-blue">
                <Printer size={16} />
              </div>
              <span className="feature-badge-label">{t("templatesPage.printReady", "Print Ready")}</span>
            </div>
          </div>
        </div>
      </section>

      {/* 2. Search Field */}
      <section className="templates-search-section">
        <div className="templates-search-bar">
          <Search size={18} className="templates-search-icon" />
          <input
            data-testid="template-search-input"
            type="text"
            placeholder={t("templates.searchPlaceholder", "Search templates by name, width, category, footer...")}
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            className="templates-search-input-field"
          />
          {search && (
            <button
              type="button"
              className="templates-search-clear-btn"
              onClick={() => setSearch("")}
              title={t("bills.clearSearch", "Clear search")}
              aria-label={t("bills.clearSearch", "Clear search")}
            >
              <X size={15} />
            </button>
          )}
          <div className="search-voice-wrap">
            <VoiceInputButton
              mode="raw"
              variant="icon-only"
              size="sm"
              onSpeechResult={(text) => setSearch(text)}
              className="search-voice-btn"
            />
          </div>
        </div>
      </section>

      {/* 3. Filter Chips Bar */}
      <section className="templates-filter-section-bar">
        <div className="templates-chips-container">
          <button
            className={`templates-filter-pill ${activeFilter === "all" ? "pill-active" : ""}`}
            onClick={() => setActiveFilter("all")}
          >
            <Layers size={14} />
            <span>{t("templates.filterAll", "All")} ({formatNum(allItems.length)})</span>
          </button>
          <button
            className={`templates-filter-pill ${activeFilter === "58mm" ? "pill-active" : ""}`}
            onClick={() => setActiveFilter("58mm")}
          >
            <Printer size={14} />
            <span>58mm Thermal</span>
          </button>
          <button
            className={`templates-filter-pill ${activeFilter === "80mm" ? "pill-active" : ""}`}
            onClick={() => setActiveFilter("80mm")}
          >
            <FileText size={14} />
            <span>80mm Standard</span>
          </button>
          <button
            className={`templates-filter-pill ${activeFilter === "default" ? "pill-active" : ""}`}
            onClick={() => setActiveFilter("default")}
          >
            <Crown size={14} />
            <span>{t("templates.filterDefault", "Default")}</span>
          </button>
        </div>
      </section>

      {/* 4. Templates Showcase Grid */}
      {initialLoading && filteredTemplates.length === 0 ? (
        <CardSkeleton count={6} />
      ) : filteredTemplates.length > 0 ? (
        <section className="templates-cards-grid-section">
          <div className="templates-cards-grid">
            {filteredTemplates.map((template) => {
              const topBarColor = template.topBarColor || "#0284c7"
              const accentColor = template.accentColor || "#0284c7"
              const btnClass = template.btnClass || "template-btn-blue"
              const badgeClass = template.badgeClass || "badge-standard-blue"
              const features = Array.isArray(template.features) ? template.features : [
                `${template.width || "58mm"} thermal print layout`,
                "Tax / GST calculation",
                "Payment mode badge",
                template.footer || "Thank you note included"
              ]

              return (
                <div
                  className="template-showcase-card"
                  key={template.id}
                  style={{
                    "--card-gradient": topBarColor,
                    "--accent-color": accentColor
                  }}
                >
                  <div className="card-top-bar" />
                  <div className="template-card-top">
                    <div className="template-badge-row">
                      <span className="template-badge" style={{ background: topBarColor, color: "#ffffff" }}>
                        {template.hasCrown && <Crown size={11} className="badge-crown-icon" />}
                        {tDb(template.badge || "STANDARD")}
                      </span>
                      {template.is_default && (
                        <span className="template-default-badge" style={{ marginLeft: "4px" }}>
                          {t("templatesPage.default", "Default")}
                        </span>
                      )}
                      <span className="template-paper-tag" style={{ marginLeft: "auto" }}>
                        <Printer size={12} /> {template.paperSize || `${template.width || "58mm"} Thermal`}
                      </span>
                    </div>
                    <h3>{tDb(template.name)}</h3>
                    <p className="template-desc">{tDb(template.description || "Clean and professional receipt template.")}</p>
                  </div>

                  {/* Receipt Preview Box */}
                  <div className="template-receipt-preview" onClick={() => setPreviewTemplate(template)}>
                    <MiniReceiptPreview template={template} />
                  </div>

                  {/* Features Box */}
                  <div className="template-features-box">
                    {features.map((feat, idx) => (
                      <div className="template-feat-item" key={idx}>
                        <Check size={16} style={{ color: topBarColor, flexShrink: 0 }} />
                        <span>{tDb(feat)}</span>
                      </div>
                    ))}
                  </div>

                  {/* Card Footer Actions */}
                  <div className="template-card-actions">
                    <button
                      className="template-preview-btn"
                      onClick={() => setPreviewTemplate(template)}
                    >
                      <Eye size={14} /> {t("templates.preview", "Preview")}
                    </button>
                    <button
                      data-testid={`use-template-${template.id}-button`}
                      className="template-use-btn"
                      style={{ background: topBarColor }}
                      onClick={() => {
                        sessionStorage.setItem("slipzo-profile-template", template.templateId || template.id)
                        setView("shop") // pick it as the Receipt Template in Shop Profile
                      }}
                    >
                      {t("templates.useTemplate", "Use Template")} <ArrowRight size={14} />
                    </button>
                  </div>
                </div>
              )
            })}
          </div>
        </section>
      ) : (
        <div className="empty fade-in" style={{ padding: "3rem 1rem", textAlign: "center" }}>
          <Receipt size={36} color="#94a3b8" style={{ margin: "0 auto 1rem" }} />
          <h3 style={{ color: "#0f172a", fontSize: "1.2rem", fontWeight: 700 }}>{t("templates.noMatching", "No matching templates")}</h3>
          <p style={{ color: "#64748b", fontSize: "0.9rem" }}>{t("templates.noMatchingDesc", "Try adjusting your search query or filter chip.")}</p>
          <button
            className="secondary-button"
            onClick={() => {
              setSearch("")
              setActiveFilter("all")
            }}
            style={{ marginTop: "1rem" }}
          >
            {t("templates.clearFilters", "Clear filters")}
          </button>
        </div>
      )}

      {/* Realistic Receipt Preview Modal */}
      {previewTemplate && (
        <div
          className="template-modal-overlay"
          onClick={() => setPreviewTemplate(null)}
          onWheel={(e) => {
            if (e.target === e.currentTarget) {
              e.preventDefault()
              e.stopPropagation()
            }
          }}
        >
          <div className="template-modal-card" onClick={(e) => e.stopPropagation()}>
            <div className="template-modal-header">
              <div>
                <h3>{tDb(previewTemplate.name)}</h3>
                <span className="modal-paper-tag"><Printer size={12} /> {previewTemplate.paperSize || previewTemplate.width}</span>
              </div>
              <button className="modal-close-btn" onClick={() => setPreviewTemplate(null)}>✕</button>
            </div>

            <div className="template-modal-receipt-wrapper">
              <RealisticReceiptView template={previewTemplate} />
            </div>

            <div className="template-modal-footer">
              <button
                className="modal-use-btn"
                style={{ background: previewTemplate.topBarColor || previewTemplate.accentColor || "#0284c7" }}
                onClick={() => {
                  sessionStorage.setItem("slipzo-profile-template", previewTemplate.templateId || previewTemplate.id)
                  setPreviewTemplate(null)
                  setView("shop")
                }}
              >
                {t("templates.useTemplate", "Use Template")} <ArrowRight size={16} />
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}