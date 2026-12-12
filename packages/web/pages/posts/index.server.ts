import { defineHandler, defineHead } from "void";
import type { PostsPageProps } from "../../src/route-props";
import { fixtures } from "@/server-content";
import { createSiteHead } from "@/site-head";

export type Props = PostsPageProps;

export const loader = defineHandler((): Props => ({ posts: fixtures.posts, hasError: false }));

export const head = defineHead((c) =>
  createSiteHead(c.req.url, {
    title: "Posts",
    description: "Notes & Thoughts",
    path: "/posts/",
  }),
);
