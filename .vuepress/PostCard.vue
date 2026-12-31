<template>
  <MagicCard class="post-item-container blog-post-card">
    <div class="post-card-media">
      <img class="post-card-cover" :src="cover" alt="" loading="lazy" decoding="async" />
    </div>
    <div class="post-card-content">
      <h2 class="post-card-title">
        <RouterLink class="post-card-link" :to="data.path">{{ data.title }}</RouterLink>
      </h2>
      <p v-if="data.frontmatter?.haloExcerpt" class="post-card-excerpt">{{ data.frontmatter.haloExcerpt }}</p>
      <PageInfo class="post-card-meta" :page-data="data" :hide-views="solution === 'valine'" />
    </div>
  </MagicCard>
</template>

<script setup lang="ts">
import { computed } from 'vue';
import { useComment } from '@vuepress-reco/vuepress-plugin-comments/composables';
import { useThemeLocaleData } from '@composables/index.js';
import PageInfo from '@components/PageInfo.vue';

const props = defineProps<{
  data: {
    path: string;
    title: string;
    frontmatter?: { haloCover?: string; haloExcerpt?: string };
  };
}>();

const theme = useThemeLocaleData();
const cover = computed(() => props.data.frontmatter?.haloCover || theme.value.blogDefaultCover);
const { solution } = useComment();
</script>

<style scoped>
.post-item-container.blog-post-card {
  display: flex;
  flex-direction: column;
  min-width: 0;
  margin: 0;
  padding: 0;
}

.post-card-media {
  aspect-ratio: 16 / 9;
  overflow: hidden;
  border-radius: 0.5rem 0.5rem 0 0;
  @apply bg-reco-bg-lightmode-active dark:bg-reco-bg-darkmode-active;
}

.post-card-cover {
  display: block;
  width: 100%;
  height: 100%;
  object-fit: cover;
}

.post-card-content {
  display: flex;
  flex: 1;
  flex-direction: column;
  gap: 0.55rem;
  padding: 1rem 1.125rem;
  overflow-wrap: anywhere;
}

.post-card-title {
  z-index: auto;
  margin: 0;
  padding: 0;
  font-size: 1.2rem;
  line-height: 1.4;
}

.post-card-title::before {
  content: none;
}

.post-card-excerpt {
  display: -webkit-box;
  overflow: hidden;
  margin: 0;
  font-size: 0.875rem;
  line-height: 1.55;
  -webkit-box-orient: vertical;
  -webkit-line-clamp: 2;
  @apply text-reco-text-lightmode-lighter dark:text-reco-text-darkmode-lighter;
}

.post-card-link::after {
  position: absolute;
  z-index: 1;
  inset: 0;
  border-radius: 0.5rem;
  content: '';
}

.post-card-link:focus-visible::after {
  outline: 2px solid currentColor;
  outline-offset: 3px;
}

.blog-post-card:hover .post-card-link {
  @apply text-reco-primary;
}

.blog-post-card .post-card-meta {
  margin-top: auto;
  padding-top: 0.4rem;
  font-size: 0.8rem;
}

.post-card-meta :deep(a) {
  position: relative;
  z-index: 2;
}
</style>
