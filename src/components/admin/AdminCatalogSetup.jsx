import { useCallback, useEffect, useMemo, useRef, useState } from "react"
import { defaultImageFor } from "../../lib/defaultImages"
import { Plus, RefreshCw, Edit2, Trash2, ArrowUp, ArrowDown, X, Search, Layers, Store, Tag, Package, Info, FileSpreadsheet } from "lucide-react"
import Swal from "sweetalert2"
import { call, money } from "../../lib/utils"
import { lockPageScroll } from "../../lib/scrollLock"
import { CatalogExcelUploadModal } from "./CatalogExcelUploadModal"

// Admin: the dynamic catalog (Slipzo_api docs/multi-business-architecture.md).
//   Main categories (Token-Based, Inventory, POS) → shop types (what a shop picks at sign-up) → menu groups,
//   and products that are dedicated to some shop types or common to every shop type of their main category.
// API: /api/admin/catalog-v2/* (routes/catalogV2Routes.js).

const API = "/admin/catalog-v2"
const blue = "#0284c7"
const ink = "#0C1F41"
const muted = "#74788A"
const line = "#bae6fd"

const box = { background: "#fff", border: `1px solid ${line}`, borderRadius: 12 }
const btn = (primary) => ({
  display: "inline-flex", alignItems: "center", gap: 6, padding: "0.45rem 0.85rem", borderRadius: 8, fontWeight: 600,
  fontSize: "0.82rem", cursor: "pointer", border: primary ? "none" : `1px solid ${line}`,
  background: primary ? blue : "#fff", color: primary ? "#fff" : "#0369a1"
})
const iconBtn = { background: "none", border: "none", cursor: "pointer", color: "#0369a1", padding: 4, display: "inline-flex" }
const input = { width: "100%", padding: "0.5rem 0.65rem", borderRadius: 8, border: "1px solid #cbd5e1", fontSize: "0.88rem", boxSizing: "border-box" }
const label = { display: "block", fontSize: "0.75rem", fontWeight: 700, color: "#475569", margin: "0.6rem 0 0.25rem" }
const FEATURES = [
  { key: "inventory", label: "Inventory (stock, barcodes)" },
  { key: "tables", label: "Table billing" },
  { key: "khata", label: "Khata (monthly accounts)" },
  { key: "token", label: "Token numbers" }
]

const errorText = (err, fallback) => err?.detail || err?.message || fallback
const fail = (err, fallback) => Swal.fire({ title: "Not saved", text: errorText(err, fallback), icon: "error", confirmButtonColor: blue })
const fileToDataUrl = (file) => new Promise((resolve, reject) => {
  const r = new FileReader()
  r.onload = () => resolve(r.result)
  r.onerror = reject
  r.readAsDataURL(file)
})

function Modal({ title, onClose, children, footer, wide }) {
  useEffect(() => lockPageScroll(), []) // the shared, counted page lock (lib/scrollLock.js)
  useEffect(() => {
    const onKey = (e) => { if (e.key === "Escape") onClose() }
    window.addEventListener("keydown", onKey)
    return () => window.removeEventListener("keydown", onKey)
  }, [onClose])
  return (
    <div onClick={onClose} style={{ position: "fixed", inset: 0, background: "rgba(15,23,42,0.55)", zIndex: 1200, display: "flex", alignItems: "center", justifyContent: "center", padding: "1rem", overscrollBehavior: "contain" }}>
      <div onClick={(e) => e.stopPropagation()} style={{ ...box, width: wide ? 720 : 520, maxWidth: "100%", maxHeight: "88vh", display: "flex", flexDirection: "column" }}>
        <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", padding: "0.85rem 1.1rem", borderBottom: "1px solid #f1f5f9" }}>
          <h4 style={{ margin: 0, fontSize: "1rem", fontWeight: 800, color: ink }}>{title}</h4>
          <button type="button" onClick={onClose} style={iconBtn} aria-label="Close"><X size={18} /></button>
        </div>
        <div style={{ padding: "0.4rem 1.1rem 1rem", overflowY: "auto", flex: 1 }}>{children}</div>
        {footer && <div style={{ padding: "0.75rem 1.1rem", borderTop: "1px solid #f1f5f9", display: "flex", justifyContent: "flex-end", gap: 8 }}>{footer}</div>}
      </div>
    </div>
  )
}

function I18nFields({ value, onChange, field = "Name" }) {
  const v = value || {}
  return (
    <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 8 }}>
      <div>
        <span style={label}>{field} in Hindi</span>
        <input style={input} value={v.hi || ""} onChange={(e) => onChange({ ...v, hi: e.target.value })} />
      </div>
      <div>
        <span style={label}>{field} in Marathi</span>
        <input style={input} value={v.mr || ""} onChange={(e) => onChange({ ...v, mr: e.target.value })} />
      </div>
    </div>
  )
}

function Toggle({ checked, onChange, children }) {
  return (
    <label style={{ display: "flex", alignItems: "center", gap: 8, fontSize: "0.85rem", color: "#334155", margin: "0.3rem 0", cursor: "pointer" }}>
      <input type="checkbox" checked={Boolean(checked)} onChange={(e) => onChange(e.target.checked)} />
      {children}
    </label>
  )
}

function ImageField({ value, onChange }) {
  return (
    <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
      {value
        ? <img src={value} alt="" style={{ width: 52, height: 52, borderRadius: 10, objectFit: "cover", border: `1px solid ${line}` }} />
        : <div style={{ width: 52, height: 52, borderRadius: 10, background: "#f0f9ff", border: `1px dashed ${line}` }} />}
      <label style={{ ...btn(false), position: "relative" }}>
        Choose picture
        <input
          type="file"
          accept="image/png,image/jpeg,image/webp"
          style={{ position: "absolute", inset: 0, opacity: 0, cursor: "pointer" }}
          onChange={async (e) => {
            const f = e.target.files?.[0]
            if (!f) return
            if (f.size > 4 * 1024 * 1024) { Swal.fire("Picture too large", "Use a picture under 4 MB.", "warning"); return }
            onChange(await fileToDataUrl(f))
          }}
        />
      </label>
      {value && <button type="button" style={btn(false)} onClick={() => onChange("")}>Remove</button>}
    </div>
  )
}

// ---------------------------------------------------------------- editors

function CategoryEditor({ category, onClose, onSaved }) {
  const [form, setForm] = useState(() => ({
    name: category?.name || "", code: category?.code || "", icon: category?.icon || "", description: category?.description || "",
    name_i18n: category?.name_i18n || {}, sort_order: category?.sort_order ?? 0, is_active: category ? category.is_active : true,
    defaults: category?.defaults || { inventory: false, tables: false, khata: false, token: false }
  }))
  const [busy, setBusy] = useState(false)
  const set = (patch) => setForm((f) => ({ ...f, ...patch }))
  const save = async () => {
    setBusy(true)
    try {
      await call(category ? `${API}/categories/${category.id}` : `${API}/categories`, { method: category ? "PUT" : "POST", body: JSON.stringify(form) })
      onSaved()
    } catch (err) { fail(err, "Could not save the category") } finally { setBusy(false) }
  }
  return (
    <Modal title={category ? `Edit ${category.name}` : "Add main category"} onClose={onClose}
      footer={<><button type="button" style={btn(false)} onClick={onClose}>Cancel</button><button type="button" style={btn(true)} onClick={save} disabled={busy}>{busy ? "Saving…" : "Save"}</button></>}>
      <span style={label}>Name</span>
      <input style={input} value={form.name} onChange={(e) => set({ name: e.target.value })} placeholder="e.g. Services" autoFocus />
      {!category && (<><span style={label}>Code (optional, made from the name)</span><input style={input} value={form.code} onChange={(e) => set({ code: e.target.value })} placeholder="services" /></>)}
      <I18nFields value={form.name_i18n} onChange={(name_i18n) => set({ name_i18n })} />
      <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 8 }}>
        <div><span style={label}>Icon (emoji)</span><input style={input} value={form.icon} onChange={(e) => set({ icon: e.target.value })} /></div>
        <div><span style={label}>Order</span><input style={input} type="number" value={form.sort_order} onChange={(e) => set({ sort_order: e.target.value })} /></div>
      </div>
      <span style={label}>Features a new shop type of this category starts with</span>
      {FEATURES.map((f) => (
        <Toggle key={f.key} checked={form.defaults[f.key]} onChange={(v) => set({ defaults: { ...form.defaults, [f.key]: v } })}>{f.label}</Toggle>
      ))}
      <span style={label}>Status</span>
      <Toggle checked={form.is_active} onChange={(v) => set({ is_active: v })}>Active (switched off: its shop types are not offered at sign-up)</Toggle>
    </Modal>
  )
}

function ShopTypeEditor({ shopType, categories, categoryId, onClose, onSaved }) {
  const [form, setForm] = useState(() => ({
    name: shopType?.name || "", code: shopType?.code || "", icon: shopType?.icon || "", image_url: shopType?.image_url || "",
    description: shopType?.description || "", name_i18n: shopType?.name_i18n || {}, description_i18n: shopType?.description_i18n || {},
    sort_order: shopType?.sort_order ?? 0, is_active: shopType ? shopType.is_active : true,
    show_at_signup: shopType ? shopType.show_at_signup : true, business_category_id: shopType?.business_category_id || categoryId,
    features: shopType?.features || null
  }))
  const [busy, setBusy] = useState(false)
  const set = (patch) => setForm((f) => ({ ...f, ...patch }))
  const category = categories.find((c) => c.id === form.business_category_id)
  const features = form.features || category?.defaults || {}
  const save = async () => {
    setBusy(true)
    try {
      const body = { ...form, features }
      if (shopType && body.image_url === shopType.image_url) delete body.image_url // unchanged: not uploaded again
      await call(shopType ? `${API}/shop-types/${shopType.id}` : `${API}/shop-types`, { method: shopType ? "PUT" : "POST", body: JSON.stringify(body) })
      onSaved()
    } catch (err) { fail(err, "Could not save the shop type") } finally { setBusy(false) }
  }
  return (
    <Modal title={shopType ? `Edit ${shopType.name}` : "Add shop type"} onClose={onClose}
      footer={<><button type="button" style={btn(false)} onClick={onClose}>Cancel</button><button type="button" style={btn(true)} onClick={save} disabled={busy}>{busy ? "Saving…" : "Save"}</button></>}>
      <span style={label}>Main category</span>
      <select style={input} value={form.business_category_id} disabled={Boolean(shopType)} onChange={(e) => set({ business_category_id: e.target.value, features: null })}>
        {categories.map((c) => <option key={c.id} value={c.id}>{c.icon} {c.name}</option>)}
      </select>
      <span style={label}>Name</span>
      <input style={input} value={form.name} onChange={(e) => set({ name: e.target.value })} placeholder="e.g. Tea Shop" autoFocus />
      {!shopType && (<><span style={label}>Code (optional, made from the name; cannot change later)</span><input style={input} value={form.code} onChange={(e) => set({ code: e.target.value })} placeholder="tea_shop" /></>)}
      <I18nFields value={form.name_i18n} onChange={(name_i18n) => set({ name_i18n })} />
      <span style={label}>Description (shown at sign-up)</span>
      <input style={input} value={form.description} onChange={(e) => set({ description: e.target.value })} />
      <I18nFields field="Description" value={form.description_i18n} onChange={(description_i18n) => set({ description_i18n })} />
      <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 8 }}>
        <div><span style={label}>Icon (emoji)</span><input style={input} value={form.icon} onChange={(e) => set({ icon: e.target.value })} /></div>
        <div><span style={label}>Order</span><input style={input} type="number" value={form.sort_order} onChange={(e) => set({ sort_order: e.target.value })} /></div>
      </div>
      <span style={label}>Picture (instead of the icon)</span>
      <ImageField value={form.image_url} onChange={(image_url) => set({ image_url })} />
      <span style={label}>Features</span>
      {FEATURES.map((f) => (
        <Toggle key={f.key} checked={features[f.key]} onChange={(v) => set({ features: { ...features, [f.key]: v } })}>{f.label}</Toggle>
      ))}
      <span style={label}>Status</span>
      <Toggle checked={form.is_active} onChange={(v) => set({ is_active: v })}>Active (switched off: hidden from sign-up and the catalog; its shops keep working)</Toggle>
      <Toggle checked={form.show_at_signup} onChange={(v) => set({ show_at_signup: v })}>Offered at sign-up</Toggle>
    </Modal>
  )
}

function GroupEditor({ group, shopType, onClose, onSaved }) {
  const [form, setForm] = useState(() => ({
    name: group?.name || "", icon: group?.icon || "", keywords: (group?.keywords || []).join(", "), name_i18n: group?.name_i18n || {},
    sort_order: group?.sort_order ?? 0, match_order: group?.match_order ?? 0, is_fallback: group?.is_fallback || false,
    is_active: group ? group.is_active !== false : true
  }))
  const [busy, setBusy] = useState(false)
  const set = (patch) => setForm((f) => ({ ...f, ...patch }))
  const save = async () => {
    setBusy(true)
    try {
      const body = { ...form, shop_type_id: shopType.id }
      await call(group ? `${API}/groups/${group.id}` : `${API}/groups`, { method: group ? "PUT" : "POST", body: JSON.stringify(body) })
      onSaved()
    } catch (err) { fail(err, "Could not save the group") } finally { setBusy(false) }
  }
  return (
    <Modal title={group ? `Edit group: ${group.name}` : `Add group to ${shopType.name}`} onClose={onClose}
      footer={<><button type="button" style={btn(false)} onClick={onClose}>Cancel</button><button type="button" style={btn(true)} onClick={save} disabled={busy}>{busy ? "Saving…" : "Save"}</button></>}>
      <span style={label}>Name</span>
      <input style={input} value={form.name} onChange={(e) => set({ name: e.target.value })} placeholder="e.g. Tea & Coffee" autoFocus />
      <I18nFields value={form.name_i18n} onChange={(name_i18n) => set({ name_i18n })} />
      <span style={label}>Words that put a product in this group (comma separated, matched in its category or name)</span>
      <textarea style={{ ...input, minHeight: 70 }} value={form.keywords} onChange={(e) => set({ keywords: e.target.value })} placeholder="tea, chai, coffee" />
      <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr 1fr", gap: 8 }}>
        <div><span style={label}>Icon (emoji)</span><input style={input} value={form.icon} onChange={(e) => set({ icon: e.target.value })} /></div>
        <div><span style={label}>Chip order</span><input style={input} type="number" value={form.sort_order} onChange={(e) => set({ sort_order: e.target.value })} /></div>
        <div><span style={label}>Matching order</span><input style={input} type="number" value={form.match_order} onChange={(e) => set({ match_order: e.target.value })} /></div>
      </div>
      <Toggle checked={form.is_fallback} onChange={(v) => set({ is_fallback: v })}>Catch-all (products that match no group go here)</Toggle>
      <Toggle checked={form.is_active} onChange={(v) => set({ is_active: v })}>Active</Toggle>
    </Modal>
  )
}

function ProductEditor({ product, category, shopTypes, presetShopTypeId, onClose, onSaved }) {
  const groups = useMemo(() => shopTypes.flatMap((st) => (st.groups || []).map((g) => ({ ...g, shopTypeName: st.name }))), [shopTypes])
  const [form, setForm] = useState(() => ({
    name: product?.name || "", price: product?.price ?? "", category: product?.category || "General", description: product?.description || "",
    aliases: product?.aliases || "",
    barcode: product?.barcode || "", image_url: product?.image_url || "", scope: product?.scope || "dedicated",
    product_group_id: product?.product_group_id || "", unit: product?.unit || "", gst_rate: product?.gst_rate ?? "",
    is_active: product ? product.is_active : true, name_i18n: product?.name_i18n || {},
    shop_type_ids: product ? (product.assignments || []).map((a) => a.shop_type_id) : (presetShopTypeId ? [presetShopTypeId] : [])
  }))
  const [busy, setBusy] = useState(false)
  const set = (patch) => setForm((f) => ({ ...f, ...patch }))
  const toggleType = (id) => set({ shop_type_ids: form.shop_type_ids.includes(id) ? form.shop_type_ids.filter((x) => x !== id) : [...form.shop_type_ids, id] })
  const save = async () => {
    setBusy(true)
    try {
      const body = { ...form, business_category_id: category.id }
      if (product && body.image_url === product.image_url) delete body.image_url
      if (body.product_group_id === "") body.product_group_id = product ? null : undefined
      await call(product ? `${API}/products/${product.id}` : `${API}/products`, { method: product ? "PUT" : "POST", body: JSON.stringify(body) })
      onSaved()
    } catch (err) { fail(err, "Could not save the product") } finally { setBusy(false) }
  }
  return (
    <Modal wide title={product ? `Edit ${product.name}` : `Add product to ${category.name}`} onClose={onClose}
      footer={<><button type="button" style={btn(false)} onClick={onClose}>Cancel</button><button type="button" style={btn(true)} onClick={save} disabled={busy}>{busy ? "Saving…" : "Save"}</button></>}>
      <div style={{ display: "grid", gridTemplateColumns: "2fr 1fr", gap: 8 }}>
        <div><span style={label}>Name</span><input style={input} value={form.name} onChange={(e) => set({ name: e.target.value })} autoFocus /></div>
        <div><span style={label}>Base price (₹)</span><input style={input} type="number" min="0" step="0.01" value={form.price} onChange={(e) => set({ price: e.target.value })} /></div>
      </div>
      <I18nFields value={form.name_i18n} onChange={(name_i18n) => set({ name_i18n })} />
      <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 8 }}>
        <div><span style={label}>Category text</span><input style={input} value={form.category} onChange={(e) => set({ category: e.target.value })} /></div>
        <div>
          <span style={label}>Menu group</span>
          <select style={input} value={form.product_group_id || ""} onChange={(e) => set({ product_group_id: e.target.value })}>
            <option value="">Placed by its name</option>
            {groups.map((g) => <option key={g.id} value={g.id}>{g.icon} {g.name} ({g.shopTypeName})</option>)}
          </select>
        </div>
      </div>
      <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr 1fr", gap: 8 }}>
        <div><span style={label}>Barcode</span><input style={input} value={form.barcode} onChange={(e) => set({ barcode: e.target.value })} /></div>
        <div><span style={label}>Unit (kg, l…; empty = pieces)</span><input style={input} value={form.unit} onChange={(e) => set({ unit: e.target.value })} /></div>
        <div><span style={label}>GST %</span><input style={input} type="number" min="0" max="28" value={form.gst_rate} onChange={(e) => set({ gst_rate: e.target.value })} /></div>
      </div>
      <span style={label}>Description</span>
      <input style={input} value={form.description} onChange={(e) => set({ description: e.target.value })} />
      <span style={label}>Alternate names (separate with ; — found by search, e.g. Golgappa; Puchka)</span>
      <input style={input} value={form.aliases} onChange={(e) => set({ aliases: e.target.value })} placeholder="Other names this item goes by" />
      <span style={label}>Picture</span>
      <ImageField value={form.image_url} onChange={(image_url) => set({ image_url })} />

      <span style={label}>Who sees it</span>
      <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
        {[["dedicated", "Only the shop types I tick (shown first)"], ["common", `Every ${category.name} shop type (shown after their own products)`]].map(([v, text]) => (
          <label key={v} style={{ ...btn(form.scope === v), cursor: "pointer" }}>
            <input type="radio" name="scope" checked={form.scope === v} onChange={() => set({ scope: v })} style={{ display: "none" }} />
            {text}
          </label>
        ))}
      </div>
      <span style={label}>{form.scope === "dedicated" ? "Shop types" : "Also pin it first for (optional)"}</span>
      <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
        {shopTypes.map((st) => (
          <label key={st.id} style={{ ...btn(form.shop_type_ids.includes(st.id)), cursor: "pointer" }}>
            <input type="checkbox" checked={form.shop_type_ids.includes(st.id)} onChange={() => toggleType(st.id)} style={{ display: "none" }} />
            {st.icon} {st.name}
          </label>
        ))}
      </div>
      <Toggle checked={form.is_active} onChange={(v) => set({ is_active: v })}>Shown in the catalog</Toggle>
    </Modal>
  )
}

// ---------------------------------------------------------------- products of other main categories

function ImportFromOtherCategories({ shopType, category, categories, onClose, onDone }) {
  const others = categories.filter((c) => c.id !== category.id)
  const sameCategoryTypes = (category.shop_types || []).filter((t) => t.id !== shopType.id)
  const [from, setFrom] = useState("all")
  const [search, setSearch] = useState("")
  const [items, setItems] = useState([])
  const [total, setTotal] = useState(0)
  const [loading, setLoading] = useState(false)
  const [picked, setPicked] = useState(() => new Map()) // id -> product
  const [busy, setBusy] = useState(false)
  const catName = (id) => categories.find((c) => c.id === id)?.name || ""

  useEffect(() => {
    const id = setTimeout(async () => {
      setLoading(true)
      try {
        const q = new URLSearchParams({ search, limit: "60", status: "active" })
        // "all" | "cat:<category id>" | "type:<shop type id>" (that type's dedicated products plus its category's common ones)
        if (from === "all") q.set("exclude_category_id", category.id)
        else if (from.startsWith("type:")) q.set("shop_type_id", from.slice(5))
        else q.set("category_id", from.slice(4))
        const res = await call(`${API}/products?${q}`, { noCache: true })
        setItems(res.items || [])
        setTotal(res.total || 0)
      } catch (err) { fail(err, "Could not load products") } finally { setLoading(false) }
    }, search ? 300 : 0)
    return () => clearTimeout(id)
  }, [from, search, category.id])

  const toggle = (p) => setPicked((prev) => {
    const next = new Map(prev)
    if (next.has(p.id)) next.delete(p.id)
    else next.set(p.id, p)
    return next
  })
  const allShown = items.length > 0 && items.every((p) => picked.has(p.id))
  const toggleAll = () => setPicked((prev) => {
    const next = new Map(prev)
    items.forEach((p) => (allShown ? next.delete(p.id) : next.set(p.id, p)))
    return next
  })

  const add = async () => {
    setBusy(true)
    try {
      const res = await call(`${API}/shop-types/${shopType.id}/import`, { method: "POST", body: JSON.stringify({ product_ids: [...picked.keys()] }) })
      const parts = []
      if (res.copied) parts.push(`${res.copied} added to ${category.name}`)
      if (res.assigned) parts.push(`${res.assigned} matched a ${category.name} product of the same name`)
      if (res.already) parts.push(`${res.already} already shown`)
      Swal.fire({ title: `Added to ${shopType.name}`, text: parts.join(", ") + ".", icon: "success", confirmButtonColor: blue, timer: 2600 })
      onDone()
    } catch (err) { fail(err, "Could not add the products") } finally { setBusy(false) }
  }

  return (
    <Modal wide title={`Add products from other categories to ${shopType.name}`} onClose={onClose}
      footer={<>
        <span style={{ marginRight: "auto", fontSize: "0.8rem", color: muted, alignSelf: "center" }}>{picked.size} selected</span>
        <button type="button" style={btn(false)} onClick={onClose}>Cancel</button>
        <button type="button" style={btn(true)} onClick={add} disabled={busy || picked.size === 0}>{busy ? "Adding…" : `Add ${picked.size || ""} to ${shopType.name}`}</button>
      </>}>
      <div style={{ display: "flex", gap: 8, margin: "0.6rem 0", flexWrap: "wrap" }}>
        <div style={{ position: "relative", flex: "1 1 220px" }}>
          <Search size={14} style={{ position: "absolute", left: 9, top: 11, color: muted }} />
          <input style={{ ...input, paddingLeft: 28 }} placeholder="Search products" value={search} onChange={(e) => setSearch(e.target.value)} autoFocus />
        </div>
        <select style={{ ...input, width: "auto" }} value={from} onChange={(e) => setFrom(e.target.value)}>
          <option value="all">All other categories</option>
          {others.map((c) => (
            <optgroup key={c.id} label={`${c.icon || ""} ${c.name}`.trim()}>
              <option value={`cat:${c.id}`}>All {c.name} products</option>
              {(c.shop_types || []).map((t) => <option key={t.id} value={`type:${t.id}`}>{t.icon || "🏪"} {t.name}</option>)}
            </optgroup>
          ))}
          {sameCategoryTypes.length > 0 && (
            <optgroup label={`${category.icon || ""} ${category.name} (this category)`.trim()}>
              {sameCategoryTypes.map((t) => <option key={t.id} value={`type:${t.id}`}>{t.icon || "🏪"} {t.name}</option>)}
            </optgroup>
          )}
        </select>
      </div>
      <div style={{ fontSize: "0.76rem", color: muted, marginBottom: 6 }}>
        A product is copied into {category.name} (name, picture, price, barcode) and shown first to {shopType.name} shops. You can then change its price or group here without changing the original.
      </div>
      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", padding: "4px 2px" }}>
        <span style={{ fontSize: "0.78rem", color: muted }}>{loading ? "Loading…" : `${total} product${total === 1 ? "" : "s"}${total > items.length ? `, first ${items.length} shown: search to find more` : ""}`}</span>
        {items.length > 0 && <button type="button" style={{ ...iconBtn, fontSize: "0.8rem", fontWeight: 700 }} onClick={toggleAll}>{allShown ? "Clear these" : "Select all shown"}</button>}
      </div>
      <div style={{ border: `1px solid ${line}`, borderRadius: 10, maxHeight: 360, overflowY: "auto" }}>
        {items.map((p) => {
          const on = picked.has(p.id)
          return (
            <label key={p.id} style={{ display: "flex", alignItems: "center", gap: 10, padding: "0.5rem 0.7rem", borderBottom: "1px solid #f0f9ff", cursor: "pointer", background: on ? "#f0f9ff" : "#fff" }}>
              <input type="checkbox" checked={on} onChange={() => toggle(p)} />
              <img src={p.image_url || defaultImageFor({ name: p.name, category: p.category })} alt="" style={{ width: 34, height: 34, borderRadius: 6, objectFit: "cover", flexShrink: 0 }} />
              <span style={{ flex: 1, minWidth: 0 }}>
                <span style={{ display: "block", fontWeight: 700, color: ink, fontSize: "0.86rem", whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>{p.name}</span>
                <span style={{ display: "block", fontSize: "0.72rem", color: muted }}>{catName(p.business_category_id)} · {p.category}{p.assignments?.length ? ` · ${p.assignments.map((a) => a.name).join(", ")}` : ""}</span>
              </span>
              <span style={{ fontSize: "0.84rem", fontWeight: 700, color: ink }}>{money(p.price)}</span>
            </label>
          )
        })}
        {!loading && items.length === 0 && <div style={{ padding: "1.5rem", textAlign: "center", color: muted, fontSize: "0.85rem" }}>No products found.</div>}
      </div>
    </Modal>
  )
}

// ---------------------------------------------------------------- products of one shop type / category

const PAGE_SIZE = 10

// page numbers: up to 10 at a time around the current page, with first/last jumps
function Pager({ page, pages, onPage }) {
  const span = 10
  let start = Math.max(1, page - Math.floor(span / 2))
  const end = Math.min(pages, start + span - 1)
  start = Math.max(1, end - span + 1)
  const nums = []
  for (let n = start; n <= end; n += 1) nums.push(n)
  return (
    <div className="acs-pager">
      <button type="button" disabled={page <= 1} onClick={() => onPage(page - 1)}>‹ Prev</button>
      {start > 1 && <><button type="button" onClick={() => onPage(1)}>1</button>{start > 2 && <span>…</span>}</>}
      {nums.map((n) => (
        <button key={n} type="button" className={n === page ? "on" : ""} aria-current={n === page ? "page" : undefined} onClick={() => onPage(n)}>{n}</button>
      ))}
      {end < pages && <>{end < pages - 1 && <span>…</span>}<button type="button" onClick={() => onPage(pages)}>{pages}</button></>}
      <button type="button" disabled={page >= pages} onClick={() => onPage(page + 1)}>Next ›</button>
    </div>
  )
}

function ProductsPanel({ category, shopType, categories, onChanged }) {
  const [items, setItems] = useState([])
  const [total, setTotal] = useState(0)
  const [page, setPage] = useState(1)
  const [pages, setPages] = useState(1)
  const [search, setSearch] = useState("")
  const [scope, setScope] = useState("all")
  const [loading, setLoading] = useState(false)
  const [editing, setEditing] = useState(null) // product | "new"
  const [importing, setImporting] = useState(false)
  const [uploadingExcel, setUploadingExcel] = useState(false)

  // only the newest request may fill the list: the full list (no search) is the slowest to come back, and used to
  // land after a search's answer and put every product back, so the search looked like it did nothing
  const loadSeq = useRef(0)
  const load = useCallback(async () => {
    const seq = ++loadSeq.current
    setLoading(true)
    try {
      const q = new URLSearchParams({ category_id: category.id, scope, search: search.trim(), page: String(page), limit: String(PAGE_SIZE) })
      if (shopType) q.set("shop_type_id", shopType.id)
      const res = await call(`${API}/products?${q}`, { noCache: true })
      if (seq !== loadSeq.current) return
      setItems(res.items || [])
      setTotal(res.total || 0)
      setPages(res.pages || 1)
    } catch (err) {
      if (seq === loadSeq.current) fail(err, "Could not load products")
    } finally {
      if (seq === loadSeq.current) setLoading(false)
    }
  }, [category.id, shopType?.id, scope, search, page])

  useEffect(() => { const id = setTimeout(load, search ? 300 : 0); return () => clearTimeout(id) }, [load, search])
  useEffect(() => { setPage(1) }, [category.id, shopType?.id, scope, search])

  const dedicatedHere = (p) => shopType && (p.assignments || []).some((a) => a.shop_type_id === shopType.id)
  const ownList = items.filter(dedicatedHere)

  // moves a dedicated product up or down in this shop type's whole list (across pages; the whole order is saved)
  const move = async (p, dir) => {
    try {
      const all = await call(`${API}/products?${new URLSearchParams({ shop_type_id: shopType.id, scope: "all", limit: "200" })}`, { noCache: true })
      const ids = (all.items || []).filter(dedicatedHere).map((x) => x.id)
      const i = ids.indexOf(p.id)
      const j = i + dir
      if (i < 0 || j < 0 || j >= ids.length) return
      ;[ids[i], ids[j]] = [ids[j], ids[i]]
      await call(`${API}/shop-types/${shopType.id}/products`, { method: "PUT", body: JSON.stringify({ product_ids: ids }) })
      // follow the product when it moves onto the next or previous page
      const at = (page - 1) * PAGE_SIZE + items.findIndex((x) => x.id === p.id) + dir
      const nextPage = Math.floor(at / PAGE_SIZE) + 1
      if (nextPage !== page && nextPage >= 1) setPage(nextPage)
      else load()
    } catch (err) { fail(err, "Could not change the order") }
  }

  const remove = async (p) => {
    const ok = await Swal.fire({
      title: `Delete "${p.name}"?`,
      text: p.shops_using ? `${p.shops_using} shop${p.shops_using === 1 ? " has" : "s have"} it in their menu: it leaves the catalog and stays in their menus.` : "It leaves the catalog.",
      icon: "warning", showCancelButton: true, confirmButtonText: "Delete", confirmButtonColor: "#dc2626", reverseButtons: true
    })
    if (!ok.isConfirmed) return
    try { await call(`${API}/products/${p.id}`, { method: "DELETE" }); load(); onChanged() } catch (err) { fail(err, "Could not delete") }
  }

  return (
    <div style={{ ...box, padding: "0.9rem" }}>
      <div style={{ display: "flex", gap: 8, alignItems: "center", flexWrap: "wrap", marginBottom: 10 }}>
        <div style={{ position: "relative", flex: "1 1 220px" }}>
          <Search size={14} style={{ position: "absolute", left: 9, top: 11, color: muted }} />
          <input style={{ ...input, paddingLeft: 28 }} placeholder="Search products" value={search} onChange={(e) => setSearch(e.target.value)} />
        </div>
        <select style={{ ...input, width: "auto" }} value={scope} onChange={(e) => setScope(e.target.value)}>
          <option value="all">All</option>
          <option value="dedicated">Dedicated</option>
          <option value="common">Common</option>
        </select>
        {shopType && categories.length > 1 && (
          <button type="button" style={btn(false)} onClick={() => setImporting(true)}><Layers size={14} /> Add from other categories</button>
        )}
        <button type="button" style={btn(false)} onClick={() => setUploadingExcel(true)}><FileSpreadsheet size={14} /> Upload Excel</button>
        <button type="button" style={btn(true)} onClick={() => setEditing("new")}><Plus size={14} /> Add product</button>
      </div>
      <div style={{ fontSize: "0.78rem", color: muted, marginBottom: 6 }}>
        {loading ? "Loading…" : search.trim()
          ? (total ? `${total} product${total === 1 ? "" : "s"} match “${search.trim()}”` : `No products match “${search.trim()}”`)
          : `${total} product${total === 1 ? "" : "s"}${shopType ? ` that ${shopType.name} shops see: their own first, then the common ones` : ` in ${category.name}`}`}
      </div>
      <div style={{ overflowX: "auto" }}>
        <table style={{ width: "100%", borderCollapse: "collapse", fontSize: "0.85rem" }}>
          <thead>
            <tr style={{ background: "#f0f9ff", color: "#475569", textAlign: "left" }}>
              <th style={{ padding: 8 }}>Product</th><th style={{ padding: 8 }}>Price</th><th style={{ padding: 8 }}>Who sees it</th><th style={{ padding: 8 }}>Status</th><th style={{ padding: 8, width: 130 }} />
            </tr>
          </thead>
          <tbody>
            {items.map((p) => {
              const own = dedicatedHere(p)
              const idx = ownList.indexOf(p)
              return (
                <tr key={p.id} style={{ borderBottom: "1px solid #f0f9ff" }}>
                  <td style={{ padding: 8 }}>
                    <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                      <img src={p.image_url || defaultImageFor({ name: p.name, category: p.category })} alt="" style={{ width: 34, height: 34, borderRadius: 6, objectFit: "cover" }} />
                      <div>
                        <div style={{ fontWeight: 700, color: ink }}>{p.name}</div>
                        <div style={{ fontSize: "0.72rem", color: muted }}>{p.category}{p.barcode ? ` · ${p.barcode}` : ""}</div>
                      </div>
                    </div>
                  </td>
                  <td style={{ padding: 8 }}>{money(p.price)}</td>
                  <td style={{ padding: 8, fontSize: "0.78rem" }}>
                    {p.scope === "common"
                      ? <span style={{ color: "#1e3a8a", fontWeight: 700 }}>Every {category.name} shop{p.assignments?.length ? ` (pinned: ${p.assignments.map((a) => a.name).join(", ")})` : ""}</span>
                      : (p.assignments || []).map((a) => a.name).join(", ") || <span style={{ color: "#dc2626" }}>No shop type</span>}
                  </td>
                  <td style={{ padding: 8 }}>
                    <span style={{ fontSize: "0.72rem", fontWeight: 700, padding: "2px 8px", borderRadius: 10, background: p.is_active ? "#e0f2fe" : "#f1f5f9", color: p.is_active ? blue : muted }}>
                      {p.is_active ? "Shown" : "Hidden"}
                    </span>
                  </td>
                  <td style={{ padding: 8, whiteSpace: "nowrap", textAlign: "right" }}>
                    {own && <>
                      <button type="button" style={iconBtn} title="Move up" disabled={idx < 0 || (page === 1 && idx === 0)} onClick={() => move(p, -1)}><ArrowUp size={15} /></button>
                      <button type="button" style={iconBtn} title="Move down" disabled={idx < 0 || (idx === ownList.length - 1 && (ownList.length < items.length || page >= pages))} onClick={() => move(p, 1)}><ArrowDown size={15} /></button>
                    </>}
                    <button type="button" style={iconBtn} title="Edit" onClick={() => setEditing(p)}><Edit2 size={15} /></button>
                    <button type="button" style={{ ...iconBtn, color: "#dc2626" }} title="Delete" onClick={() => remove(p)}><Trash2 size={15} /></button>
                  </td>
                </tr>
              )
            })}
            {!loading && items.length === 0 && (
              <tr><td colSpan={5} style={{ padding: "1.5rem", textAlign: "center", color: muted }}>No products here yet.</td></tr>
            )}
          </tbody>
        </table>
      </div>
      {pages > 1 && <Pager page={page} pages={pages} onPage={setPage} />}
      {importing && (
        <ImportFromOtherCategories
          shopType={shopType}
          category={category}
          categories={categories}
          onClose={() => setImporting(false)}
          onDone={() => { setImporting(false); load(); onChanged() }}
        />
      )}
      {editing && (
        <ProductEditor
          product={editing === "new" ? null : editing}
          category={category}
          shopTypes={category.shop_types}
          presetShopTypeId={shopType?.id}
          onClose={() => setEditing(null)}
          onSaved={() => { setEditing(null); load(); onChanged() }}
        />
      )}
      {uploadingExcel && (
        <CatalogExcelUploadModal
          category={category}
          shopType={shopType}
          onClose={() => setUploadingExcel(false)}
          onDone={(opts) => {
            if (!opts?.keepOpen) setUploadingExcel(false)
            load()
            onChanged()
          }}
        />
      )}
    </div>
  )
}

// ---------------------------------------------------------------- the page

// What a shop of this type sees in its catalog, in order: its own products, the category's common ones, then what is
// picked here, one after another: a whole main category, or another shop type's products (its dedicated ones plus its
// category's common ones). Saved as soon as it changes.
function LinkedCategoriesCard({ shopType, category, categories, linksReady, onChanged }) {
  const [busy, setBusy] = useState(false)
  const [pick, setPick] = useState("")
  const links = shopType.links || []
  const keyOf = (l) => `${l.kind}:${l.id}`
  const linkedKeys = new Set(links.map(keyOf))
  const count = (n, word) => `${n} ${word}${n === 1 ? "" : "s"}`
  const allTypes = categories.flatMap((c) => (c.shop_types || []).map((t) => ({ ...t, cat: c })))
  const describe = (l) => {
    if (l.kind === "category") {
      const c = categories.find((x) => x.id === l.id)
      return c && { icon: c.icon, name: `All ${c.name}`, sub: `every product of this main category · ${count(c.active_products || 0, "product")}`, off: !c.is_active }
    }
    const t = allTypes.find((x) => x.id === l.id)
    return t && {
      icon: t.icon || "🏪", image: t.image_url, name: t.name,
      sub: `${t.cat.name} · ${count(t.dedicated_products, "own product")}${t.cat.common_products > 0 ? ` + ${t.cat.common_products} common` : ""}`,
      off: !t.is_active
    }
  }
  const rows = links.map((l) => ({ l, d: describe(l) })).filter((x) => x.d)

  const save = async (next) => {
    setBusy(true)
    try {
      await call(`${API}/shop-types/${shopType.id}`, { method: "PUT", body: JSON.stringify({ links: next }) })
      setPick("")
      onChanged()
    } catch (err) { fail(err, "Could not save") } finally { setBusy(false) }
  }
  const move = (i, d) => {
    const next = [...links]
    const [x] = next.splice(i, 1)
    next.splice(i + d, 0, x)
    save(next)
  }
  const add = () => {
    const [kind, id] = [pick.slice(0, pick.indexOf(":")), pick.slice(pick.indexOf(":") + 1)]
    if (kind && id) save([...links, { kind, id }])
  }

  return (
    <div className="acs-linked" style={box}>
      <div className="acs-linked-head">
        <div>
          <div className="acs-linked-title"><Layers size={15} /> Products these shops see</div>
          <div className="acs-linked-sub">In this order. Add a shop type or a whole main category to also show its products after this shop type's own.</div>
        </div>
      </div>
      <ol className="acs-linked-list">
        <li className="acs-linked-item own">
          <span className="acs-linked-no">1</span>
          <span className="acs-tile">{shopType.image_url ? <img src={shopType.image_url} alt="" /> : (shopType.icon || "🏪")}</span>
          <span className="acs-linked-text">
            <b>{shopType.name}</b>
            <span>{count(shopType.dedicated_products, "dedicated product")}{category.common_products > 0 ? ` + ${category.common_products} common` : ""}</span>
          </span>
        </li>
        {rows.map(({ l, d }, i) => (
          <li key={keyOf(l)} className="acs-linked-item">
            <span className="acs-linked-no">{i + 2}</span>
            <span className="acs-tile">{d.image ? <img src={d.image} alt="" /> : (d.icon || <Layers size={14} />)}</span>
            <span className="acs-linked-text">
              <b>{d.name}</b>
              <span>{d.sub}{d.off ? " · switched off, not shown" : ""}</span>
            </span>
            <span className="acs-linked-actions">
              <button type="button" className="acs-icon-btn" title="Move up" disabled={busy || i === 0} onClick={() => move(links.indexOf(l), -1)}><ArrowUp size={14} /></button>
              <button type="button" className="acs-icon-btn" title="Move down" disabled={busy || i === rows.length - 1} onClick={() => move(links.indexOf(l), 1)}><ArrowDown size={14} /></button>
              <button type="button" className="acs-icon-btn danger" title="Remove" disabled={busy} onClick={() => save(links.filter((x) => x !== l))}><X size={14} /></button>
            </span>
          </li>
        ))}
      </ol>
      {!linksReady ? (
        <div className="acs-linked-note"><Info size={14} /> Run <code>npm run catalog:migrate</code> on the API to use this.</div>
      ) : (
        <div className="acs-linked-add">
          <select value={pick} onChange={(e) => setPick(e.target.value)} disabled={busy}>
            <option value="">Choose a shop type or main category…</option>
            {categories.map((c) => {
              const types = (c.shop_types || []).filter((t) => t.id !== shopType.id && !linkedKeys.has(`shop_type:${t.id}`))
              const wholeOk = c.id !== category.id && !linkedKeys.has(`category:${c.id}`)
              if (!types.length && !wholeOk) return null
              return (
                <optgroup key={c.id} label={`${c.icon || ""} ${c.name}`.trim()}>
                  {types.map((t) => (
                    <option key={t.id} value={`shop_type:${t.id}`}>
                      {t.icon || "🏪"} {t.name} ({count(t.dedicated_products + (c.common_products || 0), "product")})
                    </option>
                  ))}
                  {wholeOk && <option value={`category:${c.id}`}>All {c.name} products ({c.active_products || 0})</option>}
                </optgroup>
              )
            })}
          </select>
          <button type="button" style={btn(true)} disabled={busy || !pick} onClick={add}>
            <Plus size={14} /> {busy ? "Saving…" : "Add"}
          </button>
        </div>
      )}
    </div>
  )
}

export function AdminCatalogSetup() {
  const [data, setData] = useState(null)
  const [enabled, setEnabled] = useState(false)
  const [linksReady, setLinksReady] = useState(false)
  const [error, setError] = useState("")
  const [loading, setLoading] = useState(true)
  const [selected, setSelected] = useState(null) // { categoryId, shopTypeId|null }
  const [tab, setTab] = useState("products") // products | groups
  const [editor, setEditor] = useState(null) // { kind, item, ... }

  const load = useCallback(async () => {
    setLoading(true)
    try {
      const res = await call(`${API}/overview`, { noCache: true })
      setData(res.categories || [])
      setEnabled(Boolean(res.enabled))
      setLinksReady(Boolean(res.links_ready))
      setError("")
      setSelected((s) => {
        if (s) return s
        return res.categories?.[0] ? { categoryId: res.categories[0].id, shopTypeId: res.categories[0].shop_types?.[0]?.id || null } : null
      })
    } catch (err) {
      setError(errorText(err, "Could not load the catalog setup"))
    } finally { setLoading(false) }
  }, [])
  useEffect(() => { load() }, [load])

  const category = data?.find((c) => c.id === selected?.categoryId) || null
  const shopType = category?.shop_types.find((t) => t.id === selected?.shopTypeId) || null

  const removeShopType = async (st) => {
    const used = Number(st.shops) || 0
    let moveTo = ""
    if (used > 0) {
      // the shops using it move to another shop type first (their menus, bills and settings stay as they are)
      const inputOptions = {}
      for (const c of data || []) {
        const opts = {}
        for (const t of c.shop_types || []) if (t.id !== st.id) opts[t.id] = `${t.icon || "🏪"} ${t.name}${t.is_active === false ? " (off)" : ""}`
        if (Object.keys(opts).length) inputOptions[`${c.icon || ""} ${c.name}`.trim()] = opts
      }
      const pick = await Swal.fire({
        title: `Delete ${st.name}?`,
        html: `<b>${used}</b> shop${used === 1 ? " uses" : "s use"} this shop type. Choose the shop type to move ${used === 1 ? "it" : "them"} to; ${used === 1 ? "its" : "their"} menu, bills and settings stay as they are.`,
        icon: "warning",
        input: "select",
        inputOptions,
        inputPlaceholder: "Move the shops to…",
        inputValidator: (v) => (v ? undefined : "Choose a shop type"),
        showCancelButton: true,
        confirmButtonText: `Move ${used} shop${used === 1 ? "" : "s"} and delete`,
        confirmButtonColor: "#dc2626",
        reverseButtons: true
      })
      if (!pick.isConfirmed || !pick.value) return
      moveTo = pick.value
    } else {
      const ok = await Swal.fire({ title: `Delete ${st.name}?`, text: "No shop uses it. It is removed from sign-up and the catalog.", icon: "warning", showCancelButton: true, confirmButtonText: "Delete", confirmButtonColor: "#dc2626", reverseButtons: true })
      if (!ok.isConfirmed) return
    }
    try {
      const res = await call(`${API}/shop-types/${st.id}${moveTo ? `?move_to=${encodeURIComponent(moveTo)}` : ""}`, { method: "DELETE" })
      setSelected({ categoryId: category.id, shopTypeId: null })
      load()
      if (res?.moved_shops) Swal.fire({ title: `${st.name} deleted`, text: `${res.moved_shops} shop${res.moved_shops === 1 ? " was" : "s were"} moved.`, icon: "success", confirmButtonColor: blue, timer: 2600 })
    } catch (err) { fail(err, "Could not delete") }
  }
  const removeGroup = async (g) => {
    const ok = await Swal.fire({ title: `Delete group ${g.name}?`, text: "Its products are then placed by their names.", icon: "warning", showCancelButton: true, confirmButtonText: "Delete", confirmButtonColor: "#dc2626", reverseButtons: true })
    if (!ok.isConfirmed) return
    try { await call(`${API}/groups/${g.id}`, { method: "DELETE" }); load() } catch (err) { fail(err, "Could not delete") }
  }

  if (loading && !data) return <div style={{ padding: "2rem", color: muted }}>Loading catalog setup…</div>
  if (error) {
    return (
      <div style={{ ...box, padding: "1.25rem", display: "flex", gap: 10, alignItems: "flex-start" }}>
        <Info size={18} color={blue} style={{ flexShrink: 0, marginTop: 2 }} />
        <div>
          <div style={{ fontWeight: 800, color: ink }}>Catalog setup is not available yet</div>
          <div style={{ fontSize: "0.85rem", color: muted, marginTop: 4 }}>{error}</div>
          <button type="button" style={{ ...btn(false), marginTop: 10 }} onClick={load}><RefreshCw size={14} /> Try again</button>
        </div>
      </div>
    )
  }

  return (
    <div>
      {!enabled && (
        <div style={{ ...box, background: "#fffbeb", borderColor: "#fde68a", padding: "0.7rem 0.9rem", fontSize: "0.82rem", color: "#92400e", marginBottom: 12, display: "flex", gap: 8 }}>
          <Info size={16} style={{ flexShrink: 0, marginTop: 1 }} />
          <span>Shops still see the old catalog: the API has <b>CATALOG_V2</b> off. You can set things up here now; edits to existing products are also copied to the old catalog. New shop types, groups and common products appear for shops once it is switched on.</span>
        </div>
      )}

      <div style={{ display: "grid", gridTemplateColumns: "minmax(220px, 280px) 1fr", gap: 14, alignItems: "start" }}>
        {/* categories and shop types (styles: Admin.css .acs-*) */}
        <div className="acs-side" style={box}>
          <div className="acs-side-head">
            <span className="acs-side-title"><Layers size={16} /> Main categories</span>
            <button type="button" className="acs-icon-btn" title="Refresh" onClick={load}><RefreshCw size={15} className={loading ? "spin" : ""} /></button>
          </div>
          {data.map((c) => {
            const catOn = selected?.categoryId === c.id && !selected?.shopTypeId
            return (
              <div key={c.id} className={`acs-cat ${c.is_active ? "" : "is-off"}`}>
                <div className={`acs-cat-row ${catOn ? "selected" : ""}`} onClick={() => setSelected({ categoryId: c.id, shopTypeId: null })}>
                  <span className="acs-tile acs-tile-cat">{c.icon || <Layers size={15} />}</span>
                  <span className="acs-cat-text">
                    <span className="acs-cat-name">{c.name}</span>
                    <span className="acs-meta">
                      {c.shop_types.length} shop type{c.shop_types.length === 1 ? "" : "s"}
                      {c.common_products > 0 && <> · {c.common_products} common</>}
                      {!c.is_active && <> · off</>}
                    </span>
                  </span>
                  <button type="button" className="acs-icon-btn acs-edit" title="Edit category" onClick={(e) => { e.stopPropagation(); setEditor({ kind: "category", item: c }) }}><Edit2 size={13} /></button>
                </div>
                <div className="acs-types">
                  {c.shop_types.map((st) => (
                    <div
                      key={st.id}
                      className={`acs-type-row ${selected?.shopTypeId === st.id ? "selected" : ""} ${st.is_active ? "" : "is-off"}`}
                      onClick={() => setSelected({ categoryId: c.id, shopTypeId: st.id })}
                    >
                      {st.image_url
                        ? <img src={st.image_url} alt="" className="acs-tile acs-tile-img" />
                        : <span className="acs-tile">{st.icon || "🏪"}</span>}
                      <span className="acs-type-text">
                        <span className="acs-type-name">{st.name}</span>
                        <span className="acs-meta">
                          {st.shops} shop{st.shops === 1 ? "" : "s"} · {st.dedicated_products} product{st.dedicated_products === 1 ? "" : "s"}
                          {(st.links || []).length > 0 && <> · +{st.links.map((l) => (l.kind === "category"
                            ? data.find((x) => x.id === l.id)?.name
                            : data.flatMap((x) => x.shop_types || []).find((x) => x.id === l.id)?.name)).filter(Boolean).join(", ")}</>}
                        </span>
                      </span>
                    </div>
                  ))}
                  <button type="button" className="acs-add-type" onClick={() => setEditor({ kind: "shopType", item: null, categoryId: c.id })}>
                    <Plus size={13} /> Add shop type
                  </button>
                </div>
              </div>
            )
          })}
          <button type="button" className="acs-add-cat" onClick={() => setEditor({ kind: "category", item: null })}>
            <Plus size={15} /> Add main category
          </button>
        </div>

        {/* the selected category or shop type */}
        <div>
          {category && (
            <div style={{ ...box, padding: "0.85rem 1rem", marginBottom: 12, display: "flex", alignItems: "center", gap: 12, flexWrap: "wrap" }}>
              {shopType?.image_url ? <img src={shopType.image_url} alt="" style={{ width: 44, height: 44, borderRadius: 10, objectFit: "cover" }} /> : <span style={{ fontSize: "1.8rem" }}>{shopType ? shopType.icon || "🏪" : category.icon}</span>}
              <div style={{ flex: 1, minWidth: 200 }}>
                <div style={{ fontWeight: 800, color: ink, fontSize: "1.05rem" }}>
                  {shopType ? shopType.name : `${category.name}: every shop type`}
                  {shopType && !shopType.is_active && <span style={{ marginLeft: 8, fontSize: "0.7rem", color: muted }}>(switched off)</span>}
                </div>
                <div style={{ fontSize: "0.78rem", color: muted, marginTop: 2 }}>
                  {shopType
                    ? <>{category.name} · code <code>{shopType.code}</code> · {shopType.shops} shop{shopType.shops === 1 ? "" : "s"} · {FEATURES.filter((f) => shopType.features[f.key]).map((f) => f.label.split(" (")[0]).join(", ") || "no extra features"}{shopType.show_at_signup ? "" : " · not offered at sign-up"}</>
                    : "Products here can be common (every shop type of this category) or dedicated to chosen shop types."}
                </div>
              </div>
              {shopType && <>
                <button type="button" style={btn(false)} onClick={() => setEditor({ kind: "shopType", item: shopType })}><Edit2 size={14} /> Edit</button>
                <button type="button" style={{ ...btn(false), color: "#dc2626" }} onClick={() => removeShopType(shopType)}><Trash2 size={14} /> Delete</button>
              </>}
            </div>
          )}

          {shopType && (
            <LinkedCategoriesCard shopType={shopType} category={category} categories={data} linksReady={linksReady} onChanged={load} />
          )}

          {shopType && (
            <div style={{ display: "flex", gap: 6, marginBottom: 10 }}>
              <button type="button" style={btn(tab === "products")} onClick={() => setTab("products")}><Package size={14} /> Products</button>
              <button type="button" style={btn(tab === "groups")} onClick={() => setTab("groups")}><Tag size={14} /> Menu groups ({shopType.groups.length})</button>
            </div>
          )}

          {category && (!shopType || tab === "products") && (
            <ProductsPanel key={`${category.id}-${shopType?.id || "all"}`} category={category} shopType={shopType} categories={data} onChanged={load} />
          )}

          {shopType && tab === "groups" && (
            <div style={{ ...box, padding: "0.9rem" }}>
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 12, marginBottom: 8 }}>
                <span style={{ fontSize: "0.8rem", color: muted }}>The filter chips on this shop type's Menu and New Bill. A product goes to the first group (by matching order) whose words match its category or name.</span>
                <button type="button" style={{ ...btn(true), whiteSpace: "nowrap", flexShrink: 0 }} onClick={() => setEditor({ kind: "group", item: null })}><Plus size={14} /> Add group</button>
              </div>
              {shopType.groups.map((g) => (
                <div key={g.id} style={{ display: "flex", alignItems: "center", gap: 10, padding: "0.55rem 0.4rem", borderBottom: "1px solid #f0f9ff", opacity: g.is_active ? 1 : 0.5 }}>
                  <span style={{ fontSize: "1.2rem" }}>{g.icon}</span>
                  <div style={{ flex: 1, minWidth: 0 }}>
                    <div style={{ fontWeight: 700, color: ink, fontSize: "0.88rem" }}>
                      {g.name}
                      {g.is_fallback && <span style={{ marginLeft: 6, fontSize: "0.68rem", background: "#eef2ff", color: "#1e3a8a", padding: "1px 7px", borderRadius: 10 }}>catch-all</span>}
                    </div>
                    <div style={{ fontSize: "0.72rem", color: muted, whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>
                      {(g.keywords || []).join(", ") || "no words"}
                    </div>
                  </div>
                  <span style={{ fontSize: "0.7rem", color: muted }}>chip {g.sort_order} · match {g.match_order}</span>
                  <button type="button" style={iconBtn} onClick={() => setEditor({ kind: "group", item: g })}><Edit2 size={14} /></button>
                  {!g.is_fallback && <button type="button" style={{ ...iconBtn, color: "#dc2626" }} onClick={() => removeGroup(g)}><Trash2 size={14} /></button>}
                </div>
              ))}
            </div>
          )}

          {!category && <div style={{ ...box, padding: "2rem", textAlign: "center", color: muted }}><Store size={20} /> Pick a main category or shop type.</div>}
        </div>
      </div>

      {editor?.kind === "category" && (
        <CategoryEditor category={editor.item} onClose={() => setEditor(null)} onSaved={() => { setEditor(null); load() }} />
      )}
      {editor?.kind === "shopType" && (
        <ShopTypeEditor
          shopType={editor.item}
          categories={data}
          categoryId={editor.categoryId || category?.id}
          onClose={() => setEditor(null)}
          onSaved={() => { setEditor(null); load() }}
        />
      )}
      {editor?.kind === "group" && shopType && (
        <GroupEditor group={editor.item} shopType={shopType} onClose={() => setEditor(null)} onSaved={() => { setEditor(null); load() }} />
      )}
    </div>
  )
}
