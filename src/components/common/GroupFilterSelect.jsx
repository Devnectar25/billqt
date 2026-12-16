import { SlidersHorizontal, ChevronDown } from "lucide-react"
import "./GroupFilterSelect.css"

// Phones and small tablets: the product group filter as one dropdown (the chips / side list are for wider screens).
// groups: [{ id, icon, label }] (label already translated); counts: { all, [id]: n }
export function GroupFilterSelect({ groups, value, onChange, counts = {}, allLabel = "All", ariaLabel = "Filter products" }) {
  const withCount = (label, n) => (Number.isFinite(n) ? `${label} (${n})` : label)
  return (
    <label className="nb-group-select">
      <SlidersHorizontal size={16} className="nb-group-select-icon" aria-hidden="true" />
      <select value={value} onChange={(e) => onChange(e.target.value)} aria-label={ariaLabel}>
        <option value="all">{withCount(allLabel, counts.all)}</option>
        {groups.map((g) => (
          <option key={g.id} value={g.id}>{withCount(`${g.icon ? `${g.icon} ` : ""}${g.label}`, counts[g.id])}</option>
        ))}
      </select>
      <ChevronDown size={16} className="nb-group-select-chev" aria-hidden="true" />
    </label>
  )
}
