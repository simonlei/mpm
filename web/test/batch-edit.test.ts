import assert from 'node:assert/strict'
import test from 'node:test'
import {
  EMPTY_SELECTION_MESSAGE,
  GIS_FORMAT_MESSAGE,
  applyBatchPhotoUpdate,
  initialTakenDate,
  parseGisInput,
  takenDateError,
} from '../src/photo/batch-edit.ts'

const photos = [
  { id: 1, taken_date: '2024-01-01 08:00:00', description: 'a', latitude: 1, longitude: 2 },
  { id: 2, taken_date: '2024-06-15 12:30:00', description: 'b', latitude: 3, longitude: 4 },
]

test('empty selection is rejected before any update', async () => {
  let calls = 0
  await assert.rejects(
    () => applyBatchPhotoUpdate([], { description: 'x' }, async () => {
      calls += 1
      return { code: 0, data: {} }
    }),
    (error: unknown) => {
      assert.equal((error as Error).message, EMPTY_SELECTION_MESSAGE)
      return true
    },
  )
  assert.equal(calls, 0)
})

test('taken date dialog starts from the last selected photo', () => {
  assert.equal(initialTakenDate(photos, 2), '2024-06-15 12:30:00')
  assert.equal(initialTakenDate(photos, 1), '2024-01-01 08:00:00')
  assert.equal(initialTakenDate(photos, null), '2024-06-15 12:30:00')
  assert.equal(initialTakenDate([], 1), '')
})

test('empty taken date is rejected', () => {
  assert.equal(takenDateError(''), '请选择日期')
  assert.equal(takenDateError('   '), '请选择日期')
  assert.equal(takenDateError('2024-06-15 12:30:00'), null)
})

test('gis input must be latitude,longitude', () => {
  assert.deepEqual(parseGisInput('22.57765,113.9504277778'), {
    latitude: 22.57765,
    longitude: 113.9504277778,
  })
  assert.deepEqual(parseGisInput(' 22.5 , 113.9 '), {
    latitude: 22.5,
    longitude: 113.9,
  })
  assert.deepEqual(parseGisInput('-33.8688,151.2093'), {
    latitude: -33.8688,
    longitude: 151.2093,
  })
  assert.deepEqual(parseGisInput('0,0'), {
    latitude: 0,
    longitude: 0,
  })
  assert.deepEqual(parseGisInput('22.5'), { error: GIS_FORMAT_MESSAGE })
  assert.deepEqual(parseGisInput('22.5,113.9,1'), { error: GIS_FORMAT_MESSAGE })
  assert.deepEqual(parseGisInput('south,east'), { error: GIS_FORMAT_MESSAGE })
  assert.deepEqual(parseGisInput('22.5,'), { error: GIS_FORMAT_MESSAGE })
  assert.deepEqual(parseGisInput(',113.9'), { error: GIS_FORMAT_MESSAGE })
})

test('each loaded photo is updated with only id and the chosen fields', async () => {
  const targets = photos.map((photo) => ({ ...photo }))
  const payloads: unknown[] = []
  const result = await applyBatchPhotoUpdate(targets, {
    latitude: 22.57765,
    longitude: 113.9504277778,
  }, async (payload) => {
    payloads.push(payload)
    return {
      code: 0,
      data: {
        latitude: payload.latitude,
        longitude: payload.longitude,
        address: '深圳',
      },
    }
  })

  assert.equal(result.updated, 2)
  assert.deepEqual(payloads, [
    { id: 1, latitude: 22.57765, longitude: 113.9504277778 },
    { id: 2, latitude: 22.57765, longitude: 113.9504277778 },
  ])
  assert.equal(targets[0].address, '深圳')
  assert.equal(targets[0].description, 'a')
  assert.equal(targets[1].taken_date, '2024-06-15 12:30:00')
})

test('a failed update stops the rest of the selection', async () => {
  const targets = photos.map((photo) => ({ ...photo, description: photo.description }))
  let calls = 0
  await assert.rejects(
    () => applyBatchPhotoUpdate(targets, { description: '下一站' }, async (payload) => {
      calls += 1
      if (payload.id === 2) return { code: 1, data: null }
      return { code: 0, data: { description: payload.description } }
    }),
    (error: unknown) => {
      assert.equal((error as Error).message, '修改失败')
      return true
    },
  )
  assert.equal(calls, 2)
  assert.equal(targets[0].description, '下一站')
  assert.equal(targets[1].description, 'b')
})

test('description and taken date patches keep the other fields off the request', async () => {
  const payloads: unknown[] = []
  await applyBatchPhotoUpdate([{ id: 9, taken_date: '2020-01-01 00:00:00' }], {
    taken_date: '2024-12-01 09:00:00',
  }, async (payload) => {
    payloads.push(payload)
    return { code: 0, data: { taken_date: payload.taken_date } }
  })
  await applyBatchPhotoUpdate([{ id: 9 }], { description: '' }, async (payload) => {
    payloads.push(payload)
    return { code: 0, data: { description: payload.description } }
  })
  assert.deepEqual(payloads, [
    { id: 9, taken_date: '2024-12-01 09:00:00' },
    { id: 9, description: '' },
  ])
})
