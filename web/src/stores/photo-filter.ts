import { defineStore } from 'pinia'
import { ref } from 'vue'
import { toggledTrashed } from '@/folder/trash'

export const usePhotoFilterStore = defineStore('photoFilter', () => {
  const trashed = ref(false)

  const switchTrash = () => {
    trashed.value = toggledTrashed(trashed.value)
  }

  return { trashed, switchTrash }
})
