import assert from 'node:assert/strict'
import test from 'node:test'
import { profileFromLogin } from '../src/user/session.ts'

test('login profile keeps display fields and drops the token', () => {
  const profile = profileFromLogin({
    id: 3,
    account: 'ada',
    name: 'Ada',
    is_admin: false,
    face_id: 9,
    token: 'super-secret-token',
  })
  assert.deepEqual(profile, {
    id: 3,
    account: 'ada',
    name: 'Ada',
    is_admin: false,
    face_id: 9,
  })
  assert.equal('token' in profile, false)
  assert.equal(JSON.stringify(profile).includes('super-secret-token'), false)
})
