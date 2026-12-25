# History: hosting, domain, newsletter, link previews

Written on 2026-12-22 from the git log and the chats where the work was done.

- The Worker config dates from 2026-04-29 (`6e760ec`), next to a GitHub Pages site that was live until 2026-10-04. In October 2026 the domain moved to Cloudflare. Going back to GitHub Pages was considered and rejected, and Pages is now off.
- 2026-10-04: the old `CNAME` file was deleted (`807659e`), created again (`568bcea`) and deleted (`5b66562`).
- 2026-10-04 `af6b1e0`: the Worker was renamed `benares-worker` to match the dashboard. A second one, `thebenaresclub`, was still building on every push on 2026-11-22.
- 2026-10-04 `defdb31`, `e3451b3`: `MAILCHIMP_LIST_ID` and `MAILCHIMP_SERVER` went into `wrangler.jsonc`, because plain variables set only in the dashboard are wiped by the next deploy.
- 2026-10-04 `1bbe79a`, reverted in `eb86868`: Mailchimp's embed form was tried on Contactos and taken out by request, on a day when the site seemed to disappear.
- 2026-10-26 `1a92cfa`: description and Open Graph tags on every main page. `og:image` needs a full `https://thebenaresclub.com/...` address.
- 2026-10-05 `04e37ec`, `4390dff`: favicon, and tab titles with a bar instead of a dash.
- November 2026: a push to `main` from a cloud session said "Everything up-to-date" and sent nothing, because the work was on the session's `claude/...` branch.
- `notes/` and `CLAUDE.md` are outside `public/`, the only folder `wrangler.jsonc` uploads, so the website does not serve them. The GitHub repository is public, so anyone can read them there.

## Two checks with the same name (25 Dec 2026)
- Pushing a commit to `main` and to the `claude/...` branch starts two `Workers Builds: benares-worker` checks. The one with a "Preview URL" in its summary is the branch, not the live site. Trust the live files, not the first green check.
- That day the live build of `7749c23` hung for over 14 minutes at "in progress" while the preview finished in 30 seconds. A new push to `main` was used to start another build.

## No "&" in file names (25 Dec 2026)
- `/media/A00_Logo_&_title_-_light.png` broke in the header of every page: Cloudflare redirects `&` to `%26`, and its cache can answer the second address with the same redirect, so browsers stop with "too many redirects". The header now uses a copy with a plain name, `logo-title-light.png`. The old file stays for links outside the site.
