package com.simon.mpm.network.interceptor

import okhttp3.Interceptor
import okhttp3.Response
import javax.inject.Inject
import javax.inject.Singleton

/**
 * 认证拦截器
 * 自动在请求头中添加 Bearer 令牌
 */
@Singleton
class AuthInterceptor @Inject constructor(
    private val authProvider: AuthProvider
) : Interceptor {
    
    override fun intercept(chain: Interceptor.Chain): Response {
        val originalRequest = chain.request()
        val token = authProvider.getToken()
        if (token.isNullOrEmpty()) {
            return chain.proceed(originalRequest)
        }
        
        val newRequest = originalRequest.newBuilder()
            .header("Authorization", "Bearer $token")
            .build()
        
        return chain.proceed(newRequest)
    }
}

/**
 * 认证信息提供者接口
 * 由数据层实现
 */
interface AuthProvider {
    fun getToken(): String?
}