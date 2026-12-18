import { useState, useEffect, useMemo, useCallback, useRef } from "react"
import { createPortal } from "react-dom"
import { usePageScrollLock } from "../hooks/usePageScrollLock"
import {
  Utensils,
  Shirt,
  ShoppingBag,
  Plus,
  Minus,
  Search,
  Edit2,
  Trash2,
  CheckCircle2,
  X,
  RefreshCw,
  ArrowLeft,
  Sparkles,
  Check,
  AlertCircle,
  Mic,
  Volume2,
  SlidersHorizontal,
  Heart,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ArrowUpDown,
  LayoutGrid,
  Coffee,
  Croissant,
  Pizza,
  Soup,
  UtensilsCrossed,
  Upload,
  Link as LinkIcon,
  Image as ImageIcon,
  Barcode as BarcodeIcon,
  Percent,
  ShoppingCart
} from "lucide-react"
import { call, money, shortMoney, getCachedData, setCachedData, getStoredMenuItems, saveStoredMenuItems, clearStoredMenuItems, getCurrentUserKey, invalidateApiCache, updateItemStockInStorageAndCache, isMenuCategory, DEFAULT_SHOP_MENU_ITEMS, DEFAULT_KIRANA_MENU_ITEMS, getFallbackCatalogForCategory, isInventoryShop, stockInfo, formatQty, getAppLanguage } from "../lib/utils"
import { shopTypeFor, localName } from "../lib/shopTypeRegistry"
import { useToast } from "./common/Toast"
import { isOnline } from "../lib/connection"
import { Spinner, ButtonLoader, CardSkeleton } from "./common/Skeleton"
import { useTranslation } from "react-i18next"
import { useDbTranslation } from "../lib/translator"
import { matchesItemFuzzy, cleanVoiceQuery } from "../lib/fuzzySearch"
import { VoiceInputButton } from "./common/VoiceInputButton"
import { useSpeechInput } from "../hooks/useSpeechInput"
import { BarcodeModal } from "./common/BarcodeModal"
import { useShowBarcode } from "../hooks/useShowBarcode"
import { productGroupOf, productGroupChips, productGroupLabel } from "../lib/productGroups"
import { StockModal, StockBadge, InventorySummary } from "./common/StockModal"
import Swal from "sweetalert2"
import "../styles/Menu.css"
import { LooseUnitPicker } from "./common/LooseUnitPicker"
import { StockQtyInput } from "./common/StockQtyInput"
import { GstPicker } from "./common/GstPicker"
import { GroupFilterSelect } from "./common/GroupFilterSelect"
import { shopUsesGst, normalizeGstRate, withGst } from "../lib/gst"
import { unitLabel, formatStockQty, isLooseItem } from "../lib/units"
import { defaultImageFor, fitProductPhoto } from "../lib/defaultImages"

const getCustomItemCategoryIcon = (category) => {
  const c = String(category || "").toLowerCase()
  if (c.includes("cafe") || c.includes("tea") || c.includes("small")) return "☕"
  if (c.includes("kirana") || c.includes("grocery")) return "🛒"
  if (c.includes("cloth") || c.includes("garment")) return "👗"
  if (c.includes("hotel") || c.includes("restaurant") || c.includes("food")) return "🍽️"
  return "📦"
}

const FALLBACK_MASTER_CATALOG = [
  ...DEFAULT_SHOP_MENU_ITEMS,
  {
    id: "catalog_masala_tea",
    name: "Masala Tea",
    category: "Beverages",
    price: 20.00,
    image_url: "https://images.unsplash.com/photo-1544787219-7f47ccb76574?auto=format&fit=crop&w=400&q=80",
    is_active: true
  },
  {
    id: "catalog_cold_coffee",
    name: "Cold Coffee",
    category: "Beverages",
    price: 75.00,
    image_url: "https://images.unsplash.com/photo-1517701550927-30cf4ba1dba5?auto=format&fit=crop&w=400&q=80",
    is_active: true
  },
  {
    id: "catalog_margherita_pizza",
    name: "Margherita Pizza",
    category: "Snacks",
    price: 140.00,
    image_url: "https://images.unsplash.com/photo-1604382355076-af4b0eb60143?auto=format&fit=crop&w=400&q=80",
    is_active: true
  },
  {
    id: "catalog_veg_burger",
    name: "Veg Burger",
    category: "Snacks",
    price: 80.00,
    image_url: "https://images.unsplash.com/photo-1550547660-d9450f859349?auto=format&fit=crop&w=400&q=80",
    is_active: true
  },
  {
    id: "catalog_french_fries",
    name: "French Fries",
    category: "Snacks",
    price: 65.00,
    image_url: "https://images.unsplash.com/photo-1573080496219-bb080dd4f877?auto=format&fit=crop&w=400&q=80",
    is_active: true
  },
  {
    id: "catalog_samosa",
    name: "Samosa (2 pcs)",
    category: "Snacks",
    price: 30.00,
    image_url: "https://images.unsplash.com/photo-1601050690597-df0568f70950?auto=format&fit=crop&w=400&q=80",
    is_active: true
  }
]

function MenuImageThumbnail({ src, alt, className = "mob-item-thumb", wrapClassName = "mob-item-thumb-wrap", iconSize = 22 }) {
  const [failed, setFailed] = useState(false)

  useEffect(() => {
    setFailed(false)
  }, [src])

  return (
    <div className={wrapClassName}>
      {src && !failed ? (
        <img
          src={src}
          alt={alt || "Item"}
          className={className}
          onError={() => setFailed(true)}
          loading="lazy"
        />
      ) : (
        <div className="menu-thumb-fallback-icon">
          <Utensils size={iconSize} />
        </div>
      )}
    </div>
  )
}

const MENU_VIEW_KEY = "slipzo_menu_view"
const OWN_CATEGORY = "__own__" // "+ Add your own category" in the category list

// "Add Your Item" starts on the shop's own category (chosen at sign up / in the shop profile); the owner can pick
// another one or type their own
const SHOP_CATEGORY_LABELS = {
  small_business: "Small Business / Cafe & Tea",
  kirana_grocery: "Kirana / Grocery Shop",
  clothing_garments: "Cloth & Garments Shop",
  hotel_food: "Hotel or Food Restaurant"
}
const shopCategoryLabel = (type) => {
  const t = String(type || "").trim().toLowerCase()
  if (SHOP_CATEGORY_LABELS[t]) return SHOP_CATEGORY_LABELS[t]
  if (t.includes("kirana") || t.includes("grocery")) return SHOP_CATEGORY_LABELS.kirana_grocery
  if (t.includes("cloth") || t.includes("garment")) return SHOP_CATEGORY_LABELS.clothing_garments
  if (t.includes("hotel") || t.includes("restaurant") || t.includes("food")) return SHOP_CATEGORY_LABELS.hotel_food
  if (t.includes("small") || t.includes("cafe") || t.includes("tea")) return SHOP_CATEGORY_LABELS.small_business
  return "General"
}

export function Menu({ setView, requireAuth, user }) {
  const { t } = useTranslation()
  const { tDb, formatNum, lang } = useDbTranslation()
  const userKey = getCurrentUserKey(user)
  const { success: toastSuccess, error: toastError } = useToast()
  // Items live on the server: with no internet the list can be seen (the copy on this device) but not changed
  const needsInternet = () => {
    if (isOnline()) return false
    toastError(t("offline.itemsNeedInternet", "You're offline. Adding or changing items needs the internet."))
    return true
  }

  // View state: 'my_menu' (Shop Menu) | 'add_items' (Catalog Grid)
  // The address bar stays on /menu for both screens, so a page reload used to drop the user from
  // "Available Items" back to the list. The tab remembers the screen; leaving Menu clears it.
  const [currentView, setCurrentView] = useState(() => {
    try {
      return sessionStorage.getItem(MENU_VIEW_KEY) === "add_items" ? "add_items" : "my_menu"
    } catch (e) {
      return "my_menu"
    }
  })

  useEffect(() => {
    try {
      if (currentView === "add_items") sessionStorage.setItem(MENU_VIEW_KEY, "add_items")
      else sessionStorage.removeItem(MENU_VIEW_KEY)
    } catch (e) {}
  }, [currentView])

  // Unmount means the user left the Menu page; a reload never runs this
  useEffect(() => {
    return () => {
      try { sessionStorage.removeItem(MENU_VIEW_KEY) } catch (e) {}
    }
  }, [])

  // User shop business type context
  const cachedShop = getCachedData("/shop")
  const defaultBusinessType = cachedShop?.business_type || "small_business"
  const [selectedBusinessType, setSelectedBusinessType] = useState(defaultBusinessType)
  // Cafe / tea / small business and hotel / restaurant shops do not use barcodes at all
  const showBarcode = useShowBarcode(selectedBusinessType)
  const isMenu = isMenuCategory(selectedBusinessType)
  // Kirana / grocery and cloth shops keep stock for every item
  const isInventory = isInventoryShop(selectedBusinessType)
  // Loose items (kg, litre, ...) are for those two shop types only, not cafe / hotel / restaurant
  const usesLoose = isInventory
  const [stockItem, setStockItem] = useState(null) // item whose stock popup is open
  const [stockFilter, setStockFilter] = useState("all") // "all" | "low" | "out" | "untracked"
  const [addStockQty, setAddStockQty] = useState("")
  const [addLowAlert, setAddLowAlert] = useState("5")
  const [customStockQty, setCustomStockQty] = useState("")
  // loose items: measuring unit per form ("" = pieces)
  const [customUnit, setCustomUnit] = useState("")
  const [addUnit, setAddUnit] = useState("")
  const [editUnit, setEditUnit] = useState("")
  // GST % per form (used when the shop has GST turned on in its profile)
  const [gstShop, setGstShop] = useState(() => getCachedData("/shop") || {})
  const usesGst = shopUsesGst(gstShop)
  const [customGst, setCustomGst] = useState("0")
  const [addGst, setAddGst] = useState("0")
  const [editGst, setEditGst] = useState("0")
  const [showAddGst, setShowAddGst] = useState(false)
  const [showEditGst, setShowEditGst] = useState(false)
  const [showCustomGst, setShowCustomGst] = useState(false)
  const [customLowAlert, setCustomLowAlert] = useState("5")

  useEffect(() => {
    const handleShopUpdate = (e) => {
      if (e?.detail) setGstShop(e.detail)
    }
    window.addEventListener("slipzo_shop_updated", handleShopUpdate)
    return () => window.removeEventListener("slipzo_shop_updated", handleShopUpdate)
  }, [])

  // reads the two opening-stock inputs; returns { error } or { fields } to send with POST /menu
  const readOpeningStock = (qtyText, alertText) => {
    if (!isInventory) return { fields: {} }
    if (String(qtyText).trim() === "") {
      return { error: t("stock.errOpeningRequired", "Please enter opening stock."), field: "qty" }
    }
    const q = Number(qtyText)
    if (!Number.isFinite(q) || q < 0) return { error: t("stock.errOpening", "Opening stock must be 0 or more."), field: "qty" }
    const fields = { stock_qty: q }
    if (String(alertText).trim() !== "") {
      const a = Number(alertText)
      if (!Number.isFinite(a) || a < 0) return { error: t("stock.errAlert", "Low-stock alert must be 0 or more."), field: "alert" }
      fields.low_stock_alert = a
    }
    return { fields }
  }
  // a stock problem: the error shows under that field, which is scrolled into view and focused
  const [stockFieldError, setStockFieldError] = useState({ form: "", field: "", text: "" })
  const goToStockField = (form, problem) => {
    setStockFieldError({ form, field: problem.field || "qty", text: problem.error })
    const id = `${form}-${problem.field === "alert" ? "alert" : "stock"}`
    setTimeout(() => {
      const el = document.getElementById(id)
      if (!el) return
      el.scrollIntoView({ behavior: "smooth", block: "center" })
      el.focus({ preventScroll: true })
    }, 0)
  }
  const stockErrorFor = (form, field) => (stockFieldError.form === form && stockFieldError.field === field && stockFieldError.text
    ? <span className="stock-field-error" role="alert">{stockFieldError.text}</span>
    : null)
  // stock fields for the item kept on screen after it is added
  const localStockFields = (res, fields) => ({
    track_stock: res?.track_stock ?? (fields.stock_qty !== undefined),
    stock_qty: res?.stock_qty ?? (fields.stock_qty !== undefined ? fields.stock_qty : null),
    low_stock_alert: res?.low_stock_alert ?? (fields.low_stock_alert !== undefined ? fields.low_stock_alert : 5)
  })
  const handleStockSaved = (result) => {
    if (!result?.id) return
    setItems((prev) => {
      const next = prev.map((it) => (it.id === result.id ? { ...it, stock_qty: result.stock_qty, track_stock: result.track_stock, low_stock_alert: result.low_stock_alert } : it))
      saveStoredMenuItems(next, user)
      return next
    })
    toastSuccess(t("stock.saved", "Stock updated"))
  }

  const isDefaultBarcodeActiveForBusinessType = (bType, catItem) => {
    if (catItem) {
      const bcode = String(catItem.barcode || "").toLowerCase()
      const itemBType = String(catItem.business_type || "").toLowerCase()
      if (bcode.startsWith("hotel-") || bcode.startsWith("sb-") || bcode.startsWith("cafe-") || itemBType.includes("hotel") || itemBType.includes("food") || itemBType.includes("small_business") || itemBType.includes("cafe")) {
        return false
      }
      if (bcode.startsWith("kg-") || bcode.startsWith("kirana-") || bcode.startsWith("cg-") || bcode.startsWith("cloth-") || bcode.startsWith("garment-") || itemBType.includes("kirana") || itemBType.includes("clothing")) {
        return true
      }
    }

    const currentShop = getCachedData("/shop") || {}
    const rawType = String(bType || selectedBusinessType || currentShop.business_type || user?.business_type || "").toLowerCase()
    
    if (rawType.includes("hotel") || rawType.includes("food") || rawType.includes("small_business") || rawType.includes("cafe")) {
      return false
    }
    if (rawType.includes("kirana") || rawType.includes("grocery") || rawType.includes("cloth") || rawType.includes("garment")) {
      return true
    }

    return false
  }

  // photos that could not be loaded (a blocked or missing link): the card shows the usual picture instead of a blank box
  const [brokenPhotos, setBrokenPhotos] = useState(() => new Set())
  const photoFailed = (url) => setBrokenPhotos((prev) => (prev.has(url) ? prev : new Set(prev).add(url)))

  const getItemPlaceholderIcon = (category, sz = 22, name = "") => {
    const cat = (category || "").toLowerCase()
    const isCloth = (selectedBusinessType || "").toLowerCase().includes("clothing") || (selectedBusinessType || "").toLowerCase().includes("garment") || cat.includes("wear") || cat.includes("cloth") || cat.includes("garment") || cat.includes("shirt") || cat.includes("saree") || cat.includes("dress") || cat.includes("kids") || cat.includes("jacket")
    const isFood = (selectedBusinessType || "").toLowerCase().includes("hotel") || (selectedBusinessType || "").toLowerCase().includes("food") || cat.includes("food") || cat.includes("bread") || cat.includes("beverage") || cat.includes("chai") || cat.includes("roti") || cat.includes("snack")
    // a picture rather than a bare icon: a covered dish for food, a box for everything else (sz is kept for callers)
    void sz
    return <img className="menu-default-img" src={defaultImageFor({ name, businessType: isCloth ? "cloth" : (isFood ? "food" : selectedBusinessType), category })} alt="" />
  }

  // Listen to shop updates to sync business type and clear personal menu
  useEffect(() => {
    const handleShopUpdate = (e) => {
      const updatedShop = e?.detail || getCachedData("/shop")
      if (updatedShop) setGstShop(updatedShop)
      if (updatedShop?.business_type) {
        setSelectedBusinessType(updatedShop.business_type)
        // Reset items to empty array & reload to ensure clean state
        setItems([])
        clearStoredMenuItems(user)
        loadUserMenu(true)
        loadMasterCatalog(updatedShop.business_type)
      }
    }
    const handleMenuUpdate = (e) => {
      // a list that came with the message is used as it is, even an empty one (reloading here would
      // save the list again, send this message again and loop for a shop with no items yet)
      if (Array.isArray(e?.detail?.items)) {
        setItems(e.detail.items)
      } else if (e?.detail?.updatedItem) {
        const { id, stock_qty, track_stock, low_stock_alert } = e.detail.updatedItem
        setItems((prev) => prev.map((it) => (it.id === id ? { ...it, stock_qty, track_stock, low_stock_alert } : it)))
      } else {
        loadUserMenu(false)
      }
    }
    const handleStockUpdated = (e) => {
      const { id, stock_qty, track_stock, low_stock_alert } = e?.detail || {}
      if (!id) return
      setItems((prev) => prev.map((it) => (it.id === id ? { ...it, stock_qty, track_stock, low_stock_alert } : it)))
    }
    window.addEventListener("slipzo_shop_updated", handleShopUpdate)
    window.addEventListener("slipzo-menu-update", handleMenuUpdate)
    window.addEventListener("slipzo-stock-updated", handleStockUpdated)
    return () => {
      window.removeEventListener("slipzo_shop_updated", handleShopUpdate)
      window.removeEventListener("slipzo-menu-update", handleMenuUpdate)
      window.removeEventListener("slipzo-stock-updated", handleStockUpdated)
    }
  }, [user, userKey])

  // ==========================================
  // STATE A: "MY MENU" (Personal Menu)
  // ==========================================
  const cachedItems = getCachedData("/menu")
  const [items, setItems] = useState(() => {
    const isCloth = (defaultBusinessType || "").toLowerCase().includes("clothing") || (defaultBusinessType || "").toLowerCase().includes("garment")
    const filterForCloth = (arr) => {
      if (!Array.isArray(arr) || !isCloth) return Array.isArray(arr) ? arr : []
      return arr.filter(it => {
        const itCat = (it.category || "").toLowerCase()
        return !itCat.includes("tea") && !itCat.includes("chai") && !itCat.includes("coffee") && !itCat.includes("snack") && !itCat.includes("beverage") && !itCat.includes("bread") && !itCat.includes("food")
      })
    }
    const stored = getStoredMenuItems(user)
    if (Array.isArray(stored) && stored.length > 0) return filterForCloth(stored)
    if (Array.isArray(cachedItems) && cachedItems.length > 0) return filterForCloth(cachedItems)
    return []
  })
  // With nothing to show yet, an empty list must not read as "your menu is empty"
  const [loading, setLoading] = useState(() => Boolean(user) && items.length === 0)
  // a search started from the header's search box arrives here already filled in
  const [search, setSearch] = useState(() => {
    try {
      const fromHeader = sessionStorage.getItem("slipzo_menu_search")
      if (fromHeader) {
        sessionStorage.removeItem("slipzo_menu_search")
        return fromHeader
      }
    } catch (_) {}
    return ""
  })
  useEffect(() => {
    const onHeaderSearch = (e) => {
      if (typeof e?.detail === "string") {
        setSearch(e.detail)
        try { sessionStorage.removeItem("slipzo_menu_search") } catch (_) {}
      }
    }
    window.addEventListener("slipzo_menu_search", onHeaderSearch)
    return () => window.removeEventListener("slipzo_menu_search", onHeaderSearch)
  }, [])
  const [selectedCategory, setSelectedCategory] = useState("all")
  const [myMenuSort, setMyMenuSort] = useState("Latest")
  const [sortOpen, setSortOpen] = useState(false)
  const [myMenuPage, setMyMenuPage] = useState(1)
  const [myMenuPageSize, setMyMenuPageSize] = useState(12)

  // Edit personal item modal
  const [editingItem, setEditingItem] = useState(null)
  const [editName, setEditName] = useState("")
  const [editPrice, setEditPrice] = useState("")
  const [editActive, setEditActive] = useState(true)
  const [editBarcodeActive, setEditBarcodeActive] = useState(true)
  const [editAddQty, setEditAddQty] = useState("") // stock to add while editing (kirana / cloth shops)
  const [isUpdatingPrice, setIsUpdatingPrice] = useState(false)
  const [editFormError, setEditFormError] = useState("")

  // Delete item state
  const [deletingId, setDeletingId] = useState(null)

  // ==========================================
  // STATE B: "ADD ITEMS" (Master Catalog)
  // ==========================================
  const [catalogItems, setCatalogItems] = useState([])
  const [catalogLoading, setCatalogLoading] = useState(false)
  const [catalogSearch, setCatalogSearch] = useState("")
  const [catalogCategory, setCatalogCategory] = useState("all")
  const [catalogSort, setCatalogSort] = useState("Popular")
  const [catalogPage, setCatalogPage] = useState(1)
  // catalog "Available Items": 12 products per page by default, two full rows of 6 (the newest products are listed first)
  const [catalogPageSize, setCatalogPageSize] = useState(12)

  const scrollToMenuTop = () => {
    try {
      window.scrollTo({ top: 0, behavior: "smooth" })
      document.documentElement.scrollTo({ top: 0, behavior: "smooth" })
      document.body.scrollTo({ top: 0, behavior: "smooth" })
      const catalogEl = document.querySelector(".menu-section-subheader") || document.querySelector(".menu-page-container") || document.querySelector(".menu-items-grid")
      if (catalogEl) {
        catalogEl.scrollIntoView({ behavior: "smooth", block: "start" })
      }
    } catch (e) {
      window.scrollTo(0, 0)
    }
  }

  const isFirstMountCatalog = useRef(true)
  useEffect(() => {
    if (isFirstMountCatalog.current) {
      isFirstMountCatalog.current = false
      return
    }
    scrollToMenuTop()
  }, [catalogPage])

  const isFirstMountMyMenu = useRef(true)
  useEffect(() => {
    if (isFirstMountMyMenu.current) {
      isFirstMountMyMenu.current = false
      return
    }
    scrollToMenuTop()
  }, [myMenuPage])
  const [filterOpen, setFilterOpen] = useState(false)
  const [favorites, setFavorites] = useState(() => new Set())

  // Add confirmation modal
  const [selectedCatalogItem, setSelectedCatalogItem] = useState(null)
  const [customPrice, setCustomPrice] = useState("")
  const [addBarcodeActive, setAddBarcodeActive] = useState(() => isDefaultBarcodeActiveForBusinessType(defaultBusinessType))
  const [isSubmittingAdd, setIsSubmittingAdd] = useState(false)
  const [addFormError, setAddFormError] = useState("")

  // Barcode View & Print Modal
  const [barcodeModalItem, setBarcodeModalItem] = useState(null)

  // Custom Item Creation Modal State
  const [isCustomModalOpen, setIsCustomModalOpen] = useState(false)
  const [customName, setCustomName] = useState("")
  const [customCat, setCustomCat] = useState(() => shopCategoryLabel(defaultBusinessType) || "General")
  const [customCatOwn, setCustomCatOwn] = useState("") // category typed by the owner (customCat is OWN_CATEGORY)
  const [customItemPrice, setCustomItemPrice] = useState("")
  const [customBarcode, setCustomBarcode] = useState("")
  const [customBarcodeActive, setCustomBarcodeActive] = useState(() => isDefaultBarcodeActiveForBusinessType(defaultBusinessType))
  const [customImageUrl, setCustomImageUrl] = useState("")
  const [customImagePreview, setCustomImagePreview] = useState("")
  const [isCreatingCustom, setIsCreatingCustom] = useState(false)
  const [customFormError, setCustomFormError] = useState("")
  const customFileInputRef = useRef(null)

  useEffect(() => {
    const handleBack = (e) => {
      if (isCustomModalOpen || selectedCatalogItem || editingItem || barcodeModalItem || stockItem) {
        e.preventDefault()
        setStockItem(null)
        setIsCustomModalOpen(false)
        setSelectedCatalogItem(null)
        setEditingItem(null)
        setBarcodeModalItem(null)
        return
      }
      if (currentView === "add_items") {
        e.preventDefault()
        setCurrentView("my_menu")
        return
      }
    }
    window.addEventListener("slipzo_handle_back_button", handleBack)
    return () => window.removeEventListener("slipzo_handle_back_button", handleBack)
  }, [isCustomModalOpen, selectedCatalogItem, editingItem, barcodeModalItem, stockItem, currentView])

  const handleOpenCustomModal = () => {
    if (needsInternet()) return
    setCustomName("")
    setCustomCat(shopCategoryLabel(selectedBusinessType))
    setCustomCatOwn("")
    setCustomItemPrice("")
    setCustomBarcode("")
    setCustomBarcodeActive(isDefaultBarcodeActiveForBusinessType(selectedBusinessType))
    setCustomImageUrl("")
    setCustomImagePreview("")
    setCustomFormError("")
    setCustomStockQty("")
    setStockFieldError({ form: "", field: "", text: "" })
    setCustomLowAlert("5")
    setCustomUnit("")
    setCustomGst("0")
    setShowCustomGst(usesGst)
    setIsCustomModalOpen(true)
  }

  const handleCloseCustomModal = () => {
    setIsCustomModalOpen(false)
    setCustomName("")
    setCustomCat(shopCategoryLabel(selectedBusinessType))
    setCustomCatOwn("")
    setCustomItemPrice("")
    setCustomBarcode("")
    setCustomBarcodeActive(isDefaultBarcodeActiveForBusinessType(selectedBusinessType))
    setCustomImageUrl("")
    setCustomImagePreview("")
    setCustomFormError("")
  }

  const handleCustomImageFileChange = (e) => {
    const file = e.target?.files?.[0]
    if (!file) return

    if (file.size > 5 * 1024 * 1024) {
      setCustomFormError("Image file size must be less than 5MB.")
      return
    }

    const reader = new FileReader()
    reader.onloadend = () => {
      setCustomImagePreview(reader.result)
      setCustomImageUrl(reader.result)
    }
    reader.readAsDataURL(file)
  }

  const handleRemoveCustomImage = () => {
    setCustomImageUrl("")
    setCustomImagePreview("")
    if (customFileInputRef.current) {
      customFileInputRef.current.value = ""
    }
  }

  const handleCustomItemPriceChange = (val) => {
    setCustomItemPrice(val)
    setCustomFormError("")
  }

  const handleCustomNameChange = (val) => {
    setCustomName(val)
    setCustomFormError("")
  }

  const handleSaveCustomItem = async (e) => {
    e?.preventDefault()
    if (needsInternet()) return
    if (isCreatingCustom) return

    const trimmedName = customName.trim()
    if (!trimmedName) {
      setCustomFormError("Item name is required.")
      return
    }

    const numPrice = parseFloat(customItemPrice)
    if (customItemPrice === "" || isNaN(numPrice) || numPrice <= 0) {
      setCustomFormError("Enter a valid price.")
      return
    }

    const isDuplicate = items.some(
      (it) => (it.name || "").trim().toLowerCase() === trimmedName.toLowerCase()
    )
    if (isDuplicate) {
      setCustomFormError("A product with this name is already in your menu.")
      return
    }

    let itemCategory = customCat.trim() || "General"
    if (customCat === OWN_CATEGORY) {
      const typed = customCatOwn.trim().replace(/\s+/g, " ")
      if (!typed) {
        setCustomFormError("Please enter a category name.")
        return
      }
      // typed an existing category in another spelling ("starters"): keep one category, not two
      itemCategory = customCategoryOptions.find((c) => c.toLowerCase() === typed.toLowerCase()) || typed
    }

    const customStock = readOpeningStock(customStockQty, customLowAlert)
    if (customStock.error) {
      goToStockField("cp", customStock)
      return
    }

    const isCatalogDuplicate = catalogItems.some(
      (it) => (it.name || "").trim().toLowerCase() === trimmedName.toLowerCase()
    )
    if (isCatalogDuplicate) {
      setCustomFormError(`"${trimmedName}" already exists in the catalog. You can add it directly from the catalog.`)
      return
    }

    setIsCreatingCustom(true)
    setCustomFormError("")
    try {
      const finalImage = customImagePreview || customImageUrl || ""
      const payload = {
        name: trimmedName,
        category: itemCategory,
        custom_price: numPrice,
        price: numPrice,
        image_url: finalImage,
        // the barcode field is hidden for a loose item, so a code typed before switching is not kept
        barcode: (!customUnit && customBarcode.trim()) || undefined,
        barcode_active: customBarcodeActive,
        is_custom: true,
        unit: customUnit || null,
        gst_rate: normalizeGstRate(customGst),
        ...customStock.fields
      }

      const res = await call("/menu", {
        method: "POST",
        body: JSON.stringify(payload)
      })

      const newItem = {
        id: res?.id || res?.menu_item_id || `custom_${Date.now()}`,
        menu_item_id: res?.id || res?.menu_item_id || `custom_${Date.now()}`,
        name: trimmedName,
        category: itemCategory,
        own_category: !catalogItems.some((c) => (c.category || "").trim().toLowerCase() === itemCategory.toLowerCase()),
        price: numPrice,
        custom_price: numPrice,
        is_active: true,
        image_url: finalImage,
        barcode: (!customUnit && customBarcode.trim()) || res?.barcode || `BC${Math.floor(1000000000 + Math.random() * 9000000000)}`,
        barcode_active: customBarcodeActive,
        unit: customUnit || "",
        gst_rate: normalizeGstRate(customGst),
        ...localStockFields(res, customStock.fields)
      }

      setItems((prev) => {
        const next = [newItem, ...prev]
        saveStoredMenuItems(next, user)
        return next
      })

      const finalGst = normalizeGstRate(customGst)
      if (finalGst > 0 && !usesGst) {
        const updatedShop = { ...(getCachedData("/shop") || {}), gst_enabled: 1 }
        setCachedData("/shop", updatedShop)
        setGstShop(updatedShop)
        window.dispatchEvent(new CustomEvent("slipzo_shop_updated", { detail: updatedShop }))
        call("/shop", { method: "PUT", body: JSON.stringify(updatedShop) }).catch(() => {})
      }

      invalidateApiCache("/menu")
      toastSuccess(t("menu.createdCustom", "Created custom product \"{{name}}\"", { name: trimmedName }))
      handleCloseCustomModal()
    } catch (err) {
      console.error("Error creating custom item:", err)
      setCustomFormError(err?.message || "Unable to add the item. Please try again.")
    } finally {
      setIsCreatingCustom(false)
    }
  }

  // ==========================================
  // BODY SCROLL LOCK WHEN MODAL IS OPEN
  // ==========================================
  const isAnyMenuModalOpen = Boolean(
    selectedCatalogItem ||
    editingItem ||
    isCustomModalOpen ||
    barcodeModalItem
  )

  usePageScrollLock(isAnyMenuModalOpen)

  // ==========================================
  // SPEECH RECOGNITION
  // ==========================================
  const {
    isListening,
    transcript,
    browserSupportsSpeech,
    errorMsg,
    startListening,
    stopListening,
    resetTranscript
  } = useSpeechInput()

  useEffect(() => {
    if (transcript) {
      const clean = transcript.trim().replace(/\s*[.,!?;:]+$/, "").trim()
      if (currentView === "my_menu") {
        setSearch(clean)
      } else {
        setCatalogSearch(clean)
      }
    }
  }, [transcript, currentView])

  useEffect(() => {
    if (errorMsg) {
      toastError(errorMsg || "Couldn't recognize speech. Please try again.")
    }
  }, [errorMsg])

  const handleVoiceSearchResult = (text) => {
    const clean = cleanVoiceQuery(text)
    if (currentView === "my_menu") {
      setSearch(clean)
    } else {
      setCatalogSearch(clean)
    }
  }

  // Fetch logged-in user's personal menu
  const loadUserMenu = async (showSpinner = false) => {
    try {
      if (showSpinner) setLoading(true)
      const cachedShop = getCachedData("/shop")
      const currentBType = (cachedShop?.business_type || selectedBusinessType || "small_business").toLowerCase()
      const data = await call(`/menu?business_type=${encodeURIComponent(currentBType)}`, { noCache: true }).catch(() => null)

      const isCloth = currentBType.includes("clothing") || currentBType.includes("garment")
      const isKirana = currentBType.includes("kirana") || currentBType.includes("grocery")

      const filterForCategory = (arr) => {
        if (!Array.isArray(arr)) return []
        if (isCloth) {
          return arr.filter(it => {
            const itCat = (it.category || "").toLowerCase()
            return !itCat.includes("tea") && !itCat.includes("chai") && !itCat.includes("coffee") && !itCat.includes("snack") && !itCat.includes("beverage") && !itCat.includes("bread") && !itCat.includes("food")
          })
        }
        if (isKirana) {
          return arr.filter(it => {
            const name = (it.name || "").toLowerCase()
            const itCat = (it.category || "").toLowerCase()
            const isCafeOnly = (itCat.includes("bakery") || itCat.includes("snack")) && (name.includes("croissant") || name.includes("cappuccino") || name.includes("club sandwich") || name.includes("muffin"))
            return !isCafeOnly
          })
        }
        return arr
      }

      if (Array.isArray(data)) {
        const cleanData = filterForCategory(data)
        setItems(cleanData)
        saveStoredMenuItems(cleanData, user)
      } else {
        const local = getStoredMenuItems(user)
        const cleanLocal = filterForCategory(local)
        setItems(cleanLocal)
      }
    } catch (err) {
      console.warn("Failed to load user menu, using offline storage:", err)
      const cachedShop = getCachedData("/shop")
      const currentBType = (cachedShop?.business_type || selectedBusinessType || "small_business").toLowerCase()
      const isCloth = currentBType.includes("clothing") || currentBType.includes("garment")
      const isKirana = currentBType.includes("kirana") || currentBType.includes("grocery")
      const local = getStoredMenuItems(user)
      const cleanLocal = local.filter(it => {
        const itCat = (it.category || "").toLowerCase()
        const name = (it.name || "").toLowerCase()
        if (isCloth) return !itCat.includes("tea") && !itCat.includes("chai") && !itCat.includes("coffee") && !itCat.includes("snack") && !itCat.includes("beverage") && !itCat.includes("bread") && !itCat.includes("food")
        if (isKirana) return !((itCat.includes("bakery") || itCat.includes("snack")) && (name.includes("croissant") || name.includes("cappuccino") || name.includes("club sandwich") || name.includes("muffin")))
        return true
      })
      setItems(cleanLocal)
    } finally {
      if (showSpinner) setLoading(false)
    }
  }

  // Fetch master catalog for adding items based on business type
  const loadMasterCatalog = async (bType = selectedBusinessType) => {
    try {
      setCatalogLoading(true)
      const cachedShop = getCachedData("/shop")
      const currentBType = (bType || cachedShop?.business_type || "small_business").toLowerCase()
      const data = await call(`/menu/catalog?business_type=${encodeURIComponent(currentBType)}`).catch(() => null)
      if (Array.isArray(data) && data.length > 0) {
        setCatalogItems(data)
      } else {
        setCatalogItems(getFallbackCatalogForCategory(currentBType))
      }
    } catch (err) {
      console.warn("Could not load master catalog from API, using fallback:", err)
      const cachedShop = getCachedData("/shop")
      const currentBType = (bType || cachedShop?.business_type || "small_business").toLowerCase()
      setCatalogItems(getFallbackCatalogForCategory(currentBType))
    } finally {
      setCatalogLoading(false)
    }
  }

  useEffect(() => {
    if (user) {
      loadUserMenu(items.length === 0)
      loadMasterCatalog(selectedBusinessType)
    }
  }, [user, userKey, selectedBusinessType])

  useEffect(() => {
    if (currentView === "add_items") {
      loadMasterCatalog()
    }
  }, [currentView])

  // Extract categories dynamically from user's actual personal menu items
  // Filter chips: the shop type's 4-5 product groups that have items (see lib/productGroups)
  const myMenuCategories = useMemo(() => {
    const list = [{ id: "all", label: t("menu.allItems", "All Items") }]
    productGroupChips(items, selectedBusinessType).forEach((g) => {
      list.push({ id: g.id, label: productGroupLabel(t, selectedBusinessType, g), icon: g.icon })
    })
    return list
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [items, selectedBusinessType, lang])

  // a chosen group that no longer has items (item removed, shop type changed) goes back to "All"
  useEffect(() => {
    if (selectedCategory !== "all" && !myMenuCategories.some((c) => c.id === selectedCategory)) setSelectedCategory("all")
  }, [myMenuCategories, selectedCategory])

  // Categories for the Add Menu screen: the catalog's, plus those of the shop's own custom items
  const catalogCategories = useMemo(() => {
    const set = new Set()
    ;[...catalogItems, ...items].forEach((it) => {
      if (it.category && typeof it.category === "string" && it.category.trim()) {
        set.add(it.category.trim())
      }
    })
    const list = [{ id: "all", label: "All" }]
    Array.from(set).forEach((cat) => {
      list.push({ id: cat, label: cat })
    })
    return list
  }, [catalogItems, items])

  // Category list of "Add Your Item": the shop's own category first, then the ones already in use
  const customCategoryOptions = useMemo(() => {
    const shopCat = shopCategoryLabel(selectedBusinessType)
    const seen = new Set([shopCat.toLowerCase()])
    const rest = []
    catalogCategories.forEach(({ id }) => {
      const key = id.toLowerCase()
      if (id === "all" || seen.has(key)) return
      seen.add(key)
      rest.push(id)
    })
    return [shopCat, ...rest.sort((a, b) => a.localeCompare(b))]
  }, [catalogCategories, selectedBusinessType])

  // Added item ids
  const addedMenuItemIds = useMemo(() => {
    return new Set(items.map((i) => i.menu_item_id || i.id))
  }, [items])

  // Filter & sort user menu items from actual items
  const filteredUserItems = useMemo(() => {
    const q = search.trim()
    let res = items.filter((it) => {
      const matchesSearch = !q || matchesItemFuzzy(it, q, { tDb, lang })
      const matchesCat = selectedCategory === "all" || productGroupOf(it, selectedBusinessType) === selectedCategory
      let matchesStock = true
      if (isInventory && stockFilter !== "all") {
        const level = stockInfo(it).level
        matchesStock = stockFilter === "untracked" ? level === "none" : level === stockFilter
      }
      return matchesSearch && matchesCat && matchesStock
    })

    if (myMenuSort === "Price: Low to High") {
      res = [...res].sort((a, b) => Number(a.price || 0) - Number(b.price || 0))
    } else if (myMenuSort === "Price: High to Low") {
      res = [...res].sort((a, b) => Number(b.price || 0) - Number(a.price || 0))
    } else if (myMenuSort === "Name") {
      res = [...res].sort((a, b) => (a.name || "").localeCompare(b.name || ""))
    }
    return res
  }, [items, search, selectedCategory, selectedBusinessType, myMenuSort, isInventory, stockFilter, tDb, lang])

  const totalMyMenuPages = useMemo(() => {
    return Math.ceil(filteredUserItems.length / myMenuPageSize) || 1
  }, [filteredUserItems.length, myMenuPageSize])

  const paginatedUserItems = useMemo(() => {
    const start = (myMenuPage - 1) * myMenuPageSize
    return filteredUserItems.slice(start, start + myMenuPageSize)
  }, [filteredUserItems, myMenuPage, myMenuPageSize])

  useEffect(() => {
    setMyMenuPage(1)
  }, [search, selectedCategory, myMenuSort])

  // The Add Menu screen lists the master catalog plus the shop's own custom items. A custom item is created
  // from this screen ("Add Your Item") but lives only in My Menu, so searching for it here used to say
  // "No matching items found" right after it was made. They show as "Added", like added catalog items.
  const addMenuItems = useMemo(() => {
    const catalogIds = new Set(catalogItems.map((c) => c.id))
    const catalogNames = new Set(catalogItems.map((c) => (c.name || "").trim().toLowerCase()))
    const own = items
      .filter((it) => !catalogIds.has(it.menu_item_id) && !catalogIds.has(it.id) &&
        !catalogNames.has((it.name || "").trim().toLowerCase()))
      .map((it) => ({
        ...it,
        id: it.menu_item_id || it.id,
        price: it.custom_price ?? it.price,
        is_added: true,
        is_own_item: true
      }))
    return own.length ? [...catalogItems, ...own] : catalogItems
  }, [catalogItems, items])

  // Filter & sort the Add Menu list (catalog + own custom items)
  const filteredCatalogItems = useMemo(() => {
    const q = catalogSearch.trim()
    let res = addMenuItems.filter((it) => {
      const matchesSearch = !q || matchesItemFuzzy(it, q, { tDb, lang })
      const matchesCat = catalogCategory === "all" || productGroupOf(it, selectedBusinessType) === catalogCategory
      return matchesSearch && matchesCat
    })

    if (catalogSort === "Price: Low to High") {
      res = [...res].sort((a, b) => Number(a.price || 0) - Number(b.price || 0))
    } else if (catalogSort === "Price: High to Low") {
      res = [...res].sort((a, b) => Number(b.price || 0) - Number(a.price || 0))
    } else if (catalogSort === "Popular") {
      res = [...res].sort((a, b) => (favorites.has(b.id) ? 1 : 0) - (favorites.has(a.id) ? 1 : 0))
    }
    return res
  }, [addMenuItems, catalogSearch, catalogCategory, catalogSort, favorites, selectedBusinessType, tDb, lang])

  const totalCatalogPages = useMemo(() => {
    return Math.ceil(filteredCatalogItems.length / catalogPageSize) || 1
  }, [filteredCatalogItems.length, catalogPageSize])

  const paginatedCatalogItems = useMemo(() => {
    const start = (catalogPage - 1) * catalogPageSize
    return filteredCatalogItems.slice(start, start + catalogPageSize)
  }, [filteredCatalogItems, catalogPage, catalogPageSize])

  // Dynamic catalog: the shop type's own products come first, then the ones every shop of its main category gets, then
  // those of other main categories the admin linked to it. A heading starts each part (only when there is more than one
  // part and the list is in the catalog's own order).
  const sectionKey = (it) => (it?.section === "linked" ? `linked:${it.section_category?.id || ""}` : it?.section || "")
  const catalogHasSections = useMemo(() =>
    catalogSort !== "Price: Low to High" && catalogSort !== "Price: High to Low" && catalogSort !== "Popular" &&
    new Set(filteredCatalogItems.filter((it) => it.section).map(sectionKey)).size > 1,
  [filteredCatalogItems, catalogSort])
  const catalogSectionHeading = (catItem, idx) => {
    if (!catalogHasSections || !["dedicated", "common", "linked"].includes(catItem.section)) return null
    const prev = idx > 0 ? paginatedCatalogItems[idx - 1] : null
    if (prev && sectionKey(prev) === sectionKey(catItem)) return null
    const st = shopTypeFor(cachedShop || selectedBusinessType)
    const lang = getAppLanguage()
    let label
    if (catItem.section === "dedicated") {
      label = t("menu.sectionDedicated", { name: localName(st, lang) || t("menu.yourShop", "your shop"), defaultValue: "{{name}} products" })
    } else if (catItem.section === "common") {
      label = t("menu.sectionCommon", { name: localName({ name: st?.category_name, name_i18n: st?.category_name_i18n }, lang) || t("menu.allShops", "all"), defaultValue: "More for {{name}} shops" })
    } else {
      const cat = catItem.section_category || {}
      label = `${cat.icon ? `${cat.icon} ` : ""}${t("menu.sectionLinked", { name: localName(cat, lang) || "", defaultValue: "From {{name}}" })}`
    }
    return (
      <div key={`section-${sectionKey(catItem)}-${idx}`} className="catalog-section-heading" role="heading" aria-level={3}>
        {label}
      </div>
    )
  }

  useEffect(() => {
    setCatalogPage(1)
  }, [catalogSearch, catalogCategory, catalogSort])

  const toggleFavorite = (id) => {
    setFavorites((prev) => {
      const next = new Set(prev)
      if (next.has(id)) next.delete(id)
      else next.add(id)
      return next
    })
  }

  const handleQuickAdd = async (catItem) => {
    if (needsInternet()) return
    const isAlreadyAdded = catItem.is_added || addedMenuItemIds.has(catItem.id)
    const hasSameName = items.some(
      (it) => (it.name || "").trim().toLowerCase() === (catItem.name || "").trim().toLowerCase()
    )
    if (isAlreadyAdded || hasSameName) {
      toastError(`"${catItem.name}" is already in your menu`)
      return
    }

    try {
      const defaultBActive = isDefaultBarcodeActiveForBusinessType(selectedBusinessType)
      const isBActive = catItem.barcode_active !== undefined ? Boolean(catItem.barcode_active) : defaultBActive
      const added = await call("/menu", {
        method: "POST",
        body: JSON.stringify({
          menu_item_id: catItem.id,
          name: catItem.name,
          category: catItem.category,
          custom_price: Number(catItem.price || 0),
          image_url: catItem.image_url || "",
          barcode_active: isBActive
        })
      })

      const newItem = {
        id: added?.id || `user_${Date.now()}`,
        menu_item_id: catItem.id,
        name: catItem.name,
        category: catItem.category || "General",
        price: Number(catItem.price || 0),
        custom_price: Number(catItem.price || 0),
        is_active: true,
        barcode_active: isBActive,
        image_url: catItem.image_url || ""
      }

      setItems((prev) => {
        const next = [newItem, ...prev]
        saveStoredMenuItems(next, user)
        return next
      })

      toastSuccess(t("menu.toastAdded", "Added \"{{name}}\" to My Menu!", { name: catItem.name }))
    } catch (err) {
      toastError(err?.message || "Failed to add item to menu.")
    }
  }

  const handleOpenAddModal = (catalogItem) => {
    if (needsInternet()) return
    setSelectedCatalogItem(catalogItem)
    setCustomPrice(catalogItem.price !== undefined ? String(catalogItem.price) : "")
    const defaultBActive = isDefaultBarcodeActiveForBusinessType(selectedBusinessType, catalogItem)
    setAddBarcodeActive(defaultBActive)
    setAddFormError("")
    setAddStockQty("")
    setStockFieldError({ form: "", field: "", text: "" })
    setAddLowAlert("5")
    setAddUnit(usesLoose ? catalogItem?.unit || "" : "")
    // a loose item has no GST unless the shop owner chooses a rate (the catalog's rate is not carried over)
    const initialGst = usesLoose && catalogItem?.unit ? "0" : String(normalizeGstRate(catalogItem?.gst_rate))
    setAddGst(initialGst)
    setShowAddGst(usesGst || Number(initialGst) > 0)
  }

  const handleCloseAddModal = () => {
    setSelectedCatalogItem(null)
    setCustomPrice("")
    setAddBarcodeActive(isDefaultBarcodeActiveForBusinessType(selectedBusinessType))
    setAddFormError("")
  }

  const handleConfirmAddToMenu = async (e) => {
    if (needsInternet()) return
    e?.preventDefault()
    if (!selectedCatalogItem) return

    const numPrice = parseFloat(customPrice)
    if (customPrice === "" || isNaN(numPrice) || numPrice < 0) {
      setAddFormError("Please enter a valid non-negative selling price.")
      return
    }

    const hasSameName = items.some(
      (it) => (it.name || "").trim().toLowerCase() === (selectedCatalogItem.name || "").trim().toLowerCase()
    )
    if (hasSameName) {
      setAddFormError(`A product named "${selectedCatalogItem.name}" is already in your menu.`)
      return
    }

    const addStock = readOpeningStock(addStockQty, addLowAlert)
    if (addStock.error) {
      goToStockField("amm", addStock)
      return
    }

    setIsSubmittingAdd(true)
    try {
      const added = await call("/menu", {
        method: "POST",
        body: JSON.stringify({
          menu_item_id: selectedCatalogItem.id,
          name: selectedCatalogItem.name,
          category: selectedCatalogItem.category,
          custom_price: numPrice,
          image_url: selectedCatalogItem.image_url || "",
          barcode_active: addBarcodeActive,
          unit: addUnit || null,
          gst_rate: normalizeGstRate(addGst),
          ...addStock.fields
        })
      })

      const newItem = {
        id: added?.id || `user_${Date.now()}`,
        menu_item_id: selectedCatalogItem.id,
        name: selectedCatalogItem.name,
        category: selectedCatalogItem.category,
        price: numPrice,
        custom_price: numPrice,
        is_active: true,
        barcode_active: addBarcodeActive,
        barcode: added?.barcode || selectedCatalogItem.barcode,
        image_url: selectedCatalogItem.image_url || "",
        unit: addUnit || "",
        gst_rate: normalizeGstRate(addGst),
        ...localStockFields(added, addStock.fields)
      }

      setItems((prev) => {
        const next = [newItem, ...prev]
        saveStoredMenuItems(next, user)
        return next
      })

      const finalGst = normalizeGstRate(addGst)
      if (finalGst > 0 && !usesGst) {
        const updatedShop = { ...(getCachedData("/shop") || {}), gst_enabled: 1 }
        setCachedData("/shop", updatedShop)
        setGstShop(updatedShop)
        window.dispatchEvent(new CustomEvent("slipzo_shop_updated", { detail: updatedShop }))
        call("/shop", { method: "PUT", body: JSON.stringify(updatedShop) }).catch(() => {})
      }

      toastSuccess(`Added "${selectedCatalogItem.name}" to My Menu!`)
      handleCloseAddModal()
    } catch (err) {
      setAddFormError(err?.message || "Failed to add item to menu.")
    } finally {
      setIsSubmittingAdd(false)
    }
  }

  const handleOpenEditModal = (userItem) => {
    if (needsInternet()) return
    setEditingItem(userItem)
    setEditName(userItem?.name || "")
    setEditPrice(userItem?.price !== undefined ? String(userItem.price) : "")
    setEditActive(userItem?.is_active !== undefined ? Boolean(userItem.is_active) : true)
    const isBActive = userItem?.barcode_active !== false && userItem?.barcode_active !== 0 && userItem?.barcode_active !== "0" && userItem?.barcode_active !== "false"
    setEditBarcodeActive(isBActive)
    setEditAddQty("")
    setEditUnit(userItem?.unit || "")
    const initialGst = String(normalizeGstRate(userItem?.gst_rate))
    setEditGst(initialGst)
    // shop GST off: starts off even if the item still remembers a rate
    setShowEditGst(usesGst)
    setEditFormError("")
  }

  const handleCloseEditModal = () => {
    setEditingItem(null)
    setEditName("")
    setEditPrice("")
    setEditBarcodeActive(true)
    setEditAddQty("")
    setEditFormError("")
  }

  const handleSaveEditPrice = async (e) => {
    if (needsInternet()) return
    e?.preventDefault()
    if (!editingItem || isUpdatingPrice) return

    const trimmedName = (editingItem?.name || "").trim()

    const numPrice = parseFloat(editPrice)
    if (editPrice === "" || isNaN(numPrice) || numPrice <= 0) {
      setEditFormError("Enter a valid price.")
      return
    }

    // Stock to add (optional). For an item whose stock is not tracked yet, this becomes its opening stock.
    const addQty = editAddQty === "" ? 0 : Number(editAddQty)
    if (isInventory && editAddQty !== "" && (!Number.isFinite(addQty) || addQty < 0 || addQty > 1000000)) {
      setEditFormError(editUnit ? t("loose.errStockQty", "Enter how much ({{unit}}).", { unit: unitLabel(editUnit) }) : t("stock.errQty", "Enter how many pieces."))
      return
    }

    setIsUpdatingPrice(true)
    setEditFormError("")
    try {
      let stockFields = null
      if (isInventory && addQty > 0) {
        const tracked = stockInfo(editingItem).tracked
        const body = tracked
          ? { change: addQty, reason: "restock" }
          : { set: addQty, reason: "opening" }
        // a failed stock save is reported, not swallowed: the person must know the count did not change
        const res = await call(`/menu/${editingItem.id}/stock`, { method: "POST", body: JSON.stringify(body) })
        stockFields = {
          stock_qty: Number(res?.stock_qty ?? ((tracked ? Number(editingItem.stock_qty || 0) : 0) + addQty)),
          track_stock: true,
          ...(res?.low_stock_alert !== undefined ? { low_stock_alert: res.low_stock_alert } : {})
        }
        invalidateApiCache("/menu")
        updateItemStockInStorageAndCache({ id: editingItem.id, ...stockFields }, user)
      }

      await call(`/menu/${editingItem.id}`, {
        method: "PUT",
        body: JSON.stringify({
          name: trimmedName,
          custom_price: numPrice,
          is_active: editActive,
          barcode_active: editBarcodeActive,
          unit: editUnit || null,
          gst_rate: normalizeGstRate(editGst)
        })
      }).catch(() => null)

      setItems((prev) => {
        const next = prev.map((it) => (it.id === editingItem.id ? { ...it, name: trimmedName, price: numPrice, custom_price: numPrice, is_active: editActive, barcode_active: editBarcodeActive, unit: editUnit || "", gst_rate: normalizeGstRate(editGst), ...(stockFields || {}) } : it))
        saveStoredMenuItems(next, user)
        return next
      })

      // only when the owner turned GST on in this form; a rate the item had before must not switch shop GST back on
      const finalGst = normalizeGstRate(editGst)
      if (finalGst > 0 && !usesGst && showEditGst) {
        const updatedShop = { ...(getCachedData("/shop") || {}), gst_enabled: 1 }
        setCachedData("/shop", updatedShop)
        setGstShop(updatedShop)
        window.dispatchEvent(new CustomEvent("slipzo_shop_updated", { detail: updatedShop }))
        call("/shop", { method: "PUT", body: JSON.stringify(updatedShop) }).catch(() => {})
      }

      toastSuccess(stockFields
        ? t("menu.toastUpdatedStock", "Updated \"{{name}}\": {{n}} in stock", { name: trimmedName, n: formatStockQty(stockFields.stock_qty, editUnit) })
        : t("menu.toastUpdated", "Updated \"{{name}}\"", { name: trimmedName }))
      handleCloseEditModal()
    } catch (err) {
      setEditFormError(err?.message || "Unable to update item. Please try again.")
    } finally {
      setIsUpdatingPrice(false)
    }
  }

  const handleRemoveFromUserMenu = async (userItem, e) => {
    e?.preventDefault?.()
    e?.stopPropagation?.()

    if (!userItem || deletingId === userItem.id || (typeof Swal !== "undefined" && Swal.isVisible())) {
      return
    }

    const itemName = userItem?.name || "item"

    const confirmResult = await Swal.fire({
      title: t("menu.removeTitle", "Remove menu item?"),
      text: t("menu.removeAsk", "Remove \"{{name}}\" from your menu?", { name: itemName }),
      icon: "warning",
      showCancelButton: true,
      confirmButtonColor: "#dc2626",
      cancelButtonColor: "#64748b",
      confirmButtonText: t("menu.removeBtn", "Remove"),
      cancelButtonText: t("common.cancel", "Cancel"),
      reverseButtons: true,
      focusCancel: true
    })

    if (!confirmResult.isConfirmed) return
    if (needsInternet()) return

    setDeletingId(userItem.id)
    try {
      await call(`/menu/${userItem.id}`, { method: "DELETE" }).catch(() => null)

      setItems((prev) => {
        const next = prev.filter((it) => it.id !== userItem.id)
        saveStoredMenuItems(next, user)
        return next
      })

      toastSuccess(t("menu.toastRemoved", "Removed \"{{name}}\" from My Menu", { name: itemName }))
    } catch (err) {
      toastError(t("menu.err_removeFailed", "Unable to remove item from your menu."))
    } finally {
      setDeletingId(null)
    }
  }

  const handleToggleVoiceSearch = (e) => {
    e?.preventDefault()
    e?.stopPropagation()

    if (!browserSupportsSpeech) {
      toastError(t("menu.err_speech", "Speech recognition is not supported in this browser."))
      return
    }

    if (isListening) {
      stopListening()
    } else {
      resetTranscript()
      startListening()
    }
  }

  const getCategoryBadgeClass = (category) => {
    const c = String(category || "").toLowerCase()
    if (c.includes("bakery")) return "cat-badge-bakery"
    if (c.includes("beverag") || c.includes("drink") || c.includes("coffee") || c.includes("tea") || c.includes("milk")) return "cat-badge-beverages"
    if (c.includes("snack") || c.includes("sandwich")) return "cat-badge-snacks"
    if (c.includes("break") || c.includes("paratha")) return "cat-badge-breakfast"
    if (c.includes("main") || c.includes("naan") || c.includes("course") || c.includes("meal")) return "cat-badge-main-course"
    if (c.includes("groc")) return "cat-badge-groceries"
    if (c.includes("elect")) return "cat-badge-electronics"
    return "cat-badge-default"
  }

  return (
    <div className="menu-page-container fade-in">
      {/* ====================================================================
          📱 MOBILE VIEW: Pixel-perfect match with User's Uploaded Images
          ==================================================================== */}
      <div className="mobile-menu-layout">
        {currentView === "my_menu" ? (
          /* ================================================================
             IMAGE 2: Shop Menu List View
             ================================================================ */
          <div className="mob-shop-menu-view">
            {/* Top Action Bar: 3 buttons in a line */}
            <div className="mob-menu-top-header">
              <button
                type="button"
                className="mob-menu-btn mob-menu-add-btn"
                onClick={() => {
                  setCurrentView("add_items")
                  setCatalogSearch("")
                }}
                title={isMenu ? t("menu.addMenu", "Add in My Menu") : t("menu.addItem", "Add Item")}
              >
                <Plus size={15} />
                <span className="mob-btn-text-full">{isMenu ? t("menu.addMenu", "Add in My Menu") : t("menu.addItem", "Add Item")}</span>
                <span className="mob-btn-text-short">{t("menu.add", "Add")}</span>
              </button>

              <button
                type="button"
                className="mob-menu-btn mob-menu-custom-btn"
                onClick={handleOpenCustomModal}
                title={tDb("Add Your Item")}
              >
                <Sparkles size={14} />
                <span className="mob-btn-text-full">{tDb("Add Your Item")}</span>
                <span className="mob-btn-text-short">{tDb("Add Your Item")}</span>
              </button>
            </div>

            {/* Search Bar + Voice Input */}
          <div className="menu-search-wrapper">
            <Search size={18} className="menu-search-icon" />
            <input
              type="text"
              className="menu-search-input"
              placeholder={isListening
                ? (isMenu ? t("menu.listeningSpeakMenu", "Listening... Speak menu name") : t("menu.listeningSpeak", "Listening... Speak the item name"))
                : (isMenu ? t("menu.searchUserMenu", "Search or speak to find in My Menu...") : t("menu.searchUserItems", "Search or speak to find in My Items..."))}
              value={isListening && transcript ? transcript : search}
              onChange={(e) => setSearch(e.target.value)}
            />
            {search && !isListening && (
              <button className="menu-search-clear-btn" onClick={() => setSearch("")} title={t("bills.clearSearch", "Clear search")}>
                <X size={15} />
              </button>
            )}
            <button
              type="button"
              className={`menu-search-mic-btn ${isListening ? "listening" : ""}`}
              onClick={handleToggleVoiceSearch}
              title={isListening ? t("menu.clickToStop", "Listening... Click to stop") : t("menu.speakItemName", "Speak item name")}
            >
              {isListening ? (
                <Volume2 size={16} className="speech-icon-anim" />
              ) : (
                <Mic size={16} />
              )}
            </button>
          </div>

          {/* phones: no stock summary boxes (the owner asked for a shorter page); the desktop view keeps them */}
            {isInventory && stockFilter !== "all" && (
              <div className="inv-filter-note">
                <span>{stockFilter === "low" ? t("stock.showingLow", "Showing items with low stock") : stockFilter === "out" ? t("stock.showingOut", "Showing items that are out of stock") : t("stock.showingUntracked", "Showing items without stock")}</span>
                <button type="button" onClick={() => setStockFilter("all")}>{t("stock.showAll", "Show all")}</button>
              </div>
            )}

          {/* Category Filter Pills */}
          {myMenuCategories.length > 1 && (
            <div
              className="menu-category-pills-row"
              onWheel={(e) => {
                if (Math.abs(e.deltaY) > Math.abs(e.deltaX)) {
                  e.currentTarget.scrollLeft += e.deltaY
                }
              }}
            >
              {myMenuCategories.map((cat) => {
                const isActive = selectedCategory === cat.id
                return (
                  <button
                    key={cat.id}
                    type="button"
                    className={`mob-category-chip ${isActive ? "active" : ""}`}
                    onClick={(e) => {
                      setSelectedCategory(cat.id)
                      e.currentTarget.scrollIntoView({ behavior: "smooth", inline: "center", block: "nearest" })
                    }}
                  >
                    {cat.id === "all"
                      ? (search.trim() ? t("menu.allCategories", "All Categories") : t("menu.allItems", "All Items"))
                      : <>{cat.icon && <span className="mob-category-chip-icon" aria-hidden="true">{cat.icon}</span>}{cat.label}</>}
                  </button>
                )
              })}
            </div>
          )}
          {/* phones and small tablets: the same filter as one dropdown */}
          {myMenuCategories.length > 1 && (
            <div className="menu-group-select-wrap">
              <GroupFilterSelect
                groups={myMenuCategories.filter((c) => c.id !== "all")}
                value={selectedCategory}
                onChange={setSelectedCategory}
                counts={myMenuCategories.reduce((acc, c) => {
                  if (c.id !== "all") acc[c.id] = items.filter((it) => productGroupOf(it, selectedBusinessType) === c.id).length
                  return acc
                }, { all: items.length })}
                allLabel={search.trim() ? t("menu.allCategories", "All Categories") : t("menu.allItems", "All Items")}
                ariaLabel={t("productGroups.filter", "Filter products")}
              />
            </div>
          )}

          {/* Section Subheader: My Menu count & Sort */}
            <div className="mob-menu-subheader">
              <div className="mob-menu-count-wrap">
                <h3 className="mob-menu-heading">{isMenu ? t("menu.myMenu", "My Menu") : t("menu.myItems", "My Items")}</h3>
                <span className="mob-menu-count-badge">
                  {formatNum(filteredUserItems.length)} {filteredUserItems.length === 1 ? t("menu.item", "item") : t("menu.items", "items")}
                </span>
              </div>
              <div className="mob-menu-sort-wrapper">
                <button
                  type="button"
                  className="mob-menu-sort-btn"
                  onClick={() => setSortOpen((prev) => !prev)}
                >
                  <ArrowUpDown size={14} />
                  <span>{tDb(myMenuSort)}</span>
                  <ChevronDown size={14} />
                </button>
                {sortOpen && (
                  <div className="mob-menu-sort-dropdown">
                    {["Latest", "Popular", "Name", "Price: Low to High", "Price: High to Low"].map((opt) => (
                      <button
                        key={opt}
                        type="button"
                        onClick={() => {
                          setMyMenuSort(opt)
                          setSortOpen(false)
                        }}
                      >
                        {tDb(opt)}
                      </button>
                    ))}
                  </div>
                )}
              </div>
            </div>

            {/* Menu Items List */}
            <div className="mob-menu-list">
              {loading ? (
                <div style={{ textAlign: "center", padding: "2.5rem 1rem" }}>
                  <Spinner />
                  <p style={{ color: "#64748b", marginTop: "0.75rem", fontSize: "0.88rem" }}>{t("menu.loadingMenuItems", "Loading menu items...")}</p>
                </div>
              ) : filteredUserItems.length === 0 ? (
                <div className="mob-menu-empty-card">
                  <Utensils size={32} style={{ color: "#94a3b8", margin: "0 auto 0.5rem" }} />
                  <h4 style={{ fontSize: "1rem", fontWeight: "700", color: "#0C1F41", margin: "0 0 0.25rem" }}>
                    {(search || stockFilter !== "all")
                      ? t("menu.noMatchingItems", "No matching items found")
                      : (isMenu ? t("menu.emptyTitle", "Your menu is empty") : t("menu.emptyItemsTitle", "Your item list is empty"))}
                  </h4>
                  <p style={{ fontSize: "0.82rem", color: "#64748b", margin: "0 0 0.75rem", textAlign: "center" }}>
                    {(search || stockFilter !== "all")
                      ? t("menu.tryAnotherSearch", "Try another search term or reset filters.")
                      : (isMenu ? t("menu.tapAddMenuHint", "Tap \"Add in My Menu\" to choose from the catalog.") : t("menu.tapAddItemHint", "Tap \"Add Item\" to choose items from the catalog."))}
                  </p>
                  {(search || stockFilter !== "all") ? (
                    <button
                      type="button"
                      className="mob-menu-reset-btn"
                      onClick={() => { setSearch(""); setSelectedCategory("all"); setStockFilter("all"); }}
                    >
                      {t("menu.resetSearch", "Reset Search")}
                    </button>
                  ) : (
                    <button
                      type="button"
                      className="mob-menu-reset-btn"
                      onClick={() => setCurrentView("add_items")}
                    >
                      <Plus size={14} style={{ marginRight: "4px" }} /> {isMenu ? t("menu.addMenu", "Add in My Menu") : t("menu.addItem", "Add Item")}
                    </button>
                  )}
                </div>
              ) : (
                <>
                  {paginatedUserItems.map((item) => {
                    const isItemActive = item.is_active !== undefined ? Boolean(item.is_active) : true
                    return (
                      <div key={item.id} className="mob-menu-item-card">
                        <MenuImageThumbnail
                          src={item.image_url}
                          alt={item.name}
                          className="mob-item-thumb"
                          wrapClassName="mob-item-thumb-wrap"
                          iconSize={24}
                        />

                        <div className="mob-item-details">
                          <h4 className="mob-item-name">{tDb(item.name)}</h4>
                          <span className={`mob-item-cat-badge ${getCategoryBadgeClass(item.category)}`}>
                            {tDb(item.category || "General")}
                          </span>
                          <div className="mob-item-price-status">
                            <span className="mob-item-price">{shortMoney(usesGst ? withGst(item.price, item.gst_rate) : item.price)}{item.unit && <span className="loose-per-unit">/ {unitLabel(item.unit)}</span>}</span>
                            {isItemActive && (
                              <span className="mob-item-active-status">
                                <span className="mob-status-dot" /> {t("menu.statusActive", "Active")}
                              </span>
                            )}
                          </div>
                          {isInventory && (
                            <div className="mob-item-stock-row">
                              <StockBadge item={item} onClick={() => setStockItem(item)} />
                            </div>
                          )}
                        </div>

                        <div className="mob-item-actions">
                          <button
                            type="button"
                            className="mob-item-edit-btn"
                            onClick={() => handleOpenEditModal(item)}
                            title={t("menu.editPrice", "Edit selling price")}
                            aria-label={t("menu.edit", "Edit")}
                          >
                            <Edit2 size={16} />
                          </button>
                          <button
                            type="button"
                            className="mob-item-delete-btn"
                            onClick={(e) => handleRemoveFromUserMenu(item, e)}
                            disabled={deletingId === item.id}
                            title={t("menu.removeFromMenu", "Remove from My Menu")}
                            aria-label={t("menu.delete", "Delete")}
                          >
                            {deletingId === item.id ? <Spinner size="xs" /> : <Trash2 size={16} />}
                          </button>
                        </div>
                      </div>
                    )
                  })}

                  {totalMyMenuPages > 1 && (
                    <div className="menu-pagination-bar">
                      <div className="menu-pagination-info">
                        {t("menu.showing", "Showing")} <strong>{formatNum((myMenuPage - 1) * myMenuPageSize + 1)}</strong>–<strong>{formatNum(Math.min(myMenuPage * myMenuPageSize, filteredUserItems.length))}</strong> of <strong>{formatNum(filteredUserItems.length)}</strong> items
                      </div>
                      <div className="menu-pagination-controls">
                        <button
                          type="button"
                          className="menu-pagination-btn"
                          disabled={myMenuPage <= 1}
                          onClick={() => setMyMenuPage((p) => Math.max(1, p - 1))}
                          title={t("menu.prevPage", "Previous page")}
                        >
                          <ChevronLeft size={16} /> {t("menu.prev", "Prev")}
                        </button>
                        {Array.from({ length: totalMyMenuPages }, (_, i) => i + 1).map((pg) => {
                          if (pg === 1 || pg === totalMyMenuPages || Math.abs(pg - myMenuPage) <= 1) {
                            return (
                              <button
                                key={pg}
                                type="button"
                                className={`menu-pagination-page-btn ${pg === myMenuPage ? "active" : ""}`}
                                onClick={() => setMyMenuPage(pg)}
                              >
                                {formatNum(pg)}
                              </button>
                            )
                          }
                          if ((pg === 2 && myMenuPage > 3) || (pg === totalMyMenuPages - 1 && myMenuPage < totalMyMenuPages - 2)) {
                            return <span key={pg} className="menu-pagination-ellipsis">...</span>
                          }
                          return null
                        })}
                        <button
                          type="button"
                          className="menu-pagination-btn"
                          disabled={myMenuPage >= totalMyMenuPages}
                          onClick={() => setMyMenuPage((p) => Math.min(totalMyMenuPages, p + 1))}
                          title={t("menu.nextPage", "Next page")}
                        >
                          {t("menu.next", "Next")} <ChevronRight size={16} />
                        </button>
                      </div>
                    </div>
                  )}
                </>
              )}
            </div>
          </div>
        ) : (
          /* ================================================================
             IMAGE 1: Catalog 2-Column Grid View
             ================================================================ */
          <div className="mob-catalog-grid-view">
            {/* Search Bar + Filter Icon Button */}
            <div className="mob-catalog-search-row">
              <div className="mob-catalog-search-input-box">
                <Search size={18} className="mob-search-icon" />
                <input
                  type="text"
                  value={catalogSearch}
                  onChange={(e) => setCatalogSearch(e.target.value)}
                  placeholder={t("menu.searchItems", "Search items...")}
                />
                <button
                  type="button"
                  className={`mob-search-mic-btn-inline ${isListening ? "listening" : ""}`}
                  onClick={handleToggleVoiceSearch}
                  title={t("menu.voiceSearchLabel", "Voice Search")}
                >
                  <Mic size={16} />
                </button>
              </div>
            </div>

            {/* Filter & Sort Controls Row */}
            <div className="mob-catalog-filter-sort-row">
              <div className="mob-dropdown-relative">
                <button
                  type="button"
                  className="mob-filter-sort-pill"
                  onClick={() => setSortOpen((prev) => !prev)}
                >
                  <span>{t("menu.sort", "Sort")} : {tDb(catalogSort)}</span>
                  <ChevronDown size={14} />
                </button>
                {sortOpen && (
                  <div className="mob-catalog-sort-menu">
                    {["Popular", "Latest", "Price: Low to High", "Price: High to Low"].map((s) => (
                      <button
                        key={s}
                        type="button"
                        onClick={() => {
                          setCatalogSort(s)
                          setSortOpen(false)
                        }}
                      >
                        {tDb(s)}
                      </button>
                    ))}
                  </div>
                )}
              </div>
              <span style={{ marginLeft: "auto" }} />
              <button
                type="button"
                className="mob-catalog-view-toggle-btn"
                onClick={() => setCurrentView("my_menu")}
                title={t("menu.toggleView", "Toggle View")}
              >
                <LayoutGrid size={18} />
              </button>
            </div>

            {/* 2-Column Catalog Cards Grid */}
            {catalogLoading ? (
              <div style={{ textAlign: "center", padding: "2.5rem 1rem" }}>
                <Spinner />
                <p style={{ color: "#64748b", marginTop: "0.75rem", fontSize: "0.88rem" }}>{t("menu.loadingCatalog", "Loading catalog...")}</p>
              </div>
            ) : filteredCatalogItems.length === 0 ? (
              <div className="mob-menu-empty-card">
                <AlertCircle size={32} style={{ color: "#94a3b8", margin: "0 auto 0.5rem" }} />
                <h4 style={{ fontSize: "1rem", fontWeight: "700", color: "#0C1F41", margin: "0 0 0.25rem" }}>
                  {t("menu.noCatalog", "No catalog items found")}
                </h4>
                <p style={{ fontSize: "0.82rem", color: "#64748b", margin: "0 0 0.75rem", textAlign: "center" }}>
                  {catalogSearch ? "Try adjusting your search or category." : "No items available in the catalog."}
                </p>
                {catalogSearch && (
                  <button
                    type="button"
                    className="mob-menu-reset-btn"
                    onClick={() => { setCatalogSearch(""); setCatalogCategory("all"); }}
                  >
                    {t("menu.resetFilters", "Reset Filters")}
                  </button>
                )}
              </div>
            ) : (
              <>
                <div className="menu-section-subheader">
                  <h3 className="menu-section-title">
                    {t("menu.searchResults", "Search Results")}
                    <span className="menu-items-count-badge">
                      {formatNum(filteredCatalogItems.length)} {t("menu.found", "found")}
                    </span>
                  </h3>
                  {catalogSearch && (
                    <button
                      className="menu-secondary-btn"
                      style={{ padding: "0.3rem 0.75rem", fontSize: "0.8rem" }}
                      onClick={() => setCatalogSearch("")}
                    >
                      {t("menu.clearSearch", "Clear Search")}
                    </button>
                  )}
                </div>

                <div className={`menu-cards-grid ${isInventory ? "compact-boxes pack-photos" : ""}`}>
                  {paginatedCatalogItems.map((catItem, catIdx) => {
                    const isAlreadyAdded = catItem.is_added || addedMenuItemIds.has(catItem.id)
                    const isFav = favorites?.has?.(catItem.id)
                    return [catalogSectionHeading(catItem, catIdx), (
                      <div
                        key={catItem.id}
                        className={`catalog-item-card ${isAlreadyAdded ? "already-added" : ""}${catItem.pack_photo === false ? " photo-fill" : ""}`}
                      >
                        <div className="menu-card-image-box">
                          {catItem.image_url && !brokenPhotos.has(catItem.image_url) ? (
                            <img
                              src={catItem.image_url}
                              alt={catItem.name}
                              className="menu-card-image"
                              onLoad={fitProductPhoto}
                              onError={() => photoFailed(catItem.image_url)}
                            />
                          ) : (
                            <div className="menu-card-image-placeholder">
                              {getItemPlaceholderIcon(catItem.category, 26, catItem.name)}
                            </div>
                          )}
                          {showBarcode && catItem.barcode && (
                            <span className="menu-card-barcode-badge">
                              <BarcodeIcon size={10} /> {catItem.barcode}
                            </span>
                          )}
                        </div>

                        <div className="menu-card-details">
                          <h4 className="menu-card-item-name" title={catItem.name}>
                            {tDb(catItem.name)}
                          </h4>
                          <span className="menu-card-cat">{tDb(catItem.category || "General")}</span>
                          <div className="menu-card-price-row">
                            <span className="catalog-card-base-price" style={{ "--len": shortMoney(catItem.price).length }}>{shortMoney(catItem.price)}</span>
                          </div>
                        </div>

                        <div className="user-menu-card-actions">
                          {isAlreadyAdded ? (
                            <span className="catalog-card-added-badge">
                              <Check size={14} /> {t("menu.added", "Added")}
                            </span>
                          ) : (
                            <button
                              type="button"
                              className="catalog-card-add-btn"
                              onClick={() => handleOpenAddModal(catItem)}
                            >
                              <Plus size={15} /> {t("menu.add", "Add")}
                            </button>
                          )}
                        </div>
                      </div>
                    )]
                  })}
                </div>

                {totalCatalogPages > 1 && (
                  <div className="menu-pagination-bar" style={{ marginTop: "1rem" }}>
                    <div className="menu-pagination-info">
                      {t("menu.showing", "Showing")} <strong>{formatNum((catalogPage - 1) * catalogPageSize + 1)}</strong>–<strong>{formatNum(Math.min(catalogPage * catalogPageSize, filteredCatalogItems.length))}</strong> of <strong>{formatNum(filteredCatalogItems.length)}</strong> items
                    </div>
                    <div className="menu-pagination-controls">
                      <button
                        type="button"
                        className="menu-pagination-btn"
                        disabled={catalogPage <= 1}
                        onClick={() => setCatalogPage((p) => Math.max(1, p - 1))}
                        title={t("menu.prevPage", "Previous page")}
                      >
                        <ChevronLeft size={16} /> {t("menu.prev", "Prev")}
                      </button>
                      {Array.from({ length: totalCatalogPages }, (_, i) => i + 1).map((pg) => {
                        if (pg === 1 || pg === totalCatalogPages || Math.abs(pg - catalogPage) <= 1) {
                          return (
                            <button
                              key={pg}
                              type="button"
                              className={`menu-pagination-page-btn ${pg === catalogPage ? "active" : ""}`}
                              onClick={() => setCatalogPage(pg)}
                            >
                              {formatNum(pg)}
                            </button>
                          )
                        }
                        if ((pg === 2 && catalogPage > 3) || (pg === totalCatalogPages - 1 && catalogPage < totalCatalogPages - 2)) {
                          return <span key={pg} className="menu-pagination-ellipsis">...</span>
                        }
                        return null
                      })}
                      <button
                        type="button"
                        className="menu-pagination-btn"
                        disabled={catalogPage >= totalCatalogPages}
                        onClick={() => setCatalogPage((p) => Math.min(totalCatalogPages, p + 1))}
                        title={t("menu.nextPage", "Next page")}
                      >
                        {t("menu.next", "Next")} <ChevronRight size={16} />
                      </button>
                    </div>
                  </div>
                )}
              </>
            )}
          </div>
        )}
      </div>

      {/* ====================================================================
          💻 DESKTOP VIEW (> 768px): Preserved for Desktop Displays
          ==================================================================== */}
      <div className="desktop-menu-layout">
        {currentView === "my_menu" && (
          <>
            {/* Header */}
            <div className="menu-header-bar">
              <div className="menu-header-titles">
                <span className="menu-eyebrow">
                  {isMenu ? <Utensils size={13} /> : <ShoppingCart size={13} />} {isMenu ? t("menu.eyebrow", "SHOP MENU") : t("menu.eyebrowItem", "SHOP ITEM")}
                </span>
                <h1 className="menu-main-title">{isMenu ? t("menu.title", "Menu") : t("menu.titleItem", "Item")}</h1>
                <p className="menu-sub-title">
                  {isMenu ? t("menu.subtitleMenu", "Manage the menu you use for billing") : t("menu.subtitle", "Manage products and services sold by your shop for fast billing")}
                </p>
              </div>

              {/* Desktop Menu Search Bar: in the header row, between the title and the buttons */}
              <div className="menu-search-wrapper">
                <Search size={18} className="menu-search-icon" />
                <input
                  type="text"
                  className="menu-search-input"
                  placeholder={isListening
                    ? (isMenu ? t("menu.listeningSpeakMenu", "Listening... Speak menu name") : t("menu.listeningSpeak", "Listening... Speak item name"))
                    : (isMenu ? t("menu.searchUserMenu", "Search or speak to find in My Menu...") : t("menu.searchUserItems", "Search or speak to find in My Items..."))}
                  value={isListening && transcript ? transcript : search}
                  onChange={(e) => setSearch(e.target.value)}
                />
                {search && !isListening && (
                  <button className="menu-search-clear-btn" onClick={() => setSearch("")} title={t("bills.clearSearch", "Clear search")}>
                    <X size={15} />
                  </button>
                )}
                <button
                  type="button"
                  className={`menu-search-mic-btn ${isListening ? "listening" : ""}`}
                  onClick={handleToggleVoiceSearch}
                  title={isListening ? t("menu.clickToStop", "Listening... Click to stop") : t("menu.speakItemName", "Speak item name")}
                >
                  {isListening ? (
                    <Volume2 size={16} className="speech-icon-anim" />
                  ) : (
                    <Mic size={18} style={{ color: "#0284c7" }} />
                  )}
                </button>
              </div>

              <div className="menu-header-actions">
                <button
                  className="menu-primary-btn"
                  onClick={() => {
                    setCurrentView("add_items")
                    setCatalogSearch("")
                  }}
                >
                  <Plus size={18} /> {isMenu ? t("menu.addMenu", "Add in My Menu") : t("menu.addItem", "Add Item")}
                </button>

                <button
                  type="button"
                  className="menu-secondary-btn"
                  onClick={handleOpenCustomModal}
                  style={{ display: "flex", alignItems: "center", gap: "0.4rem" }}
                >
                  <Sparkles size={16} style={{ color: "#0284c7" }} /> <span>{tDb("Add Your Item")}</span>
                </button>
              </div>
            </div>

            {/* Empty State vs User Menu Cards */}
            {loading ? (
              <CardSkeleton count={6} />
            ) : items.length === 0 ? (
              /* ================================================================
                 PHASE 3: EMPTY STATE (Clean, no master dummy items shown!)
                 ================================================================ */
              <div className="menu-empty-state-card">
                <div className="menu-empty-icon-circle">
                  <Utensils size={32} />
                </div>
                <h2 className="menu-empty-title">{isMenu ? t("menu.emptyTitle", "Your menu is empty") : t("menu.emptyItemsTitle", "Your item list is empty")}</h2>
                <p className="menu-empty-desc">
                  {isMenu ? t("menu.emptyDesc", "Add the items you use regularly to create bills faster without manual entry.") : t("menu.emptyItemsDesc", "Add the items you sell regularly to create bills faster without manual entry.")}
                </p>

                <div className="menu-empty-actions-row">
                  <button
                    className="menu-primary-btn"
                    onClick={() => {
                      setCurrentView("add_items")
                      setCatalogSearch("")
                    }}
                  >
                    <Plus size={18} /> {isMenu ? t("menu.addMenu", "Add in My Menu") : t("menu.addItem", "Add Item")}
                  </button>
                </div>

                {/* Step-by-step instruction guide */}
                <div className="menu-empty-guide-box">
                  <div className="menu-empty-guide-header">{t("menu.quickGuide", "Quick 4-Step Guide")}</div>
                  <ul className="menu-empty-guide-steps">
                    <li>
                      <span className="menu-empty-step-num">{formatNum(1)}</span>
                      <span>{t("menu.guideStep1", "Search or speak an item name")}</span>
                    </li>
                    <li>
                      <span className="menu-empty-step-num">{formatNum(2)}</span>
                      <span>{t("menu.guideStep2", "Select an item from the master catalog")}</span>
                    </li>
                    <li>
                      <span className="menu-empty-step-num">{formatNum(3)}</span>
                      <span>{t("menu.guideStep3", "Set your personal selling price")}</span>
                    </li>
                    <li>
                      <span className="menu-empty-step-num">{formatNum(4)}</span>
                      <span>{t("menu.guideStep4", "Add it to your menu for 1-click billing")}</span>
                    </li>
                  </ul>
                </div>
              </div>
            ) : (
              /* ================================================================
                 PHASE 12: USER MENU CARDS (My Menu List)
                 ================================================================ */
              <>
                {isInventory && (
                  <InventorySummary items={items} filter={stockFilter} onFilter={(f) => { setStockFilter(f); setMyMenuPage(1) }} formatMoney={money} />
                )}
                {isInventory && stockFilter !== "all" && (
              <div className="inv-filter-note">
                <span>{stockFilter === "low" ? t("stock.showingLow", "Showing items with low stock") : stockFilter === "out" ? t("stock.showingOut", "Showing items that are out of stock") : t("stock.showingUntracked", "Showing items without stock")}</span>
                <button type="button" onClick={() => setStockFilter("all")}>{t("stock.showAll", "Show all")}</button>
              </div>
            )}
                <div className="menu-section-subheader">
                  <h3 className="menu-section-title">
                    <LayoutGrid size={22} className="menu-section-icon" />
                    {isMenu ? t("menu.myMenu", "My Menu") : t("menu.myItems", "My Items")}
                    <span className="menu-items-count-badge">
                      {formatNum(filteredUserItems.length)} {filteredUserItems.length === 1 ? t("history.item", "item") : t("history.items", "items")}
                    </span>
                  </h3>
                </div>

                {filteredUserItems.length === 0 && (search.trim() || stockFilter !== "all") ? (
                  <div style={{ textAlign: "center", padding: "2.5rem 1rem", background: "#ffffff", borderRadius: "12px", border: "1px dashed #cbd5e1", marginTop: "1rem" }}>
                    <AlertCircle size={32} style={{ color: "#94a3b8", margin: "0 auto 0.5rem" }} />
                    <h4 style={{ fontSize: "1.05rem", fontWeight: "700", color: "#0f172a", margin: "0 0 0.25rem" }}>
                      {t("menu.noMenuItems", "No menu items found")}
                    </h4>
                    <p style={{ fontSize: "0.88rem", color: "#64748b", margin: "0 0 0.75rem" }}>
                      No items in your menu match "{search}".
                    </p>
                    <button
                      type="button"
                      className="menu-secondary-btn"
                      onClick={() => setSearch("")}
                    >
                      {t("menu.clearSearch", "Clear Search")}
                    </button>
                  </div>
                ) : (

              <>
                <div className={`menu-cards-grid compact-boxes${isInventory ? " pack-photos" : ""}`}>
                  {paginatedUserItems.map((item) => {
                    const isItemActive = item.is_active !== undefined ? Boolean(item.is_active) : true
                    return (
                      <div key={item.id} className="user-menu-card">
                        <div className="menu-card-image-box">
                          {item.image_url && !brokenPhotos.has(item.image_url) ? (
                            <img
                              src={item.image_url}
                              alt={item.name}
                              className="menu-card-image"
                              onLoad={fitProductPhoto}
                              onError={() => photoFailed(item.image_url)}
                            />
                          ) : (
                            <div className="menu-card-image-placeholder">
                              {getItemPlaceholderIcon(item.category, 28, item.name)}
                            </div>
                          )}
                          <span className={`menu-card-status-pill ${isItemActive ? "active" : "inactive"}`}>
                            <span className={`menu-card-status-dot ${isItemActive ? "active" : "inactive"}`} />
                            {isItemActive ? t("menu.active", "Active") : t("menu.deactive", "Deactive")}
                          </span>
                        </div>

                        <div className="menu-card-details">
                          <h4 className="menu-card-item-name" title={item.name}>
                            {tDb(item.name)}
                          </h4>
                          <span className="menu-card-cat">{tDb(item.category || "General")}</span>
                          <div className="menu-card-price-row">
                            <span className="menu-card-selling-price">{shortMoney(usesGst ? withGst(item.price, item.gst_rate) : item.price)}{item.unit && <span className="loose-per-unit">/ {unitLabel(item.unit)}</span>}</span>
                          </div>
                          {isInventory && (
                            <div className="menu-card-stock-row">
                              <StockBadge item={item} onClick={() => setStockItem(item)} />
                            </div>
                          )}
                        </div>

                        <div className="user-menu-card-actions">
                          {showBarcode && !isLooseItem(item) && Boolean(item.barcode) && item.barcode_active !== false && item.barcode_active !== 0 && item.barcode_active !== "0" && item.barcode_active !== "false" && (
                            <button
                              type="button"
                              className="menu-action-btn barcode-btn"
                              onClick={() => setBarcodeModalItem(item)}
                              title={t("menu.viewBarcode", "View Barcode")}
                            >
                              <BarcodeIcon size={14} />
                              <span>{t("menu.barcode", "Barcode")}</span>
                            </button>
                          )}
                          <button
                            type="button"
                            className="menu-action-btn edit-btn"
                            onClick={() => handleOpenEditModal(item)}
                            title={t("menu.editPrice", "Edit selling price")}
                          >
                            <Edit2 size={13} />
                            <span>{t("common.edit", "Edit")}</span>
                          </button>
                          <button
                            type="button"
                            className="menu-action-btn delete-btn"
                            onClick={(e) => handleRemoveFromUserMenu(item, e)}
                            disabled={deletingId === item.id}
                            title={t("menu.removeMenu", "Remove from My Menu")}
                          >
                            {deletingId === item.id ? <Spinner size="xs" /> : <Trash2 size={14} />}
                          </button>
                        </div>
                      </div>
                    )
                  })}
                </div>

                {totalMyMenuPages > 1 && (
                  <div className="menu-pagination-bar">
                    <div className="menu-pagination-info">
                      {t("menu.showing", "Showing")} <strong>{formatNum((myMenuPage - 1) * myMenuPageSize + 1)}</strong>–<strong>{formatNum(Math.min(myMenuPage * myMenuPageSize, filteredUserItems.length))}</strong> of <strong>{formatNum(filteredUserItems.length)}</strong> items
                    </div>
                    <div className="menu-pagination-controls">
                      <button
                        type="button"
                        className="menu-pagination-btn"
                        disabled={myMenuPage <= 1}
                        onClick={() => setMyMenuPage((p) => Math.max(1, p - 1))}
                        title={t("menu.prevPage", "Previous page")}
                      >
                        <ChevronLeft size={16} /> {t("menu.prev", "Prev")}
                      </button>

                      {Array.from({ length: totalMyMenuPages }, (_, i) => i + 1).map((pg) => {
                        if (pg === 1 || pg === totalMyMenuPages || Math.abs(pg - myMenuPage) <= 1) {
                          return (
                            <button
                              key={pg}
                              type="button"
                              className={`menu-pagination-page-btn ${pg === myMenuPage ? "active" : ""}`}
                              onClick={() => setMyMenuPage(pg)}
                            >
                              {formatNum(pg)}
                            </button>
                          )
                        }
                        if ((pg === 2 && myMenuPage > 3) || (pg === totalMyMenuPages - 1 && myMenuPage < totalMyMenuPages - 2)) {
                          return <span key={pg} className="menu-pagination-ellipsis">...</span>
                        }
                        return null
                      })}

                      <button
                        type="button"
                        className="menu-pagination-btn"
                        disabled={myMenuPage >= totalMyMenuPages}
                        onClick={() => setMyMenuPage((p) => Math.min(totalMyMenuPages, p + 1))}
                        title={t("menu.nextPage", "Next page")}
                      >
                        {t("menu.next", "Next")} <ChevronRight size={16} />
                      </button>
                    </div>
                  </div>
                )}
              </>
              )}
              </>
            )}
          </>
        )}

      {/* ====================================================================
          STATE B: ADD ITEMS FLOW (Catalog Search & Selection)
          ==================================================================== */}
      {currentView === "add_items" && (
        <>
          {/* Back Bar */}
          <div className="add-items-back-bar" style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: "0.75rem" }}>
            <div style={{ display: "flex", alignItems: "center", gap: "0.75rem" }}>
              <button
                className="add-items-back-btn"
                onClick={() => setCurrentView("my_menu")}
                title={isMenu ? t("menu.returnToMenu", "Return to My Menu") : t("menu.returnToItems", "Return to My Items")}
              >
                <ArrowLeft size={18} />
              </button>
              <div>
                <h2 className="add-items-header-title">{isMenu ? t("menu.addMenu", "Add in My Menu") : t("menu.addItem", "Add Item")}</h2>
                <p className="menu-sub-title">{isMenu ? t("menu.catalogSubtitle", "Select your catalog and add products to your menu") : t("menu.catalogSubtitleItem", "Select your catalog and add products to your items")}</p>
              </div>
            </div>
            <button
              type="button"
              className="menu-secondary-btn"
              onClick={handleOpenCustomModal}
              style={{ display: "flex", alignItems: "center", gap: "0.4rem", padding: "0.5rem 0.85rem", fontSize: "0.85rem" }}
            >
              <Plus size={16} /> <span>{tDb("Add Your Item")}</span>
            </button>
          </div>

          {/* Search bar with voice input button */}
          <div className="menu-search-wrapper">
            <Search size={18} className="menu-search-icon" />
            <input
              type="text"
              className="menu-search-input"
              placeholder={t("menu.searchCatalogPlaceholder", "Search or speak to add items (e.g. Cold Coffee, Croissant)...")}
              value={catalogSearch}
              onChange={(e) => setCatalogSearch(e.target.value)}
              autoFocus
            />
            {catalogSearch && (
              <button className="menu-search-clear-btn" onClick={() => setCatalogSearch("")} title={t("bills.clearSearch", "Clear search")}>
                <X size={15} />
              </button>
            )}
            <VoiceInputButton
              onSpeechResult={handleVoiceSearchResult}
              variant="icon-only"
              placeholder={t("menu.speakItemName", "Speak item name")}
            />
          </div>

          {/* Available Catalog Items */}
          <div className="menu-section-subheader">
            <h3 className="menu-section-title">
              {t("menu.availableItems", "Available Items")}
              <span className="menu-items-count-badge">
                {formatNum(filteredCatalogItems.length)} {t("menu.found", "found")}
              </span>
            </h3>
          </div>

          {catalogLoading ? (
            <div style={{ textAlign: "center", padding: "3rem 1rem" }}>
              <Spinner />
              <p style={{ color: "#64748b", marginTop: "1rem" }}>{t("menu.searchingCatalog", "Searching catalog...")}</p>
            </div>
          ) : filteredCatalogItems.length === 0 ? (
            <div style={{ textAlign: "center", padding: "3rem 1rem", background: "#ffffff", borderRadius: "14px", border: "1px dashed #cbd5e1" }}>
              <AlertCircle size={32} style={{ color: "#94a3b8", margin: "0 auto 0.75rem" }} />
              <h3 style={{ fontSize: "1.1rem", fontWeight: "700", color: "#0f172a", marginBottom: "0.25rem" }}>
                {t("menu.noMatchingItems", "No matching items found")}
              </h3>
              <p style={{ color: "#64748b", fontSize: "0.88rem", marginBottom: "1rem" }}>
                {t("menu.noMatchingItemsDesc", "Try another search term, speak an item name, or pick a different category.")}
              </p>
              <button className="menu-secondary-btn" onClick={() => { setCatalogSearch(""); setCatalogCategory("all"); }}>
                {t("menu.resetFilters", "Reset Filters")}
              </button>
            </div>
          ) : (
            <>
              <div className={`menu-cards-grid ${isInventory ? "compact-boxes pack-photos" : ""}`}>
                {paginatedCatalogItems.map((catItem, catIdx) => {
                  const isAlreadyAdded = catItem.is_added || addedMenuItemIds.has(catItem.id)
                  return [catalogSectionHeading(catItem, catIdx), (
                    <div
                      key={catItem.id}
                      className={`catalog-item-card ${isAlreadyAdded ? "already-added" : ""}${catItem.pack_photo === false ? " photo-fill" : ""}`}
                    >
                      <div className="menu-card-image-box">
                        {catItem.image_url && !brokenPhotos.has(catItem.image_url) ? (
                          <img
                            src={catItem.image_url}
                            alt={catItem.name}
                            className="menu-card-image"
                            onLoad={fitProductPhoto}
                            onError={() => photoFailed(catItem.image_url)}
                          />
                        ) : (
                          <div className="menu-card-image-placeholder">
                            {getItemPlaceholderIcon(catItem.category, 26, catItem.name)}
                          </div>
                        )}
                        {showBarcode && catItem.barcode && (
                          <span className="menu-card-barcode-badge">
                            <BarcodeIcon size={10} /> {catItem.barcode}
                          </span>
                        )}
                      </div>

                      <div className="menu-card-details">
                        <h4 className="menu-card-item-name" title={catItem.name}>
                          {tDb(catItem.name)}
                        </h4>
                        <span className="menu-card-cat">{tDb(catItem.category || "General")}</span>
                        <div className="menu-card-price-row">
                          <span className="catalog-card-base-price" style={{ "--len": shortMoney(catItem.price).length }}>{shortMoney(catItem.price)}</span>
                        </div>
                      </div>

                      <div className="user-menu-card-actions">
                        {isAlreadyAdded ? (
                          <span className="catalog-card-added-badge">
                            <Check size={14} /> {t("menu.added", "Added")}
                          </span>
                        ) : (
                          <button
                            className="catalog-card-add-btn"
                            onClick={() => handleOpenAddModal(catItem)}
                          >
                            <Plus size={15} /> {t("menu.add", "Add")}
                          </button>
                        )}
                      </div>
                    </div>
                  )]
                })}
              </div>

              {/* Master Catalog Pagination Bar */}
              {filteredCatalogItems.length > 0 && (
                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: "1rem", marginTop: "1.5rem", padding: "1rem 1.25rem", background: "#ffffff", borderRadius: "12px", border: "1px solid #e2e8f0" }}>
                  <div style={{ fontSize: "0.88rem", color: "#64748b" }}>
                    {t("menu.showing", "Showing")} <strong>{formatNum((catalogPage - 1) * catalogPageSize + 1)}</strong>–<strong>{formatNum(Math.min(catalogPage * catalogPageSize, filteredCatalogItems.length))}</strong> of <strong>{formatNum(filteredCatalogItems.length)}</strong> products
                  </div>
                  <div style={{ display: "flex", alignItems: "center", gap: "0.5rem" }}>
                    <div style={{ display: "flex", alignItems: "center", gap: "0.35rem", marginRight: "0.5rem", fontSize: "0.85rem", color: "#64748b" }}>
                      <span>{t("menu.perPage", "Per page:")}</span>
                      <select
                        value={catalogPageSize}
                        onChange={(e) => {
                          setCatalogPageSize(Number(e.target.value))
                          setCatalogPage(1)
                        }}
                        style={{ padding: "0.3rem 0.5rem", borderRadius: "6px", border: "1px solid #cbd5e1", background: "#f8fafc", fontSize: "0.85rem", fontWeight: "600", color: "#0f172a" }}
                      >
                        <option value={12}>12</option>
                        <option value={24}>24</option>
                        <option value={48}>48</option>
                        <option value={100}>100</option>
                      </select>
                    </div>
                    <button
                      type="button"
                      disabled={catalogPage <= 1}
                      onClick={() => {
                        setCatalogPage(p => Math.max(1, p - 1))
                        scrollToMenuTop()
                      }}
                      className="menu-secondary-btn"
                      style={{ padding: "0.35rem 0.75rem", fontSize: "0.85rem", opacity: catalogPage <= 1 ? 0.5 : 1, cursor: catalogPage <= 1 ? "not-allowed" : "pointer" }}
                    >
                      {t("menu.previous", "Previous")}
                    </button>
                    <div style={{ display: "flex", gap: "0.25rem" }}>
                      {Array.from({ length: totalCatalogPages }).map((_, idx) => {
                        const pageNum = idx + 1
                        if (
                          pageNum === 1 ||
                          pageNum === totalCatalogPages ||
                          (pageNum >= catalogPage - 1 && pageNum <= catalogPage + 1)
                        ) {
                          const isActive = pageNum === catalogPage
                          return (
                            <button
                              key={pageNum}
                              type="button"
                              onClick={() => {
                                setCatalogPage(pageNum)
                                scrollToMenuTop()
                              }}
                              style={{
                                width: "32px",
                                height: "32px",
                                borderRadius: "6px",
                                border: isActive ? "1px solid #0284c7" : "1px solid #e2e8f0",
                                background: isActive ? "#0284c7" : "#ffffff",
                                color: isActive ? "#ffffff" : "#334155",
                                fontWeight: "600",
                                fontSize: "0.85rem",
                                cursor: "pointer",
                                transition: "all 0.15s ease"
                              }}
                            >
                              {formatNum(pageNum)}
                            </button>
                          )
                        } else if (
                          (pageNum === catalogPage - 2 && pageNum > 1) ||
                          (pageNum === catalogPage + 2 && pageNum < totalCatalogPages)
                        ) {
                          return <span key={pageNum} style={{ padding: "0 0.25rem", color: "#94a3b8", alignSelf: "center" }}>...</span>
                        }
                        return null
                      })}
                    </div>
                    <button
                      type="button"
                      disabled={catalogPage >= totalCatalogPages}
                      onClick={() => {
                        setCatalogPage(p => Math.min(totalCatalogPages, p + 1))
                        scrollToMenuTop()
                      }}
                      className="menu-secondary-btn"
                      style={{ padding: "0.35rem 0.75rem", fontSize: "0.85rem", opacity: catalogPage >= totalCatalogPages ? 0.5 : 1, cursor: catalogPage >= totalCatalogPages ? "not-allowed" : "pointer" }}
                    >
                      {t("menu.next", "Next")}
                    </button>
                  </div>
                </div>
              )}
            </>
          )}
        </>
      )}
      </div>

      {/* ====================================================================
          SHARED MODAL: ADD TO MY MENU CONFIRMATION
          ==================================================================== */}
      {selectedCatalogItem && (
        <div className="menu-modal-backdrop" onClick={handleCloseAddModal}>
          <div className="menu-modal-card amm-card" onClick={(e) => e.stopPropagation()}>
            <div className="menu-modal-header">
              <h3 className="menu-modal-title">{isMenu ? t("menu.addToMyMenu", "Add to My Menu") : t("menu.addToMyItems", "Add to My Items")}</h3>
              <button className="menu-modal-close-btn" onClick={handleCloseAddModal}>
                <X size={18} />
              </button>
            </div>

            <form onSubmit={handleConfirmAddToMenu} noValidate>
              <div className="menu-modal-body">
                {/* item being added: fixed-size picture, name and the catalog price */}
                <div className="amm-item">
                  <div className="amm-thumb">
                    {selectedCatalogItem.image_url ? (
                      <img
                        src={selectedCatalogItem.image_url}
                        alt={selectedCatalogItem.name}
                        onError={(e) => { e.currentTarget.style.display = "none" }}
                      />
                    ) : (
                      getItemPlaceholderIcon(selectedCatalogItem.category, 24, selectedCatalogItem.name)
                    )}
                  </div>
                  <div className="amm-item-text">
                    <h4 className="amm-item-name">{tDb(selectedCatalogItem.name)}</h4>
                    {selectedCatalogItem.category && <span className="amm-item-cat">{tDb(selectedCatalogItem.category)}</span>}
                  </div>
                </div>

                <div className="amm-base">
                  <span>{t("menu.catalogBasePrice", "Catalog base price:")}</span>
                  <strong>{money(selectedCatalogItem.price)}</strong>
                </div>

                <div className="menu-modal-field amm-field">
                  <label className="menu-modal-label" htmlFor="amm-price">
                    {addUnit
                      ? t("loose.pricePerReq", "Your selling price per {{unit}} (₹) *", { unit: unitLabel(addUnit) })
                      : t("menu.yourSellingPrice", "Your Selling Price (₹) *")}
                  </label>
                  <div className="amm-price">
                    <span className="amm-currency">₹</span>
                    <input
                      id="amm-price"
                      type="number"
                      inputMode="decimal"
                      step="0.01"
                      min="0"
                      className="amm-price-input"
                      placeholder={t("menu.enterSellingPrice", "Enter selling price")}
                      value={customPrice}
                      onChange={(e) => setCustomPrice(e.target.value)}
                      autoFocus
                      required
                    />
                  </div>
                  <span className="amm-note">
                    {t("menu.pricePersonalNote", "This price is personal to your shop and will appear on your customer receipts.")}
                  </span>
                </div>

                {/* GST on this product: selling price + GST = total price */}
                <div className="menu-modal-field" style={{ marginTop: "0.9rem" }}>
                  {usesGst ? (
                    <GstPicker rate={addGst} onChange={setAddGst} price={customPrice} unitLabel={unitLabel(addUnit)} />
                  ) : (
                    <div className="amm-gst-toggle-card">
                      <div className="amm-gst-toggle-header" onClick={() => {
                        const next = !showAddGst
                        setShowAddGst(next)
                        if (!next) setAddGst("0")
                        else if (addGst === "0") setAddGst("18")
                      }}>
                        <div className="amm-gst-toggle-left">
                          <div className="amm-gst-icon-box">
                            <Percent size={15} />
                          </div>
                          <div>
                            <div className="amm-gst-toggle-title">{t("gst.addGstTitle", "Add GST (%) to this product")}</div>
                            <div className="amm-gst-toggle-sub">
                              {showAddGst && Number(addGst) > 0
                                ? t("gst.gstRateApplied", "{{rate}}% GST applied", { rate: addGst })
                                : t("gst.addGstSub", "Optional tax percentage on selling price")}
                            </div>
                          </div>
                        </div>
                        <label className="sp-switch" style={{ position: "relative", display: "inline-block", width: "40px", height: "22px", flexShrink: 0 }} onClick={(e) => e.stopPropagation()}>
                          <input
                            type="checkbox"
                            checked={showAddGst}
                            onChange={(e) => {
                              const checked = e.target.checked
                              setShowAddGst(checked)
                              if (!checked) setAddGst("0")
                              else if (addGst === "0") setAddGst("18")
                            }}
                            style={{ opacity: 0, width: 0, height: 0 }}
                          />
                          <span className={`sp-slider ${showAddGst ? "active" : ""}`} style={{
                            position: "absolute",
                            cursor: "pointer",
                            inset: 0,
                            backgroundColor: showAddGst ? "#0284c7" : "#cbd5e1",
                            borderRadius: "22px",
                            transition: "0.25s"
                          }}>
                            <span style={{
                              position: "absolute",
                              content: '""',
                              height: "16px",
                              width: "16px",
                              left: showAddGst ? "21px" : "3px",
                              bottom: "3px",
                              backgroundColor: "white",
                              borderRadius: "50%",
                              transition: "0.25s",
                              boxShadow: "0 1px 3px rgba(0,0,0,0.2)"
                            }} />
                          </span>
                        </label>
                      </div>
                      {showAddGst && (
                        <div style={{ marginTop: "0.75rem", animation: "fadeIn 0.2s ease" }}>
                          <GstPicker rate={addGst} onChange={setAddGst} price={customPrice} unitLabel={unitLabel(addUnit)} />
                        </div>
                      )}
                    </div>
                  )}
                </div>

                {/* Loose item: sold by kg, litre, ... instead of pieces */}
                {usesLoose && (
                <div className="menu-modal-field" style={{ marginTop: "0.9rem" }}>
                  <LooseUnitPicker unit={addUnit} onChange={(u) => { if (u && !addUnit) setAddGst("0"); setAddUnit(u) }} />
                </div>
                )}

                {isInventory && (
                <div className="menu-modal-field" style={{ marginTop: "0.9rem" }}>
                  <div className="stock-open-row">
                    <div>
                      <label className="menu-modal-label" htmlFor="amm-stock">
                        {t("stock.openingRequired", "Opening stock *")}
                      </label>
                      <StockQtyInput
                        unit={addUnit}
                        id="amm-stock"
                        required
                        className={`menu-modal-input ${stockErrorFor("amm", "qty") ? "input-error" : ""}`}
                        placeholder={addUnit
                          ? "100"
                          : t("stock.openingPlaceholder", "Pieces you have")}
                        value={addStockQty}
                        onChange={(v) => { setAddStockQty(v); if (stockFieldError.form === "amm") setStockFieldError({ form: "", field: "", text: "" }) }}
                      />
                      {stockErrorFor("amm", "qty")}
                    </div>
                    <div>
                      <label className="menu-modal-label" htmlFor="amm-alert">{t("stock.alertLabel", "Low-stock alert at")}</label>
                      <StockQtyInput
                        unit={addUnit}
                        id="amm-alert"
                        className="menu-modal-input"
                        value={addLowAlert}
                        onChange={(v) => { setAddLowAlert(v); if (stockFieldError.form === "amm") setStockFieldError({ form: "", field: "", text: "" }) }}
                      />
                      {stockErrorFor("amm", "alert")}
                    </div>
                  </div>
                  <span className="stock-open-hint">{t("stock.openingHint", "Each bill takes sold pieces out of stock.")}</span>
                </div>
                )}

                {showBarcode && !addUnit && (
<>
{/* Barcode Active / Deactive toggle */}
                <div className="menu-modal-field" style={{ marginTop: "1rem" }}>
                  <label className="menu-modal-label">{t("menu.barcodeStatus", "Barcode Status")}</label>
                  <div style={{ display: "flex", gap: "0.6rem", marginTop: "0.4rem" }}>
                    <button
                      type="button"
                      onClick={() => setAddBarcodeActive(true)}
                      style={{
                        flex: 1,
                        padding: "0.55rem 0.75rem",
                        borderRadius: "8px",
                        border: addBarcodeActive ? "2px solid #16a34a" : "1px solid #cbd5e1",
                        background: addBarcodeActive ? "#f0fdf4" : "#ffffff",
                        color: addBarcodeActive ? "#15803d" : "#64748b",
                        fontWeight: "600",
                        fontSize: "0.82rem",
                        cursor: "pointer",
                        display: "flex",
                        alignItems: "center",
                        justifyContent: "center",
                        gap: "0.35rem"
                      }}
                    >
                      <Check size={15} /> {t("menu.barcodeActive", "Active (Scan Ready)")}
                    </button>
                    <button
                      type="button"
                      onClick={() => setAddBarcodeActive(false)}
                      style={{
                        flex: 1,
                        padding: "0.55rem 0.75rem",
                        borderRadius: "8px",
                        border: !addBarcodeActive ? "2px solid #dc2626" : "1px solid #cbd5e1",
                        background: !addBarcodeActive ? "#fef2f2" : "#ffffff",
                        color: !addBarcodeActive ? "#b91c1c" : "#64748b",
                        fontWeight: "600",
                        fontSize: "0.82rem",
                        cursor: "pointer",
                        display: "flex",
                        alignItems: "center",
                        justifyContent: "center",
                        gap: "0.35rem"
                      }}
                    >
                      <X size={15} /> {t("menu.barcodeDeactive", "Deactive (Manual Only)")}
                    </button>
                  </div>
                  {selectedCatalogItem.barcode && addBarcodeActive && (
                    <div style={{ fontSize: "0.76rem", color: "#64748b", marginTop: "0.35rem", display: "flex", alignItems: "center", gap: "0.35rem" }}>
                      <BarcodeIcon size={13} />
                      <span>{t("menu.masterBarcode", "Master Barcode:")} <code>{selectedCatalogItem.barcode}</code></span>
                    </div>
                  )}
                </div>
</>
)}

                {addFormError && (
                  <div style={{ color: "#ef4444", fontSize: "0.84rem", marginTop: "0.5rem" }}>
                    {addFormError}
                  </div>
                )}
              </div>

              <div className="menu-modal-footer">
                <button
                  type="button"
                  className="menu-secondary-btn"
                  onClick={handleCloseAddModal}
                  disabled={isSubmittingAdd}
                >
                  {t("common.cancel", "Cancel")}
                </button>
                <button
                  type="submit"
                  className="menu-primary-btn"
                  disabled={isSubmittingAdd}
                >
                  {isSubmittingAdd ? <ButtonLoader text={t("menu.adding", "Adding...")} /> : (isMenu ? t("menu.addToMenu", "Add to Menu") : t("menu.addToItemList", "Add to Items"))}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ====================================================================
          SHARED MODAL: EDIT PERSONAL SELLING PRICE
          ==================================================================== */}
      {editingItem && (
        <div className="menu-modal-backdrop" onClick={handleCloseEditModal}>
          <div className="menu-modal-card" onClick={(e) => e.stopPropagation()}>
            <div className="menu-modal-header">
              <h3 className="menu-modal-title">{t("menu.editSellingPrice", "Edit Selling Price")}</h3>
              <button className="menu-modal-close-btn" onClick={handleCloseEditModal}>
                <X size={18} />
              </button>
            </div>

            <form onSubmit={handleSaveEditPrice}>
              <div className="menu-modal-body">
                <div className="amm-item">
                  <div className="amm-thumb">
                    {editingItem.image_url ? (
                      <img
                        src={editingItem.image_url}
                        alt={editingItem.name}
                        onError={(e) => { e.currentTarget.style.display = "none" }}
                      />
                    ) : (
                      getItemPlaceholderIcon(editingItem.category, 22, editingItem.name)
                    )}
                  </div>
                  <div className="amm-item-text">
                    <h4 className="amm-item-name">{tDb(editingItem.name)}</h4>
                    {editingItem.category && <span className="amm-item-cat">{tDb(editingItem.category)}</span>}
                  </div>
                </div>

                <div className="menu-modal-field">
                  <label className="menu-modal-label">
                    {editUnit
                      ? t("loose.pricePerReq", "Your selling price per {{unit}} (₹) *", { unit: unitLabel(editUnit) })
                      : t("menu.yourSellingPrice", "Your Selling Price (₹) *")}
                  </label>
                  <div className="menu-modal-price-input-box">
                    <span className="menu-modal-currency-symbol">₹</span>
                    <input
                      type="number"
                      step="0.01"
                      min="0"
                      className="menu-modal-input"
                      value={editPrice}
                      onChange={(e) => {
                        setEditPrice(e.target.value)
                        setEditFormError("")
                      }}
                      required
                      autoFocus
                    />
                  </div>
                </div>

                {editFormError && (
                  <div style={{ color: "#ef4444", fontSize: "0.78rem", marginTop: "0.4rem", fontWeight: "600" }}>
                    {editFormError}
                  </div>
                )}

                <div style={{ display: "flex", alignItems: "center", gap: "0.5rem", marginTop: "0.75rem" }}>
                  <input
                    type="checkbox"
                    id="item-active-check"
                    checked={editActive}
                    onChange={(e) => setEditActive(e.target.checked)}
                    style={{ width: "16px", height: "16px", accentColor: "#0284c7" }}
                  />
                  <label htmlFor="item-active-check" style={{ fontSize: "0.85rem", color: "#334155", fontWeight: "600", cursor: "pointer" }}>
                    {t("menu.activeAvailable", "Active (Available for quick billing)")}
                  </label>
                </div>

                {/* GST on this product: selling price + GST = total price */}
                <div className="menu-modal-field" style={{ marginTop: "0.9rem" }}>
                  {usesGst ? (
                    <GstPicker rate={editGst} onChange={setEditGst} price={editPrice} unitLabel={unitLabel(editUnit)} />
                  ) : (
                    <div className="amm-gst-toggle-card">
                      <div className="amm-gst-toggle-header" onClick={() => {
                        const next = !showEditGst
                        setShowEditGst(next)
                        if (!next) setEditGst("0")
                        else if (editGst === "0") setEditGst("18")
                      }}>
                        <div className="amm-gst-toggle-left">
                          <div className="amm-gst-icon-box">
                            <Percent size={15} />
                          </div>
                          <div>
                            <div className="amm-gst-toggle-title">{t("gst.addGstTitle", "Add GST (%) to this product")}</div>
                            <div className="amm-gst-toggle-sub">
                              {showEditGst && Number(editGst) > 0
                                ? t("gst.gstRateApplied", "{{rate}}% GST applied", { rate: editGst })
                                : t("gst.addGstSub", "Optional tax percentage on selling price")}
                            </div>
                          </div>
                        </div>
                        <label className="sp-switch" style={{ position: "relative", display: "inline-block", width: "40px", height: "22px", flexShrink: 0 }} onClick={(e) => e.stopPropagation()}>
                          <input
                            type="checkbox"
                            checked={showEditGst}
                            onChange={(e) => {
                              const checked = e.target.checked
                              setShowEditGst(checked)
                              if (!checked) setEditGst("0")
                              else if (editGst === "0") setEditGst("18")
                            }}
                            style={{ opacity: 0, width: 0, height: 0 }}
                          />
                          <span className={`sp-slider ${showEditGst ? "active" : ""}`} style={{
                            position: "absolute",
                            cursor: "pointer",
                            inset: 0,
                            backgroundColor: showEditGst ? "#0284c7" : "#cbd5e1",
                            borderRadius: "22px",
                            transition: "0.25s"
                          }}>
                            <span style={{
                              position: "absolute",
                              content: '""',
                              height: "16px",
                              width: "16px",
                              left: showEditGst ? "21px" : "3px",
                              bottom: "3px",
                              backgroundColor: "white",
                              borderRadius: "50%",
                              transition: "0.25s",
                              boxShadow: "0 1px 3px rgba(0,0,0,0.2)"
                            }} />
                          </span>
                        </label>
                      </div>
                      {showEditGst && (
                        <div style={{ marginTop: "0.75rem", animation: "fadeIn 0.2s ease" }}>
                          <GstPicker rate={editGst} onChange={setEditGst} price={editPrice} unitLabel={unitLabel(editUnit)} />
                        </div>
                      )}
                    </div>
                  )}
                </div>

                {/* Loose item: sold by kg, litre, ... instead of pieces */}
                {/* an item already saved as loose keeps the switch so it can be turned off */}
                {(usesLoose || isLooseItem(editingItem)) && (
                <div className="menu-modal-field" style={{ marginTop: "0.9rem" }}>
                  <LooseUnitPicker unit={editUnit} onChange={setEditUnit} disabled={isUpdatingPrice} />
                </div>
                )}

                {/* Stock: add pieces while editing (kirana / grocery and cloth shops) */}
                {isInventory && (() => {
                  const s = stockInfo(editingItem)
                  const current = s.tracked ? s.qty : 0
                  const add = editAddQty === "" ? 0 : Number(editAddQty) || 0
                  const bumpQty = (d) => { setEditAddQty(formatQty(Math.max(0, add + d))); setEditFormError("") }
                  const chip = {
                    none: [t("stock.notTracked", "Stock not tracked"), "#f1f5f9", "#475569"],
                    ok: [t("stock.countShort", "{{n}} in stock", { n: formatStockQty(s.qty, editUnit) }), "#dcfce7", "#15803d"],
                    low: [t("stock.lowCount", "Low: {{n}} left", { n: formatStockQty(s.qty, editUnit) }), "#fef3c7", "#b45309"],
                    out: [t("stock.outOfStock", "Out of stock"), "#fee2e2", "#b91c1c"]
                  }[s.level]
                  return (
                    <div className="menu-modal-field edit-stock-box" style={{ marginTop: "1rem" }}>
                      <div className="edit-stock-head">
                        <label className="menu-modal-label" htmlFor="edit-add-qty" style={{ margin: 0 }}>
                          {editUnit
                            ? (s.tracked ? t("loose.addLabel", "Add stock ({{unit}})", { unit: unitLabel(editUnit) }) : t("loose.openingLabel", "Opening stock ({{unit}} you have now)", { unit: unitLabel(editUnit) }))
                            : (s.tracked ? t("stock.addLabel", "Pieces to add") : t("stock.openingLabel", "Opening stock (pieces you have now)"))}
                        </label>
                        <span className="edit-stock-chip" style={{ background: chip[1], color: chip[2] }}>{chip[0]}</span>
                      </div>
                      <div className="edit-stock-row">
                        <button type="button" className="edit-stock-step" onClick={() => bumpQty(-1)} disabled={isUpdatingPrice} aria-label="-1"><Minus size={16} /></button>
                        <StockQtyInput
                          unit={editUnit}
                          id="edit-add-qty"
                          className="edit-stock-input"
                          placeholder="0"
                          value={editAddQty}
                          onChange={(v) => { setEditAddQty(v); setEditFormError("") }}
                          disabled={isUpdatingPrice}
                        />
                        <button type="button" className="edit-stock-step" onClick={() => bumpQty(1)} disabled={isUpdatingPrice} aria-label="+1"><Plus size={16} /></button>
                      </div>
                      <div className="edit-stock-quick">
                        {[5, 10, 25, 50].map((n) => (
                          <button key={n} type="button" onClick={() => bumpQty(n)} disabled={isUpdatingPrice}>+{n}</button>
                        ))}
                      </div>
                      {add > 0 && (
                        <div className="edit-stock-preview">
                          <span>{t("stock.newStock", "New stock")}</span>
                          <strong>{formatStockQty(current, editUnit)} → {formatStockQty(current + add, editUnit)}</strong>
                        </div>
                      )}
                    </div>
                  )
                })()}

                {showBarcode && !editUnit && (
<>
{/* Barcode Active / Deactive toggle */}
                <div className="menu-modal-field" style={{ marginTop: "1rem" }}>
                  <label className="menu-modal-label">{t("menu.barcodeStatus", "Barcode Status")}</label>
                  <div style={{ display: "flex", gap: "0.6rem", marginTop: "0.4rem" }}>
                    <button
                      type="button"
                      onClick={() => setEditBarcodeActive(true)}
                      style={{
                        flex: 1,
                        padding: "0.55rem 0.75rem",
                        borderRadius: "8px",
                        border: editBarcodeActive ? "2px solid #16a34a" : "1px solid #cbd5e1",
                        background: editBarcodeActive ? "#f0fdf4" : "#ffffff",
                        color: editBarcodeActive ? "#15803d" : "#64748b",
                        fontWeight: "600",
                        fontSize: "0.82rem",
                        cursor: "pointer",
                        display: "flex",
                        alignItems: "center",
                        justifyContent: "center",
                        gap: "0.35rem"
                      }}
                    >
                      <Check size={15} /> {t("menu.barcodeActive", "Active (Scan Enabled)")}
                    </button>
                    <button
                      type="button"
                      onClick={() => setEditBarcodeActive(false)}
                      style={{
                        flex: 1,
                        padding: "0.55rem 0.75rem",
                        borderRadius: "8px",
                        border: !editBarcodeActive ? "2px solid #dc2626" : "1px solid #cbd5e1",
                        background: !editBarcodeActive ? "#fef2f2" : "#ffffff",
                        color: !editBarcodeActive ? "#b91c1c" : "#64748b",
                        fontWeight: "600",
                        fontSize: "0.82rem",
                        cursor: "pointer",
                        display: "flex",
                        alignItems: "center",
                        justifyContent: "center",
                        gap: "0.35rem"
                      }}
                    >
                      <X size={15} /> {t("menu.barcodeDeactive", "Deactive (No Scan)")}
                    </button>
                  </div>
                  {editingItem.barcode && editBarcodeActive && (
                    <div style={{ fontSize: "0.76rem", color: "#64748b", marginTop: "0.35rem", display: "flex", alignItems: "center", gap: "0.35rem" }}>
                      <BarcodeIcon size={13} />
                      <span>{t("menu.itemBarcode", "Item Barcode:")} <code>{editingItem.barcode}</code></span>
                    </div>
                  )}
                </div>
</>
)}
              </div>

              <div className="menu-modal-footer">
                <button
                  type="button"
                  className="menu-secondary-btn"
                  onClick={handleCloseEditModal}
                  disabled={isUpdatingPrice}
                >
                  {t("common.cancel", "Cancel")}
                </button>
                <button
                  type="submit"
                  className="menu-primary-btn"
                  disabled={isUpdatingPrice}
                >
                  {isUpdatingPrice ? <ButtonLoader text={t("common.saving", "Saving...")} /> : t("common.saveChanges", "Save Changes")}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ====================================================================
          CREATE CUSTOM ITEM MODAL
          ==================================================================== */}
      {/* ====================================================================
          CREATE CUSTOM ITEM MODAL
          ==================================================================== */}
      {isCustomModalOpen && createPortal(
        <div className="menu-modal-backdrop" onClick={handleCloseCustomModal}>
          <div className="menu-modal-card custom-product-card" onClick={(e) => e.stopPropagation()}>
            <div className="menu-modal-header">
              <h3 className="menu-modal-title">{tDb("Add Your Item")}</h3>
              <button className="menu-modal-close-btn" onClick={handleCloseCustomModal}>
                <X size={18} />
              </button>
            </div>

            <form onSubmit={handleSaveCustomItem} noValidate>
              <div className="menu-modal-body" style={{ padding: "0.75rem 1rem", display: "flex", flexDirection: "column", gap: "0.45rem" }}>
                {/* 1. Product Image Section */}
                <div className="menu-modal-field" style={{ margin: 0 }}>
                  <div className="cp-image-head" style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: "0.2rem" }}>
                    <label className="menu-modal-label" style={{ margin: 0, display: "flex", alignItems: "center", gap: "0.3rem", fontSize: "0.76rem" }}>
                      <ImageIcon size={13} style={{ color: "#0284c7" }} />
                      <span>{tDb("Product Image (Optional)")}</span>
                    </label>
                  </div>

                  <div>
                    <input
                      type="file"
                      ref={customFileInputRef}
                      onChange={handleCustomImageFileChange}
                      accept="image/png, image/jpeg, image/jpg, image/webp, image/svg+xml"
                      style={{ display: "none" }}
                    />
                    {customImagePreview ? (
                      <div className="cp-upload-preview" style={{
                        display: "flex",
                        alignItems: "center",
                        gap: "0.6rem",
                        padding: "0.3rem 0.55rem",
                        background: "#f8fafc",
                        border: "1.5px solid #cbd5e1",
                        borderRadius: "8px",
                        height: "40px",
                        boxSizing: "border-box"
                      }}>
                        <div style={{
                          width: "28px",
                          height: "28px",
                          borderRadius: "5px",
                          overflow: "hidden",
                          background: "#e2e8f0",
                          flexShrink: 0,
                          display: "flex",
                          alignItems: "center",
                          justifyContent: "center"
                        }}>
                          <img
                            src={customImagePreview}
                            alt={t("menu.preview", "Preview")}
                            style={{ width: "100%", height: "100%", objectFit: "cover" }}
                          />
                        </div>
                        <div style={{ flex: 1, minWidth: 0 }}>
                          <div style={{ fontSize: "0.74rem", fontWeight: "700", color: "#1e293b", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                            {customName ? `${customName} ${tDb("Photo")}` : tDb("Photo Ready")}
                          </div>
                          <div style={{ fontSize: "0.66rem", color: "#16a34a", fontWeight: "600" }}>
                            ✓ {tDb("Attached")}
                          </div>
                        </div>
                        <div style={{ display: "flex", gap: "0.3rem" }}>
                          <button
                            type="button"
                            onClick={() => customFileInputRef.current?.click()}
                            className="menu-secondary-btn"
                            style={{ padding: "0.15rem 0.45rem", fontSize: "0.68rem", height: "24px" }}
                          >
                            {tDb("Change")}
                          </button>
                          <button
                            type="button"
                            onClick={handleRemoveCustomImage}
                            className="menu-delete-btn"
                            style={{ padding: "0.15rem 0.35rem", height: "24px" }}
                            title={tDb("Remove image")}
                          >
                            <Trash2 size={12} />
                          </button>
                        </div>
                      </div>
                    ) : (
                      <div className="cp-upload-drop"
                        onClick={() => customFileInputRef.current?.click()}
                        style={{
                          border: "1.5px dashed #cbd5e1",
                          borderRadius: "8px",
                          padding: "0.35rem 0.75rem",
                          display: "flex",
                          alignItems: "center",
                          justifyContent: "center",
                          gap: "0.55rem",
                          background: "#f8fafc",
                          cursor: "pointer",
                          transition: "all 0.15s ease",
                          height: "40px",
                          boxSizing: "border-box"
                        }}
                        onMouseEnter={(e) => { e.currentTarget.style.borderColor = "#0284c7"; e.currentTarget.style.background = "#f0f9ff" }}
                        onMouseLeave={(e) => { e.currentTarget.style.borderColor = "#cbd5e1"; e.currentTarget.style.background = "#f8fafc" }}
                      >
                        <div style={{ width: "24px", height: "24px", borderRadius: "50%", background: "#e0f2fe", color: "#0284c7", display: "flex", alignItems: "center", justifyContent: "center", flexShrink: 0 }}>
                          <Upload size={12} />
                        </div>
                        <div className="cp-upload-text" style={{ display: "flex", alignItems: "baseline", gap: "0.4rem" }}>
                          <span style={{ fontSize: "0.76rem", fontWeight: "700", color: "#0f172a" }}>
                            {tDb("Click to upload product image")}
                          </span>
                          <span style={{ fontSize: "0.65rem", color: "#64748b" }}>
                            {tDb("(PNG, JPG, WebP max 5MB)")}
                          </span>
                        </div>
                      </div>
                    )}
                  </div>
                </div>

                {/* 2. Product Name */}
                <div className="menu-modal-field" style={{ margin: 0 }}>
                  <label className="menu-modal-label">{tDb("Product Name *")}</label>
                  <div className="cp-name-input-wrap">
                    <input
                      type="text"
                      className="menu-modal-input"
                      placeholder={tDb("e.g. Masala Dosa, Cotton Shirt, Special Chai")}
                      value={customName}
                      onChange={(e) => handleCustomNameChange(e.target.value)}
                      required
                      autoFocus={window.matchMedia("(min-width: 641px)").matches}
                      style={{ height: "35px", fontSize: "0.85rem" }}
                    />
                    <div className="cp-name-voice-wrap">
                      <VoiceInputButton
                        size="sm"
                        variant="icon-only"
                        placeholder={t("menu.speakItemName", "Speak item name")}
                        onSpeechResult={(text) => handleCustomNameChange(text)}
                      />
                    </div>
                  </div>
                </div>

                {/* 3. Category */}
                <div className="menu-modal-field" style={{ margin: 0 }}>
                  <label className="menu-modal-label" htmlFor="cp-category">{tDb("Category")}</label>
                  <select
                    id="cp-category"
                    className="menu-modal-input cp-category-select"
                    value={customCat}
                    onChange={(e) => { setCustomCat(e.target.value); setCustomFormError("") }}
                  >
                    {customCategoryOptions.map((c) => (
                      <option key={c} value={c}>{getCustomItemCategoryIcon(c)} {tDb(c)}</option>
                    ))}
                    <option value={OWN_CATEGORY}>{tDb("+ Add your own category")}</option>
                  </select>
                  {customCat === OWN_CATEGORY && (
                    <input
                      type="text"
                      className="menu-modal-input"
                      data-testid="cp-own-category"
                      aria-label={tDb("Enter category name")}
                      placeholder={tDb("Enter category name")}
                      value={customCatOwn}
                      onChange={(e) => { setCustomCatOwn(e.target.value); setCustomFormError("") }}
                      maxLength={40}
                      required
                      autoFocus
                      style={{ height: "35px", fontSize: "0.85rem", marginTop: "0.4rem" }}
                    />
                  )}
                </div>

                {/* 4. Selling Price */}
                <div className="menu-modal-field" style={{ margin: 0 }}>
                  <label className="menu-modal-label">
                    {customUnit
                      ? t("loose.pricePerReq", "Your selling price per {{unit}} (₹) *", { unit: unitLabel(customUnit) })
                      : tDb("Selling Price (₹) *")}
                  </label>
                  <div className="menu-modal-price-input-box">
                    <span className="menu-modal-currency-symbol" style={{ left: "9px", fontSize: "0.9rem" }}>₹</span>
                    <input
                      type="number"
                      step="0.01"
                      min="0"
                      className="menu-modal-input"
                      placeholder="0.00"
                      value={customItemPrice}
                      onChange={(e) => handleCustomItemPriceChange(e.target.value)}
                      required
                      style={{ height: "35px", fontSize: "0.88rem", paddingLeft: "1.5rem" }}
                    />
                  </div>
                </div>

                {/* GST on this product: selling price + GST = total price */}
                <div className="menu-modal-field" style={{ margin: 0 }}>
                  {usesGst ? (
                    <GstPicker rate={customGst} onChange={setCustomGst} price={customItemPrice} unitLabel={unitLabel(customUnit)} />
                  ) : (
                    <div className="amm-gst-toggle-card">
                      <div className="amm-gst-toggle-header" onClick={() => {
                        const next = !showCustomGst
                        setShowCustomGst(next)
                        if (!next) setCustomGst("0")
                        else if (customGst === "0") setCustomGst("18")
                      }}>
                        <div className="amm-gst-toggle-left">
                          <div className="amm-gst-icon-box">
                            <Percent size={15} />
                          </div>
                          <div>
                            <div className="amm-gst-toggle-title">{t("gst.addGstTitle", "Add GST (%) to this product")}</div>
                            <div className="amm-gst-toggle-sub">
                              {showCustomGst && Number(customGst) > 0
                                ? t("gst.gstRateApplied", "{{rate}}% GST applied", { rate: customGst })
                                : t("gst.addGstSub", "Optional tax percentage on selling price")}
                            </div>
                          </div>
                        </div>
                        <label className="sp-switch" style={{ position: "relative", display: "inline-block", width: "40px", height: "22px", flexShrink: 0 }} onClick={(e) => e.stopPropagation()}>
                          <input
                            type="checkbox"
                            checked={showCustomGst}
                            onChange={(e) => {
                              const checked = e.target.checked
                              setShowCustomGst(checked)
                              if (!checked) setCustomGst("0")
                              else if (customGst === "0") setCustomGst("18")
                            }}
                            style={{ opacity: 0, width: 0, height: 0 }}
                          />
                          <span className={`sp-slider ${showCustomGst ? "active" : ""}`} style={{
                            position: "absolute",
                            cursor: "pointer",
                            inset: 0,
                            backgroundColor: showCustomGst ? "#0284c7" : "#cbd5e1",
                            borderRadius: "22px",
                            transition: "0.25s"
                          }}>
                            <span style={{
                              position: "absolute",
                              content: '""',
                              height: "16px",
                              width: "16px",
                              left: showCustomGst ? "21px" : "3px",
                              bottom: "3px",
                              backgroundColor: "white",
                              borderRadius: "50%",
                              transition: "0.25s",
                              boxShadow: "0 1px 3px rgba(0,0,0,0.2)"
                            }} />
                          </span>
                        </label>
                      </div>
                      {showCustomGst && (
                        <div style={{ marginTop: "0.75rem", animation: "fadeIn 0.2s ease" }}>
                          <GstPicker rate={customGst} onChange={setCustomGst} price={customItemPrice} unitLabel={unitLabel(customUnit)} />
                        </div>
                      )}
                    </div>
                  )}
                </div>

                {/* Loose item: sold by kg, litre, ... instead of pieces */}
                {usesLoose && (
                <div className="menu-modal-field" style={{ margin: 0 }}>
                  <LooseUnitPicker unit={customUnit} onChange={(u) => { if (u && !customUnit) setCustomGst("0"); setCustomUnit(u) }} />
                </div>
                )}

                {isInventory && (
                <div className="menu-modal-field" style={{ margin: 0 }}>
                  <div className="stock-open-row">
                    <div>
                      <label className="menu-modal-label" htmlFor="cp-stock">
                        {t("stock.openingRequired", "Opening stock *")}
                      </label>
                      <StockQtyInput
                        unit={customUnit}
                        id="cp-stock"
                        required
                        className={`menu-modal-input ${stockErrorFor("cp", "qty") ? "input-error" : ""}`}
                        placeholder={customUnit
                          ? "100"
                          : t("stock.openingPlaceholder", "Pieces you have")}
                        value={customStockQty}
                        onChange={(v) => { setCustomStockQty(v); if (stockFieldError.form === "cp") setStockFieldError({ form: "", field: "", text: "" }) }}
                      />
                      {stockErrorFor("cp", "qty")}
                    </div>
                    <div>
                      <label className="menu-modal-label" htmlFor="cp-alert">{t("stock.alertLabel", "Low-stock alert at")}</label>
                      <StockQtyInput
                        unit={customUnit}
                        id="cp-alert"
                        className="menu-modal-input"
                        value={customLowAlert}
                        onChange={(v) => { setCustomLowAlert(v); if (stockFieldError.form === "cp") setStockFieldError({ form: "", field: "", text: "" }) }}
                      />
                      {stockErrorFor("cp", "alert")}
                    </div>
                  </div>
                  <span className="stock-open-hint">{t("stock.openingHint", "Each bill takes sold pieces out of stock.")}</span>
                </div>
                )}

                {showBarcode && !customUnit && (
<>
{/* 5. Barcode / SKU */}
                <div className="menu-modal-field" style={{ margin: 0 }}>
                  <label className="menu-modal-label">{tDb("Barcode / SKU (Optional)")}</label>
                  <input
                    type="text"
                    className="menu-modal-input"
                    placeholder={tDb("Leave blank to auto-generate")}
                    value={customBarcode}
                    onChange={(e) => setCustomBarcode(e.target.value)}
                    style={{ height: "35px", fontSize: "0.85rem" }}
                  />
                </div>

                {/* 6. Barcode Status */}
                <div className="menu-modal-field" style={{ margin: 0 }}>
                  <label className="menu-modal-label">{tDb("Barcode Status")}</label>
                  <div className="cp-status-row" style={{ display: "flex", gap: "0.4rem", height: "34px" }}>
                    <button
                      type="button"
                      onClick={() => setCustomBarcodeActive(true)}
                      style={{
                        flex: 1,
                        padding: "0 0.5rem",
                        borderRadius: "7px",
                        border: customBarcodeActive ? "1.5px solid #16a34a" : "1px solid #cbd5e1",
                        background: customBarcodeActive ? "#f0fdf4" : "#ffffff",
                        color: customBarcodeActive ? "#15803d" : "#64748b",
                        fontWeight: "700",
                        fontSize: "0.76rem",
                        cursor: "pointer",
                        display: "flex",
                        alignItems: "center",
                        justifyContent: "center",
                        gap: "0.3rem"
                      }}
                    >
                      <Check size={13} /> {tDb("Active (Scan Ready)")}
                    </button>
                    <button
                      type="button"
                      onClick={() => setCustomBarcodeActive(false)}
                      style={{
                        flex: 1,
                        padding: "0 0.5rem",
                        borderRadius: "7px",
                        border: !customBarcodeActive ? "1.5px solid #dc2626" : "1px solid #cbd5e1",
                        background: !customBarcodeActive ? "#fef2f2" : "#ffffff",
                        color: !customBarcodeActive ? "#b91c1c" : "#64748b",
                        fontWeight: "700",
                        fontSize: "0.76rem",
                        cursor: "pointer",
                        display: "flex",
                        alignItems: "center",
                        justifyContent: "center",
                        gap: "0.3rem"
                      }}
                    >
                      <X size={13} /> {tDb("Deactive (Manual Only)")}
                    </button>
                  </div>
                </div>
</>
)}

                {customFormError && (
                  <div style={{ color: "#ef4444", fontSize: "0.76rem", marginTop: "0.15rem" }}>
                    {tDb(customFormError)}
                  </div>
                )}
              </div>

              <div className="menu-modal-footer">
                <button
                  type="button"
                  className="menu-secondary-btn"
                  onClick={handleCloseCustomModal}
                  disabled={isCreatingCustom}
                  style={{ height: "35px", padding: "0 0.9rem", fontSize: "0.82rem" }}
                >
                  {tDb("Cancel")}
                </button>
                <button
                  type="submit"
                  className="menu-primary-btn"
                  disabled={isCreatingCustom}
                  style={{ height: "35px", padding: "0 1rem", fontSize: "0.82rem" }}
                >
                  {isCreatingCustom ? <ButtonLoader text={tDb("Creating...")} /> : tDb("Create Product")}
                </button>
              </div>
            </form>
          </div>
        </div>,
        document.body
      )}

      {/* Stock popup (kirana / grocery and cloth shops) */}
      <StockModal
        item={stockItem}
        isOpen={Boolean(stockItem)}
        onClose={() => setStockItem(null)}
        onSaved={handleStockSaved}
      />

      {/* Barcode View & Print Modal */}
      <BarcodeModal
        item={barcodeModalItem}
        isOpen={Boolean(barcodeModalItem)}
        onClose={() => setBarcodeModalItem(null)}
      />
    </div>
  )
}
