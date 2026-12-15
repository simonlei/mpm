export const PHOTO_FILTER_STORAGE_KEY = 'mpm.photoFilter'

const ORDERS = new Set([
  'id',
  '-id',
  'taken_date',
  '-taken_date',
  'size',
  '-size',
  'width',
  '-width',
  'height',
  '-height',
])

export interface PhotoFilterMemory {
  trashed: boolean
  star: boolean
  video: boolean
  order: string
  dateKey: number | null
  folderId: number | null
  folderPath: string | null
  tag: string
  faceId: number | null
}

export function defaultPhotoFilter(): PhotoFilterMemory {
  return {
    trashed: false,
    star: false,
    video: false,
    order: '-taken_date',
    dateKey: null,
    folderId: null,
    folderPath: null,
    tag: '',
    faceId: null,
  }
}

function integerOrNull(value: unknown): number | null {
  if (typeof value !== 'number' || !Number.isInteger(value) || value < 0) return null
  return value
}

export function parsePhotoFilter(raw: string | null): PhotoFilterMemory {
  const base = defaultPhotoFilter()
  if (!raw) return base
  let parsed: unknown
  try {
    parsed = JSON.parse(raw)
  } catch {
    return base
  }
  if (!parsed || typeof parsed !== 'object') return base
  const data = parsed as Record<string, unknown>
  return {
    trashed: typeof data.trashed === 'boolean' ? data.trashed : base.trashed,
    star: typeof data.star === 'boolean' ? data.star : base.star,
    video: typeof data.video === 'boolean' ? data.video : base.video,
    order: typeof data.order === 'string' && ORDERS.has(data.order) ? data.order : base.order,
    dateKey: integerOrNull(data.dateKey),
    folderId: integerOrNull(data.folderId),
    folderPath: typeof data.folderPath === 'string' && data.folderPath ? data.folderPath : null,
    tag: typeof data.tag === 'string' ? data.tag : '',
    faceId: integerOrNull(data.faceId),
  }
}

export function serializePhotoFilter(filter: PhotoFilterMemory): string {
  return JSON.stringify({
    ...filter,
    tag: filter.tag || '',
  })
}
