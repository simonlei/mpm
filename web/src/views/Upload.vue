<template>
  <div class="upload-container">
    <t-card title="照片上传" :bordered="false">
      <div class="directory-bar">
        <t-button
          theme="default"
          variant="outline"
          :disabled="uploading"
          @click="openDirectoryPicker"
        >
          <template #icon><t-icon name="folder" /></template>
          选择目录
        </t-button>
        <span class="toolbar-tip">上传整个目录中的图片和视频，同时最多 {{ uploadConcurrency }} 个</span>
        <input
          ref="directoryInput"
          hidden
          type="file"
          multiple
          accept="image/*,video/*"
          webkitdirectory
          directory
          @change="handleDirectoryChange"
        />
      </div>

      <div class="upload-area">
        <t-upload
          v-model="files"
          :auto-upload="false"
          :multiple="true"
          :max="100"
          accept="image/*,video/*"
          theme="file-flow"
          @change="handleFileChange"
        >
          <template #drag-content>
            <div class="drag-content">
              <t-icon name="cloud-upload" size="48px" />
              <div class="tip">点击或拖拽文件到此区域上传</div>
              <div class="sub-tip">支持图片和视频，单次最多 100 个</div>
            </div>
          </template>
        </t-upload>
      </div>
      
      <div v-if="queued.length > 0" class="action-bar">
        <t-space>
          <t-button
            theme="primary"
            :loading="uploading"
            :disabled="queued.length === 0"
            @click="startUpload"
          >
            <template #icon><t-icon name="upload" /></template>
            开始上传 ({{ queued.length }})
          </t-button>
          
          <t-button
            theme="default"
            :disabled="uploading"
            @click="clearFiles"
          >
            清空列表
          </t-button>
        </t-space>
        
        <div class="progress-info">
          <span>已上传: {{ uploadedCount }} / {{ queued.length }}</span>
          <t-progress
            v-if="uploading"
            :percentage="uploadProgress"
            :label="false"
            style="width: 200px; margin-left: 16px;"
          />
        </div>
      </div>
      
      <!-- 上传列表 -->
      <div v-if="queued.length > 0" class="upload-list">
        <div
          v-for="(file, index) in queued"
          :key="index"
          class="upload-item"
        >
          <div class="file-info">
            <t-icon name="file" />
            <span class="file-name">{{ fileLabel(file.raw) }}</span>
            <span class="file-size">{{ formatSize(file.raw?.size || 0) }}</span>
          </div>
          
          <div class="file-status">
            <t-tag
              v-if="file.status === 'success'"
              theme="success"
              variant="light"
            >
              上传成功
            </t-tag>
            <t-tag
              v-else-if="file.status === 'fail'"
              theme="danger"
              variant="light"
            >
              上传失败
            </t-tag>
            <t-loading v-else-if="file.status === 'progress'" size="small" />
            <t-tag v-else theme="default" variant="light">
              等待上传
            </t-tag>
          </div>
        </div>
      </div>
    </t-card>
  </div>
</template>

<script setup lang="ts">
import { ref, computed } from 'vue'
import { MessagePlugin } from 'tdesign-vue-next'
import axios from 'axios'
import { useUserStore } from '@/stores/user'
import { usePhotoFilterStore } from '@/stores/photo-filter'
import {
  DIRECTORY_UPLOAD_CONCURRENCY,
  appendPhotoUpload,
  mediaFiles,
  uploadDirectoryFiles,
} from '@/photo/directory-upload'

interface UploadFile {
  raw?: File
  status?: 'waiting' | 'progress' | 'success' | 'fail'
  [key: string]: any
}

const userStore = useUserStore()
const photoFilter = usePhotoFilterStore()
const files = ref<UploadFile[]>([])
const directoryFiles = ref<UploadFile[]>([])
const directoryInput = ref<HTMLInputElement | null>(null)
const uploading = ref(false)
const uploadedCount = ref(0)
const uploadConcurrency = DIRECTORY_UPLOAD_CONCURRENCY

const queued = computed(() => [...directoryFiles.value, ...files.value])

const uploadProgress = computed(() => {
  if (queued.value.length === 0) return 0
  return Math.round((uploadedCount.value / queued.value.length) * 100)
})

const handleFileChange = (fileList: UploadFile[]) => {
  files.value = fileList.map(f => ({
    ...f,
    status: 'waiting'
  }))
}

const clearFiles = () => {
  files.value = []
  directoryFiles.value = []
  uploadedCount.value = 0
}

const openDirectoryPicker = () => {
  const input = directoryInput.value
  if (!input || uploading.value) return
  input.webkitdirectory = true
  input.click()
}

const handleDirectoryChange = (event: Event) => {
  const input = event.target as HTMLInputElement
  const list = input.files
  if (!list || list.length === 0) return
  const picked = mediaFiles(list)
  const skipped = list.length - picked.length
  input.value = ''
  if (picked.length === 0) {
    MessagePlugin.warning('这个目录里没有图片或视频')
    return
  }
  directoryFiles.value = directoryFiles.value.concat(
    picked.map((file) => ({ raw: file, status: 'waiting' as const })),
  )
  if (skipped > 0) {
    MessagePlugin.info(`已加入 ${picked.length} 个图片和视频，另有 ${skipped} 个文件未加入`)
  }
}

const fileLabel = (file?: File) => {
  if (!file) return ''
  return file.webkitRelativePath || file.name
}

const startUpload = async () => {
  if (uploading.value || queued.value.length === 0) return

  uploading.value = true
  uploadedCount.value = 0
  const fromDirectory = directoryFiles.value.length > 0
  const batch = queued.value.slice()

  const result = await uploadDirectoryFiles(
    batch.map((item) => item.raw).filter((file): file is File => file instanceof File),
    async (file) => {
      const item = batch.find((entry) => entry.raw === file)
      if (item) item.status = 'progress'
      try {
        await uploadFile(file)
        if (item) item.status = 'success'
        uploadedCount.value += 1
      } catch (error) {
        console.error('Upload error:', error)
        if (item) item.status = 'fail'
        throw error
      }
    },
  )

  uploading.value = false
  if (fromDirectory && result.filter) photoFilter.replace(result.filter)
  if (result.uploaded > 0 && result.failed === 0) {
    MessagePlugin.success(`上传完成！成功 ${result.uploaded} 个`)
  } else if (result.uploaded > 0) {
    MessagePlugin.warning(`上传完成！成功 ${result.uploaded} 个，失败 ${result.failed} 个`)
  } else {
    MessagePlugin.error(`上传失败 ${result.failed} 个`)
  }
}

const uploadFile = async (file: File) => {
  const formData = new FormData()
  appendPhotoUpload(formData, file)

  await axios.post('/api/uploadPhoto', formData, {
    headers: {
      'Content-Type': 'multipart/form-data',
      'Signature': userStore.signature,
      'Account': userStore.account
    }
  })
}

const formatSize = (bytes: number): string => {
  if (bytes === 0) return '0 B'
  const k = 1024
  const sizes = ['B', 'KB', 'MB', 'GB']
  const i = Math.floor(Math.log(bytes) / Math.log(k))
  return Math.round(bytes / Math.pow(k, i) * 100) / 100 + ' ' + sizes[i]
}
</script>

<style scoped>
.upload-container {
  height: 100%;
}

.directory-bar {
  display: flex;
  align-items: center;
  gap: 12px;
  margin-bottom: 16px;
}

.toolbar-tip {
  font-size: 14px;
  color: var(--td-text-color-placeholder);
}

.upload-area {
  margin-bottom: 24px;
}

.drag-content {
  text-align: center;
  padding: 40px;
}

.tip {
  margin-top: 16px;
  font-size: 16px;
  color: var(--td-text-color-primary);
}

.sub-tip {
  margin-top: 8px;
  font-size: 14px;
  color: var(--td-text-color-placeholder);
}

.action-bar {
  display: flex;
  justify-content: space-between;
  align-items: center;
  padding: 16px 0;
  border-bottom: 1px solid var(--td-border-level-1-color);
}

.progress-info {
  display: flex;
  align-items: center;
  font-size: 14px;
  color: var(--td-text-color-secondary);
}

.upload-list {
  margin-top: 16px;
  max-height: 400px;
  overflow-y: auto;
}

.upload-item {
  display: flex;
  justify-content: space-between;
  align-items: center;
  padding: 12px;
  border-bottom: 1px solid var(--td-border-level-1-color);
}

.upload-item:hover {
  background: var(--td-bg-color-container-hover);
}

.file-info {
  display: flex;
  align-items: center;
  gap: 12px;
  flex: 1;
}

.file-name {
  font-size: 14px;
  color: var(--td-text-color-primary);
  word-break: break-all;
}

.file-size {
  font-size: 12px;
  color: var(--td-text-color-placeholder);
}

.file-status {
  min-width: 100px;
  text-align: right;
}
</style>
