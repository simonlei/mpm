import assert from 'node:assert/strict'
import test from 'node:test'
import { buildUserPayload, firstUserFormError, userFormErrors } from '../src/user/form.ts'

const blank = {
  account: '',
  name: '',
  is_admin: false,
  passwd: '',
  confirm: '',
}

test('create requires account, name, and password', () => {
  const errors = userFormErrors(blank, 'create')
  assert.equal(errors.account, '请输入登录名')
  assert.equal(errors.name, '请输入姓名')
  assert.equal(errors.passwd, '请输入密码')
  assert.equal(firstUserFormError(blank, 'create'), '请输入登录名')
})

test('create rejects a confirm password that does not match', () => {
  const errors = userFormErrors({
    account: 'ada',
    name: 'Ada',
    is_admin: false,
    passwd: 'secret',
    confirm: 'other',
  }, 'create')
  assert.deepEqual(errors, { confirm: '两次输入的密码不一致' })
})

test('create payload keeps the fields Go stores and drops the confirm field', () => {
  const values = {
    account: '  ada  ',
    name: '  Ada  ',
    is_admin: false,
    passwd: 'secret',
    confirm: 'secret',
  }
  assert.equal(firstUserFormError(values, 'create'), null)
  assert.deepEqual(buildUserPayload(values, 'create'), {
    account: 'ada',
    name: 'Ada',
    is_admin: false,
    passwd: 'secret',
  })
})

test('edit allows an empty password and does not send it', () => {
  const values = {
    id: 3,
    account: 'ada',
    name: 'Ada',
    is_admin: true,
    passwd: '',
    confirm: '',
    face_id: 9,
  }
  assert.equal(firstUserFormError(values, 'edit'), null)
  assert.deepEqual(buildUserPayload(values, 'edit'), {
    id: 3,
    account: 'ada',
    name: 'Ada',
    is_admin: true,
    face_id: 9,
  })
})

test('edit sends a new password only when confirm matches, and keeps face_id', () => {
  const mismatch = userFormErrors({
    id: 3,
    account: 'ada',
    name: 'Ada',
    is_admin: false,
    passwd: 'next',
    confirm: '',
    face_id: 9,
  }, 'edit')
  assert.equal(mismatch.confirm, '两次输入的密码不一致')

  const values = {
    id: 3,
    account: 'ada',
    name: 'Ada',
    is_admin: false,
    passwd: 'next',
    confirm: 'next',
    face_id: 0,
  }
  assert.deepEqual(buildUserPayload(values, 'edit'), {
    id: 3,
    account: 'ada',
    name: 'Ada',
    is_admin: false,
    passwd: 'next',
    face_id: 0,
  })
})
