import { createRouter, createWebHistory, RouteRecordRaw } from 'vue-router'
import { useUserStore } from '@/stores/user'

const routes: RouteRecordRaw[] = [
  {
    path: '/login',
    name: 'Login',
    component: () => import('@/views/Login.vue'),
    meta: { requiresAuth: false }
  },
  {
    path: '/',
    name: 'Layout',
    component: () => import('@/layout/MainLayout.vue'),
    redirect: '/photos',
    meta: { requiresAuth: true },
    children: [
      {
        path: '/photos',
        name: 'Photos',
        component: () => import('@/views/Photos.vue'),
        meta: { title: '照片' }
      },
      {
        path: '/map',
        name: 'Map',
        component: () => import('@/views/Map.vue'),
        meta: { title: '地图' }
      },
      {
        path: '/faces',
        name: 'Faces',
        component: () => import('@/views/Faces.vue'),
        meta: { title: '人脸' }
      },
      {
        path: '/activities',
        name: 'Activities',
        component: () => import('@/views/Activities.vue'),
        meta: { title: '活动' }
      },
      {
        path: '/albums',
        name: 'Albums',
        component: () => import('@/views/Albums.vue'),
        meta: { title: '相册' }
      },
      {
        path: '/folders',
        name: 'Folders',
        component: () => import('@/views/Folders.vue'),
        meta: { title: '文件夹' }
      },
      {
        path: '/trash',
        name: 'Trash',
        component: () => import('@/views/Trash.vue'),
        meta: { title: '回收站' }
      },
      {
        path: '/upload',
        name: 'Upload',
        component: () => import('@/views/Upload.vue'),
        meta: { title: '上传' }
      },
      {
        path: '/admin',
        name: 'Admin',
        component: () => import('@/views/Admin.vue'),
        meta: { title: '管理', requiresAdmin: true }
      },
      {
        path: '/user',
        name: 'User',
        component: () => import('@/views/UserProfile.vue'),
        meta: { title: '个人中心' }
      },
      {
        path: '/users',
        name: 'Users',
        component: () => import('@/views/Users.vue'),
        meta: { title: '用户列表', requiresAdmin: true }
      },
      {
        path: '/users/new',
        name: 'UserCreate',
        component: () => import('@/views/UserEdit.vue'),
        meta: { title: '创建用户', requiresAdmin: true }
      },
      {
        path: '/users/:id',
        name: 'UserEdit',
        component: () => import('@/views/UserEdit.vue'),
        meta: { title: '编辑用户', requiresAdmin: true }
      }
    ]
  }
]

const router = createRouter({
  history: createWebHistory(),
  routes
})

router.beforeEach((to, from, next) => {
  const userStore = useUserStore()
  
  if (to.meta.requiresAuth !== false && !userStore.isAuthenticated) {
    next('/login')
  } else if (to.path === '/login' && userStore.isAuthenticated) {
    next('/')
  } else if (to.meta.requiresAdmin && !userStore.user?.is_admin) {
    // 如果需要管理员权限但用户不是管理员，重定向到首页
    next('/')
  } else {
    next()
  }
})

export default router
