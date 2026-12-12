import { defineHandler, defineHead } from "void";
import { fixtures, siteContent } from "@/server-content";
import type { HomePageProps } from "../src/route-props";
import { createSiteHead } from "@/site-head";

export type Props = HomePageProps;

export const loader = defineHandler((): Props => {
  return {
    posts: fixtures.posts.slice(0, 6),
    works: fixtures.works.slice(0, 6),
    about: siteContent.about,
  };
});

export const head = defineHead((c) =>
  createSiteHead(c.req.url, {
    title: "mimifuwa.cc",
    description: "Web App Developer / ヰ組",
    path: "/",
  }),
);
