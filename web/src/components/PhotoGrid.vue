<template>
  <div class="photo-grid-container">
    <!-- 过滤器和操作栏 -->
    <div class="filter-bar">
      <t-space>
        <slot name="filters"></slot>
      </t-space>
      
      <div class="right-actions">
        <span v-if="selectedIndexes.size > 0" class="selection-info">
          已选择 {{ selectedIndexes.size }} 张
          <t-button size="small" variant="text" @click="clearSelection">
            清除选择
          </t-button>
          <t-dropdown v-if="!trashed" trigger="click" :min-column-width="148">
            <t-button size="small" variant="outline">
              修改选中
              <t-icon name="chevron-down" />
            </t-button>
            <t-dropdown-menu>
              <t-dropdown-item @click="openBatchEdit('date')">
                <template #prefix-icon><t-icon name="time" /></template>
                修改时间
              </t-dropdown-item>
              <t-dropdown-item @click="openBatchEdit('description')">
                <template #prefix-icon><t-icon name="edit" /></template>
                修改描述
              </t-dropdown-item>
              <t-dropdown-item @click="openBatchEdit('gis')">
                <template #prefix-icon><t-icon name="location" /></template>
                修改经纬度
              </t-dropdown-item>
            </t-dropdown-menu>
          </t-dropdown>
          <slot name="batch-actions" :selectedPhotos="selectedPhotos" :selectedPhotosList="getSelectedPhotosList()"></slot>
        </span>
        <span v-else class="count-text">
          共 {{ totalCount }} 张照片
        </span>
        <input
          v-model="jumpValue"
          class="jump-input"
          type="number"
          min="0"
          :max="Math.max(totalCount - 1, 0)"
          placeholder="跳转至"
          aria-label="跳转至"
          @keydown.enter="onJump"
        />
        <t-button
          :theme="selectionMode ? 'primary' : 'default'"
          :variant="selectionMode ? 'base' : 'outline'"
          size="small"
          @click="toggleSelectionMode"
        >
          <template #icon><t-icon :name="selectionMode ? 'check-circle-filled' : 'check-circle'" /></template>
          {{ selectionMode ? '退出选择' : '选择' }}
        </t-button>
        <slot name="extra-actions"></slot>
        <t-button
          v-if="totalCount > 0"
          size="small"
          variant="text"
          @click="scrollToTop"
        >
          <template #icon><t-icon name="arrow-up" /></template>
          回到顶部
        </t-button>
      </div>
    </div>
    
    <!-- 照片网格 - 虚拟滚动 -->
    <div
      ref="scrollContainer"
      class="photos-scroll-container"
      @scroll="handleScroll"
      @contextmenu="openContextMenu"
    >
      <!-- 虚拟占位空间 -->
      <div :style="{ height: totalHeight + 'px', position: 'relative' }">
        <!-- 可见区域的照片 -->
        <div
          :style="{ transform: `translateY(${offsetY}px)` }"
          class="photos-grid"
        >
          <div
            v-for="photo in visiblePhotos"
            :key="photo.id"
            class="photo-item"
            :class="{ 
              'photo-selected': selectedPhotos.has(photo.id),
              'photo-last-viewed': !selectionMode && lastViewedPhotoId === photo.id
            }"
            @click="handlePhotoClick(photo, $event)"
          >
            <div class="photo-wrapper">
              <!-- 选中标记（选择模式下才显示勾选图标） -->
              <div v-if="selectionMode && selectedPhotos.has(photo.id)" class="selection-badge">
                <t-icon name="check-circle-filled" size="24px" />
              </div>
              
              <!-- 选择框（选择模式下始终显示） -->
              <div v-if="selectionMode" class="selection-checkbox" :class="{ 'is-checked': selectedPhotos.has(photo.id) }">
                <t-icon :name="selectedPhotos.has(photo.id) ? 'check-circle-filled' : 'circle'" size="20px" />
              </div>
              
              <!-- 收藏标记（小星星） -->
              <div v-if="photo.star && !trashed" class="star-badge">
                <t-icon name="star-filled" size="16px" />
              </div>
              
              <!-- 视频时长标记 -->
              <div v-if="photo.media_type === 'video' && photo.duration" class="duration-badge">
                <t-icon name="play-circle-filled" size="12px" />
                <span>{{ formatDuration(photo.duration) }}</span>
              </div>
              
              <!-- 更多操作按钮 -->
              <div class="action-menu" @click.stop>
                <t-dropdown
                  :min-column-width="120"
                  trigger="click"
                  placement="bottom-right"
                >
                  <t-button
                    theme="default"
                    variant="text"
                    shape="circle"
                    size="small"
                    class="menu-trigger"
                  >
                    <t-icon name="ellipsis" />
                  </t-button>
                  
                  <t-dropdown-menu>
                    <slot name="photo-actions" :photo="photo"></slot>
                  </t-dropdown-menu>
                </t-dropdown>
              </div>
              
              <img
                :src="`/cos/${photo.thumb}`"
                :alt="photo.name"
                class="photo-img"
                loading="lazy"
              />
            </div>
            
            <div class="photo-info">
              <div class="photo-date">{{ formatDate(photo.taken_date) }}</div>
              <div v-if="photo.address" class="photo-address">
                <t-icon name="location" size="12px" />
                {{ photo.address }}
              </div>
            </div>
          </div>
        </div>
        
        <!-- 加载中指示器 -->
        <div
          v-if="loading"
          class="loading-overlay"
          :style="{ transform: `translateY(${offsetY + visiblePhotos.length * itemHeight}px)` }"
        >
          <t-loading size="small" />
          <span class="loading-text">加载中...</span>
        </div>
      </div>
      
      <div v-if="totalCount === 0 && !loading" class="empty-state">
        <t-empty :description="emptyText" />
      </div>
    </div>

    <div
      v-if="contextMenuVisible"
      class="grid-context-menu"
      :style="{ left: `${contextMenuX}px`, top: `${contextMenuY}px` }"
      @click.stop
    >
      <button type="button" @click="runContextAction('date')">修改时间</button>
      <button type="button" @click="runContextAction('description')">修改描述</button>
      <button type="button" @click="runContextAction('gis')">修改经纬度</button>
    </div>

    <BatchPhotoEdit ref="batchEditRef" />
    
    <!-- 照片查看器 -->
    <t-dialog
      v-model:visible="viewerVisible"
      :header="currentPhotoHeader"
      width="95%"
      placement="center"
      :footer="false"
      destroy-on-close
      attach="body"
      @opened="handleViewerOpened"
      @closed="handleViewerClosed"
    >
      <div v-if="currentPhoto" class="photo-viewer">
        <!-- 导航按钮 -->
        <div class="viewer-nav">
          <t-button
            v-if="hasPrevPhoto"
            class="nav-button nav-prev"
            theme="default"
            variant="outline"
            shape="circle"
            size="large"
            :disabled="photoSwitching"
            :loading="photoSwitching"
            @click="viewPrevPhoto"
          >
            <t-icon name="chevron-left" size="24px" />
          </t-button>
          
          <t-button
            v-if="hasNextPhoto"
            class="nav-button nav-next"
            theme="default"
            variant="outline"
            shape="circle"
            size="large"
            :disabled="photoSwitching"
            :loading="photoSwitching"
            @click="viewNextPhoto"
          >
            <t-icon name="chevron-right" size="24px" />
          </t-button>
        </div>
        
        <!-- 加载中遮罩 -->
        <div v-if="photoSwitching" class="viewer-loading-overlay">
          <t-loading size="large" text="加载中..." />
        </div>
        
        <!-- 照片详情内容 -->
        <div v-show="!photoSwitching" class="viewer-content-wrapper">
          <PhotoDetail
            :key="currentPhoto.id"
            :photo="currentPhoto"
            @update:photo="handlePhotoUpdate"
            @activity-created="emit('activity-created')"
          >
            <template #tag-editor="{ photo }">
              <slot name="tag-editor" :photo="photo" :tags="currentPhotoTags" :onTagChange="handleTagChange">
                <span v-if="photo.tags">{{ photo.tags }}</span>
                <span v-else class="empty-tag">无标签</span>
              </slot>
            </template>
            <template #actions="{ photo }">
              <slot name="viewer-actions" :photo="photo"></slot>
            </template>
          </PhotoDetail>
        </div>
      </div>
    </t-dialog>
  </div>
</template>

<script setup lang="ts">
import { ref, computed, onMounted, onBeforeUnmount, nextTick, watch } from 'vue'
import { MessagePlugin } from 'tdesign-vue-next'
import { Photo, trashPhotosApi, updateImageApi } from '@/api'
import {
  canUseSelectionIndex,
  copyThumbnail,
  gridKeyAction,
  indexesAfterRemoval,
  isTextEntryTarget,
  jumpTarget,
  moveIndex,
  nextRotate,
  selectIndex,
} from '@/photo/grid-keys'
import PhotoDetail from './PhotoDetail.vue'
import BatchPhotoEdit from './BatchPhotoEdit.vue'
import dayjs from 'dayjs'
import utc from 'dayjs/plugin/utc'
import timezone from 'dayjs/plugin/timezone'

// 配置 dayjs 时区插件
dayjs.extend(utc)
dayjs.extend(timezone)

interface Props {
  loadPhotosApi: (start: number, size: number) => Promise<Photo[]>
  totalCount: number
  trashed?: boolean
  emptyText?: string
}

const props = withDefaults(defineProps<Props>(), {
  trashed: false,
  emptyText: '暂无照片'
})

const emit = defineEmits<{
  'update:totalCount': [count: number]
  'refresh': []
  'activity-created': []
  'photos-removed': [count: number]
}>()

const loading = ref(false)
const scrollContainer = ref<HTMLElement | null>(null)

// 虚拟滚动配置
const itemHeight = 280
const itemsPerRow = ref(5)
const bufferSize = 3

// 照片缓存
const photoCache = ref<Map<number, Photo[]>>(new Map())
const pageSize = 100

// 滚动状态
const scrollTop = ref(0)
const containerHeight = ref(0)

// 计算总高度
const totalHeight = computed(() => {
  const rowCount = Math.ceil(props.totalCount / itemsPerRow.value)
  return rowCount * itemHeight
})

// 计算可见范围
const visibleRange = computed(() => {
  const startRow = Math.floor(scrollTop.value / itemHeight)
  const endRow = Math.ceil((scrollTop.value + containerHeight.value) / itemHeight)
  
  const bufferedStartRow = Math.max(0, startRow - bufferSize)
  const bufferedEndRow = endRow + bufferSize
  
  const startIndex = bufferedStartRow * itemsPerRow.value
  const endIndex = Math.min(bufferedEndRow * itemsPerRow.value, props.totalCount)
  
  return {
    startIndex,
    endIndex,
    startRow: bufferedStartRow
  }
})

// 计算偏移量
const offsetY = computed(() => {
  return visibleRange.value.startRow * itemHeight
})

// 获取可见照片
const visiblePhotos = computed(() => {
  const { startIndex, endIndex } = visibleRange.value
  const photos: Photo[] = []
  
  for (let i = startIndex; i < endIndex; i++) {
    const cacheKey = Math.floor(i / pageSize) * pageSize
    const cachePhotos = photoCache.value.get(cacheKey)
    if (cachePhotos) {
      const photoIndex = i - cacheKey
      if (cachePhotos[photoIndex]) {
        photos.push(cachePhotos[photoIndex])
      }
    }
  }
  
  return photos
})

// 查看器相关
const viewerVisible = ref(false)
const currentPhoto = ref<Photo | null>(null)
const currentPhotoIndex = ref<number>(-1)
const photoSwitching = ref(false)
const currentPhotoTags = ref<string[]>([])

// 多选功能。下标对应整份列表，id 只覆盖已经加载的照片。
const selectedPhotos = ref<Set<number>>(new Set())
const selectedIndexes = ref<Set<number>>(new Set())
const lastSelectedIndex = ref<number>(-1)
const jumpValue = ref('')
const selectionMode = ref(false)
const batchEditRef = ref<InstanceType<typeof BatchPhotoEdit> | null>(null)
const contextMenuVisible = ref(false)
const contextMenuX = ref(0)
const contextMenuY = ref(0)

// 当前浏览的照片（用于在网格中高亮显示）
const lastViewedPhotoId = ref<number | null>(null)

// 计算当前照片的标题
const currentPhotoHeader = computed(() => {
  if (!currentPhoto.value) return ''
  const index = currentPhotoIndex.value
  if (index >= 0 && props.totalCount > 0) {
    return `${currentPhoto.value.name} (${index + 1} / ${props.totalCount})`
  }
  return currentPhoto.value.name
})

// 是否有上一张/下一张
const hasPrevPhoto = computed(() => currentPhotoIndex.value > 0)
const hasNextPhoto = computed(() => currentPhotoIndex.value < props.totalCount - 1)

// 加载指定范围的照片
const loadPhotos = async (start: number, size: number) => {
  const cacheKey = start
  
  if (photoCache.value.has(cacheKey)) {
    return
  }
  
  try {
    const photos = await props.loadPhotosApi(start, size)
    photoCache.value.set(cacheKey, photos)
    syncSelectedIds()
  } catch (error) {
    console.error('Load photos error:', error)
  }
}

// 加载可见区域的照片
const loadVisiblePhotos = async () => {
  if (loading.value || props.totalCount === 0) return
  
  loading.value = true
  
  const { startIndex, endIndex } = visibleRange.value
  
  const startPage = Math.floor(startIndex / pageSize)
  const endPage = Math.floor((endIndex - 1) / pageSize)
  
  const promises: Promise<void>[] = []
  for (let page = startPage; page <= endPage; page++) {
    const start = page * pageSize
    if (!photoCache.value.has(start)) {
      promises.push(loadPhotos(start, pageSize))
    }
  }
  
  await Promise.all(promises)
  loading.value = false
}

// 滚动事件处理
const handleScroll = async () => {
  if (!scrollContainer.value) return
  
  scrollTop.value = scrollContainer.value.scrollTop
  containerHeight.value = scrollContainer.value.clientHeight
  
  await loadVisiblePhotos()
}

// 回到顶部
const scrollToTop = () => {
  if (scrollContainer.value) {
    scrollContainer.value.scrollTo({
      top: 0,
      behavior: 'smooth'
    })
  }
}

// 计算每行显示数量
const updateItemsPerRow = () => {
  if (!scrollContainer.value) return
  
  const containerWidth = scrollContainer.value.clientWidth
  const itemWidth = 216
  itemsPerRow.value = Math.max(1, Math.floor(containerWidth / itemWidth))
}

// 获取所有照片（按顺序）
const getAllPhotosInOrder = (): Photo[] => {
  const allPhotos: Photo[] = []
  
  const cacheKeys = Array.from(photoCache.value.keys()).sort((a, b) => a - b)
  for (const key of cacheKeys) {
    const photos = photoCache.value.get(key)
    if (photos) {
      allPhotos.push(...photos)
    }
  }
  
  return allPhotos
}

// 获取选中的照片列表
const getSelectedPhotosList = (): Photo[] => {
  const allPhotos = getAllPhotosInOrder()
  return allPhotos.filter(p => selectedPhotos.value.has(p.id))
}

// 清除选择
const clearSelection = () => {
  selectedPhotos.value = new Set()
  selectedIndexes.value = new Set()
  lastSelectedIndex.value = -1
}

// 切换选择模式
const toggleSelectionMode = () => {
  selectionMode.value = !selectionMode.value
  
  if (!selectionMode.value) {
    clearSelection()
  } else {
    // 进入选择模式时清除高亮
    lastViewedPhotoId.value = null
  }
}

const indexOfPhoto = (photo: Photo): number => {
  for (const [start, photos] of photoCache.value) {
    const offset = photos.findIndex(item => item.id === photo.id)
    if (offset >= 0) return start + offset
  }
  return -1
}

const photoAt = (index: number): Photo | undefined => {
  const cacheKey = Math.floor(index / pageSize) * pageSize
  return photoCache.value.get(cacheKey)?.[index - cacheKey]
}

const syncSelectedIds = () => {
  const ids = new Set<number>()
  for (const index of selectedIndexes.value) {
    const photo = photoAt(index)
    if (photo) ids.add(photo.id)
  }
  selectedPhotos.value = ids
}

const applyIndexSelection = (next: { selected: number[]; lastSelectedIndex: number }) => {
  selectedIndexes.value = new Set(next.selected)
  lastSelectedIndex.value = next.lastSelectedIndex
  syncSelectedIds()
}

// 处理照片点击
const handlePhotoClick = (photo: Photo, event: MouseEvent) => {
  const index = indexOfPhoto(photo)
  if (selectionMode.value && index >= 0) {
    applyIndexSelection(selectIndex(
      selectedIndexes.value,
      lastSelectedIndex.value,
      index,
      event.ctrlKey || event.metaKey,
      event.shiftKey,
    ))
    return
  }
  lastViewedPhotoId.value = null
  if (index >= 0) lastSelectedIndex.value = index
  viewPhoto(photo)
}

const lastSelectedPhotoId = () => {
  const allPhotos = getAllPhotosInOrder()
  const photo = allPhotos[lastSelectedIndex.value]
  if (photo && selectedPhotos.value.has(photo.id)) return photo.id
  return null
}

const openBatchEdit = (field: 'date' | 'description' | 'gis') => {
  batchEditRef.value?.open(field, getSelectedPhotosList(), lastSelectedPhotoId())
}

const openContextMenu = (event: MouseEvent) => {
  if (props.trashed) return
  event.preventDefault()
  const menuWidth = 180
  const menuHeight = 132
  contextMenuX.value = Math.max(8, Math.min(event.clientX, window.innerWidth - menuWidth - 8))
  contextMenuY.value = Math.max(8, Math.min(event.clientY, window.innerHeight - menuHeight - 8))
  window.setTimeout(() => {
    contextMenuVisible.value = true
  }, 0)
}

const closeContextMenu = (event: Event) => {
  const target = event.target
  if (target instanceof Element && target.closest('.grid-context-menu')) return
  contextMenuVisible.value = false
}

const runContextAction = (field: 'date' | 'description' | 'gis') => {
  contextMenuVisible.value = false
  openBatchEdit(field)
}

const viewPhoto = (photo: Photo) => {
  currentPhoto.value = photo
  currentPhotoTags.value = photo.tags ? photo.tags.split(',').filter(t => t.trim()) : []
  const index = indexOfPhoto(photo)
  currentPhotoIndex.value = index
  if (index >= 0) lastSelectedIndex.value = index
  viewerVisible.value = true
}

// 处理照片更新
const handlePhotoUpdate = (updatedPhoto: Photo) => {
  currentPhoto.value = updatedPhoto
  
  // 同步更新缓存中的照片数据
  const currentIndex = currentPhotoIndex.value
  const cacheKey = Math.floor(currentIndex / pageSize) * pageSize
  const cachePhotos = photoCache.value.get(cacheKey)
  if (cachePhotos) {
    const photoIndex = currentIndex - cacheKey
    if (cachePhotos[photoIndex]) {
      Object.assign(cachePhotos[photoIndex], updatedPhoto)
    }
  }
}

// 查看上一张/下一张照片
const viewPrevPhoto = async () => {
  if (!hasPrevPhoto.value || photoSwitching.value) return
  
  photoSwitching.value = true
  
  try {
    const newIndex = currentPhotoIndex.value - 1
    await ensurePhotoLoaded(newIndex)
    
    const photo = photoAt(newIndex)
    if (photo) {
      currentPhoto.value = photo
      currentPhotoIndex.value = newIndex
      currentPhotoTags.value = photo.tags ? photo.tags.split(',').filter(t => t.trim()) : []
      applyIndexSelection(selectIndex([], -1, newIndex, false, false))
    }
  } catch (error) {
    console.error('View prev photo error:', error)
  } finally {
    photoSwitching.value = false
  }
}

const viewNextPhoto = async () => {
  if (!hasNextPhoto.value || photoSwitching.value) return
  
  photoSwitching.value = true
  
  try {
    const newIndex = currentPhotoIndex.value + 1
    await ensurePhotoLoaded(newIndex)
    
    const photo = photoAt(newIndex)
    if (photo) {
      currentPhoto.value = photo
      currentPhotoIndex.value = newIndex
      currentPhotoTags.value = photo.tags ? photo.tags.split(',').filter(t => t.trim()) : []
      applyIndexSelection(selectIndex([], -1, newIndex, false, false))
    }
  } catch (error) {
    console.error('View next photo error:', error)
  } finally {
    photoSwitching.value = false
  }
}

// 确保指定索引的照片已加载
const ensurePhotoLoaded = async (index: number) => {
  const cacheKey = Math.floor(index / pageSize) * pageSize
  
  if (!photoCache.value.has(cacheKey)) {
    await loadPhotos(cacheKey, pageSize)
  }
}

// 处理tag变化（由父组件提供具体实现）
const handleTagChange = (value: string[]) => {
  // 这个函数会通过 slot 传递给父组件
}

const ensureIndexesLoaded = async (indexes: Iterable<number>) => {
  const starts = new Set<number>()
  for (const index of indexes) {
    if (index >= 0) starts.add(Math.floor(index / pageSize) * pageSize)
  }
  await Promise.all([...starts].map((start) => ensurePhotoLoaded(start)))
}

const showPhotoAt = async (index: number) => {
  if (!canUseSelectionIndex(index, props.totalCount)) {
    if (props.totalCount === 0) viewerVisible.value = false
    return
  }
  const showLoading = viewerVisible.value
  if (showLoading) photoSwitching.value = true
  try {
    await ensurePhotoLoaded(index)
    const photo = photoAt(index)
    if (!photo) return
    currentPhoto.value = photo
    currentPhotoIndex.value = index
    currentPhotoTags.value = photo.tags ? photo.tags.split(',').filter(t => t.trim()) : []
    viewerVisible.value = true
  } finally {
    photoSwitching.value = false
  }
}

const moveSelection = async (delta: number, shiftKey: boolean) => {
  const nextIndex = moveIndex(lastSelectedIndex.value, delta, props.totalCount)
  if (nextIndex < 0) return
  if (viewerVisible.value) await showPhotoAt(nextIndex)
  applyIndexSelection(selectIndex(
    selectedIndexes.value,
    lastSelectedIndex.value,
    nextIndex,
    false,
    shiftKey,
  ))
  await ensurePhotoLoaded(nextIndex)
  syncSelectedIds()
  scrollToPhoto(nextIndex)
}

const openSelected = async () => {
  if (!canUseSelectionIndex(lastSelectedIndex.value, props.totalCount)) return
  await showPhotoAt(lastSelectedIndex.value)
  scrollToPhoto(lastSelectedIndex.value)
}

const copySelected = async () => {
  const index = lastSelectedIndex.value
  if (!canUseSelectionIndex(index, props.totalCount)) return
  await ensurePhotoLoaded(index)
  const photo = photoAt(index)
  if (!photo) return
  try {
    await copyThumbnail(photo.name, async (url) => {
      const response = await fetch(url)
      if (!response.ok) throw new Error('copy failed')
      return response.blob()
    }, async (blob) => {
      const type = blob.type || 'image/png'
      await navigator.clipboard.write([new ClipboardItem({ [type]: blob })])
    })
    MessagePlugin.success('复制图片成功')
  } catch (error) {
    console.error('Copy thumbnail error:', error)
    MessagePlugin.error('复制图片失败')
  }
}

const shortcutIndexes = () => {
  if (selectedIndexes.value.size > 0) return [...selectedIndexes.value]
  if (canUseSelectionIndex(lastSelectedIndex.value, props.totalCount)) return [lastSelectedIndex.value]
  return []
}

const deleteSelected = async () => {
  const indexes = shortcutIndexes()
  if (!indexes.length) return
  await ensureIndexesLoaded(indexes)
  const loaded = indexes
    .map((index) => ({ index, photo: photoAt(index) }))
    .filter((item): item is { index: number; photo: Photo } => item.photo != null)
  if (!loaded.length) return
  try {
    await trashPhotosApi(loaded.map((item) => item.photo.id))
    const next = indexesAfterRemoval(
      [...selectedIndexes.value],
      loaded.map((item) => item.index),
      lastSelectedIndex.value,
      props.totalCount,
    )
    emit('photos-removed', loaded.length)
    await nextTick()
    photoCache.value.clear()
    applyIndexSelection(next)
    MessagePlugin.success(props.trashed
      ? `已恢复 ${loaded.length} 张照片`
      : `已将 ${loaded.length} 张照片移至回收站`)
    if (viewerVisible.value) {
      if (next.lastSelectedIndex < 0) viewerVisible.value = false
      else await showPhotoAt(next.lastSelectedIndex)
    }
    await loadVisiblePhotos()
    syncSelectedIds()
    if (next.lastSelectedIndex >= 0) scrollToPhoto(next.lastSelectedIndex)
  } catch (error) {
    console.error('Delete selected photos error:', error)
    MessagePlugin.error(props.trashed ? '恢复失败' : '删除失败')
  }
}

const rotateSelected = async () => {
  const indexes = shortcutIndexes()
  if (!indexes.length) return
  await ensureIndexesLoaded(indexes)
  try {
    for (const index of indexes) {
      const photo = photoAt(index)
      if (!photo) continue
      const rotate = nextRotate(photo.rotate || 0)
      const response = await updateImageApi({ id: photo.id, rotate })
      if (response.code === 0 && response.data) Object.assign(photo, response.data)
      else Object.assign(photo, { rotate })
    }
    if (viewerVisible.value && currentPhoto.value) {
      const updated = photoAt(currentPhotoIndex.value)
      if (updated) currentPhoto.value = { ...updated }
    }
  } catch (error) {
    console.error('Rotate selected photos error:', error)
    MessagePlugin.error('旋转失败')
  }
}

const onJump = async (event: KeyboardEvent) => {
  const raw = String(jumpValue.value).trim()
  if (raw === '') return
  const index = jumpTarget(Number(raw), props.totalCount)
  if (index == null) return
  event.preventDefault()
  event.stopPropagation()
  if (event.target instanceof HTMLElement) event.target.blur()
  applyIndexSelection(selectIndex([], -1, index, false, false))
  await ensurePhotoLoaded(index)
  syncSelectedIds()
  if (viewerVisible.value) await showPhotoAt(index)
  scrollToPhoto(index)
}

const handleGridKeyDown = (event: KeyboardEvent) => {
  const action = gridKeyAction(event.key, {
    shiftKey: event.shiftKey,
    ctrlKey: event.ctrlKey,
    metaKey: event.metaKey,
    altKey: event.altKey,
    columns: itemsPerRow.value,
    textEntry: isTextEntryTarget(event.target instanceof Element ? event.target : null),
    detailOpen: viewerVisible.value,
  })
  if (!action) return
  event.preventDefault()
  if (photoSwitching.value && (action.type === 'move' || action.type === 'open')) return
  if (action.type === 'move') void moveSelection(action.delta, action.shiftKey)
  else if (action.type === 'open') void openSelected()
  else if (action.type === 'copy') void copySelected()
  else if (action.type === 'delete') void deleteSelected()
  else if (action.type === 'rotate') void rotateSelected()
  else if (action.type === 'close') viewerVisible.value = false
}

// 查看器打开/关闭时的处理
const handleViewerOpened = () => {
  photoSwitching.value = false
}

const handleViewerClosed = () => {
  photoSwitching.value = false
  // 记录最后查看的照片ID并滚动到该位置
  if (currentPhoto.value) {
    lastViewedPhotoId.value = currentPhoto.value.id
    // 延迟一下确保DOM更新完成后再滚动
    nextTick(() => {
      scrollToPhoto(currentPhotoIndex.value)
    })
  }
}

// 滚动到指定照片位置
const scrollToPhoto = (index: number) => {
  if (!scrollContainer.value || index < 0) return
  
  const row = Math.floor(index / itemsPerRow.value)
  const targetScrollTop = row * itemHeight
  
  // 计算是否需要滚动（照片不在可视区域）
  const currentScrollTop = scrollContainer.value.scrollTop
  const visibleHeight = scrollContainer.value.clientHeight
  
  // 如果照片在可视区域外，则滚动到该位置（居中显示）
  if (targetScrollTop < currentScrollTop || targetScrollTop > currentScrollTop + visibleHeight - itemHeight) {
    scrollContainer.value.scrollTo({
      top: Math.max(0, targetScrollTop - visibleHeight / 2 + itemHeight / 2),
      behavior: 'smooth'
    })
  }
}

const formatDate = (date: string) => {
  if (!date) return ''
  return dayjs(date).format('YYYY-MM-DD')
}

const formatDuration = (seconds: number) => {
  if (!seconds) return '0:00'
  
  const hours = Math.floor(seconds / 3600)
  const minutes = Math.floor((seconds % 3600) / 60)
  const secs = Math.floor(seconds % 60)
  
  if (hours > 0) {
    return `${hours}:${String(minutes).padStart(2, '0')}:${String(secs).padStart(2, '0')}`
  } else {
    return `${minutes}:${String(secs).padStart(2, '0')}`
  }
}

// 窗口大小改变时重新计算
const handleResize = () => {
  updateItemsPerRow()
  if (scrollContainer.value) {
    containerHeight.value = scrollContainer.value.clientHeight
  }
}

// 暴露方法给父组件
const refresh = () => {
  photoCache.value.clear()
  scrollTop.value = 0
  if (scrollContainer.value) {
    scrollContainer.value.scrollTop = 0
  }
  clearSelection()
  loadVisiblePhotos()
}

// 关闭查看器
const closeViewer = () => {
  viewerVisible.value = false
}

// 在查看器中切换到下一张或上一张照片（用于恢复/删除后的智能切换）
const switchPhotoInViewer = async (currentIndex: number) => {
  // 判断是否还有照片
  if (props.totalCount === 0) {
    closeViewer()
    return
  }
  
  // 重新加载照片数据
  await loadVisiblePhotos()
  
  // 获取更新后的照片列表
  const allPhotos = getAllPhotosInOrder()
  
  if (allPhotos.length === 0) {
    closeViewer()
    return
  }
  
  // 计算新的索引
  let newIndex = currentIndex
  
  // 如果当前索引超出范围，切换到上一张
  if (newIndex >= allPhotos.length) {
    newIndex = allPhotos.length - 1
  }
  
  // 确保新索引的照片已加载
  await ensurePhotoLoaded(newIndex)
  
  // 更新当前照片
  const newPhoto = allPhotos[newIndex]
  if (newPhoto) {
    currentPhoto.value = newPhoto
    currentPhotoIndex.value = newIndex
    currentPhotoTags.value = newPhoto.tags ? newPhoto.tags.split(',').filter(t => t.trim()) : []
  } else {
    closeViewer()
  }
}

defineExpose({
  refresh,
  clearSelection,
  selectedPhotos,
  photoCache,
  viewerVisible,
  currentPhoto,
  currentPhotoIndex,
  switchPhotoInViewer,
  closeViewer
})

// 监听 totalCount 变化，当从 0 变为有值时加载照片
watch(() => props.totalCount, (newCount, oldCount) => {
  if (newCount > 0 && oldCount === 0) {
    loadVisiblePhotos()
  }
})

onMounted(async () => {
  updateItemsPerRow()
  
  if (scrollContainer.value) {
    containerHeight.value = scrollContainer.value.clientHeight
  }
  
  await nextTick()
  
  // 只有在 totalCount 已经有值的情况下才加载
  if (props.totalCount > 0) {
    await loadVisiblePhotos()
  }
  
  window.addEventListener('resize', handleResize)
  window.addEventListener('keydown', handleGridKeyDown)
  document.addEventListener('click', closeContextMenu)
})

onBeforeUnmount(() => {
  window.removeEventListener('resize', handleResize)
  window.removeEventListener('keydown', handleGridKeyDown)
  document.removeEventListener('click', closeContextMenu)
})
</script>

<style scoped>
.photo-grid-container {
  height: 100%;
  display: flex;
  flex-direction: column;
}

.filter-bar {
  display: flex;
  justify-content: space-between;
  align-items: center;
  margin-bottom: 24px;
  padding: 16px;
  background: white;
  border-radius: 8px;
}

.right-actions {
  display: flex;
  align-items: center;
  gap: 16px;
}

.jump-input {
  width: 96px;
  height: 28px;
  padding: 0 8px;
  border: 1px solid var(--td-component-border);
  border-radius: 4px;
  font-size: 12px;
  background: #fff;
}

.count-text {
  font-size: 14px;
  color: var(--td-text-color-secondary);
}

.selection-info {
  display: flex;
  align-items: center;
  gap: 8px;
  font-size: 14px;
  color: var(--td-brand-color);
  font-weight: 500;
}

.photos-scroll-container {
  flex: 1;
  overflow-y: auto;
  overflow-x: hidden;
}

.grid-context-menu {
  position: fixed;
  z-index: 2500;
  min-width: 180px;
  padding: 6px 0;
  background: #fff;
  border: 1px solid var(--td-component-border);
  border-radius: 6px;
  box-shadow: var(--td-shadow-2);
}

.grid-context-menu button {
  display: block;
  width: 100%;
  padding: 8px 16px;
  border: 0;
  background: transparent;
  color: var(--td-text-color-primary);
  font-size: 14px;
  line-height: 22px;
  text-align: left;
  cursor: pointer;
}

.grid-context-menu button:hover {
  background: var(--td-bg-color-container-hover);
}

.photos-grid {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(200px, 1fr));
  gap: 16px;
  padding-bottom: 24px;
}

.photo-item {
  cursor: pointer;
  transition: all 0.2s;
  position: relative;
}

.photo-item:hover {
  transform: translateY(-4px);
}

.photo-item.photo-selected .photo-wrapper {
  box-shadow: 0 0 0 3px var(--td-brand-color);
  transform: scale(0.95);
}

.photo-item.photo-last-viewed .photo-wrapper {
  box-shadow: 0 0 0 3px var(--td-warning-color);
  animation: pulse-border 2s ease-in-out;
}

@keyframes pulse-border {
  0%, 100% {
    box-shadow: 0 0 0 3px var(--td-warning-color);
  }
  50% {
    box-shadow: 0 0 0 3px var(--td-warning-color), 0 0 16px var(--td-warning-color);
  }
}

.photo-wrapper {
  position: relative;
  width: 100%;
  padding-bottom: 100%;
  background: white;
  border-radius: 8px;
  overflow: hidden;
  box-shadow: 0 2px 8px rgba(0, 0, 0, 0.1);
  transition: all 0.2s;
}

.photo-wrapper:hover .action-menu {
  opacity: 1;
}

.selection-badge {
  position: absolute;
  top: 8px;
  right: 8px;
  z-index: 10;
  color: var(--td-brand-color);
  background: white;
  border-radius: 50%;
  display: flex;
  align-items: center;
  justify-content: center;
  box-shadow: 0 2px 4px rgba(0, 0, 0, 0.2);
}

.selection-checkbox {
  position: absolute;
  top: 8px;
  right: 8px;
  z-index: 10;
  color: var(--td-text-color-placeholder);
  background: rgba(255, 255, 255, 0.95);
  border-radius: 50%;
  width: 28px;
  height: 28px;
  display: flex;
  align-items: center;
  justify-content: center;
  box-shadow: 0 2px 4px rgba(0, 0, 0, 0.15);
  transition: all 0.2s;
  cursor: pointer;
}

.selection-checkbox.is-checked {
  color: var(--td-brand-color);
  background: white;
}

.selection-checkbox:hover {
  transform: scale(1.1);
}

.star-badge {
  position: absolute;
  top: 8px;
  left: 8px;
  z-index: 10;
  color: #ffc107;
  background: white;
  border-radius: 50%;
  width: 24px;
  height: 24px;
  display: flex;
  align-items: center;
  justify-content: center;
  box-shadow: 0 2px 4px rgba(0, 0, 0, 0.2);
}

.duration-badge {
  position: absolute;
  bottom: 8px;
  right: 8px;
  z-index: 10;
  color: white;
  background: rgba(0, 0, 0, 0.75);
  border-radius: 4px;
  padding: 2px 6px;
  font-size: 11px;
  font-weight: 500;
  line-height: 1.4;
  backdrop-filter: blur(4px);
  box-shadow: 0 2px 4px rgba(0, 0, 0, 0.3);
  display: flex;
  align-items: center;
  gap: 3px;
}

.action-menu {
  position: absolute;
  top: 8px;
  right: 8px;
  z-index: 9;
  opacity: 0;
  transition: opacity 0.2s;
}

.photo-item:has(.selection-checkbox) .action-menu {
  right: 44px;
}

.menu-trigger {
  background: rgba(255, 255, 255, 0.95) !important;
  box-shadow: 0 2px 4px rgba(0, 0, 0, 0.2);
  backdrop-filter: blur(4px);
}

.menu-trigger:hover {
  background: white !important;
}

.photo-img {
  position: absolute;
  top: 0;
  left: 0;
  width: 100%;
  height: 100%;
  object-fit: cover;
}

.photo-info {
  padding: 8px 4px;
}

.photo-date {
  font-size: 12px;
  color: var(--td-text-color-primary);
  margin-bottom: 4px;
}

.photo-address {
  font-size: 11px;
  color: var(--td-text-color-placeholder);
  display: flex;
  align-items: center;
  gap: 4px;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

.loading-overlay {
  display: flex;
  align-items: center;
  justify-content: center;
  padding: 24px;
  gap: 12px;
  position: absolute;
  left: 0;
  right: 0;
}

.loading-text {
  font-size: 14px;
  color: var(--td-text-color-secondary);
}

.empty-state {
  display: flex;
  align-items: center;
  justify-content: center;
  min-height: 400px;
}

.photo-viewer {
  display: flex;
  flex-direction: column;
  gap: 24px;
  position: relative;
  overflow-x: hidden; /* 隐藏横向滚动 */
  overflow-y: visible; /* 允许纵向滚动 */
  max-width: 100%;
  width: 100%;
  box-sizing: border-box;
  padding: 0; /* 移除可能的内边距 */
}

.viewer-content-wrapper {
  width: 100%;
  max-width: 100%;
  box-sizing: border-box;
  overflow-x: hidden; /* 隐藏横向滚动 */
  padding: 0; /* 移除可能的内边距 */
}

/* 强制限制 dialog 内容宽度 */
:deep(.t-dialog__body) {
  padding: 16px !important; /* 减小内边距 */
  overflow-x: hidden !important;
}

.viewer-nav {
  position: absolute;
  top: 50%;
  left: 0;
  right: 0;
  transform: translateY(-50%);
  pointer-events: none;
  z-index: 10;
}

.nav-button {
  pointer-events: auto;
  position: absolute;
  background: rgba(255, 255, 255, 0.95) !important;
  backdrop-filter: blur(8px);
  box-shadow: 0 4px 12px rgba(0, 0, 0, 0.15);
}

.nav-button:hover {
  background: white !important;
  transform: scale(1.1);
}

.nav-prev {
  left: -60px;
}

.nav-next {
  right: -60px;
}

.viewer-loading-overlay {
  position: absolute;
  top: 50%;
  left: 50%;
  transform: translate(-50%, -50%);
  z-index: 20;
  background: rgba(255, 255, 255, 0.9);
  padding: 40px;
  border-radius: 8px;
  box-shadow: 0 4px 12px rgba(0, 0, 0, 0.1);
}

.empty-tag {
  color: var(--td-text-color-placeholder);
  font-size: 12px;
}
</style>
