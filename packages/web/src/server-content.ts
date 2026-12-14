import { getCollection } from "virtual:ox-content/collections";
import localSiteContent from "@content-data/site-content.json";
import { articlePagesFromCollections, createContentData } from "./content-data";
import type { SiteContent } from "@/types/site-content";

export const collections = {
  posts: getCollection("posts"),
  works: getCollection("works"),
};
export const fixtures = createContentData(articlePagesFromCollections(collections));
export const siteContent = localSiteContent satisfies SiteContent;
