import assert from 'node:assert/strict'
import test from 'node:test'
import {
  canUseSelectionIndex,
  copyThumbnail,
  gridKeyAction,
  indexesAfterRemoval,
  isTextEntryTarget,
  jumpTarget,
  moveIndex,
  nextRotate,
  selectIndex,
  thumbnailCopyPath,
} from '../src/photo/grid-keys.ts'

test('plain click keeps only the current index', () => {
  const next = selectIndex([1, 4], 4, 2, false, false)
  assert.deepEqual(next.selected, [2])
  assert.equal(next.lastSelectedIndex, 2)
})

test('ctrl or meta toggles one index and remembers it', () => {
  const added = selectIndex([1], 1, 3, true, false)
  assert.deepEqual(added.selected, [1, 3])
  assert.equal(added.lastSelectedIndex, 3)

  const removed = selectIndex(added.selected, 3, 1, true, false)
  assert.deepEqual(removed.selected, [3])
  assert.equal(removed.lastSelectedIndex, 1)
})

test('shift adds every index between the last selection and the current one', () => {
  const next = selectIndex([2], 2, 5, false, true)
  assert.deepEqual(next.selected, [2, 3, 4, 5])
  assert.equal(next.lastSelectedIndex, 5)

  const backward = selectIndex([5], 5, 3, false, true)
  assert.deepEqual(backward.selected, [3, 4, 5])
  assert.equal(backward.lastSelectedIndex, 3)
})

test('shift without a previous index selects only the current one', () => {
  const next = selectIndex([], -1, 4, false, true)
  assert.deepEqual(next.selected, [4])
  assert.equal(next.lastSelectedIndex, 4)
})

test('arrow movement stays inside the list', () => {
  assert.equal(moveIndex(-1, 1, 10), 0)
  assert.equal(moveIndex(0, -1, 10), 0)
  assert.equal(moveIndex(9, 1, 10), 9)
  assert.equal(moveIndex(2, -4, 10), 0)
  assert.equal(moveIndex(0, 0, 0), -1)
})

test('grid keys ignore text entry and modified shortcuts', () => {
  const typing = { shiftKey: false, columns: 4, textEntry: true, detailOpen: false }
  assert.equal(gridKeyAction('ArrowLeft', typing), null)
  assert.equal(gridKeyAction('c', typing), null)
  assert.equal(gridKeyAction('Enter', typing), null)

  const modified = { shiftKey: false, ctrlKey: true, columns: 4, textEntry: false, detailOpen: true }
  assert.equal(gridKeyAction('c', modified), null)
})

test('arrows move by one column or a whole row and shift extends the selection', () => {
  const base = { shiftKey: false, columns: 4, textEntry: false, detailOpen: false }
  assert.deepEqual(gridKeyAction('ArrowLeft', base), { type: 'move', delta: -1, shiftKey: false })
  assert.deepEqual(gridKeyAction('ArrowRight', base), { type: 'move', delta: 1, shiftKey: false })
  assert.deepEqual(gridKeyAction('ArrowUp', base), { type: 'move', delta: -4, shiftKey: false })
  assert.deepEqual(gridKeyAction('ArrowDown', { ...base, shiftKey: true }), {
    type: 'move',
    delta: 4,
    shiftKey: true,
  })
  assert.deepEqual(gridKeyAction('ArrowUp', { ...base, columns: 0 }), {
    type: 'move',
    delta: -1,
    shiftKey: false,
  })
})

test('enter opens, c copies, d deletes, r rotates, and escape closes an open detail', () => {
  const base = { shiftKey: false, columns: 5, textEntry: false, detailOpen: false }
  assert.deepEqual(gridKeyAction('Enter', base), { type: 'open' })
  assert.deepEqual(gridKeyAction('c', base), { type: 'copy' })
  assert.deepEqual(gridKeyAction('D', base), { type: 'delete' })
  assert.deepEqual(gridKeyAction('r', base), { type: 'rotate' })
  assert.equal(gridKeyAction('Escape', base), null)
  assert.deepEqual(gridKeyAction('Escape', { ...base, detailOpen: true }), { type: 'close' })
})

test('text fields and editable elements are not grid shortcuts', () => {
  assert.equal(isTextEntryTarget(null), false)
  assert.equal(isTextEntryTarget({ tagName: 'INPUT' }), true)
  assert.equal(isTextEntryTarget({ tagName: 'textarea' }), true)
  assert.equal(isTextEntryTarget({ tagName: 'DIV', isContentEditable: true }), true)
  assert.equal(isTextEntryTarget({ tagName: 'DIV' }), false)
})

test('rotate steps clockwise by 90 degrees', () => {
  assert.equal(nextRotate(0), 90)
  assert.equal(nextRotate(270), 0)
  assert.equal(nextRotate(90), 180)
})

test('copy uses the small thumbnail path', async () => {
  assert.equal(thumbnailCopyPath('a.jpg'), '/cos/small/a.jpg')
  const calls: string[] = []
  await copyThumbnail(
    'a.jpg',
    async (url) => {
      calls.push(url)
      return new Blob(['img'])
    },
    async () => {},
  )
  assert.deepEqual(calls, ['/cos/small/a.jpg'])
})

test('jump uses the typed number as an index and keeps it in range', () => {
  assert.equal(jumpTarget(0, 8), 0)
  assert.equal(jumpTarget(3, 8), 3)
  assert.equal(jumpTarget(20, 8), 7)
  assert.equal(jumpTarget(-2, 8), 0)
  assert.equal(jumpTarget(1.5, 8), null)
  assert.equal(jumpTarget(0, 0), null)
  assert.equal(canUseSelectionIndex(3, 8), true)
  assert.equal(canUseSelectionIndex(-1, 8), false)
})

test('deleting loaded indexes closes the gaps and keeps a selection in range', () => {
  const next = indexesAfterRemoval([1, 3, 6], [1, 3], 6, 10)
  assert.deepEqual(next.selected, [4])
  assert.equal(next.lastSelectedIndex, 4)

  const emptied = indexesAfterRemoval([2], [2], 2, 5)
  assert.deepEqual(emptied.selected, [2])
  assert.equal(emptied.lastSelectedIndex, 2)

  const gone = indexesAfterRemoval([0], [0], 0, 1)
  assert.deepEqual(gone.selected, [])
  assert.equal(gone.lastSelectedIndex, -1)
})
