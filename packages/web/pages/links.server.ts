import { defineHandler, defineHead } from "void";
import type { LinksPageProps } from "../src/route-props";
import { siteContent } from "@/server-content";
import { createSiteHead } from "@/site-head";

export type Props = LinksPageProps;

export const loader = defineHandler((): Props => ({ links: siteContent.links }));

export const head = defineHead((c) =>
  createSiteHead(c.req.url, {
    title: "Links",
    description: "Websites by friends and collaborators",
    path: "/links/",
  }),
);
