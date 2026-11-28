import { useState, useEffect } from 'react'
import { searchFoods } from '../lib/foodData'
import { ALL_STARTER_FOODS } from '../lib/starterFoods'

// "Browse food ideas" in the add-food sheet: starter ideas plus USDA matches, each with a button per
// food type.
// Prefix match: 2 = the whole name starts with the query, 1 = a word in the
// name starts with it, 0 = no match. Used to filter + rank "starts with" search.
function prefixRank(name, q) {
  if (!q) return 2
  const n = name.toLowerCase()
  if (n.startsWith(q)) return 2
  if (n.split(/[\s,()/-]+/).some(w => w.startsWith(q))) return 1
  return 0
}

// One food idea: its name, then labelled buttons to add it with no type or as a type. Words, not
// coloured dots, so the choices can be told apart without colour or a hover tooltip.
const ADD_AS = [
  { key: null, label: '+ No type' },
  { key: 'familiar', label: 'Familiar' },
  { key: 'working_on', label: 'Working on' },
  { key: 'challenge', label: 'Challenge' },
]

function SuggestRow({ name, buttonSize, onAdd, extra }) {
  return (
    <div style={{ background: 'white', border: '1px solid var(--border)', borderRadius: 'var(--radius)', padding: '8px 10px' }}>
      <span style={{ display: 'block', fontSize: 14, color: 'var(--text-dark)', marginBottom: 6, overflowWrap: 'anywhere' }}>{name}</span>
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(68px, 1fr))', gap: 4 }}>
        {ADD_AS.map(t => (
          <button
            key={t.label}
            type="button"
            aria-label={t.key ? `Add ${name} as ${t.label}` : `Add ${name} without a type`}
            onClick={() => onAdd({ name, ...(t.key ? { category: t.key } : {}), ...extra })}
            style={{
              minHeight: Math.max(buttonSize, 32), padding: '0 2px', borderRadius: 'var(--radius)',
              border: '1px solid var(--border-mid)', background: t.key ? 'white' : 'var(--ink-light)',
              color: t.key ? 'var(--text-mid)' : 'var(--ink-hover)', fontSize: 12, fontWeight: 600, lineHeight: 1.15, cursor: 'pointer',
            }}
          >{t.label}</button>
        ))}
      </div>
    </div>
  )
}

export function SuggestedFoods({ onAdd, existingNames, buttonSize = 22, assignedChallenges = [] }) {
  const [query, setQuery] = useState('')
  const [usda, setUsda] = useState({ q: '', results: [] })
  const q = query.trim().toLowerCase()
  const usdaResults = q.length >= 2 && usda.q === q ? usda.results : []
  const searching = q.length >= 2 && usda.q !== q
  const existingLower = new Set(existingNames.map(n => n.toLowerCase()))

  // Starter ideas, filtered to "starts with" matches — flat list (no type split).
  const curatedNamesList = ALL_STARTER_FOODS.map(name => ({ name }))
    .filter(f => !existingLower.has(f.name.toLowerCase()) && prefixRank(f.name, q) > 0)
    .map(f => f.name)
    .sort((a, b) => prefixRank(b, q) - prefixRank(a, q) || a.localeCompare(b))

  // Live USDA search for many more options (only when the Worker is configured).
  useEffect(() => {
    if (q.length < 2) return
    let cancelled = false
    const t = setTimeout(async () => {
      const results = await searchFoods(query.trim(), 20)
      if (cancelled) return
      const curatedNames = new Set(ALL_STARTER_FOODS.map(n => n.toLowerCase()))
      const ranked = results
        .filter(r => !existingLower.has(r.name.toLowerCase()) && !curatedNames.has(r.name.toLowerCase()) && prefixRank(r.name, q) > 0)
        .sort((a, b) => prefixRank(b.name, q) - prefixRank(a.name, q) || a.name.localeCompare(b.name))
      setUsda({ q, results: ranked })
    }, 350)
    return () => { cancelled = true; clearTimeout(t) }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [q])

  const curatedCount = curatedNamesList.length
  const showMore = searching || usdaResults.length > 0

  return (
    <div style={{ flex: 1, overflowY: 'auto' }}>
      <input
        value={query}
        onChange={e => setQuery(e.target.value)}
        placeholder="Search food ideas"
        aria-label="Search food ideas"
        style={{
          width: '100%', border: '1.5px solid var(--border)', borderRadius: 'var(--radius)',
          padding: '9px 12px', fontSize: 13, color: 'var(--text-dark)', outline: 'none',
          boxSizing: 'border-box', fontFamily: "var(--font-ui)",
          background: 'var(--surface-warm)', marginBottom: 12,
          transition: 'border-color 0.15s, box-shadow 0.15s',
        }}
        onFocus={e => { e.target.style.borderColor = 'var(--coral)'; e.target.style.boxShadow = '0 0 0 3px rgba(35,64,142,0.1)' }}
        onBlur={e => { e.target.style.borderColor = 'var(--border)'; e.target.style.boxShadow = 'none' }}
      />

      {!q && (
        <p style={{ fontSize: 13, color: 'var(--text-light)', lineHeight: 1.5, marginBottom: 10 }}>
          Add a food with no type, or give it one now. You can change its type later from the food's options.
        </p>
      )}

      {/* Clinician-assigned challenge foods, pinned above everything else. */}
      {(() => {
        const pinned = assignedChallenges.filter(c =>
          !existingLower.has(c.name.toLowerCase()) && (!q || prefixRank(c.name, q) > 0)
        )
        if (pinned.length === 0) return null
        return (
          <div style={{ marginBottom: 14 }}>
            <div style={{ fontSize: 13, fontWeight: 700, color: 'var(--pink)', marginBottom: 7 }}>
              From your clinician
            </div>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 5 }}>
              {pinned.map(c => (
                <div key={c.id} style={{
                  display: 'flex', alignItems: 'center', justifyContent: 'space-between',
                  background: 'var(--pink-light)', border: '1.5px solid var(--pink-mid)',
                  borderRadius: 'var(--radius)', padding: '8px 10px', gap: 8,
                }}>
                  <span style={{ fontSize: 13, color: 'var(--text-dark)', fontWeight: 600, flex: 1, minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                    {c.name}
                  </span>
                  <button
                    onClick={() => onAdd({ name: c.name, category: 'challenge' })}
                    aria-label={`Add challenge food ${c.name}`}
                    style={{
                      border: 'none', borderRadius: 'var(--radius)', padding: '6px 12px',
                      background: 'var(--pink)', color: 'white', fontSize: 12, fontWeight: 600,
                      cursor: 'pointer', flexShrink: 0, minHeight: Math.max(buttonSize, 28),
                      fontFamily: "var(--font-ui)",
                    }}
                  >+ Add</button>
                </div>
              ))}
            </div>
          </div>
        )
      })()}

      {curatedNamesList.length > 0 && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 5, marginBottom: 14 }}>
          {curatedNamesList.map(name => (
            <SuggestRow key={name} name={name} buttonSize={buttonSize} onAdd={onAdd} />
          ))}
        </div>
      )}

      {showMore && (
        <div style={{ marginBottom: 14 }}>
          <div style={{ fontSize: 13, fontWeight: 700, color: 'var(--text-light)', marginBottom: 7 }}>
            More foods{searching ? ' · searching…' : ''}
          </div>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 5 }}>
            {usdaResults.map(r => (
              <SuggestRow key={r.name} name={r.name} buttonSize={buttonSize} onAdd={onAdd} extra={{ group: r.group, nutrition: r.nutrition }} />
            ))}
          </div>
        </div>
      )}

      {q && curatedCount === 0 && !showMore && (
        <p style={{ fontSize: 12, color: 'var(--text-light)', fontStyle: 'italic' }}>
          No matches. Type “{query.trim()}” in the search box at the top to add it.
        </p>
      )}
    </div>
  )
}
