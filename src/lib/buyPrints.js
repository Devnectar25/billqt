import Swal from "sweetalert2"
import i18n from "../i18n/i18n"
import "../styles/PaymentSuccess.css"
import { activatePlan, syncUserQuota, call, isNativeApp, getCurrentUserKey, invalidateApiCache, formatNumberByLang } from "./utils"

// Plan names are stored in English on the server; the screen shows them in the chosen language
const PLAN_LABEL_KEYS = { "Starter Pack": "planGate.starter.name", "Pro Growth": "planGate.pro.name", "Business Super": "planGate.business.name" }

const tr = (key, fallback, opts) => i18n.t(key, { defaultValue: fallback, ...opts })
const escapeHtml = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]))

const loadRazorpay = () =>
  new Promise((resolve) => {
    if (window.Razorpay) return resolve(true)
    const script = document.createElement("script")
    script.src = "https://checkout.razorpay.com/v1/checkout.js"
    script.onload = () => resolve(true)
    script.onerror = () => resolve(false)
    document.body.appendChild(script)
  })

// ---- a payment that went through at Razorpay but is not confirmed by our server yet is remembered, so the person never pays twice
const PENDING_KEY = "slipzo_pending_payment"
const savePending = (pending) => {
  try { localStorage.setItem(PENDING_KEY, JSON.stringify({ ...pending, savedAt: Date.now() })) } catch (_) { /* storage can be unavailable */ }
}
// Only this payment's own note: a newer payment may have been written down in the meantime
const clearPending = (paymentId) => {
  try {
    const raw = JSON.parse(localStorage.getItem(PENDING_KEY) || "null")
    if (!raw || raw.paymentId === paymentId) localStorage.removeItem(PENDING_KEY)
  } catch (_) { /* ignore */ }
}
export const getPendingPayment = (user) => {
  try {
    const raw = JSON.parse(localStorage.getItem(PENDING_KEY) || "null")
    if (raw && raw.paymentId && (!raw.userId || raw.userId === user?.id)) return raw
  } catch (_) { /* ignore */ }
  return null
}

// ---- the order whose payment screen was opened last. A payment by QR code or in a UPI app can go through without
// Razorpay's window ever telling this page (window closed, phone switched apps, connection lost), so the server is asked
// about the order itself: while the window is open (watchOrder), before another payment, and when the app opens again.
const OPEN_ORDER_KEY = "slipzo_open_order"
const OPEN_ORDER_DAYS = 7
const saveOpenOrder = (order) => {
  try { localStorage.setItem(OPEN_ORDER_KEY, JSON.stringify({ ...order, savedAt: Date.now() })) } catch (_) { /* storage can be unavailable */ }
}
const clearOpenOrder = (orderId) => {
  try {
    const raw = JSON.parse(localStorage.getItem(OPEN_ORDER_KEY) || "null")
    if (!raw || raw.orderId === orderId) localStorage.removeItem(OPEN_ORDER_KEY)
  } catch (_) { /* ignore */ }
}
const getOpenOrder = (user) => {
  try {
    const raw = JSON.parse(localStorage.getItem(OPEN_ORDER_KEY) || "null")
    if (raw?.orderId && user?.id && raw.userId === user.id && Date.now() - raw.savedAt < OPEN_ORDER_DAYS * 86400000) return raw
  } catch (_) { /* ignore */ }
  return null
}
/** a payment is waiting to be confirmed, or a payment screen was opened and its result is not known */
export const hasUnfinishedPayment = (user) => Boolean(getPendingPayment(user) || getOpenOrder(user))

// { paid, payment_id, recorded, failed_reason }, or null when it could not be asked
const askOrder = (orderId) => call(`/subscriptions/order/${orderId}/status`, { noCache: true }).catch(() => null)

// The order opened earlier turns out to be paid: it becomes a payment to confirm. null when there is nothing to finish.
async function recoverOpenOrder(user) {
  const open = getOpenOrder(user)
  if (!open || user?.staff_of) return null
  const status = await askOrder(open.orderId)
  if (!status) return null
  if (status.recorded) { clearOpenOrder(open.orderId); return null }
  if (!status.paid) return null
  const { savedAt, ...rest } = open
  const pending = { ...rest, paymentId: status.payment_id, signature: "" }
  savePending(pending)
  clearOpenOrder(open.orderId)
  return pending
}

// Asks about an order every few seconds, and at once when the person comes back to this page from their UPI app
const WATCH_MS = 15 * 60 * 1000
let stopWatching = null
function watchOrder(orderId, onPaid, forMs = WATCH_MS, onUnpaid = null) {
  stopWatching?.()
  const EVERY = 5000
  let until = Date.now() + forMs
  let timer = null
  let asking = false
  let stopped = false
  const stop = () => {
    stopped = true
    clearTimeout(timer)
    document.removeEventListener("visibilitychange", onVisible)
    if (stopWatching === stop) stopWatching = null
  }
  const check = async () => {
    if (stopped || asking) return null
    clearTimeout(timer)
    let status = null
    if (!document.hidden) {
      asking = true
      status = await askOrder(orderId)
      asking = false
    }
    if (stopped) return status
    if (status?.paid) { stop(); onPaid(status); return status }
    if (status) onUnpaid?.(status)
    if (stopped) return status
    if (Date.now() > until) stop()
    else timer = setTimeout(check, EVERY)
    return status
  }
  const onVisible = () => { if (!document.hidden) check() }
  document.addEventListener("visibilitychange", onVisible)
  timer = setTimeout(check, EVERY)
  stopWatching = stop
  // the window was closed: a UPI payment can still arrive for a short while
  return { stop, check, windDown: () => { until = Math.min(until, Date.now() + 3 * 60 * 1000) } }
}

// The credit count as the server has it now (old prints + every pack bought), saved for every screen
async function freshQuota(userKey, quota) {
  if (quota) return syncUserQuota(quota, userKey)
  try {
    const mine = await call("/subscriptions/my", { noCache: true })
    if (mine?.quota) return syncUserQuota(mine.quota, userKey)
  } catch (_) { /* keep what is shown */ }
  return null
}

// Payments already confirmed on this page, so a late second report of one does not show its success message again
const confirmedHere = new Set()

// Asks our server to confirm the payment with Razorpay and add the prints. Nothing is added unless the server says yes.
async function confirmPurchase(pending, user) {
  const { paymentId, planName, amountInRupees, printCount, planId } = pending
  const userKey = getCurrentUserKey(user)
  invalidateApiCache('/subscriptions')
  try {
    const subRes = await call("/subscriptions", {
      method: "POST",
      body: JSON.stringify({
        plan_id: planId || undefined,
        plan_name: planName,
        amount: amountInRupees,
        prints_count: printCount,
        payment_id: paymentId,
        ...(pending.orderId ? { order_id: pending.orderId, razorpay_signature: pending.signature || "" } : {}),
        payment_status: "completed",
        user_name: user?.name || "BillQT Member",
        user_email: user?.email || ""
      })
    })
    invalidateApiCache('/subscriptions')
    let updated = null
    if (subRes && subRes.quota) {
      updated = syncUserQuota(subRes.quota, userKey)
    }
    if (!updated) {
      updated = await freshQuota(userKey, subRes?.quota)
    }
    if (!updated) {
      updated = activatePlan(planName, printCount, userKey)
    }
    clearPending(paymentId)
    confirmedHere.add(paymentId)
    return { ok: true, subRes, updated }
  } catch (err) {
    // "already used" can mean an earlier try did go through but its answer never reached us: look before giving up
    if (err?.status === 409) {
      try {
        const mine = await call("/subscriptions/my", { noCache: true })
        if ((mine?.subscriptions || []).some((s) => s.payment_id === paymentId)) {
          let updated = null
          if (mine.quota) updated = syncUserQuota(mine.quota, userKey)
          if (!updated) updated = await freshQuota(userKey, mine.quota)
          if (!updated) updated = activatePlan(planName, printCount, userKey)
          clearPending(paymentId)
          confirmedHere.add(paymentId)
          return { ok: true, alreadyDone: true, subRes: mine, updated }
        }
        // The server has this payment saved, but not for this account: asking again can never change that
        if (err.code === "PAYMENT_USED") clearPending(paymentId)
      } catch (_) { /* fall through to the error */ }
    }
    // A test-mode payment (or any payment while developing) that the server cannot find never will be: a test payment
    // does not exist on live keys. It is forgotten, so it does not keep coming back. Real (live) payments are kept.
    if (err?.code === "NOT_FOUND" && (pending.keyMode === "test" || import.meta.env.DEV)) clearPending(paymentId)
    console.warn("⚠️ Could not confirm the purchase with the server:", err)
    return { ok: false, reason: err?.message || "" }
  }
}

// The day a plan bought just now runs until, as the server recorded it (null when the answer does not say)
const planEndOf = (pending, result) => {
  const own = result?.subRes?.subscription?.expires_at
  if (own) return own
  const row = (result?.subRes?.subscriptions || []).find((s) => s.payment_id === pending.paymentId)
  if (row?.expires_at) return row.expires_at
  const ent = result?.updated?.entitlements || result?.subRes?.quota?.entitlements
  const held = (ent?.active_plans || []).find((p) => (pending.planId && p.plan_id === pending.planId) || p.plan_name === pending.planName)
  return held?.expires_at || null
}

const BURST_COLORS = ["#38bdf8", "#facc15", "#34d399", "#f472b6", "#a78bfa", "#fb923c", "#ffffff"]

/**
 * "Your plan is active now": a plan bought for a time. Crown badge with a glowing ring, a confetti burst, the day the plan
 * runs until (from the server) and its days counting up. Exported so it can be shown on its own (preview, tests).
 */
export const showPlanActivatedPopup = ({ planName, validity, endsAt }) => {
  const planLabel = PLAN_LABEL_KEYS[planName] ? tr(PLAN_LABEL_KEYS[planName], planName) : planName
  const lang = i18n.language
  const locale = lang === "hi" ? "hi-IN" : lang === "mr" ? "mr-IN" : "en-IN"
  const end = endsAt ? new Date(endsAt) : null
  const known = Boolean(end) && !Number.isNaN(end.getTime())
  const dateText = known ? end.toLocaleDateString(locale, { day: "numeric", month: "long", year: "numeric" }) : (validity || "")
  const days = known ? Math.max(0, Math.ceil((end.getTime() - Date.now()) / 86400000)) : null
  const burst = Array.from({ length: 30 }, (_, i) => {
    const angle = Math.round((i / 30) * 360 + Math.random() * 10)
    const dist = Math.round(95 + Math.random() * 85)
    const spin = Math.round(180 + Math.random() * 360)
    const delay = (0.25 + Math.random() * 0.2).toFixed(2)
    const round = i % 3 === 0 ? "border-radius:50%;width:7px;height:7px;" : ""
    return `<i style="--a:${angle}deg;--d:${dist}px;--s:${spin}deg;--t:${delay}s;--c:${BURST_COLORS[i % BURST_COLORS.length]};${round}"></i>`
  }).join("")
  const sparkle = '<svg viewBox="0 0 24 24" width="100%" height="100%"><path d="M12 0c.6 6.2 5.8 11.4 12 12-6.2.6-11.4 5.8-12 12-.6-6.2-5.8-11.4-12-12C6.2 11.4 11.4 6.2 12 0z" fill="currentColor"/></svg>'

  return Swal.fire({
    html: `
      <div class="pa-hero">
        <div class="pa-aurora" aria-hidden="true"><span></span><span></span></div>
        <div class="pa-burst" aria-hidden="true">${burst}</div>
        <div class="pa-sparkles" aria-hidden="true"><b>${sparkle}</b><b>${sparkle}</b><b>${sparkle}</b><b>${sparkle}</b></div>
        <div class="pa-badge" aria-hidden="true">
          <span class="pa-ring"></span>
          <span class="pa-pulse"></span><span class="pa-pulse two"></span>
          <span class="pa-core">
            <svg width="40" height="40" viewBox="0 0 24 24" fill="none"><path d="M3 8l4.5 3.5L12 5l4.5 6.5L21 8l-2 10H5L3 8z" fill="#ffffff" stroke="#ffffff" stroke-width="1.4" stroke-linejoin="round"/><circle cx="12" cy="14.2" r="1.4" fill="#0284c7"/></svg>
          </span>
          <span class="pa-tick"><svg width="16" height="16" viewBox="0 0 24 24" fill="none"><path d="M5 12.5l4.5 4.5L19 7.5" stroke="#ffffff" stroke-width="3.2" stroke-linecap="round" stroke-linejoin="round"/></svg></span>
        </div>
        <h2 class="pa-title">${escapeHtml(tr("pay.planActiveTitle", "Your plan is active now!"))}</h2>
        <span class="pa-plan">${escapeHtml(planLabel)}</span>
      </div>
      <div class="pa-body">
        <div class="pa-ticket">
          <div class="pa-till">
            <span>${escapeHtml(tr("pay.planActiveTill", "Active till"))}</span>
            <b>${escapeHtml(dateText)}</b>
          </div>
          ${days !== null ? `
          <div class="pa-days">
            <b data-days="${days}">${escapeHtml(formatNumberByLang("0", lang))}</b>
            <span>${escapeHtml(tr("pay.planDays", "days"))}</span>
          </div>` : ""}
          <div class="pa-meter" aria-hidden="true"><i></i></div>
        </div>
        <p class="pa-note">${escapeHtml(tr("pay.planActiveSub", "Payment received. Every feature of your plan is unlocked."))}</p>
      </div>
    `,
    showConfirmButton: true,
    confirmButtonText: tr("pay.startBilling", "Start billing"),
    buttonsStyling: false,
    customClass: {
      container: "ps-container",
      popup: "ps-popup pa-popup",
      htmlContainer: "ps-html",
      confirmButton: "ps-cta pa-cta"
    },
    didOpen: (popup) => {
      try { navigator.vibrate?.([25, 60, 45]) } catch (_) { /* not every device can */ }
      const counter = popup.querySelector("[data-days]")
      if (!counter) return
      const total = Number(counter.dataset.days) || 0
      const still = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches
      if (still || total <= 0) { counter.textContent = formatNumberByLang(String(total), lang); return }
      const begin = performance.now() + 450
      const step = (now) => {
        const k = Math.min(1, Math.max(0, (now - begin) / 1100))
        counter.textContent = formatNumberByLang(String(Math.round(total * (1 - Math.pow(1 - k, 3)))), lang)
        if (k < 1 && counter.isConnected) requestAnimationFrame(step)
      }
      requestAnimationFrame(step)
    }
  })
}

const successPopup = ({ paymentId, planName, printCount, validity }, endsAt = null) => {
  if (validity) return showPlanActivatedPopup({ planName, validity, endsAt })
  const planLabel = PLAN_LABEL_KEYS[planName] ? tr(PLAN_LABEL_KEYS[planName], planName) : planName
  const prints = Number(printCount || 0).toLocaleString("en-IN")
  return Swal.fire({
    html: `
      <div class="ps-hero">
        <div class="ps-confetti" aria-hidden="true"><i></i><i></i><i></i><i></i><i></i><i></i><i></i><i></i></div>
        <div class="ps-check" aria-hidden="true">
          <svg width="38" height="38" viewBox="0 0 24 24" fill="none"><path d="M5 12.5l4.5 4.5L19 7.5" stroke="#ffffff" stroke-width="2.8" stroke-linecap="round" stroke-linejoin="round"/></svg>
        </div>
        <h2 class="ps-title">${escapeHtml(tr("pay.successTitleClean", "Payment successful!"))}</h2>
        <p class="ps-sub">${escapeHtml(validity ? tr("pay.successSubTime", "Your plan is active. Happy billing!") : tr("pay.successSub", "Your prints are ready. Happy billing!"))}</p>
      </div>
      <div class="ps-body">
        <div class="ps-summary">
          <div class="ps-stat">
            <span>${escapeHtml(tr("pay.planLabel", "Plan"))}</span>
            <b>${escapeHtml(planLabel)}</b>
          </div>
          <div class="ps-stat">
            <span>${escapeHtml(validity ? tr("pay.validity", "Validity") : tr("pay.printsAdded", "Prints added"))}</span>
            <b class="ps-big">${escapeHtml(validity || `+${prints}`)}</b>
          </div>
        </div>
        ${validity ? "" : `<p class="ps-note">${escapeHtml(tr("pay.neverExpireShort", "Prints never expire."))}</p>`}
      </div>
    `,
    showConfirmButton: true,
    confirmButtonText: tr("pay.great", "Great, Let's Print!"),
    buttonsStyling: false,
    customClass: {
      container: "ps-container",
      popup: "ps-popup",
      htmlContainer: "ps-html",
      confirmButton: "ps-cta"
    },
  })
}

// Payments being confirmed in this tab right now, so one payment is never asked about twice at the same time
// (a page opened twice, React running an effect twice, opening Pricing while a purchase is being confirmed)
const confirmingNow = new Set()

async function oncePerPayment(paymentId, run) {
  if (confirmingNow.has(paymentId)) return false
  confirmingNow.add(paymentId)
  try {
    return await run()
  } finally {
    confirmingNow.delete(paymentId)
  }
}

const announceQuota = (updated, user) => {
  if (typeof window === "undefined") return
  window.dispatchEvent(new CustomEvent("slipzo-quota-update", {
    detail: { quota: updated, plan: updated, userKey: getCurrentUserKey(user) }
  }))
}

/**
 * Confirms a payment with the server, with the same "Try again" available as long as it keeps failing.
 * Resolves true once the prints were added.
 */
const confirmWithRetry = (pending, user, callbacks) =>
  oncePerPayment(pending.paymentId, () => confirmLoop(pending, user, callbacks))

async function confirmLoop(pending, user, { onActivated, onDone } = {}) {
  for (;;) {
    Swal.fire({
      title: tr("pricing.activatingPlan", "Activating your plan..."),
      allowOutsideClick: false,
      showConfirmButton: false,
      didOpen: () => Swal.showLoading()
    })
    const result = await confirmPurchase(pending, user)
    if (result.ok) {
      announceQuota(result.updated, user)
      onActivated?.(result.updated, result.subRes)
      await successPopup(pending, planEndOf(pending, result))
      announceQuota(result.updated, user)
      onDone?.()
      return true
    }

    // The money may already have been taken, so show what happened and keep the payment ID in view
    const choice = await Swal.fire({
      title: tr("pricing.confirmFailedTitle", "We could not confirm your payment yet"),
      html: `<div style="line-height:1.6;font-size:0.95rem;color:#0C1F41">
          <p>${tr("pricing.confirmFailedText", "If money was deducted, your prints will be added once the payment is confirmed. Please keep this payment ID and contact support if they do not appear.")}</p>
          ${result.reason ? `<p style="background:#fff7ed;border:1px solid #fed7aa;border-radius:10px;padding:0.5rem 0.75rem;color:#9a3412;font-size:0.88rem">${escapeHtml(result.reason)}</p>` : ""}
          <p><strong>${tr("pay.paymentId", "Payment ID:")}</strong> <code>${escapeHtml(pending.paymentId)}</code></p>
          <p style="font-size:0.85rem;color:#475569">${tr("pay.noSecondCharge", "You do not need to pay again. Press Try again to confirm this same payment.")}</p>
        </div>`,
      icon: "warning",
      showCancelButton: true,
      confirmButtonText: tr("pay.tryAgain", "Try again"),
      cancelButtonText: tr("pay.close", "Close"),
      confirmButtonColor: "#0284c7",
      reverseButtons: true
    })
    if (!choice.isConfirmed) return false
  }
}

// A payment that still cannot be confirmed is mentioned once per browser session, in a corner, not on every visit
const firstNotice = (paymentId) => {
  const key = `slipzo_pending_notice_${paymentId}`
  try {
    if (sessionStorage.getItem(key)) return false
    sessionStorage.setItem(key, "1")
  } catch (_) { /* storage can be unavailable */ }
  return true
}

/**
 * Picks up a payment that was made but never confirmed (for example the server was not ready), without charging again.
 * Runs when a page opens, so it works quietly in the background: nobody pressed anything, and nothing blocks the page.
 */
export async function resumePendingPurchase({ user, onActivated, onDone }) {
  if (!user || user.staff_of) return false
  const pending = getPendingPayment(user) || await recoverOpenOrder(user)
  if (!pending) {
    // The page was opened again while the payment is still on its way (QR code scanned, not approved yet): keep asking
    const open = getOpenOrder(user)
    const left = open ? open.savedAt + WATCH_MS - Date.now() : 0
    if (left > 0) watchOrder(open.orderId, () => resumePendingPurchase({ user, onActivated, onDone }), left)
    return false
  }

  const result = await oncePerPayment(pending.paymentId, () => confirmPurchase(pending, user))
  if (!result) return false

  if (result.ok) {
    announceQuota(result.updated, user)
    onActivated?.(result.updated, result.subRes)
    // Prints that were added just now are worth a message; ones that were already there are not
    if (!result.alreadyDone && !Swal.isVisible()) await successPopup(pending, planEndOf(pending, result))
    onDone?.()
    return true
  }

  // Forgotten (it can never be confirmed for this account), another message is open, or already mentioned
  if (getPendingPayment(user)?.paymentId !== pending.paymentId || Swal.isVisible() || !firstNotice(pending.paymentId)) return false
  const choice = await Swal.fire({
    toast: true,
    position: "bottom-end",
    icon: "warning",
    title: tr("pricing.confirmFailedTitle", "We could not confirm your payment yet"),
    html: `${escapeHtml(tr("pay.paymentId", "Payment ID:"))} <code>${escapeHtml(pending.paymentId)}</code>`,
    showConfirmButton: true,
    confirmButtonText: tr("pay.tryAgain", "Try again"),
    confirmButtonColor: "#0284c7",
    showCloseButton: true,
    timer: 15000,
    timerProgressBar: true
  })
  if (!choice.isConfirmed) return false
  return confirmWithRetry(pending, user, { onActivated, onDone })
}

// What the native payment screen reports when it fails: a JSON string, an object or an Error, depending on the platform
const readNativeError = (err) => {
  for (const candidate of [err?.code, err?.message, typeof err === "string" ? err : null, err?.error]) {
    if (!candidate) continue
    if (typeof candidate === "object") return candidate
    try {
      const parsed = JSON.parse(candidate)
      if (parsed && typeof parsed === "object") return parsed
    } catch (_) { /* not JSON */ }
  }
  return { description: err?.message || String(err || "") }
}

/**
 * Pays on the Android app with Razorpay's own native payment screen. A WebView cannot reliably run the web checkout
 * (bank pages and UPI need windows and app switches it does not handle), so the app asks the server for an order and
 * hands it to Razorpay's SDK. Returns true if the payment screen was opened, false if the web checkout should be used.
 */
async function startNativePurchase({ planId, planName, amountInRupees, printCount, validity, user, onActivated, onDone }) {
  let Checkout
  try {
    ;({ Checkout } = await import("capacitor-razorpay"))
  } catch (err) {
    console.warn("Native Razorpay plugin could not be loaded, using the web checkout:", err)
    return null // not handled: fall back
  }

  // 1. the server decides the price and opens the order
  let order
  try {
    order = await call("/subscriptions/order", {
      method: "POST",
      body: JSON.stringify({
        plan_id: planId || undefined,
        plan_name: planName,
        prints_count: printCount,
        amount: amountInRupees
      })
    })
  } catch (err) {
    // The server answered with a web page (or "not found") instead of data: it does not have the in-app payment step yet
    const serverTooOld = err?.code === "HTML_RESPONSE" || err?.status === 404
    Swal.fire({
      title: tr("pay.cannotStart", "Could not start the payment"),
      text: serverTooOld
        ? tr("pay.serverOutdated", "The BillQT server has not been updated for in-app payments yet. Please update the server and try again.")
        : (err?.message || tr("pay.initFailed", "Failed to initialize payment gateway.")),
      icon: "error",
      confirmButtonColor: "#ef4444"
    })
    return false
  }

  const openOrder = {
    orderId: order.order_id,
    keyMode: String(order.key_id).startsWith("rzp_test_") ? "test" : "live",
    planId: planId || null, planName, amountInRupees, printCount,
    ...(validity ? { validity } : {}),
    userId: user?.id || null
  }
  saveOpenOrder(openOrder)

  // 2. Razorpay's native payment screen
  let reply
  try {
    reply = await Checkout.open({
      key: order.key_id,
      amount: String(order.amount),
      currency: order.currency || "INR",
      order_id: order.order_id,
      name: validity ? "BillQT Plan" : "BillQT Print Credits",
      description: validity ? planName : `${planName} (${printCount.toLocaleString()} prints)`,
      prefill: { name: user?.name || "", email: user?.email || "", contact: user?.phone || user?.shop_phone || "" },
      theme: { color: "#0284c7" }
    })
  } catch (err) {
    if (/not implemented|unimplemented/i.test(String(err?.message || err?.code || err))) {
      console.warn("Native Razorpay plugin is not available in this build, using the web checkout:", err)
      return null
    }
    // the screen can close with an error although the UPI app did pay
    const late = await recoverOpenOrder(user)
    if (late) {
      await confirmWithRetry(late, user, { onActivated, onDone })
      return true
    }
    const info = readNativeError(err)
    const text = String(info.description || info.reason || "")
    // closing the payment screen is not an error worth a popup
    if (!/cancel|dismiss|back/i.test(text + " " + String(info.reason || ""))) {
      Swal.fire({
        title: tr("pay.declined", "Payment Declined"),
        text: text || tr("pay.declinedText", "Transaction failed or was declined."),
        icon: "error",
        confirmButtonColor: "#ef4444"
      })
    }
    return true
  }

  // 3. the payment went through at Razorpay: have the server confirm it and add the prints
  let paid = reply?.response ?? reply
  if (typeof paid === "string") {
    try { paid = JSON.parse(paid) } catch (_) { paid = {} }
  }
  if (!paid?.razorpay_payment_id) {
    Swal.fire({
      title: tr("pay.declined", "Payment Declined"),
      text: tr("pay.declinedText", "Transaction failed or was declined."),
      icon: "error",
      confirmButtonColor: "#ef4444"
    })
    return true
  }
  const pending = {
    paymentId: paid.razorpay_payment_id,
    orderId: paid.razorpay_order_id || order.order_id,
    signature: paid.razorpay_signature || "",
    planId: planId || null,
    planName,
    amountInRupees,
    printCount,
    ...(validity ? { validity } : {}),
    userId: user?.id || null
  }
  savePending(pending)
  clearOpenOrder(order.order_id)
  await confirmWithRetry(pending, user, { onActivated, onDone })
  return true
}

/**
 * Opens Razorpay for a print pack and, once the server has confirmed the payment, adds the prints.
 * Used by the Pricing page and by the plan step shown right after sign up.
 * validity: for a plan bought for a time ("1 Month"), shown after paying instead of a number of prints.
 *
 * onActivated(plan)  - the server confirmed the payment and the prints were added
 * onDone()           - the person closed the "Payment Successful" message
 * Resolves true if the payment window was opened, false if it could not be (owner-only, no network, ...).
 */
export async function startPrintPurchase({ planId, planName, amountInRupees, printCount, validity, user, onActivated, onDone }) {
  // The server refuses plan purchases from workers, so stop before any money is taken
  if (user?.staff_of) {
    Swal.fire({
      title: tr("pricing.ownerOnlyTitle", "Only the shop owner can buy prints"),
      text: tr("pricing.ownerOnlyText", "Please ask the owner of your shop to buy more prints."),
      icon: "info",
      confirmButtonColor: "#0284c7"
    })
    return false
  }

  stopWatching?.()
  // An earlier payment that did go through but never reached us is finished first, so nobody pays twice
  const earlier = await recoverOpenOrder(user)
  if (earlier) {
    await confirmWithRetry(earlier, user, { onActivated, onDone })
    return true
  }

  // In the Android app Razorpay's native payment screen is used; the web checkout below is for browsers
  if (isNativeApp) {
    const handled = await startNativePurchase({ planId, planName, amountInRupees, printCount, validity, user, onActivated, onDone })
    if (handled !== null) return handled
  }

  // The server opens the Razorpay order and says which key it belongs to. Its key is always used: the server confirms
  // the payment with that same key, so a payment made with any other key (e.g. a test key while the server is live)
  // could never be found and confirmed ("This payment could not be found").
  let razorpayKey = ""
  let orderId = null
  let orderAmount = amountInRupees * 100
  let orderCurrency = "INR"
  let orderError = null

  try {
    const order = await call("/subscriptions/order", {
      method: "POST",
      body: JSON.stringify({
        plan_id: planId || undefined,
        plan_name: planName,
        prints_count: printCount,
        amount: amountInRupees
      })
    })
    if (order?.key_id) {
      razorpayKey = order.key_id
      orderId = order.order_id || null
      if (order.amount) orderAmount = order.amount
      if (order.currency) orderCurrency = order.currency
    }
  } catch (err) {
    orderError = err
  }

  // Development only (npm run dev, server without payment keys): pay with the app's own test key
  if (!razorpayKey && import.meta.env.DEV) {
    razorpayKey = import.meta.env.VITE_RAZORPAY_KEY_ID || "rzp_test_SIPp9QznVVM48W"
  }

  if (!razorpayKey && orderError) {
    Swal.fire({
      title: tr("pay.configError", "Payment Unavailable"),
      text: orderError.message || tr("pay.orderFailed", "Could not start the payment. Please try again."),
      icon: "error",
      confirmButtonColor: "#ef4444"
    })
    return false
  }

  if (!razorpayKey) {
    Swal.fire({
      title: tr("pay.configError", "Payment Unavailable"),
      text: tr("pay.missingKey", "Payment gateway key is not configured."),
      icon: "error",
      confirmButtonColor: "#ef4444"
    })
    return false
  }

  const isLoaded = await loadRazorpay()
  if (!isLoaded) {
    Swal.fire({
      title: tr("pay.connectionError", "Connection Error"),
      text: tr("pay.sdkFailed", "Razorpay SDK failed to load. Please check your internet connection."),
      icon: "warning",
      confirmButtonColor: "#0284c7"
    })
    return false
  }

  const purchase = {
    keyMode: String(razorpayKey).startsWith("rzp_test_") ? "test" : "live",
    planId: planId || null,
    planName,
    amountInRupees,
    printCount,
    ...(validity ? { validity } : {}),
    userId: user?.id || null
  }
  // The payment went through. Razorpay's window and the server's answer about the order can both say so: the first counts.
  let settled = false
  let watcher = null
  let declinedShown = false
  const showDeclined = (reason) => {
    declinedShown = true
    Swal.fire({
      title: tr("pay.declined", "Payment Declined"),
      text: reason || tr("pay.declinedText", "Transaction failed or was declined."),
      icon: "error",
      confirmButtonColor: "#ef4444"
    })
  }
  const settle = async (paymentId, extra = {}) => {
    if (settled || confirmedHere.has(paymentId)) return
    settled = true
    watcher?.stop()
    const pending = { paymentId, ...purchase, ...extra }
    // Written down before the server is asked, so a failed or interrupted confirmation can be finished later
    savePending(pending)
    if (orderId) clearOpenOrder(orderId)
    await confirmWithRetry(pending, user, { onActivated, onDone })
  }

  const options = {
    key: razorpayKey,
    amount: orderAmount, // Amount in paise
    currency: orderCurrency,
    ...(orderId ? { order_id: orderId } : {}),
    name: validity ? "BillQT Plan" : "BillQT Print Credits",
    description: validity ? planName : `${planName} (${printCount.toLocaleString()} prints)`,
    image: "/logo.png",
    prefill: {
      name: user?.name || "",
      email: user?.email || "",
      contact: user?.phone || user?.shop_phone || ""
    },
    notes: {
      plan_id: planId || "",
      plan_name: planName,
      prints: printCount
    },
    theme: {
      color: "#0284c7"
    },
    handler: async function (response) {
      console.log("💳 Razorpay Payment Success:", response.razorpay_payment_id)
      await settle(response.razorpay_payment_id || `PAY_${Date.now()}`, response.razorpay_order_id || orderId ? {
        orderId: response.razorpay_order_id || orderId,
        signature: response.razorpay_signature || ""
      } : {})
    },
    modal: {
      ondismiss: function () {
        console.log("Razorpay modal closed")
        if (settled || !watcher) return
        watcher.windDown()
        // closed without a result: say why it was not paid when Razorpay knows (paid meanwhile: the watcher finishes it)
        watcher.check().then((status) => {
          if (settled || declinedShown || !status || status.paid || !status.failed_reason) return
          showDeclined(status.failed_reason)
        })
      }
    }
  }

  try {
    const rzp = new window.Razorpay(options)
    rzp.on("payment.failed", function (response) {
      showDeclined(response.error?.description)
    })
    rzp.open()
    if (orderId) {
      saveOpenOrder({ orderId, ...purchase })
      watcher = watchOrder(orderId, (status) => {
        // Razorpay's window normally says so itself a moment later; it is closed only when it does not
        setTimeout(() => {
          if (settled) return
          settle(status.payment_id, { orderId, signature: "" })
          try { rzp.close() } catch (_) { /* already closed */ }
        }, 4000)
      }, WATCH_MS, (status) => {
        // Razorpay refuses the payment itself (e.g. this website is not registered with it). Its QR screen can stay open
        // without saying so, and trying again there cannot work. Other failures can be retried in its window, so it stays.
        if (settled || declinedShown || !/^payment blocked/i.test(status.failed_reason || "")) return
        showDeclined(status.failed_reason)
        try { rzp.close() } catch (_) { /* already closed */ }
      })
    }
    return true
  } catch (err) {
    console.error("Razorpay launch error:", err)
    Swal.fire({
      title: tr("pay.error", "Razorpay Error"),
      text: err.message || tr("pay.initFailed", "Failed to initialize payment gateway."),
      icon: "error",
      confirmButtonColor: "#ef4444"
    })
    return false
  }
}
