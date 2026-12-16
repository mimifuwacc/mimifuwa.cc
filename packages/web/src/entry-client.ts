import { createSSRApp, h, type Component } from "vue";
import SiteLayout from "@/components/SiteLayout.vue";
import HomePage from "@/pages/HomePage.vue";
import LinksPage from "@/pages/LinksPage.vue";
import OnRepeatPage from "@/pages/OnRepeatPage.vue";
import PostArticlePage from "@/pages/PostArticlePage.vue";
import PostListPage from "@/pages/PostListPage.vue";
import WorkDetailPage from "@/pages/WorkDetailPage.vue";
import WorksPage from "@/pages/WorksPage.vue";

const pages = {
  home: HomePage,
  posts: PostListPage,
  post: PostArticlePage,
  links: LinksPage,
  works: WorksPage,
  work: WorkDetailPage,
  onrepeat: OnRepeatPage,
} as const;

const root = document.querySelector<HTMLDivElement>("#app");
const state = document.querySelector<HTMLScriptElement>("#__SITE_PROPS__");
if (root && state) {
  const payload = JSON.parse(state.textContent ?? "{}") as {
    component: keyof typeof pages;
    props: Record<string, unknown>;
    path: string;
  };
  const Page = pages[payload.component] as unknown as Component;
  createSSRApp({
    render: () =>
      h(SiteLayout, { currentPath: payload.path }, { default: () => h(Page, payload.props) }),
  }).mount(root);
}
