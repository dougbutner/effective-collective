export function formatAmount(amount: bigint, decimals: number, digits = 6): string {
  const negative = amount < 0n
  const text = String(negative ? -amount : amount).padStart(decimals + 1, '0')
  const whole = text.slice(0, text.length - decimals)
  let rest = decimals ? text.slice(-decimals) : ''
  // Small amounts keep their first digits, so a fee never shows as 0
  const start = whole === '0' ? Math.max(rest.search(/[1-9]/), 0) : 0
  const keep = Math.max(digits, start + 3)
  const cut = rest.length > keep && /[1-9]/.test(rest.slice(keep))
  rest = rest.slice(0, keep).replace(/0+$/, '')
  return `${negative ? '-' : ''}${BigInt(whole).toLocaleString('en')}${rest ? `.${rest}` : ''}${cut ? '…' : ''}`
}

/** "1.5" to the smallest unit. Null when it isn't an amount above zero with that many decimals */
export function parseAmount(text: string, decimals: number): bigint | null {
  const match = /^(\d*)(?:[.,](\d*))?$/.exec(text.trim())
  if (!match || (!match[1] && !match[2]) || (match[2]?.length ?? 0) > decimals) return null
  const amount = BigInt((match[1] || '0') + (match[2] ?? '').padEnd(decimals, '0'))
  return amount > 0n ? amount : null
}

export const short = (address: string) => (address.length > 14 ? `${address.slice(0, 6)}…${address.slice(-4)}` : address)

export function formatUsd(amount: bigint, decimals: number, price: number | undefined): string {
  if (price === undefined) return ''
  const usd = (Number(amount) / 10 ** decimals) * price
  if (usd === 0) return '$0'
  if (usd < 0.01) return 'under 1¢'
  return usd.toLocaleString('en', { style: 'currency', currency: 'USD' })
}

/** A wallet's or network's error, in words that help */
export function explain(error: unknown): string {
  const e = error as { shortMessage?: string; message?: string; details?: string; cause?: unknown }
  const text = [e?.shortMessage, e?.details, e?.message].filter(Boolean).join(' ') || String(error)
  if (/reject|denied|cancel/i.test(text)) return 'You cancelled this in your wallet. Nothing was sent.'
  if (/insufficient funds|overdrawn|no balance object|exceeds (the )?balance/i.test(text)) return 'This account doesn’t hold enough for that amount plus the fee.'
  if (/CoinNotSplit/.test(text)) return 'This splitter doesn’t divide that coin. Turn the coin on first.'
  if (/NothingToSplit/.test(text)) return 'There is nothing of that coin waiting here.'
  if (/NotOwner/.test(text)) return 'Only the owner of this splitter can do that.'
  if (/fetch|timed? ?out|network|HTTP request failed/i.test(text) && text.length < 2000 && !/revert/i.test(text)) return 'The network’s server isn’t answering. Check your connection and try again.'
  if (/billed CPU|cpu usage|net usage/i.test(text)) return 'This account is out of CPU or network allowance. Stake a little of the chain’s coin, or wait and try again.'
  return (e?.shortMessage ?? e?.message ?? String(error)).split('\n')[0]!.replace(/^assertion failure with message: /, '').slice(0, 240)
}

export const formatTime = (time: Date) => time.toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' })
