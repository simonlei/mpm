<template>
  <div class="user-page">
    <t-card title="个人中心" :bordered="false">
      <div v-loading="loading">
        <UserForm
          v-if="profile"
          mode="edit"
          :initial="profile"
          :show-admin="false"
          :submitting="saving"
          @submit="save"
        />
      </div>
    </t-card>
  </div>
</template>

<script setup lang="ts">
import { onMounted, ref } from 'vue'
import { useRouter } from 'vue-router'
import { MessagePlugin } from 'tdesign-vue-next'
import UserForm from '@/components/UserForm.vue'
import { createOrUpdateUserApi, loadUserApi, type ManagedUser } from '@/api'
import type { UserWritePayload } from '@/user/form'
import { useUserStore } from '@/stores/user'

const router = useRouter()
const userStore = useUserStore()
const loading = ref(false)
const saving = ref(false)
const profile = ref<ManagedUser | null>(null)

const sessionUser = (): ManagedUser | null => {
  const current = userStore.user
  if (!current) return null
  return {
    id: current.id,
    account: current.account,
    name: current.name,
    is_admin: current.is_admin,
    face_id: current.face_id,
  }
}

const loadProfile = async () => {
  const fallback = sessionUser()
  if (!fallback) return
  loading.value = true
  let loaded = false
  try {
    const res = await loadUserApi({ id: fallback.id })
    if (res.code === 0 && res.data?.id) {
      profile.value = res.data
      loaded = true
    }
  } catch (error) {
    console.error('Load profile error:', error)
  } finally {
    loading.value = false
  }
  if (!loaded) profile.value = fallback
}

const save = async (payload: UserWritePayload) => {
  saving.value = true
  try {
    const res = await createOrUpdateUserApi(payload)
    if (res.code === 0) {
      if (payload.passwd) {
        userStore.logout()
        MessagePlugin.success('密码已更新，请重新登录')
        router.push('/login')
        return
      }
      userStore.patchUser({ name: payload.name })
      if (profile.value) {
        profile.value = { ...profile.value, name: payload.name }
      }
      MessagePlugin.success('提交成功')
    }
  } catch (error) {
    console.error('Save profile error:', error)
  } finally {
    saving.value = false
  }
}

onMounted(loadProfile)
</script>

<style scoped>
.user-page {
  max-width: 720px;
}
</style>
