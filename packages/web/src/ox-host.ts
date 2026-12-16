import { renderHead } from "@ox-content/vite-plugin";
import type { OxContentCustomHostRenderContext } from "@ox-content/vite-plugin/custom-host";
import { createSSRApp, h, type Component } from "vue";
import { renderToString } from "vue/server-renderer";
import LinksPage from "@/pages/LinksPage.vue";
import HomePage from "@/pages/HomePage.vue";
import OnRepeatPage from "@/pages/OnRepeatPage.vue";
import PostArticlePage from "@/pages/PostArticlePage.vue";
import PostListPage from "@/pages/PostListPage.vue";
import WorkDetailPage from "@/pages/WorkDetailPage.vue";
import WorksPage from "@/pages/WorksPage.vue";
import SiteLayout from "@/components/SiteLayout.vue";
import { fixtures, siteContent, collections } from "@/server-content";
import { rewriteContentAssetUrls } from "@/content-data";
import { getHatenaPosts } from "@/hatena-feed";

type PageHead = Parameters<typeof renderHead>[0];
const themeBootstrap = `<script>(()=>{let saved;try{saved=localStorage.getItem("theme")}catch{}const dark=saved==="dark"||(!saved&&matchMedia("(prefers-color-scheme: dark)").matches);const root=document.documentElement;root.dataset.theme=dark?"dark":"light";root.style.backgroundColor=dark?"#000000":"#ffffff";root.style.color=dark?"#ffffff":"#000000";root.style.colorScheme=dark?"dark":"light";document.querySelector('meta[name="theme-color"]')?.setAttribute("content",dark?"#000000":"#ffffff")})();</script>`;

const components = {
  home: HomePage,
  posts: PostListPage,
  post: PostArticlePage,
  links: LinksPage,
  works: WorksPage,
  work: WorkDetailPage,
  onrepeat: OnRepeatPage,
};
const componentModules = new Map<Component, string>([
  [HomePage, "/src/pages/HomePage.vue"],
  [PostListPage, "/src/pages/PostListPage.vue"],
  [PostArticlePage, "/src/pages/PostArticlePage.vue"],
  [LinksPage, "/src/pages/LinksPage.vue"],
  [WorksPage, "/src/pages/WorksPage.vue"],
  [WorkDetailPage, "/src/pages/WorkDetailPage.vue"],
  [OnRepeatPage, "/src/pages/OnRepeatPage.vue"],
]);

type HostContext = OxContentCustomHostRenderContext;

async function renderDocument(
  context: HostContext,
  component: Component,
  props: Record<string, unknown>,
  path: string,
  head: PageHead,
) {
  const app = createSSRApp({
    render: () => h(SiteLayout, { currentPath: path }, { default: () => h(component, props) }),
  });
  const body = await renderToString(app);
  const payload = JSON.stringify({ component: componentName(component), props, path }).replace(
    /</g,
    "\\u003c",
  );
  const styles = context.assets.ssrStylesheets({
    modules: ["/src/components/SiteLayout.vue", componentModules.get(component)!],
  });
  const assets = context.assets.document({
    head: `<meta charset="UTF-8"><meta name="viewport" content="width=device-width, initial-scale=1.0">${renderHead(head).html}`,
    manifest: context.assets.clientManifest,
    links: [
      { rel: "icon", href: "/favicon.svg", type: "image/svg+xml" },
      ...(path === "/"
        ? [
            {
              rel: "alternate",
              href: "https://mimifuwacc.hatenablog.com/rss",
              type: "application/rss+xml",
              title: "ハーフダチョウの会 RSS",
            },
          ]
        : []),
      {
        rel: "preload",
        href: "/fonts/noto-sans-mono-latin-wght-normal.woff2",
        as: "font",
        type: "font/woff2",
        crossorigin: "anonymous",
      },
      ...["111", "118", "119"].map((subset) => ({
        rel: "preload",
        href: `/fonts/noto-sans-jp-${subset}-wght-normal.woff2`,
        as: "font",
        type: "font/woff2",
        crossorigin: "anonymous" as const,
      })),
    ],
    sharedStyles: [],
    pageStyles: styles.stylesheets,
    clientEntries: [import.meta.env.DEV ? "/src/entry-client.ts" : "index.html"],
  });
  return {
    html: `<!doctype html><html lang="ja"><head>${assets.headHtml}${themeBootstrap}</head><body><div id="app">${body}</div><script id="__SITE_PROPS__" type="application/json">${payload}</script></body></html>`,
    dependencies: styles.dependencies,
  };
}

function componentName(component: Component) {
  return Object.entries(components).find(([, value]) => value === component)?.[0] ?? "home";
}

const siteHead = (url: string, title: string, description: string, path: string): PageHead => {
  const origin = url || (import.meta.env.DEV ? "http://localhost:5173" : "");
  const absoluteUrl = (value: string) => (origin ? new URL(value, origin).href : value);
  return {
    site: { name: "mimifuwa.cc", ...(origin ? { url: origin } : {}) },
    title,
    description,
    canonical: absoluteUrl(path),
    ogImage: absoluteUrl("/og/default.png"),
    ogType: "website",
    twitterCard: "summary_large_image",
    social: true,
    metas: [
      { property: "og:title", content: shareTitle(title) },
      { name: "twitter:title", content: shareTitle(title) },
      { name: "theme-color", content: "#ffffff" },
    ],
  };
};

const shareTitle = (title: string) =>
  title === "mimifuwa.cc" ? "mimifuwacc" : `${title} - mimifuwacc`;

function articleHead(url: string, title: string, description: string, path: string) {
  const origin =
    __SITE_ORIGIN__ || (import.meta.env.DEV ? new URL(url || "http://localhost:5173").origin : "");
  const pageUrl = origin ? new URL(path, origin).href : path;
  const imagePath =
    __DEPLOY_ENV__ === "preview" ? "/og/default.png" : `/og${path.replace(/\/$/, "")}.png`;
  const image = origin ? new URL(imagePath, origin).href : imagePath;
  return {
    site: { name: "mimifuwa.cc", ...(origin ? { url: origin } : {}) },
    title,
    description,
    canonical: pageUrl,
    ogImage: image,
    ogType: "article",
    twitterCard: "summary_large_image",
    social: true,
    metas: [
      { property: "og:title", content: shareTitle(title) },
      { name: "twitter:title", content: shareTitle(title) },
      { name: "theme-color", content: "#ffffff" },
      { property: "og:image:width", content: "1200" },
      { property: "og:image:height", content: "630" },
      { property: "og:image:type", content: "image/png" },
    ],
  };
}

function route(
  path: string,
  component: Component,
  props: Record<string, unknown>,
  head: PageHead,
  inputPath?: string,
) {
  return {
    path,
    inputPath,
    async render(context: HostContext) {
      const pageProps =
        component === HomePage ? { ...props, hatenaPosts: await getHatenaPosts() } : props;
      return renderDocument(context, component, pageProps, path, head);
    },
  };
}

const routes: Array<{
  path: string;
  inputPath?: string;
  render(context: HostContext): Promise<{ html: string; dependencies?: string[] }>;
}> = [
  route(
    "/",
    HomePage,
    {
      posts: fixtures.posts.slice(0, 6),
      works: fixtures.works.slice(0, 6),
      about: siteContent.about,
    },
    siteHead(__SITE_ORIGIN__, "mimifuwa.cc", "Web App Developer / ヰ組", "/"),
  ),
  route(
    "/posts/",
    PostListPage,
    { posts: fixtures.posts, hasError: false },
    siteHead(__SITE_ORIGIN__, "Posts", "Notes & Thoughts", "/posts/"),
    collections.posts.find((item) => item.path === "/posts")?.path,
  ),
  route(
    "/works/",
    WorksPage,
    { works: fixtures.works, hasError: false },
    siteHead(__SITE_ORIGIN__, "Works", "Things I’ve made", "/works/"),
    collections.works.find((item) => item.path === "/works")?.path,
  ),
  route(
    "/links/",
    LinksPage,
    { links: siteContent.links },
    siteHead(__SITE_ORIGIN__, "Links", "Websites by friends and collaborators", "/links/"),
  ),
  route(
    "/onrepeat/",
    OnRepeatPage,
    { tracks: siteContent.tracks },
    siteHead(__SITE_ORIGIN__, "On Repeat", "最近よく聴いている曲を紹介しています．", "/onrepeat/"),
  ),
];

for (const article of fixtures.postContent) {
  const entry = collections.posts.find(
    (item) => `${item.path.replace(/\/$/, "")}/` === article.url,
  );
  const path = article.url;
  routes.push({
    path,
    inputPath: entry?.path,
    async render(context: HostContext) {
      const value = { ...article, html: rewriteContentAssetUrls(article.html) };
      return renderDocument(
        context,
        PostArticlePage,
        { article: value, hasError: false },
        path,
        articleHead(
          __SITE_ORIGIN__,
          article.title,
          article.description ?? "mimifuwa.cc の記事",
          path,
        ),
      );
    },
  });
}

for (const work of fixtures.workContent) {
  const entry = collections.works.find((item) => `${item.path.replace(/\/$/, "")}/` === work.url);
  const path = work.url;
  routes.push({
    path,
    inputPath: entry?.path,
    async render(context: HostContext) {
      const value = { ...work, html: rewriteContentAssetUrls(work.html ?? "") };
      return renderDocument(
        context,
        WorkDetailPage,
        { work: value, hasError: false },
        path,
        articleHead(__SITE_ORIGIN__, work.title, work.description ?? "mimifuwa.cc の制作物", path),
      );
    },
  });
}

export default {
  routes,
  notFound: () =>
    import.meta.env.DEV ? undefined : { text: "Not Found", status: 404, contentType: "text/plain" },
};
