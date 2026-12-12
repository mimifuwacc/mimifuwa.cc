import { defineHandler, defineHead } from "void";
import type { WorksPageProps } from "../../src/route-props";
import { fixtures } from "@/server-content";
import { createSiteHead } from "@/site-head";

export type Props = WorksPageProps;

export const loader = defineHandler((): Props => ({ works: fixtures.works, hasError: false }));

export const head = defineHead((c) =>
  createSiteHead(c.req.url, {
    title: "Works",
    description: "Things I’ve made",
    path: "/works/",
  }),
);
