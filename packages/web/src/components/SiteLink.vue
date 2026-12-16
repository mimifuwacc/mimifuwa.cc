<script setup lang="ts">
import { sanitizeUrl } from "@braintree/sanitize-url";

defineProps<{ href: string }>();
</script>

<template>
  <a v-bind="$attrs" :href="sanitizeUrl(href)"><slot /></a>
</template>
