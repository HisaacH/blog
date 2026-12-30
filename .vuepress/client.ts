import { defineClientConfig } from 'vuepress/client';
import TaxonomyIndex from './TaxonomyIndex.vue';
import BlogAnnouncement from './BlogAnnouncement.vue';

export default defineClientConfig({
  layouts: { TaxonomyIndex },
  rootComponents: [BlogAnnouncement],
});
