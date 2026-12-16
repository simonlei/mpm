<template>
  <t-form
    class="user-form"
    :data="formData"
    :rules="rules"
    label-align="top"
    @submit="onSubmit"
  >
    <t-form-item label="登录名" name="account">
      <t-input
        v-model="formData.account"
        :disabled="mode === 'edit'"
        placeholder="请输入登录名"
        autocomplete="username"
      />
    </t-form-item>

    <t-form-item label="姓名" name="name">
      <t-input v-model="formData.name" placeholder="请输入姓名" />
    </t-form-item>

    <t-form-item v-if="showAdmin" label="管理员" name="is_admin">
      <t-switch v-model="formData.is_admin" />
    </t-form-item>

    <t-form-item label="密码" name="passwd">
      <t-input
        v-model="formData.passwd"
        type="password"
        autocomplete="new-password"
        :placeholder="mode === 'edit' ? '留空表示不修改' : '请输入密码'"
      />
    </t-form-item>

    <t-form-item label="确认密码" name="confirm">
      <t-input
        v-model="formData.confirm"
        type="password"
        autocomplete="new-password"
        placeholder="请再次输入密码"
      />
    </t-form-item>

    <t-form-item>
      <t-button theme="primary" type="submit" :loading="submitting">提交</t-button>
    </t-form-item>
  </t-form>
</template>

<script setup lang="ts">
import { computed, reactive, watch } from 'vue'
import { MessagePlugin } from 'tdesign-vue-next'
import {
  buildUserPayload,
  firstUserFormError,
  userFormErrors,
  type UserFormField,
  type UserFormMode,
  type UserFormValues,
  type UserWritePayload,
} from '@/user/form'

const props = withDefaults(defineProps<{
  mode: UserFormMode
  initial: {
    id?: number
    account: string
    name: string
    is_admin: boolean | null
    face_id?: number
  }
  submitting?: boolean
  showAdmin?: boolean
}>(), {
  submitting: false,
  showAdmin: true,
})

const emit = defineEmits<{
  submit: [payload: UserWritePayload]
}>()

const formData = reactive<UserFormValues>({
  account: '',
  name: '',
  is_admin: false,
  passwd: '',
  confirm: '',
})

watch(() => props.initial, (user) => {
  formData.id = user.id
  formData.account = user.account
  formData.name = user.name
  formData.is_admin = !!user.is_admin
  formData.face_id = user.face_id
  formData.passwd = ''
  formData.confirm = ''
}, { immediate: true })

function fieldResult(field: UserFormField) {
  const message = userFormErrors(formData, props.mode)[field]
  if (!message) return true
  return { result: false, message, type: 'error' as const }
}

const rules = computed(() => ({
  account: [{ validator: () => fieldResult('account') }],
  name: [{ validator: () => fieldResult('name') }],
  passwd: [{ validator: () => fieldResult('passwd') }],
  confirm: [{ validator: () => fieldResult('confirm') }],
}))

const onSubmit = (context: { validateResult: true | Record<string, unknown> }) => {
  if (context.validateResult !== true) {
    const message = firstUserFormError(formData, props.mode)
    if (message) MessagePlugin.warning(message)
    return
  }
  emit('submit', buildUserPayload(formData, props.mode))
}
</script>

<style scoped>
.user-form {
  max-width: 480px;
}
</style>
