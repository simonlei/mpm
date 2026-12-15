import assert from 'node:assert/strict'
import test from 'node:test'
import {
  defaultPhotoFilter,
  parsePhotoFilter,
  PHOTO_FILTER_STORAGE_KEY,
  serializePhotoFilter,
} from '../src/photo/filter-memory.ts'

test('a missing filter restores the defaults', () => {
  assert.equal(PHOTO_FILTER_STORAGE_KEY, 'mpm.photoFilter')
  assert.deepEqual(parsePhotoFilter(null), defaultPhotoFilter())
  assert.deepEqual(parsePhotoFilter('not-json'), defaultPhotoFilter())
})

test('saved filters come back after a refresh', () => {
  const saved = serializePhotoFilter({
    trashed: true,
    star: true,
    video: true,
    order: 'size',
    dateKey: 202503,
    folderId: 12,
    folderPath: '/album/trip',
    tag: '海边',
    faceId: 7,
  })

  assert.deepEqual(parsePhotoFilter(saved), {
    trashed: true,
    star: true,
    video: true,
    order: 'size',
    dateKey: 202503,
    folderId: 12,
    folderPath: '/album/trip',
    tag: '海边',
    faceId: 7,
  })
})

test('unknown values fall back without dropping the rest', () => {
  const raw = JSON.stringify({
    trashed: 'yes',
    star: false,
    video: 1,
    order: 'name',
    dateKey: '2025',
    folderId: -1,
    folderPath: '',
    tag: null,
    faceId: 1.5,
  })

  assert.deepEqual(parsePhotoFilter(raw), {
    ...defaultPhotoFilter(),
    star: false,
  })
})
