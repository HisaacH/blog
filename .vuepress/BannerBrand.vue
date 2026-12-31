<template>
  <section class="banner-brand__wrapper" :style="{ ...bgImageStyle }">
    <HeroMotion v-if="backgroundUrl && frontmatter.bannerBrand?.animateBackground" :src="backgroundUrl" />
    <div class="banner-brand__content">
      <h1 class="title" v-if="frontmatter?.bannerBrand?.title">{{ frontmatter?.bannerBrand?.title }}</h1>

      <p class="description" v-if="frontmatter?.bannerBrand?.description">{{ frontmatter?.bannerBrand?.description }}</p>

      <p class="tagline" v-if="frontmatter?.bannerBrand?.tagline">{{ frontmatter?.bannerBrand?.tagline }}</p>

      <div class="btn-group" v-if="buttons.length > 0">
        <Xicons
          v-for="(btn, index) in buttons" :class="btn.type" :key="index"
          :icon="btn.icon"
          :text="btn.text"
          :link="btn.link"
          icon-size="18"
          text-size="14"
        />
      </div>

      <ul class="social-links" v-if="socialLinks.length > 0">
        <li
          class="social-item"
          v-for="(item, index) in socialLinks"
          :key="index"
        >
          <Xicons :icon="item.icon" :link="item.link" :style="{ color: item.color }" target="_blank" />
        </li>
      </ul>
    </div>
  </section>
</template>

<script setup lang="ts">
import { computed } from "vue";
import { usePageFrontmatter, withBase } from 'vuepress/client'

import HeroMotion from './HeroMotion.vue'

import { useThemeLocaleData } from '@composables/index.js'
import { createOneColor } from '@utils/index.js'

import type { RecoThemeHomePageFrontmatter } from "@types/index";

type HomeFrontmatter = RecoThemeHomePageFrontmatter & { bannerBrand?: { animateBackground?: boolean } }

const frontmatter = usePageFrontmatter<HomeFrontmatter>()
const theme = useThemeLocaleData()
const backgroundUrl = computed(() => {
  const image = theme.value.blogHeroImage || frontmatter.value?.bannerBrand?.bgImage
  return typeof image === 'string' ? withBase(image) : undefined
})

const buttons = computed(() => {
  return frontmatter.value?.bannerBrand?.buttons || []
})

const socialLinks = computed(() =>
  (frontmatter.value?.bannerBrand?.socialLinks || []).map(item => {
    if (!item.color) item.color = createOneColor()
    return item
  }))

const bgImageStyle = computed(() => {
  const { bgImageStyle } = frontmatter.value?.bannerBrand || {}

  const initBgImageStyle = backgroundUrl.value ? {
    overflow: 'hidden',
    background: `url(${JSON.stringify(backgroundUrl.value)}) center/cover no-repeat`
  } : {}

  return bgImageStyle ? { ...initBgImageStyle, ...bgImageStyle } : initBgImageStyle
})
</script>
