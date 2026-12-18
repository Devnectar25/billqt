import { useState, useEffect, useLayoutEffect, useMemo, useRef } from "react"
import {
  Utensils,
  Search,
  Plus,
  Layers,
  CheckCircle2,
  Clock,
  DollarSign,
  X,
  Sparkles,
  Wallet,
  CheckCheck
} from "lucide-react"
import { useTranslation } from "react-i18next"
import { useDbTranslation } from "../../lib/translator"
import {
  call,
  money,
  saneAmount,
  getCachedData,
  setCachedData,
  getStoredTables,
  saveStoredTables,
  clearStoredTables,
  createDefaultTables,
  getTableDisplayName,
  getCurrentUserKey,
  removeCachedData,
  isNativeApp
} from "../../lib/utils"
import { localMidnight, msUntilMidnight } from "../../lib/todayBills"
import { isRoomShop } from "../../lib/roomLabels"
import { TableCard } from "./TableCard"
import { PendingBillModal } from "./PendingBillModal"
import { TableBilling } from "./TableBilling"
import { ManageTablesModal } from "./ManageTablesModal"
import { TableSetupModal } from "./TableSetupModal"
import { CardSkeleton } from "../common/Skeleton"
import { useToast } from "../common/Toast"
import { VoiceInputButton } from "../common/VoiceInputButton"
import "../../styles/TableManagement.css"

export function TableManagement({
  user,
  setView,
  setSelectedBillId,
  requireAuth,
  shop: initialShop
}) {
  const { t } = useTranslation()
  const { formatNum } = useDbTranslation()
  const { error: toastError, success: toastSuccess } = useToast()

  const [shop, setShop] = useState(() => initialShop || getCachedData("/shop") || {})
  const [tables, setTables] = useState(() => {
    const stored = getStoredTables(user)
    if (Array.isArray(stored) && stored.length > 0) return stored
    const count = Number(shop?.table_count || 10)
    return createDefaultTables(count)
  })

  const [selectedTable, setSelectedTable] = useState(null)
  // a hotel: the same table system, shown as rooms (room charge, food to the room and services on one bill)
  const rooms = isRoomShop(shop) || isRoomShop(initialShop)
  const [openingTableKey, setOpeningTableKey] = useState(null)
  const openTimerRef = useRef(null)

  useEffect(() => {
    return () => {
      if (openTimerRef.current) clearTimeout(openTimerRef.current)
    }
  }, [])

  // Opening a table swaps the grid for the billing screen on the same page, so the page kept its scroll position
  // and the billing screen opened near its bottom. Open it at the top, and come back to the same place in the grid.
  const gridScrollRef = useRef(0)
  const billingOpen = Boolean(selectedTable)
  const wasBillingOpenRef = useRef(false)
  useLayoutEffect(() => {
    if (typeof window === "undefined" || billingOpen === wasBillingOpenRef.current) return
    wasBillingOpenRef.current = billingOpen
    if (billingOpen) {
      window.scrollTo({ top: 0, left: 0, behavior: "instant" })
    } else {
      const y = gridScrollRef.current
      requestAnimationFrame(() => window.scrollTo({ top: y, left: 0, behavior: "instant" }))
    }
  }, [billingOpen])
  const openTable = (tbl) => {
    if (openTimerRef.current) return
    if (typeof window !== "undefined") gridScrollRef.current = window.scrollY || document.documentElement.scrollTop || 0

    const prefersReducedMotion = typeof window !== "undefined"
      && window.matchMedia?.("(prefers-reduced-motion: reduce)")?.matches
    if (prefersReducedMotion) {
      setSelectedTable(tbl)
      return
    }

    const key = String(tbl?.id ?? tbl?.table_number ?? "")
    setOpeningTableKey(key)
    openTimerRef.current = setTimeout(() => {
      openTimerRef.current = null
      setOpeningTableKey(null)
      setSelectedTable(tbl)
    }, 200)
  }
  const [activeFilter, setActiveFilter] = useState("all") // "all" | "available" | "occupied" | "cleaning"
  const [readying, setReadying] = useState(null) // the room or table being marked ready
  const [search, setSearch] = useState("")
  const [loading, setLoading] = useState(true)
  const [isManageModalOpen, setIsManageModalOpen] = useState(false)
  const [isSetupModalOpen, setIsSetupModalOpen] = useState(false)

  // Helper to match table by ID, table_number, or string label (e.g. "table-1", 1, "1", UUID)
  const isTableMatch = (t, identifier) => {
    if (!t || identifier === undefined || identifier === null) return false
    if (String(t.id) === String(identifier)) return true
    if (String(t.table_number) === String(identifier)) return true

    const extractNum = (val) => {
      if (val === undefined || val === null) return null
      if (!isNaN(Number(val))) return Number(val)
      const m = String(val).trim().match(/^table[-_\s]?(\d+)$/i)
      return m ? Number(m[1]) : null
    }

    const idNum = extractNum(identifier)
    const tNum = extractNum(t.table_number)
    if (idNum !== null && tNum !== null && idNum === tNum) return true

    const tIdNum = extractNum(t.id)
    if (idNum !== null && tIdNum !== null && idNum === tIdNum) return true

    return false
  }

  const getTableItems = (tbl) => {
    if (!tbl || !tbl.current_items) return []
    if (Array.isArray(tbl.current_items)) return tbl.current_items
    if (typeof tbl.current_items === "string") {
      try {
        const parsed = JSON.parse(tbl.current_items)
        if (Array.isArray(parsed)) return parsed
      } catch (_) {}
    }
    return []
  }

  const isTableOccupied = (tbl) => {
    if (!tbl) return false
    if (tbl.status === "OCCUPIED") return true
    return getTableItems(tbl).length > 0
  }

  // Load tables from backend
  // printed bills of a room or table that are not paid yet: Credit, without a khata customer, from the last 30 days.
  // Their room or table is shown in amber with a Collect button until the money is taken (Cash / UPI).
  const [pendingBills, setPendingBills] = useState([])
  const [pendingView, setPendingView] = useState(null) // { place, bills, table }: the pending bill shown with its items
  const loadPending = async () => {
    const res = await call("/bills?payment_mode=Credit&is_saved=false&days_limit=30&limit=200", { noCache: true }).catch(() => null)
    const list = Array.isArray(res?.bills) ? res.bills : Array.isArray(res) ? res : []
    // a bill put on a customer's khata carries that customer's name: it is paid on the khata, not pending here
    setPendingBills(list.filter((b) => b?.table_number && !b.customer_id && !String(b.customer_name || "").trim() && /^credit$/i.test(String(b.payment_mode || "").trim())))
  }
  // a room or table with a running order (the same test as its card)
  const hasOrder = (tbl) => {
    let items = tbl?.current_items
    if (typeof items === "string") { try { items = JSON.parse(items) } catch (_) { items = [] } }
    return tbl?.status === "OCCUPIED" || (Array.isArray(items) && items.length > 0)
  }
  const pendingFor = (tbl) => {
    const names = [tbl.name, `Table ${tbl.table_number}`].filter(Boolean).map((n) => String(n).trim().toLowerCase())
    const mine = pendingBills.filter((b) => names.includes(String(b.table_number).trim().toLowerCase()) || isTableMatch(tbl, b.table_number))
    return mine.length ? { total: mine.reduce((s, b) => s + (Number(b.total) || 0), 0), bills: mine } : null
  }
  useEffect(() => {
    if (!user) return undefined
    loadPending()
    // a bill printed, or its payment saved: the amber rooms follow
    const refresh = () => setTimeout(loadPending, 400)
    window.addEventListener("slipzo_bill_printed", refresh)
    window.addEventListener("slipzo_bill_saved", refresh)
    return () => {
      window.removeEventListener("slipzo_bill_printed", refresh)
      window.removeEventListener("slipzo_bill_saved", refresh)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [user?.id])

  // a used room or table, cleaned: ready for the next guest again (saved on the server, so every device sees it)
  const markReady = async (tbl) => {
    const key = tbl.id || tbl.table_number
    setReadying(key)
    try {
      await call(`/restaurant/tables/${encodeURIComponent(key)}/cleaning`, { method: "POST", body: JSON.stringify({ ready: true }) })
      setTables((prev) => {
        const updated = prev.map((x) => ((x.id || x.table_number) === key ? { ...x, needs_cleaning: false, cleaning_since: null } : x))
        saveStoredTables(user, updated)
        return updated
      })
      removeCachedData("/restaurant/tables")
      toastSuccess(t("tables.markedReady", "{{name}} is ready", { name: getTableDisplayName(tbl, t, formatNum) }))
    } catch (err) {
      toastError(err?.detail || err?.message || t("tables.readyFailed", "Could not mark it ready. Please try again."))
    } finally {
      setReadying(null)
    }
  }

  const loadTables = async (bypassCache = false) => {
    try {
      const data = await call("/restaurant/tables", bypassCache ? { noCache: true } : {})
      if (Array.isArray(data) && data.length > 0) {
        setTables((prev) => {
          if (bypassCache) {
            saveStoredTables(user, data)
            return data
          }

          const merged = data.map((remote) => {
            const local = prev.find((p) => isTableMatch(p, remote.id) || isTableMatch(p, remote.table_number))
            if (!local) return remote

            const remoteOcc = isTableOccupied(remote)

            // If remote is not occupied (AVAILABLE with 0 items), remote is authoritative
            if (!remoteOcc) {
              return {
                ...local,
                ...remote,
                status: "AVAILABLE",
                current_items: [],
                total_amount: 0,
                editing_bill_id: null,
                editing_bill_number: null
              }
            }

            return {
              ...local,
              ...remote,
              current_items: getTableItems(remote).length > 0 ? getTableItems(remote) : (local.current_items || [])
            }
          })
          saveStoredTables(user, merged)
          return merged
        })
      }
    } catch (err) {
      console.warn("Could not fetch remote tables, using local state:", err)
    } finally {
      setLoading(false)
    }
  }

  // A new day: tables still holding yesterday's orders are made available on the server (once a day per device),
  // then the list is reloaded. Bills are kept; only the tables are freed.
  const releaseYesterdaysTables = async () => {
    const dayKey = `slipzo_tables_day_${getCurrentUserKey(user)}`
    const day = localMidnight()
    try {
      if (localStorage.getItem(dayKey) === day.toDateString()) return false
    } catch (_) {}
    try {
      await call("/restaurant/tables/release-old", {
        method: "POST",
        body: JSON.stringify({ from: day.toISOString() })
      })
      try { localStorage.setItem(dayKey, day.toDateString()) } catch (_) {}
      removeCachedData("/restaurant/tables")
      return true
    } catch (err) {
      // An older server without this step, or no connection: try again next time
      console.warn("Could not free yesterday's tables:", err)
      return false
    }
  }

  useEffect(() => {
    loadTables()
    releaseYesterdaysTables().then((released) => { if (released) loadTables(true) })

    // At midnight, free yesterday's tables even if this screen stays open
    let midnightTimer = null
    const scheduleMidnight = () => {
      midnightTimer = setTimeout(() => {
        releaseYesterdaysTables().then(() => loadTables(true))
        scheduleMidnight()
      }, msUntilMidnight() + 1000)
    }
    scheduleMidnight()

    const handleShopUpdate = (e) => {
      if (e?.detail) {
        const newShop = e.detail
        // If business category changed, reset all local tables to clean state
        if (shop?.business_type && newShop?.business_type && shop.business_type !== newShop.business_type) {
          const freshList = createDefaultTables(newShop?.table_count || 10)
          setTables(freshList)
          setSelectedTable(null)
          clearStoredTables(user)
          saveStoredTables(user, freshList)
          loadTables(true)
        }
        setShop(newShop)
      }
    }

    const handleTablesReset = (e) => {
      const freshList = e?.detail?.tables || createDefaultTables(e?.detail?.table_count || shop?.table_count || 10)
      setTables(freshList)
      setSelectedTable(null)
      saveStoredTables(user, freshList)
      loadTables(true)
    }

    const handleBillPrinted = (e) => {
      const tableLabel = e?.detail?.table_number || e?.detail?.table || e?.detail?.bill?.table_number
      if (tableLabel) {
        setTables((prev) => {
          const updated = prev.map((t) => {
            if (isTableMatch(t, tableLabel)) {
              return {
                ...t,
                status: "AVAILABLE",
                current_items: [],
                total_amount: 0,
                editing_bill_id: null,
                editing_bill_number: null
              }
            }
            return t
          })
          saveStoredTables(user, updated)
          return updated
        })
        loadTables(true)
      }
    }

    window.addEventListener("slipzo_shop_updated", handleShopUpdate)
    window.addEventListener("slipzo_tables_reset", handleTablesReset)
    window.addEventListener("slipzo_bill_printed", handleBillPrinted)
    return () => {
      clearTimeout(midnightTimer)
      window.removeEventListener("slipzo_shop_updated", handleShopUpdate)
      window.removeEventListener("slipzo_tables_reset", handleTablesReset)
      window.removeEventListener("slipzo_bill_printed", handleBillPrinted)
    }
  }, [user, shop?.business_type])

  // Automatically open table for editing if navigated from Bill History
  useEffect(() => {
    const editTable = sessionStorage.getItem("slipzo_edit_table")
    const editBillStr = sessionStorage.getItem("slipzo_edit_bill")
    if (editTable && tables && tables.length > 0) {
      sessionStorage.removeItem("slipzo_edit_table")
      let editBill = null
      try {
        if (editBillStr) editBill = JSON.parse(editBillStr)
      } catch (_) {}

      const matched = tables.find((t) => isTableMatch(t, editTable))
      if (matched) {
        let billItems = []
        if (editBill && editBill.items) {
          if (Array.isArray(editBill.items)) {
            billItems = editBill.items
          } else if (typeof editBill.items === "string") {
            try { billItems = JSON.parse(editBill.items) } catch (_) {}
          }
        }

        const itemsToUse = billItems.length > 0 ? billItems : getTableItems(matched)
        const updatedTableObj = {
          ...matched,
          current_items: itemsToUse,
          status: "OCCUPIED",
          total_amount: editBill?.total ? Number(editBill.total) : matched.total_amount,
          editing_bill_id: editBill?.id || null,
          editing_bill_number: editBill?.number || null
        }

        handleUpdateTableState(matched.id || matched.table_number, updatedTableObj)
        setSelectedTable(updatedTableObj)
      }
    }
  }, [tables])

  const handleUpdateTableState = (tableIdOrNum, updates) => {
    setTables((prev) => {
      const updatedList = prev.map((t) => {
        if (isTableMatch(t, tableIdOrNum)) {
          // Only change status if explicitly provided in updates
          const newStatus = updates.status !== undefined
            ? updates.status
            : t.status  // keep existing status if not explicitly set
          return {
            ...t,
            ...updates,
            status: newStatus
          }
        }
        return t
      })
      saveStoredTables(user, updatedList)
      return updatedList
    })
  }

  // Another device may open, bill or clear tables: the list follows along while it is on screen
  useEffect(() => {
    if (selectedTable) return undefined
    const refresh = async () => {
      if (document.visibilityState !== "visible") return
      const data = await call("/restaurant/tables", { noCache: true }).catch(() => null)
      if (!Array.isArray(data) || data.length === 0) return
      setTables((prev) => {
        const next = data.map((remote) => {
          const local = prev.find((p) => isTableMatch(p, remote.id) || isTableMatch(p, remote.table_number))
          // the bill being edited for an open table is known on this device only
          return local?.editing_bill_id && isTableOccupied(remote)
            ? { ...remote, editing_bill_id: local.editing_bill_id, editing_bill_number: local.editing_bill_number }
            : remote
        })
        if (JSON.stringify(next) === JSON.stringify(prev)) return prev
        saveStoredTables(user, next)
        return next
      })
    }
    const timer = setInterval(refresh, 8000)
    document.addEventListener("visibilitychange", refresh)
    return () => {
      clearInterval(timer)
      document.removeEventListener("visibilitychange", refresh)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selectedTable])

  // Metrics Calculations
  const metrics = useMemo(() => {
    const totalCount = tables.length
    const occupied = tables.filter((t) => isTableOccupied(t))
    const occupiedCount = occupied.length
    // used, not cleaned yet: neither occupied nor available
    const notReadyCount = tables.filter((t) => !isTableOccupied(t) && t.needs_cleaning).length
    const availableCount = Math.max(0, totalCount - occupiedCount - notReadyCount)
    const activeTotalRevenue = occupied.reduce((sum, t) => sum + saneAmount(t.total_amount), 0)

    return {
      totalCount,
      occupiedCount,
      availableCount,
      notReadyCount,
      activeTotalRevenue
    }
  }, [tables])

  // Filtered Tables
  const filteredTables = useMemo(() => {
    const q = search.trim().toLowerCase()
    return tables.filter((t) => {
      const isOcc = isTableOccupied(t)
      
      if (activeFilter === "available" && (isOcc || t.needs_cleaning)) return false
      if (activeFilter === "occupied" && !isOcc) return false
      if (activeFilter === "cleaning" && (isOcc || !t.needs_cleaning)) return false

      if (q) {
        const matchesName = (t.name || "").toLowerCase().includes(q)
        const matchesNum = String(t.table_number).includes(q)
        const displayName = getTableDisplayName(t, t, formatNum).toLowerCase()
        return matchesName || matchesNum || displayName.includes(q)
      }

      return true
    })
  }, [tables, activeFilter, search])

  // If a table is opened for billing, show the TableBilling workspace
  if (selectedTable) {
    const currentTableData = tables.find(
      (t) => isTableMatch(t, selectedTable.id) || isTableMatch(t, selectedTable.table_number)
    ) || selectedTable

    return (
      <TableBilling
        table={currentTableData}
        user={user}
        shop={shop}
        onBack={() => {
          setSelectedTable(null)
          loadTables(true)
        }}
        onUpdateTableState={handleUpdateTableState}
        setView={setView}
        setSelectedBillId={setSelectedBillId}
        requireAuth={requireAuth}
      />
    )
  }

  return (
    <div className="tables-page-root fade-in">

      {/* 2. Live Metrics Strip (desktop web only; hidden in native app & mobile views) */}
      {!isNativeApp && (
      <section className="tables-metrics-strip">
        <div className="tables-metric-card">
          <div className="metric-icon-box metric-icon-blue">
            <Layers size={20} />
          </div>
          <div className="metric-content">
            <div className="metric-label">{t("tables.metricTotal", "Total Tables")}</div>
            <div className="metric-value">{formatNum(metrics.totalCount)}</div>
          </div>
        </div>

        <div className="tables-metric-card">
          <div className="metric-icon-box metric-icon-available">
            <CheckCircle2 size={20} />
          </div>
          <div className="metric-content">
            <div className="metric-label">{t("tables.metricAvailable", "Available")}</div>
            <div className="metric-value">{formatNum(metrics.availableCount)}</div>
          </div>
        </div>

        <div className="tables-metric-card">
          <div className="metric-icon-box metric-icon-occupied">
            <Clock size={20} />
          </div>
          <div className="metric-content">
            <div className="metric-label">{t("tables.metricOccupied", "Occupied")}</div>
            <div className="metric-value">{formatNum(metrics.occupiedCount)}</div>
          </div>
        </div>

        <div className="tables-metric-card">
          <div className="metric-icon-box metric-icon-revenue">
            <DollarSign size={20} />
          </div>
          <div className="metric-content">
            <div className="metric-label">{t("tables.metricActiveOrders", "Active Orders")}</div>
            <div className="metric-value">{money(metrics.activeTotalRevenue)}</div>
          </div>
        </div>
      </section>
      )}

      {/* 3. Filter & Search Control Bar */}
      <section className="tables-control-bar">
        <div className="tables-search-box">
          <Search size={16} color="#64748b" />
          <input
            type="text"
            className="tables-search-input"
            placeholder={t("tables.searchPlaceholder", "Search table (e.g. 4, Table 5)...")}
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
          {search && (
            <button
              type="button"
              onClick={() => setSearch("")}
              style={{ background: "transparent", border: "none", color: "#94a3b8", cursor: "pointer", marginRight: "0.25rem" }}
              title={t("bills.clearSearch", "Clear search")}
            >
              <X size={14} />
            </button>
          )}
          <VoiceInputButton
            onSpeechResult={(text) => setSearch((text || "").trim().replace(/\s*[.,!?;:]+$/, "").trim())}
            placeholder={t("tables.voiceSearch", "Speak table number")}
          />
        </div>

        <div className="tables-filter-pills">
          <button
            type="button"
            className={`table-filter-pill ${activeFilter === "all" ? "active" : ""}`}
            onClick={() => setActiveFilter("all")}
          >
            <span>{t("tables.filterAll", "All Tables")}</span>
          </button>

          <button
            type="button"
            className={`table-filter-pill ${activeFilter === "available" ? "active" : ""}`}
            onClick={() => setActiveFilter("available")}
          >
            <span>{t("tables.filterAvailable", "Available")}</span>
          </button>

          <button
            type="button"
            className={`table-filter-pill ${activeFilter === "occupied" ? "active" : ""}`}
            onClick={() => setActiveFilter("occupied")}
          >
            <span>{t("tables.filterOccupied", "Occupied")}</span>
          </button>

          {metrics.notReadyCount > 0 && (
            <button
              type="button"
              className={`table-filter-pill ${activeFilter === "cleaning" ? "active" : ""}`}
              onClick={() => setActiveFilter("cleaning")}
            >
              <span>{t("tables.filterNotReady", "Not ready")} ({formatNum(metrics.notReadyCount)})</span>
            </button>
          )}
        </div>

        {/* add or remove rooms / tables (used to be the + in the page banner) */}
        <button
          type="button"
          className="tables-add-btn"
          onClick={() => setIsManageModalOpen(true)}
          title={t("tables.manageTables", "Manage Tables")}
        >
          <Plus size={16} strokeWidth={2.4} aria-hidden="true" />
          <span>{rooms ? t("tables.addRooms", "Add rooms") : t("tables.addTable", "Add Table")}</span>
        </button>
      </section>

      {/* 4. Tables Grid */}
      {loading && tables.length === 0 ? (
        <CardSkeleton count={8} />
      ) : filteredTables.length === 0 ? (
        <div style={{ textAlign: "center", padding: "4rem 1rem", background: "#ffffff", borderRadius: "16px", border: "1.5px solid #e2e8f0", color: "#64748b" }}>
          <Utensils size={36} style={{ margin: "0 auto 0.75rem", color: "#cbd5e1" }} />
          <h3 style={{ margin: 0, color: "#0f172a", fontSize: "1.1rem" }}>{t("tables.noMatchingTables", "No tables match your filter")}</h3>
          <p style={{ margin: "0.5rem 0 1rem", fontSize: "0.85rem" }}>{t("tables.tryAdjustingFilters", "Try adjusting your search query or filter tab.")}</p>
          <button
            type="button"
            className="secondary-button"
            onClick={() => {
              setSearch("")
              setActiveFilter("all")
            }}
          >
            {t("tables.clearFilters", "Clear Filters")}
          </button>
        </div>
      ) : (
        <div className={`tables-grid ${rooms ? "rooms-grid" : "floor-plan"}`}>
          {filteredTables.map((tbl) => {
            const tblKey = tbl.id || tbl.table_number
            const pending = pendingFor(tbl)
            const card = (
              <TableCard
                key={tblKey}
                table={tbl}
                isOpening={openingTableKey !== null && openingTableKey === String(tbl.id ?? tbl.table_number ?? "")}
                // a free room or table with an unpaid bill shows that bill (items, total, collect); otherwise it opens
                onSelectTable={(selected) => (pending && !hasOrder(selected)
                  ? setPendingView({ place: getTableDisplayName(selected, t, formatNum), bills: pending.bills, table: selected })
                  : openTable(selected))}
                asRoom={rooms}
                pending={pending}
              />
            )
            const notReady = Boolean(tbl.needs_cleaning) && !hasOrder(tbl)
            if (!pending && !notReady) return card
            const place = getTableDisplayName(tbl, t, formatNum)
            return (
              <div key={tblKey} className={`tbl-pending-wrap ${rooms ? "room" : "table"}${pending && notReady ? " two" : ""}${hasOrder(tbl) ? " busy" : ""}`}>
                {card}
                {/* rooms: the buttons sit inside the card, at its bottom (TableManagement.css) */}
                <div className="tbl-actions">
                {pending && (
                  <button type="button" className="tbl-collect" onClick={() => setPendingView({ place, bills: pending.bills, table: tbl })}>
                    <Wallet size={14} aria-hidden="true" />
                    {t("payPrompt.collect", "Collect {{amount}}", { amount: money(pending.total) })}
                  </button>
                )}
                {notReady && (
                  <button type="button" className="tbl-ready" onClick={() => markReady(tbl)} disabled={readying === tblKey}>
                    <CheckCheck size={15} aria-hidden="true" />
                    {readying === tblKey
                      ? t("payPrompt.saving", "Saving...")
                      : pending ? t("tables.markReadyShort", "Mark ready") : t("tables.markReady", "Cleaned, mark ready")}
                  </button>
                )}
                </div>
              </div>
            )
          })}
        </div>
      )}

      {pendingView && (
        <PendingBillModal
          place={pendingView.place}
          bills={pendingView.bills}
          onClose={() => setPendingView(null)}
          onOpenRoom={() => { const tbl = pendingView.table; setPendingView(null); openTable(tbl) }}
        />
      )}

      {/* Manage Tables Modal */}
      <ManageTablesModal
        isOpen={isManageModalOpen}
        onClose={() => setIsManageModalOpen(false)}
        currentCount={tables.length}
        occupiedCount={metrics.occupiedCount}
        onCountUpdated={(newCount, updatedTables) => {
          if (Array.isArray(updatedTables)) {
            setTables(updatedTables)
            saveStoredTables(user, updatedTables)
          } else {
            loadTables()
          }
        }}
      />

      {/* Initial Table Setup Modal (if manually triggered or configured) */}
      <TableSetupModal
        isOpen={isSetupModalOpen}
        onClose={() => setIsSetupModalOpen(false)}
        currentCount={tables.length}
        user={user}
        onSetupComplete={(newCount, updatedTables) => {
          if (Array.isArray(updatedTables)) {
            setTables(updatedTables)
            saveStoredTables(user, updatedTables)
          } else {
            loadTables()
          }
        }}
      />
    </div>
  )
}
