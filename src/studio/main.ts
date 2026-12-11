import { createApp, h } from 'vue'
import { createPinia } from 'pinia'
import { createRouter, createWebHistory, RouterView } from 'vue-router'
import Login from './Login.vue'
import Shell from './Shell.vue'
import './styles.css'

const router = createRouter({
  history: createWebHistory(),
  routes: [
    { path: '/access', component: Login, props: { visitor: true } },
    { path: '/admin/login', component: Login },
    { path: '/admin', component: Shell, children: [
      { path: '', component: () => import('./Dashboard.vue') },
      { path: 'photos', component: () => import('./Photos.vue') },
      { path: 'themes', component: () => import('./Themes.vue') },
      { path: 'audio', component: () => import('./Audio.vue') },
      { path: 'messages', component: () => import('./Messages.vue') },
      { path: 'gifts', component: () => import('./Gifts.vue') },
      { path: 'gestures', component: () => import('./Gestures.vue') },
      { path: 'assets', component: () => import('./Assets.vue') },
      { path: 'settings', component: () => import('./Settings.vue') },
    ] },
    { path: '/:pathMatch(.*)*', redirect: '/admin' },
  ],
  scrollBehavior: () => ({ top: 0 }),
})

createApp({ render: () => h(RouterView) }).use(createPinia()).use(router).mount('#studio')
