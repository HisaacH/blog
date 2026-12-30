<template>
  <aside v-if="visible && announcement?.html" class="bulletin-wrapper blog-announcement" :aria-label="announcement.title || '公告'">
    <div class="bulletin-title">
      <span>{{ announcement.title || '公告' }}</span>
      <button type="button" class="announcement-close" aria-label="关闭公告" @click="dismiss">×</button>
    </div>
    <div class="bulletin-content" v-html="announcement.html" />
  </aside>
</template>

<script setup lang="ts">
import { computed, onMounted, ref } from 'vue';
import { useThemeLocaleData } from '@composables/index.js';

const storageKey = 'blog-announcement-dismissed';
const theme = useThemeLocaleData();
const announcement = computed(() => theme.value.blogAnnouncement as
  { title?: string; html?: string; revision?: string } | undefined);
const visible = ref(false);

onMounted(() => {
  try {
    visible.value = sessionStorage.getItem(storageKey) !== announcement.value?.revision;
  } catch {
    visible.value = true;
  }
});

function dismiss() {
  visible.value = false;
  try {
    if (announcement.value?.revision) sessionStorage.setItem(storageKey, announcement.value.revision);
  } catch {
    // The announcement can still be closed when browser storage is unavailable.
  }
}
</script>

<style scoped>
.blog-announcement {
  width: min(20rem, calc(100% - 2rem));
  max-height: min(32rem, calc(100dvh - 6rem));
  min-height: 0;
}

.blog-announcement .bulletin-title {
  padding-inline: 0.75rem;
}

.announcement-close {
  padding-inline: 0.35rem;
  font-size: 1.35rem;
  line-height: 1.5;
  cursor: pointer;
}

.blog-announcement .bulletin-content {
  padding: 0.75rem 1rem;
  overflow-wrap: anywhere;
}
</style>
