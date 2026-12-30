<template>
  <Common>
    <main class="categories-container taxonomy-index">
      <h1>{{ frontmatter.title }}</h1>
      <ul v-if="terms.length" class="category-list">
        <li v-for="term in terms" :key="term.categoryValue" class="category-item">
          <RouterLink class="category-link" :to="`/${frontmatter.taxonomy}/${term.categoryValue}/1.html`">
            <span class="text">{{ term.label }}</span>
          </RouterLink>
        </li>
      </ul>
      <p v-else>暂无{{ frontmatter.title }}。</p>
    </main>
  </Common>
</template>

<script setup>
import { computed } from 'vue';
import { usePageFrontmatter } from 'vuepress/client';
import { useExtendPageData } from '@vuepress-reco/vuepress-plugin-page/composables';
import Common from '@components/Common/index.vue';

const frontmatter = usePageFrontmatter();
const { categorySummary } = useExtendPageData();
const terms = computed(() => Object.values(categorySummary[frontmatter.value.taxonomy]?.items || {}));
</script>

<style scoped>
.taxonomy-index h1 {
  margin-bottom: 1rem;
  font-size: 1.9rem;
  font-weight: 700;
}
</style>
