<script setup lang="ts">
import { computed } from 'vue'
import { useStudio } from './store'
import type { AssetKind } from './model'

const props = defineProps<{ label: string; kinds: AssetKind[]; placeholder?: string }>()
const value = defineModel<string | null>()
const store = useStudio()
const choices = computed(() => store.assets.filter(asset => props.kinds.includes(asset.kind)))
</script>

<template>
  <label>{{ label }}<select v-model="value">
    <option :value="null">{{ placeholder || '未设置' }}</option>
    <option v-for="asset in choices" :key="asset.id" :value="asset.id">{{ asset.name }}</option>
  </select></label>
</template>
