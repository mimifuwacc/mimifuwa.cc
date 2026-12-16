<script setup lang="ts">
import { ArrowRight, ArrowUpRight } from "@lucide/vue";
import SiteButton from "@/components/SiteButton.vue";
import SiteSection from "@/components/SiteSection.vue";
import type { PostSummary } from "@/types/post";

defineProps<{ posts: PostSummary[] }>();

const formatDate = (date?: string) => {
  if (!date) return "";
  const parsed = new Date(`${date}T00:00:00`);
  return Number.isNaN(parsed.getTime())
    ? date
    : new Intl.DateTimeFormat("en-US", { dateStyle: "medium" }).format(parsed);
};
</script>

<template>
  <SiteSection id="hatena-posts" eyebrow="Notes & Thoughts" title="Hatena Blog">
    <template #action>
      <SiteButton
        class="blog-home-link"
        external
        href="https://mimifuwacc.hatenablog.com/"
        variant="outline"
      >
        ブログを読む <ArrowRight aria-hidden="true" class="icon" />
      </SiteButton>
    </template>
    <div v-if="posts.length" class="hatena-post-list">
      <article class="hatena-featured">
        <a :href="posts[0].url" rel="noopener noreferrer" target="_blank">
          <div class="featured-meta">
            <time v-if="posts[0].date" :datetime="posts[0].date">
              {{ formatDate(posts[0].date) }}
            </time>
            <ArrowUpRight aria-hidden="true" class="icon" />
          </div>
          <h3>{{ posts[0].title }}</h3>
          <p v-if="posts[0].description">{{ posts[0].description }}</p>
        </a>
      </article>
      <ul v-if="posts.length > 1" class="hatena-archive-list">
        <li v-for="post in posts.slice(1)" :key="post.url" class="hatena-post-item">
          <a :href="post.url" rel="noopener noreferrer" target="_blank">
            <time v-if="post.date" :datetime="post.date">{{ formatDate(post.date) }}</time>
            <span class="hatena-post-title">{{ post.title }}</span>
            <ArrowUpRight aria-hidden="true" class="icon" />
          </a>
        </li>
      </ul>
    </div>
    <p v-else class="feed-empty">記事を読み込めませんでした</p>
  </SiteSection>
</template>

<style scoped>
.blog-home-link .icon {
  width: 1rem;
  height: 1rem;
}

.hatena-post-list {
  display: grid;
  grid-template-columns: minmax(15rem, 0.85fr) minmax(0, 1.15fr);
  gap: clamp(1.5rem, 4vw, 3.5rem);
  align-items: start;
}

.hatena-featured {
  min-height: 100%;
  border-top: 1px solid color-mix(in srgb, var(--soft-border) 40%, var(--background));
}

.hatena-featured > a {
  display: flex;
  min-height: 15rem;
  flex-direction: column;
  align-items: flex-start;
  padding: 1.25rem 0 0;
  color: inherit;
  text-decoration: none;
}

.featured-meta {
  display: flex;
  width: 100%;
  align-items: center;
  justify-content: space-between;
  gap: 0.75rem;
  color: var(--muted-foreground);
  font-family: var(--font-mono);
  font-size: 0.75rem;
}

.featured-meta .icon {
  flex: 0 0 auto;
  transition: color var(--ui-transition-duration) ease;
}

.hatena-featured h3 {
  display: -webkit-box;
  overflow: hidden;
  margin: 1rem 0 0.5rem;
  font-size: clamp(1.35rem, 2.5vw, 1.8rem);
  letter-spacing: -0.035em;
  line-height: 1.4;
  word-break: auto-phrase;
  text-wrap: pretty;
  -webkit-box-orient: vertical;
  -webkit-line-clamp: 2;
}

.hatena-featured p {
  display: -webkit-box;
  overflow: hidden;
  margin: 0;
  color: var(--muted-foreground);
  font-size: 0.9rem;
  line-height: 1.7;
  word-break: auto-phrase;
  -webkit-box-orient: vertical;
  -webkit-line-clamp: 3;
}

.hatena-featured a:hover h3 {
  text-decoration: underline;
  text-underline-offset: 0.2em;
}

.hatena-featured a:hover .featured-meta .icon,
.hatena-featured a:focus-visible .featured-meta .icon {
  color: var(--foreground);
}

.hatena-featured .icon {
  width: 1rem;
  height: 1rem;
}

.hatena-archive-list {
  margin: 0;
  padding: 0;
  border-top: 1px solid color-mix(in srgb, var(--soft-border) 40%, var(--background));
  list-style: none;
}

.hatena-post-item {
  border-bottom: 1px solid color-mix(in srgb, var(--soft-border) 40%, var(--background));
}

.hatena-post-item a {
  display: grid;
  grid-template-columns: 7.5rem minmax(0, 1fr) auto;
  align-items: center;
  gap: 1rem;
  min-height: 3.75rem;
  color: inherit;
  text-decoration: none;
}

.hatena-post-item time {
  color: var(--muted-foreground);
  font-family: var(--font-mono);
  font-size: 0.78rem;
}

.hatena-post-title {
  display: -webkit-box;
  overflow: hidden;
  font-weight: 600;
  line-height: 1.4;
  word-break: auto-phrase;
  -webkit-box-orient: vertical;
  -webkit-line-clamp: 2;
}

.hatena-post-item .icon {
  color: var(--muted-foreground);
  transition: color var(--ui-transition-duration) ease;
}

.hatena-post-item a:hover .icon {
  color: var(--foreground);
}

.hatena-post-item a:hover .hatena-post-title {
  text-decoration: underline;
  text-underline-offset: 0.2em;
}

.feed-empty {
  margin: 0;
  color: var(--muted-foreground);
}

@media (max-width: 40rem) {
  .hatena-post-list {
    grid-template-columns: minmax(0, 1fr);
    gap: 1.5rem;
  }

  .hatena-featured > a {
    min-height: 13rem;
  }

  .hatena-post-item a {
    grid-template-columns: 1fr auto;
    gap: 0.25rem 0.75rem;
    padding-block: 0.75rem;
  }

  .hatena-post-item time {
    grid-column: 1;
    grid-row: 1;
  }

  .hatena-post-title {
    grid-column: 1;
    grid-row: 2;
  }

  .hatena-post-item .icon {
    grid-column: 2;
    grid-row: 1 / span 2;
  }
}
</style>
