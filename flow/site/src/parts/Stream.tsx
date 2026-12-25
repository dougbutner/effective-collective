import { useEffect, useRef, useState } from 'preact/hooks'
import { WHOLE, formatPercent } from '../lib/shares.ts'

export interface Branch { name: string; share: number; amount?: string }

/** One payment coming in, dividing into branches as wide as their shares */
export function Stream({ from, amount, branches, compact }: { from: string; amount?: string; branches: Branch[]; compact?: boolean }) {
  const box = useRef<HTMLDivElement>(null)
  const [width, setWidth] = useState(640)
  useEffect(() => {
    const watch = new ResizeObserver(([entry]) => entry && setWidth(entry.contentRect.width))
    watch.observe(box.current!)
    return () => watch.disconnect()
  }, [])

  const shown = branches.filter((b) => b.share > 0)
  const total = Math.max(shown.reduce((sum, b) => sum + b.share, 0), 1)
  const body = compact ? 64 : Math.min(150, 70 + width / 8)
  const row = compact ? 34 : 46
  const gap = compact ? 6 : 10
  // Each branch needs room for its label, however thin it is
  const heights = shown.map((b) => Math.max((b.share / total) * body, 2))
  const slots = heights.map((h) => Math.max(h + gap, row))
  const height = Math.max(slots.reduce((a, b) => a + b, 0), body + 24)
  const left = width < 480 ? 86 : compact ? 96 : 128
  const right = width < 480 ? 128 : compact ? 170 : 210
  const top = (height - body) / 2
  const x0 = left
  const x1 = Math.max(width - right, left + 40)
  const mid = (x0 + x1) / 2
  let inY = top
  let slotY = (height - slots.reduce((a, b) => a + b, 0)) / 2
  const fit = (text: string, max: number) => (text.length > max ? `${text.slice(0, max - 1)}…` : text)

  return (
    <div class={`stream ${compact ? 'compact' : ''}`} ref={box}>
      <svg width={width} height={height} role="img" aria-label={`${from} divides into ${shown.map((b) => `${formatPercent(b.share)}% to ${b.name}`).join(', ')}`}>
        <text class="stream-name" x={left - 14} y={height / 2 - (amount ? 6 : -5)} text-anchor="end">{fit(from, width < 480 ? 9 : 15)}</text>
        {amount && <text class="stream-amount" x={left - 14} y={height / 2 + 14} text-anchor="end">{amount}</text>}
        {shown.map((b, i) => {
          const h = (b.share / total) * body
          const a = inY
          const out = slotY + (slots[i]! - heights[i]!) / 2
          const y = out + heights[i]! / 2
          inY += h
          slotY += slots[i]!
          return (
            <g key={i}>
              <path
                class="ribbon"
                d={`M${x0} ${a}C${mid} ${a} ${mid} ${out} ${x1} ${out}V${out + heights[i]!}C${mid} ${out + heights[i]!} ${mid} ${a + h} ${x0} ${a + h}Z`}
              >
                <title>{`${b.name}: ${formatPercent(b.share)}%${b.amount ? `, ${b.amount}` : ''}`}</title>
              </path>
              <text class="stream-name" x={x1 + 12} y={y - 3}>{fit(b.name, width < 480 ? 14 : 24)}</text>
              <text class="stream-amount" x={x1 + 12} y={y + 14}>{formatPercent(b.share)}%{b.amount ? ` · ${b.amount}` : ''}</text>
            </g>
          )
        })}
        <rect class="gate" x={x0 - 5} y={top - 5} width={5} height={body + 10} rx={2} />
        {total < WHOLE && shown.length === 0 && <text class="stream-amount" x={x0 + 16} y={height / 2 + 4}>Add recipients to see the split</text>}
      </svg>
    </div>
  )
}
