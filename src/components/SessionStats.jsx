import { downloadRoundsCsv } from '../lib/exportCsv.js'

export default function SessionStats({
  sessionStats,
  rounds,
  roomCode,
  compact = false,
}) {
  const s = sessionStats || {
    total: 0,
    consensusCount: 0,
    consensusPct: null,
    pointsSum: null,
    avgOfAverages: null,
    estimateDistribution: {},
  }

  const handleExport = () => {
    if (!rounds?.length) return
    downloadRoundsCsv(rounds, roomCode)
  }

  if (!s.total) {
    return (
      <div className={compact ? 'session-stats session-stats-compact' : 'session-stats'}>
        <div className="rp-label">Resumen de sesión</div>
        <div className="rp-empty">Sin rondas completadas</div>
      </div>
    )
  }

  const distEntries = Object.entries(s.estimateDistribution || {})
    .sort((a, b) => b[1] - a[1])

  return (
    <div className={compact ? 'session-stats session-stats-compact' : 'session-stats'}>
      <div className="session-stats-head">
        <div className="rp-label">Resumen de sesión</div>
        <button
          type="button"
          className="session-export-btn"
          onClick={handleExport}
          disabled={!rounds?.length}
        >
          Exportar CSV
        </button>
      </div>

      <div className="session-stats-grid">
        <div className="session-stat">
          <span className="session-stat-val">{s.total}</span>
          <span className="session-stat-lbl">Historias</span>
        </div>
        <div className="session-stat">
          <span className="session-stat-val">
            {s.consensusPct != null ? `${s.consensusPct}%` : '—'}
          </span>
          <span className="session-stat-lbl">Consenso</span>
        </div>
        {s.pointsSum != null && (
          <div className="session-stat">
            <span className="session-stat-val">{s.pointsSum}</span>
            <span className="session-stat-lbl">Suma pts</span>
          </div>
        )}
        {s.avgOfAverages != null && (
          <div className="session-stat">
            <span className="session-stat-val">{s.avgOfAverages}</span>
            <span className="session-stat-lbl">Prom. avg</span>
          </div>
        )}
      </div>

      {!compact && distEntries.length > 0 && (
        <div className="session-dist">
          <div className="rp-label" style={{ marginTop: '.5rem' }}>
            Distribución de estimaciones
          </div>
          {distEntries.map(([est, count]) => (
            <div key={est} className="session-dist-row">
              <span className="session-dist-est">{est}</span>
              <div className="session-dist-track">
                <div
                  className="session-dist-bar"
                  style={{ width: `${(count / s.total) * 100}%` }}
                />
              </div>
              <span className="session-dist-cnt">{count}</span>
            </div>
          ))}
        </div>
      )}
    </div>
  )
}
