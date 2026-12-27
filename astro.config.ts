import sitemap from "@astrojs/sitemap";
import starlight from "@astrojs/starlight";
import { defineConfig } from "astro/config";

export default defineConfig({
  integrations: [
    // Starlight adds its own sitemap unless one is set. This one leaves out the unlinked AbuseIPDB page.
    sitemap({ filter: (page) => new URL(page).pathname !== "/abuseipdb/" }),
    starlight({
      components: {
        Footer: "./src/components/Footer.astro",
        Header: "./src/components/Header.astro",
      },
      customCss: ["./src/styles/custom.css"],
      description:
        "Eric Nemchik is a solution architect, developer, and DevOps engineer who likes automating everything.",
      favicon: "/favicon.ico",
      head: [
        { attrs: { content: "Eric Nemchik", name: "author" }, tag: "meta" },
        { attrs: { content: "website", property: "og:type" }, tag: "meta" },
        {
          attrs: {
            content: "https://nemchik.com/og.png",
            property: "og:image",
          },
          tag: "meta",
        },
        {
          attrs: {
            content: "Eric Nemchik, nemchik.com",
            property: "og:image:alt",
          },
          tag: "meta",
        },
        {
          attrs: {
            href: "/favicon-16x16.png",
            rel: "icon",
            sizes: "16x16",
            type: "image/png",
          },
          tag: "link",
        },
        {
          attrs: {
            href: "/favicon-32x32.png",
            rel: "icon",
            sizes: "32x32",
            type: "image/png",
          },
          tag: "link",
        },
        {
          attrs: {
            href: "/android-chrome-192x192.png",
            rel: "icon",
            sizes: "192x192",
            type: "image/png",
          },
          tag: "link",
        },
        {
          attrs: { href: "/apple-touch-icon.png", rel: "apple-touch-icon" },
          tag: "link",
        },
      ],
      pagefind: false,
      // The previous and next links would point the Homepage at the AbuseIPDB page.
      pagination: false,
      // Alphabetical by label.
      social: [
        {
          href: "https://bsky.app/profile/nemchik.com",
          icon: "blueSky",
          label: "Bluesky",
        },
        { href: "mailto:eric@nemchik.com", icon: "email", label: "Email" },
        {
          href: "https://facebook.com/nemchik",
          icon: "facebook",
          label: "Facebook",
        },
        { href: "https://github.com/nemchik", icon: "github", label: "GitHub" },
        { href: "https://gitlab.com/nemchik", icon: "gitlab", label: "GitLab" },
        {
          href: "https://linkedin.com/in/nemchik",
          icon: "linkedin",
          label: "LinkedIn",
        },
        {
          href: "https://mastodon.linuxserver.io/@ixnyne",
          icon: "mastodon",
          label: "Mastodon",
        },
        { href: "https://x.com/NemchikEric", icon: "x.com", label: "X" },
      ],
      title: "Eric Nemchik",
    }),
  ],
  site: "https://nemchik.com",
});
