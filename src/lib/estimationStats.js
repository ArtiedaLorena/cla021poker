/** Valores no numéricos / especiales que se excluyen del análisis. */
const SPECIAL = new Set(['?', '☕'])

function isNumericVote(value) {
  return value != null && !SPECIAL.has(value) && !Number.isNaN(Number(value))
}

function validVotesFromMap(votesMap, voterKeys = null) {
  const entries = Object.entries(votesMap || {})
  return entries
    .filter(([key, value]) => {
      if (voterKeys && !voterKeys.has(key)) return false
      return value != null && !SPECIAL.has(value)
    })
    .map(([, value]) => value)
}

/**
 * Stats de la ronda actual (post-reveal) a partir del mapa de votos.
 * @param {Record<string, string>} votesMap
 * @param {'fibonacci'|'tshirt'} cardMode
 * @param {Set<string>|null} voterKeys
 */
export function computeRoundStats(votesMap, cardMode = 'fibonacci', voterKeys = null) {
  const valid = validVotesFromMap(votesMap, voterKeys)
  if (!valid.length) {
    return {
      count: 0,
      median: null,
      min: null,
      max: null,
      range: null,
      agreementPct: null,
      consensus: false,
      result: null,
    }
  }

  if (cardMode === 'tshirt') {
    const freq = valid.reduce((acc, v) => {
      acc[v] = (acc[v] || 0) + 1
      return acc
    }, {})
    const maxFreq = Math.max(...Object.values(freq))
    const modes = Object.entries(freq)
      .filter(([, f]) => f === maxFreq)
      .map(([v]) => v)
    const result = modes.join(' / ')
    const consensus = modes.length === 1 && valid.length > 1
    const agreementPct = Math.round((maxFreq / valid.length) * 100)

    return {
      count: valid.length,
      median: null,
      min: null,
      max: null,
      range: null,
      agreementPct,
      consensus,
      result,
      mode: result,
    }
  }

  const nums = valid.filter(isNumericVote).map(Number).sort((a, b) => a - b)
  if (!nums.length) {
    return {
      count: 0,
      median: null,
      min: null,
      max: null,
      range: null,
      agreementPct: null,
      consensus: false,
      result: null,
    }
  }

  const mid = Math.floor(nums.length / 2)
  const median =
    nums.length % 2 === 0
      ? ((nums[mid - 1] + nums[mid]) / 2)
      : nums[mid]
  const min = nums[0]
  const max = nums[nums.length - 1]
  const avg = nums.reduce((a, b) => a + b, 0) / nums.length
  const rounded = Math.round(avg)
  const agreeCount = nums.filter(n => n === rounded).length
  const agreementPct = Math.round((agreeCount / nums.length) * 100)
  const consensus = new Set(nums).size === 1 && nums.length > 1

  return {
    count: nums.length,
    median: Number.isInteger(median) ? String(median) : median.toFixed(1),
    min: String(min),
    max: String(max),
    range: String(max - min),
    agreementPct,
    consensus,
    result: avg.toFixed(1),
  }
}

function roundHadConsensus(round) {
  const votes = Object.values(round.votes_snapshot || {}).filter(
    v => v != null && !SPECIAL.has(v)
  )
  if (votes.length < 2) return false
  return new Set(votes).size === 1
}

/**
 * Resumen de sesión a partir del historial de rondas.
 * @param {Array} rounds
 */
export function computeSessionStats(rounds = []) {
  const list = Array.isArray(rounds) ? rounds : []
  const total = list.length

  if (!total) {
    return {
      total: 0,
      consensusCount: 0,
      consensusPct: null,
      pointsSum: null,
      avgOfAverages: null,
      estimateDistribution: {},
    }
  }

  let consensusCount = 0
  let pointsSum = 0
  let numericAvgCount = 0
  let avgSum = 0
  const estimateDistribution = {}

  for (const r of list) {
    if (roundHadConsensus(r)) consensusCount += 1

    const estimate = r.average ?? '?'
    estimateDistribution[estimate] = (estimateDistribution[estimate] || 0) + 1

    if (r.card_mode !== 'tshirt') {
      const n = Number(r.average)
      if (!Number.isNaN(n)) {
        pointsSum += n
        avgSum += n
        numericAvgCount += 1
      }
    }
  }

  return {
    total,
    consensusCount,
    consensusPct: Math.round((consensusCount / total) * 100),
    pointsSum: numericAvgCount ? Number(pointsSum.toFixed(1)) : null,
    avgOfAverages: numericAvgCount
      ? (avgSum / numericAvgCount).toFixed(1)
      : null,
    estimateDistribution,
  }
}

/**
 * ¿Hubo consenso en una ronda histórica?
 */
export function isRoundConsensus(round) {
  return roundHadConsensus(round)
}
