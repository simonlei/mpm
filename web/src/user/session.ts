export interface SessionProfile {
  id: number
  account: string
  name: string
  is_admin: boolean
  face_id: number
}

export function profileFromLogin(data: SessionProfile & { token?: string }): SessionProfile {
  return {
    id: data.id,
    account: data.account,
    name: data.name,
    is_admin: data.is_admin,
    face_id: data.face_id,
  }
}
