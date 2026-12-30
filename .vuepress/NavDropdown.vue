<template>
  <div class="dropdown-link blog-nav-dropdown" :class="{ open }" @focusout="closeOnBlur" @keydown.esc="escape">
    <button
      v-for="variant in variants"
      :key="variant"
      :class="variant"
      type="button"
      :aria-expanded="open"
      :aria-label="item.ariaLabel || item.text"
      @click="toggle"
    >
      <span class="title">
        <Xicons v-if="item.icon" :icon="item.icon" aria-hidden="true" />
        {{ item.text }}
      </span>
      <span class="arrow" :class="open ? 'up' : 'down'" aria-hidden="true" />
    </button>
    <ul v-show="open" class="dropdown-link__container">
      <li v-for="child in item.children" :key="child.link || child.text" class="dropdown-link__item">
        <template v-if="child.children">
          <h5 class="dropdown-link__subtitle">{{ child.text }}</h5>
          <ul class="dropdown-link__subcontainer">
            <li v-for="link in child.children" :key="link.link" class="dropdown-link__subitem">
              <Link :item="link" @click="open = false" />
            </li>
          </ul>
        </template>
        <Link v-else :item="child" @click="open = false" />
      </li>
    </ul>
  </div>
</template>

<script setup lang="ts">
import { ref, watch } from 'vue';
import { useRoute } from 'vue-router';
import Link from '@components/Link.vue';

interface NavLink {
  text: string;
  link: string;
  icon?: string;
  ariaLabel?: string;
}

defineProps<{
  item: { text: string; icon?: string; ariaLabel?: string; children: (NavLink & { children?: NavLink[] })[] };
}>();

const variants = ['dropdown-link__title', 'dropdown-link--mobile__title'];
const open = ref(false);
let trigger: HTMLButtonElement | null = null;
const route = useRoute();

watch(() => route.fullPath, () => { open.value = false; });

function toggle(event: MouseEvent) {
  trigger = event.currentTarget as HTMLButtonElement;
  trigger.focus();
  open.value = !open.value;
}

function closeOnBlur(event: FocusEvent) {
  if (!(event.currentTarget as HTMLElement).contains(event.relatedTarget as Node | null)) open.value = false;
}

function escape(event: KeyboardEvent) {
  if (!open.value) return;
  event.stopPropagation();
  open.value = false;
  trigger?.focus();
}
</script>

<style scoped>
.title {
  pointer-events: none;
}

@media (min-width: 768px) {
  .dropdown-link__container {
    min-width: 8rem;
    max-height: min(65vh, 24rem);
    overflow-y: auto;
  }
}
</style>
