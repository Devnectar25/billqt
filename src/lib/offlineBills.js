import { call, accountScope } from "./utils"
import { isOnline, onConnectionChange } from "./connection"
import { reportPrint } from "./printReport"
import { printIdentity } from "./printClaim"

// Bills made with no internet. They are kept on this device and sent to the server as soon as it can be reached
// again (in the order they were made), with the time they were made. Each has its own reference (client_ref): the
// server keeps one bill per reference, so a bill whose answer got lost on the way is never saved twice.
// A bill printed while offline is reported as printed right after it is saved.
//
// Events: "slipzo-offline-bills" ({ detail: { waiting, sent, failed } }) whenever the list changes.

const KEY = "slipzo_offline_bills"
const LOCAL_PREFIX = "offline_"

const newRef = () => globalThis.crypto?.randomUUID?.() || `b${Date.now()}${Math.random().toString(36).slice(2, 10)}`

/** a reference for a new bill: sent with it, so the server saves it once even when it is sent again */
export const newBillRef = newRef

const readAll = () => {
  try {
    const list = JSON.parse(localStorage.getItem(KEY) || "[]")
    return Array.isArray(list) ? list.filter((b) => b && b.ref && b.data) : []
  } catch (_) { return [] }
}
const writeAll = (list) => {
  try {
    if (list.length) localStorage.setItem(KEY, JSON.stringify(list))
    else localStorage.removeItem(KEY)
  } catch (_) { /* storage full: the bill stays in memory only (see queueBill) */ }
}
const mine = () => {
  const scope = accountScope()
  return readAll().filter((b) => b.scope === scope)
}

const announce = (extra = {}) => {
  if (typeof window === "undefined") return
  const list = mine()
  window.dispatchEvent(new CustomEvent("slipzo-offline-bills", {
    detail: { waiting: list.filter((b) => !b.failed).length, failed: list.filter((b) => b.failed).length, ...extra }
  }))
}

/** the id an offline bill has on this device until the server saves it */
export const isOfflineBillId = (id) => String(id || "").startsWith(LOCAL_PREFIX)

/** bills of the signed-in account still waiting to be sent: { waiting, failed } */
export const offlineBillCounts = () => {
  const list = mine()
  return { waiting: list.filter((b) => !b.failed).length, failed: list.filter((b) => b.failed).length }
}

/** the waiting bills of this account (newest first), shaped like the server's bills, for the History list */
export const offlineBillsForList = () => mine().slice().reverse().map((b) => ({
  ...b.data,
  id: LOCAL_PREFIX + b.ref,
  number: b.data.number,
  created_at: b.data.created_at,
  items_count: (b.data.items || []).length,
  offline: true,
  offline_printed: Boolean(b.printed),
  offline_error: b.failed || ""
}))

/**
 * Keep a bill on this device (no internet). billData: what would be sent to POST /bills.
 * Returns the bill as the screen uses it: an "offline_..." id, the bill number shown, offline: true.
 */
export function queueBill(billData) {
  const ref = billData.client_ref || newRef()
  const entry = {
    ref,
    scope: accountScope(),
    at: Date.now(),
    printed: false,
    data: { ...billData, client_ref: ref, created_at: new Date().toISOString(), offline: true }
  }
  writeAll([...readAll(), entry])
  announce()
  return { ...billData, id: LOCAL_PREFIX + ref, number: billData.number, created_at: entry.data.created_at, offline: true, client_ref: ref }
}

/** the bill was changed again before it could be sent (Back to bill, then Save / Print) */
export function updateQueuedBill(localId, billData) {
  const ref = String(localId).slice(LOCAL_PREFIX.length)
  const list = readAll()
  const entry = list.find((b) => b.ref === ref)
  if (!entry) return queueBill(billData)
  entry.data = { ...entry.data, ...billData, client_ref: ref, offline: true }
  entry.failed = ""
  writeAll(list)
  announce()
  return { ...billData, id: localId, number: entry.data.number, created_at: entry.data.created_at, offline: true, client_ref: ref }
}

/** the receipt of a waiting bill has printed: it is reported as printed once the bill is saved */
export function markQueuedBillPrinted(localId) {
  const ref = String(localId).slice(LOCAL_PREFIX.length)
  const list = readAll()
  const entry = list.find((b) => b.ref === ref)
  if (!entry) return
  entry.printed = true
  writeAll(list)
}

/** "Payment collected?" answered for a bill still waiting to be sent: it is sent with this payment mode */
export function setQueuedBillPayment(localId, mode) {
  const ref = String(localId).slice(LOCAL_PREFIX.length)
  const list = readAll()
  const entry = list.find((b) => b.ref === ref)
  if (!entry) return
  entry.data = { ...entry.data, payment_mode: mode }
  writeAll(list)
}

/** forget a waiting bill (the person deleted it) */
export function dropQueuedBill(localId) {
  const ref = String(localId).slice(LOCAL_PREFIX.length)
  writeAll(readAll().filter((b) => b.ref !== ref))
  announce()
}

// no answer, or the server could not work just now: try again later. Anything else is the server's answer.
const worthRetrying = (err) => Boolean(err?.offline) || !err?.status || err.status >= 500 || err.status === 408 || err.status === 429

let sending = false
/**
 * Sends the waiting bills of the signed-in account. retryFailed: also the ones the server refused before.
 * Resolves the number of bills saved.
 */
export async function sendOfflineBills({ retryFailed = false } = {}) {
  if (sending || !isOnline()) return 0
  const scope = accountScope()
  if (!scope) return 0
  sending = true
  let sent = 0
  try {
    for (const entry of mine()) {
      if (accountScope() !== scope || !isOnline()) break
      if (entry.failed && !retryFailed) continue
      let bill
      try {
        bill = await call("/bills", { method: "POST", body: JSON.stringify({ ...entry.data, is_saved: true }) })
      } catch (err) {
        if (worthRetrying(err) || err?.status === 401 || err?.code === "SHOP_CHANGED") break // later
        // refused (e.g. an item no longer exists): kept, and shown, so it is not lost
        const list = readAll()
        const e = list.find((b) => b.ref === entry.ref)
        if (e) { e.failed = err?.message || "Not saved"; writeAll(list) }
        continue
      }
      if (entry.printed && bill?.id) {
        // reportPrint keeps the report and sends it again if the connection drops now
        await reportPrint("printed", { billId: bill.id, ...printIdentity() }).catch(() => null)
      }
      writeAll(readAll().filter((b) => b.ref !== entry.ref))
      sent++
      window.dispatchEvent(new CustomEvent("slipzo_bill_saved", { detail: bill }))
    }
  } finally {
    sending = false
  }
  if (sent) {
    window.dispatchEvent(new CustomEvent("slipzo_bill_printed", { detail: {} })) // lists and stock refresh
  }
  announce({ sent })
  return sent
}

// Sent as soon as the connection is back, and when the app starts with bills still waiting
if (typeof window !== "undefined") {
  onConnectionChange((on) => { if (on) setTimeout(() => sendOfflineBills(), 800) })
  setTimeout(() => { if (isOnline() && mine().some((b) => !b.failed)) sendOfflineBills() }, 4000)
  setInterval(() => { if (isOnline() && mine().some((b) => !b.failed)) sendOfflineBills() }, 60000)
}
