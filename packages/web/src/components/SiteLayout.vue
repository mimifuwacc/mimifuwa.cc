<script setup lang="ts">
import { setLucideProps } from "@lucide/vue";
import SiteFooter from "@/components/SiteFooter.vue";
import SiteHeader from "@/components/SiteHeader.vue";
import SiteRail from "@/components/SiteRail.vue";

defineProps<{ currentPath: string }>();

setLucideProps({});
</script>

<template>
  <div id="top" class="site-shell">
    <SiteHeader :current-path="currentPath" />
    <main><slot /></main>
    <SiteFooter />
    <SiteRail />
  </div>
</template>

<style src="../../styles/mimifuwa-cc.css"></style>
