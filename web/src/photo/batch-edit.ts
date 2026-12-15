export const EMPTY_SELECTION_MESSAGE = '请选中照片后再试'
export const GIS_FORMAT_MESSAGE = '请按照 纬度,经度 模式来输入'

export class BatchEditError extends Error {
  constructor(message: string) {
    super(message)
    this.name = 'BatchEditError'
  }
}

export interface BatchPhotoRef {
  id: number
  taken_date?: string
}

export type TakenDatePatch = { taken_date: string }
export type DescriptionPatch = { description: string }
export type GisPatch = { latitude: number; longitude: number }
export type BatchFieldPatch = TakenDatePatch | DescriptionPatch | GisPatch

export interface UpdateResult<T> {
  code: number
  data?: Partial<T> | null
}

export function initialTakenDate(photos: BatchPhotoRef[], lastSelectedId: number | null): string {
  if (photos.length === 0) return ''
  const last = lastSelectedId == null
    ? undefined
    : photos.find((photo) => photo.id === lastSelectedId)
  return (last ?? photos[photos.length - 1]).taken_date ?? ''
}

export function takenDateError(value: string): string | null {
  if (value.trim() === '') return '请选择日期'
  return null
}

export function parseGisInput(input: string): GisPatch | { error: string } {
  const values = input.split(',')
  if (values.length !== 2) return { error: GIS_FORMAT_MESSAGE }
  const latitudeText = values[0].trim()
  const longitudeText = values[1].trim()
  if (latitudeText === '' || longitudeText === '') return { error: GIS_FORMAT_MESSAGE }
  const latitude = Number(latitudeText)
  const longitude = Number(longitudeText)
  if (!Number.isFinite(latitude) || !Number.isFinite(longitude)) {
    return { error: GIS_FORMAT_MESSAGE }
  }
  return { latitude, longitude }
}

export async function applyBatchPhotoUpdate<T extends BatchPhotoRef>(
  photos: T[],
  patch: BatchFieldPatch,
  update: (payload: { id: number } & BatchFieldPatch) => Promise<UpdateResult<T>>,
): Promise<{ updated: number }> {
  if (photos.length === 0) {
    throw new BatchEditError(EMPTY_SELECTION_MESSAGE)
  }

  let updated = 0
  for (const photo of photos) {
    const payload = { id: photo.id, ...patch }
    const result = await update(payload)
    if (result.code !== 0 || result.data == null) {
      throw new BatchEditError('修改失败')
    }
    Object.assign(photo, result.data)
    updated += 1
  }
  return { updated }
}
