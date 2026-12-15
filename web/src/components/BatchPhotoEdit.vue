<template>
  <t-dialog
    v-model:visible="dateVisible"
    header="修改选中照片的时间"
    :on-confirm="confirmDate"
    :confirm-btn="{ loading: saving, content: '确定' }"
  >
    <t-form label-align="top">
      <t-form-item :label="`拍摄时间（${pending.length} 张）`">
        <t-date-picker
          v-model="dateValue"
          enable-time-picker
          format="YYYY-MM-DD HH:mm:ss"
          value-type="YYYY-MM-DD HH:mm:ss"
          placeholder="请选择日期时间"
          clearable
          style="width: 100%"
        />
      </t-form-item>
    </t-form>
  </t-dialog>

  <t-dialog
    v-model:visible="descVisible"
    header="修改选中照片的描述"
    :on-confirm="confirmDescription"
    :confirm-btn="{ loading: saving, content: '确定' }"
  >
    <t-form label-align="top">
      <t-form-item :label="`描述（${pending.length} 张，留空会清空）`">
        <t-textarea
          v-model="descValue"
          placeholder="请输入描述信息"
          :autosize="{ minRows: 3, maxRows: 6 }"
          :maxlength="500"
        />
      </t-form-item>
    </t-form>
  </t-dialog>

  <t-dialog
    v-model:visible="gisVisible"
    header="修改选中照片的经纬度"
    :on-confirm="confirmGis"
    :confirm-btn="{ loading: saving, content: '确定' }"
  >
    <t-form label-align="top">
      <t-form-item :label="`纬度,经度（${pending.length} 张）`">
        <t-input
          v-model="gisValue"
          placeholder="例如 22.57765,113.9504277778"
        />
      </t-form-item>
    </t-form>
  </t-dialog>
</template>

<script setup lang="ts">
import { ref } from 'vue'
import { MessagePlugin } from 'tdesign-vue-next'
import { updateImageApi, type Photo } from '@/api'
import {
  BatchEditError,
  EMPTY_SELECTION_MESSAGE,
  applyBatchPhotoUpdate,
  initialTakenDate,
  parseGisInput,
  takenDateError,
  type BatchFieldPatch,
} from '@/photo/batch-edit'

const dateVisible = ref(false)
const descVisible = ref(false)
const gisVisible = ref(false)
const saving = ref(false)
const pending = ref<Photo[]>([])
const dateValue = ref('')
const descValue = ref('')
const gisValue = ref('')

const open = (field: 'date' | 'description' | 'gis', photos: Photo[], lastSelectedId: number | null) => {
  if (photos.length === 0) {
    MessagePlugin.warning(EMPTY_SELECTION_MESSAGE)
    return
  }
  pending.value = photos.slice()
  if (field === 'date') {
    dateValue.value = initialTakenDate(photos, lastSelectedId)
    dateVisible.value = true
  } else if (field === 'description') {
    descValue.value = ''
    descVisible.value = true
  } else {
    gisValue.value = ''
    gisVisible.value = true
  }
}

const commit = async (patch: BatchFieldPatch, label: string, close: () => void) => {
  if (saving.value) return false
  saving.value = true
  try {
    const { updated } = await applyBatchPhotoUpdate(pending.value, patch, async (payload) => {
      const response = await updateImageApi(payload) as unknown as { code: number; data?: Photo | null }
      return { code: response.code, data: response.data }
    })
    MessagePlugin.success(`已修改 ${updated} 张照片的${label}`)
    close()
    return true
  } catch (error) {
    if (error instanceof BatchEditError) {
      if (error.message === EMPTY_SELECTION_MESSAGE) MessagePlugin.warning(error.message)
      else MessagePlugin.error(error.message)
    }
    return false
  } finally {
    saving.value = false
  }
}

const confirmDate = () => {
  const message = takenDateError(dateValue.value)
  if (message) {
    MessagePlugin.warning(message)
    return false
  }
  return commit({ taken_date: dateValue.value.trim() }, '拍摄时间', () => {
    dateVisible.value = false
  })
}

const confirmDescription = () => {
  return commit({ description: descValue.value }, '描述', () => {
    descVisible.value = false
  })
}

const confirmGis = () => {
  const parsed = parseGisInput(gisValue.value)
  if ('error' in parsed) {
    MessagePlugin.error(parsed.error)
    return false
  }
  return commit(parsed, '经纬度', () => {
    gisVisible.value = false
  })
}

defineExpose({ open })
</script>
