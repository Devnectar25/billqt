import { useEffect, useRef, useState } from "react"
import { Store, ChevronDown, Check, Search } from "lucide-react"
import { useTranslation } from "react-i18next"

// Sign-up: the shop category picker. A field like the others; it opens a list of shop types under their main
// category (Token-Based, Inventory, POS, and any the admin adds), with their icon or picture.
// groups: [{ key, label, items: [{ id, label, icon, image, desc }] }]
// the main categories in the order shops know them best; any other (Fertilizer Shop, ones the admin adds) after these
const GROUP_ORDER = ["token_based", "inventory", "pos"]
const groupRank = (key) => { const i = GROUP_ORDER.indexOf(key); return i < 0 ? GROUP_ORDER.length : i }

export function CategoryDropdown({ groups: rawGroups, value, onChange, placeholder, hasError, ariaLabel }) {
  const groups = [...rawGroups].sort((a, b) => groupRank(a.key) - groupRank(b.key))
  const { t } = useTranslation()
  const [open, setOpen] = useState(false)
  const [active, setActive] = useState(-1)
  const [query, setQuery] = useState("")
  const wrapRef = useRef(null)
  const listRef = useRef(null)
  const searchRef = useRef(null)
  const selected = groups.flatMap((g) => g.items).find((c) => c.id === value) || null
  // the search box: a shop type matches by its name, its description or its main category's name ("tea", "token")
  const q = query.trim().toLowerCase()
  const shown = q
    ? groups
        .map((g) => ({
          ...g,
          items: g.items.filter((c) => [c.label, c.desc, g.label].some((v) => String(v || "").toLowerCase().includes(q)))
        }))
        .filter((g) => g.items.length > 0)
    : groups
  const flat = shown.flatMap((g) => g.items)

  useEffect(() => {
    if (!open) return undefined
    const onDown = (e) => { if (wrapRef.current && !wrapRef.current.contains(e.target)) setOpen(false) }
    document.addEventListener("mousedown", onDown)
    document.addEventListener("touchstart", onDown)
    return () => {
      document.removeEventListener("mousedown", onDown)
      document.removeEventListener("touchstart", onDown)
    }
  }, [open])

  useEffect(() => {
    if (open) {
      setActive(Math.max(0, flat.findIndex((c) => c.id === value)))
      // straight into the search box with a mouse / keyboard; on phones the keyboard only opens when it is tapped
      if (window.matchMedia?.("(pointer: fine)").matches) setTimeout(() => searchRef.current?.focus(), 0)
    } else {
      setQuery("")
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open])
  useEffect(() => { setActive(0) }, [query])

  useEffect(() => {
    if (!open || active < 0) return
    listRef.current?.querySelector(`[data-idx="${active}"]`)?.scrollIntoView({ block: "nearest" })
  }, [open, active])

  const pick = (cat) => { onChange(cat.id); setOpen(false) }
  const onKeyDown = (e) => {
    if (!open && (e.key === "Enter" || e.key === " " || e.key === "ArrowDown")) { e.preventDefault(); setOpen(true); return }
    if (!open) return
    if (e.key === "Escape") { e.preventDefault(); setOpen(false) }
    else if (e.key === "ArrowDown") { e.preventDefault(); setActive((i) => Math.min(flat.length - 1, i + 1)) }
    else if (e.key === "ArrowUp") { e.preventDefault(); setActive((i) => Math.max(0, i - 1)) }
    else if (e.key === "Enter" || (e.key === " " && e.target === e.currentTarget && e.target.tagName !== "INPUT")) { e.preventDefault(); if (flat[active]) pick(flat[active]) }
    else if (e.key === "Tab") setOpen(false)
  }

  const icon = (cat, cls) => cat.image
    ? <img src={cat.image} alt="" className={`${cls} is-img`} />
    : <span className={cls}>{cat.icon || "🏪"}</span>

  let idx = -1
  return (
    <div className={`auth-dd ${open ? "open" : ""}`} ref={wrapRef}>
      <button
        type="button"
        className={`auth-dd-field ${hasError ? "input-error" : ""} ${selected ? "" : "is-empty"}`}
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-label={ariaLabel}
        data-field="category"
        data-testid="auth-category-select"
        onClick={() => setOpen((o) => !o)}
        onKeyDown={onKeyDown}
      >
        {selected ? icon(selected, "auth-dd-ico") : <Store size={17} className="auth-dd-store" />}
        <span className="auth-dd-value">{selected ? selected.label : placeholder}</span>
        <ChevronDown size={17} className="auth-dd-chev" aria-hidden="true" />
      </button>

      {open && (
        <div className="auth-dd-menu" role="listbox" ref={listRef} aria-label={ariaLabel}>
          <div className="auth-dd-search">
            {/* a box, not a <label> (the form styles labels as stacked fields); a click anywhere in it types in the input */}
            <div className="auth-dd-search-box" onClick={() => searchRef.current?.focus()}>
              <Search size={16} aria-hidden="true" />
              <input
              ref={searchRef}
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              onKeyDown={onKeyDown}
              placeholder={t("auth.searchCategory", "Search your business type")}
              aria-label={t("auth.searchCategory", "Search your business type")}
              data-testid="auth-category-search"
              autoComplete="off"
              />
            </div>
          </div>
          {flat.length === 0 && <div className="auth-dd-empty">{t("auth.noCategoryMatch", "No business type matches")}</div>}
          {shown.map((g) => (
            <div key={g.key || "all"} className="auth-dd-group" role="group" aria-label={g.label || undefined}>
              {g.label && <div className="auth-dd-group-label">{g.label}</div>}
              <div className="auth-dd-grid">
              {g.items.map((cat) => {
                idx += 1
                const i = idx
                const isSel = cat.id === value
                return (
                  <button
                    type="button"
                    key={cat.id}
                    role="option"
                    aria-selected={isSel}
                    data-idx={i}
                    data-testid={`auth-cat-${cat.id}`}
                    className={`auth-dd-option ${isSel ? "selected" : ""} ${i === active ? "active" : ""}`}
                    onMouseEnter={() => setActive(i)}
                    onClick={() => pick(cat)}
                    title={cat.desc || cat.label}
                  >
                    {icon(cat, "auth-dd-ico")}
                    <span className="auth-dd-name">{cat.label}</span>
                    {isSel && <Check size={15} className="auth-dd-check" />}
                  </button>
                )
              })}
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  )
}
