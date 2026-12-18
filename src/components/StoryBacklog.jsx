import { useState } from 'react'
import * as svc from '../lib/roomService.js'

const STATUS_LABEL = {
  pending:   'Pendiente',
  active:    'Activa',
  estimated: 'Estimada',
  skipped:   'Saltada',
}

export default function StoryBacklog({
  roomId,
  stories,
  isFacilitator,
  roundActive,
  onToast,
  onStartStory,
}) {
  const [title, setTitle]           = useState('')
  const [bulkOpen, setBulkOpen]     = useState(false)
  const [bulkText, setBulkText]     = useState('')
  const [busy, setBusy]             = useState(false)
  const [editingId, setEditingId]   = useState(null)
  const [editTitle, setEditTitle]   = useState('')

  const sorted = [...(stories || [])].sort((a, b) => {
    if (a.sort_order !== b.sort_order) return a.sort_order - b.sort_order
    return new Date(a.created_at) - new Date(b.created_at)
  })

  const run = async (fn, okMsg) => {
    setBusy(true)
    try {
      await fn()
      if (okMsg) onToast?.(okMsg, 'success')
    } catch (e) {
      onToast?.(e?.message || 'Error en el backlog', 'error')
    } finally {
      setBusy(false)
    }
  }

  const handleAdd = () => {
    if (!title.trim()) return
    run(async () => {
      await svc.addStory(roomId, title.trim())
      setTitle('')
    }, 'Historia agregada')
  }

  const handleBulk = () => {
    if (!bulkText.trim()) return
    run(async () => {
      const added = await svc.addStoriesBulk(roomId, bulkText)
      setBulkText('')
      setBulkOpen(false)
      onToast?.(`${added.length} historias agregadas`, 'success')
    })
  }

  const handleStart = (story) => {
    if (roundActive) {
      onToast?.('Terminá la ronda actual primero', 'warning')
      return
    }
    run(async () => {
      await svc.startStory(roomId, story.id)
      onStartStory?.(story)
    }, 'Ronda iniciada')
  }

  const handleSkip = (story) => {
    run(() => svc.skipStory(story.id), 'Historia saltada')
  }

  const handleRestore = (story) => {
    run(() => svc.restoreStory(story.id), 'Historia restaurada')
  }

  const handleDelete = (story) => {
    if (story.status === 'active' && roundActive) {
      onToast?.('No podés eliminar la historia activa durante la ronda', 'warning')
      return
    }
    run(() => svc.deleteStory(story.id), 'Historia eliminada')
  }

  const handleSaveEdit = (story) => {
    if (!editTitle.trim()) return
    run(async () => {
      await svc.updateStory(story.id, { title: editTitle.trim() })
      setEditingId(null)
      setEditTitle('')
    }, 'Título actualizado')
  }

  const move = (index, dir) => {
    const next = index + dir
    if (next < 0 || next >= sorted.length) return
    const ids = sorted.map(s => s.id)
    ;[ids[index], ids[next]] = [ids[next], ids[index]]
    run(() => svc.reorderStories(roomId, ids))
  }

  return (
    <div className="backlog">
      <div className="lp-label-row">
        <span className="lp-label">Backlog ({sorted.length})</span>
      </div>

      {isFacilitator && (
        <div className="backlog-add">
          <input
            className="lp-story-input"
            value={title}
            onChange={e => setTitle(e.target.value)}
            placeholder="Nueva historia…"
            disabled={busy}
            onKeyDown={e => e.key === 'Enter' && handleAdd()}
          />
          <div className="backlog-add-actions">
            <button
              className="backlog-btn backlog-btn-primary"
              onClick={handleAdd}
              disabled={busy || !title.trim()}
            >
              + Agregar
            </button>
            <button
              className="backlog-btn"
              onClick={() => setBulkOpen(o => !o)}
              disabled={busy}
              type="button"
            >
              {bulkOpen ? 'Cerrar pegado' : 'Pegar varias'}
            </button>
          </div>
          {bulkOpen && (
            <div className="backlog-bulk">
              <textarea
                className="backlog-bulk-input"
                value={bulkText}
                onChange={e => setBulkText(e.target.value)}
                placeholder={"Una historia por línea…\nUS-1 Login\nUS-2 Checkout"}
                rows={4}
                disabled={busy}
              />
              <button
                className="backlog-btn backlog-btn-primary"
                onClick={handleBulk}
                disabled={busy || !bulkText.trim()}
              >
                Agregar todas
              </button>
            </div>
          )}
        </div>
      )}

      {!sorted.length ? (
        <div className="backlog-empty">
          {isFacilitator
            ? 'Agregá historias para estimar en orden'
            : 'Sin historias en el backlog'}
        </div>
      ) : (
        <ul className="backlog-list">
          {sorted.map((story, index) => (
            <li
              key={story.id}
              className={`backlog-item backlog-${story.status}`}
            >
              <div className="backlog-item-main">
                {editingId === story.id ? (
                  <input
                    className="lp-story-input backlog-edit-input"
                    value={editTitle}
                    onChange={e => setEditTitle(e.target.value)}
                    onKeyDown={e => {
                      if (e.key === 'Enter') handleSaveEdit(story)
                      if (e.key === 'Escape') setEditingId(null)
                    }}
                    autoFocus
                    disabled={busy}
                  />
                ) : (
                  <span className="backlog-title" title={story.title}>
                    {story.title}
                  </span>
                )}
                <span className={`backlog-status status-${story.status}`}>
                  {STATUS_LABEL[story.status] || story.status}
                  {story.status === 'estimated' && story.final_estimate
                    ? ` · ${story.final_estimate}`
                    : ''}
                </span>
              </div>

              {isFacilitator && (
                <div className="backlog-item-actions">
                  {editingId === story.id ? (
                    <>
                      <button
                        className="backlog-icon-btn"
                        onClick={() => handleSaveEdit(story)}
                        disabled={busy}
                        title="Guardar"
                      >
                        ✓
                      </button>
                      <button
                        className="backlog-icon-btn"
                        onClick={() => setEditingId(null)}
                        disabled={busy}
                        title="Cancelar"
                      >
                        ✕
                      </button>
                    </>
                  ) : (
                    <>
                      {(story.status === 'pending' || story.status === 'skipped' || story.status === 'estimated') && (
                        <button
                          className="backlog-icon-btn backlog-go"
                          onClick={() => handleStart(story)}
                          disabled={busy || roundActive}
                          title={story.status === 'estimated' ? 'Re-estimar' : 'Estimar'}
                        >
                          ▶
                        </button>
                      )}
                      {(story.status === 'skipped' || story.status === 'estimated') && (
                        <button
                          className="backlog-icon-btn"
                          onClick={() => handleRestore(story)}
                          disabled={busy}
                          title="Restaurar a pendiente"
                        >
                          ↺
                        </button>
                      )}
                      {story.status === 'pending' && (
                        <button
                          className="backlog-icon-btn"
                          onClick={() => handleSkip(story)}
                          disabled={busy}
                          title="Saltar"
                        >
                          ⏭
                        </button>
                      )}
                      <button
                        className="backlog-icon-btn"
                        onClick={() => {
                          setEditingId(story.id)
                          setEditTitle(story.title)
                        }}
                        disabled={busy}
                        title="Editar"
                      >
                        ✎
                      </button>
                      <button
                        className="backlog-icon-btn"
                        onClick={() => move(index, -1)}
                        disabled={busy || index === 0}
                        title="Subir"
                      >
                        ↑
                      </button>
                      <button
                        className="backlog-icon-btn"
                        onClick={() => move(index, 1)}
                        disabled={busy || index === sorted.length - 1}
                        title="Bajar"
                      >
                        ↓
                      </button>
                      <button
                        className="backlog-icon-btn backlog-danger"
                        onClick={() => handleDelete(story)}
                        disabled={busy}
                        title="Eliminar"
                      >
                        ✕
                      </button>
                    </>
                  )}
                </div>
              )}
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}
