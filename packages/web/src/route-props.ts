import type { PostArticle, PostSummary } from "./types/post";
import type { SiteContent } from "./types/site-content";
import type { WorkItem } from "./types/work";

export type HomePageProps = {
  about: SiteContent["about"];
  posts: PostSummary[];
  works: WorkItem[];
};

export type LinksPageProps = { links: SiteContent["links"] };
export type OnRepeatPageProps = { tracks: SiteContent["tracks"] };
export type PostsPageProps = { posts: PostSummary[]; hasError: boolean };
export type WorksPageProps = { works: WorkItem[]; hasError: boolean };
export type PostArticlePageProps = { article: PostArticle | null; hasError: boolean };
export type WorkDetailPageProps = { work: WorkItem | null; hasError: boolean };
