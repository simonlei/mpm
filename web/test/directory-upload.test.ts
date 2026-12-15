import assert from 'node:assert/strict'
import test from 'node:test'
import { defaultPhotoFilter } from '../src/photo/filter-memory.ts'
import {
  DIRECTORY_UPLOAD_CONCURRENCY,
  appendPhotoUpload,
  uploadDirectoryFiles,
} from '../src/photo/directory-upload.ts'

test('directory uploads run 10 files at a time', () => {
  assert.equal(DIRECTORY_UPLOAD_CONCURRENCY, 10)
})

test('a directory listing uploads images and videos only', async () => {
  const uploaded: string[] = []
  const list = {
    length: 5,
    0: { name: 'a.jpg', type: 'image/jpeg', lastModified: 1 },
    1: { name: 'notes.txt', type: 'text/plain', lastModified: 2 },
    2: { name: 'clip.mp4', type: 'video/mp4', lastModified: 3 },
    3: { name: 'unknown.dat', type: '', lastModified: 4 },
    4: { name: 'pic.heic', type: 'image/heic', lastModified: 5 },
  }

  const result = await uploadDirectoryFiles(list, async (file) => {
    uploaded.push(file.name)
  })

  assert.deepEqual(uploaded, ['a.jpg', 'clip.mp4', 'pic.heic'])
  assert.equal(result.uploaded, 3)
  assert.equal(result.failed, 0)
  assert.equal(result.skipped, 2)
  assert.deepEqual(result.filter, defaultPhotoFilter())
})

test('at most 10 directory uploads run at the same time', async () => {
  let active = 0
  let maxActive = 0
  let finished = 0
  const files = Array.from({ length: 25 }, (_, index) => ({
    name: `${index}.jpg`,
    type: 'image/jpeg',
    lastModified: index,
  }))

  await uploadDirectoryFiles(files, async () => {
    active += 1
    maxActive = Math.max(maxActive, active)
    await new Promise((resolve) => setTimeout(resolve, 10))
    active -= 1
    finished += 1
  })

  assert.equal(maxActive, 10)
  assert.equal(finished, 25)
})

test('one failed file does not cancel the rest of the directory', async () => {
  const uploaded: string[] = []
  const files = ['a.jpg', 'b.jpg', 'c.jpg'].map((name) => ({
    name,
    type: 'image/jpeg',
    lastModified: 1,
  }))

  const result = await uploadDirectoryFiles(files, async (file) => {
    if (file.name === 'b.jpg') throw new Error('disk full')
    uploaded.push(file.name)
  }, 1)

  assert.deepEqual(uploaded, ['a.jpg', 'c.jpg'])
  assert.equal(result.uploaded, 2)
  assert.equal(result.failed, 1)
  assert.equal(result.skipped, 0)
  assert.deepEqual(result.filter, defaultPhotoFilter())
})

test('a directory with nothing uploaded leaves the photo filter alone', async () => {
  const skipped = await uploadDirectoryFiles([
    { name: 'readme.txt', type: 'text/plain', lastModified: 1 },
  ], async () => {
    throw new Error('should not upload')
  })
  assert.equal(skipped.uploaded, 0)
  assert.equal(skipped.failed, 0)
  assert.equal(skipped.skipped, 1)
  assert.equal(skipped.filter, null)

  const failed = await uploadDirectoryFiles([
    { name: 'a.jpg', type: 'image/jpeg', lastModified: 1 },
  ], async () => {
    throw new Error('rejected')
  })
  assert.equal(failed.uploaded, 0)
  assert.equal(failed.failed, 1)
  assert.equal(failed.filter, null)
})

test('upload sends the file name and lastModified, not the directory path', () => {
  const file = new File(['bytes'], 'photo.jpg', {
    type: 'image/jpeg',
    lastModified: 1700000000000,
  })
  Object.defineProperty(file, 'webkitRelativePath', { value: 'Holiday/photo.jpg' })

  const form = new FormData()
  appendPhotoUpload(form, file)

  assert.deepEqual([...form.keys()].sort(), ['file', 'lastModified'])
  assert.equal(form.get('lastModified'), '1700000000000')
  const body = form.get('file')
  assert.equal(body instanceof File, true)
  if (!(body instanceof File)) return
  assert.equal(body.name, 'photo.jpg')
})
