import { defineStore } from 'pinia'
import { ref } from 'vue'
import type { SessionProfile } from '@/user/session'

export const useUserStore = defineStore('user', () => {
  const user = ref<SessionProfile | null>(null)
  const account = ref<string>('')
  const isAuthenticated = ref<boolean>(false)

  const checkAuth = () => {
    const storedUser = localStorage.getItem('user')
    const storedAccount = localStorage.getItem('account')
    localStorage.removeItem('signature')

    if (storedUser && storedAccount) {
      user.value = JSON.parse(storedUser)
      account.value = storedAccount
      isAuthenticated.value = true
    }
  }

  const login = (userData: SessionProfile) => {
    user.value = userData
    account.value = userData.account
    isAuthenticated.value = true

    localStorage.setItem('user', JSON.stringify(userData))
    localStorage.setItem('account', userData.account)
    localStorage.removeItem('signature')
  }

  const patchUser = (partial: Partial<Pick<SessionProfile, 'name' | 'is_admin'>>) => {
    if (!user.value) return
    user.value = { ...user.value, ...partial }
    localStorage.setItem('user', JSON.stringify(user.value))
  }

  const logout = () => {
    user.value = null
    account.value = ''
    isAuthenticated.value = false

    localStorage.removeItem('user')
    localStorage.removeItem('account')
    localStorage.removeItem('signature')
  }

  checkAuth()

  return {
    user,
    account,
    isAuthenticated,
    checkAuth,
    login,
    patchUser,
    logout
  }
})
