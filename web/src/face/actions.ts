export const DUPLICATE_FACE_NAME_MESSAGE = '有重名的人存在，请更换名字再试'

export interface NamedFace {
  face_id: number
  name: string
}

export interface FaceListItem extends NamedFace {
  person_id: string
  selected_face: number
  collected: number
  hidden: number
  count: number
}

export interface FaceEditForm {
  face_id: number
  name: string
  hidden: boolean
  collected: boolean
}

export function mergeFaceOptions(faces: NamedFace[], fromFaceId: number) {
  return faces
    .filter((face) => face.face_id !== fromFaceId && face.name.trim() !== '')
    .map((face) => ({ label: face.name, value: face.face_id }))
}

export function mergeFaceRequest(fromFaceId: number, toFaceId: number | null | undefined) {
  if (toFaceId == null || toFaceId === fromFaceId) return null
  return { from: fromFaceId, to: toFaceId }
}

export function faceAfterMerge(loaded: FaceListItem[], toFaceId: number, name: string): FaceListItem {
  const found = loaded.find((face) => face.face_id === toFaceId)
  if (found) return found
  return {
    person_id: '',
    face_id: toFaceId,
    name,
    selected_face: 0,
    collected: 0,
    hidden: 0,
    count: 0,
  }
}

export function representativeFaceRequest(filterFaceId: number | null | undefined, photoId: number) {
  if (filterFaceId == null) return null
  return { face_id: filterFaceId, selected_face: photoId }
}

export function rescanFaceRequest(photoId: number) {
  return { id: photoId }
}

export function removeFaceInfoRequest(rowId: number) {
  return { id: rowId }
}

export function dropFaceBox<T extends { id: number }>(faces: T[], rowId: number): T[] {
  return faces.filter((face) => face.id !== rowId)
}

export function renameFaceRequest(faceId: number, previousName: string, nextName: string) {
  const name = nextName.trim()
  if (name === '' || name === previousName.trim()) return null
  return { face_id: faceId, name }
}

export function faceEditRequest(form: FaceEditForm, previousName: string) {
  const request: {
    face_id: number
    name?: string
    hidden: boolean
    collected: boolean
  } = {
    face_id: form.face_id,
    hidden: form.hidden,
    collected: form.collected,
  }
  const renamed = renameFaceRequest(form.face_id, previousName, form.name)
  if (renamed) request.name = renamed.name
  return request
}

export function isDuplicateFaceName(data: boolean | undefined) {
  return data === false
}

export function applyFaceRename<T extends { face_id: number; name: string }>(
  faces: T[],
  faceId: number,
  name: string,
): T[] {
  return faces.map((face) => (face.face_id === faceId ? { ...face, name } : face))
}
