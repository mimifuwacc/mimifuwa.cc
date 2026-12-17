<script setup lang="ts">
import { onMounted, ref } from "vue";
import { sanitizeUrl } from "@braintree/sanitize-url";
import SiteSection from "@/components/SiteSection.vue";
import type { Track } from "@/types/site-content";

const tracks = ref<Track[]>([]);
const loading = ref(true);

function isTrack(value: unknown): value is Track {
  if (!value || typeof value !== "object") return false;
  const track = value as Partial<Track>;
  if (
    typeof track.title !== "string" ||
    typeof track.artist !== "string" ||
    typeof track.url !== "string" ||
    typeof track.artworkUrl !== "string"
  ) {
    return false;
  }
  try {
    return (
      new URL(track.url).protocol === "https:" && new URL(track.artworkUrl).protocol === "https:"
    );
  } catch {
    return false;
  }
}

onMounted(async () => {
  try {
    const response = await fetch("/api/spotify/on-repeat");
    if (!response.ok) return;
    const currentTracks: unknown = await response.json();
    if (Array.isArray(currentTracks) && currentTracks.length && currentTracks.every(isTrack)) {
      tracks.value = currentTracks;
    }
  } catch {
    // The page shows its error state after loading finishes.
  } finally {
    loading.value = false;
  }
});
</script>

<template>
  <SiteSection
    id="on-repeat-page"
    heading-level="h1"
    subtitle="My favorite songs"
    title="On Repeat"
    :aria-busy="loading"
  >
    <p v-if="loading" class="visually-hidden" role="status">曲を読み込んでいます</p>
    <p v-else-if="!tracks.length" class="load-error">曲を読み込めませんでした。</p>
    <div v-else class="track-grid">
      <a
        v-for="track in tracks"
        :key="track.url"
        class="track-card"
        :href="sanitizeUrl(track.url)"
        rel="noopener noreferrer"
        target="_blank"
      >
        <img
          class="track-artwork"
          :src="sanitizeUrl(track.artworkUrl)"
          :alt="`${track.title} — ${track.artist} のジャケット`"
        />
        <span class="track-copy">
          <strong>{{ track.title }}</strong>
          <span>{{ track.artist }}</span>
        </span>
      </a>
    </div>
  </SiteSection>
</template>

<style scoped>
.visually-hidden {
  position: absolute;
  width: 1px;
  height: 1px;
  padding: 0;
  margin: -1px;
  overflow: hidden;
  clip: rect(0, 0, 0, 0);
  white-space: nowrap;
  border: 0;
}

.load-error {
  color: var(--muted-foreground);
}

.track-grid {
  display: grid;
  grid-template-columns: repeat(4, minmax(0, 1fr));
  gap: clamp(1rem, 2.5vw, 2rem);
}

.track-card {
  display: grid;
  min-width: 0;
  gap: 0.75rem;
  color: inherit;
  text-decoration: none;
}

.track-artwork {
  display: block;
  width: 100%;
  aspect-ratio: 1;
  object-fit: cover;
  background: var(--muted);
}

.track-copy {
  display: grid;
  gap: 0.15rem;
}

.track-copy strong {
  font-size: 0.95rem;
  line-height: 1.45;
}

.track-copy > span {
  color: var(--muted-foreground);
  font-size: 0.8rem;
}

.track-card:hover .track-copy strong {
  text-decoration: underline;
  text-underline-offset: 0.2em;
}

@media (min-width: 40.001rem) and (max-width: 90rem) {
  .track-grid {
    grid-template-columns: repeat(3, minmax(0, 1fr));
  }

  .track-card:last-child:nth-child(4) {
    grid-column: 1;
  }
}

@media (max-width: 40rem) {
  .track-grid {
    grid-template-columns: repeat(2, minmax(0, 1fr));
    gap: 1.25rem 1rem;
  }
}
</style>
