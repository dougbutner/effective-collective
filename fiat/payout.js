// Divides an amount of money by weight, and writes a payment file a bank can execute.
// The file is ISO 20022 pain.001.001.09, the format many banks accept for bulk payments.
import { createHash } from 'node:crypto'

// Splits whole cents by weight. The result always adds up to exactly the total:
// cents left over from rounding go to the largest remainders, then to the lowest id.
export function divide(cents, weights) {
  const total = weights.reduce((sum, w) => sum + BigInt(w.weight), 0n)
  if (total <= 0n) throw new Error('Nothing has support, so there is nothing to divide by')
  const lines = weights.map(({ id, weight }) => {
    const part = BigInt(cents) * BigInt(weight)
    return { id, cents: part / total, rest: part % total }
  })
  let left = BigInt(cents) - lines.reduce((sum, l) => sum + l.cents, 0n)
  const order = [...lines].sort((a, b) => (a.rest === b.rest ? a.id - b.id : a.rest > b.rest ? -1 : 1))
  for (const line of order) {
    if (left === 0n) break
    line.cents += 1n
    left -= 1n
  }
  return lines.map(({ id, cents }) => ({ id, cents }))
}

// Amounts are kept as whole cents, so nothing passes through floating point
export function toCents(amount) {
  const match = /^(\d+)(?:\.(\d{1,2}))?$/.exec(amount)
  if (!match) throw new Error(`"${amount}" is not an amount like 1000 or 1000.50`)
  return BigInt(match[1]) * 100n + BigInt((match[2] ?? '').padEnd(2, '0'))
}
export const fromCents = (cents) => `${cents / 100n}.${String(cents % 100n).padStart(2, '0')}`

const ibanIsValid = (iban) => {
  if (!/^[A-Z]{2}\d{2}[A-Z0-9]{11,30}$/.test(iban)) return false
  const digits = (iban.slice(4) + iban.slice(0, 4)).replace(/[A-Z]/g, (c) => c.charCodeAt(0) - 55)
  return BigInt(digits) % 97n === 1n
}

function checkParty(party, who) {
  const need = (ok, what) => { if (!ok) throw new Error(`${who}: ${what}`) }
  need(party.name && party.name.length <= 140, 'needs a name of up to 140 characters')
  need(party.town && /^[A-Z]{2}$/.test(party.country ?? ''), 'needs a town and a two-letter country, which banks require for cross-border payments')
  need(!party.iban !== !party.account, 'needs either an iban or an account number')
  need(!party.iban || ibanIsValid(party.iban), 'the iban has a typing mistake')
  need(/^[A-Z0-9]{8}([A-Z0-9]{3})?$/.test(party.bic ?? ''), 'needs the bank\'s BIC (SWIFT code)')
}

// Decides who gets what. Projects without bank details are held back, not skipped:
// their money stays in the account and is listed, so nobody else receives it.
export function plan({ amount, weights, payees }) {
  const lines = divide(toCents(amount), weights)
  const pay = []
  const held = []
  for (const line of lines) {
    if (line.cents === 0n) continue
    const payee = payees[line.id]
    if (payee) {
      checkParty(payee, `Project ${line.id}`)
      pay.push({ ...line, payee })
    } else held.push(line)
  }
  return { pay, held }
}

const escape = (text) => String(text).replace(/[<>&"']/g, (c) => `&#${c.charCodeAt(0)};`)

// The same period and project always give the same reference, so a repeated payment can be recognized
function uetr(text) {
  const h = createHash('sha256').update(text).digest('hex')
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-4${h.slice(13, 16)}-8${h.slice(17, 20)}-${h.slice(20, 32)}`
}

export function paymentFile({ period, currency, date, payer, pay, created = new Date() }) {
  if (!/^[A-Za-z0-9-]{1,16}$/.test(period)) throw new Error('The period can have up to 16 letters, digits and dashes')
  if (!/^[A-Z]{3}$/.test(currency)) throw new Error('The currency needs three letters, like USD')
  if (['JPY', 'KRW', 'CLP', 'VND', 'KWD', 'BHD', 'OMR', 'JOD', 'TND'].includes(currency)) throw new Error(`${currency} does not use two decimals, which this tool needs`)
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) throw new Error('The date must look like 2027-01-31')
  if (!pay.length) throw new Error('There is nobody to pay')
  checkParty(payer, 'Payer')

  const sum = fromCents(pay.reduce((s, l) => s + l.cents, 0n))
  const party = (p) => `<Nm>${escape(p.name)}</Nm><PstlAdr><TwnNm>${escape(p.town)}</TwnNm><Ctry>${p.country}</Ctry></PstlAdr>`
  const account = (p) => `<Id>${p.iban ? `<IBAN>${p.iban}</IBAN>` : `<Othr><Id>${escape(p.account)}</Id></Othr>`}</Id>`
  const bank = (p) => `<FinInstnId><BICFI>${p.bic}</BICFI></FinInstnId>`

  const payments = pay.map(({ id, cents, payee }) => `
      <CdtTrfTxInf>
        <PmtId><EndToEndId>EC-${period}-${id}</EndToEndId><UETR>${uetr(`${payer.iban ?? payer.account}/${period}/${id}`)}</UETR></PmtId>
        <Amt><InstdAmt Ccy="${currency}">${fromCents(cents)}</InstdAmt></Amt>
        <CdtrAgt>${bank(payee)}</CdtrAgt>
        <Cdtr>${party(payee)}</Cdtr>
        <CdtrAcct>${account(payee)}</CdtrAcct>
        <RmtInf><Ustrd>Effective Collective ${period} project ${id}</Ustrd></RmtInf>
      </CdtTrfTxInf>`).join('')

  return `<?xml version="1.0" encoding="UTF-8"?>
<Document xmlns="urn:iso:std:iso:20022:tech:xsd:pain.001.001.09">
  <CstmrCdtTrfInitn>
    <GrpHdr>
      <MsgId>EC-${period}</MsgId>
      <CreDtTm>${created.toISOString().slice(0, 19)}Z</CreDtTm>
      <NbOfTxs>${pay.length}</NbOfTxs>
      <CtrlSum>${sum}</CtrlSum>
      <InitgPty><Nm>${escape(payer.name)}</Nm></InitgPty>
    </GrpHdr>
    <PmtInf>
      <PmtInfId>EC-${period}</PmtInfId>
      <PmtMtd>TRF</PmtMtd>
      <NbOfTxs>${pay.length}</NbOfTxs>
      <CtrlSum>${sum}</CtrlSum>
      <ReqdExctnDt><Dt>${date}</Dt></ReqdExctnDt>
      <Dbtr>${party(payer)}</Dbtr>
      <DbtrAcct>${account(payer)}</DbtrAcct>
      <DbtrAgt>${bank(payer)}</DbtrAgt>
      <ChrgBr>SHAR</ChrgBr>${payments}
    </PmtInf>
  </CstmrCdtTrfInitn>
</Document>
`
}
