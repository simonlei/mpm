import axios, { AxiosInstance, AxiosResponse } from 'axios'
import { MessagePlugin } from 'tdesign-vue-next'
import { useUserStore } from '@/stores/user'
import router from '@/router'

export interface ApiResponse<T = any> {
  code: number
  data: T
  error?: {
    code: number
    message: string
  }
}

const service: AxiosInstance = axios.create({
  baseURL: '',
  timeout: 30000,
  withCredentials: true
})

// 响应拦截器
service.interceptors.response.use(
  (response: AxiosResponse<ApiResponse>) => {
    const res = response.data
    
    // 处理错误响应
    if (res.error) {
      MessagePlugin.error(res.error.message || '请求失败')
      return Promise.reject(new Error(res.error.message || '请求失败'))
    }
    
    return response.data
  },
  (error) => {
    console.error('Response error:', error)
    
    if (error.response?.status === 403) {
      MessagePlugin.error('无权限访问')
    } else if (error.response?.status === 401) {
      MessagePlugin.error('未登录或登录已过期')
      const userStore = useUserStore()
      userStore.logout()
      router.push('/login')
    } else {
      MessagePlugin.error(error.message || '网络错误')
    }
    
    return Promise.reject(error)
  }
)

export default service
