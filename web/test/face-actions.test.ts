import assert from 'node:assert/strict'
import test from 'node:test'
import {
  DUPLICATE_FACE_NAME_MESSAGE,
  applyFaceRename,
  dropFaceBox,
  faceAfterMerge,
  faceEditRequest,
  isDuplicateFaceName,
  mergeFaceOptions,
  mergeFaceRequest,
  removeFaceInfoRequest,
  renameFaceRequest,
  representativeFaceRequest,
  rescanFaceRequest,
} from '../src/face/actions.ts'

const named = [
  { face_id: 1, name: '甲' },
  { face_id: 2, name: '  ' },
  { face_id: 3, name: '乙' },
]

test('merge targets are the other people who already have a name', () => {
  assert.deepEqual(mergeFaceOptions(named, 1), [{ label: '乙', value: 3 }])
  assert.equal(mergeFaceRequest(1, null), null)
  assert.equal(mergeFaceRequest(1, undefined), null)
  assert.equal(mergeFaceRequest(1, 1), null)
  assert.deepEqual(mergeFaceRequest(1, 3), { from: 1, to: 3 })
})

test('after a merge the photo filter follows the target person', () => {
  const loaded = [{
    person_id: 'p',
    face_id: 3,
    name: '乙',
    selected_face: 9,
    collected: 1,
    hidden: 0,
    count: 4,
  }]
  assert.equal(faceAfterMerge(loaded, 3, '乙'), loaded[0])
  assert.deepEqual(faceAfterMerge([], 3, '乙'), {
    person_id: '',
    face_id: 3,
    name: '乙',
    selected_face: 0,
    collected: 0,
    hidden: 0,
    count: 0,
  })
})

test('representative face is the current photo, and only while a face filter is on', () => {
  assert.equal(representativeFaceRequest(null, 8), null)
  assert.equal(representativeFaceRequest(undefined, 8), null)
  assert.deepEqual(representativeFaceRequest(3, 8), { face_id: 3, selected_face: 8 })
})

test('rescan and deleting one box use the photo id and the face-box row id', () => {
  const boxes = [
    { id: 11, face_id: 3, name: '甲' },
    { id: 12, face_id: 4, name: '' },
  ]
  assert.deepEqual(rescanFaceRequest(42), { id: 42 })
  assert.deepEqual(removeFaceInfoRequest(boxes[1].id), { id: 12 })
  assert.notEqual(removeFaceInfoRequest(boxes[1].id).id, boxes[1].face_id)
  assert.deepEqual(dropFaceBox(boxes, 12), [boxes[0]])
})

test('updateFace false means the name is already taken', () => {
  assert.equal(isDuplicateFaceName(false), true)
  assert.equal(isDuplicateFaceName(true), false)
  assert.equal(DUPLICATE_FACE_NAME_MESSAGE, '有重名的人存在，请更换名字再试')
})

test('an unchanged name is not sent, a new name is trimmed', () => {
  assert.equal(renameFaceRequest(3, '甲', ' 甲 '), null)
  assert.equal(renameFaceRequest(3, '甲', ''), null)
  assert.deepEqual(renameFaceRequest(3, '', '乙'), { face_id: 3, name: '乙' })
})

test('editing a face still saves hidden and collected when the name stays', () => {
  assert.deepEqual(faceEditRequest({
    face_id: 3,
    name: '甲',
    hidden: true,
    collected: false,
  }, '甲'), {
    face_id: 3,
    hidden: true,
    collected: false,
  })
  assert.deepEqual(faceEditRequest({
    face_id: 3,
    name: ' 乙 ',
    hidden: false,
    collected: true,
  }, '甲'), {
    face_id: 3,
    name: '乙',
    hidden: false,
    collected: true,
  })
})

test('a successful rename updates every box of that person on the photo', () => {
  assert.deepEqual(applyFaceRename([
    { id: 1, face_id: 3, name: '甲' },
    { id: 2, face_id: 4, name: '乙' },
  ], 3, '丙'), [
    { id: 1, face_id: 3, name: '丙' },
    { id: 2, face_id: 4, name: '乙' },
  ])
})
