import { useState, useEffect, useMemo, useRef } from "react"
import { usePageScrollLock } from "../hooks/usePageScrollLock"
import { shopUsesBarcode } from "../hooks/useShowBarcode"
import { productGroupOf, productGroupChips, productGroupLabel } from "../lib/productGroups"
import {
  Utensils,
  Shirt,
  ShoppingBag,
  Search,
  X,
  Plus,
  Minus,
  Trash2,
  ArrowRight,
  Lightbulb,
  Check,
  AlertCircle,
  Edit2,
  Barcode as BarcodeIcon,
  ChevronLeft,
  ChevronRight,
  Printer,
  Percent
} from "lucide-react"
import { BarcodeModal } from "./common/BarcodeModal"
import { useTranslation } from "react-i18next"
import { call, money, getStoredMenuItems, saveStoredMenuItems, isInventoryShop, getCachedData, setCachedData } from "../lib/utils"
import { useToast } from "./common/Toast"
import { ButtonLoader } from "./common/Skeleton"
import { VoiceInputButton } from "./common/VoiceInputButton"
import { LooseUnitPicker } from "./common/LooseUnitPicker"
import { StockQtyInput } from "./common/StockQtyInput"
import { GstPicker } from "./common/GstPicker"
import { shopUsesGst, normalizeGstRate } from "../lib/gst"
import { unitLabel, formatStockQty, isLooseItem } from "../lib/units"
import { flyThumb } from "../lib/flyThumb"
import { useDbTranslation } from "../lib/translator"
import { matchesItemFuzzy, cleanVoiceQuery } from "../lib/fuzzySearch"
import { defaultImageFor } from "../lib/defaultImages"

// Default sample master Kirana products
const FALLBACK_CATALOG = [
  {
    id: "kirana_001_aashirvaad-superior-mp-atta-5kg",
    name: "Aashirvaad Superior MP Atta (5kg)",
    category: "Atta & Flour",
    price: 245.00,
    image_url: "https://apzabspkfpuszlduyoqv.supabase.co/storage/v1/object/public/menu-item-images/items/aashirvaad-superior-mp-atta-5kg.jpg?v=kirana_1",
    is_veg: true
  },
  {
    id: "kirana_006_india-gate-basmati-rice-5kg",
    name: "India Gate Basmati Rice Feast Rozzana (5kg)",
    category: "Rice",
    price: 420.00,
    image_url: "https://apzabspkfpuszlduyoqv.supabase.co/storage/v1/object/public/menu-item-images/items/india-gate-basmati-rice-5kg.jpg?v=kirana_6",
    is_veg: true
  },
  {
    id: "kirana_012_tata-sampann-toor-dal-1kg",
    name: "Tata Sampann Unpolished Toor Dal (1kg)",
    category: "Dal & Pulses",
    price: 185.00,
    image_url: "https://apzabspkfpuszlduyoqv.supabase.co/storage/v1/object/public/menu-item-images/items/tata-sampann-toor-dal-1kg.jpg?v=kirana_12",
    is_veg: true
  },
  {
    id: "kirana_019_fortune-sunflower-oil-1l",
    name: "Fortune Sunlite Refined Sunflower Oil (1L)",
    category: "Oil & Ghee",
    price: 145.00,
    image_url: "https://apzabspkfpuszlduyoqv.supabase.co/storage/v1/object/public/menu-item-images/items/fortune-sunflower-oil-1l.jpg?v=kirana_19",
    is_veg: true
  },
  {
    id: "kirana_025_mdh-deggi-mirch-100g",
    name: "MDH Deggi Mirch Powder (100g)",
    category: "Spices & Masala",
    price: 82.00,
    image_url: "https://apzabspkfpuszlduyoqv.supabase.co/storage/v1/object/public/menu-item-images/items/mdh-deggi-mirch-100g.jpg?v=kirana_25",
    is_veg: true
  },
  {
    id: "kirana_033_tata-salt-iodized-1kg",
    name: "Tata Salt Vacuum Evaporated Iodized Salt (1kg)",
    category: "Salt & Sugar",
    price: 28.00,
    image_url: "https://apzabspkfpuszlduyoqv.supabase.co/storage/v1/object/public/menu-item-images/items/tata-salt-iodized-1kg.jpg?v=kirana_33",
    is_veg: true
  },
  {
    id: "kirana_037_parle-g-glucose-biscuits-250g",
    name: "Parle-G Original Glucose Biscuits (250g)",
    category: "Biscuits & Cookies",
    price: 25.00,
    image_url: "https://apzabspkfpuszlduyoqv.supabase.co/storage/v1/object/public/menu-item-images/items/parle-g-glucose-biscuits-250g.jpg?v=kirana_37",
    is_veg: true
  },
  {
    id: "kirana_052_tata-tea-premium-500g",
    name: "Tata Tea Premium Leaf Tea (500g)",
    category: "Tea & Coffee",
    price: 240.00,
    image_url: "https://apzabspkfpuszlduyoqv.supabase.co/storage/v1/object/public/menu-item-images/items/tata-tea-premium-500g.jpg?v=kirana_52",
    is_veg: true
  },
  {
    id: "kirana_073_maggi-2-minute-masala-noodles-4pack",
    name: "Maggi 2-Minute Masala Noodles (Pack of 4)",
    category: "Instant Food",
    price: 56.00,
    image_url: "https://apzabspkfpuszlduyoqv.supabase.co/storage/v1/object/public/menu-item-images/items/maggi-2-minute-masala-noodles-4pack.jpg?v=kirana_73",
    is_veg: true
  },
  {
    id: "kirana_095_vim-dishwash-bar-lemon-300g",
    name: "Vim Dishwash Bar with Lemon (300g)",
    category: "Household Cleaning",
    price: 25.00,
    image_url: "https://apzabspkfpuszlduyoqv.supabase.co/storage/v1/object/public/menu-item-images/items/vim-dishwash-bar-lemon-300g.jpg?v=kirana_95",
    is_veg: true
  }
]

// Sample master clothing products for Cloth & Garments Shop
const CLOTHING_FALLBACK_CATALOG = [
  {
    id: "cloth_000001_men_s_pure_cotton_slim_fit_shi",
    name: "Men's Pure Cotton Slim Fit Shirt",
    category: "Men's Wear",
    price: 699.00,
    image_url: "https://apzabspkfpuszlduyoqv.supabase.co/storage/v1/object/public/menu-item-images/clothing_garments/men-s-pure-cotton-slim-fit-shirt.jpg?v=cloth_cloth_000001_men_s_pure_cotton_slim_fit_shi"
  },
  {
    id: "cloth_000003_men_s_regular_fit_denim_jeans",
    name: "Men's Regular Fit Denim Jeans",
    category: "Men's Wear",
    price: 999.00,
    image_url: "https://apzabspkfpuszlduyoqv.supabase.co/storage/v1/object/public/menu-item-images/clothing_garments/men-s-regular-fit-denim-jeans.jpg?v=cloth_cloth_000003_men_s_regular_fit_denim_jeans"
  },
  {
    id: "cloth_000005_men_s_solid_polo_t_shirt",
    name: "Men's Solid Polo T-Shirt",
    category: "Men's Wear",
    price: 499.00,
    image_url: "https://apzabspkfpuszlduyoqv.supabase.co/storage/v1/object/public/menu-item-images/clothing_garments/men-s-solid-polo-t-shirt.jpg?v=cloth_cloth_000005_men_s_solid_polo_t_shirt"
  },
  {
    id: "cloth_000007_men_s_formal_trousers__black_",
    name: "Men's Formal Trousers (Black)",
    category: "Men's Wear",
    price: 849.00,
    image_url: "https://apzabspkfpuszlduyoqv.supabase.co/storage/v1/object/public/menu-item-images/clothing_garments/men-s-formal-trousers-black.jpg?v=cloth_cloth_000007_men_s_formal_trousers__black_"
  },
  {
    id: "cloth_000009_women_s_printed_cotton_kurti",
    name: "Women's Printed Cotton Kurti",
    category: "Women's Wear",
    price: 599.00,
    image_url: "https://apzabspkfpuszlduyoqv.supabase.co/storage/v1/object/public/menu-item-images/clothing_garments/women-s-printed-cotton-kurti.jpg?v=cloth_cloth_000009_women_s_printed_cotton_kurti"
  },
  {
    id: "cloth_000010_women_s_anarkali_kurta_with_du",
    name: "Women's Anarkali Kurta with Dupatta Set",
    category: "Women's Wear",
    price: 1299.00,
    image_url: "https://apzabspkfpuszlduyoqv.supabase.co/storage/v1/object/public/menu-item-images/clothing_garments/women-s-anarkali-kurta-with-dupatta-set.jpg?v=cloth_cloth_000010_women_s_anarkali_kurta_with_du"
  },
  {
    id: "cloth_000011_traditional_kanjeevaram_silk_s",
    name: "Traditional Kanjeevaram Silk Saree",
    category: "Women's Wear",
    price: 1899.00,
    image_url: "https://apzabspkfpuszlduyoqv.supabase.co/storage/v1/object/public/menu-item-images/clothing_garments/traditional-kanjeevaram-silk-saree.jpg?v=cloth_cloth_000011_traditional_kanjeevaram_silk_s"
  },
  {
    id: "cloth_000012_women_s_high_waist_denim_jeans",
    name: "Women's High-Waist Denim Jeans",
    category: "Women's Wear",
    price: 899.00,
    image_url: "https://apzabspkfpuszlduyoqv.supabase.co/storage/v1/object/public/menu-item-images/clothing_garments/women-s-high-waist-denim-jeans.jpg?v=cloth_cloth_000012_women_s_high_waist_denim_jeans"
  },
  {
    id: "cloth_000018_girls_floral_party_frock_dress",
    name: "Girls Floral Party Frock Dress",
    category: "Kids Wear",
    price: 649.00,
    image_url: "https://apzabspkfpuszlduyoqv.supabase.co/storage/v1/object/public/menu-item-images/clothing_garments/girls-floral-party-frock-dress.jpg?v=cloth_cloth_000018_girls_floral_party_frock_dress"
  },
  {
    id: "cloth_000025_classic_blue_denim_jacket",
    name: "Classic Blue Denim Jacket",
    category: "Jackets & Winterwear",
    price: 1399.00,
    image_url: "https://apzabspkfpuszlduyoqv.supabase.co/storage/v1/object/public/menu-item-images/clothing_garments/classic-blue-denim-jacket.jpg?v=cloth_cloth_000025_classic_blue_denim_jacket"
  }
]

const getFallbackCatalog = (bType) => {
  const bt = (bType || "").toLowerCase()
  if (bt.includes("clothing") || bt.includes("garment")) return CLOTHING_FALLBACK_CATALOG
  return FALLBACK_CATALOG
}

// Predefined category filter icons map
const CATEGORY_ICON_MAP = {
  "tea & chai tapri": "☕",
  "coffee & cafe drinks": "☕",
  "south indian tiffin": "🫓",
  "street food & chaat": "🍲",
  "snacks & pakoras": "🧆",
  "sandwiches & rolls": "🥪",
  "juice corner": "🥤",
  "lassi & coolers": "🥛",
  "sweets & mithai": "🍬",
  "quick meals & dhaba": "🍛",
  "atta & flour": "🌾",
  "rice": "🍚",
  "dal & pulses": "🥣",
  "oil & ghee": "🛢️",
  "spices & masala": "🌶️",
  "biscuits & cookies": "🍪",
  "snacks": "🍿",
  "tea & coffee": "☕",
  "beverages": "🥤",
  "dairy": "🥛",
  "household cleaning": "🧼",
  "men's wear": "👔",
  "women's wear": "👗",
  "kids wear": "🧒",
  "jackets & winterwear": "🧥",
  "essentials & active": "🧦",
  "clothing & garments": "👗",
  "apparel": "👕"
}

function isVegItem(item) {
  if (item.is_veg !== undefined) return Boolean(item.is_veg)
  const name = String(item.name || "").toLowerCase()
  if (
    name.includes("chicken") ||
    name.includes("egg") ||
    name.includes("meat") ||
    name.includes("fish") ||
    name.includes("mutton") ||
    name.includes("non-veg")
  ) {
    return false
  }
  return true
}

export function AddYourItemsModal({ isOpen, onClose, user, shop, onContinue }) {
  const { t } = useTranslation()
  const { tDb, formatNum, lang } = useDbTranslation()
  const currentBType = (shop?.business_type || user?.shopCategory || "").toLowerCase()
  const isClothShop = currentBType.includes("clothing") || currentBType.includes("garment")
  const isFoodShop = currentBType.includes("hotel") || currentBType.includes("food") || currentBType.includes("cafe") || currentBType.includes("small_business")

  const [catalog, setCatalog] = useState(() => getFallbackCatalog(shop?.business_type || user?.shopCategory))
  const [loadingCatalog, setLoadingCatalog] = useState(false)
  const [search, setSearch] = useState("")
  const [selectedCategory, setSelectedCategory] = useState("all")
  const [selectedItems, setSelectedItems] = useState([])
  const [mobileTab, setMobileTab] = useState("catalog") // "catalog" | "selected"
  const [saving, setSaving] = useState(false)

  const { success: toastSuccess, error: toastError } = useToast()

  // Dynamically derive category chips from loaded catalog
  const categoryChips = useMemo(() => {
    const catSet = new Set()
    catalog.forEach((it) => {
      if (it.category) catSet.add(it.category)
    })
    const chips = [{ id: "all", label: "All", icon: "" }]
    Array.from(catSet).forEach((cat) => {
      const key = cat.toLowerCase()
      chips.push({
        id: key,
        label: cat,
        icon: CATEGORY_ICON_MAP[key] || (isClothShop ? "👗" : isFoodShop ? "🍽️" : "🛍️")
      })
    })
    return chips
  }, [catalog, isClothShop, isFoodShop])

  // Lock background scrolling when modal is active
  usePageScrollLock(isOpen)

  // Load master catalog from backend
  useEffect(() => {
    if (isOpen) {
      setLoadingCatalog(true)
      const bType = shop?.business_type || (user?.shopCategory === "Hotel or Food Restaurant" ? "hotel_food" : "")
      const endpoint = bType ? `/menu/catalog?business_type=${encodeURIComponent(bType)}` : "/menu/catalog"
      call(endpoint)
        .then((data) => {
          if (Array.isArray(data) && data.length > 0) {
            setCatalog(data)
          } else {
            setCatalog(getFallbackCatalog(bType))
          }
        })
        .catch((err) => {
          console.warn("Failed to fetch backend catalog, using fallback catalog:", err)
          setCatalog(getFallbackCatalog(bType))
        })
        .finally(() => {
          setLoadingCatalog(false)
        })
    }
  }, [isOpen, shop?.business_type])

  // Filter chips: the shop type's 4-5 product groups that have items in the catalog (see lib/productGroups)
  const groupChips = useMemo(() => productGroupChips(catalog, currentBType), [catalog, currentBType])

  const chipsContainerRef = useRef(null)
  const [canScrollChipsLeft, setCanScrollChipsLeft] = useState(false)
  const [canScrollChipsRight, setCanScrollChipsRight] = useState(false)

  const checkChipsScroll = () => {
    const el = chipsContainerRef.current
    if (!el) return
    const { scrollLeft, scrollWidth, clientWidth } = el
    setCanScrollChipsLeft(scrollLeft > 4)
    setCanScrollChipsRight(scrollLeft + clientWidth < scrollWidth - 6)
  }

  const scrollChips = (direction) => {
    const el = chipsContainerRef.current
    if (!el) return
    const distance = 160
    el.scrollBy({ left: direction === "left" ? -distance : distance, behavior: "smooth" })
    setTimeout(checkChipsScroll, 250)
  }

  useEffect(() => {
    checkChipsScroll()
    const handleResize = () => checkChipsScroll()
    window.addEventListener("resize", handleResize)
    return () => window.removeEventListener("resize", handleResize)
  }, [groupChips])

  useEffect(() => {
    const el = chipsContainerRef.current
    if (!el) return
    const activeBtn = el.querySelector(".cat-chip-btn.active")
    if (activeBtn) {
      activeBtn.scrollIntoView({ behavior: "smooth", inline: "center", block: "nearest" })
    }
    setTimeout(checkChipsScroll, 250)
  }, [selectedCategory])

  // Filter master catalog products based on search & category chip
  const filteredProducts = useMemo(() => {
    const cleanSearch = cleanVoiceQuery(search)

    return catalog.filter((item) => {
      const cat = String(item.category || "").toLowerCase()
      const matchesSearch = !cleanSearch || matchesItemFuzzy(item, cleanSearch, { tDb, lang })

      let matchesCat = true
      if (selectedCategory !== "all") {
        if (selectedCategory === "bestsellers") {
          // Highlight first 10 popular items
          matchesCat = true
        } else {
          matchesCat = productGroupOf(item, currentBType) === selectedCategory
        }
      }

      return matchesSearch && matchesCat
    })
  }, [catalog, search, selectedCategory, currentBType, tDb, lang])

  // Set of selected item IDs for instant lookup
  const [flyingItem, setFlyingItem] = useState(null) // added, still flying: joins the list when it lands
  const selectedIdsSet = useMemo(() => {
    const ids = new Set(selectedItems.map((it) => it.id))
    if (flyingItem) ids.add(flyingItem.id)
    return ids
  }, [selectedItems, flyingItem])

  // Set Price popup state for adding an item from master catalog
  const [settingPriceProduct, setSettingPriceProduct] = useState(null)
  const [sellingPriceInput, setSellingPriceInput] = useState("")
  const [priceModalError, setPriceModalError] = useState("")
  const [stockModalError, setStockModalError] = useState("")
  // kirana / grocery and cloth shops: pieces in hand when the item is added
  const isInventory = isInventoryShop(currentBType)
  // loose items (kg, litre, ...) are for those two shop types only, not cafe / hotel / restaurant
  const usesLoose = isInventory
  const [stockInput, setStockInput] = useState("")
  // low-stock alert level (stock shops) and whether the item's barcode is used for scanning (barcode shops),
  // the same choices the Menu page offers when an item is added
  const [lowAlertInput, setLowAlertInput] = useState("5")
  // loose item (sold by kg, litre, ...): "" = counted in pieces
  const [unitInput, setUnitInput] = useState("")
  // GST % on the product (when the shop has GST turned on in its profile)
  const usesGst = shopUsesGst(shop || getCachedData("/shop"))
  const [gstInput, setGstInput] = useState("0")
  const [showPriceGst, setShowPriceGst] = useState(false)
  const [showCustomGst, setShowCustomGst] = useState(false)
  const usesBarcode = shopUsesBarcode(currentBType)
  const [barcodeActive, setBarcodeActive] = useState(usesBarcode)

  // Inline price editing state for items in Selected Items list
  const [editingItemId, setEditingItemId] = useState(null)
  const [editingItemPrice, setEditingItemPrice] = useState("")
  const [editItemError, setEditItemError] = useState("")

  // Custom Item Creation Modal State
  const [isCustomModalOpen, setIsCustomModalOpen] = useState(false)
  const [customName, setCustomName] = useState("")
  const [customCat, setCustomCat] = useState("")
  const [customCatCustom, setCustomCatCustom] = useState("")
  const [customPrice, setCustomPrice] = useState("")
  const [customStock, setCustomStock] = useState("")
  const [customLowAlert, setCustomLowAlert] = useState("5")
  const [customUnit, setCustomUnit] = useState("")
  const [customGst, setCustomGst] = useState("0")
  const [customBarcode, setCustomBarcode] = useState("")
  const [customBarcodeActive, setCustomBarcodeActive] = useState(usesBarcode)
  const [customFormError, setCustomFormError] = useState("")
  const [barcodeModalItem, setBarcodeModalItem] = useState(null)

  const availableCategoryOptions = useMemo(() => {
    const list = []
    categoryChips.forEach((c) => {
      if (c.id !== "all" && c.label) list.push(c.label)
    })
    const defaults = isClothShop
      ? ["Men's Wear", "Women's Wear", "Kids Wear", "Ethnic Wear", "Accessories", "General"]
      : isFoodShop
        ? ["Beverages", "Snacks", "Main Course", "Breakfast", "Desserts", "Bakery", "Fast Food", "General"]
        : ["Atta & Flour", "Rice", "Dal & Pulses", "Oil & Ghee", "Spices & Masala", "Biscuits & Cookies", "Tea & Coffee", "Snacks", "General"]
    defaults.forEach((d) => {
      if (!list.includes(d)) list.push(d)
    })
    return list
  }, [categoryChips, isClothShop, isFoodShop])

  const handleOpenCustomModal = (initialName = "") => {
    const defaultCat = availableCategoryOptions[0] || (isClothShop ? "Men's Wear" : isFoodShop ? "Snacks" : "General")
    setCustomName(typeof initialName === "string" ? initialName.trim() : search.trim())
    setCustomCat(defaultCat)
    setCustomCatCustom("")
    setCustomPrice("")
    setCustomStock("")
    setCustomLowAlert("5")
    setCustomUnit("")
    setCustomGst("0")
    setCustomBarcode("")
    setCustomBarcodeActive(usesBarcode)
    setCustomFormError("")
    setIsCustomModalOpen(true)
  }

  const handleCloseCustomModal = () => {
    setIsCustomModalOpen(false)
    setCustomFormError("")
  }

  const handleSaveCustomItem = (e, options = {}) => {
    e?.preventDefault()
    const trimmedName = customName.trim()
    if (!trimmedName) {
      setCustomFormError(t("menu.enterItemName", "Please enter item name."))
      return
    }

    const numPrice = parseFloat(customPrice)
    if (customPrice === "" || isNaN(numPrice) || numPrice < 0) {
      setCustomFormError(t("menu.enterValidPrice", "Please enter a valid price."))
      return
    }

    let stockNum = 0
    let alertNum = 5
    if (isInventory) {
      if (customStock.trim() === "") {
        setCustomFormError(t("stock.errOpeningRequired", "Please enter opening stock."))
        return
      }
      stockNum = Number(customStock)
      if (!Number.isFinite(stockNum) || stockNum < 0) {
        setCustomFormError(t("stock.errOpening", "Opening stock must be 0 or more."))
        return
      }
      if (String(customLowAlert).trim() !== "") {
        alertNum = Number(customLowAlert)
        if (!Number.isFinite(alertNum) || alertNum < 0) {
          setCustomFormError(t("stock.errAlert", "Low-stock alert must be 0 or more."))
          return
        }
      }
    }

    const uniqueId = `custom_${Date.now()}_${Math.random().toString(36).substring(2, 6)}`
    const isOther = customCat === "__other__"
    const finalCat = isOther ? (customCatCustom.trim() || "General") : (customCat || "General").trim()

    // the barcode field is hidden for a loose item, so a code typed before switching is not kept
    let finalBarcode = customUnit ? "" : customBarcode.trim()
    if (options.printBarcode && !finalBarcode) {
      finalBarcode = `BC${Math.floor(1000000000 + Math.random() * 9000000000)}`
    }

    const finalGst = normalizeGstRate(customGst)
    if (finalGst > 0 && !usesGst) {
      const updatedShop = { ...(getCachedData("/shop") || {}), gst_enabled: 1 }
      setCachedData("/shop", updatedShop)
      window.dispatchEvent(new CustomEvent("slipzo_shop_updated", { detail: updatedShop }))
      call("/shop", { method: "PUT", body: JSON.stringify(updatedShop) }).catch(() => {})
    }

    const newProduct = {
      id: uniqueId,
      name: trimmedName,
      category: finalCat,
      own_category: isOther && !availableCategoryOptions.some((c) => c.toLowerCase() === finalCat.toLowerCase()),
      price: numPrice,
      customPrice: numPrice,
      user_price: numPrice,
      image_url: "",
      isCustom: true,
      barcode: finalBarcode || undefined,
      barcodeActive: usesBarcode ? customBarcodeActive : false,
      is_veg: true,
      unit: customUnit || "",
      gst_rate: finalGst,
      ...(isInventory ? {
        openingStock: stockNum,
        lowAlert: alertNum,
        track_stock: true,
        stock_qty: stockNum,
        low_stock_alert: alertNum
      } : {})
    }

    // Add to catalog at top so it is visible in Available Items too
    setCatalog((prev) => [newProduct, ...prev.filter((it) => it.id !== uniqueId)])

    // Add to selected items immediately
    setSelectedItems((prev) => [...prev.filter((it) => it.id !== uniqueId), newProduct])

    toastSuccess(t("addItems.customAdded", "Custom item \"{{name}}\" added to your selected items!", { name: trimmedName }))
    setIsCustomModalOpen(false)

    if (options.printBarcode && newProduct.barcode) {
      setBarcodeModalItem(newProduct)
    }
  }

  // "Fly to Selected Items" animation (see lib/flyThumb).
  // The item only joins the list (and gets its card) once it has landed, so no empty box appears before the drop.
  const flySourceRef = useRef(null)
  const [justAddedId, setJustAddedId] = useState(null)

  useEffect(() => {
    if (!flyingItem) return undefined
    const item = flyingItem
    const source = flySourceRef.current
    flySourceRef.current = null
    const reduceMotion = typeof window !== "undefined" && window.matchMedia?.("(prefers-reduced-motion: reduce)").matches
    let cancelFlight = null
    let startTimer = null
    let landed = false

    // the item joins Selected Items now
    const commit = () => {
      if (landed) return
      landed = true
      setSelectedItems((prev) => (prev.some((it) => it.id === item.id) ? prev : [...prev, item]))
      setFlyingItem((cur) => (cur && cur.id === item.id ? null : cur))
      setJustAddedId(item.id)
    }

    const run = () => {
      if (reduceMotion || !source || !source.isConnected) { commit(); return }

      // where it lands: just below the last selected item (where its card will appear),
      // the empty list, or on a phone the "Selected" tab
      const thumbSel = ".selected-item-thumb, .selected-item-thumb-fallback"
      const list = document.querySelector(".selected-items-scroll")
      const listRect = list?.getBoundingClientRect()
      const listVisible = Boolean(listRect && listRect.width > 0 && listRect.height > 0)
      let to = null
      if (listVisible) {
        const cards = [...list.querySelectorAll(".selected-item-card")]
        if (cards.length) {
          list.scrollTop = list.scrollHeight
          const last = cards[cards.length - 1]
          const lr = last.getBoundingClientRect()
          const lt = (last.querySelector(thumbSel) || last).getBoundingClientRect()
          const gap = parseFloat(getComputedStyle(list).rowGap) || 8
          const top = Math.min(lt.top + lr.height + gap, listRect.bottom - lt.height - 4)
          to = { left: lt.left, top, width: lt.width, height: lt.height }
        } else {
          to = { left: listRect.left + 14, top: listRect.top + 14, width: 46, height: 46 }
        }
      } else {
        const tab = document.querySelector(".mobile-tab-btn:last-of-type")
        const tr = tab?.getBoundingClientRect()
        if (tr && tr.width > 0) to = tr
      }
      const thumb = source.querySelector(".product-thumbnail, .product-thumbnail-fallback")
      const startEl = thumb && thumb.offsetParent !== null ? thumb
        : source.querySelector(".product-thumbnail-fallback, .product-thumbnail") || source
      if (!to) { commit(); return }

      cancelFlight = flyThumb({ startEl, to, onLand: commit })
    }

    // let the price popup close first so the row is in plain view when it lifts off
    startTimer = setTimeout(() => requestAnimationFrame(run), 140)
    return () => {
      clearTimeout(startTimer)
      cancelFlight?.()
      commit() // never lose an item, even if the popup closes mid-flight
    }
  }, [flyingItem])

  // once the card exists: bring it into view, let it pop in, and bump the count
  useEffect(() => {
    if (!justAddedId) return undefined
    let settle = null
    const frame = requestAnimationFrame(() => {
      const card = document.querySelector(`[data-selected-id="${CSS.escape(String(justAddedId))}"]`)
      if (card) {
        card.scrollIntoView({ block: "nearest" })
        card.classList.add("just-added")
        settle = setTimeout(() => card.classList.remove("just-added"), 700)
      }
      document.querySelector(".selected-count-title")?.animate?.(
        [{ transform: "scale(1)" }, { transform: "scale(1.12)" }, { transform: "scale(1)" }],
        { duration: 320, easing: "ease-out" }
      )
      setJustAddedId(null)
    })
    return () => { cancelAnimationFrame(frame); clearTimeout(settle) }
  }, [justAddedId])

  // Open small Set Price popup when clicking "+ Add"
  const handleOpenSetPrice = (product) => {
    if (selectedIdsSet.has(product.id)) return // Already added, prevent duplicate
    const rawVal = product.price !== undefined && product.price !== null ? product.price : (product.user_price !== undefined ? product.user_price : 0)
    const num = parseFloat(rawVal)
    const defaultPrice = !isNaN(num) && num >= 0 ? num : 0

    setSettingPriceProduct(product)
    setSellingPriceInput(String(defaultPrice))
    setStockInput("")
    setLowAlertInput("5")
    setUnitInput(usesLoose ? product.unit || "" : "")
    // a loose item has no GST unless the shop owner chooses a rate (the catalog's rate is not carried over)
    const initialGst = usesLoose && product.unit ? "0" : String(normalizeGstRate(product.gst_rate))
    setGstInput(initialGst)
    setShowPriceGst(usesGst || Number(initialGst) > 0)
    setBarcodeActive(usesBarcode)
    setPriceModalError("")
    setStockModalError("")
  }

  // Close small Set Price popup
  const handleCloseSetPrice = () => {
    setSettingPriceProduct(null)
    setSellingPriceInput("")
    setStockInput("")
    setPriceModalError("")
    setStockModalError("")
  }

  // Confirm price and add product to Selected Items
  const handleConfirmAddPrice = (e) => {
    e?.preventDefault()
    if (!settingPriceProduct) return

    let hasError = false
    const num = parseFloat(sellingPriceInput)
    if (sellingPriceInput === "" || isNaN(num) || num < 0) {
      setPriceModalError("Please enter a valid price.")
      hasError = true
    } else {
      setPriceModalError("")
    }

    let openingStock
    let lowAlert
    if (isInventory) {
      if (stockInput.trim() === "") {
        setStockModalError(t("stock.errOpeningRequired", "Please enter opening stock."))
        hasError = true
      } else {
        openingStock = Number(stockInput)
        if (!Number.isFinite(openingStock) || openingStock < 0) {
          setStockModalError(t("stock.errOpening", "Opening stock must be 0 or more."))
          hasError = true
        } else {
          setStockModalError("")
        }
      }
      // empty = the usual alert level (5)
      if (!hasError && String(lowAlertInput).trim() !== "") {
        lowAlert = Number(lowAlertInput)
        if (!Number.isFinite(lowAlert) || lowAlert < 0) {
          setStockModalError(t("stock.errAlert", "Low-stock alert must be 0 or more."))
          hasError = true
        }
      }
    }

    if (hasError) return

    // an item still in flight from a previous add lands straight away
    if (flyingItem) setSelectedItems((prev) => (prev.some((it) => it.id === flyingItem.id) ? prev : [...prev, flyingItem]))
    const finalGst = normalizeGstRate(gstInput)
    if (finalGst > 0 && !usesGst) {
      const updatedShop = { ...(getCachedData("/shop") || {}), gst_enabled: 1 }
      setCachedData("/shop", updatedShop)
      window.dispatchEvent(new CustomEvent("slipzo_shop_updated", { detail: updatedShop }))
      call("/shop", { method: "PUT", body: JSON.stringify(updatedShop) }).catch(() => {})
    }
    setFlyingItem({
      ...settingPriceProduct,
      customPrice: num,
      unit: unitInput || "",
      gst_rate: finalGst,
      openingStock,
      lowAlert,
      ...(usesBarcode ? { barcodeActive } : {})
    })

    handleCloseSetPrice()
  }

  // Start editing a selected item's price
  const handleStartEdit = (item) => {
    setEditingItemId(item.id)
    const curr = item.customPrice !== undefined && item.customPrice !== null ? item.customPrice : item.price
    setEditingItemPrice(String(curr || 0))
    setEditItemError("")
  }

  // Cancel editing
  const handleCancelEdit = () => {
    setEditingItemId(null)
    setEditingItemPrice("")
    setEditItemError("")
  }

  // Save edited price
  const handleSaveEdit = (itemId) => {
    const num = parseFloat(editingItemPrice)
    if (editingItemPrice === "" || isNaN(num) || num < 0) {
      setEditItemError("Please enter a valid price.")
      return
    }

    setSelectedItems((prev) =>
      prev.map((it) => (it.id === itemId ? { ...it, customPrice: num } : it))
    )
    handleCancelEdit()
  }

  // Remove product from selection
  const handleRemoveItem = (productId) => {
    setSelectedItems((prev) => prev.filter((it) => it.id !== productId))
    if (editingItemId === productId) {
      handleCancelEdit()
    }
  }

  // Clear all selected items
  const handleClearAll = () => {
    setSelectedItems([])
    handleCancelEdit()
  }

  // Save selected items and continue
  const handleContinue = async () => {
    if (saving) return
    setSaving(true)

    try {
      if (selectedItems.length > 0) {
        // Save each selected item to the user's personal menu
        const savePromises = selectedItems.map((item) => {
          const sellingPrice = parseFloat(item.customPrice !== undefined ? item.customPrice : item.price) || Number(item.price) || 0
          const isCustom = item.isCustom || String(item.id).startsWith("custom_")
          return call("/menu", {
            method: "POST",
            body: JSON.stringify({
              menu_item_id: (item.id.startsWith("catalog_") || isCustom) ? undefined : item.id,
              name: item.name,
              category: item.category || "General",
              price: sellingPrice,
              custom_price: sellingPrice,
              image_url: item.image_url || "",
              is_custom: isCustom,
              ...(item.barcode ? { barcode: item.barcode } : {}),
              ...(item.unit ? { unit: item.unit } : {}),
              ...(item.gst_rate ? { gst_rate: item.gst_rate } : {}),
              ...(isInventory ? { stock_qty: item.openingStock !== undefined ? item.openingStock : 0 } : {}),
              ...(isInventory && item.lowAlert !== undefined ? { low_stock_alert: item.lowAlert } : {}),
              ...(item.barcodeActive !== undefined ? { barcode_active: item.barcodeActive } : {})
            })
          }).catch((err) => {
            console.warn(`Could not sync item "${item.name}":`, err.message)
            return {
              id: isCustom ? item.id : `item_${Date.now()}_${Math.random().toString(36).substring(2, 6)}`,
              name: item.name,
              category: item.category,
              price: sellingPrice,
              custom_price: sellingPrice,
              image_url: item.image_url,
              is_custom: isCustom,
              barcode: item.barcode,
              barcode_active: item.barcodeActive,
              unit: item.unit || null,
              gst_rate: item.gst_rate || 0,
              ...(isInventory ? { stock_qty: item.openingStock || 0, low_stock_alert: item.lowAlert || 5, track_stock: true } : {}),
              created_at: new Date().toISOString()
            }
          })
        })

        const savedResults = await Promise.all(savePromises)
        const validResults = savedResults.filter(Boolean)

        // Merge saved items with local user menu storage
        if (user) {
          const currentLocal = getStoredMenuItems(user)
          const merged = [...validResults, ...currentLocal]
          saveStoredMenuItems(merged, user)
        }

        toastSuccess(t("addItems.added", "Added {{count}} item(s) to your menu!", { count: selectedItems.length }))
      }

      if (user?.id) {
        localStorage.setItem(`slipzo_items_setup_${user.id}`, "true")
      }

      if (onContinue) {
        await onContinue()
      }
      onClose?.()
    } catch (err) {
      console.error("Failed to complete items setup:", err)
      toastError(err.message || t("addItems.saveFailed", "Failed to save items."))
    } finally {
      setSaving(false)
    }
  }

  // Skip setup for now
  const handleSkip = async () => {
    if (saving) return
    setSaving(true)
    try {
      if (user?.id) {
        localStorage.setItem(`slipzo_items_setup_${user.id}`, "true")
      }
      if (onContinue) {
        await onContinue()
      }
      onClose?.()
    } catch (err) {
      console.error("Skip items setup error:", err)
    } finally {
      setSaving(false)
    }
  }

  // Rules of Hooks: early return placed right before JSX return
  if (!isOpen) return null

  return (
    <div
      className="add-menu-modal-backdrop fade-in"
      onClick={(e) => {
        if (e.target.classList.contains("add-menu-modal-backdrop")) {
          onClose?.()
        }
      }}
    >
      <div className="add-menu-modal-card scale-in" onClick={(e) => e.stopPropagation()}>
        {/* Header */}
        <div className="add-menu-header">
          <div className="add-menu-header-left">
            <div className="add-menu-icon-circle">
              {isClothShop ? (
                <Shirt size={22} color="#0284c7" strokeWidth={2.2} />
              ) : isFoodShop ? (
                <Utensils size={22} color="#0284c7" strokeWidth={2.2} />
              ) : (
                <ShoppingBag size={22} color="#0284c7" strokeWidth={2.2} />
              )}
            </div>
            <div>
              <h2 className="add-menu-title">{t("addItems.title", "Add Menu Items")}</h2>
              <p className="add-menu-subtitle">
                {t("addItems.intro", "Search and add items from your menu to get started. You can adjust the price before adding.")}
              </p>
            </div>
          </div>
          <button
            type="button"
            className="add-menu-close-btn"
            onClick={onClose}
            aria-label={t("addItems.close", "Close")}
          >
            <X size={20} />
          </button>
        </div>

        {/* Mobile Tab Switcher */}
        <div className="add-menu-mobile-tabs" role="tablist" aria-label={t("addItems.navAria", "Menu Items Navigation")}>
          <button
            type="button"
            role="tab"
            aria-selected={mobileTab === "catalog"}
            className={`mobile-tab-btn ${mobileTab === "catalog" ? "active" : ""}`}
            onClick={() => setMobileTab("catalog")}
          >
            {isClothShop ? <Shirt size={14} /> : isFoodShop ? <Utensils size={14} /> : <ShoppingBag size={14} />}
            <span>{t("menu.availableItems", "Available Items")} ({formatNum(filteredProducts.length)})</span>
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={mobileTab === "selected"}
            className={`mobile-tab-btn ${mobileTab === "selected" ? "active" : ""}`}
            onClick={() => setMobileTab("selected")}
          >
            <span>⭐ {t("menu.selectedItems", "Selected")} ({formatNum(selectedItems.length)})</span>
          </button>
        </div>

        {/* Modal Main Content (2 Columns on Desktop, Tabbed on Mobile) */}
        <div className="add-menu-body">
          {/* Left Column: Search, Category Filters, Available Products */}
          <div className={`add-menu-catalog-col ${mobileTab === "selected" ? "mobile-hidden" : ""}`}>
            {/* Search Bar */}
            <div className="add-menu-search-bar">
              <Search size={18} color="#0284c7" className="search-lead-icon" />
              <input
                type="text"
                placeholder={isClothShop ? t("addItems.searchCloth", "Search items (e.g. Shirt, Jeans, Saree, Kurti...)") : t("addItems.searchFood", "Search items (e.g. Tea, Coffee, Pizza, Burger...)")}
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                className="add-menu-search-input"
              />
              <div className="add-menu-mic-wrap">
                <VoiceInputButton
                  onSpeechResult={(text) => {
                    setSearch(cleanVoiceQuery(text))
                  }}
                  variant="icon-only"
                  size="sm"
                />
              </div>
            </div>

            {/* Product group filter chips */}
            {groupChips.length > 1 && (
              <div className="add-menu-chips-wrapper">
                {canScrollChipsLeft && (
                  <button
                    type="button"
                    className="chips-scroll-arrow left"
                    onClick={() => scrollChips("left")}
                    aria-label={t("common.previous", "Previous")}
                  >
                    <ChevronLeft size={16} />
                  </button>
                )}
                <div
                  ref={chipsContainerRef}
                  className="add-menu-category-chips"
                  role="tablist"
                  aria-label={t("productGroups.filter", "Filter products")}
                  onScroll={checkChipsScroll}
                  onWheel={(e) => {
                    if (Math.abs(e.deltaY) > Math.abs(e.deltaX)) {
                      e.currentTarget.scrollLeft += e.deltaY
                    }
                  }}
                >
                  <button
                    type="button"
                    role="tab"
                    aria-selected={selectedCategory === "all"}
                    className={`cat-chip-btn ${selectedCategory === "all" ? "active" : ""}`}
                    onClick={(e) => {
                      setSelectedCategory("all")
                      e.currentTarget.scrollIntoView({ behavior: "smooth", inline: "center", block: "nearest" })
                    }}
                  >
                    {t("productGroups.all", "All")}
                  </button>
                  {groupChips.map((g) => (
                    <button
                      key={g.id}
                      type="button"
                      role="tab"
                      aria-selected={selectedCategory === g.id}
                      className={`cat-chip-btn ${selectedCategory === g.id ? "active" : ""}`}
                      onClick={(e) => {
                        setSelectedCategory(g.id)
                        e.currentTarget.scrollIntoView({ behavior: "smooth", inline: "center", block: "nearest" })
                      }}
                    >
                      <span aria-hidden="true">{g.icon}</span> {productGroupLabel(t, currentBType, g)}
                    </button>
                  ))}
                </div>
                {canScrollChipsRight && (
                  <button
                    type="button"
                    className="chips-scroll-arrow right"
                    onClick={() => scrollChips("right")}
                    aria-label={t("common.next", "Next")}
                  >
                    <ChevronRight size={16} />
                  </button>
                )}
              </div>
            )}

            {/* Section Heading */}
            <div className="add-menu-section-head">
              <h4>{t("menu.availableItems", "Available Items")} ({formatNum(filteredProducts.length)})</h4>
              <button
                type="button"
                className="add-custom-item-trigger-btn"
                onClick={() => handleOpenCustomModal()}
              >
                <Plus size={14} /> {t("menu.addCustomItem", "Add Custom Item")}
              </button>
            </div>

            {/* Available Products List */}
            <div className="add-menu-products-list">
              {loadingCatalog ? (
                <div className="add-menu-catalog-loader">
                  <ButtonLoader text={t("menu.loadingItems", "Loading available items...")} />
                </div>
              ) : filteredProducts.length === 0 ? (
                <div className="add-menu-empty-catalog">
                  <p>{t("menu.noMatchingItems", "No products found matching")} "{search}"</p>
                  <button
                    type="button"
                    className="empty-add-custom-btn"
                    onClick={() => handleOpenCustomModal(search)}
                  >
                    <Plus size={14} /> {t("menu.addAsCustom", "Add \"{{name}}\" as Custom Item", { name: search.trim() || t("menu.customItem", "Custom Item") })}
                  </button>
                </div>
              ) : (
                filteredProducts.map((product) => {
                  const isAdded = selectedIdsSet.has(product.id)
                  const isVeg = isVegItem(product)

                  return (
                    <div
                      key={product.id}
                      className={`add-menu-product-row ${isAdded ? "item-selected" : ""}`}
                    >
                      <div className="product-row-left">
                        {product.image_url ? (
                          <img
                            src={product.image_url}
                            alt={product.name}
                            loading="lazy"
                            className="product-thumbnail"
                            onError={(e) => {
                              e.target.style.display = "none"
                              if (e.target.nextSibling) e.target.nextSibling.style.display = "flex"
                            }}
                          />
                        ) : null}
                        <div
                          className="product-thumbnail-fallback"
                          style={{
                            display: product.image_url ? "none" : "flex",
                            alignItems: "center",
                            justifyContent: "center",
                            width: "48px",
                            height: "48px",
                            borderRadius: "8px",
                            background: "#f0f8ff",
                            overflow: "hidden",
                            flexShrink: 0
                          }}
                        >
                          {/* no photo: a drawing that fits the item (perfume bottle, shoe, book, juice, dish...) */}
                          <img
                            src={defaultImageFor({ name: product.name, category: product.category, businessType: isClothShop ? "cloth" : (isFoodShop ? "food" : currentBType) })}
                            alt=""
                            style={{ width: "100%", height: "100%", objectFit: "cover" }}
                          />
                        </div>
                        <div className="product-info-box">
                          <div className="product-name-line">
                            {isFoodShop && (
                              <span className={`fssai-symbol ${isVeg ? "veg" : "non-veg"}`}>
                                {isVeg ? <span className="fssai-dot" /> : <span className="fssai-triangle" />}
                              </span>
                            )}
                            <span className="product-name" title={product.name}>
                              {tDb(product.name)}
                              {product.isCustom && <span className="custom-item-badge">{t("menu.customBadge", "Custom")}</span>}
                            </span>
                          </div>
                          <span className="product-category-text">{tDb(product.category || "General")}</span>
                        </div>
                      </div>

                      <div className="product-row-right">
                        <span className="product-price-tag">₹{formatNum(Number(product.price).toFixed(2))}</span>
                        <button
                          type="button"
                          className={`product-add-btn ${isAdded ? "added" : ""}`}
                          onClick={(e) => {
                            if (isAdded) return
                            flySourceRef.current = e.currentTarget.closest(".add-menu-product-row")
                            handleOpenSetPrice(product)
                          }}
                          disabled={isAdded}
                        >
                          {isAdded ? t("menu.added", "Added") : `+ ${t("menu.add", "Add")}`}
                        </button>
                      </div>
                    </div>
                  )
                })
              )}
            </div>

            {/* Mobile quick jump to selected banner if items selected */}
            {selectedItems.length > 0 && (
              <div className="mobile-view-selected-banner" onClick={() => setMobileTab("selected")}>
                <span>🛒 <b>{selectedItems.length} item{selectedItems.length > 1 ? "s" : ""}</b> selected</span>
                <span className="banner-action">{t("addItems.viewSelected", "View Selected →")}</span>
              </div>
            )}
          </div>

          {/* Right Column: Tip Card, Selected Items List */}
          <div className={`add-menu-selected-col ${mobileTab === "catalog" ? "mobile-hidden" : ""}`}>
            {/* Tip Card */}
            <div className="add-menu-tip-card">
              <div className="tip-header">
                <Lightbulb size={16} color="#0284c7" />
                <span className="tip-title">{t("addItems.tip", "Tip")}</span>
              </div>
              <p className="tip-content">
                {t("addItems.tipText", "Search for any item and click Add. You can set or change the price before adding.")}
              </p>
            </div>

            {/* Selected Items Header */}
            <div className="selected-items-head">
              <h4 className="selected-count-title">{t("addItems.selectedItems", "Selected Items")} ({selectedItems.length})</h4>
              {selectedItems.length > 0 && (
                <button
                  type="button"
                  className="clear-all-btn"
                  onClick={handleClearAll}
                >
                  {t("addItems.clearAll", "Clear All")}
                </button>
              )}
            </div>

            {/* Selected Items List */}
            <div className="selected-items-scroll">
              {selectedItems.length === 0 ? (
                <div className="selected-items-empty">
                  {isClothShop ? <Shirt size={28} color="#cbd5e1" /> : isFoodShop ? <Utensils size={28} color="#cbd5e1" /> : <ShoppingBag size={28} color="#cbd5e1" />}
                  <p>{t("addItems.none", "No items selected yet.")}</p>
                  <small>{t("addItems.noneHint", "Click \"+ Add\" on any product to customize price and add to your menu.")}</small>
                  <div style={{ display: "flex", gap: "8px", flexWrap: "wrap", justifyContent: "center", marginTop: "4px" }}>
                    <button
                      type="button"
                      className="mobile-browse-more-btn"
                      onClick={() => setMobileTab("catalog")}
                    >
                      + Browse Available Items
                    </button>
                    <button
                      type="button"
                      className="mobile-browse-more-btn"
                      onClick={() => handleOpenCustomModal()}
                      style={{ background: "#f0f9ff", color: "#0284c7", border: "1.5px dashed #38bdf8" }}
                    >
                      + {t("menu.addCustomItem", "Add Custom Item")}
                    </button>
                  </div>
                </div>
              ) : (
                selectedItems.map((item) => (
                  <div key={item.id} className="selected-item-card" data-selected-id={item.id}>
                    <div className="selected-item-main">
                      {item.image_url ? (
                        <img
                          src={item.image_url}
                          alt={item.name}
                          loading="lazy"
                          className="selected-item-thumb"
                          onError={(e) => {
                            e.target.style.display = "none"
                            if (e.target.nextSibling) e.target.nextSibling.style.display = "flex"
                          }}
                        />
                      ) : null}
                      <div
                        className="selected-item-thumb-fallback"
                        style={{
                          display: item.image_url ? "none" : "flex",
                          alignItems: "center",
                          justifyContent: "center",
                          width: "42px",
                          height: "42px",
                          borderRadius: "8px",
                          background: "#f1f5f9",
                          color: "#94a3b8",
                          flexShrink: 0
                        }}
                      >
                        {isClothShop ? <Shirt size={18} /> : isFoodShop ? <Utensils size={18} /> : <ShoppingBag size={18} />}
                      </div>
                      <div className="selected-item-info">
                        <span className="selected-name" title={item.name}>
                          {tDb(item.name)}
                          {item.isCustom && <span className="custom-item-badge">{t("menu.customBadge", "Custom")}</span>}
                        </span>
                        <span className="selected-cat">{tDb(item.category || "General")}</span>

                        {editingItemId === item.id ? (
                          <div className="selected-inline-edit-wrap">
                            <div className="selected-edit-input-row">
                              <span className="curr-symbol">₹</span>
                              <input
                                type="number"
                                min="0"
                                step="any"
                                autoFocus
                                value={editingItemPrice}
                                onChange={(e) => {
                                  setEditingItemPrice(e.target.value)
                                  if (editItemError) setEditItemError("")
                                }}
                                className="selected-price-edit-input"
                              />
                            </div>
                            {editItemError && (
                              <span className="selected-edit-error">{editItemError}</span>
                            )}
                            <div className="selected-inline-actions">
                              <button
                                type="button"
                                className="selected-cancel-btn"
                                onClick={handleCancelEdit}
                              >
                                {t("addItems.cancel", "Cancel")}
                              </button>
                              <button
                                type="button"
                                className="selected-save-btn"
                                onClick={() => handleSaveEdit(item.id)}
                              >
                                {t("addItems.save", "Save")}
                              </button>
                            </div>
                          </div>
                        ) : (
                          <span className="selected-readonly-price">
                            ₹{Number(item.customPrice !== undefined ? item.customPrice : item.price).toFixed(2)}
                            {item.unit && <span className="loose-per-unit">/ {unitLabel(item.unit)}</span>}
                            {usesGst && item.gst_rate > 0 && <span className="gst-incl">+ {item.gst_rate}% GST</span>}
                            {isInventory && item.openingStock !== undefined && (
                              <span className="selected-stock-note"> · {t("stock.countShort", "{{n}} in stock", { n: formatStockQty(item.openingStock, item.unit) })}</span>
                            )}
                          </span>
                        )}
                      </div>
                    </div>

                    {/* Actions (Edit and Delete) when not inline-editing */}
                    {editingItemId !== item.id && (
                      <div className="selected-item-actions">
                        {item.barcode && !isLooseItem(item) && (
                          <button
                            type="button"
                            className="selected-barcode-btn"
                            onClick={() => setBarcodeModalItem(item)}
                            title={t("menu.printBarcode", "Print Barcode Label")}
                            style={{
                              background: "#f0f9ff",
                              border: "1px solid #bae6fd",
                              color: "#0284c7",
                              borderRadius: "8px",
                              padding: "4px 8px",
                              display: "inline-flex",
                              alignItems: "center",
                              justifyContent: "center",
                              cursor: "pointer",
                              transition: "all 0.15s ease"
                            }}
                          >
                            <Printer size={13} />
                          </button>
                        )}
                        <button
                          type="button"
                          className="selected-edit-btn"
                          onClick={() => handleStartEdit(item)}
                          title={t("addItems.editPrice", "Edit price")}
                        >
                          <Edit2 size={13} />
                          <span>{t("addItems.edit", "Edit")}</span>
                        </button>
                        <button
                          type="button"
                          className="item-trash-btn"
                          onClick={() => handleRemoveItem(item.id)}
                          aria-label={t("addItems.removeItem", "Remove item")}
                          title={t("addItems.removeFromSel", "Remove from selection")}
                        >
                          <Trash2 size={15} color="#ef4444" />
                        </button>
                      </div>
                    )}
                  </div>
                ))
              )}
            </div>
          </div>
        </div>

        {/* Footer Actions */}
        <div className="add-menu-footer">
          <button
            type="button"
            className="add-menu-skip-btn"
            onClick={handleSkip}
            disabled={saving}
          >
            {t("common.skip", "Skip for now")}
          </button>
          <button
            type="button"
            className="add-menu-continue-btn"
            onClick={handleContinue}
            disabled={saving}
          >
            {saving ? (
              <ButtonLoader text={t("common.saving", "Saving Items...")} />
            ) : (
              <>
                <span>{t("common.continue", "Continue")}</span>
                <ArrowRight size={16} />
              </>
            )}
          </button>
        </div>

        {/* Small "Set Price" Modal */}
        {settingPriceProduct && (
          <div
            className="set-price-backdrop fade-in"
            onClick={handleCloseSetPrice}
          >
            <div
              className="set-price-modal scale-in"
              onClick={(e) => e.stopPropagation()}
            >
              {/* Header */}
              <div className="set-price-header">
                <h3 className="set-price-title">{t("menu.addToMyMenu", "Add to My Menu")}</h3>
                <button
                  type="button"
                  className="set-price-close-btn"
                  onClick={handleCloseSetPrice}
                  aria-label={t("addItems.close", "Close")}
                >
                  <X size={18} />
                </button>
              </div>

              {/* Body */}
              <div className="set-price-body">
                {/* Product Preview */}
                <div className="set-price-product-info">
                  {settingPriceProduct.image_url ? (
                    <img
                      src={settingPriceProduct.image_url}
                      alt={settingPriceProduct.name}
                      className="set-price-thumb"
                      onError={(e) => {
                        e.target.style.display = "none"
                        if (e.target.nextSibling) e.target.nextSibling.style.display = "flex"
                      }}
                    />
                  ) : null}
                  <div
                    className="set-price-thumb-fallback"
                    style={{
                      display: settingPriceProduct.image_url ? "none" : "flex",
                      alignItems: "center",
                      justifyContent: "center",
                      width: "56px",
                      height: "56px",
                      borderRadius: "10px",
                      background: "#f1f5f9",
                      color: "#94a3b8",
                      flexShrink: 0
                    }}
                  >
                    {isClothShop ? <Shirt size={24} /> : isFoodShop ? <Utensils size={24} /> : <ShoppingBag size={24} />}
                  </div>
                  <div className="set-price-details">
                    <span className="set-price-name">{tDb(settingPriceProduct.name)}</span>
                    <span className="set-price-cat">{tDb(settingPriceProduct.category || "General")}</span>
                  </div>
                </div>

                {/* Master Catalog Price (Read-only) */}
                <div className="set-price-master-box">
                  <span className="set-price-label">{t("menu.catalogBasePrice", "Master Price")}</span>
                  <span className="set-price-master-val">
                    ₹{formatNum(Number(settingPriceProduct.price || 0).toFixed(2))}
                  </span>
                </div>

                {/* User Personal Selling Price Input */}
                <div className="set-price-field-wrap">
                  <label className="set-price-label" htmlFor="user-selling-price-input">
                    {unitInput
                      ? t("loose.pricePer", "Your selling price per {{unit}}", { unit: unitLabel(unitInput) })
                      : t("menu.yourSellingPrice", "Your Selling Price")}
                  </label>
                  <div className={`set-price-input-container ${priceModalError ? "error" : ""}`}>
                    <span className="set-price-currency">₹</span>
                    <input
                      id="user-selling-price-input"
                      type="number"
                      inputMode="decimal"
                      min="0"
                      step="any"
                      autoFocus
                      value={sellingPriceInput}
                      onChange={(e) => {
                        setSellingPriceInput(e.target.value)
                        if (priceModalError) setPriceModalError("")
                      }}
                      placeholder={t("menu.enterSellingPrice", "Enter selling price")}
                      className="set-price-input"
                    />
                  </div>
                  {priceModalError && (
                    <span className="set-price-error-msg">{priceModalError}</span>
                  )}
                </div>

                {/* GST on this product: selling price + GST = total price */}
                <div className="set-price-field-wrap">
                  {usesGst ? (
                    <GstPicker rate={gstInput} onChange={setGstInput} price={sellingPriceInput} unitLabel={unitLabel(unitInput)} />
                  ) : (
                    <div className="amm-gst-toggle-card">
                      <div className="amm-gst-toggle-header" onClick={() => {
                        const next = !showPriceGst
                        setShowPriceGst(next)
                        if (!next) setGstInput("0")
                        else if (gstInput === "0") setGstInput("18")
                      }}>
                        <div className="amm-gst-toggle-left">
                          <div className="amm-gst-icon-box">
                            <Percent size={15} />
                          </div>
                          <div>
                            <div className="amm-gst-toggle-title">{t("gst.addGstTitle", "Add GST (%) to this product")}</div>
                            <div className="amm-gst-toggle-sub">
                              {showPriceGst && Number(gstInput) > 0
                                ? t("gst.gstRateApplied", "{{rate}}% GST applied", { rate: gstInput })
                                : t("gst.addGstSub", "Optional tax percentage on selling price")}
                            </div>
                          </div>
                        </div>
                        <label className="sp-switch" style={{ position: "relative", display: "inline-block", width: "40px", height: "22px", flexShrink: 0 }} onClick={(e) => e.stopPropagation()}>
                          <input
                            type="checkbox"
                            checked={showPriceGst}
                            onChange={(e) => {
                              const checked = e.target.checked
                              setShowPriceGst(checked)
                              if (!checked) setGstInput("0")
                              else if (gstInput === "0") setGstInput("18")
                            }}
                            style={{ opacity: 0, width: 0, height: 0 }}
                          />
                          <span className={`sp-slider ${showPriceGst ? "active" : ""}`} style={{
                            position: "absolute",
                            cursor: "pointer",
                            inset: 0,
                            backgroundColor: showPriceGst ? "#0284c7" : "#cbd5e1",
                            borderRadius: "22px",
                            transition: "0.25s"
                          }}>
                            <span style={{
                              position: "absolute",
                              content: '""',
                              height: "16px",
                              width: "16px",
                              left: showPriceGst ? "21px" : "3px",
                              bottom: "3px",
                              backgroundColor: "white",
                              borderRadius: "50%",
                              transition: "0.25s",
                              boxShadow: "0 1px 3px rgba(0,0,0,0.2)"
                            }} />
                          </span>
                        </label>
                      </div>
                      {showPriceGst && (
                        <div style={{ marginTop: "0.75rem", animation: "fadeIn 0.2s ease" }}>
                          <GstPicker rate={gstInput} onChange={setGstInput} price={sellingPriceInput} unitLabel={unitLabel(unitInput)} />
                        </div>
                      )}
                    </div>
                  )}
                </div>

                {/* Loose item: sold by kg, litre, ... instead of pieces */}
                {usesLoose && (
                <div className="set-price-field-wrap">
                  <LooseUnitPicker unit={unitInput} onChange={(u) => { if (u && !unitInput) setGstInput("0"); setUnitInput(u) }} />
                </div>
                )}

                {isInventory && (
                  <div className="set-price-field-wrap">
                    <div className="set-price-stock-row">
                      <div className="set-price-stock-col">
                        <label className="set-price-label" htmlFor="user-opening-stock-input">
                          {t("stock.openingRequired", "Opening stock *")}
                        </label>
                        <div className={`set-price-input-container ${stockModalError ? "error" : ""}`}>
                          <StockQtyInput
                            unit={unitInput}
                            id="user-opening-stock-input"
                            required
                            value={stockInput}
                            onChange={(v) => {
                              setStockInput(v)
                              if (stockModalError) setStockModalError("")
                            }}
                            onKeyDown={(e) => { if (e.key === "Enter") handleConfirmAddPrice(e) }}
                            placeholder={unitInput
                              ? "100"
                              : t("stock.openingPlaceholder", "Pieces you have")}
                            className="set-price-input set-price-stock-input"
                          />
                        </div>
                      </div>
                      <div className="set-price-stock-col">
                        <label className="set-price-label" htmlFor="user-low-alert-input">
                          {t("stock.alertLabel", "Low-stock alert at")}
                        </label>
                        <div className="set-price-input-container">
                          <StockQtyInput
                            unit={unitInput}
                            id="user-low-alert-input"
                            value={lowAlertInput}
                            onChange={(v) => {
                              setLowAlertInput(v)
                              if (stockModalError) setStockModalError("")
                            }}
                            onKeyDown={(e) => { if (e.key === "Enter") handleConfirmAddPrice(e) }}
                            placeholder="5"
                            className="set-price-input set-price-stock-input"
                          />
                        </div>
                      </div>
                    </div>
                    <span className="set-price-hint">{t("addItems.lowAlertHint", "You are warned when stock falls to this number.")}</span>
                    {stockModalError && (
                      <span className="set-price-error-msg">{stockModalError}</span>
                    )}
                  </div>
                )}

                {usesBarcode && !unitInput && (
                  <div className="set-price-field-wrap">
                    <span className="set-price-label">{t("menu.barcodeStatus", "Barcode Status")}</span>
                    <div className="set-price-barcode-toggle" role="radiogroup" aria-label={t("menu.barcodeStatus", "Barcode Status")}>
                      <button
                        type="button"
                        role="radio"
                        aria-checked={barcodeActive}
                        className={`set-price-bc-btn on ${barcodeActive ? "selected" : ""}`}
                        onClick={() => setBarcodeActive(true)}
                      >
                        <Check size={14} /> {t("menu.barcodeActive", "Active (Scan Ready)")}
                      </button>
                      <button
                        type="button"
                        role="radio"
                        aria-checked={!barcodeActive}
                        className={`set-price-bc-btn off ${!barcodeActive ? "selected" : ""}`}
                        onClick={() => setBarcodeActive(false)}
                      >
                        <X size={14} /> {t("menu.barcodeDeactive", "Deactive (Manual Only)")}
                      </button>
                    </div>
                    {settingPriceProduct.barcode && barcodeActive && (
                      <span className="set-price-barcode-code">
                        <BarcodeIcon size={13} /> {t("menu.masterBarcode", "Master Barcode:")} <code>{settingPriceProduct.barcode}</code>
                      </span>
                    )}
                  </div>
                )}
              </div>

              {/* Actions */}
              <div className="set-price-footer">
                <button
                  type="button"
                  className="set-price-cancel-btn"
                  onClick={handleCloseSetPrice}
                >
                  {t("common.cancel", "Cancel")}
                </button>
                <button
                  type="button"
                  className="set-price-confirm-btn"
                  onClick={handleConfirmAddPrice}
                >
                  {t("menu.addToMenu", "Add to Menu")}
                </button>
              </div>
            </div>
          </div>
        )}

        {/* Custom Item Creation Modal */}
        {isCustomModalOpen && (
          <div
            className="set-price-backdrop fade-in"
            onClick={(e) => {
              if (e.target.classList.contains("set-price-backdrop")) {
                handleCloseCustomModal()
              }
            }}
          >
            <form
              onSubmit={handleSaveCustomItem}
              className="set-price-modal zoom-in custom-item-modal"
              role="dialog"
              aria-modal="true"
              onClick={(e) => e.stopPropagation()}
            >
              <div className="set-price-header">
                <div style={{ display: "flex", alignItems: "center", gap: "8px" }}>
                  <div className="add-menu-icon-circle" style={{ width: "34px", height: "34px" }}>
                    <Plus size={18} color="#0284c7" strokeWidth={2.5} />
                  </div>
                  <h3 className="set-price-title">{t("menu.addCustomItem", "Add Custom Item")}</h3>
                </div>
                <button
                  type="button"
                  className="set-price-close-btn"
                  onClick={handleCloseCustomModal}
                  aria-label={t("addItems.close", "Close")}
                >
                  <X size={18} />
                </button>
              </div>

              <div className="custom-item-scroll-body">
                {/* Item Name */}
                <div className="custom-field-group">
                  <label className="set-price-label" htmlFor="custom-item-name-input">
                    {t("menu.itemName", "Item Name")} *
                  </label>
                  <input
                    id="custom-item-name-input"
                    type="text"
                    autoFocus
                    required
                    value={customName}
                    onChange={(e) => {
                      setCustomName(e.target.value)
                      if (customFormError) setCustomFormError("")
                    }}
                    placeholder={isClothShop ? "e.g. Cotton Kurta, Silk Saree..." : isFoodShop ? "e.g. Masala Chai, Veg Thali..." : "e.g. Basmati Rice 1kg, Detergent..."}
                    className="custom-input-field"
                  />
                </div>

                {/* Category Selection */}
                <div className="custom-field-group">
                  <label className="set-price-label" htmlFor="custom-item-cat-select">
                    {t("menu.category", "Category")}
                  </label>
                  <select
                    id="custom-item-cat-select"
                    value={customCat}
                    onChange={(e) => setCustomCat(e.target.value)}
                    className="custom-select-field"
                  >
                    {availableCategoryOptions.map((opt) => (
                      <option key={opt} value={opt}>
                        {opt}
                      </option>
                    ))}
                    <option value="__other__">{t("menu.otherCategory", "+ Add New / Other Category...")}</option>
                  </select>
                  {customCat === "__other__" && (
                    <div style={{ marginTop: "6px" }}>
                      <input
                        type="text"
                        required
                        value={customCatCustom}
                        onChange={(e) => setCustomCatCustom(e.target.value)}
                        placeholder={t("menu.enterCustomCategory", "Enter category name")}
                        className="custom-input-field"
                      />
                    </div>
                  )}
                </div>

                {/* Selling Price */}
                <div className="custom-field-group">
                  <label className="set-price-label" htmlFor="custom-item-price-input">
                    {customUnit
                      ? t("loose.pricePerReq", "Your selling price per {{unit}} (₹) *", { unit: unitLabel(customUnit) })
                      : t("menu.yourSellingPrice", "Your Selling Price (₹) *")}
                  </label>
                  <div className="custom-price-wrapper">
                    <span className="custom-price-currency">₹</span>
                    <input
                      id="custom-item-price-input"
                      type="number"
                      inputMode="decimal"
                      min="0"
                      step="any"
                      required
                      value={customPrice}
                      onChange={(e) => {
                        setCustomPrice(e.target.value)
                        if (customFormError) setCustomFormError("")
                      }}
                      placeholder="0.00"
                    />
                  </div>
                </div>

                {/* GST on this product: selling price + GST = total price */}
                <div className="custom-field-group">
                  {usesGst ? (
                    <GstPicker rate={customGst} onChange={setCustomGst} price={customPrice} unitLabel={unitLabel(customUnit)} />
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
                          <GstPicker rate={customGst} onChange={setCustomGst} price={customPrice} unitLabel={unitLabel(customUnit)} />
                        </div>
                      )}
                    </div>
                  )}
                </div>

                {/* Loose item: sold by kg, litre, ... instead of pieces */}
                {usesLoose && (
                <div className="custom-field-group">
                  <LooseUnitPicker unit={customUnit} onChange={(u) => { if (u && !customUnit) setCustomGst("0"); setCustomUnit(u) }} />
                </div>
                )}

                {/* Stock Tracking (for inventory shops) */}
                {isInventory && (
                  <div className="custom-field-group">
                    <div className="custom-stock-grid">
                      <div>
                        <label className="set-price-label" htmlFor="custom-opening-stock-input">
                          {t("stock.openingRequired", "Opening stock *")}
                        </label>
                        <StockQtyInput
                          unit={customUnit}
                          id="custom-opening-stock-input"
                          required
                          value={customStock}
                          onChange={(v) => {
                            setCustomStock(v)
                            if (customFormError) setCustomFormError("")
                          }}
                          placeholder={customUnit
                            ? "100"
                            : t("stock.openingPlaceholder", "Pieces you have")}
                          className="custom-input-field"
                        />
                      </div>
                      <div>
                        <label className="set-price-label" htmlFor="custom-low-alert-input">
                          {t("stock.alertLabel", "Low-stock alert at")}
                        </label>
                        <StockQtyInput
                          unit={customUnit}
                          id="custom-low-alert-input"
                          value={customLowAlert}
                          onChange={(v) => setCustomLowAlert(v)}
                          placeholder="5"
                          className="custom-input-field"
                        />
                      </div>
                    </div>
                    <span className="set-price-hint" style={{ marginTop: "4px", display: "block" }}>
                      {t("addItems.lowAlertHint", "You are warned when stock falls to this number.")}
                    </span>
                  </div>
                )}

                {/* Barcode (for barcode shops; a loose item has none) */}
                {usesBarcode && !customUnit && (
                  <div className="custom-field-group">
                    <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: "4px", gap: "8px", flexWrap: "wrap" }}>
                      <label className="set-price-label" htmlFor="custom-barcode-input" style={{ margin: 0 }}>
                        {t("menu.barcodeOptional", "Barcode (Optional)")}
                      </label>
                      <div style={{ display: "flex", alignItems: "center", gap: "8px" }}>
                        {customBarcode.trim() && (
                          <button
                            type="button"
                            onClick={() => {
                              setBarcodeModalItem({
                                name: customName.trim() || t("menu.customItem", "Custom Item"),
                                price: parseFloat(customPrice) || 0,
                                barcode: customBarcode.trim()
                              })
                            }}
                            style={{
                              background: "#f0f9ff",
                              border: "1px solid #bae6fd",
                              color: "#0284c7",
                              fontSize: "0.74rem",
                              fontWeight: 700,
                              cursor: "pointer",
                              padding: "2px 8px",
                              borderRadius: "6px",
                              display: "inline-flex",
                              alignItems: "center",
                              gap: "4px"
                            }}
                            title={t("menu.printBarcode", "Print Barcode Label")}
                          >
                            <Printer size={12} /> {t("menu.printBarcode", "Print Barcode")}
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => setCustomBarcode(`BC${Math.floor(1000000000 + Math.random() * 9000000000)}`)}
                          style={{
                            background: "transparent",
                            border: "none",
                            color: "#0284c7",
                            fontSize: "0.75rem",
                            fontWeight: 700,
                            cursor: "pointer",
                            padding: 0
                          }}
                        >
                          + {t("menu.generateBarcode", "Generate Random")}
                        </button>
                      </div>
                    </div>
                    <input
                      id="custom-barcode-input"
                      type="text"
                      value={customBarcode}
                      onChange={(e) => setCustomBarcode(e.target.value)}
                      placeholder="e.g. 8901030912345"
                      className="custom-input-field"
                    />
                  </div>
                )}

                {customFormError && (
                  <span className="set-price-error-msg">{customFormError}</span>
                )}
              </div>

              <div className="set-price-footer" style={{ display: "flex", gap: "8px", alignItems: "center", justifyContent: "flex-end" }}>
                <button
                  type="button"
                  className="set-price-cancel-btn"
                  onClick={handleCloseCustomModal}
                >
                  {t("common.cancel", "Cancel")}
                </button>
                {usesBarcode && !customUnit && (
                  <button
                    type="button"
                    onClick={(e) => handleSaveCustomItem(e, { printBarcode: true })}
                    className="set-price-print-btn"
                    title={t("menu.addAndPrint", "Add and print barcode label")}
                    style={{
                      display: "inline-flex",
                      alignItems: "center",
                      justifyContent: "center",
                      gap: "6px",
                      padding: "0 12px",
                      height: "38px",
                      borderRadius: "10px",
                      border: "1.5px solid #bae6fd",
                      background: "#f0f9ff",
                      color: "#0284c7",
                      fontWeight: "700",
                      fontSize: "0.82rem",
                      cursor: "pointer",
                      whiteSpace: "nowrap"
                    }}
                  >
                    <Printer size={14} style={{ flexShrink: 0 }} />
                    <span>{t("menu.addAndPrint", "Add & Print Barcode")}</span>
                  </button>
                )}
                <button
                  type="submit"
                  className="set-price-confirm-btn"
                >
                  <Plus size={16} style={{ flexShrink: 0 }} />
                  <span>{t("menu.addCustomItem", "Add Custom Item")}</span>
                </button>
              </div>
            </form>
          </div>
        )}

        {/* Modal Scoped Styles matching reference UI */}
        <style>{`
          .set-price-stock-input { padding-left: 0.85rem !important; }
          .set-price-stock-row { display: grid; grid-template-columns: 1fr 1fr; gap: 10px; }
          .set-price-stock-col { display: flex; flex-direction: column; gap: 6px; min-width: 0; }
          .set-price-hint { font-size: 0.74rem; color: #64748b; }
          .set-price-barcode-toggle { display: grid; grid-template-columns: 1fr 1fr; gap: 8px; }
          .set-price-bc-btn {
            display: inline-flex; align-items: center; justify-content: center; gap: 5px;
            min-height: 40px !important; padding: 0.45rem 0.5rem; border-radius: 10px;
            border: 1px solid #cbd5e1; background: #ffffff; color: #64748b;
            font: inherit; font-size: 0.78rem; font-weight: 700; cursor: pointer; text-align: center; line-height: 1.2;
          }
          .set-price-bc-btn.on.selected { border: 2px solid #16a34a; background: #f0fdf4; color: #15803d; }
          .set-price-bc-btn.off.selected { border: 2px solid #dc2626; background: #fef2f2; color: #b91c1c; }
          .set-price-barcode-code { display: inline-flex; align-items: center; gap: 5px; font-size: 0.76rem; color: #64748b; }
          .set-price-barcode-code code { font-weight: 700; color: #0f172a; background: #f1f5f9; padding: 1px 6px; border-radius: 5px; }
          /* with the extra fields the popup can be taller than a short screen: the middle part scrolls */
          .set-price-modal {
            max-height: min(480px, calc(100dvh - 100px)) !important;
            height: auto !important;
          }
          .set-price-modal .set-price-body {
            flex: 1 1 auto !important;
            min-height: 0 !important;
            overflow-y: auto !important;
            overscroll-behavior: contain !important;
            -webkit-overflow-scrolling: touch !important;
          }
          .selected-stock-note { font-size: 0.78em; font-weight: 600; color: #15803d; }
          .add-menu-modal-backdrop {
            position: fixed;
            top: 0;
            left: 0;
            right: 0;
            bottom: 0;
            background: rgba(15, 23, 42, 0.65);
            backdrop-filter: blur(6px);
            z-index: 1200;
            display: flex;
            align-items: center;
            justify-content: center;
            padding: 1.25rem;
            box-sizing: border-box;
          }

          .add-menu-modal-card {
            background: #ffffff;
            border-radius: 20px;
            width: 96%;
            max-width: 1040px;
            max-height: 90vh;
            display: flex;
            flex-direction: column;
            box-shadow: 0 25px 60px -15px rgba(0, 0, 0, 0.28);
            border: 1px solid #bae6fd;
            overflow: hidden;
            box-sizing: border-box;
          }

          /* Header */
          .add-menu-header {
            padding: 1.5rem 1.75rem 1rem;
            display: flex;
            align-items: flex-start;
            justify-content: space-between;
            gap: 1rem;
            background: #ffffff;
            flex-shrink: 0;
          }

          .add-menu-header-left {
            display: flex;
            align-items: flex-start;
            gap: 1rem;
          }

          .add-menu-icon-circle {
            width: 44px;
            height: 44px;
            border-radius: 50%;
            background: #e0f2fe;
            display: flex;
            align-items: center;
            justify-content: center;
            color: #0284c7;
            flex-shrink: 0;
          }

          .add-menu-title {
            font-size: 1.35rem;
            font-weight: 800;
            color: #0C1F41;
            margin: 0;
            line-height: 1.2;
            letter-spacing: -0.02em;
          }

          .add-menu-subtitle {
            font-size: 0.84rem;
            color: #74788A;
            margin: 4px 0 0;
            line-height: 1.4;
          }

          .add-menu-close-btn {
            background: transparent;
            border: none;
            color: #74788A;
            cursor: pointer;
            padding: 6px;
            border-radius: 50%;
            display: flex;
            align-items: center;
            justify-content: center;
            transition: all 0.15s ease;
          }

          .add-menu-close-btn:hover {
            color: #0C1F41;
            background: #f0f9ff;
          }

          /* Main Body (2 Columns) */
          .add-menu-body {
            flex: 1 1 auto;
            min-height: 0;
            overflow: hidden;
            padding: 4px 1.75rem 0.5rem;
            display: grid;
            grid-template-columns: minmax(0, 1fr) minmax(330px, 360px);
            grid-template-rows: minmax(0, 1fr);
            gap: 1.5rem;
            box-sizing: border-box;
          }

          /* Left Column */
          .add-menu-catalog-col {
            display: flex;
            flex-direction: column;
            min-width: 0;
            min-height: 0;
          }

          /* Search Bar */
          .add-menu-search-bar {
            position: relative;
            flex-shrink: 0;
            display: flex;
            align-items: center;
            border: 1.5px solid #cbd5e1;
            border-radius: 14px;
            background: #ffffff;
            padding: 0 8px 0 14px;
            height: 48px;
            gap: 10px;
            transition: border-color 0.15s ease, box-shadow 0.15s ease;
          }

          .add-menu-search-bar:focus-within {
            border-color: #0284c7;
            box-shadow: 0 0 0 4px rgba(2, 132, 199, 0.14);
          }

          .search-lead-icon {
            flex-shrink: 0;
          }

          /* the app has a global text-input focus style (!important) that would draw a second box inside the bar */
          .add-menu-search-bar input.add-menu-search-input,
          .add-menu-search-bar input.add-menu-search-input:focus {
            flex: 1;
            min-width: 0;
            height: 100%;
            margin: 0 !important;
            padding: 0 !important;
            border: none !important;
            border-radius: 0 !important;
            outline: none !important;
            box-shadow: none !important;
            background: transparent !important;
            font-size: 0.95rem;
            font-weight: 500;
            color: #0C1F41;
          }

          .add-menu-search-input::placeholder {
            color: #94a3b8;
            font-weight: 400;
          }

          .add-menu-mic-wrap {
            display: flex;
            align-items: center;
            justify-content: center;
          }

          /* Category Chips Wrapper & Row */
          .add-menu-chips-wrapper {
            position: relative;
            display: flex;
            align-items: center;
            width: 100%;
            min-width: 0;
            margin: 0.75rem 0 0.9rem;
            flex-shrink: 0;
          }

          .add-menu-category-chips {
            flex: 1 1 auto;
            min-width: 0;
            display: flex;
            align-items: center;
            gap: 8px;
            overflow-x: auto;
            overflow-y: hidden;
            padding: 4px 18px 6px 2px;
            margin: 0;
            scrollbar-width: none;
            -webkit-overflow-scrolling: touch;
            overscroll-behavior-x: contain;
            scroll-behavior: smooth;
          }

          .add-menu-category-chips::-webkit-scrollbar {
            display: none;
          }

          .add-menu-category-chips::after {
            content: '';
            flex: 0 0 16px;
            width: 16px;
            height: 1px;
          }

          .chips-scroll-arrow {
            position: absolute;
            top: 50%;
            transform: translateY(-50%);
            z-index: 5;
            width: 28px;
            height: 28px;
            border-radius: 50%;
            border: 1px solid #bae6fd;
            background: #ffffff;
            color: #0284c7;
            display: flex;
            align-items: center;
            justify-content: center;
            cursor: pointer;
            box-shadow: 0 2px 8px rgba(0, 0, 0, 0.12);
            transition: all 0.15s ease;
            padding: 0;
          }

          .chips-scroll-arrow:hover {
            background: #f0f9ff;
            border-color: #0284c7;
            color: #0369a1;
            transform: translateY(-50%) scale(1.08);
          }

          .chips-scroll-arrow.left {
            left: -4px;
            box-shadow: 4px 0 12px 6px rgba(255, 255, 255, 0.95), 0 2px 6px rgba(0, 0, 0, 0.1);
          }

          .chips-scroll-arrow.right {
            right: -4px;
            box-shadow: -4px 0 12px 6px rgba(255, 255, 255, 0.95), 0 2px 6px rgba(0, 0, 0, 0.1);
          }

          /* chips keep their full width; the row scrolls sideways instead of squeezing them */
          .cat-chip-btn {
            flex: 0 0 auto;
            background: #ffffff;
            border: 1px solid #bae6fd;
            color: #0C1F41;
            font-weight: 500;
            border-radius: 999px;
            padding: 6px 13px;
            font-size: 0.8rem;
            cursor: pointer;
            white-space: nowrap;
            display: inline-flex;
            align-items: center;
            gap: 6px;
            transition: all 0.15s ease;
            user-select: none;
          }

          .cat-chip-btn:hover {
            border-color: #D9DDE4;
            background: #f0f9ff;
          }

          .cat-chip-btn.active {
            background: #0080ff;
            color: #ffffff;
            font-weight: 600;
            border-color: #0080ff;
            box-shadow: 0 2px 6px rgba(0, 128, 255, 0.25);
          }

          /* Section Header */
          .add-menu-section-head {
            flex-shrink: 0;
            margin: 0.65rem 0 0.75rem;
            display: flex;
            align-items: center;
            justify-content: space-between;
            gap: 8px;
          }

          .add-menu-section-head h4 {
            font-size: 0.92rem;
            font-weight: 800;
            color: #0C1F41;
            margin: 0;
            letter-spacing: -0.01em;
          }

          .add-custom-item-trigger-btn {
            display: inline-flex;
            align-items: center;
            gap: 6px;
            background: #f0f9ff;
            color: #0284c7;
            border: 1.5px dashed #38bdf8;
            padding: 5px 12px;
            border-radius: 9999px;
            font-size: 0.8rem;
            font-weight: 700;
            cursor: pointer;
            transition: all 0.18s ease;
            white-space: nowrap;
          }

          .add-custom-item-trigger-btn:hover {
            background: #0284c7;
            color: #ffffff;
            border-color: #0284c7;
            transform: translateY(-1px);
            box-shadow: 0 4px 10px rgba(2, 132, 199, 0.2);
          }

          .add-custom-item-trigger-btn:active {
            transform: translateY(0);
          }

          .empty-add-custom-btn {
            margin-top: 10px;
            display: inline-flex;
            align-items: center;
            gap: 6px;
            background: #0284c7;
            color: #ffffff;
            border: none;
            padding: 8px 16px;
            border-radius: 10px;
            font-size: 0.84rem;
            font-weight: 700;
            cursor: pointer;
            transition: all 0.18s ease;
          }

          .empty-add-custom-btn:hover {
            background: #0369a1;
            box-shadow: 0 4px 12px rgba(2, 132, 199, 0.25);
          }

          .custom-item-badge {
            display: inline-block;
            background: #e0f2fe;
            color: #0369a1;
            font-size: 0.65rem;
            font-weight: 700;
            padding: 1px 6px;
            border-radius: 4px;
            margin-left: 6px;
            letter-spacing: 0.02em;
            vertical-align: middle;
          }

          .custom-item-modal {
            max-width: 460px !important;
            width: 92% !important;
            max-height: min(500px, calc(100dvh - 100px)) !important;
            display: flex !important;
            flex-direction: column !important;
            overflow: hidden !important;
            background: #ffffff !important;
            border-radius: 18px !important;
            box-shadow: 0 20px 50px rgba(15, 23, 42, 0.3) !important;
            border: 1px solid #bae6fd !important;
          }

          .custom-item-modal .set-price-header {
            flex-shrink: 0 !important;
            padding: 14px 20px !important;
            display: flex !important;
            align-items: center !important;
            justify-content: space-between !important;
            border-bottom: 1px solid #e2e8f0 !important;
            background: #ffffff !important;
          }

          .custom-item-scroll-body {
            flex: 1 1 auto !important;
            min-height: 0 !important;
            overflow-y: auto !important;
            overscroll-behavior: contain !important;
            -webkit-overflow-scrolling: touch !important;
            padding: 16px 20px !important;
            display: flex !important;
            flex-direction: column !important;
            gap: 14px !important;
            box-sizing: border-box !important;
          }

          .custom-item-modal .set-price-footer {
            flex-shrink: 0 !important;
            padding: 12px 20px !important;
            background: #f8fafc !important;
            border-top: 1px solid #e2e8f0 !important;
            display: flex !important;
            align-items: center !important;
            justify-content: flex-end !important;
            gap: 10px !important;
            box-sizing: border-box !important;
          }

          .custom-field-group {
            display: flex !important;
            flex-direction: column !important;
            gap: 6px !important;
            width: 100% !important;
            box-sizing: border-box !important;
          }

          .custom-input-field {
            width: 100% !important;
            height: 46px !important;
            padding: 0 14px !important;
            border: 1.5px solid #cbd5e1 !important;
            border-radius: 12px !important;
            background-color: #ffffff !important;
            color: #0C1F41 !important;
            font-size: 0.95rem !important;
            font-weight: 600 !important;
            outline: none !important;
            box-shadow: none !important;
            box-sizing: border-box !important;
            transition: border-color 0.15s ease, box-shadow 0.15s ease !important;
          }

          .custom-input-field:focus {
            border-color: #0284c7 !important;
            box-shadow: 0 0 0 3px rgba(2, 132, 199, 0.16) !important;
            background-color: #ffffff !important;
          }

          .custom-input-field::placeholder {
            color: #94a3b8 !important;
            font-weight: 400 !important;
          }

          .custom-select-field {
            width: 100% !important;
            height: 46px !important;
            padding: 0 14px !important;
            border: 1.5px solid #cbd5e1 !important;
            border-radius: 12px !important;
            background-color: #ffffff !important;
            color: #0C1F41 !important;
            font-size: 0.95rem !important;
            font-weight: 600 !important;
            outline: none !important;
            box-shadow: none !important;
            cursor: pointer !important;
            box-sizing: border-box !important;
            transition: border-color 0.15s ease, box-shadow 0.15s ease !important;
          }

          .custom-select-field:focus {
            border-color: #0284c7 !important;
            box-shadow: 0 0 0 3px rgba(2, 132, 199, 0.16) !important;
          }

          .custom-price-wrapper {
            display: flex !important;
            align-items: center !important;
            border: 1.5px solid #cbd5e1 !important;
            border-radius: 12px !important;
            background-color: #ffffff !important;
            height: 46px !important;
            overflow: hidden !important;
            box-sizing: border-box !important;
            transition: border-color 0.15s ease, box-shadow 0.15s ease !important;
          }

          .custom-price-wrapper:focus-within {
            border-color: #0284c7 !important;
            box-shadow: 0 0 0 3px rgba(2, 132, 199, 0.16) !important;
          }

          .custom-price-currency {
            padding: 0 14px !important;
            height: 100% !important;
            display: flex !important;
            align-items: center !important;
            justify-content: center !important;
            background: #f0f9ff !important;
            border-right: 1.5px solid #bae6fd !important;
            color: #0284c7 !important;
            font-weight: 800 !important;
            font-size: 1.05rem !important;
            flex-shrink: 0 !important;
          }

          .custom-price-wrapper input,
          .custom-price-wrapper input:focus {
            flex: 1 1 auto !important;
            min-width: 0 !important;
            width: 100% !important;
            height: 100% !important;
            margin: 0 !important;
            padding: 0 14px !important;
            border: none !important;
            border-radius: 0 !important;
            background: transparent !important;
            color: #0C1F41 !important;
            font-size: 1rem !important;
            font-weight: 700 !important;
            outline: none !important;
            box-shadow: none !important;
            -moz-appearance: textfield !important;
            appearance: textfield !important;
          }

          .custom-price-wrapper input::-webkit-outer-spin-button,
          .custom-price-wrapper input::-webkit-inner-spin-button {
            -webkit-appearance: none !important;
            margin: 0 !important;
          }

          .custom-stock-grid {
            display: grid !important;
            grid-template-columns: 1fr 1fr !important;
            gap: 12px !important;
            width: 100% !important;
            box-sizing: border-box !important;
          }

          .custom-stock-grid > div {
            display: flex !important;
            flex-direction: column !important;
            gap: 5px !important;
            min-width: 0 !important;
          }

          /* Product List */
          .add-menu-products-list {
            display: flex;
            flex-direction: column;
            gap: 8px;
            flex: 1 1 auto;
            min-height: 0;
            max-height: none;
            overflow-y: auto;
            overscroll-behavior: contain;
            padding-right: 4px;
          }

          .add-menu-product-row {
            display: flex;
            align-items: center;
            justify-content: space-between;
            padding: 8px 12px;
            border: 1px solid #bae6fd;
            border-radius: 12px;
            background: #ffffff;
            transition: all 0.15s ease;
          }

          .add-menu-product-row:hover {
            border-color: #0284c7;
            background: #f0f9ff;
          }

          .add-menu-product-row.item-selected {
            background: #e0f2fe;
            border-color: #0284c7;
          }

          .product-row-left {
            display: flex;
            align-items: center;
            gap: 12px;
            min-width: 0;
          }

          .product-thumbnail {
            width: 48px;
            height: 48px;
            border-radius: 10px;
            object-fit: cover;
            background: #f0f9ff;
            flex-shrink: 0;
          }

          .product-info-box {
            display: flex;
            flex-direction: column;
            min-width: 0;
          }

          .product-name-line {
            display: flex;
            align-items: center;
            gap: 6px;
          }

          /* FSSAI Veg / Non-Veg Indicator */
          .fssai-symbol {
            width: 14px;
            height: 14px;
            border-radius: 3px;
            display: inline-flex;
            align-items: center;
            justify-content: center;
            flex-shrink: 0;
          }

          .fssai-symbol.veg {
            border: 1.5px solid #16a34a;
          }

          .fssai-symbol.veg .fssai-dot {
            width: 6px;
            height: 6px;
            border-radius: 50%;
            background: #16a34a;
          }

          .fssai-symbol.non-veg {
            border: 1.5px solid #dc2626;
          }

          .fssai-symbol.non-veg .fssai-triangle {
            width: 0;
            height: 0;
            border-left: 3.5px solid transparent;
            border-right: 3.5px solid transparent;
            border-bottom: 6px solid #dc2626;
          }

          .product-name {
            font-size: 0.88rem;
            font-weight: 700;
            color: #0C1F41;
            white-space: nowrap;
            overflow: hidden;
            text-overflow: ellipsis;
          }

          .product-category-text {
            font-size: 0.76rem;
            color: #74788A;
            margin-top: 2px;
          }

          .product-row-right {
            display: flex;
            align-items: center;
            gap: 14px;
            flex-shrink: 0;
          }

          .product-price-tag {
            font-size: 0.95rem;
            font-weight: 700;
            color: #0C1F41;
          }

          .product-add-btn {
            background: #0080ff;
            color: #ffffff;
            font-size: 0.82rem;
            font-weight: 600;
            padding: 6px 18px;
            border-radius: 8px;
            border: none;
            cursor: pointer;
            transition: all 0.15s ease;
          }

          .product-add-btn:hover {
            background: #0066cc;
          }

          .product-add-btn.added {
            animation: addedPop 0.42s cubic-bezier(0.2, 1.6, 0.4, 1);
            background: linear-gradient(135deg, #0ea5e9 0%, #0284c7 100%);
            color: #ffffff;
            box-shadow: 0 2px 6px rgba(2, 132, 199, 0.25);
          }

          .product-add-btn.added:hover {
            background: linear-gradient(135deg, #0284c7 0%, #0369a1 100%);
          }

          /* Right Column */
          .add-menu-selected-col {
            display: flex;
            flex-direction: column;
            min-width: 0;
            min-height: 0;
            width: 100%;
            box-sizing: border-box;
          }

          /* Tip Card */
          .add-menu-tip-card {
            flex-shrink: 0;
            background: #f0f9ff;
            border: 1px solid #bae6fd;
            border-radius: 14px;
            padding: 12px 14px;
            margin-bottom: 1rem;
            box-sizing: border-box;
            width: 100%;
          }

          .tip-header {
            display: flex;
            align-items: center;
            gap: 6px;
          }

          .tip-title {
            font-size: 0.82rem;
            font-weight: 700;
            color: #0284c7;
          }

          .tip-content {
            font-size: 0.78rem;
            color: #0284c7;
            margin: 4px 0 0 0;
            line-height: 1.4;
          }

          /* Selected Items Header */
          .selected-items-head {
            flex-shrink: 0;
            display: flex;
            align-items: center;
            justify-content: space-between;
            margin-bottom: 0.75rem;
          }

          .selected-count-title {
            font-size: 0.92rem;
            font-weight: 800;
            color: #0C1F41;
            margin: 0;
          }

          .clear-all-btn {
            font-size: 0.8rem;
            color: #0284c7;
            font-weight: 600;
            background: none;
            border: none;
            cursor: pointer;
            padding: 0;
          }

          .clear-all-btn:hover {
            text-decoration: underline;
          }

          /* Selected Items Scroll */
          .selected-items-scroll {
            display: flex;
            flex-direction: column;
            gap: 8px;
            flex: 1 1 auto;
            min-height: 0;
            max-height: none;
            overflow-y: auto;
            overflow-x: hidden;
            overscroll-behavior: contain;
            padding-right: 2px;
            box-sizing: border-box;
            width: 100%;
          }

          .selected-items-empty {
            border: 1px dashed #D9DDE4;
            border-radius: 12px;
            padding: 2.25rem 1rem;
            text-align: center;
            color: #8F93A5;
            display: flex;
            flex-direction: column;
            align-items: center;
            gap: 6px;
          }

          .selected-items-empty p {
            margin: 0;
            font-size: 0.86rem;
            font-weight: 600;
            color: #74788A;
          }

          .selected-items-empty small {
            font-size: 0.76rem;
            color: #8F93A5;
          }

          .selected-item-card {
            border: 1px solid #bae6fd;
            border-radius: 12px;
            padding: 8px 10px;
            background: #ffffff;
            display: flex;
            align-items: center;
            justify-content: space-between;
            gap: 8px;
            box-sizing: border-box;
            width: 100%;
            min-width: 0;
          }

          .selected-item-main {
            display: flex;
            align-items: center;
            gap: 8px;
            min-width: 0;
            flex: 1;
            overflow: hidden;
          }

          .selected-item-thumb {
            width: 40px;
            height: 40px;
            border-radius: 8px;
            object-fit: cover;
            background: #f0f9ff;
            flex-shrink: 0;
          }

          .selected-item-info {
            display: flex;
            flex-direction: column;
            min-width: 0;
            flex: 1;
            overflow: hidden;
          }

          .selected-name {
            font-size: 0.82rem;
            font-weight: 700;
            color: #0C1F41;
            white-space: nowrap;
            overflow: hidden;
            text-overflow: ellipsis;
            line-height: 1.25;
            display: block;
            max-width: 125px;
          }

          .selected-cat {
            font-size: 0.72rem;
            color: #74788A;
            margin-top: 1px;
          }

          /* Selected Items Readonly Price & Actions */
          .selected-readonly-price {
            font-size: 0.84rem;
            font-weight: 700;
            color: #0C1F41;
            margin-top: 2px;
            display: block;
          }

          .selected-item-actions {
            display: flex;
            align-items: center;
            gap: 6px;
            flex-shrink: 0;
          }

          .selected-edit-btn {
            display: inline-flex;
            align-items: center;
            justify-content: center;
            gap: 4px;
            height: 30px;
            padding: 0 9px;
            border-radius: 6px;
            border: 1px solid #D9DDE4;
            background: #ffffff;
            color: #0C1F41;
            font-size: 0.76rem;
            font-weight: 600;
            cursor: pointer;
            box-sizing: border-box;
            transition: all 0.15s ease;
          }

          .selected-edit-btn:hover {
            background: #f0f9ff;
            border-color: #0284c7;
            color: #0284c7;
          }

          /* Inline Edit Form in Selected Items */
          .selected-inline-edit-wrap {
            display: flex;
            flex-direction: column;
            gap: 4px;
            margin-top: 4px;
          }

          .selected-edit-input-row {
            display: flex;
            align-items: center;
            gap: 3px;
          }

          .selected-price-edit-input {
            width: 65px;
            font-size: 0.8rem;
            font-weight: 700;
            color: #0C1F41;
            background: #ffffff;
            border: 1.5px solid #0284c7;
            border-radius: 6px;
            padding: 2px 6px;
            outline: none;
            box-sizing: border-box;
          }

          .selected-inline-actions {
            display: flex;
            align-items: center;
            gap: 5px;
            margin-top: 2px;
          }

          .selected-cancel-btn {
            padding: 2px 7px;
            border-radius: 4px;
            border: 1px solid #D9DDE4;
            background: #ffffff;
            color: #74788A;
            font-size: 0.72rem;
            font-weight: 600;
            cursor: pointer;
            transition: all 0.15s ease;
          }

          .selected-cancel-btn:hover {
            background: #f0f9ff;
            color: #0C1F41;
          }

          .selected-save-btn {
            padding: 2px 9px;
            border-radius: 4px;
            border: none;
            background: #0284c7;
            color: #ffffff;
            font-size: 0.72rem;
            font-weight: 700;
            cursor: pointer;
            transition: all 0.15s ease;
          }

          .selected-save-btn:hover {
            background: #0369a1;
          }

          .selected-edit-error {
            font-size: 0.7rem;
            color: #ef4444;
            font-weight: 600;
          }

          /* Small "Set Price" Modal */
          .set-price-backdrop {
            position: fixed;
            top: 0;
            left: 0;
            right: 0;
            bottom: 0;
            background: rgba(15, 23, 42, 0.65);
            backdrop-filter: blur(4px);
            z-index: 1300;
            display: flex;
            align-items: center;
            justify-content: center;
            padding: 1rem;
            box-sizing: border-box;
          }

          .set-price-modal {
            background: #ffffff;
            border-radius: 16px;
            width: 100%;
            max-width: 390px;
            max-height: min(480px, calc(100dvh - 100px)) !important;
            height: auto;
            box-shadow: 0 20px 45px -10px rgba(0, 0, 0, 0.28);
            border: 1px solid #bae6fd;
            overflow: hidden;
            display: flex;
            flex-direction: column;
            box-sizing: border-box;
          }

          .set-price-header {
            flex-shrink: 0 !important;
            padding: 0.9rem 1.25rem 0.8rem;
            display: flex;
            align-items: center;
            justify-content: space-between;
            border-bottom: 1px solid #bae6fd;
            background: #ffffff;
          }

          .set-price-title {
            font-size: 1.05rem;
            font-weight: 800;
            color: #0C1F41;
            margin: 0;
            letter-spacing: -0.01em;
          }

          .set-price-close-btn {
            background: transparent;
            border: none;
            color: #74788A;
            cursor: pointer;
            padding: 4px;
            border-radius: 50%;
            display: flex;
            align-items: center;
            justify-content: center;
            transition: all 0.15s ease;
          }

          .set-price-close-btn:hover {
            color: #0C1F41;
            background: #f0f9ff;
          }

          .set-price-body {
            flex: 1 1 auto !important;
            min-height: 0 !important;
            overflow-y: auto !important;
            overscroll-behavior: contain !important;
            -webkit-overflow-scrolling: touch !important;
            padding: 1.15rem 1.25rem;
            display: flex;
            flex-direction: column;
            gap: 0.85rem;
            box-sizing: border-box;
          }

          .set-price-product-info {
            display: flex;
            align-items: center;
            gap: 12px;
            padding: 8px 10px;
            background: #f0f9ff;
            border: 1px solid #bae6fd;
            border-radius: 12px;
          }

          .set-price-thumb {
            width: 46px;
            height: 46px;
            border-radius: 10px;
            object-fit: cover;
            background: #f0f9ff;
            flex-shrink: 0;
          }

          .set-price-details {
            display: flex;
            flex-direction: column;
            min-width: 0;
          }

          .set-price-name {
            font-size: 0.9rem;
            font-weight: 700;
            color: #0C1F41;
            white-space: nowrap;
            overflow: hidden;
            text-overflow: ellipsis;
          }

          .set-price-cat {
            font-size: 0.74rem;
            color: #74788A;
            margin-top: 1px;
          }

          .set-price-master-box {
            display: flex;
            align-items: center;
            justify-content: space-between;
            padding: 8px 12px;
            background: #f0f9ff;
            border-radius: 10px;
            border: 1px dashed #D9DDE4;
          }

          .set-price-label {
            font-size: 0.8rem;
            font-weight: 700;
            color: #575B6B;
          }

          .set-price-master-val {
            font-size: 0.88rem;
            font-weight: 700;
            color: #0C1F41;
          }

          .set-price-field-wrap {
            display: flex;
            flex-direction: column;
            gap: 6px;
          }

          .set-price-input-container {
            display: flex;
            align-items: center;
            border: 1.5px solid #cbd5e1;
            border-radius: 12px;
            padding: 0 14px 0 0;
            height: 50px;
            background: #ffffff;
            overflow: hidden;
            transition: border-color 0.15s ease, box-shadow 0.15s ease;
          }

          .set-price-input-container:focus-within {
            border-color: #0284c7;
            box-shadow: 0 0 0 4px rgba(2, 132, 199, 0.14);
          }

          .set-price-input-container.error,
          .set-price-input-container.error:focus-within {
            border-color: #ef4444;
            box-shadow: 0 0 0 4px rgba(239, 68, 68, 0.12);
          }

          .set-price-currency {
            align-self: stretch;
            display: flex;
            align-items: center;
            justify-content: center;
            min-width: 46px;
            background: #f0f9ff;
            border-right: 1px solid #e0f2fe;
            font-size: 1.05rem;
            font-weight: 800;
            color: #0369a1;
          }

          /* !important: the app has a global input style that would draw a second box inside this field */
          .set-price-input-container input.set-price-input,
          .set-price-input-container input.set-price-input:focus {
            flex: 1;
            min-width: 0;
            width: 100%;
            height: 100%;
            margin: 0 !important;
            padding: 0 0 0 14px !important;
            border: none !important;
            border-radius: 0 !important;
            outline: none !important;
            box-shadow: none !important;
            background: transparent !important;
            font-size: 1.05rem;
            font-weight: 700;
            color: #0C1F41;
            -moz-appearance: textfield;
            appearance: textfield;
          }

          .set-price-input-container .set-price-input::placeholder {
            font-weight: 500;
            color: #94a3b8;
          }

          .set-price-input-container .set-price-input::-webkit-outer-spin-button,
          .set-price-input-container .set-price-input::-webkit-inner-spin-button {
            -webkit-appearance: none;
            margin: 0;
          }

          .set-price-error-msg {
            font-size: 0.75rem;
            color: #ef4444;
            font-weight: 600;
          }

          .set-price-footer {
            flex-shrink: 0 !important;
            padding: 0.85rem 1.25rem;
            background: #f0f9ff;
            border-top: 1px solid #bae6fd;
            display: flex;
            align-items: center;
            justify-content: flex-end;
            gap: 10px;
            box-sizing: border-box;
          }

          .set-price-cancel-btn {
            display: inline-flex !important;
            align-items: center !important;
            justify-content: center !important;
            white-space: nowrap !important;
            padding: 8px 16px !important;
            border-radius: 8px !important;
            border: 1px solid #D9DDE4 !important;
            background: #ffffff !important;
            color: #575B6B !important;
            font-size: 0.84rem !important;
            font-weight: 600 !important;
            cursor: pointer !important;
            transition: all 0.15s ease !important;
          }

          .set-price-cancel-btn:hover {
            background: #f0f9ff !important;
            color: #0C1F41 !important;
          }

          .set-price-confirm-btn {
            display: inline-flex !important;
            align-items: center !important;
            justify-content: center !important;
            gap: 6px !important;
            white-space: nowrap !important;
            padding: 8px 18px !important;
            border-radius: 8px !important;
            border: none !important;
            background: #0284c7 !important;
            color: #ffffff !important;
            font-size: 0.84rem !important;
            font-weight: 700 !important;
            cursor: pointer !important;
            box-shadow: 0 2px 8px rgba(2, 132, 199, 0.25) !important;
            transition: all 0.15s ease !important;
          }

          .set-price-confirm-btn:hover {
            background: #0369a1 !important;
          }

          .item-trash-btn {
            display: inline-flex;
            align-items: center;
            justify-content: center;
            width: 30px;
            height: 30px;
            padding: 0;
            border-radius: 6px;
            border: 1px solid #fecaca;
            background: #fff5f5;
            color: #ef4444;
            cursor: pointer;
            flex-shrink: 0;
            box-sizing: border-box;
            transition: all 0.15s ease;
          }

          .item-trash-btn:hover {
            background: #fee2e2;
            border-color: #ef4444;
            color: #dc2626;
          }

          /* Footer */
          .add-menu-footer {
            flex-shrink: 0;
            padding: 0.4rem calc(1.75rem + 50px) 0.45rem 1.75rem;
            background: #ffffff;
            display: flex;
            align-items: center;
            justify-content: flex-end;
            gap: 12px;
            box-sizing: border-box;
          }

          .add-menu-skip-btn {
            min-height: 38px;
            background: #f0f9ff;
            border: 1px solid #bae6fd;
            color: #0C1F41;
            font-weight: 600;
            font-size: 0.86rem;
            border-radius: 10px;
            padding: 7px 20px;
            cursor: pointer;
            transition: all 0.15s ease;
          }

          .add-menu-skip-btn:hover {
            background: #e0f2fe;
            border-color: #0284c7;
          }

          .add-menu-continue-btn {
            background: #0284c7;
            color: #ffffff;
            font-weight: 600;
            font-size: 0.86rem;
            border-radius: 10px;
            padding: 7px 24px;
            border: none;
            cursor: pointer;
            display: inline-flex;
            align-items: center;
            gap: 8px;
            box-shadow: 0 4px 12px rgba(2, 132, 199, 0.25);
            transition: all 0.15s ease;
          }

          .add-menu-continue-btn:hover {
            background: #0369a1;
          }

          .add-menu-continue-btn:disabled,
          .add-menu-skip-btn:disabled {
            opacity: 0.6;
            cursor: not-allowed;
          }

          /* Desktop defaults for mobile-only elements */
          .add-menu-mobile-tabs {
            display: none;
          }

          .mobile-view-selected-banner {
            display: none;
          }

          .mobile-browse-more-btn {
            display: none;
          }

          /* Mobile & Tablet Responsive Styles */
          /* phones: the item's name gets two lines, its price sits above the Add button */
          @media (max-width: 520px) {
            .add-menu-product-row { gap: 8px; }
            .product-row-left { flex: 1 1 0; }
            .product-name-line { align-items: flex-start; }
            .product-name {
              white-space: normal !important;
              overflow-wrap: anywhere;
              line-height: 1.25;
              display: -webkit-box;
              -webkit-box-orient: vertical;
              -webkit-line-clamp: 3;
            }
            .product-row-right { flex-direction: column; align-items: flex-end; gap: 4px; }
            .add-menu-section-head { flex-wrap: wrap; gap: 8px; }
            .add-custom-item-trigger-btn { white-space: normal; line-height: 1.2; }
            .set-price-footer, .custom-item-modal .set-price-footer { flex-wrap: wrap !important; }
            .set-price-footer > button {
              flex: 1 1 40% !important;
              min-width: 0 !important;
              height: auto !important;
              min-height: 44px !important;
              padding-left: 8px !important;
              padding-right: 8px !important;
              white-space: normal !important;
              line-height: 1.2 !important;
            }
            /* three buttons: Cancel and Add & Print share a line, the main button has its own */
            .set-price-footer > .set-price-print-btn + .set-price-confirm-btn { flex-basis: 100% !important; }
          }

          @media (max-width: 860px) {
            /* phone: stay clear of the status bar (top) and the navigation bar (bottom) */
            .add-menu-modal-backdrop {
              padding: calc(var(--app-safe-top) + 0.5rem) 0.5rem calc(var(--app-safe-bottom) + 0.5rem) !important;
            }

            .add-menu-modal-card {
              width: 100% !important;
              max-width: 100% !important;
              height: calc(100vh - var(--app-safe-top) - var(--app-safe-bottom) - 1rem) !important;
              height: calc(100dvh - var(--app-safe-top) - var(--app-safe-bottom) - 1rem) !important;
              max-height: calc(100vh - var(--app-safe-top) - var(--app-safe-bottom) - 1rem) !important;
              max-height: calc(100dvh - var(--app-safe-top) - var(--app-safe-bottom) - 1rem) !important;
              border-radius: 16px !important;
              display: flex !important;
              flex-direction: column !important;
              overflow: hidden !important;
            }

            .add-menu-header {
              padding: 1rem 1rem 0.5rem !important;
              flex-shrink: 0 !important;
            }

            .add-menu-header-left {
              gap: 0.75rem !important;
            }

            .add-menu-icon-circle {
              width: 36px !important;
              height: 36px !important;
            }

            .add-menu-title {
              font-size: 1.15rem !important;
            }

            .add-menu-subtitle {
              font-size: 0.76rem !important;
            }

            .add-menu-mobile-tabs {
              display: flex !important;
              gap: 8px !important;
              padding: 0.4rem 1rem 0.6rem !important;
              background: #ffffff !important;
              border-bottom: 1px solid #f1f5f9 !important;
              flex-shrink: 0 !important;
            }

            .mobile-tab-btn {
              flex: 1 !important;
              display: flex !important;
              align-items: center !important;
              justify-content: center !important;
              gap: 6px !important;
              padding: 8px 10px !important;
              border-radius: 10px !important;
              border: 1.5px solid #e2e8f0 !important;
              background: #f8fafc !important;
              color: #475569 !important;
              font-size: 0.8rem !important;
              font-weight: 700 !important;
              cursor: pointer !important;
              transition: all 0.2s ease !important;
            }

            .mobile-tab-btn.active {
              background: #0284c7 !important;
              border-color: #0284c7 !important;
              color: #ffffff !important;
              box-shadow: 0 2px 8px rgba(2, 132, 199, 0.25) !important;
            }

            .add-menu-body {
              display: flex !important;
              flex-direction: column !important;
              flex: 1 1 auto !important;
              min-height: 0 !important;
              overflow: hidden !important;
              padding: 0.75rem 1rem !important;
              gap: 0 !important;
            }

            .add-menu-catalog-col.mobile-hidden,
            .add-menu-selected-col.mobile-hidden {
              display: none !important;
            }

            .add-menu-catalog-col {
              display: flex !important;
              flex-direction: column !important;
              gap: 0.65rem !important;
              flex: 1 1 auto !important;
              min-height: 0 !important;
            }

            .add-menu-selected-col {
              display: flex !important;
              flex-direction: column !important;
              gap: 0.65rem !important;
              flex: 1 1 auto !important;
              min-height: 0 !important;
            }

            .add-menu-products-list {
              flex: 1 1 auto !important;
              min-height: 0 !important;
              max-height: none !important;
              overflow-y: auto !important;
              -webkit-overflow-scrolling: touch !important;
              overscroll-behavior: contain !important;
              padding-right: 0 !important;
              gap: 6px !important;
            }

            .selected-items-scroll {
              flex: 1 1 auto !important;
              min-height: 0 !important;
              max-height: none !important;
              overflow-y: auto !important;
              -webkit-overflow-scrolling: touch !important;
              overscroll-behavior: contain !important;
              padding-right: 0 !important;
              gap: 8px !important;
            }

            .mobile-view-selected-banner {
              flex-shrink: 0 !important;
              display: flex !important;
              align-items: center !important;
              justify-content: space-between !important;
              padding: 10px 14px !important;
              background: #f0fdf4 !important;
              border: 1.5px solid #86efac !important;
              border-radius: 12px !important;
              color: #166534 !important;
              font-size: 0.82rem !important;
              margin-top: 0.75rem !important;
              cursor: pointer !important;
              font-weight: 600 !important;
            }

            .mobile-view-selected-banner .banner-action {
              font-weight: 700 !important;
              color: #15803d !important;
            }

            .mobile-browse-more-btn {
              display: inline-flex !important;
              align-items: center !important;
              justify-content: center !important;
              padding: 8px 16px !important;
              border-radius: 10px !important;
              border: 1.5px dashed #0284c7 !important;
              background: #f0f9ff !important;
              color: #0284c7 !important;
              font-size: 0.82rem !important;
              font-weight: 700 !important;
              cursor: pointer !important;
              margin-top: 0.75rem !important;
            }

            .selected-name {
              max-width: 180px !important;
            }

            .add-menu-footer {
              flex-shrink: 0 !important;
              position: sticky !important;
              bottom: 0 !important;
              z-index: 20 !important;
              background: #ffffff !important;
              border-top: 1px solid #e2e8f0 !important;
              padding: 0.75rem 1rem !important;
              display: flex !important;
              gap: 8px !important;
              box-shadow: 0 -4px 16px rgba(0, 0, 0, 0.06) !important;
            }

            .add-menu-skip-btn,
            .add-menu-continue-btn {
              flex: 1 !important;
              justify-content: center !important;
              min-height: 44px !important;
              font-size: 0.84rem !important;
              padding: 8px 14px !important;
            }
          }
        `}</style>
      </div>

      {/* Barcode Print Modal */}
      <BarcodeModal
        item={barcodeModalItem}
        isOpen={Boolean(barcodeModalItem)}
        onClose={() => setBarcodeModalItem(null)}
        shopName={shop?.name || user?.shopName || "BILLQT POS"}
      />
    </div>
  )
}
