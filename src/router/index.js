import { createRouter, createWebHistory } from 'vue-router'
import BeneficiariesView from '../views/BeneficiariesView.vue'
import LoginView from '../views/LoginView.vue'
import ForgotPasswordView from '../views/ForgotPasswordView.vue'

const API_BASE_URL = import.meta.env.VITE_API_BASE_URL || 'http://127.0.0.1:9000'

const router = createRouter({
  history: createWebHistory(import.meta.env.BASE_URL),
  routes: [
    { path: '/', name: 'login', component: LoginView },
    { path: '/forgot-password', name: 'forgot-password', component: ForgotPasswordView },
    { path: '/dashboard', name: 'dashboard', component: () => import('../views/HomeView.vue'), meta: { requiresAuth: true } },
    { path: '/beneficiaries', name: 'beneficiaries', component: BeneficiariesView, meta: { requiresAuth: true } },
    { path: '/setup', name: 'setup', component: () => import('../views/setup.vue'), meta: { requiresAuth: true } },
    { path: '/verification', name: 'verification', component: () => import('../views/VerificationView.vue') },
    { path: '/reset-password', name: 'reset-password', component: () => import('../views/ResetPasswordView.vue') },
    { path: '/password-changed', name: 'password-changed', component: () => import('../views/PasswordChangedView.vue') },
    { path: '/communication', name: 'communication', component: () => import('../views/setup.vue'), meta: { requiresAuth: true } },
    { path: '/administrative/user', name: 'admin-user', component: () => import('../views/administrative/UserDashboardView.vue'), meta: { requiresAuth: true } },
    { path: '/administrative/user/add', name: 'admin-user-add', component: () => import('../views/administrative/AddUserView.vue'), meta: { requiresAuth: true } },
    { path: '/administrative/roles', name: 'admin-roles', component: () => import('../views/RolesView.vue'), meta: { requiresAuth: true } },
  ],
})

// Validate token once per load
let tokenChecked = false
let tokenValid = false
async function ensureTokenValid(token) {
  if (tokenChecked) return tokenValid
  try {
    const res = await fetch(`${API_BASE_URL}/api/user`, {
      headers: { Authorization: `Bearer ${token}`, Accept: 'application/json' },
    })
    tokenValid = res.ok
    if (!res.ok) {
      localStorage.removeItem('token')
      localStorage.removeItem('user')
      localStorage.removeItem('isAuthenticated')
    }
  } catch {
    tokenValid = false
  } finally {
    tokenChecked = true
  }
  return tokenValid
}

router.beforeEach(async (to, from, next) => {
  const publicPages = new Set(['login', 'forgot-password', 'verification', 'reset-password', 'password-changed'])
  const token = localStorage.getItem('token')

  if (!publicPages.has(to.name) && !token) {
    return next({ name: 'login', query: { redirect: to.fullPath } })
  }

  if (token) {
    const ok = await ensureTokenValid(token)
    if (!ok && !publicPages.has(to.name)) {
      return next({ name: 'login', query: { redirect: to.fullPath } })
    }
    if (ok && publicPages.has(to.name)) {
      return next({ name: 'dashboard' })
    }
  }

  next()
})

export default router
