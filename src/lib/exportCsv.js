import { isRoundConsensus } from './estimationStats.js'

function escapeCsvCell(value) {
  const str = value == null ? '' : String(value)
  if (/[",\n\r]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`
  }
  return str
}

function formatVotes(round) {
  const votes = round.votes_snapshot || {}
  const parts = round.participants_snapshot || {}
  return Object.entries(votes)
    .map(([key, value]) => {
      const name = parts[key]?.name || key.slice(0, 6)
      return `${name}:${value}`
    })
    .join('; ')
}

/**
 * Construye el contenido CSV del historial de rondas.
 * @param {Array} rounds
 * @returns {string}
 */
export function roundsToCsv(rounds = []) {
  const header = [
    'fecha',
    'historia',
    'estimacion',
    'modo',
    'votos',
    'consenso',
  ]
  const rows = [...rounds]
    .sort((a, b) => new Date(a.created_at) - new Date(b.created_at))
    .map(r => [
      r.created_at ? new Date(r.created_at).toISOString() : '',
      r.story ?? '',
      r.average ?? '',
      r.card_mode ?? 'fibonacci',
      formatVotes(r),
      isRoundConsensus(r) ? 'sí' : 'no',
    ])

  return [header, ...rows]
    .map(cols => cols.map(escapeCsvCell).join(','))
    .join('\n')
}

/**
 * Descarga un archivo CSV en el navegador.
 */
export function downloadRoundsCsv(rounds, roomCode = 'sala') {
  const csv = roundsToCsv(rounds)
  const blob = new Blob(['\uFEFF' + csv], { type: 'text/csv;charset=utf-8;' })
  const url = URL.createObjectURL(blob)
  const stamp = new Date().toISOString().slice(0, 10)
  const code = (roomCode || 'sala').toUpperCase()
  const a = document.createElement('a')
  a.href = url
  a.download = `cla021poker-${code}-${stamp}.csv`
  document.body.appendChild(a)
  a.click()
  document.body.removeChild(a)
  URL.revokeObjectURL(url)
}
