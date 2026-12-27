import starlight from "@astrojs/starlight";
import { defineConfig } from "astro/config";

export default defineConfig({
  integrations: [
    starlight({
      description: "I'm a techie who loves to code.",
      pagefind: false,
      title: "Eric Nemchik",
    }),
  ],
  site: "https://nemchik.com",
});
