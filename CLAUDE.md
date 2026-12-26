# Club Benares website

Static site in `public/`, plus one Cloudflare Worker (`src/worker.js`, config in `wrangler.jsonc`). No build step. Live at https://thebenaresclub.com.

## How I like to work
- Always push to `main`: that is what deploys. No pull request unless I ask. Cloud sessions start on a `claude/...` branch, where `git push origin main` sends nothing: use `git push origin HEAD:main`, then check that `origin/main` moved. Stage files by name, not `git add -A`: `wrangler dev` leaves a `.wrangler/` folder that git doesn't ignore.
- Answer in the language I write in.
- "Volvamos a como estaba" means restore the previous version.
- Never invent people, links, prices, dates or addresses. If a link is missing, show the button switched off ("brevemente") and ask me.
- Site copy is short and direct. Don't repeat "desde 2023" outside the home headline.
- Look: dark, minimal, black-and-white photos that turn to colour on hover where a page already does that.

## Rules by page
- **Text, on every main page:** Portuguese is the source. A new or edited sentence needs its `[pt, en, es]` row in `public/i18n-dict.js` to match; names go in the `keep` list.
- **Text on the home page** is in `data-lang` spans, and in the `POSTS` object for the proposal, crowdfunding and feedback windows. Edit all three languages there.
- **Checking translations:** `i18n.missing()` in the console lists missing rows, but it ignores `data-lang` text and windows not opened yet, so also look at the page in EN and ES. CSS that sets `display` on `[data-lang]` spans shows all three languages at once.
- **Photos:** resize them, turn them upright and strip the metadata (location) before adding. Cloudflare's limit is 25 MiB per file. Browsers keep `/media/` files for a day (`public/_headers`), so a replaced photo needs a new name to show at once. File names: plain letters, digits and hyphens. A `&` made the header logo fail on every page.
- **Windows that open over a page** use `public/modal.js` (Back button, focus, scroll). Read its header before adding one.
- **Tab titles:** `Page | Club Benares`, with a bar, not a dash. The home page is just `Club Benares`. `/charlie/` is Charlie's own portfolio and has its own titles.
- **Menu and header:** `createHeader()` in `public/shared.js`.
- **Home** (`public/index.html`): the first box has no buttons. Clicking it opens the history window, which holds them. The Join the Club links are in `JOIN_LINKS`.
- **Eventos:** events made in `/conta/admin/` and ticked to show, plus the `events` list in `public/eventos/index.html`. An action with `url: null` shows as "brevemente". Nothing expires by itself: remove past events by hand and add them to the "Eventos anteriores" strip, which holds the latest six.
- **Home photos:** the boxes use `/media/home/<name>-700.webp` and a 1200 or 1600 version, made from the `.jpg`, which the windows use. A new photo needs all three.
- **Fototeca:** `sem` in the list leaves a photo out without renumbering. Keep the list in date order, newest at the end. The page shows newest first, and the number is the event's place in time. The grid lays itself out; the steps are in the comment above the list. Only Club Benares events: Cinecore (5 Mar 2026) was not ours.
- **Team** (`/team/`): people are in `public/team/team-data.js`, with instructions at the top. The grid shows names only, no roles. Order: Charlie, Valdir, then by first project worked on, then alphabetical. A person with no photo keeps an empty frame. New portraits must match Charlie's black and white and head size: see `photo` at the top of that file, and `pages.md` for the recipe.
- **Cinemateca:** films and their technical sheets (`tecnica`) are in the `films` list in `public/cinemateca/index.html`.
- **Cart** (`public/cinemateca/cart.js`): films with a price can go in it, but there is no pay button until I say so. House films can also be added in `/conta/admin/`: they stay hidden until an admin presses "Aprovar", or "Deixar fora", which stops them waiting. If the title is already in the `films` list, only the price is taken. Without a price a film says "Em breve". Admins see anonymous totals per film: opened, watched, added to a cart. No names, no cookies.
- **Contactos:** the newsletter box says only "Newsletter!", with a small "Privacidade" link. The form posts to `/api/subscribe` in the Worker. Everyone confirms by email before joining (Mailchimp `pending`), with limits against scripts: keep both. Keep `/api/*` in `run_worker_first`, or the 404 page answers instead and the sign-up stops.
- **Privacidade** (`/privacidade/`, linked from the footer, the login and the newsletter): it must stay true. When the site keeps something new or sends it to another company, change the page and its date.
- **/posts/** (hidden team tool for Instagram posts): only admins logged in at `/conta/` can open it (`isAdmin` in `src/club.js`), so test with `npx wrangler dev`. The admin page links to it and to `/surprise`. Keep it simple: few choices in view, the rest folded under "Mais opções". Photos stay in the browser; never add an upload or tracking. Three tabs:
  - "Anúncio" (`announce.js`, opens first): event preset, phrase, date, place. Presets use original logo files in `public/posts/presets/`: never a logo cut from a photo, redrawn or rebuilt. If there is no original, ask; adding one is explained at the top of the file.
  - "Fotos da noite" (`posts.js`): three posts, normally one cover split across them, black and white, thin black strips, one logo for the three images.
  - "Já publicados" (`history.js`, files in `history/`): only store what is already public on Instagram.
- **Card, ticket and event nights** (`src/pass.js`, read its header first): the card is the person and is always there; the ticket is for one event, looks like a real paper ticket and carries the QR code. `/conta/cartao/` shows the card and, under it, the tickets, as soon as they are taken; only the QR code waits for an admin to open the event (`#eventos` in `/conta/admin/`). Free event: a ticket for everyone. Paid event: for subscribers and whoever bought one. A subscription that ends before the event still gets the ticket, with a friendly note to renew; not renewed, it doesn't open the door. An event ticked "Mostrar na página Eventos" joins the list in `/eventos/` by itself and people take tickets at `/conta/bilhete/`. Prices: subscription 4.50 € a month (`MONTH` in `src/pass.js`), no yearly option; paid event 7.50 €, always more than a month's subscription. The ticket page offers the subscription, switched off ("brevemente"). There is no payment yet: "buying" is pretend and works only on events ticked as test, never on a real one. Drinks and extra tickets are only for the metallic card, normally one drink; the black card gets nothing free but the entry. About 30 people come to an event. Organisers read tickets at `/conta/porta/`: admins, and people marked "Pode ler bilhetes". The server counts every use, so nothing is given twice; never move that check to the page. A change that would take tickets away asks the admin first (`tickets_lost`). Every entry is kept as attendance, for future perks: people see theirs in `/conta/` ("Eventos a que fui"), admins see it per event ("Quem foi") and per person. QR libraries: `public/conta/vendor/`.
- **Profile** (`/conta/`): the same page for everyone: card, subscription, my tickets, next events, films, past events, details. Admin tools are only in the amber box at the top, which also has "Ver a página como" (member or subscriber): the server answers `me?como=` as that person would get it, and nothing can be done from that view. A new section must work in it too.
- **People** (`#pessoas` in `/conta/admin/`): every account, with search, role, joining date and films they can watch. The links at the top of that page jump to its sections.
- **Admin colour:** amber (`--adm` in `conta.css`) means "only admins see this". Use it for nothing else. A film's details are edited in the shared sheet, `public/conta/sheet.js`.
- **Saving in admin:** films, people and events send `was` (what the page was showing); the server refuses with `changed` if another admin got there first. Do the same in any new form.
- **Conta** (`/conta/`, `/conta/admin/`, `src/club.js`): accounts by email code or optional password (`src/password.js`; the first login is always by code, and the code always works), private films from R2, admin uploads. Read the header of `src/club.js` first. Directors (role given in admin) upload at `/conta/realizador/`, set prices and see the split; an admin approves, and the film appears in `/cinemateca/` after the house's films. The director gets half of what the viewer pays; the club keeps the rest and pays Stripe fees and VAT from it (`CUT` in `src/club.js`). The pages say "metade", no other percentages. Lowest price: 5 €. Director text is never put in a page as HTML. The player is `public/conta/player.js`. It stays closed ("Brevemente") while `CLUB_OPEN` in `wrangler.jsonc` isn't `yes`. Its button (Entrar / Conta) is in the header. The membership card (`card.js`, `card.css`) is matte black for everyone and metallic only for subscribers who pay, whom an admin marks in `#pessoas` (no payment on the site yet). Everyone gets a random number, 1001–9998. Nothing can be bought until I say so. Never write an admin's email in the repo.
- **/surprise** (admins only, like `/posts/`): read `tools/surprise/CLAUDE.md` first.

## Don't bring back
- An X on the menu button. It stays a burger.
- Mailchimp's embed form.
- The football lineup on the team page, or a contact block under its grid.
- Paid membership in Join the Club.
- .KO and Mercado as menu entries or home boxes, until they are ready. Their pages still work by URL, and "Festival .KO 2027" in the history window stays.
- GitHub Pages or a `CNAME` file. Hosting is Cloudflare.

## Secrets and safety
- This repository is public, notes included. Never write a key, private link or personal detail in any file. Links I give you to publish are fine.
- `MAILCHIMP_API_KEY` is a Cloudflare secret. The list ID and server in `wrangler.jsonc` are not secret and must stay there, or a deploy wipes them.
- Everything in `public/` is on the web. Notes and docs stay outside it.
- Remove personal tracking such as `member_id` from links before publishing them.

## Unfinished
- "Feb 31" (1 Mar 2027, 18:00 free and 21:00 paid) are test events. They delete themselves on 27 Dec 2026 at 19:40 (`endTests` in `src/pass.js`): after that, remove that function and this line.
- Eventos has no real upcoming event: with an empty list it shows "Cooking in progress". Ask for the next date.
- Questions I postponed on 22 Dec 2026, ask me again: "Antoine" (Inexistente poster) or "Antonie" (site); whether Carlos Calderon (El Artista, site) is Charlie, as the poster says; whether "11+ eventos" is right (the site shows 10); who is legally responsible for the club, for `/privacidade/`, and a check of that page by someone qualified; whether the `/surprise` download link still works; a synopsis for Firefly; the year on the Firefly and Jay Gupta posters; El Profesor's year and genre.
- Accounts (phase 1) are open. Directors can submit films (phase 3, no payment yet). Submitting is free. Later: Stripe rent/buy, paying directors, merch. A rental gives 30 days to start and 48 hours to finish once started. With the payments, admins get a sales list (film, buyer, price, time) and an email per sale. Still needed: a Stripe account, legal texts.
- "Surprise!" (Rita's film, Cinemateca) has no year, synopsis, cast, poster or price. A film without an image shows its title instead and stays out of the slideshow.
- No film has a trailer (`trailerUrl` is null, and the film window has no trailer button). When one arrives, add the button and count it like `play` in `src/club.js`.
- Charlie's portfolio has no videos yet ("Em breve"), and three films have no role listed.
- `JOIN_LINKS`: the WhatsApp link is missing. YouTube: the old site had `youtube.com/@TheBenaresClub`; ask whether it is still right before adding it.
- I will send the original logos: MashUp, Cossoul, Cine Latino, Night Lounge, Battle Royale. The last two presets still use cuts from images: replace them when the files arrive.
- Team: 12 of the 17 people have no photo or page. Valdir, Sara, Leonor and João have both. Sara, Leonor and João have no bio ("Biografia em breve."), and Sara has no Instagram link.
- The menu and home box say "The Band"; the page itself says "The Team". Ask which one to keep.
- Old test pages are still public (`OLD*.html`, `sample*.html`, `vista*.html`, `comunidad2.html` and others).
- A second Worker, `thebenaresclub`, still builds on every push. The live one is `benares-worker`.

## Keeping this file short
When something changes, edit the rule here in a line or two and put the story in `notes/history/`. Search those files, don't read them whole:
- `pages.md`: home, menu, Join the Club, Eventos, team, Fototeca, Contactos, Cinemateca, and the versions that were dropped
- `i18n.md`: how the translation was built and its traps
- `deploy.md`: Cloudflare, domain, GitHub Pages, Mailchimp, link previews, tab titles, push problems
- `surprise.md`: the full old notes for `/surprise`
