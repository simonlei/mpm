export const ACTIVITY_NAME_MESSAGE = '请输入活动名称'
export const ACTIVITY_START_MESSAGE = '请选择开始日期'
export const ACTIVITY_END_MESSAGE = '请选择结束日期'

export interface PhotoActivitySource {
  id: number
  taken_date?: string | null
  latitude?: number | null
  longitude?: number | null
  activity?: number | null
}

export interface ActivityFromPhotoDraft {
  name: string
  description: string
  startDate: string
  endDate: string
  latitude: number
  longitude: number
  fromPhoto: number
}

export interface CreateActivityPayload {
  activity: {
    id: number
    name: string
    description: string
    start_date: string
    end_date: string
    latitude: number
    longitude: number
  }
  fromPhoto: number
}

function coordinate(value: number | null | undefined): number {
  return typeof value === 'number' && Number.isFinite(value) ? value : 0
}

function blank(value: string): boolean {
  return value.trim() === ''
}

export function activityDraftFromPhoto(photo: PhotoActivitySource): ActivityFromPhotoDraft | null {
  if (photo.activity) return null
  const takenDate = photo.taken_date ?? ''
  return {
    name: '',
    description: '',
    startDate: takenDate,
    endDate: takenDate,
    latitude: coordinate(photo.latitude),
    longitude: coordinate(photo.longitude),
    fromPhoto: photo.id,
  }
}

export function activityFormError(draft: ActivityFromPhotoDraft): string | null {
  if (blank(draft.name)) return ACTIVITY_NAME_MESSAGE
  if (blank(draft.startDate)) return ACTIVITY_START_MESSAGE
  if (blank(draft.endDate)) return ACTIVITY_END_MESSAGE
  return null
}

export function createActivityPayload(draft: ActivityFromPhotoDraft): CreateActivityPayload {
  return {
    activity: {
      id: 0,
      name: draft.name,
      description: draft.description,
      start_date: draft.startDate,
      end_date: draft.endDate,
      latitude: coordinate(draft.latitude),
      longitude: coordinate(draft.longitude),
    },
    fromPhoto: draft.fromPhoto,
  }
}

export function photoActivityFields(activity: {
  id: number
  name: string
  description: string
  start_date: string
}): { activity: number; activity_desc: string } | null {
  if (!activity.id) return null
  return {
    activity: activity.id,
    activity_desc: `${activity.start_date} ${activity.name} ${activity.description}`,
  }
}
