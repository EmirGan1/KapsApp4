# KapsApp Online public search visibility

Public canonical pages include /, /hakkinda and the fixed guest introductions in src/guestPages.json. Only the public introductions are discoverable. Never render user content into these HTML files.

After production deployment:
- Confirm all sitemap URLs return 200 and the introduction is visible with JavaScript disabled.
- Confirm /hakkinda/ and /hakkinda.html redirect to /hakkinda; private account routes have X-Robots-Tag: noindex, nofollow.
- Submit https://kapsapp.online/sitemap.xml in Google Search Console and Bing Webmaster Tools. Verify domain ownership first; inspect all sitemap URLs and request indexing where available.
- IndexNow is optional: configure a verified key file at the public site root before submitting new or changed canonical URLs.
- Update sitemap lastmod only when the corresponding page content meaningfully changes. Do not list account-only routes.
- The package version is a placeholder (0.0.0); do not claim a public softwareVersion until a release version is confirmed.
- Add sameAs/social links only for confirmed official accounts. Do not identify unrelated similarly named accounts as official.
