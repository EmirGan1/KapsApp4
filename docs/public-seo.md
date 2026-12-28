# KapsApp Online public search visibility

Public canonical URLs: https://kapsapp.online/ and https://kapsapp.online/hakkinda. All other app pages require an account, so the SPA sends noindex for their URLs. Robots.txt is not an authorization mechanism.

After production deployment:
- Confirm both URLs return 200 and the introduction is visible with JavaScript disabled.
- Confirm /hakkinda/ and /hakkinda.html redirect to /hakkinda; account routes have X-Robots-Tag: noindex, nofollow.
- Submit https://kapsapp.online/sitemap.xml in Google Search Console and Bing Webmaster Tools. Verify domain ownership first; inspect both URLs and request indexing where available.
- IndexNow is optional: configure a verified key file at the public site root before submitting new or changed canonical URLs.
- Update sitemap lastmod only when the corresponding page content meaningfully changes. Do not list account-only routes.
- The package version is a placeholder (0.0.0); do not claim a public softwareVersion until a release version is confirmed.
- Add sameAs/social links only for confirmed official accounts. Do not identify unrelated similarly named accounts as official.
