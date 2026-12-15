<template>
  <div class="users-page">
    <t-card title="用户列表" :bordered="false">
      <template #actions>
        <t-button theme="primary" @click="router.push('/users/new')">
          <template #icon><t-icon name="add" /></template>
          创建用户
        </t-button>
      </template>

      <t-table
        v-loading="loading"
        :data="users"
        :columns="columns"
        row-key="id"
      >
        <template #admin="{ row }">
          {{ row.is_admin ? '是' : '否' }}
        </template>

        <template #operation="{ row }">
          <t-space>
            <t-button
              theme="primary"
              variant="text"
              size="small"
              @click="router.push(`/users/${row.id}`)"
            >
              编辑
            </t-button>
            <t-popconfirm content="确定删除此用户吗？" @confirm="removeUser(row.id)">
              <t-button theme="danger" variant="text" size="small">删除</t-button>
            </t-popconfirm>
          </t-space>
        </template>
      </t-table>
    </t-card>
  </div>
</template>

<script setup lang="ts">
import { onMounted, ref } from 'vue'
import { useRouter } from 'vue-router'
import { MessagePlugin } from 'tdesign-vue-next'
import { deleteUserApi, loadUsersApi } from '@/api'

interface UserRow {
  id: number
  account: string
  name: string
  is_admin: boolean
}

const router = useRouter()
const loading = ref(false)
const users = ref<UserRow[]>([])

const columns = [
  { colKey: 'account', title: '登录名', width: 180 },
  { colKey: 'name', title: '姓名', width: 180 },
  { colKey: 'admin', title: '管理员', width: 120 },
  { colKey: 'operation', title: '操作', width: 160 },
]

const loadUsers = async () => {
  loading.value = true
  try {
    const res = await loadUsersApi()
    if (res.code === 0) {
      users.value = (res.data ?? []).map((user) => ({
        id: user.id,
        account: user.account,
        name: user.name,
        is_admin: !!user.is_admin,
      }))
    }
  } catch (error) {
    console.error('Load users error:', error)
  } finally {
    loading.value = false
  }
}

const removeUser = async (id: number) => {
  try {
    const res = await deleteUserApi({ id })
    if (res.code === 0) {
      MessagePlugin.success('删除成功')
      await loadUsers()
    }
  } catch (error) {
    console.error('Delete user error:', error)
  }
}

onMounted(loadUsers)
</script>
