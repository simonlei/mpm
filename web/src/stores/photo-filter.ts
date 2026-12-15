import { defineStore } from 'pinia'
import { ref, watch } from 'vue'
import { toggledTrashed } from '@/folder/trash'
import {
  defaultPhotoFilter,
  parsePhotoFilter,
  PHOTO_FILTER_STORAGE_KEY,
  serializePhotoFilter,
  type PhotoFilterMemory,
} from '@/photo/filter-memory'

function readPhotoFilter(): PhotoFilterMemory {
  if (typeof localStorage === 'undefined') return defaultPhotoFilter()
  try {
    return parsePhotoFilter(localStorage.getItem(PHOTO_FILTER_STORAGE_KEY))
  } catch {
    return defaultPhotoFilter()
  }
}

export const usePhotoFilterStore = defineStore('photoFilter', () => {
  const initial = readPhotoFilter()
  const trashed = ref(initial.trashed)
  const star = ref(initial.star)
  const video = ref(initial.video)
  const order = ref(initial.order)
  const dateKey = ref<number | null>(initial.dateKey)
  const folderId = ref<number | null>(initial.folderId)
  const folderPath = ref<string | null>(initial.folderPath)
  const tag = ref(initial.tag)
  const faceId = ref<number | null>(initial.faceId)

  const persist = () => {
    if (typeof localStorage === 'undefined') return
    const state: PhotoFilterMemory = {
      trashed: trashed.value,
      star: star.value,
      video: video.value,
      order: order.value,
      dateKey: dateKey.value,
      folderId: folderId.value,
      folderPath: folderPath.value,
      tag: tag.value || '',
      faceId: faceId.value,
    }
    try {
      localStorage.setItem(PHOTO_FILTER_STORAGE_KEY, serializePhotoFilter(state))
    } catch {
      // Private mode or a full disk should not block browsing.
    }
  }

  watch([trashed, star, video, order, dateKey, folderId, folderPath, tag, faceId], persist)

  const switchTrash = () => {
    trashed.value = toggledTrashed(trashed.value)
  }

  const replace = (next: PhotoFilterMemory) => {
    trashed.value = next.trashed
    star.value = next.star
    video.value = next.video
    order.value = next.order
    dateKey.value = next.dateKey
    folderId.value = next.folderId
    folderPath.value = next.folderPath
    tag.value = next.tag
    faceId.value = next.faceId
  }

  return {
    trashed,
    star,
    video,
    order,
    dateKey,
    folderId,
    folderPath,
    tag,
    faceId,
    switchTrash,
    replace,
  }
})
