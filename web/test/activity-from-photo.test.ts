import assert from 'node:assert/strict'
import test from 'node:test'
import {
  ACTIVITY_END_MESSAGE,
  ACTIVITY_NAME_MESSAGE,
  ACTIVITY_START_MESSAGE,
  activityDraftFromPhoto,
  activityFormError,
  createActivityPayload,
  photoActivityFields,
} from '../src/activity/from-photo.ts'

const photo = {
  id: 1253,
  taken_date: '2024-06-15 12:30:00',
  latitude: 22.57765,
  longitude: 113.9504277778,
  activity: 0,
}

test('a photo without an activity opens a draft from its time and place', () => {
  assert.deepEqual(activityDraftFromPhoto(photo), {
    name: '',
    description: '',
    startDate: '2024-06-15 12:30:00',
    endDate: '2024-06-15 12:30:00',
    latitude: 22.57765,
    longitude: 113.9504277778,
    fromPhoto: 1253,
  })
  assert.equal(activityDraftFromPhoto({ ...photo, activity: undefined })?.fromPhoto, 1253)
  assert.equal(activityDraftFromPhoto({ ...photo, activity: null })?.fromPhoto, 1253)
})

test('a photo that already belongs to an activity does not open the draft', () => {
  assert.equal(activityDraftFromPhoto({ ...photo, activity: 8 }), null)
})

test('missing coordinates are stored as zero so the request can bind', () => {
  const draft = activityDraftFromPhoto({
    ...photo,
    latitude: null,
    longitude: undefined,
    taken_date: '',
  })
  assert.ok(draft)
  assert.equal(draft.latitude, 0)
  assert.equal(draft.longitude, 0)
  assert.equal(draft.startDate, '')
  assert.equal(draft.endDate, '')
})

test('the create request uses the photo id and leaves the activity id at zero', () => {
  const draft = activityDraftFromPhoto(photo)
  assert.ok(draft)
  draft.name = '周末'
  draft.description = '郊外'
  assert.deepEqual(createActivityPayload(draft), {
    activity: {
      id: 0,
      name: '周末',
      description: '郊外',
      start_date: '2024-06-15 12:30:00',
      end_date: '2024-06-15 12:30:00',
      latitude: 22.57765,
      longitude: 113.9504277778,
    },
    fromPhoto: 1253,
  })
})

test('name and both dates are required', () => {
  const draft = activityDraftFromPhoto(photo)
  assert.ok(draft)
  assert.equal(activityFormError(draft), ACTIVITY_NAME_MESSAGE)
  draft.name = '   '
  assert.equal(activityFormError(draft), ACTIVITY_NAME_MESSAGE)
  draft.name = '周末'
  draft.startDate = ''
  assert.equal(activityFormError(draft), ACTIVITY_START_MESSAGE)
  draft.startDate = '2024-06-15 12:30:00'
  draft.endDate = '   '
  assert.equal(activityFormError(draft), ACTIVITY_END_MESSAGE)
  draft.endDate = '2024-06-15 18:00:00'
  assert.equal(activityFormError(draft), null)
})

test('a saved activity is written back onto the photo', () => {
  assert.deepEqual(photoActivityFields({
    id: 42,
    name: '周末',
    description: '郊外',
    start_date: '2024-06-15',
  }), {
    activity: 42,
    activity_desc: '2024-06-15 周末 郊外',
  })
  assert.equal(photoActivityFields({
    id: 0,
    name: '周末',
    description: '',
    start_date: '2024-06-15',
  }), null)
})
