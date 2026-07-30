const toCount = (value) => {
  const number = Number(value)
  return Number.isFinite(number) && number >= 0 ? number : 0
}

export const normalisePracticeTotals = (payload) => {
  const totals = Array.isArray(payload) ? payload[0] : null

  return {
    scripture: toCount(totals?.scripture_total),
    prostration: toCount(totals?.prostration_total),
  }
}
