<template>
  <div class="user-page">
    <t-card :title="isCreate ? '创建用户' : '编辑用户'" :bordered="false">
      <template #actions>
        <t-button variant="text" @click="router.push('/users')">返回列表</t-button>
      </template>
      <div v-loading="loading">
        <UserForm
          v-if="initial"
          :mode="isCreate ? 'create' : 'edit'"
          :initial="initial"
          :submitting="saving"
          @submit="save"
        />
      </div>
    </t-card>
  </div>
</template>

<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { MessagePlugin } from 'tdesign-vue-next'
import UserForm from '@/components/UserForm.vue'
import { createOrUpdateUserApi, loadUserApi, type ManagedUser } from '@/api'
import type { UserWritePayload } from '@/user/form'
import { useUserStore } from '@/stores/user'

const route = useRoute()
const router = useRouter()
const userStore = useUserStore()

const isCreate = computed(() => route.name === 'UserCreate')
const loading = ref(false)
const saving = ref(false)
const initial = ref<ManagedUser | null>(null)

const routeUserId = () => {
  const raw = route.params.id
  const id = Number(Array.isArray(raw) ? raw[0] : raw)
  return Number.isFinite(id) ? id : 0
}

const loadUser = async () => {
  if (isCreate.value) {
    initial.value = { id: 0, account: '', name: '', is_admin: false, face_id: 0 }
    return
  }
  const id = routeUserId()
  if (id <= 0) {
    MessagePlugin.error('用户不存在')
    router.push('/users')
    return
  }
  loading.value = true
  try {
    const res = await loadUserApi({ id })
    if (res.code === 0 && res.data?.id) {
      initial.value = res.data
    } else {
      MessagePlugin.error('用户不存在')
      router.push('/users')
    }
  } catch (error) {
    console.error('Load user error:', error)
    router.push('/users')
  } finally {
    loading.value = false
  }
}

const save = async (payload: UserWritePayload) => {
  saving.value = true
  try {
    const res = await createOrUpdateUserApi(payload)
    if (res.code === 0) {
      if (payload.passwd && payload.id && payload.id === userStore.user?.id) {
        userStore.logout()
        MessagePlugin.success('密码已更新，请重新登录')
        router.push('/login')
        return
      }
      if (payload.id && payload.id === userStore.user?.id) {
        userStore.patchUser({ name: payload.name, is_admin: payload.is_admin })
      }
      MessagePlugin.success('提交成功')
      router.push('/users')
    }
  } catch (error) {
    console.error('Save user error:', error)
  } finally {
    saving.value = false
  }
}

watch(() => [route.name, route.params.id], () => {
  loadUser()
}, { immediate: true })
</script>

<style scoped>
.user-page {
  max-width: 720px;
}
</style>
