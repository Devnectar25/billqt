import { useState, useEffect, useMemo, useRef } from "react"
import { defaultImageFor } from "../../lib/defaultImages"
import {
  Utensils,
  Plus,
  Search,
  Edit2,
  Trash2,
  CheckCircle,
  XCircle,
  RefreshCw,
  X,
  Sparkles,
  ChevronLeft,
  ChevronRight,
  Eye,
  Filter,
  Upload,
  AlertCircle,
  Barcode as BarcodeIcon
} from "lucide-react"
import { call, money } from "../../lib/utils"
import { BarcodeModal } from "../common/BarcodeModal"
import Swal from "sweetalert2"
import { ButtonLoader } from "../common/Skeleton"
import { AdminCatalogSetup } from "./AdminCatalogSetup"

// The four shop categories a shop picks when its account is made; each has its own product catalog (the tables shops
// add products from). "custom": the items shop owners made themselves (menu_items).
const CATALOG_TABS = [
  { id: "small_business", label: "Cafe, Tea & Snacks", icon: "☕" },
  { id: "kirana_grocery", label: "Kirana / Grocery", icon: "🛒" },
  { id: "clothing_garments", label: "Cloth & Garments", icon: "👗" },
  { id: "hotel_food", label: "Hotel / Restaurant", icon: "🍽️" },
  { id: "custom", label: "Shop-made items", icon: "🧾" }
]
const CUSTOM_TAB = CATALOG_TABS[CATALOG_TABS.length - 1]

// With the dynamic catalog every shop type the admin set up has a tab (GET /admin/catalog/tabs), shown in rows by how
// the shops bill; the four above are what shows until that answers (or on an API without it).
const TAB_GROUPS = [
  { id: "token_based", label: "Token-based" },
  { id: "inventory", label: "Inventory" },
  { id: "pos", label: "Tables & rooms (POS)" }
]

// the categories offered for a new product in each catalog (any category already used there is offered too)
const CATEGORY_PRESETS = {
  small_business: ["Tea & Coffee", "Snacks", "Beverages", "South Indian", "Street Food", "Sweets & Desserts", "General"],
  clothing_garments: ["Men", "Women", "Kids", "Ethnic Wear", "Western Wear", "Innerwear", "Accessories", "General"],
  hotel_food: ["Starters & Appetizers", "Main Course & Thalis", "Breads & Rice", "Breakfast & Snacks", "Desserts", "Beverages", "General"]
}

const DEFAULT_CATEGORIES = [
  "Atta & Flour",
  "Rice",
  "Dal & Pulses",
  "Oil & Ghee",
  "Spices & Masala",
  "Salt & Sugar",
  "Biscuits & Cookies",
  "Snacks",
  "Tea & Coffee",
  "Beverages",
  "Dairy",
  "Breakfast & Cereals",
  "Instant Food",
  "Noodles & Pasta",
  "Sauces & Spreads",
  "Dry Fruits & Nuts",
  "Personal Care",
  "Household Cleaning",
  "Laundry",
  "General"
]

export function AdminMenuManagement({ getAdminHeaders }) {
  const [loading, setLoading] = useState(true)
  const [menuItems, setMenuItems] = useState([])
  const [searchQuery, setSearchQuery] = useState("")
  const [categoryFilter, setCategoryFilter] = useState("all")
  const [statusFilter, setStatusFilter] = useState("all") // "all" | "active" | "inactive"
  // which catalog is open: one of the four shop categories (what shops add products from), or "custom"
  const [catalogType, setCatalogType] = useState("small_business")
  const [adminView, setAdminView] = useState("catalog") // "catalog" | "setup" (AdminCatalogSetup)
  const [typeCounts, setTypeCounts] = useState({})
  // the shop type tabs: [{ id, label, icon, category }] (the built-in four until the API's list arrives)
  const [shopTabs, setShopTabs] = useState(() => CATALOG_TABS.filter((tab) => tab.id !== "custom"))
  const apiBase = catalogType === "custom" ? "/admin/menu" : `/admin/catalog/${catalogType}`

  // Pagination
  const [currentPage, setCurrentPage] = useState(1)
  const [pageSize, setPageSize] = useState(15)

  // Add / Edit Modal state
  const [showModal, setShowModal] = useState(false)
  const [editingItem, setEditingItem] = useState(null)
  const [formName, setFormName] = useState("")
  const [formCategory, setFormCategory] = useState("Beverages")
  const [formPrice, setFormPrice] = useState("")
  const [formImageUrl, setFormImageUrl] = useState("")
  const [uploadedImageDataUrl, setUploadedImageDataUrl] = useState("")
  const [uploadError, setUploadError] = useState("")
  const itemFileInputRef = useRef(null)
  const [formDescription, setFormDescription] = useState("")
  const [formIsAvailable, setFormIsAvailable] = useState(true)
  const [submitting, setSubmitting] = useState(false)
  const [formError, setFormError] = useState("")

  // Barcode Modal state
  const [barcodeModalItem, setBarcodeModalItem] = useState(null)

  const handleItemFileChange = (e) => {
    const file = e.target.files?.[0]
    if (!file) return

    setUploadError("")

    // Size validation (Max 2 MB = 2 * 1024 * 1024 bytes)
    if (file.size > 2 * 1024 * 1024) {
      setUploadError("Image size must be 2 MB or less.")
      if (itemFileInputRef.current) itemFileInputRef.current.value = ""
      return
    }

    // Type validation (PNG, JPG, JPEG, WEBP)
    const allowedTypes = ["image/png", "image/jpeg", "image/jpg", "image/webp"]
    const fileNameLower = file.name.toLowerCase()
    const isValidExtension = /\.(png|jpe?g|webp)$/i.test(fileNameLower)

    if (!allowedTypes.includes(file.type) || !isValidExtension) {
      setUploadError("Please upload a PNG, JPG, JPEG, or WEBP image.")
      if (itemFileInputRef.current) itemFileInputRef.current.value = ""
      return
    }

    // Read file and validate image loading via Image() object
    const reader = new FileReader()
    reader.onload = (event) => {
      const dataUrl = event.target.result
      const img = new Image()
      img.onload = () => {
        setUploadedImageDataUrl(dataUrl)
        setUploadError("")
      }
      img.onerror = () => {
        setUploadError("Unable to use this image. Please select a valid image.")
        if (itemFileInputRef.current) itemFileInputRef.current.value = ""
      }
      img.src = dataUrl
    }
    reader.onerror = () => {
      setUploadError("Unable to use this image. Please select a valid image.")
      if (itemFileInputRef.current) itemFileInputRef.current.value = ""
    }
    reader.readAsDataURL(file)
  }

  const handleRemoveUploadedImage = () => {
    setUploadedImageDataUrl("")
    setUploadError("")
    if (itemFileInputRef.current) itemFileInputRef.current.value = ""
  }

  const loadCounts = async () => {
    try {
      const headers = getAdminHeaders ? getAdminHeaders() : {}
      const [tabsRes, custom] = await Promise.all([
        call("/admin/catalog/tabs", { headers, noCache: true }).catch(() => null),
        call("/admin/menu?limit=1", { headers, noCache: true }).catch(() => null)
      ])
      let counts = {}
      if (Array.isArray(tabsRes?.tabs) && tabsRes.tabs.length) {
        setShopTabs(tabsRes.tabs.map(({ id, label, icon, category }) => ({ id, label, icon: icon || "🏪", category: category || "" })))
        tabsRes.tabs.forEach((tab) => { counts[tab.id] = Number(tab.count) || 0 })
      } else {
        counts = (await call("/admin/catalog/counts", { headers, noCache: true }).catch(() => null)) || {}
      }
      setTypeCounts({ ...counts, custom: Number(custom?.total || 0) })
    } catch (_) { /* the tabs show no numbers */ }
  }

  const loadMasterMenu = async (type = catalogType) => {
    setLoading(true)
    const base = type === "custom" ? "/admin/menu" : `/admin/catalog/${type}`
    try {
      const headers = getAdminHeaders ? getAdminHeaders() : {}
      // every page (the list is searched and filtered here)
      let all = []
      for (let page = 1; page <= 50; page++) {
        const res = await call(`${base}?limit=200&page=${page}`, { headers, noCache: true })
        if (Array.isArray(res)) { all = res; break }
        all = all.concat(Array.isArray(res?.items) ? res.items : [])
        if (!res || page >= (Number(res.totalPages) || 1)) break
      }
      if (type === catalogTypeRef.current) setMenuItems(all)
    } catch (err) {
      console.error("Failed to load admin menu items:", err)
      Swal.fire("Error", err.detail || err.message || "Failed to load master menu catalog", "error")
    } finally {
      setLoading(false)
    }
  }

  const catalogTypeRef = useRef(catalogType)
  useEffect(() => {
    catalogTypeRef.current = catalogType
    setMenuItems([])
    setSearchQuery("")
    setCategoryFilter("all")
    setStatusFilter("all")
    setCurrentPage(1)
    loadMasterMenu(catalogType)
  }, [catalogType]) // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { loadCounts() }, []) // eslint-disable-line react-hooks/exhaustive-deps

  // Categories list
  // the old grocery list for kirana and grocery; a new shop type offers the categories its products already use
  const presetCategories = CATEGORY_PRESETS[catalogType]
    || (["kirana_grocery", "grocery"].includes(catalogType) ? DEFAULT_CATEGORIES : ["General"])
  const allCategories = useMemo(() => {
    const set = new Set(presetCategories)
    menuItems.forEach((m) => {
      if (m.category) set.add(m.category)
    })
    return ["all", ...Array.from(set)]
  }, [menuItems, presetCategories])
  // the form offers the catalog's categories, and always the one the item being edited has
  const formCategories = useMemo(() => {
    const list = allCategories.filter((c) => c !== "all")
    return formCategory && !list.includes(formCategory) ? [formCategory, ...list] : list
  }, [allCategories, formCategory])

  // Filtered master items
  const filteredItems = useMemo(() => {
    return menuItems.filter((item) => {
      const q = searchQuery.trim().toLowerCase()
      const matchesQuery =
        !q ||
        (item.name || "").toLowerCase().includes(q) ||
        (item.category || "").toLowerCase().includes(q) ||
        (item.description || "").toLowerCase().includes(q)

      const matchesCategory =
        categoryFilter === "all" ||
        (item.category || "").toLowerCase() === categoryFilter.toLowerCase()

      const isActive = item.is_available !== undefined ? Boolean(item.is_available) : true
      const matchesStatus =
        statusFilter === "all" ||
        (statusFilter === "active" && isActive) ||
        (statusFilter === "inactive" && !isActive)

      return matchesQuery && matchesCategory && matchesStatus
    })
  }, [menuItems, searchQuery, categoryFilter, statusFilter])

  // Pagination calculation
  const totalPages = Math.ceil(filteredItems.length / pageSize) || 1
  const paginatedItems = useMemo(() => {
    const start = (currentPage - 1) * pageSize
    return filteredItems.slice(start, start + pageSize)
  }, [filteredItems, currentPage, pageSize])

  // Open Create Modal
  const handleOpenCreateModal = () => {
    setEditingItem(null)
    setFormName("")
    setFormCategory(presetCategories[0] || "General")
    setFormPrice("")
    setFormImageUrl("")
    setUploadedImageDataUrl("")
    setUploadError("")
    if (itemFileInputRef.current) itemFileInputRef.current.value = ""
    setFormDescription("")
    setFormIsAvailable(true)
    setFormError("")
    setShowModal(true)
  }

  // Open Edit Modal
  const handleOpenEditModal = (item) => {
    setEditingItem(item)
    setFormName(item.name || "")
    setFormCategory(item.category || "General")
    setFormPrice(item.price !== undefined ? String(item.price) : "")
    setFormImageUrl(item.image_url || "")
    setUploadedImageDataUrl("")
    setUploadError("")
    if (itemFileInputRef.current) itemFileInputRef.current.value = ""
    setFormDescription(item.description || "")
    setFormIsAvailable(item.is_available !== undefined ? Boolean(item.is_available) : true)
    setFormError("")
    setShowModal(true)
  }

  const handleCloseModal = () => {
    setShowModal(false)
    setEditingItem(null)
    setUploadedImageDataUrl("")
    setUploadError("")
    if (itemFileInputRef.current) itemFileInputRef.current.value = ""
  }

  // Save (Create or Update)
  const handleSaveItem = async (e) => {
    e?.preventDefault()
    setFormError("")

    const cleanName = formName.trim()
    const numPrice = parseFloat(formPrice)

    if (!cleanName) {
      setFormError("Item name is required.")
      return
    }

    if (isNaN(numPrice) || numPrice < 0) {
      setFormError("Base price must be a non-negative number.")
      return
    }

    const isDuplicate = menuItems.some(
      (it) => it.id !== editingItem?.id && (it.name || "").trim().toLowerCase() === cleanName.toLowerCase()
    )
    if (isDuplicate) {
      setFormError(`A product with name "${cleanName}" already exists.`)
      return
    }

    setSubmitting(true)
    const headers = getAdminHeaders ? getAdminHeaders() : {}

    const payload = {
      name: cleanName,
      category: formCategory.trim() || "General",
      price: numPrice,
      image_url: (uploadedImageDataUrl || formImageUrl || "").trim(),
      description: formDescription.trim(),
      is_available: formIsAvailable
    }

    try {
      if (editingItem) {
        // Update
        const res = await call(`${apiBase}/${editingItem.id}`, {
          method: "PUT",
          headers,
          body: JSON.stringify(payload)
        })

        setMenuItems((prev) =>
          prev.map((it) => (it.id === editingItem.id ? { ...it, ...(res.item || payload) } : it))
        )
        Swal.fire({
          title: "Updated!",
          text: `Master item "${cleanName}" updated successfully.`,
          icon: "success",
          confirmButtonColor: "#0284c7"
        })
      } else {
        // Create
        const res = await call(apiBase, {
          method: "POST",
          headers,
          body: JSON.stringify(payload)
        })

        const created = res.item || res
        setMenuItems((prev) => [created, ...prev])
        loadCounts()
        Swal.fire({
          title: "Created!",
          text: `Master item "${cleanName}" added to catalog.`,
          icon: "success",
          confirmButtonColor: "#0284c7"
        })
      }

      handleCloseModal()
    } catch (err) {
      console.error("Failed to save menu item:", err)
      setFormError(err.detail || err.message || "Failed to save item.")
    } finally {
      setSubmitting(false)
    }
  }

  // Toggle Active / Inactive status
  const handleToggleStatus = async (item) => {
    const currentStatus = item.is_available !== undefined ? Boolean(item.is_available) : true
    const newStatus = !currentStatus
    const headers = getAdminHeaders ? getAdminHeaders() : {}

    // Optimistic UI update
    setMenuItems((prev) =>
      prev.map((it) => (it.id === item.id ? { ...it, is_available: newStatus } : it))
    )

    try {
      await call(`${apiBase}/${item.id}/status`, {
        method: "PUT",
        headers,
        body: JSON.stringify({ is_available: newStatus })
      })
    } catch (err) {
      // Revert on error
      setMenuItems((prev) =>
        prev.map((it) => (it.id === item.id ? { ...it, is_available: currentStatus } : it))
      )
      Swal.fire("Error", "Failed to update item status", "error")
    }
  }

  // Delete / Safe Deactivate
  const handleDeleteItem = async (item) => {
    const confirm = await Swal.fire({
      title: `Delete "${item.name}"?`,
      text: "It is removed from the catalog. Shops that already added it keep it on their past bills.",
      icon: "warning",
      showCancelButton: true,
      confirmButtonColor: "#ef4444",
      confirmButtonText: "Yes, delete",
      cancelButtonText: "Cancel",
      reverseButtons: true
    })

    if (!confirm.isConfirmed) return

    const headers = getAdminHeaders ? getAdminHeaders() : {}
    try {
      const res = await call(`${apiBase}/${item.id}`, {
        method: "DELETE",
        headers
      })

      // deleted either way: it leaves the catalog (shops that had already added it keep it on their past bills)
      setMenuItems((prev) => prev.filter((it) => it.id !== item.id))
      loadCounts()
      Swal.fire({
        title: "Deleted!",
        text: res?.softDeleted
          ? res.detail || `"${item.name}" has been removed from the catalog.`
          : `"${item.name}" has been removed from the master catalog.`,
        icon: "success",
        confirmButtonColor: "#0284c7"
      })
    } catch (err) {
      console.error("Failed to delete item:", err)
      Swal.fire("Error", err.detail || err.message || "Failed to delete item", "error")
    }
  }

  // switch between the product lists below and the shop types setup (main categories, shop types, groups)
  const viewSwitch = (
    <div style={{ display: "inline-flex", background: "#f0f9ff", border: "1px solid #bae6fd", borderRadius: "10px", padding: "3px", marginBottom: "1rem" }}>
      {[["catalog", "Product catalogs"], ["setup", "Shop types & groups"]].map(([id, text]) => (
        <button
          key={id}
          type="button"
          onClick={() => setAdminView(id)}
          style={{ border: "none", borderRadius: "8px", padding: "0.45rem 0.9rem", fontWeight: 700, fontSize: "0.84rem", cursor: "pointer", background: adminView === id ? "#0284c7" : "transparent", color: adminView === id ? "#fff" : "#0369a1" }}
        >
          {text}
        </button>
      ))}
    </div>
  )

  if (adminView === "setup") {
    return (
      <div className="admin-section fade-in">
        {viewSwitch}
        <AdminCatalogSetup />
      </div>
    )
  }

  return (
    <div className="admin-section fade-in">
      {viewSwitch}
      {/* Top Banner / Actions Bar */}
      <div
        style={{
          display: "flex",
          justifyContent: "space-between",
          alignItems: "center",
          flexWrap: "wrap",
          gap: "1rem",
          marginBottom: "1.25rem"
        }}
      >
        <div>
          <h3 style={{ fontSize: "1.25rem", fontWeight: "800", color: "#0C1F41", margin: 0 }}>
            Master Menu Catalog
          </h3>
          <p style={{ fontSize: "0.85rem", color: "#74788A", margin: "0.2rem 0 0 0" }}>
            {catalogType === "custom"
              ? `${menuItems.length} items that shop owners made themselves.`
              : `${menuItems.length} products that ${(shopTabs.find((c) => c.id === catalogType) || CATALOG_TABS.find((c) => c.id === catalogType))?.label || catalogType} shops can add to their menus.`}
          </p>
        </div>

        <div className="admin-menu-actions" style={{ display: "flex", gap: "0.65rem", alignItems: "center" }}>
          <button
            className="admin-refresh-btn"
            onClick={() => { loadMasterMenu(); loadCounts() }}
            disabled={loading}
            style={{ display: "inline-flex", alignItems: "center", gap: "0.4rem" }}
          >
            <RefreshCw size={14} className={loading ? "spin" : ""} /> Refresh
          </button>
          <button
            className="admin-btn admin-btn-primary"
            onClick={handleOpenCreateModal}
            style={{
              display: "inline-flex",
              alignItems: "center",
              gap: "0.45rem",
              background: "#0284c7",
              color: "#ffffff",
              padding: "0.55rem 1rem",
              borderRadius: "8px",
              fontWeight: "600",
              fontSize: "0.88rem",
              border: "none",
              cursor: "pointer"
            }}
          >
            <Plus size={16} /> Add Menu Item
          </button>
        </div>
      </div>

      {/* Shop types down the left (one catalog each, grouped by how the shops bill, then the items shop owners made
          themselves); the chosen one's products on the right. Narrow screens: one dropdown instead. */}
      <div className="admin-catalog-layout">
        {(() => {
          const known = new Set(TAB_GROUPS.map((g) => g.id))
          const grouped = shopTabs.some((tab) => tab.category)
          const rows = grouped
            ? [
                ...TAB_GROUPS.map((g) => ({ ...g, tabs: shopTabs.filter((tab) => tab.category === g.id) })),
                { id: "other", label: "Other", tabs: [...shopTabs.filter((tab) => !known.has(tab.category)), CUSTOM_TAB] }
              ].filter((g) => g.tabs.length)
            : [{ id: "all", label: "Shop types", tabs: [...shopTabs, CUSTOM_TAB] }]
          return (
            <aside className="admin-catalog-side">
              <label className="admin-catalog-select">
                <span>Shop type</span>
                <select value={catalogType} onChange={(e) => setCatalogType(e.target.value)}>
                  {rows.map((g) => (
                    <optgroup key={g.id} label={g.label}>
                      {g.tabs.map((tab) => (
                        <option key={tab.id} value={tab.id}>{tab.icon} {tab.label} ({typeCounts[tab.id] ?? "–"})</option>
                      ))}
                    </optgroup>
                  ))}
                </select>
              </label>
              <nav className="admin-catalog-nav" role="tablist" aria-label="Shop type">
                {rows.map((g) => (
                  <div key={g.id} className="admin-catalog-nav-group">
                    <span className="admin-catalog-nav-label">{g.label}</span>
                    {g.tabs.map((tab) => (
                      <button
                        key={tab.id}
                        type="button"
                        role="tab"
                        aria-selected={catalogType === tab.id}
                        className={`admin-catalog-nav-item ${catalogType === tab.id ? "active" : ""} ${tab.id === "custom" ? "custom" : ""}`}
                        onClick={() => setCatalogType(tab.id)}
                        title={tab.label}
                      >
                        <span className="admin-catalog-nav-icon" aria-hidden="true">{tab.icon}</span>
                        <span className="admin-catalog-nav-name">{tab.label}</span>
                        <span className="admin-catalog-nav-count">{typeCounts[tab.id] ?? "–"}</span>
                      </button>
                    ))}
                  </div>
                ))}
              </nav>
            </aside>
          )
        })()}

        <div className="admin-catalog-main">
        {/* Filter / Search Bar */}
        <div className="admin-filter-bar" style={{ marginBottom: "1rem", display: "flex", gap: "0.75rem", flexWrap: "wrap" }}>
          <div style={{ position: "relative", flex: "1", minWidth: "220px" }}>
            <Search size={16} style={{ position: "absolute", left: "10px", top: "50%", transform: "translateY(-50%)", color: "#8F93A5" }} />
            <input
              type="text"
              className="admin-search-input"
              placeholder="Search master catalog by item name or category..."
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              style={{ paddingLeft: "32px", width: "100%", boxSizing: "border-box" }}
            />
          </div>

          <select
            value={categoryFilter}
            onChange={(e) => setCategoryFilter(e.target.value)}
            className="admin-select-input"
            style={{ minWidth: "160px" }}
          >
            {allCategories.map((cat) => (
              <option key={cat} value={cat}>
                {cat === "all" ? "All Categories" : cat}
              </option>
            ))}
          </select>

          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
            className="admin-select-input"
            style={{ minWidth: "140px" }}
          >
            <option value="all">All Status</option>
            <option value="active">Active Only</option>
            <option value="inactive">Inactive Only</option>
          </select>
        </div>

        {/* Table Data */}
        <div className="admin-table-wrapper" style={{ background: "#ffffff", borderRadius: "12px", border: "1px solid #bae6fd", overflow: "hidden" }}>
          <div style={{ overflowX: "auto" }}>
            <table className="admin-table" style={{ width: "100%", borderCollapse: "collapse", textAlign: "left" }}>
              <thead>
                <tr style={{ background: "#f0f9ff", borderBottom: "1px solid #bae6fd" }}>
                  <th style={{ padding: "0.75rem 1rem", fontSize: "0.75rem", fontWeight: "700", textTransform: "uppercase", color: "#575B6B" }}>
                    Item
                  </th>
                  <th style={{ padding: "0.75rem 1rem", fontSize: "0.75rem", fontWeight: "700", textTransform: "uppercase", color: "#575B6B" }}>
                    Category
                  </th>
                  <th style={{ padding: "0.75rem 1rem", fontSize: "0.75rem", fontWeight: "700", textTransform: "uppercase", color: "#575B6B" }}>
                    Base Catalog Price
                  </th>
                  <th style={{ padding: "0.75rem 1rem", fontSize: "0.75rem", fontWeight: "700", textTransform: "uppercase", color: "#575B6B", textAlign: "center" }}>
                    Status
                  </th>
                  <th style={{ padding: "0.75rem 1rem", fontSize: "0.75rem", fontWeight: "700", textTransform: "uppercase", color: "#575B6B", textAlign: "center", width: "120px" }}>
                    Actions
                  </th>
                </tr>
              </thead>
              <tbody>
                {loading ? (
                  <tr>
                    <td colSpan={5} style={{ textAlign: "center", padding: "3rem 1rem", color: "#74788A" }}>
                      Loading master menu items...
                    </td>
                  </tr>
                ) : paginatedItems.length === 0 ? (
                  <tr>
                    <td colSpan={5} style={{ textAlign: "center", padding: "3rem 1rem", color: "#74788A" }}>
                      No menu items found matching filters.
                    </td>
                  </tr>
                ) : (
                  paginatedItems.map((item) => {
                    const isActive = item.is_available !== undefined ? Boolean(item.is_available) : true
                    return (
                      <tr key={item.id} style={{ borderBottom: "1px solid #f0f9ff" }}>
                        {/* Image & Name */}
                        <td style={{ padding: "0.75rem 1rem" }}>
                          <div style={{ display: "flex", alignItems: "center", gap: "0.75rem" }}>
                            {(item.image_url || item.name) ? (
                              <img
                                src={item.image_url || defaultImageFor({ name: item.name, category: item.category, businessType: catalogType })}
                                alt={item.name}
                                style={{
                                  width: "42px",
                                  height: "42px",
                                  borderRadius: "8px",
                                  objectFit: "cover",
                                  border: "1px solid #bae6fd",
                                  flexShrink: 0
                                }}
                                onError={(e) => {
                                  e.target.style.display = "none"
                                }}
                              />
                            ) : (
                              <div
                                style={{
                                  width: "42px",
                                  height: "42px",
                                  borderRadius: "8px",
                                  background: "#f0f9ff",
                                  color: "#0284c7",
                                  display: "flex",
                                  alignItems: "center",
                                  justifyContent: "center",
                                  flexShrink: 0
                                }}
                              >
                                <Utensils size={18} />
                              </div>
                            )}
                            <div>
                              <div style={{ fontWeight: "700", color: "#0C1F41", fontSize: "0.9rem" }}>
                                {item.name}
                              </div>
                              {item.description && (
                                <div style={{ fontSize: "0.75rem", color: "#74788A", maxWidth: "260px", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                                  {item.description}
                                </div>
                              )}
                            </div>
                          </div>
                        </td>

                        {/* Category */}
                        <td style={{ padding: "0.75rem 1rem" }}>
                          <span
                            style={{
                              background: "#f0f9ff",
                              color: "#0284c7",
                              padding: "0.2rem 0.6rem",
                              borderRadius: "4px",
                              fontSize: "0.75rem",
                              fontWeight: "600"
                            }}
                          >
                            {item.category || "General"}
                          </span>
                        </td>

                        {/* Base Price */}
                        <td style={{ padding: "0.75rem 1rem", fontWeight: "700", color: "#0C1F41" }}>
                          {money(item.price)}
                        </td>

                        {/* Status Toggle */}
                        <td style={{ padding: "0.75rem 1rem", textAlign: "center" }}>
                          <button
                            type="button"
                            onClick={() => handleToggleStatus(item)}
                            style={{
                              display: "inline-flex",
                              alignItems: "center",
                              gap: "0.3rem",
                              padding: "0.25rem 0.65rem",
                              borderRadius: "999px",
                              fontSize: "0.75rem",
                              fontWeight: "700",
                              border: "none",
                              cursor: "pointer",
                              background: isActive ? "#dcfce7" : "#f8fafc",
                              color: isActive ? "#15803d" : "#74788A",
                              transition: "all 0.15s ease"
                            }}
                            title="Click to toggle status"
                          >
                            {isActive ? <CheckCircle size={12} /> : <XCircle size={12} />}
                            {isActive ? "Active" : "Inactive"}
                          </button>
                        </td>

                        {/* Actions */}
                        <td style={{ padding: "0.75rem 1rem", textAlign: "center" }}>
                          <div style={{ display: "inline-flex", gap: "0.4rem" }}>
                            <button
                              type="button"
                              className="admin-action-btn"
                              onClick={() => setBarcodeModalItem(item)}
                              title="View & Print Barcode"
                              style={{
                                width: "30px",
                                height: "30px",
                                display: "inline-flex",
                                alignItems: "center",
                                justifyContent: "center",
                                borderRadius: "6px",
                                border: "1px solid #bae6fd",
                                background: "#f0f9ff",
                                color: "#0284c7",
                                cursor: "pointer"
                              }}
                            >
                              <BarcodeIcon size={14} />
                            </button>
                            <button
                              type="button"
                              className="admin-action-btn admin-action-btn-edit"
                              onClick={() => handleOpenEditModal(item)}
                              title="Edit master item"
                              style={{
                                width: "30px",
                                height: "30px",
                                display: "inline-flex",
                                alignItems: "center",
                                justifyContent: "center",
                                borderRadius: "6px",
                                border: "1px solid #bae6fd",
                                background: "#f0f9ff",
                                color: "#0284c7",
                                cursor: "pointer"
                              }}
                            >
                              <Edit2 size={13} />
                            </button>
                            <button
                              type="button"
                              className="admin-action-btn admin-action-btn-delete"
                              onClick={() => handleDeleteItem(item)}
                              title="Delete / Deactivate"
                              style={{
                                width: "30px",
                                height: "30px",
                                display: "inline-flex",
                                alignItems: "center",
                                justifyContent: "center",
                                borderRadius: "6px",
                                border: "1px solid #fee2e2",
                                background: "#ffffff",
                                color: "#ef4444",
                                cursor: "pointer"
                              }}
                            >
                              <Trash2 size={13} />
                            </button>
                          </div>
                        </td>
                      </tr>
                    )
                  })
                )}
              </tbody>
            </table>
          </div>

          {/* Pagination bar */}
          <div
            style={{
              display: "flex",
              justifyContent: "space-between",
              alignItems: "center",
              padding: "0.75rem 1rem",
              background: "#f0f9ff",
              borderTop: "1px solid #bae6fd",
              flexWrap: "wrap",
              gap: "0.75rem"
            }}
          >
            <div style={{ fontSize: "0.82rem", color: "#74788A" }}>
              Showing <strong>{filteredItems.length === 0 ? 0 : (currentPage - 1) * pageSize + 1}</strong> - <strong>{Math.min(currentPage * pageSize, filteredItems.length)}</strong> of <strong>{filteredItems.length}</strong> master items
            </div>

            <div style={{ display: "flex", alignItems: "center", gap: "0.5rem" }}>
              <button
                disabled={currentPage <= 1}
                onClick={() => setCurrentPage((p) => Math.max(1, p - 1))}
                className="admin-page-btn"
                style={{
                  display: "inline-flex",
                  alignItems: "center",
                  gap: "0.25rem",
                  padding: "0.35rem 0.65rem",
                  border: "1px solid #D9DDE4",
                  borderRadius: "6px",
                  background: "#ffffff",
                  cursor: currentPage <= 1 ? "not-allowed" : "pointer",
                  opacity: currentPage <= 1 ? 0.5 : 1
                }}
              >
                <ChevronLeft size={14} /> Prev
              </button>
              <span style={{ fontSize: "0.82rem", color: "#0C1F41" }}>
                Page <strong>{currentPage}</strong> of <strong>{totalPages}</strong>
              </span>
              <button
                disabled={currentPage >= totalPages}
                onClick={() => setCurrentPage((p) => Math.min(totalPages, p + 1))}
                className="admin-page-btn"
                style={{
                  display: "inline-flex",
                  alignItems: "center",
                  gap: "0.25rem",
                  padding: "0.35rem 0.65rem",
                  border: "1px solid #D9DDE4",
                  borderRadius: "6px",
                  background: "#ffffff",
                  cursor: currentPage >= totalPages ? "not-allowed" : "pointer",
                  opacity: currentPage >= totalPages ? 0.5 : 1
                }}
              >
                Next <ChevronRight size={14} />
              </button>
            </div>
          </div>
        </div>
        </div>
      </div>

      {/* ====================================================================
          ADMIN ADD / EDIT MASTER ITEM MODAL
          ==================================================================== */}
      {showModal && (
        <div
          style={{
            position: "fixed",
            top: 0,
            left: 0,
            right: 0,
            bottom: 0,
            background: "rgba(15, 23, 42, 0.5)",
            backdropFilter: "blur(3px)",
            zIndex: 9999,
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            padding: "1rem"
          }}
          onClick={handleCloseModal}
        >
          <div
            style={{
              background: "#ffffff",
              borderRadius: "16px",
              width: "100%",
              maxWidth: "480px",
              // fits the screen: the header and the buttons stay put, the fields scroll between them
              maxHeight: "calc(100dvh - 2rem)",
              display: "flex",
              flexDirection: "column",
              boxShadow: "0 10px 25px rgba(0, 0, 0, 0.2)",
              border: "1px solid #bae6fd",
              overflow: "hidden"
            }}
            onClick={(e) => e.stopPropagation()}
          >
            <div
              style={{
                display: "flex",
                justifyContent: "space-between",
                alignItems: "center",
                padding: "1rem 1.25rem",
                borderBottom: "1px solid #f0f9ff",
                flexShrink: 0
              }}
            >
              <h4 style={{ margin: 0, fontSize: "1.1rem", fontWeight: "800", color: "#0C1F41" }}>
                {editingItem ? "Edit Master Menu Item" : "Add Master Menu Item"}
              </h4>
              <button
                onClick={handleCloseModal}
                style={{ background: "none", border: "none", cursor: "pointer", color: "#74788A" }}
              >
                <X size={18} />
              </button>
            </div>

            <form onSubmit={handleSaveItem} style={{ display: "flex", flexDirection: "column", flex: 1, minHeight: 0 }}>
              <div style={{ padding: "1.25rem", display: "flex", flexDirection: "column", gap: "1rem", flex: 1, minHeight: 0, overflowY: "auto", overscrollBehavior: "contain" }}>
                {/* Item Name */}
                <div>
                  <label style={{ display: "block", fontSize: "0.82rem", fontWeight: "700", color: "#0C1F41", marginBottom: "0.35rem" }}>
                    Item Name *
                  </label>
                  <input
                    type="text"
                    required
                    value={formName}
                    onChange={(e) => setFormName(e.target.value)}
                    placeholder="e.g. Cold Coffee, Chocolate Brownie"
                    style={{
                      width: "100%",
                      padding: "0.6rem 0.75rem",
                      borderRadius: "8px",
                      border: "1.5px solid #D9DDE4",
                      fontSize: "0.9rem",
                      boxSizing: "border-box"
                    }}
                  />
                </div>

                {/* Category & Price Row */}
                <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: "0.75rem" }}>
                  <div>
                    <label style={{ display: "block", fontSize: "0.82rem", fontWeight: "700", color: "#0C1F41", marginBottom: "0.35rem" }}>
                      Category *
                    </label>
                    <select
                      value={formCategory}
                      onChange={(e) => setFormCategory(e.target.value)}
                      style={{
                        width: "100%",
                        padding: "0.6rem 0.75rem",
                        borderRadius: "8px",
                        border: "1.5px solid #D9DDE4",
                        fontSize: "0.9rem",
                        boxSizing: "border-box"
                      }}
                    >
                      {formCategories.map((c) => (
                        <option key={c} value={c}>
                          {c}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div>
                    <label style={{ display: "block", fontSize: "0.82rem", fontWeight: "700", color: "#0C1F41", marginBottom: "0.35rem" }}>
                      Base Price (₹) *
                    </label>
                    <input
                      type="number"
                      step="0.01"
                      min="0"
                      required
                      value={formPrice}
                      onChange={(e) => setFormPrice(e.target.value)}
                      placeholder="e.g. 50"
                      style={{
                        width: "100%",
                        padding: "0.6rem 0.75rem",
                        borderRadius: "8px",
                        border: "1.5px solid #D9DDE4",
                        fontSize: "0.9rem",
                        boxSizing: "border-box"
                      }}
                    />
                  </div>
                </div>

                {/* Item Image Upload (Optional) */}
                <div>
                  <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: "0.35rem" }}>
                    <label style={{ fontSize: "0.82rem", fontWeight: "700", color: "#334155", margin: 0 }}>
                      Item Image
                    </label>
                    <span style={{ fontSize: "0.72rem", color: "#64748b", fontWeight: 600, background: "#f1f5f9", padding: "0.15rem 0.45rem", borderRadius: "4px" }}>
                      Optional
                    </span>
                  </div>

                  <input
                    type="file"
                    ref={itemFileInputRef}
                    accept="image/png, image/jpeg, image/webp"
                    onChange={handleItemFileChange}
                    style={{ display: "none" }}
                  />

                  {uploadedImageDataUrl ? (
                    <div style={{
                      display: "flex",
                      alignItems: "center",
                      gap: "0.75rem",
                      padding: "0.6rem 0.75rem",
                      borderRadius: "10px",
                      border: "1.5px solid #0284c7",
                      background: "#f0f9ff"
                    }}>
                      <div style={{
                        width: "54px",
                        height: "54px",
                        borderRadius: "8px",
                        border: "1px solid #cbd5e1",
                        overflow: "hidden",
                        display: "flex",
                        alignItems: "center",
                        justifyContent: "center",
                        background: "#ffffff",
                        flexShrink: 0
                      }}>
                        <img
                          src={uploadedImageDataUrl}
                          alt="Product Preview"
                          style={{ width: "100%", height: "100%", objectFit: "contain" }}
                        />
                      </div>

                      <div style={{ flex: 1, minWidth: 0 }}>
                        <div style={{ fontSize: "0.82rem", fontWeight: 700, color: "#0369a1" }}>Image Uploaded</div>
                        <div style={{ fontSize: "0.68rem", color: "#64748b" }}>PNG, JPG, JPEG or WEBP • Max 2 MB</div>
                      </div>

                      <div style={{ display: "flex", gap: "0.35rem" }}>
                        <button
                          type="button"
                          onClick={() => itemFileInputRef.current?.click()}
                          style={{
                            padding: "0.35rem 0.65rem",
                            fontSize: "0.78rem",
                            fontWeight: 600,
                            borderRadius: "6px",
                            border: "1px solid #0284c7",
                            color: "#0284c7",
                            background: "#ffffff",
                            cursor: "pointer"
                          }}
                        >
                          Change Image
                        </button>
                        <button
                          type="button"
                          onClick={handleRemoveUploadedImage}
                          style={{
                            padding: "0.35rem 0.65rem",
                            fontSize: "0.78rem",
                            fontWeight: 600,
                            borderRadius: "6px",
                            border: "1px solid #cbd5e1",
                            color: "#ef4444",
                            background: "#ffffff",
                            cursor: "pointer",
                            display: "flex",
                            alignItems: "center",
                            gap: "0.2rem"
                          }}
                        >
                          <X size={12} /> Remove
                        </button>
                      </div>
                    </div>
                  ) : (
                    <div>
                      <div
                        onClick={() => itemFileInputRef.current?.click()}
                        style={{
                          border: "1.5px dashed #cbd5e1",
                          borderRadius: "10px",
                          padding: "0.85rem 1rem",
                          textAlign: "center",
                          background: "#fafafa",
                          cursor: "pointer",
                          transition: "all 0.15s ease",
                          display: "flex",
                          flexDirection: "column",
                          alignItems: "center",
                          gap: "0.3rem"
                        }}
                      >
                        <div style={{ display: "flex", alignItems: "center", gap: "0.4rem", color: "#0284c7", fontWeight: 700, fontSize: "0.85rem" }}>
                          <Upload size={16} /> Choose Image
                        </div>
                        <div style={{ fontSize: "0.7rem", color: "#64748b" }}>
                          PNG, JPG, JPEG or WEBP • Max 2 MB
                        </div>
                      </div>
                    </div>
                  )}

                  {uploadError && (
                    <span style={{ fontSize: "0.78rem", color: "#ef4444", marginTop: "0.3rem", display: "flex", alignItems: "center", gap: "0.25rem" }}>
                      <AlertCircle size={12} /> {uploadError}
                    </span>
                  )}
                </div>

                {/* Image URL with preview */}
                <div>
                  <label style={{ display: "block", fontSize: "0.82rem", fontWeight: "700", color: "#0C1F41", marginBottom: "0.35rem" }}>
                    Image URL (Supabase Storage / Public Link)
                  </label>
                  <div style={{ display: "flex", gap: "0.5rem", alignItems: "center" }}>
                    <input
                      type="text"
                      value={formImageUrl}
                      onChange={(e) => setFormImageUrl(e.target.value)}
                      placeholder="https://.../menu-item-images/items/..."
                      style={{
                        flex: 1,
                        padding: "0.6rem 0.75rem",
                        borderRadius: "8px",
                        border: "1.5px solid #D9DDE4",
                        fontSize: "0.85rem",
                        boxSizing: "border-box"
                      }}
                    />
                    {!uploadedImageDataUrl && formImageUrl && (
                      <img
                        src={formImageUrl}
                        alt="Preview"
                        style={{ width: "36px", height: "36px", borderRadius: "6px", objectFit: "cover", border: "1px solid #bae6fd" }}
                        onError={(e) => { e.target.style.display = "none"; }}
                      />
                    )}
                  </div>
                  <div style={{ fontSize: "0.68rem", color: "#64748b", marginTop: "0.25rem" }}>
                    Uploaded image will be used if both options are provided.
                  </div>
                </div>

                {/* Description */}
                <div>
                  <label style={{ display: "block", fontSize: "0.82rem", fontWeight: "700", color: "#0C1F41", marginBottom: "0.35rem" }}>
                    Description (Optional)
                  </label>
                  <textarea
                    rows={2}
                    value={formDescription}
                    onChange={(e) => setFormDescription(e.target.value)}
                    placeholder="Short description of the item..."
                    style={{
                      width: "100%",
                      padding: "0.6rem 0.75rem",
                      borderRadius: "8px",
                      border: "1.5px solid #D9DDE4",
                      fontSize: "0.85rem",
                      boxSizing: "border-box",
                      fontFamily: "inherit"
                    }}
                  />
                </div>

                {/* Active Status Toggle */}
                <div style={{ display: "flex", alignItems: "center", gap: "0.5rem" }}>
                  <input
                    type="checkbox"
                    id="admin-item-active"
                    checked={formIsAvailable}
                    onChange={(e) => setFormIsAvailable(e.target.checked)}
                    style={{ width: "16px", height: "16px", accentColor: "#0284c7" }}
                  />
                  <label htmlFor="admin-item-active" style={{ fontSize: "0.85rem", fontWeight: "600", color: "#0C1F41", cursor: "pointer" }}>
                    Available in User Catalog (Active)
                  </label>
                </div>

                {formError && (
                  <div style={{ color: "#ef4444", fontSize: "0.82rem", background: "#FFE1E5", padding: "0.5rem 0.75rem", borderRadius: "6px" }}>
                    {formError}
                  </div>
                )}
              </div>

              <div
                style={{
                  display: "flex",
                  justifyContent: "flex-end",
                  gap: "0.65rem",
                  padding: "0.85rem 1.25rem",
                  borderTop: "1px solid #f0f9ff",
                  background: "#f8fafc",
                  flexShrink: 0
                }}
              >
                <button
                  type="button"
                  className="admin-btn"
                  onClick={handleCloseModal}
                  disabled={submitting}
                  style={{ padding: "0.5rem 1rem", borderRadius: "8px", border: "1px solid #D9DDE4", background: "#ffffff", cursor: "pointer" }}
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={submitting}
                  style={{
                    padding: "0.5rem 1.15rem",
                    borderRadius: "8px",
                    border: "none",
                    background: "#0284c7",
                    color: "#ffffff",
                    fontWeight: "600",
                    cursor: "pointer"
                  }}
                >
                  {submitting ? <ButtonLoader text="Saving..." /> : editingItem ? "Save Changes" : "Create Item"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Barcode View & Print Modal */}
      <BarcodeModal
        item={barcodeModalItem}
        isOpen={Boolean(barcodeModalItem)}
        onClose={() => setBarcodeModalItem(null)}
      />
    </div>
  )
}
