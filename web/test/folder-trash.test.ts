import assert from 'node:assert/strict'
import test from 'node:test'
import {
  allowFolderDrop,
  applyFolderDrop,
  applyFolderTrash,
  folderDropPlan,
  folderTrashOutcome,
  folderTrashPrompt,
  moveFolderPayload,
  toggledTrashed,
} from '../src/folder/trash.ts'

test('confirm moves, cancel merges, and closing skips the request', () => {
  assert.deepEqual(folderDropPlan('confirm'), { merge: false })
  assert.deepEqual(folderDropPlan('cancel'), { merge: true })
  assert.equal(folderDropPlan('close'), null)
})

test('move request uses snake_case fields and a string target id', () => {
  assert.deepEqual(moveFolderPayload('/album/a', 12, false), {
    from_path: '/album/a',
    to_id: '12',
    merge: false,
  })
  assert.deepEqual(moveFolderPayload('/album/a', '9', true), {
    from_path: '/album/a',
    to_id: '9',
    merge: true,
  })
})

test('applyFolderDrop calls the api only for move or merge', async () => {
  const calls: unknown[] = []
  const request = async (body: unknown) => {
    calls.push(body)
  }

  assert.equal(await applyFolderDrop('close', '/album/a', 3, request), 'dismissed')
  assert.equal(await applyFolderDrop('confirm', '/album/a', 3, request), 'moved')
  assert.equal(await applyFolderDrop('cancel', '/album/a', 3, request), 'merged')
  assert.deepEqual(calls, [
    { from_path: '/album/a', to_id: '3', merge: false },
    { from_path: '/album/a', to_id: '3', merge: true },
  ])
})

test('a folder can only be dropped inside another folder', () => {
  const base = {
    fromId: 1,
    toId: 2,
    fromPath: '/album/a',
    toPath: '/album/b',
  }
  assert.equal(allowFolderDrop({ ...base, dropPosition: 0 }), true)
  assert.equal(allowFolderDrop({ ...base, dropPosition: -1 }), false)
  assert.equal(allowFolderDrop({ ...base, dropPosition: 1 }), false)
  assert.equal(allowFolderDrop({ ...base, toId: 1, toPath: '/album/a', dropPosition: 0 }), false)
  assert.equal(allowFolderDrop({
    fromId: 1,
    toId: 4,
    fromPath: '/album/a',
    toPath: '/album/a/child',
    dropPosition: 0,
  }), false)
  assert.equal(allowFolderDrop({
    fromId: 4,
    toId: 1,
    fromPath: '/album/a/child',
    toPath: '/album/a',
    dropPosition: 0,
  }), true)
  assert.equal(allowFolderDrop({
    fromId: 1,
    toId: 5,
    fromPath: '/album/a',
    toPath: '/album/a-extra',
    dropPosition: 0,
  }), true)
  assert.equal(allowFolderDrop({ ...base, fromPath: '', dropPosition: 0 }), false)
})

test('viewing the trash restores a folder, otherwise the folder is trashed', () => {
  assert.deepEqual(folderTrashPrompt(true), {
    to: false,
    header: '确认恢复目录？',
    body: '将目录下所有照片恢复？',
    button: '恢复目录',
  })
  assert.deepEqual(folderTrashPrompt(false), {
    to: true,
    header: '确认删除目录？',
    body: '将目录下所有照片移入回收站？',
    button: '删除目录',
  })
})

test('a folder trash change clears the current path only when photos were updated', () => {
  assert.deepEqual(folderTrashOutcome(4), {
    message: '已处理照片4',
    clearPath: true,
  })
  assert.deepEqual(folderTrashOutcome(0), {
    message: null,
    clearPath: false,
  })
})

test('applyFolderTrash sends the target state for the current view', async () => {
  const calls: unknown[] = []
  const request = async (body: { to: boolean; path: string }) => {
    calls.push(body)
    return { code: 0, data: body.to ? 2 : 5 }
  }

  assert.deepEqual(
    await applyFolderTrash(false, '/album/a', request),
    { message: '已处理照片2', clearPath: true },
  )
  assert.deepEqual(
    await applyFolderTrash(true, '/album/a', request),
    { message: '已处理照片5', clearPath: true },
  )
  assert.deepEqual(calls, [
    { to: true, path: '/album/a' },
    { to: false, path: '/album/a' },
  ])
})

test('the trash switch flips the global filter', () => {
  assert.equal(toggledTrashed(false), true)
  assert.equal(toggledTrashed(true), false)
})
