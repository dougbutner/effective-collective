// Exact percentages. The contracts count in parts per million, so a percentage has up to 4 decimals

export const WHOLE = 1_000_000

/** "33.3333" to 333333. Null when it isn't a percentage above 0 and up to 100 with at most 4 decimals */
export function parsePercent(text: string): number | null {
  const match = /^(\d{1,3})(?:[.,](\d{0,4}))?$|^[.,](\d{1,4})$/.exec(text.trim())
  if (!match) return null
  const share = Number(match[1] ?? 0) * 10_000 + Number((match[2] ?? match[3] ?? '').padEnd(4, '0'))
  return share > 0 && share <= WHOLE ? share : null
}

export function formatPercent(share: number): string {
  const whole = Math.trunc(share / 10_000)
  const rest = String(share % 10_000).padStart(4, '0').replace(/0+$/, '')
  return rest ? `${whole}.${rest}` : String(whole)
}

/** What each recipient gets, by the same rule as the contracts: round down, and the last one gets the rest */
export function divide(amount: bigint, shares: number[]): bigint[] {
  let left = amount
  return shares.map((share, i) => {
    const part = i === shares.length - 1 ? left : (amount * BigInt(share)) / BigInt(WHOLE)
    left -= part
    return part
  })
}

/** Equal shares that total exactly 100% */
export function evenShares(count: number): number[] {
  const each = Math.floor(WHOLE / count)
  return Array.from({ length: count }, (_, i) => each + (i < WHOLE - each * count ? 1 : 0))
}

/** Reads pasted lines such as "0xabc… 25%", "alice, 12.5, Rent" */
export function parseList(text: string): { to: string; percent: string; label: string }[] {
  return text.split(/\n+/).map((line) => line.trim()).filter(Boolean).map((line) => {
    const [to = '', percent = '', ...label] = line.split(/[\s,;]+/)
    return { to, percent: percent.replace('%', ''), label: label.join(' ') }
  })
}
