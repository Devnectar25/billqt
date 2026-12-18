import { useEffect, useLayoutEffect, useState, useRef, lazy, Suspense } from "react"
import { applyRoomLabels, isRoomShop } from "./lib/roomLabels"
import { scrollPageToTop } from "./lib/scrollTop"
import { App as CapApp } from "@capacitor/app"
import Swal from "sweetalert2"
import { confirmLeave, hasLeaveGuard } from "./lib/leaveGuard"
import { Shell } from "./components/Shell"
import { PwaInstallPrompt } from "./components/PwaInstallPrompt"
import { ErrorBoundary } from "./components/common/ErrorBoundary"
import { ToastProvider, useToast } from "./components/common/Toast"
import { initPush, stopPush, syncPushToken } from "./lib/push"
import { prefetchTodayAnalytics } from "./lib/todayAnalytics"
import { PRICING_ENABLED, PLANS_ENABLED, PLANS_UI } from "./lib/features"
import { refreshKnownBillsSoon } from "./lib/knownBills"
import { sendPrintReports } from "./lib/printReport"
import { OfflineBanner } from "./components/common/OfflineBanner"
import { PaymentCollectedPrompt } from "./components/common/PaymentCollectedPrompt"
import { TopProgressBar } from "./components/common/TopProgressBar"
import { featurePageByView, featurePageByPath } from "./lib/featurePages"
import { policyDocByView, policyDocByPath } from "./lib/policyPages"
import { call, syncUserQuota, getActivePlanDetails, clearApiCache, isNativeApp, isHotelRestaurant, hasKhataBook, getCachedData, setCachedData, actingShopId, activeBranch } from "./lib/utils"
import i18n from "./i18n/i18n"
import PolicyGate from "./components/PolicyGate"
import FirstWelcome from "./components/FirstWelcome"
import { hasAcceptedPolicy } from "./lib/legalContent"
import { resetPrinterSession } from "./lib/printerService"
import { setAnalyticsPage } from "./lib/analytics"
import { AnalyticsConsentBanner } from "./components/AnalyticsConsent"
import "./styles/App.css"
import "./styles/BootLoader.css"
import "./styles/print.css"
import { useShopTypes } from "./lib/shopTypes"

// Pages and modals are code-split so the first load only downloads what the current screen needs.
// Each loader is kept so the remaining chunks can be prefetched once the app is idle.
const pageLoaders = []
// A page that fails to load (a dropped connection, or an old copy of the app after an update) is tried again a
// couple of times; if it still fails, the app reloads itself once to pick up the current files. React keeps a
// failed lazy page failed until the app reloads, so retrying here is the only retry that can work.
const RELOAD_FLAG = "slipzo_page_load_reloaded_at"
const loadPage = async (loader, name) => {
  let lastError = null
  for (let attempt = 0; attempt < 3; attempt++) {
    try {
      const m = await loader()
      const Component = m?.[name]
      if (Component) {
        try { sessionStorage.removeItem(RELOAD_FLAG) } catch (_) {}
        return { default: Component }
      }
      lastError = new Error(`The "${name}" page did not load correctly.`)
    } catch (err) {
      lastError = err
    }
    await new Promise((resolve) => setTimeout(resolve, 400 * (attempt + 1)))
  }
  // Reload once (not in a loop): a fresh start fetches the app's current files
  let reloadedRecently = false
  try {
    const at = Number(sessionStorage.getItem(RELOAD_FLAG) || 0)
    reloadedRecently = Date.now() - at < 60000
    if (!reloadedRecently) sessionStorage.setItem(RELOAD_FLAG, String(Date.now()))
  } catch (_) {
    reloadedRecently = true
  }
  if (!reloadedRecently && typeof window !== "undefined") {
    window.location.reload()
    return new Promise(() => {}) // keep showing the loader while the page reloads
  }
  console.error(`[App] Could not load the "${name}" page:`, lastError)
  throw new Error(`Failed to load "${name}" view. Please reload the app.`)
}
const lazyNamed = (loader, name) => {
  pageLoaders.push(loader)
  return lazy(() => loadPage(loader, name))
}

const Auth = lazyNamed(() => import("./components/Auth"), "Auth")
const WelcomeOnboarding = lazyNamed(() => import("./components/WelcomeOnboarding"), "WelcomeOnboarding")
const DesktopLanding = lazyNamed(() => import("./components/DesktopLanding"), "DesktopLanding")
const PublicPageShell = lazyNamed(() => import("./components/PublicPageShell"), "PublicPageShell")
const FeaturePage = lazyNamed(() => import("./components/FeaturePage"), "FeaturePage")
const Dashboard = lazyNamed(() => import("./components/Dashboard"), "Dashboard")
const Templates = lazyNamed(() => import("./components/Templates"), "Templates")
const Bill = lazyNamed(() => import("./components/Bill"), "Bill")
const History = lazyNamed(() => import("./components/History"), "History")
const Shop = lazyNamed(() => import("./components/Shop"), "Shop")
const Products = lazyNamed(() => import("./components/Products"), "Products")
const KhataBook = lazyNamed(() => import("./components/KhataBook"), "KhataBook")
const GstReport = lazyNamed(() => import("./components/GstReport"), "GstReport")
const Branches = lazyNamed(() => import("./components/Branches"), "Branches")
const Salary = lazyNamed(() => import("./components/Salary"), "Salary")
const Attendance = lazyNamed(() => import("./components/Attendance"), "Attendance")
const Expenses = lazyNamed(() => import("./components/Expenses"), "Expenses")
const Reprint = lazyNamed(() => import("./components/Reprint"), "Reprint")
const Pricing = lazyNamed(() => import("./components/Pricing"), "Pricing")
const Contact = lazyNamed(() => import("./components/Contact"), "Contact")
const UserGuide = lazyNamed(() => import("./components/UserGuide"), "UserGuide")
const PolicyPage = lazyNamed(() => import("./components/PolicyPage"), "PolicyPage")
const ShopMenu = lazyNamed(() => import("./components/Menu"), "Menu")
const TableManagement = lazyNamed(() => import("./components/tables/TableManagement"), "TableManagement")
const ShopOnboardingModal = lazyNamed(() => import("./components/ShopOnboardingModal"), "ShopOnboardingModal")
const AddYourItemsModal = lazyNamed(() => import("./components/AddYourItemsModal"), "AddYourItemsModal")
const PlanGate = lazyNamed(() => import("./components/PlanGate"), "PlanGate")
const FreeRewardExpiredModal = lazyNamed(() => import("./components/FreeRewardExpiredModal"), "FreeRewardExpiredModal")
const AdminLogin = lazyNamed(() => import("./components/admin/AdminLogin"), "AdminLogin")
const AdminDashboard = lazyNamed(() => import("./components/admin/AdminDashboard"), "AdminDashboard")

// Opened from inside Bill and TableBilling, which load it on demand
pageLoaders.push(() => import("./components/common/CameraScannerModal"))

// The APK, an installed app and phones keep the story-style welcome screen; a desktop browser gets the
// advertisement page instead
const DESKTOP_QUERY = "(min-width: 900px)"
const isDesktopWeb = () => {
  if (typeof window === "undefined" || isNativeApp) return false
  const installed = window.matchMedia?.("(display-mode: standalone)").matches || window.navigator.standalone === true
  return !installed && Boolean(window.matchMedia?.(DESKTOP_QUERY).matches)
}

// Warm the cache with every page chunk in idle time so navigation stays instant and works offline.
const prefetchPages = () => {
  const run = () => pageLoaders.forEach((load) => load().catch(() => {}))
  if (typeof window.requestIdleCallback === "function") window.requestIdleCallback(run, { timeout: 4000 })
  else setTimeout(run, 2000)
}

// Full-screen loader. It is shown before any translation hook can run, so the text comes straight from i18n.
function BrandLoader() {
  return (
    <div className="sz-boot" role="status" aria-live="polite" aria-label={i18n.t("loader.aria", "Loading")}>
      <span className="sz-boot-blob sz-boot-blob-a" aria-hidden="true" />
      <span className="sz-boot-blob sz-boot-blob-b" aria-hidden="true" />
      <div className="sz-boot-center">
        <div className="sz-boot-mark">
          <span className="sz-boot-halo" aria-hidden="true" />
          <img src="/logo.png" alt="BillQT" className="sz-boot-logo" />
        </div>
        <p className="sz-boot-tag">{i18n.t("loader.tagline", "Quick & Smart Billing System")}</p>
        <div className="sz-boot-bar" aria-hidden="true"><span /></div>
        <p className="sz-boot-sub">{i18n.t("loader.getting", "Getting your billing desk ready…")}</p>
      </div>
    </div>
  )
}

function PageLoader() {
  return (
    <div className="page-lazy-loader" role="status" aria-label="Loading">
      <div className="page-lazy-spinner"></div>
    </div>
  )
}

export default function App() {
  // The Android app asks for agreement to the Terms and Privacy Policy before anything else
  const [policyAccepted, setPolicyAccepted] = useState(() => !isNativeApp || hasAcceptedPolicy())

  useEffect(() => {
    if (document.readyState === "complete") prefetchPages()
    else window.addEventListener("load", prefetchPages, { once: true })
  }, [])

  return (
    <ErrorBoundary>
      <TopProgressBar />
      <ToastProvider>
        <Suspense fallback={<BrandLoader />}>
          {policyAccepted ? <AppContent /> : <PolicyGate onAccept={() => setPolicyAccepted(true)} />}
        </Suspense>
        {/* "You're offline" / offline bills being sent (lib/connection.js, lib/offlineBills.js) */}
        <OfflineBanner />
        <AnalyticsConsentBanner />
      </ToastProvider>
    </ErrorBoundary>
  )
}

// Waits for a promise, but never longer than ms: a slow server must not keep the loader on screen forever
const withTimeout = (promise, ms) => Promise.race([promise, new Promise((resolve) => setTimeout(resolve, ms))])

const pathToView = (pathname) => {
  if (!pathname) return "dashboard"
  const clean = pathname.toLowerCase().trim()
  if (clean === "/admin/dashboard") return "admin_dashboard"
  if (clean === "/admin" || clean === "/admin/login" || clean === "/subadmin") return "admin_login"
  if (clean === "/products") return "products"
  if (clean === "/khata" || clean === "/khata-book") return "khata"
  if (clean === "/gst-report" || clean === "/gst") return "gst"
  if (clean === "/branches") return "branches"
  if (clean === "/salary" || clean === "/staff-salary") return "salary"
  if (clean === "/attendance") return "attendance"
  if (clean === "/expenses") return "expenses"
  if (clean === "/new-bill" || clean === "/bills") return "bills"
  if (clean === "/tables" || clean === "/table-management" || clean === "/restaurant-tables") return "tables"
  if (clean === "/menu") return "menu"
  if (clean === "/templates") return "templates"
  if (clean === "/pricing") return "pricing"
  if (clean === "/bill-history" || clean === "/history") return "history"
  if (clean === "/shop-profile" || clean === "/shop") return "shop"
  if (clean === "/contact") return "contact"
  if (clean === "/guide" || clean === "/user-guide" || clean === "/help") return "guide"
  if (clean === "/reprint") return "reprint"
  if (clean === "/overview" || clean === "/dashboard" || clean === "/") return "dashboard"
  const policy = policyDocByPath(clean)
  if (policy) return policy.view
  const feature = featurePageByPath(clean)
  if (feature) return feature.view
  return "dashboard"
}

const isLoginPath = (pathname) => {
  const clean = String(pathname || "").toLowerCase()
  return clean === "/login" || clean === "/signin"
}

const isRegisterPath = (pathname) => {
  const clean = String(pathname || "").toLowerCase()
  return clean === "/signup" || clean === "/register"
}

const isAuthPath = (pathname) => isLoginPath(pathname) || isRegisterPath(pathname)

// The pages a visitor who is not signed in can open on their own URL (a reload keeps them there)
const publicViewFromPath = () => {
  if (typeof window === "undefined") return "dashboard"
  const v = pathToView(window.location.pathname)
  return v === "pricing" || v === "contact" || featurePageByView(v) || policyDocByView(v) ? v : "dashboard"
}

// The public website page on screen, for Analytics (lib/analytics.js). Any other view shows the home page to a visitor.
const publicPageOf = (view, authOpen, register) => {
  if (authOpen) return register ? { path: "/signup", title: "Sign up | BillQT" } : { path: "/login", title: "Log in | BillQT" }
  const policy = policyDocByView(view)
  if (policy) return { path: policy.path, title: `${policy.navLabel} | BillQT` }
  const feature = featurePageByView(view)
  if (feature) return { path: feature.path, title: `${feature.card.title} | BillQT` }
  if (view === "pricing" && PLANS_UI) return { path: "/pricing", title: "Pricing | BillQT" }
  if (view === "contact") return { path: "/contact", title: "Contact us | BillQT" }
  return { path: "/", title: "BillQT" }
}

const viewToPath = (viewName) => {
  switch (viewName) {
    case "dashboard": return "/overview"
    case "products": return "/products"
    case "khata": return "/khata"
    case "gst": return "/gst-report"
    case "branches": return "/branches"
    case "salary": return "/salary"
    case "attendance": return "/attendance"
    case "expenses": return "/expenses"
    case "bills": return "/new-bill"
    case "tables": return "/tables"
    case "menu": return "/menu"
    case "templates": return "/templates"
    case "pricing": return "/pricing"
    case "history": return "/bill-history"
    case "shop": return "/shop-profile"
    case "contact": return "/contact"
    case "feature_token":
    case "feature_inventory":
    case "feature_pos": return featurePageByView(viewName)?.path
    case "policy_terms":
    case "policy_privacy":
    case "policy_cookies": return policyDocByView(viewName)?.path
    case "guide": return "/user-guide"
    case "reprint": return "/reprint"
    case "admin_login":
    case "admin": return "/admin"
    case "admin_dashboard": return "/admin/dashboard"
    default: return "/"
  }
}

/**
 * The person who was signed in when the app was last open, with everything the first screen needs (shop type, setup
 * finished). The app then opens straight away and the account is checked in the background. null: show the loader.
 */
const readKnownUser = () => {
  if (typeof window === "undefined" || window.location.pathname.startsWith("/admin")) return null
  try {
    if (!localStorage.getItem("slipzo_token")) return null
    const known = JSON.parse(localStorage.getItem("slipzo_user_info") || "null")
    const key = known?.email || known?.id
    if (!known?.id || !key) return null
    if (known.staff_of) return getCachedData("/shop")?.business_type ? known : null
    const setupDone = localStorage.getItem(`slipzo_first_time_onboarding_${key}`) === "true" || Number(known.onboarding_reward_claimed || 0) >= 1
    return setupDone && getCachedData("/shop")?.business_type ? known : null
  } catch (_) {
    return null
  }
}

function AppContent() {
  // the admin's shop types and menu groups (dynamic catalog): loaded once, and the app re-renders when they arrive
  useShopTypes()
  const [knownUser] = useState(readKnownUser)
  const [user, setUser] = useState(knownUser)
  const [view, setViewState] = useState(() => {
    if (typeof window !== "undefined") {
      const initialView = pathToView(window.location.pathname)
      if (initialView) return initialView
    }
    return "dashboard"
  })
  const [checking, setChecking] = useState(!knownUser)
  const [desktopWeb, setDesktopWeb] = useState(isDesktopWeb)
  useEffect(() => {
    const query = window.matchMedia(DESKTOP_QUERY)
    const update = () => setDesktopWeb(isDesktopWeb())
    query.addEventListener("change", update)
    return () => query.removeEventListener("change", update)
  }, [])
  const [showAuth, setShowAuth] = useState(() => (
    typeof window !== "undefined" && isAuthPath(window.location.pathname)
  ))
  const [isRegister, setIsRegister] = useState(() => (
    typeof window !== "undefined" && isRegisterPath(window.location.pathname)
  ))
  // Analytics: public pages of a visitor only, never the signed-in app or the admin panel
  const visitor = !user && !checking && !String(view).startsWith("admin")
  useEffect(() => {
    setAnalyticsPage(visitor ? publicPageOf(view, showAuth, isRegister) : null)
  }, [visitor, view, showAuth, isRegister])
  const [showShopOnboarding, setShowShopOnboarding] = useState(false)
  // New accounts must buy a print pack before the shop and item setup
  const [showPlanGate, setShowPlanGate] = useState(false)
  // yearly plans: the plan of an account that already finished setup has ended, so the plan step only renews it
  const [planGateRenew, setPlanGateRenew] = useState(false)
  // Android app: the welcome page a new account sees once, before the plan step
  const [showFirstWelcome, setShowFirstWelcome] = useState(false)
  const [resolvingSetup, setResolvingSetup] = useState(false)
  const [adminUser, setAdminUser] = useState(null)
  const [adminToken, setAdminToken] = useState(null)
  const [isAdminChecking, setIsAdminChecking] = useState(true)
  const [selectedBillId, setSelectedBillId] = useState(null)
  const [showAddItemsModal, setShowAddItemsModal] = useState(false)
  const [showFreeRewardExpiredModal, setShowFreeRewardExpiredModal] = useState(false)
  const [cachedShop, setCachedShop] = useState(() => getCachedData("/shop") || {})
  const isHotel = isHotelRestaurant(cachedShop)
  // a hotel bills rooms with the table system: its table words read as room words
  useEffect(() => { applyRoomLabels(isRoomShop(cachedShop)) }, [cachedShop?.business_type])
  const hasKhata = hasKhataBook(cachedShop)

  const applyShopContext = (shopData) => {
    if (!shopData || typeof shopData !== "object") return
    setCachedShop(shopData)
    setCachedData("/shop", shopData)
    if (typeof window !== "undefined") {
      window.dispatchEvent(new CustomEvent("slipzo_shop_updated", { detail: shopData }))
    }
  }

  const syncShopContext = async (userData) => {
    // in a Plan C branch the sign-in's shop is the main shop: only /shop (the branch's) is used
    if (!userData?.staff_of && userData?.shop?.business_type && !activeBranch()) {
      applyShopContext(userData.shop)
    }
    try {
      const shopData = await withTimeout(call("/shop", { noCache: true }), 5000)
      if (shopData && typeof shopData === "object") {
        applyShopContext(shopData)
        return shopData
      }
    } catch (err) {
      console.warn("Could not sync shop context:", err)
    }
    return null
  }

  useEffect(() => {
    const handleShopUpdate = (e) => {
      if (e?.detail) setCachedShop(e.detail)
    }
    window.addEventListener("slipzo_shop_updated", handleShopUpdate)
    return () => window.removeEventListener("slipzo_shop_updated", handleShopUpdate)
  }, [])

  const { error: toastError, warning: toastWarning, info: toastInfo } = useToast()
  const isClaimingRewardRef = useRef(false)

  const handleCompleteOnboarding = async () => {
    if (isClaimingRewardRef.current) return
    isClaimingRewardRef.current = true
    try {
      const userKey = user?.email || user?.id
      if (user?.id) {
        localStorage.setItem(`slipzo_items_setup_${user.id}`, "true")
      }
      if (userKey) {
        localStorage.setItem(`slipzo_first_time_onboarding_${userKey}`, "true")
        localStorage.removeItem(`slipzo_onboarding_in_progress_${userKey}`)
      }

      // Setup is finished: tell the server (no prints are given for this; the pack was bought on the plan step) and open the dashboard
      const res = await call("/subscriptions/complete-onboarding", {
        method: "POST"
      })

      if (res && res.quota) {
        syncUserQuota(res.quota, userKey)
      }

      setShowAddItemsModal(false)
      setView("dashboard")
    } catch (err) {
      console.error("Failed to finish setup:", err)
      toastError(err.message || "Failed to finish setup. Please try again.")
      throw err
    } finally {
      isClaimingRewardRef.current = false
    }
  }

  // The pack is paid for and confirmed: on to the shop profile, then the items
  // pricing switched off (lib/features.js): the Pricing page (a link, the /pricing address) opens Home instead
  useEffect(() => {
    if (!PLANS_UI && view === "pricing") setView("dashboard")
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [view])

  const handlePlanPurchased = () => {
    setShowPlanGate(false)
    if (planGateRenew) { setPlanGateRenew(false); return } // renewed: back to work, setup was finished long ago
    setShowShopOnboarding(true)
  }

  // Yearly plans: what the plan unlocks (khata, stock, ...) arrives with the plan details; the screens are drawn again
  // when it changes, so e.g. the Khata link goes away for Plan A at once
  const [, setPlanKey] = useState("")
  useEffect(() => {
    if (!PLANS_ENABLED) return undefined
    const onQuota = (e) => {
      const ent = e?.detail?.quota?.entitlements
      if (ent) setPlanKey(`${ent.tier}:${ent.khata}:${ent.inventory}:${ent.history}:${ent.needs_plan}`)
    }
    window.addEventListener("slipzo-quota-update", onQuota)
    return () => window.removeEventListener("slipzo-quota-update", onQuota)
  }, [])

  // Yearly plans: the API answered "choose a plan first" / "your plan has ended" (lib/utils.js call), or the plan's
  // details say so: the plan step opens. Workers cannot buy; the owner sees it on their own phone.
  useEffect(() => {
    if (!PLANS_ENABLED || !user || user.staff_of) return undefined
    const open = (expired) => {
      setPlanGateRenew(Boolean(expired) && Number(user?.onboarding_reward_claimed || 0) >= 1)
      setShowPlanGate(true)
    }
    const onRequired = (e) => open(e?.detail?.code === "PLAN_EXPIRED")
    const onQuota = (e) => {
      const ent = e?.detail?.quota?.entitlements
      if (ent && ent.needs_plan) open(ent.expired)
    }
    window.addEventListener("slipzo-plan-required", onRequired)
    window.addEventListener("slipzo-quota-update", onQuota)
    return () => {
      window.removeEventListener("slipzo-plan-required", onRequired)
      window.removeEventListener("slipzo-quota-update", onQuota)
    }
  }, [user])

  const handleViewPlansFromExpiry = () => {
    setShowFreeRewardExpiredModal(false)
    setView("pricing")
  }

  const handleCloseExpiryModal = () => {
    setShowFreeRewardExpiredModal(false)
    const userKey = user?.email || user?.id
    if (userKey) {
      sessionStorage.setItem(`slipzo_free_expiry_dismissed_${userKey}`, "true")
    }
  }

  const navigationHistoryRef = useRef([])
  const currentViewRef = useRef(view)

  useEffect(() => {
    currentViewRef.current = view
  }, [view])

  // Khata book is for cafe / tea / snack shops: signed out it asks to sign in, another kind of shop goes to Home
  // (once the shop is known)
  useEffect(() => {
    if (view !== "khata") return
    if (!user) { handleOpenAuth(false); return }
    if (cachedShop?.business_type !== undefined && !hasKhata) switchView("dashboard")
  }, [view, user, hasKhata]) // eslint-disable-line react-hooks/exhaustive-deps

  // the GST report (Plan B / C) asks a signed-out visitor to sign in
  useEffect(() => {
    if ((view === "gst" || view === "branches" || view === "salary" || view === "attendance" || view === "expenses") && !user) handleOpenAuth(false)
  }, [view, user]) // eslint-disable-line react-hooks/exhaustive-deps

  // a page with unsaved changes (Shop profile) asks before it is left
  const setView = (newView) => {
    if (newView !== currentViewRef.current && hasLeaveGuard()) {
      confirmLeave(() => switchView(newView))
      return
    }
    switchView(newView)
  }

  const switchView = (newView) => {
    setViewState((prevView) => {
      if (prevView && prevView !== newView) {
        navigationHistoryRef.current.push(prevView)
      }
      return newView
    })
    if (typeof window !== "undefined") {
      const targetPath = viewToPath(newView)
      // an admin page link (/admin/users, /admin/errors…) stays as it is: the dashboard opens that page
      const onAdminPage = newView === "admin_dashboard" && /^\/admin\/(?!login\b)[a-z-]+/i.test(window.location.pathname)
      if (targetPath && !onAdminPage && window.location.pathname !== targetPath) {
        window.history.pushState({ view: newView }, "", targetPath + window.location.search)
      }
    }
  }

  const handleOpenAuth = (register = false) => {
    // Warm up the plan step while the sign-up form is open so it appears instantly afterwards
    if (register) import("./components/PlanGate").catch(() => {})
    setIsRegister(register)
    setShowAuth(true)
  }

  const handleCloseAuth = () => {
    setShowAuth(false)
    if (typeof window !== "undefined" && isAuthPath(window.location.pathname)) {
      window.history.replaceState({ view: currentViewRef.current || "dashboard" }, "", "/" + window.location.search)
    }
  }

  const checkShopSetupNeeded = async (userData) => {
    const userKey = userData?.email || userData?.id
    if (!userKey) return
    // Workers use the owner's shop, which is the owner's to set up
    if (userData?.staff_of) return

    const firstTimeDone = localStorage.getItem(`slipzo_first_time_onboarding_${userKey}`) === "true"
    const isRewardClaimed = Number(userData?.onboarding_reward_claimed || 0) >= 1

    // If user has already claimed reward or completed onboarding, keep all onboarding modals closed
    if (firstTimeDone || isRewardClaimed) {
      setShowShopOnboarding(false)
      setShowAddItemsModal(false)
      localStorage.setItem(`slipzo_first_time_onboarding_${userKey}`, "true")
      localStorage.removeItem(`slipzo_onboarding_in_progress_${userKey}`)
      return
    }

    const isOnboardingInProgress = localStorage.getItem(`slipzo_onboarding_in_progress_${userKey}`) === "true"

    try {
      const shopData = await call("/shop")
      const isComplete = Boolean(
        shopData &&
        shopData.name &&
        shopData.name.trim() &&
        shopData.phone &&
        shopData.phone.trim() &&
        shopData.address &&
        shopData.address.trim()
      )

      // A brand new account (nothing bought, reward not claimed) has to pick a plan before anything else
      let needsPlan = false
      if (isOnboardingInProgress || !isComplete) {
        try {
          const subRes = await call("/subscriptions/my")
          const q = subRes?.quota
          // pricing switched off (lib/features.js): nobody has to choose a plan
          needsPlan = (PRICING_ENABLED && Boolean(q && q.isFreeTier && !q.onboardingRewardClaimed))
            // yearly plans: an account made after the plans were added buys one first
            || (PLANS_ENABLED && Boolean(q?.entitlements?.needs_plan))
        } catch (_) {}
      }

      if (needsPlan) {
        setShowPlanGate(true)
        setShowShopOnboarding(false)
        setShowAddItemsModal(false)
      } else if (!isComplete) {
        // STATE 2: Shop profile is incomplete: show shop profile popup
        setShowPlanGate(false)
        setShowShopOnboarding(true)
        setShowAddItemsModal(false)
      } else if (isOnboardingInProgress) {
        // STATE 3: Shop profile is complete, but onboarding is in progress: show Add Items modal
        setShowShopOnboarding(false)
        setShowAddItemsModal(true)
      } else {
        // Existing user with complete profile: finish onboarding
        setShowShopOnboarding(false)
        setShowAddItemsModal(false)
        localStorage.setItem(`slipzo_first_time_onboarding_${userKey}`, "true")
      }
    } catch (err) {
      console.warn('⚠️ Shop info check:', err.message)
      if (isOnboardingInProgress) {
        setShowShopOnboarding(true)
      } else {
        setShowShopOnboarding(false)
      }
    }
  }

  const checkAdminAuth = async () => {
    const savedToken = localStorage.getItem("slipzo_admin_token")
    if (!savedToken) {
      setIsAdminChecking(false)
      setView("admin_login")
      setChecking(false)
      return
    }

    try {
      const res = await call("/admin/me", {
        headers: { Authorization: `Bearer ${savedToken}` }
      })
      if (res && (res.admin || (res.user && res.user.is_admin))) {
        setAdminUser(res.admin || res.user)
        setAdminToken(savedToken)
        setView("admin_dashboard")
      } else {
        localStorage.removeItem("slipzo_admin_token")
        setView("admin_login")
      }
    } catch (err) {
      console.error("Admin verification failed:", err)
      localStorage.removeItem("slipzo_admin_token")
      setView("admin_login")
    } finally {
      setIsAdminChecking(false)
      setChecking(false)
    }
  }

  const checkUserAuth = async () => {
    const clearUnauthSession = () => {
      localStorage.removeItem("slipzo_user_info")
      setUser(null)
      const nextView = publicViewFromPath()
      if (typeof window !== "undefined" && isAuthPath(window.location.pathname)) {
        setViewState(nextView)
      } else {
        setView(nextView)
      }
    }

    // The three questions are asked at the same time instead of one after the other
    let hasToken = false
    try { hasToken = Boolean(localStorage.getItem("slipzo_token")) } catch (_) {}
    const quotaPromise = hasToken ? call("/subscriptions/my", { noCache: true }).catch(() => null) : null
    if (hasToken && knownUser) {
      prefetchTodayAnalytics()
      syncShopContext(knownUser)
    }

    try {
      console.log('🔐 Checking user authentication...')
      const userData = await call("/auth/me", { noCache: true })
      console.log('✅ User authenticated:', userData)
      if (userData && (userData.id || userData.email)) {
        let prevUser = null
        try {
          const prevRaw = localStorage.getItem("slipzo_user_info")
          if (prevRaw) prevUser = JSON.parse(prevRaw)
        } catch (_) {}
        const shopKey = (u) => (u?.staff_of ? String(u.staff_of.shop_id || u.staff_of.shop_name || "staff") : "")
        const staffChanged = Boolean(prevUser) && shopKey(prevUser) !== shopKey(userData)
        if (prevUser && (String(prevUser.id || "") !== String(userData.id || "") || staffChanged)) {
          clearApiCache()
        }
        localStorage.setItem("slipzo_user_info", JSON.stringify(userData))
        if (staffChanged && typeof window !== "undefined") {
          window.dispatchEvent(new CustomEvent("slipzo_staff_changed", { detail: userData }))
        }
        // Remove legacy un-scoped keys if present from previous builds
        localStorage.removeItem("slipzo_active_plan")
        localStorage.removeItem("slipzo_free_print_count")

        const userKey = userData.email || userData.id

        // Home page numbers start loading now, while the account is still being checked
        prefetchTodayAnalytics()

        // Sync subscription quota from DB backend
        const saveQuota = (quotaPromise || call("/subscriptions/my"))
          .then((subRes) => { if (subRes && subRes.quota) syncUserQuota(subRes.quota, userKey) })
          .catch((subErr) => console.warn("Could not sync DB subscriptions:", subErr))

        if (knownUser && String(knownUser.id) === String(userData.id)) {
          // already on screen: only what changed is updated, and the person stays on the page they are on
          if (JSON.stringify(knownUser) !== JSON.stringify(userData)) setUser(userData)
          await saveQuota
          return
        }
        // a first start, or another account: it needs its shop before anything is shown
        const shopPromise = syncShopContext(userData)
        await saveQuota

        setUser(userData)
        const currentUrlView = pathToView(window.location.pathname)
        if (currentUrlView) {
          setView(currentUrlView)
        } else {
          setView("dashboard")
        }
        // Wait for the answer (the loader stays up) so the dashboard never flashes before the plan or setup screen
        await Promise.all([
          shopPromise,
          withTimeout(checkShopSetupNeeded(userData), 8000)
        ])
      } else {
        console.log('❌ Invalid user data returned:', userData)
        clearUnauthSession()
      }
    } catch (err) {
      console.log('❌ Not authenticated:', err.message)
      // No internet or a slow server is not a sign out: someone who was signed in stays in the app
      if (knownUser && err?.status !== 401 && err?.status !== 403) return
      clearUnauthSession()
    } finally {
      setChecking(false)
    }
  }

  // Safety nets: if the server is slow or cannot be reached, the big loader gives way after a while instead of staying forever
  useEffect(() => {
    if (!checking) return undefined
    const timer = setTimeout(() => setChecking(false), 25000)
    return () => clearTimeout(timer)
  }, [checking])
  useEffect(() => {
    if (!resolvingSetup) return undefined
    const timer = setTimeout(() => setResolvingSetup(false), 12000)
    return () => clearTimeout(timer)
  }, [resolvingSetup])

  const userRef = useRef(user)
  useEffect(() => {
    userRef.current = user
  }, [user])

  useEffect(() => {
    const path = window.location.pathname
    if (path === "/admin/login" || path === "/admin" || path.startsWith("/admin/")) {
      checkAdminAuth()
    } else {
      checkUserAuth()
    }

    const handleUnauthorized = () => {
      resetPrinterSession()
      setUser(null)
      // an admin whose access was removed or turned off goes back to the admin sign-in
      if (window.location.pathname.startsWith("/admin")) setAdminUser(null)
      localStorage.removeItem("slipzo_user_info")
      localStorage.removeItem("slipzo_token")
    }

    const handlePopState = () => {
      const p = window.location.pathname
      if (!p.startsWith("/admin")) {
        if (!userRef.current) {
          if (isLoginPath(p)) {
            setIsRegister(false)
            setShowAuth(true)
            return
          }
          if (isRegisterPath(p)) {
            setIsRegister(true)
            setShowAuth(true)
            return
          }
          setShowAuth(false)
        }
        const matched = pathToView(p)
        if (matched && matched !== currentViewRef.current && hasLeaveGuard()) {
          // unsaved changes: stay on this page (put its address back) until the person decides
          const here = currentViewRef.current
          const herePath = viewToPath(here)
          if (herePath) window.history.pushState({ view: here }, "", herePath + window.location.search)
          confirmLeave(() => {
            if (window.location.pathname !== p) window.history.pushState({ view: matched }, "", p + window.location.search)
            setViewState(matched)
          })
          return
        }
        if (matched) {
          if (navigationHistoryRef.current.length > 0) {
            navigationHistoryRef.current.pop()
          }
          setViewState(matched)
        }
      }
    }

    const handleShowExpiry = (e) => {
      if (!PRICING_ENABLED) return // pricing switched off: no "free prints used up" screen
      const currentUser = userRef.current
      const userKey = currentUser?.email || currentUser?.id
      const isForced = !!e?.detail?.force

      if (e?.detail?.quota) {
        syncUserQuota(e.detail.quota, userKey)
      }

      if (!isForced && userKey && sessionStorage.getItem(`slipzo_free_expiry_dismissed_${userKey}`)) {
        return
      }

      if (isForced) {
        setShowFreeRewardExpiredModal(true)
        return
      }

      const plan = getActivePlanDetails(userKey)
      if (plan && plan.isFreeTier && Number(plan.printsRemaining) <= 0) {
        setShowFreeRewardExpiredModal(true)
      }
    }

    let lastLowToastTime = 0
    let lastLowToastCount = -1
    const handleLowPrints = (e) => {
      if (!PRICING_ENABLED) return // pricing switched off: no low-prints reminders
      const rem = Number(e.detail?.printsRemaining)
      if (Number.isFinite(rem) && rem <= 10 && rem > 0) {
        const now = Date.now()
        if (now - lastLowToastTime < 3000 && lastLowToastCount === rem) return
        lastLowToastTime = now
        lastLowToastCount = rem

        if (rem === 10) {
          toastWarning?.(i18n.t("bills.lowPrintsTenToast", "Reminder: Only last 10 prints remaining in your plan! Please recharge soon."))
        } else {
          toastWarning?.(i18n.t("bills.lowPrintsToast", "Low Print Balance: Only {{n}} prints left in your plan. Recharge soon!", { n: rem }))
        }
      }
    }

    let lastExpiryToastTime = 0
    let lastExpiryToastDay = null
    const handlePlanExpiry = (e) => {
      if (!PLANS_UI) return // pricing switched off: no plan expiry reminders
      const q = e.detail?.quota || {}
      const days = Number(q.daysRemaining)
      const isExpired = Boolean(q.isExpired)
      const planName = q.planName || "plan"
      const now = Date.now()
      if (now - lastExpiryToastTime < 3000 && lastExpiryToastDay === days) return
      lastExpiryToastTime = now
      lastExpiryToastDay = days

      // Realtime Toast Alert (Jio/Airtel style)
      if (isExpired || days < 0) {
        toastError?.(i18n.t("expiry.expiredToast", "Your {{plan}} has expired. Please recharge to continue.", { plan: planName }))
      } else if (days === 0) {
        toastWarning?.(i18n.t("expiry.todayToast", "🚨 Final Alert: Your {{plan}} expires today! Renew now to avoid interruption.", { plan: planName }))
      } else if (days === 1) {
        toastWarning?.(i18n.t("expiry.day1Toast", "🔴 Urgent: Last 1 day remaining! Your {{plan}} expires tomorrow.", { plan: planName }))
      } else if (days === 2) {
        toastWarning?.(i18n.t("expiry.day2Toast", "🟠 Alert: Only 2 days left in your {{plan}}. Renew your plan today.", { plan: planName }))
      } else if (days <= 3) {
        toastWarning?.(i18n.t("expiry.day3Toast", "🟡 Reminder: Only {{n}} days left in your {{plan}}. Recharge now to enjoy uninterrupted billing.", { n: days, plan: planName }))
      }

      // SweetAlert2 Modal Popup (once per day/session per user)
      const currentUser = userRef.current
      const userKey = e.detail?.userKey || currentUser?.email || currentUser?.id || "guest"
      const swalKey = `slipzo_expiry_popup_day_${days}_${userKey}`
      if (!sessionStorage.getItem(swalKey)) {
        sessionStorage.setItem(swalKey, "1")
        const title = isExpired
          ? i18n.t("expiry.swalTitleExpired", "Subscription Expired")
          : (days === 0
              ? i18n.t("expiry.swalTitleToday", "Plan Expires Today!")
              : (days === 1
                  ? i18n.t("expiry.swalTitleDay1", "Last 1 Day Remaining!")
                  : i18n.t("expiry.swalTitleDays", "Plan Validity Reminder ({{n}} Days Left)", { n: days })))
        const text = isExpired
          ? i18n.t("expiry.swalTextExpired", "Your {{plan}} has expired. Renew today to keep generating and printing bills without disruption.", { plan: planName })
          : (days === 0
              ? i18n.t("expiry.swalTextToday", "Your {{plan}} will expire by end of today. Recharge now for uninterrupted billing services.", { plan: planName })
              : (days === 1
                  ? i18n.t("expiry.swalTextDay1", "Urgent reminder: Only 1 day remaining in your {{plan}}. Avoid service disruption by renewing now.", { plan: planName })
                  : i18n.t("expiry.swalTextDays", "Your {{plan}} will expire in {{n}} days. Recharge now to enjoy continuous billing benefits.", { n: days, plan: planName })))

        Swal.fire({
          title,
          text,
          icon: isExpired || days <= 1 ? "error" : "warning",
          showCancelButton: true,
          confirmButtonText: i18n.t("expiry.renewBtn", "Recharge Now"),
          cancelButtonText: i18n.t("common.later", "Remind Me Later"),
          confirmButtonColor: "#0284c7"
        }).then((res) => {
          if (res.isConfirmed) {
            setView("pricing")
          }
        })
      }
    }

    window.addEventListener("slipzo_auth_unauthorized", handleUnauthorized)
    window.addEventListener("popstate", handlePopState)
    window.addEventListener("slipzo-show-free-reward-expired", handleShowExpiry)
    window.addEventListener("slipzo-low-prints-reminder", handleLowPrints)
    window.addEventListener("slipzo-plan-expiry-reminder", handlePlanExpiry)
    return () => {
      window.removeEventListener("slipzo_auth_unauthorized", handleUnauthorized)
      window.removeEventListener("popstate", handlePopState)
      window.removeEventListener("slipzo-show-free-reward-expired", handleShowExpiry)
      window.removeEventListener("slipzo-low-prints-reminder", handleLowPrints)
      window.removeEventListener("slipzo-plan-expiry-reminder", handlePlanExpiry)
    }
  }, [toastWarning, toastError])

  const modalStatesRef = useRef({
    showAuth,
    showFirstWelcome,
    showPlanGate,
    showShopOnboarding,
    showAddItemsModal,
    showFreeRewardExpiredModal
  })

  useEffect(() => {
    modalStatesRef.current = {
      showAuth,
      showFirstWelcome,
      showPlanGate,
      showShopOnboarding,
      showAddItemsModal,
      showFreeRewardExpiredModal
    }
  }, [showAuth, showFirstWelcome, showPlanGate, showShopOnboarding, showAddItemsModal, showFreeRewardExpiredModal])

  useEffect(() => {
    let removeListenerFunc = null

    const setupCapacitorBackButton = async () => {
      try {
        const listener = await CapApp.addListener('backButton', () => {
          const {
            showAuth: authOpen,
            showFirstWelcome: firstWelcomeOpen,
            showPlanGate: planGateOpen,
            showShopOnboarding: shopOnboardingOpen,
            showAddItemsModal: addItemsOpen,
            showFreeRewardExpiredModal: expiryOpen
          } = modalStatesRef.current

          // 1. Close top-level App modals if open
          if (authOpen) {
            handleCloseAuth()
            return
          }
          if (firstWelcomeOpen) {
            setShowFirstWelcome(false)
            return
          }
          // The plan step cannot be backed out of
          if (planGateOpen) return
          if (expiryOpen) {
            setShowFreeRewardExpiredModal(false)
            return
          }
          if (addItemsOpen) {
            setShowAddItemsModal(false)
            return
          }
          if (shopOnboardingOpen) {
            setShowShopOnboarding(false)
            return
          }

          // 2. Dispatch custom event so active child views/modals can handle the back press first
          const customBackEvent = new CustomEvent("slipzo_handle_back_button", { cancelable: true })
          const defaultPrevented = !window.dispatchEvent(customBackEvent)
          if (defaultPrevented) return

          // unsaved changes on this page (Shop profile): ask first, then go back
          if (hasLeaveGuard() && (navigationHistoryRef.current.length > 0 || currentViewRef.current !== "dashboard")) {
            confirmLeave(() => {
              const previousView = navigationHistoryRef.current.pop() || "dashboard"
              const targetPath = viewToPath(previousView)
              if (targetPath) window.history.replaceState({ view: previousView }, "", targetPath)
              setViewState(previousView)
            })
            return
          }

          // 3. Redirect to last visited page from history stack if available
          if (navigationHistoryRef.current.length > 0) {
            const previousView = navigationHistoryRef.current.pop()
            const targetPath = viewToPath(previousView)
            if (targetPath) {
              window.history.replaceState({ view: previousView }, "", targetPath)
            }
            setViewState(previousView)
            return
          }

          // 4. If current view is not dashboard/overview, redirect back to dashboard
          if (currentViewRef.current !== "dashboard") {
            const targetPath = viewToPath("dashboard")
            if (targetPath) {
              window.history.replaceState({ view: "dashboard" }, "", targetPath)
            }
            setViewState("dashboard")
            return
          }

          // 5. If already on dashboard with no history left, minimize/exit the app
          CapApp.minimizeApp().catch(() => CapApp.exitApp())
        })
        removeListenerFunc = () => listener.remove()
      } catch (err) {
        // Ignored on web browser where native Capacitor App plugin is not active
      }
    }

    setupCapacitorBackButton()

    return () => {
      if (removeListenerFunc) removeListenerFunc()
    }
  }, [])

  // every page opens at its top (also when the page's own box is what scrolls), before it is drawn
  useLayoutEffect(() => { scrollPageToTop() }, [view])

  useEffect(() => {
    if (view === "customers") {
      setView("dashboard")
    }
  }, [view])

  const loggingOutRef = useRef(false)

  // Push notifications (Android app):
  // 1. Ask for permission & register with FCM as soon as app starts (even on first launch)
  useEffect(() => {
    initPush()
  }, [])

  // History's lists are kept up to date in the background: a while after the app opens, and after every bill
  useEffect(() => {
    if (!user?.id) return undefined
    refreshKnownBillsSoon(3000)
    const onBill = () => refreshKnownBillsSoon()
    window.addEventListener("slipzo_bill_saved", onBill)
    window.addEventListener("slipzo_bill_printed", onBill)
    return () => {
      window.removeEventListener("slipzo_bill_saved", onBill)
      window.removeEventListener("slipzo_bill_printed", onBill)
    }
  }, [user?.id])

  // Several people print for one shop: the print balance follows the other devices, prints whose report could not be
  // sent are sent again, and a worker who was added, removed or moved to another shop gets the right shop's data
  useEffect(() => {
    if (!user?.id) return undefined
    let alive = true
    let checkingShop = false
    const checkShop = async () => {
      if (checkingShop) return
      checkingShop = true
      try {
        const me = await call("/auth/me", { noCache: true, isRevalidation: true })
        if (!alive || !me?.id || String(me.id) !== String(user.id)) return
        const now = me.staff_of ? String(me.staff_of.shop_id || "") : String(me.id)
        if (!now || now === actingShopId()) return
        // everything on screen belongs to another shop now: start again with the right one
        clearApiCache()
        localStorage.setItem("slipzo_user_info", JSON.stringify(me))
        await Swal.fire({
          icon: "info",
          title: i18n.t("workers.shopChangedTitle", "Your shop has changed"),
          text: me.staff_of
            ? i18n.t("workers.nowWorkingFor", "You are now billing for {{shop}}.", { shop: me.staff_of.shop_name })
            : i18n.t("workers.backToOwn", "You no longer bill for the other shop. Your own shop is open now."),
          confirmButtonText: i18n.t("multi.ok", "OK"),
          confirmButtonColor: "#0284c7",
          allowOutsideClick: false
        })
        window.location.replace("/overview")
      } catch (_) { /* no connection: checked again later */ } finally {
        checkingShop = false
      }
    }
    let lastRun = 0
    const refresh = async () => {
      if (document.visibilityState !== "visible" || Date.now() - lastRun < 5000) return
      lastRun = Date.now()
      sendPrintReports()
      const mine = await call("/subscriptions/my", { noCache: true, isRevalidation: true }).catch(() => null)
      if (!alive || !mine) return
      const acting = actingShopId()
      if (mine.acting_shop && acting && String(mine.acting_shop) !== acting) {
        checkShop()
        return
      }
      const key = user.email || user.id
      const known = getActivePlanDetails(key)
      const q = mine.quota
      if (q && (Number(q.printsRemaining) !== Number(known.printsRemaining) || Number(q.usedPrints) !== Number(known.usedPrints) || Number(q.totalPrints) !== Number(known.totalPrints) || (q.expiresAt || null) !== (known.expiresAt || null))) {
        syncUserQuota(q, key)
      }
    }
    const first = setTimeout(sendPrintReports, 4000)
    const timer = setInterval(refresh, 45000)
    const onOnline = () => { lastRun = 0; refresh() }
    document.addEventListener("visibilitychange", refresh)
    window.addEventListener("online", onOnline)
    window.addEventListener("slipzo_shop_changed", checkShop)
    return () => {
      alive = false
      clearTimeout(first)
      clearInterval(timer)
      document.removeEventListener("visibilitychange", refresh)
      window.removeEventListener("online", onOnline)
      window.removeEventListener("slipzo_shop_changed", checkShop)
    }
  }, [user?.id, user?.email])

  // 2. Associate phone token with user account once someone is signed in
  useEffect(() => {
    if (user?.id) {
      initPush()
      syncPushToken()
    }
  }, [user?.id])

  useEffect(() => {
    const PUSH_VIEWS = new Set(["pricing", "dashboard", "history", "menu", "shop", "bills", "products"])
    const onOpen = (e) => {
      const view = e?.detail?.view
      if (view && PUSH_VIEWS.has(view) && userRef.current) setView(view)
    }
    const onReceived = (e) => {
      const { title, body } = e?.detail || {}
      if (title || body) toastInfo?.([title, body].filter(Boolean).join(": "), 7000)
    }
    window.addEventListener("slipzo_push_open", onOpen)
    window.addEventListener("slipzo_push_received", onReceived)
    return () => {
      window.removeEventListener("slipzo_push_open", onOpen)
      window.removeEventListener("slipzo_push_received", onReceived)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [toastInfo])

  // Signing out happens on the phone straight away. The server is told in the background, so a slow or missing
  // connection can never leave the person stuck on the screen (or signed back in later).
  const handleLogout = () => {
    if (loggingOutRef.current) return
    loggingOutRef.current = true

    let token = null
    try { token = localStorage.getItem("slipzo_token") } catch (e) {}
    // this phone stops getting push notifications for the account
    stopPush(token)
    try {
      call("/auth/logout", {
        method: "POST",
        timeout: 8000,
        headers: token ? { Authorization: `Bearer ${token}` } : {}
      }).catch((err) => console.warn("Backend logout endpoint warning:", err))
    } catch (err) {
      console.warn("Backend logout endpoint warning:", err)
    }

    try {
      localStorage.removeItem("slipzo_user_info")
      localStorage.removeItem("slipzo_token")
      localStorage.removeItem("slipzo_admin_token")
      localStorage.removeItem("slipzo_pending_payment")
      sessionStorage.clear()
      clearApiCache()
    } catch (e) {}
    resetPrinterSession()

    setUser(null)
    setIsRegister(false)
    setShowAuth(true)
    setShowFirstWelcome(false)
    setShowPlanGate(false)
    setShowShopOnboarding(false)
    setShowAddItemsModal(false)
    setShowFreeRewardExpiredModal(false)
    setResolvingSetup(false)
    setSelectedBillId(null)
    setCachedShop({})
    navigationHistoryRef.current = []
    setViewState("dashboard")
    if (typeof window !== "undefined") {
      if (window.location.pathname.toLowerCase() !== "/login") {
        window.history.replaceState({ view: "dashboard" }, "", "/login" + window.location.search)
      }
      window.dispatchEvent(new CustomEvent("slipzo-quota-update"))
    }

    setTimeout(() => { loggingOutRef.current = false }, 1000)
  }

  const handleLogin = async (userData, isNewUser = false) => {
    clearApiCache()
    setCachedShop({})
    try {
      const { token: _ignoredToken, ...userWithoutToken } = userData || {}
      localStorage.setItem("slipzo_user_info", JSON.stringify(userWithoutToken))
    } catch (_) {}

    if (!userData?.staff_of && userData?.shop?.business_type && !activeBranch()) {
      applyShopContext(userData.shop)
    }

    // A new account goes straight to the plan step, before anything else is awaited, so the dashboard never shows first.
    // A returning account sees the loader while we check whether it still has the plan or setup to finish.
    setShowFirstWelcome(isNewUser && isNativeApp)
    if (isNewUser) {
      // pricing switched off (lib/features.js): a new account goes straight to the shop profile step
      setShowPlanGate(PLANS_UI)
      setShowShopOnboarding(!PLANS_UI)
      setShowAddItemsModal(false)
    } else {
      setResolvingSetup(true)
    }
    setUser(userData)
    setView("dashboard")
    setShowAuth(false)
    const userKey = userData?.email || userData?.id

    // Home page numbers start loading now, together with the account checks below (not after them)
    if (!isNewUser) prefetchTodayAnalytics()

    // the plan check runs alongside the shop checks instead of before them
    const planSync = call("/subscriptions/my", { noCache: true })
      .then((subRes) => { if (subRes && subRes.quota) syncUserQuota(subRes.quota, userKey) })
      .catch((subErr) => console.warn("Could not sync DB subscriptions on login:", subErr))
    if (isNewUser) await planSync

    if (isNewUser) {
      if (userKey) {
        localStorage.setItem(`slipzo_onboarding_in_progress_${userKey}`, "true")
        localStorage.removeItem(`slipzo_first_time_onboarding_${userKey}`)
      }
      // Plan first, then the shop profile and the items
      syncShopContext(userData)
    } else {
      setShowPlanGate(false)
      setShowShopOnboarding(false)
      setShowAddItemsModal(false)
      if (Number(userData?.onboarding_reward_claimed || 0) >= 1 && userKey) {
        localStorage.setItem(`slipzo_first_time_onboarding_${userKey}`, "true")
      }
      // Someone who signed up but never paid or finished setup picks up where they stopped (same check as a page reload)
      try {
        await Promise.all([
          planSync,
          syncShopContext(userData),
          withTimeout(checkShopSetupNeeded(userData), 8000)
        ])
      } finally {
        setResolvingSetup(false)
      }
    }
  }

  const requireAuth = (viewName) => {
    if (!user) {
      handleOpenAuth(false)
      return
    }
    setView(viewName)
  }

  const handleAdminLoginSuccess = (adminData, token) => {
    if (token) {
      localStorage.setItem("slipzo_admin_token", token)
      setAdminToken(token)
    }
    setAdminUser(adminData)
    setView("admin_dashboard")
    window.history.pushState({}, "", "/admin")
  }

  const handleAdminUpdated = (updatedAdmin, newToken) => {
    if (updatedAdmin) setAdminUser(updatedAdmin)
    if (newToken) {
      localStorage.setItem("slipzo_admin_token", newToken)
      setAdminToken(newToken)
    }
  }

  const handleAdminLogout = async () => {
    try {
      await call("/admin/logout", { method: "POST" })
    } catch (err) {}
    localStorage.removeItem("slipzo_admin_token")
    setAdminUser(null)
    setView("admin_login")
    window.history.pushState({}, "", "/admin/login")
  }

  if (checking || (user && resolvingSetup)) {
    return <BrandLoader />
  }

  if (view === "admin_login" || view === "admin") {
    if (adminUser && adminToken) {
      return (
        <Suspense fallback={<PageLoader />}>
          <AdminDashboard admin={adminUser} onLogout={handleAdminLogout} onAdminUpdated={handleAdminUpdated} />
        </Suspense>
      )
    }
    return (
      <Suspense fallback={<PageLoader />}>
        <AdminLogin onLoginSuccess={handleAdminLoginSuccess} onCancel={() => setView("dashboard")} />
      </Suspense>
    )
  }

  if (view === "admin_dashboard") {
    return (
      <Suspense fallback={<PageLoader />}>
        <AdminDashboard admin={adminUser} onLogout={handleAdminLogout} onAdminUpdated={handleAdminUpdated} />
      </Suspense>
    )
  }

  if (!user) {
    if (showAuth) {
      return (
        <ErrorBoundary onGoHome={() => { handleCloseAuth(); setView("dashboard") }}>
          <Suspense fallback={<PageLoader />}>
            <Auth 
              onLogin={handleLogin} 
              onCancel={handleCloseAuth}
              initialRegister={isRegister}
            />
          </Suspense>
          <PwaInstallPrompt />
        </ErrorBoundary>
      )
    }

    // On the public Pricing and Contact pages, anything that needs an account opens sign up instead
    const publicSetView = (target) => {
      if (target === "pricing" || target === "contact" || target === "dashboard" || policyDocByView(target)) setView(target)
      else handleOpenAuth(true)
    }
    const publicSetShowAuth = (open) => (open ? handleOpenAuth(true) : handleCloseAuth())

    const policyDoc = policyDocByView(view)
    if (policyDoc) {
      return (
        <ErrorBoundary onGoHome={() => setView("dashboard")}>
          <Suspense fallback={<PageLoader />}>
            <PublicPageShell
              activeView={view}
              setView={setView}
              onLogin={() => handleOpenAuth(false)}
              onSignUp={() => handleOpenAuth(true)}
            >
              <PolicyPage doc={policyDoc.id} onOpen={setView} onContact={() => setView("contact")} onBack={() => setView("dashboard")} />
            </PublicPageShell>
          </Suspense>
          <PwaInstallPrompt />
        </ErrorBoundary>
      )
    }

    const featurePage = featurePageByView(view)
    if (featurePage) {
      return (
        <ErrorBoundary onGoHome={() => setView("dashboard")}>
          <Suspense fallback={<PageLoader />}>
            <PublicPageShell
              activeView={view}
              setView={setView}
              onLogin={() => handleOpenAuth(false)}
              onSignUp={() => handleOpenAuth(true)}
            >
              <FeaturePage
                page={featurePage}
                onSignUp={() => handleOpenAuth(true)}
                onLogin={() => handleOpenAuth(false)}
                onOpenPage={setView}
                onBack={() => setView("dashboard")}
              />
            </PublicPageShell>
          </Suspense>
          <PwaInstallPrompt />
        </ErrorBoundary>
      )
    }

    if (view === "pricing" && PLANS_UI) {
      return (
        <ErrorBoundary onGoHome={() => setView("dashboard")}>
          <Suspense fallback={<PageLoader />}>
            <PublicPageShell
              activeView="pricing"
              setView={setView}
              onLogin={() => handleOpenAuth(false)}
              onSignUp={() => handleOpenAuth(true)}
            >
              <Pricing setView={publicSetView} setShowAuth={publicSetShowAuth} user={user} />
            </PublicPageShell>
          </Suspense>
          <PwaInstallPrompt />
        </ErrorBoundary>
      )
    }

    if (view === "contact") {
      return (
        <ErrorBoundary onGoHome={() => setView("dashboard")}>
          <Suspense fallback={<PageLoader />}>
            <PublicPageShell
              activeView="contact"
              setView={setView}
              onLogin={() => handleOpenAuth(false)}
              onSignUp={() => handleOpenAuth(true)}
            >
              <Contact setView={publicSetView} setShowAuth={publicSetShowAuth} user={user} />
            </PublicPageShell>
          </Suspense>
          <PwaInstallPrompt />
        </ErrorBoundary>
      )
    }

    return (
      <ErrorBoundary onGoHome={() => setView("dashboard")}>
        <Suspense fallback={<PageLoader />}>
          {desktopWeb ? (
            <DesktopLanding
              onLogin={() => handleOpenAuth(false)}
              onSignUp={() => handleOpenAuth(true)}
              onNavigate={setView}
            />
          ) : (
            <WelcomeOnboarding
              onLogin={() => handleOpenAuth(false)}
              onSignUp={() => handleOpenAuth(true)}
              onNavigate={setView}
            />
          )}
        </Suspense>
        <PwaInstallPrompt />
      </ErrorBoundary>
    )
  }

  // Protected routes - only accessible when logged in.
  // Pricing and Contact us stay inside the app (with the sidebar) for a signed-in user; only visitors get them as separate public pages.
  return (
    <>
      <Shell
      user={user}
      shop={cachedShop}
      view={view}
      setView={setView}
      onLogout={handleLogout}
      requireAuth={requireAuth}
      deferPrinterPrompt={showFirstWelcome || (PLANS_UI && showPlanGate) || showShopOnboarding || showAddItemsModal}
    >
      <ErrorBoundary onGoHome={() => setView("dashboard")} onReset={() => setView("dashboard")}>
       <Suspense fallback={<PageLoader />}>
        {view === "dashboard" && <Dashboard setView={setView} setSelectedBillId={setSelectedBillId} requireAuth={requireAuth} user={user} />}
        {featurePageByView(view) && (
          <FeaturePage
            page={featurePageByView(view)}
            signedIn
            onSignUp={() => setView("dashboard")}
            onOpenPage={setView}
            onBack={() => setView("dashboard")}
          />
        )}
        {view === "templates" && <Templates setView={setView} requireAuth={requireAuth} user={user} />}
        {(view === "tables" || (view === "bills" && isHotel)) && (
          <TableManagement
            user={user}
            setView={setView}
            setSelectedBillId={setSelectedBillId}
            requireAuth={requireAuth}
            shop={cachedShop}
          />
        )}
        {(view === "bills" && !isHotel) && (
          <Bill setView={setView} setSelectedBillId={setSelectedBillId} requireAuth={requireAuth} user={user} />
        )}
        {view === "menu" && <ShopMenu setView={setView} requireAuth={requireAuth} user={user} />}
        {view === "products" && <Products setView={setView} requireAuth={requireAuth} user={user} />}
        {view === "khata" && user && hasKhata && <KhataBook user={user} shop={cachedShop} />}
        {view === "gst" && user && <GstReport user={user} />}
        {view === "branches" && user && <Branches user={user} />}
        {view === "salary" && user && <Salary user={user} setView={setView} />}
        {view === "attendance" && user && <Attendance user={user} setView={setView} />}
        {view === "expenses" && user && <Expenses user={user} />}
        {view === "history" && (
          <History
            setView={setView}
            setSelectedBillId={setSelectedBillId}
            requireAuth={requireAuth}
            user={user}
          />
        )}
        {view === "shop" && <Shop requireAuth={requireAuth} user={user} setView={setView} />}
        {view === "pricing" && PLANS_UI && <Pricing setView={setView} setShowAuth={setShowAuth} user={user} />}
        {view === "contact" && <Contact setView={setView} setShowAuth={setShowAuth} user={user} />}
        {view === "guide" && <UserGuide setView={setView} user={user} />}
        {policyDocByView(view) && (
          <PolicyPage doc={policyDocByView(view).id} onOpen={setView} onContact={() => setView("contact")} onBack={() => setView("dashboard")} />
        )}
        {view === "reprint" && (
          <Reprint
            billId={selectedBillId}
            setView={setView}
            requireAuth={requireAuth}
            user={user}
          />
        )}
       </Suspense>
      </ErrorBoundary>
    </Shell>
    {/* "Payment collected?" after a bill prints, on every billing screen */}
    <PaymentCollectedPrompt />
    <Suspense fallback={null}>
    {showFirstWelcome && <FirstWelcome name={user?.name} onContinue={() => setShowFirstWelcome(false)} />}
    {PLANS_UI && showPlanGate && !showFirstWelcome && <Suspense fallback={<div style={{ position: "fixed", inset: 0, zIndex: 1055, background: "#eaf6ff" }} />}><PlanGate
      user={user}
      shopName={cachedShop?.name && !String(cachedShop.name).endsWith("'s Shop") ? cachedShop.name : ""}
      onPurchased={handlePlanPurchased}
      onBack={handleLogout}
      renew={planGateRenew}
    /></Suspense>}
    {showShopOnboarding && <ShopOnboardingModal
      isOpen={showShopOnboarding}
      user={user}
      onClose={() => {
        setShowShopOnboarding(false)
      }}
      onComplete={() => {
        setShowShopOnboarding(false)
        if (user?.id) {
          localStorage.setItem(`slipzo_shop_setup_${user.id}`, "true")
        }
        setShowAddItemsModal(true)
      }}
    />}
    {showAddItemsModal && <AddYourItemsModal
      isOpen={showAddItemsModal}
      user={user}
      shop={cachedShop}
      onClose={() => setShowAddItemsModal(false)}
      onContinue={handleCompleteOnboarding}
    />}
    {PRICING_ENABLED && showFreeRewardExpiredModal && <FreeRewardExpiredModal
      isOpen={showFreeRewardExpiredModal}
      onClose={handleCloseExpiryModal}
      onViewPlans={handleViewPlansFromExpiry}
    />}
    </Suspense>
    <PwaInstallPrompt />
  </>
  )
}
