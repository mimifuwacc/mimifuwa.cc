import { defineHandler, defineHead } from "void";
import type { OnRepeatPageProps } from "../src/route-props";
import { siteContent } from "@/server-content";
import { createSiteHead } from "@/site-head";

export type Props = OnRepeatPageProps;

export const loader = defineHandler((): Props => ({ tracks: siteContent.tracks }));

export const head = defineHead((c) =>
  createSiteHead(c.req.url, {
    title: "On Repeat",
    description: "最近よく聴いている曲を紹介しています．",
    path: "/onrepeat/",
  }),
);
