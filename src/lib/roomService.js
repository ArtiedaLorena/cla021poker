import { supabase } from './supabase.js'

// FIX: Generación robusta de código de 5 caracteres
function generateCode() {
  const chars = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789'
  return Array.from(
    { length: 5 },
    () => chars[Math.floor(Math.random() * chars.length)]
  ).join('')
}

async function generateUniqueCode() {
  const MAX_ATTEMPTS = 10
  for (let i = 0; i < MAX_ATTEMPTS; i++) {
    const code = generateCode()
    const { data } = await supabase
      .from('rooms')
      .select('id')
      .eq('code', code)
      .maybeSingle()
    if (!data) return code
  }
  throw new Error('No se pudo generar un código único. Intentá de nuevo.')
}

// ── Rooms ─────────────────────────────────────────────────────────────────

export async function createRoom(userKey, cardMode = 'fibonacci') {
  const code = await generateUniqueCode()
  const { data, error } = await supabase
    .from('rooms')
    .insert({
      code,
      revealed:         false,
      current_story:    '',
      facilitator_id:   userKey,
      timer_started_at: null,
      timer_duration:   60,
      timer_running:    false,
      card_mode:        cardMode,
    })
    .select()
    .single()
  if (error) throw error
  return data
}

export async function getRoom(code) {
  const { data, error } = await supabase
    .from('rooms')
    .select('*')
    .eq('code', code.toUpperCase())
    .maybeSingle()
  if (error) throw error
  return data || null
}

// FIX: validación + .select() para confirmar que se guardó
export async function setCardMode(roomId, cardMode) {
  const validModes = ['fibonacci', 'tshirt']
  if (!validModes.includes(cardMode)) {
    throw new Error(`Modo inválido: ${cardMode}`)
  }

  const { data, error } = await supabase
    .from('rooms')
    .update({ card_mode: cardMode })
    .eq('id', roomId)
    .select()
    .single()

  if (error) throw error
  return data
}

// ── Participants ──────────────────────────────────────────────────────────

export async function joinRoom(roomId, userKey, name, avatar, isSpectator = false) {
  const { error } = await supabase
    .from('participants')
    .upsert(
      {
        room_id:      roomId,
        user_key:     userKey,
        name,
        avatar,
        is_online:    true,
        is_spectator: isSpectator,
      },
      { onConflict: 'room_id,user_key' }
    )
  if (error) throw error

  await supabase
    .from('rooms')
    .update({ facilitator_id: userKey })
    .eq('id', roomId)
    .is('facilitator_id', null)
}

export async function markOffline(roomId, userKey) {
  await supabase
    .from('participants')
    .update({ is_online: false })
    .eq('room_id', roomId)
    .eq('user_key', userKey)
}

export async function leaveRoom(roomId, userKey) {
  await markOffline(roomId, userKey)

  const { data: room } = await supabase
    .from('rooms')
    .select('facilitator_id, revealed')
    .eq('id', roomId)
    .single()

  // FIX: borrar voto solo si la ronda está ACTIVA (no revelada)
  if (room?.revealed === false) {
    await supabase
      .from('votes')
      .delete()
      .eq('room_id', roomId)
      .eq('user_key', userKey)
  }

  if (room?.facilitator_id === userKey) {
    const { data: next } = await supabase
      .from('participants')
      .select('user_key')
      .eq('room_id', roomId)
      .eq('is_online', true)
      .neq('user_key', userKey)
      .order('joined_at')
      .limit(1)
      .maybeSingle()

    await supabase
      .from('rooms')
      .update({ facilitator_id: next?.user_key ?? null })
      .eq('id', roomId)
  }
}

export async function kickParticipant(roomId, userKey) {
  await supabase
    .from('votes')
    .delete()
    .eq('room_id', roomId)
    .eq('user_key', userKey)

  const { error } = await supabase
    .from('participants')
    .update({ is_online: false, kicked_at: new Date().toISOString() })
    .eq('room_id', roomId)
    .eq('user_key', userKey)

  if (error) throw error
}

export async function getParticipants(roomId) {
  const { data } = await supabase
    .from('participants')
    .select('*')
    .eq('room_id', roomId)
    .eq('is_online', true)
    .order('joined_at')
  return data || []
}

export async function transferFacilitator(roomId, toKey) {
  const { error } = await supabase
    .from('rooms')
    .update({ facilitator_id: toKey })
    .eq('id', roomId)
  if (error) throw error
}

export async function setSpectatorRole(roomId, userKey, isSpectator) {
  if (!isSpectator) {
    await supabase
      .from('votes')
      .delete()
      .eq('room_id', roomId)
      .eq('user_key', userKey)
  }

  const { error } = await supabase
    .from('participants')
    .update({ is_spectator: isSpectator })
    .eq('room_id', roomId)
    .eq('user_key', userKey)
  if (error) throw error
}

// ── Voting ────────────────────────────────────────────────────────────────

export async function castVote(roomId, userKey, value) {
  const { error } = await supabase
    .from('votes')
    .upsert(
      { room_id: roomId, user_key: userKey, value },
      { onConflict: 'room_id,user_key' }
    )
  if (error) throw error
}

export async function getVotes(roomId) {
  const { data } = await supabase
    .from('votes')
    .select('*')
    .eq('room_id', roomId)
  return data || []
}

// ── Round control ─────────────────────────────────────────────────────────

export async function setStory(roomId, story) {
  await supabase.from('votes').delete().eq('room_id', roomId)
  const { error } = await supabase
    .from('rooms')
    .update({
      current_story:    story,
      revealed:         false,
      updated_at:       new Date().toISOString(),
      timer_running:    false,
      timer_started_at: null,
    })
    .eq('id', roomId)
  if (error) throw error
}

export async function revealVotes(roomId) {
  const [{ data: room }, votes] = await Promise.all([
    supabase.from('rooms').select('*').eq('id', roomId).single(),
    getVotes(roomId),
  ])

  if (room?.revealed) return

  const { data: allParticipants } = await supabase
    .from('participants')
    .select('*')
    .eq('room_id', roomId)

  const votersList  = (allParticipants || []).filter(p => !p.is_spectator)
  const voterKeys   = new Set(votersList.map(p => p.user_key))
  const isFibonacci = room?.card_mode !== 'tshirt'
  let result = '?'

  if (isFibonacci) {
    const numVals = votes
      .filter(v => voterKeys.has(v.user_key))
      .filter(v => v.value !== '?' && v.value !== '☕')
      .map(v => Number(v.value))

    result = numVals.length
      ? (numVals.reduce((a, b) => a + b, 0) / numVals.length).toFixed(1)
      : '?'
  } else {
    const tshirtVotes = votes
      .filter(v => voterKeys.has(v.user_key))
      .filter(v => v.value !== '?' && v.value !== '☕')
      .map(v => v.value)

    if (tshirtVotes.length) {
      const freq = tshirtVotes.reduce((acc, v) => {
        acc[v] = (acc[v] || 0) + 1
        return acc
      }, {})
      const maxFreq = Math.max(...Object.values(freq))
      const modes   = Object.entries(freq)
        .filter(([, f]) => f === maxFreq)
        .map(([v]) => v)
      result = modes.join(' / ')
    }
  }

  const votesSnapshot = Object.fromEntries(
    votes.map(v => [v.user_key, v.value])
  )
  const participantsSnapshot = Object.fromEntries(
    (allParticipants || []).map(p => [
      p.user_key,
      { name: p.name, avatar: p.avatar },
    ])
  )

  const { data: revealedRows, error } = await supabase
    .from('rooms')
    .update({
      revealed:      true,
      updated_at:    new Date().toISOString(),
      timer_running: false,
    })
    .eq('id', roomId)
    .eq('revealed', false)
    .select('id')
  if (error) throw error
  // Otra instancia ya reveló (doble click / timer)
  if (!revealedRows?.length) return

  let roundId = null
  if (room?.current_story && votes.length > 0) {
    const { data: inserted, error: roundError } = await supabase
      .from('rounds')
      .insert({
        room_id:               roomId,
        story:                 room.current_story,
        votes_snapshot:        votesSnapshot,
        participants_snapshot: participantsSnapshot,
        average:               result,
        card_mode:             room.card_mode ?? 'fibonacci',
      })
      .select('id')
      .single()
    if (roundError) throw roundError
    roundId = inserted?.id ?? null
  }

  // Vincular historia activa del backlog con la estimación
  try {
    const { data: activeStory } = await supabase
      .from('stories')
      .select('id')
      .eq('room_id', roomId)
      .eq('status', 'active')
      .maybeSingle()

    if (activeStory?.id) {
      await supabase
        .from('stories')
        .update({
          status:         'estimated',
          final_estimate: result,
          round_id:       roundId,
        })
        .eq('id', activeStory.id)
    }
  } catch {
    // Tabla stories aún no migrada: la ronda igual queda guardada
  }

  return { average: result, roundId }
}

export async function resetRound(roomId) {
  await supabase.from('votes').delete().eq('room_id', roomId)

  // Si quedó una historia activa sin estimar, volver a pending
  try {
    await supabase
      .from('stories')
      .update({ status: 'pending', final_estimate: null, round_id: null })
      .eq('room_id', roomId)
      .eq('status', 'active')
  } catch {
    // ignore si stories no existe aún
  }

  const { error } = await supabase
    .from('rooms')
    .update({
      revealed:         false,
      current_story:    '',
      updated_at:       new Date().toISOString(),
      timer_running:    false,
      timer_started_at: null,
      timer_duration:   60,
    })
    .eq('id', roomId)
  if (error) throw error
}

// ── Stories backlog ───────────────────────────────────────────────────────

export async function getStories(roomId) {
  const { data, error } = await supabase
    .from('stories')
    .select('*')
    .eq('room_id', roomId)
    .order('sort_order', { ascending: true })
    .order('created_at', { ascending: true })
  if (error) throw error
  return data || []
}

export async function addStory(roomId, title) {
  const trimmed = (title || '').trim()
  if (!trimmed) throw new Error('El título no puede estar vacío')

  const { data: last } = await supabase
    .from('stories')
    .select('sort_order')
    .eq('room_id', roomId)
    .order('sort_order', { ascending: false })
    .limit(1)
    .maybeSingle()

  const sortOrder = (last?.sort_order ?? -1) + 1

  const { data, error } = await supabase
    .from('stories')
    .insert({
      room_id:    roomId,
      title:      trimmed,
      status:     'pending',
      sort_order: sortOrder,
    })
    .select()
    .single()
  if (error) throw error
  return data
}

export async function addStoriesBulk(roomId, text) {
  const lines = String(text || '')
    .split(/\r?\n/)
    .map(l => l.trim())
    .filter(Boolean)

  if (!lines.length) return []

  const { data: last } = await supabase
    .from('stories')
    .select('sort_order')
    .eq('room_id', roomId)
    .order('sort_order', { ascending: false })
    .limit(1)
    .maybeSingle()

  let sortOrder = (last?.sort_order ?? -1) + 1
  const rows = lines.map(title => ({
    room_id:    roomId,
    title,
    status:     'pending',
    sort_order: sortOrder++,
  }))

  const { data, error } = await supabase
    .from('stories')
    .insert(rows)
    .select()
  if (error) throw error
  return data || []
}

export async function updateStory(storyId, patch) {
  const updates = {}
  if (patch.title !== undefined) updates.title = String(patch.title).trim()
  if (patch.status !== undefined) updates.status = patch.status
  if (patch.final_estimate !== undefined) updates.final_estimate = patch.final_estimate
  if (patch.round_id !== undefined) updates.round_id = patch.round_id
  if (patch.sort_order !== undefined) updates.sort_order = patch.sort_order

  if (updates.title === '') throw new Error('El título no puede estar vacío')

  const { data, error } = await supabase
    .from('stories')
    .update(updates)
    .eq('id', storyId)
    .select()
    .single()
  if (error) throw error
  return data
}

export async function deleteStory(storyId) {
  const { error } = await supabase
    .from('stories')
    .delete()
    .eq('id', storyId)
  if (error) throw error
}

export async function reorderStories(roomId, orderedIds) {
  if (!Array.isArray(orderedIds) || !orderedIds.length) return
  await Promise.all(
    orderedIds.map((id, index) =>
      supabase
        .from('stories')
        .update({ sort_order: index })
        .eq('id', id)
        .eq('room_id', roomId)
    )
  )
}

export async function skipStory(storyId) {
  return updateStory(storyId, { status: 'skipped' })
}

export async function restoreStory(storyId) {
  return updateStory(storyId, {
    status: 'pending',
    final_estimate: null,
    round_id: null,
  })
}

/** Activa una historia del backlog e inicia la ronda (setStory). */
export async function startStory(roomId, storyId) {
  const { data: story, error } = await supabase
    .from('stories')
    .select('*')
    .eq('id', storyId)
    .eq('room_id', roomId)
    .single()
  if (error) throw error

  // Cualquier otra activa vuelve a pending
  await supabase
    .from('stories')
    .update({ status: 'pending' })
    .eq('room_id', roomId)
    .eq('status', 'active')
    .neq('id', storyId)

  await supabase
    .from('stories')
    .update({ status: 'active', final_estimate: null, round_id: null })
    .eq('id', storyId)

  await setStory(roomId, story.title)
  return story
}

/** Crea historia ad-hoc (sin backlog previo) y la activa. */
export async function startAdHocStory(roomId, title) {
  const story = await addStory(roomId, title)
  await startStory(roomId, story.id)
  return story
}

export async function setFinalEstimate(storyId, estimate) {
  const story = await updateStory(storyId, {
    final_estimate: estimate,
    status: 'estimated',
  })
  if (story?.round_id) {
    await supabase
      .from('rounds')
      .update({ average: estimate })
      .eq('id', story.round_id)
  }
  return story
}

export async function startTimer(roomId, duration) {
  const { error } = await supabase
    .from('rooms')
    .update({
      timer_running:    true,
      timer_duration:   duration,
      timer_started_at: new Date().toISOString(),
    })
    .eq('id', roomId)
  if (error) throw error
}

export async function stopTimer(roomId) {
  const { error } = await supabase
    .from('rooms')
    .update({
      timer_running:    false,
      timer_started_at: null,
    })
    .eq('id', roomId)
  if (error) throw error
}

export async function updateTimerDuration(roomId, duration) {
  const { error } = await supabase
    .from('rooms')
    .update({ timer_duration: duration })
    .eq('id', roomId)
  if (error) throw error
}

// ── History ───────────────────────────────────────────────────────────────

export async function getRounds(roomId) {
  const { data } = await supabase
    .from('rounds')
    .select('*')
    .eq('room_id', roomId)
    .order('created_at', { ascending: false })
  return data || []
}