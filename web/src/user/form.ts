export type UserFormMode = 'create' | 'edit'

export interface UserFormValues {
  id?: number
  account: string
  name: string
  is_admin: boolean
  passwd: string
  confirm: string
  face_id?: number
}

export type UserFormField = 'account' | 'name' | 'passwd' | 'confirm'

export interface UserWritePayload {
  id?: number
  account: string
  name: string
  is_admin: boolean
  passwd?: string
  face_id?: number
}

const fieldOrder: UserFormField[] = ['account', 'name', 'passwd', 'confirm']

export function userFormErrors(
  values: UserFormValues,
  mode: UserFormMode
): Partial<Record<UserFormField, string>> {
  const errors: Partial<Record<UserFormField, string>> = {}
  if (!values.account.trim()) errors.account = '请输入登录名'
  if (!values.name.trim()) errors.name = '请输入姓名'
  if (mode === 'create' && values.passwd === '') errors.passwd = '请输入密码'
  if (values.passwd !== values.confirm) errors.confirm = '两次输入的密码不一致'
  return errors
}

export function firstUserFormError(values: UserFormValues, mode: UserFormMode): string | null {
  const errors = userFormErrors(values, mode)
  for (const field of fieldOrder) {
    const message = errors[field]
    if (message) return message
  }
  return null
}

export function buildUserPayload(values: UserFormValues, mode: UserFormMode): UserWritePayload {
  const payload: UserWritePayload = {
    account: values.account.trim(),
    name: values.name.trim(),
    is_admin: values.is_admin,
  }
  if (mode === 'edit') {
    payload.id = values.id
    // 更新接口会整段写回 face_id，不带上就会变成 0。
    payload.face_id = values.face_id ?? 0
  }
  if (values.passwd !== '') payload.passwd = values.passwd
  return payload
}
