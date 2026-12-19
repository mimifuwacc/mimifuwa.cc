<script setup lang="ts">
import SiteLink from "@/components/SiteLink.vue";
import { IconGithub, IconTwitter } from "@iconify-prerendered/vue-fa-brands";

const year = new Date().getFullYear();
</script>

<template>
  <footer class="site-footer">
    <div class="container-wide footer-inner">
      <div class="footer-identity">
        <SiteLink class="footer-brand" href="/">mimifuwa.cc</SiteLink>
        <p class="copyright">© {{ year }} mimifuwacc</p>
      </div>
      <div class="footer-links">
        <nav aria-label="Footer navigation" class="footer-nav">
          <SiteLink href="/">Top</SiteLink>
          <SiteLink href="/posts/">Posts</SiteLink>
          <SiteLink href="/works/">Works</SiteLink>
          <SiteLink href="/onrepeat/">On Repeat</SiteLink>
          <SiteLink href="/links/">Links</SiteLink>
          <a href="/feed.xml">RSS</a>
        </nav>
        <nav aria-label="Social links" class="social-links">
          <a
            aria-label="GitHub"
            href="https://github.com/mimifuwacc"
            rel="me noopener"
            target="_blank"
          ><IconGithub aria-hidden="true" /></a>
          <a
            aria-label="Twitter"
            href="https://twitter.com/mimifuwacc"
            rel="me noopener"
            target="_blank"
          ><IconTwitter aria-hidden="true" /></a>
        </nav>
      </div>
    </div>
  </footer>
</template>
