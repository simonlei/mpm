<template>
  <div class="albums-container">
    <!-- 左侧相册目录树 -->
    <div class="sidebar">
      <FolderTree
        ref="folderTreeRef"
        :star="photoFilter.star"
        :trashed="photoFilter.trashed"
        :active-id="photoFilter.folderId"
        @select="handleFolderSelect"
        @moved="clearFolderSelection"
      />
    </div>
    
    <!-- 右侧照片网格 -->
    <div class="main-content">
      <PhotoGrid
        ref="photoGridRef"
        :load-photos-api="loadPhotosApi"
        :total-count="totalCount"
        :trashed="photoFilter.trashed"
        :empty-text="emptyText"
        @photos-removed="onPhotosRemoved"
      >
        <!-- 过滤器插槽 -->
        <template #filters>
          <t-tag v-if="photoFilter.trashed" theme="warning" variant="light">回收站</t-tag>
          <t-tag
            v-if="photoFilter.folderPath"
            theme="primary"
            variant="light"
            closable
            @close="clearFolderSelection"
          >
            <template #icon><t-icon name="folder" /></template>
            {{ photoFilter.folderPath }}
          </t-tag>
          
          <t-button
            :theme="photoFilter.star ? 'primary' : 'default'"
            :variant="photoFilter.star ? 'base' : 'outline'"
            @click="toggleFilter('star')"
          >
            <template #icon><t-icon name="star" /></template>
            收藏
          </t-button>
          
          <t-button
            :theme="photoFilter.video ? 'primary' : 'default'"
            :variant="photoFilter.video ? 'base' : 'outline'"
            @click="toggleFilter('video')"
          >
            <template #icon><t-icon name="video" /></template>
            视频
          </t-button>
          
          <t-select
            v-model="photoFilter.order"
            placeholder="排序"
            style="width: 150px"
            :options="orderOptions"
            @change="resetAndLoad"
          />
          
          <t-select
            v-model="photoFilter.tag"
            placeholder="选择标签"
            clearable
            filterable
            style="width: 200px"
            :options="tagOptions"
            @change="resetAndLoad"
          >
            <template #prefixIcon>
              <t-icon name="discount" />
            </template>
          </t-select>
        </template>
        
        <template #batch-actions="{ selectedPhotosList }">
          <t-button
            v-if="photoFilter.trashed"
            size="small"
            theme="primary"
            @click="batchTrash(selectedPhotosList)"
          >
            <template #icon><t-icon name="rollback" /></template>
            批量恢复
          </t-button>
        </template>

        <!-- 照片操作插槽 -->
        <template #photo-actions="{ photo }">
          <t-dropdown-item v-if="!photoFilter.trashed" @click="toggleStar(photo)">
            <template #prefix-icon>
              <t-icon :name="photo.star ? 'star-filled' : 'star'" />
            </template>
            {{ photo.star ? '取消收藏' : '收藏' }}
          </t-dropdown-item>

          <t-dropdown-item v-if="photoFilter.trashed" @click="trashPhoto(photo)">
            <template #prefix-icon>
              <t-icon name="rollback" />
            </template>
            恢复
          </t-dropdown-item>
          
          <t-dropdown-item v-else theme="error" @click="trashPhoto(photo)">
            <template #prefix-icon>
              <t-icon name="delete" />
            </template>
            删除
          </t-dropdown-item>
        </template>
        
        <!-- 标签编辑器插槽 -->
        <template #tag-editor="{ photo, tags, onTagChange }">
          <t-select
            v-model="currentPhotoTags"
            placeholder="选择或输入标签"
            multiple
            filterable
            creatable
            clearable
            :options="tagOptions"
            @change="handleTagChange"
          />
        </template>
        
        <!-- 查看器操作插槽 -->
        <template #viewer-actions="{ photo }">
          <t-space direction="vertical" style="width: 100%">
            <t-button v-if="!photoFilter.trashed" theme="primary" block @click="toggleStarInViewer(photo)">
              <template #icon>
                <t-icon :name="photo.star ? 'star-filled' : 'star'" />
              </template>
              {{ photo.star ? '取消收藏' : '收藏' }}
            </t-button>

            <t-button v-if="photoFilter.trashed" theme="primary" block @click="deletePhotoInViewer(photo)">
              <template #icon><t-icon name="rollback" /></template>
              恢复照片
            </t-button>
            
            <t-button v-else theme="danger" block @click="deletePhotoInViewer(photo)">
              <template #icon><t-icon name="delete" /></template>
              删除
            </t-button>
          </t-space>
        </template>
      </PhotoGrid>
    </div>
  </div>
</template>

<script setup lang="ts">
import { ref, computed, onMounted, watch } from 'vue'
import { MessagePlugin } from 'tdesign-vue-next'
import { 
  getPicsApi, 
  getCountApi, 
  getAllTagsApi, 
  updateImageApi, 
  trashPhotosApi, 
  Photo 
} from '@/api'
import FolderTree from '@/components/FolderTree.vue'
import PhotoGrid from '@/components/PhotoGrid.vue'
import { usePhotoFilterStore } from '@/stores/photo-filter'

const photoFilter = usePhotoFilterStore()

const photoGridRef = ref<InstanceType<typeof PhotoGrid> | null>(null)
const folderTreeRef = ref<InstanceType<typeof FolderTree> | null>(null)

const totalCount = ref(0)
const allTags = ref<string[]>([])
const currentPhotoTags = ref<string[]>([])

const emptyText = computed(() => {
  if (photoFilter.folderPath) {
    return '该相册暂无照片'
  }
  return '请在左侧选择相册'
})

// 排序选项
const orderOptions = [
  { label: 'ID 升序', value: 'id' },
  { label: 'ID 降序', value: '-id' },
  { label: '日期 升序', value: 'taken_date' },
  { label: '日期 降序', value: '-taken_date' },
  { label: '大小 升序', value: 'size' },
  { label: '大小 降序', value: '-size' },
  { label: '宽度 升序', value: 'width' },
  { label: '宽度 降序', value: '-width' },
  { label: '高度 升序', value: 'height' },
  { label: '高度 降序', value: '-height' }
]

// 标签选项
const tagOptions = computed(() => {
  return allTags.value.map(tag => ({
    label: tag,
    value: tag
  }))
})

// 切换过滤器
const toggleFilter = (key: 'star' | 'video') => {
  photoFilter[key] = !photoFilter[key]
  
  // 如果切换了星标过滤，刷新文件夹树
  if (key === 'star') {
    folderTreeRef.value?.refreshTree()
  }
  
  resetAndLoad()
}

// 处理文件夹选择
const handleFolderSelect = (folderId: number | null, folderPath: string | null) => {
  photoFilter.folderId = folderId
  photoFilter.folderPath = folderPath
  resetAndLoad()
}

// 清除文件夹选择
const clearFolderSelection = () => {
  photoFilter.folderId = null
  photoFilter.folderPath = null
  folderTreeRef.value?.clearSelection()
  resetAndLoad()
}

const onPhotosRemoved = (count: number) => {
  totalCount.value = Math.max(0, totalCount.value - count)
}

// 加载照片的 API 函数
const loadPhotosApi = async (start: number, size: number): Promise<Photo[]> => {
  try {
    const res = await getPicsApi({
      star: photoFilter.star || undefined,
      video: photoFilter.video || undefined,
      trashed: photoFilter.trashed,
      start,
      size,
      order: photoFilter.order,
      tag: photoFilter.tag || undefined,
      path: photoFilter.folderPath || undefined
    })
    
    if (res.code === 0) {
      return res.data.data
    }
    return []
  } catch (error) {
    console.error('Load photos error:', error)
    return []
  }
}

// 加载照片总数
const loadCount = async () => {
  try {
    const res = await getCountApi({ trashed: photoFilter.trashed })
    if (res.code === 0) {
      totalCount.value = res.data
    }
  } catch (error) {
    console.error('Load count error:', error)
  }
}

// 加载所有标签
const loadAllTags = async () => {
  try {
    const res = await getAllTagsApi()
    if (res.code === 0) {
      allTags.value = res.data
    }
  } catch (error) {
    console.error('Load tags error:', error)
  }
}

// 重置并加载
const resetAndLoad = async () => {
  await loadCount()
  photoGridRef.value?.refresh()
}

// 切换收藏状态
const toggleStar = async (photo: Photo) => {
  try {
    await updateImageApi({
      id: photo.id,
      star: !photo.star
    })
    photo.star = !photo.star
    MessagePlugin.success(photo.star ? '已收藏' : '已取消收藏')
  } catch (error) {
    console.error('Toggle star error:', error)
    MessagePlugin.error('操作失败')
  }
}

// 在查看器中切换收藏
const toggleStarInViewer = async (photo: Photo) => {
  try {
    await updateImageApi({
      id: photo.id,
      star: !photo.star
    })
    
    photo.star = !photo.star
    
    // 更新缓存中的照片数据
    if (photoGridRef.value) {
      const currentIndex = photoGridRef.value.currentPhotoIndex
      const cacheKey = Math.floor(currentIndex / 100) * 100
      const cachePhotos = photoGridRef.value.photoCache.get(cacheKey)
      if (cachePhotos) {
        const photoIndex = currentIndex - cacheKey
        if (cachePhotos[photoIndex]) {
          cachePhotos[photoIndex].star = photo.star
        }
      }
    }
    
    MessagePlugin.success(photo.star ? '已收藏' : '已取消收藏')
  } catch (error) {
    console.error('Toggle star error:', error)
    MessagePlugin.error('操作失败')
  }
}

// 删除照片
const trashPhoto = async (photo: Photo) => {
  try {
    await trashPhotosApi([photo.id])
    MessagePlugin.success(photoFilter.trashed ? '已恢复' : '已移至回收站')
    
    // 更新总数并刷新
    totalCount.value--
    photoGridRef.value?.refresh()
  } catch (error) {
    console.error('Trash photo error:', error)
    MessagePlugin.error(photoFilter.trashed ? '恢复失败' : '删除失败')
  }
}

// 在查看器中删除照片
const deletePhotoInViewer = async (photo: Photo) => {
  try {
    const currentIndex = photoGridRef.value?.currentPhotoIndex || 0
    
    await trashPhotosApi([photo.id])
    MessagePlugin.success(photoFilter.trashed ? '已恢复' : '已移至回收站')
    
    // 更新总数
    totalCount.value--
    
    // 清除缓存
    if (photoGridRef.value) {
      photoGridRef.value.photoCache.clear()
    }
    
    // 切换到下一张或关闭查看器
    if (photoGridRef.value) {
      await photoGridRef.value.switchPhotoInViewer(currentIndex)
    }
  } catch (error) {
    console.error('Delete photo error:', error)
    MessagePlugin.error(photoFilter.trashed ? '恢复失败' : '删除失败')
  }
}

const batchTrash = async (photos: Photo[]) => {
  try {
    const ids = photos.map(photo => photo.id)
    await trashPhotosApi(ids)
    MessagePlugin.success(photoFilter.trashed
      ? `已恢复 ${ids.length} 张照片`
      : `已将 ${ids.length} 张照片移至回收站`)
    totalCount.value -= ids.length
    photoGridRef.value?.clearSelection()
    photoGridRef.value?.refresh()
  } catch (error) {
    console.error('Batch trash error:', error)
    MessagePlugin.error(photoFilter.trashed ? '批量恢复失败' : '批量删除失败')
  }
}

// 处理标签变化
const handleTagChange = async (value: string[]) => {
  if (!photoGridRef.value?.currentPhoto) return
  
  try {
    const tagString = value.filter(t => t.trim()).join(',')
    
    await updateImageApi({
      id: photoGridRef.value.currentPhoto.id,
      tags: tagString
    })
    
    // 更新当前照片对象的tags
    photoGridRef.value.currentPhoto.tags = tagString
    
    // 同步更新缓存中的照片数据
    const currentIndex = photoGridRef.value.currentPhotoIndex
    const cacheKey = Math.floor(currentIndex / 100) * 100
    const cachePhotos = photoGridRef.value.photoCache.get(cacheKey)
    if (cachePhotos) {
      const photoIndex = currentIndex - cacheKey
      if (cachePhotos[photoIndex]) {
        cachePhotos[photoIndex].tags = tagString
      }
    }
    
    // 添加新标签到列表
    value.forEach(tag => {
      if (tag && !allTags.value.includes(tag)) {
        allTags.value.push(tag)
      }
    })
    
    MessagePlugin.success('标签已更新')
  } catch (error) {
    console.error('Update tag error:', error)
    MessagePlugin.error('标签更新失败')
  }
}

watch(() => photoFilter.trashed, () => {
  clearFolderSelection()
})

onMounted(async () => {
  await Promise.all([loadCount(), loadAllTags()])
})
</script>

<style scoped>
.albums-container {
  height: 100%;
  display: flex;
  gap: 16px;
}

.sidebar {
  width: 260px;
  flex-shrink: 0;
}

.main-content {
  flex: 1;
  min-width: 0;
}
</style>
