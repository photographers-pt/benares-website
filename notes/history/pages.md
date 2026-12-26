# History: pages

Written on 2026-12-22 from the git log and the chats where the work was done. Newest first within each page. Hashes are commits on `main`.

## Home
- 2026-10-26 `359915e`: headline changed from "Em Lisboa, desde 2023" to "Em Portugal, desde 2023".
- 2026-10-26 `25d7996`: The Band box uses `media/banners/the-band.jpg`, a copy of `Imagenes/01 Banners/48H - 19.07.26 - 33.jpg` with the white scan frame cropped.
- 2026-10-26 `5ca77af`: the history window became one narrow column with the two buttons pinned at the bottom. It had been two uneven columns of justified text, which was hard to read.
- 2026-10-26 `c48cb00`: the buttons left the first box and moved into the history window, all in one transparent style. The "A nossa história" button was dropped because the whole box opens the window.
- 2026-10-26 `ccdc39e`: repositioning. The site did not make clear that the club is a community, runs events, makes its own shorts and is open to co-production. The first box got a one-line pitch, the boxes were reordered so those four ideas are in the first screen, and Open Call became "Vamos produzir juntos" with the same proposal form.
- The version before that repositioning is commit `f7d9700`. It was promised as the restore point.

## Menu and names
- 2026-11-22 `13fb602`: the page title went back to "The Team". The menu and the home box were left as "The Band".
- 2026-11-04 `66296f9`: page heading "The Band" in title case. The menu entry stays in capitals through CSS, by request, so it stands out.
- 2026-10-26 `ab032e9`: "The team" renamed "The band". The address stayed `/team/` so links keep working.
- 2026-10-26 `ccdc39e`: .KO and Mercado left the menu and the home page. .KO only says "Coming Soon", and the shop sits behind a "Loja em preparação" cover (class `preview`). Too many "coming soon" signs made the club look unfinished.
- 2026-10-05 `ab8fc55`: the menu button used to turn into an X. It now stays a burger and grows slightly on each tap.

## Join the Club
- 2026-10-26 `50d584b`: shorter intro, without "Desde 2023 reunimos…", which was tiring to read again.
- 2026-10-26 `5ca77af`: the paid membership idea (perks list and application form) was dropped. Joining now means following the channels: WhatsApp, Instagram, YouTube.
- `comunidad2.html` lists social accounts, but it is an old mock-up with placeholder content. Don't take links from it.

## Eventos
- 2026-12-22: the 10 Dec 2026 event moved from upcoming to "Eventos anteriores". Night Lounge #3 left the strip to keep it at six, and then MashUp #1 when Night Lounge #4 came in.
- 2026-11-09 `fa2f7cc`: the 10 Dec 2026 event was renamed from "Night Lounge #4" to "Short Film Nights at Cossoul" to match Eventbrite.
- 2026-11-09 `69fd4fb`: real Meetup, Eventbrite and submission links. The shared Meetup link carried a personal `member_id`, which was removed.
- 2026-10-26 `502ac94`: intro line and the "Eventos anteriores" photo strip. The strip is written by hand in the HTML. Some scans have a black border, cropped per photo with `--z`.
- 2026-10-26 `8c02639`: `actions` replaced the single ticket button. The old `ticketUrl` format still works.
- 2026-10-26 `ea70a33`: four made-up sample events and the blurred "Agenda em preparação" cover were removed.

## Team page
- 2026-10-26 `14ac97d`: the intro opens with "Nasce a produtora Club Benares". Saying the company was already "consolidated" was considered and rejected as untrue.
- 2026-10-26 `4ea494f`: "Vamos produzir juntos" button under the list of names.
- 2026-10-26 `1c05481`: everyone gets a frame, empty until there is a photo. The "Vamos fazer um filme juntos?" block was removed because the "A tua vez" box already invites people.
- 2026-10-26 `81c2ec6`: the 17 people come from the Firefly credits, listed by name only, by request.
- 2026-10-26 `96c45d2`: current design, based on the directors page of takeiteasy-film.com: square black-and-white portraits, names under them, one page per person.
- 2026-10-26 `c930c33`: a football starting-eleven version. Dropped: football did not fit the club.

## Fototeca
- 2026-12-22: Night Lounge #4 (15 Nov 2025, at Kreatori) added as `nl4-01` to `nl4-03`. Two wide shots of the room were taken out by request. With only three photos, `spans` lays them out in one row. The club's folder calls it "Kreatori Night #4", and the TV in the photos reads "Lounge, with Filmmaking Lisboa Group". The December event had been called #4 as a guess and became #5. The club confirmed both numbers. One photo was cropped on the right, which also took a child out of the frame.
- 2026-12-22: Night Lounge #5 (10 Dec 2026) added, files `sfn-01` to `sfn-06`. It was announced on Eventbrite as "Short Film Nights at Cossoul", but the club counts it as a Night Lounge. Seven photos were sent; the second group shot was left out. Shadows were lifted, the orange cast reduced, and the group photo cropped to 16:9 so no head is cut in the wide tile. Six photos fill two rows of the four-column grid exactly.
- 2026-12-22: the club's own folders list Night Lounge #1 as 6 Dec 2024, #2 as 30 Jan 2025 and "Fabrica" as 18 Apr 2025. The site says 11 Dec, 20 Jan and 19 Apr. The club chose the earlier date of each pair: 6 Dec 2024, 20 Jan 2025 and 18 Apr 2025. The original photo filenames still carry the old dates.
- 2026-10-26 `7cbb5c0`: newest events first. The list in the file stays oldest first, and event 01 is still Inexistente.

## Contactos
- 2026-10-26 `753805c`: collaboration block at the top.
- 2026-10-26 `de2a8fb`: the newsletter box was cut to "Newsletter!" and the form. The description and the unsubscribe line were removed by request.

## Cinemateca
- 2026-10-04 `96df41d`: Firefly synopsis, cast, running time, venue and YouTube link.

## Full check, December 2026
- 2026-12-22: the whole site was checked (87 separate findings) and everything that did not need a decision was fixed. The version before it is `5f45dab`.
- Everywhere: the footer icons were invisible because no page loads Font Awesome; they are inline SVG now. The phone menu no longer flashes open on load. Montserrat is a small woff2 (the old ttf files stay for old pages). New `404.html`, `sitemap.xml` and `_headers` (caching, and noindex for the old test pages).
- `modal.js` is new and shared by Home, Eventos, Fototeca, Cinemateca and Charlie's portfolio. Known limit: Back and then Forward does not reopen a window, except in Cinemateca.
- Home: lighter photos in `/media/home/`, an X that stays visible, a feedback form that keeps what was typed and shows its errors.
- Fototeca: nine sideways photos turned, two exact repeats removed from MashUp #2 (files after them renumbered), a layout without holes, swipe and arrows on phones, and a link per event (`/fototeca/#mu5`).
- Cinemateca: the player fills the window, and each film has its own link (`/cinemateca/#firefly`).
- Newsletter: the Worker answers with short codes and the page translates them. Someone who had left the list gets a confirmation email from Mailchimp. Tested with a fake Mailchimp only.
- Left out on purpose: deleting old test pages and unused photos (about 450 MB), and a rate limit for `/api/subscribe`, which is set in the Cloudflare dashboard.

## /posts/: Instagram tool (25 Dec 2026)
- Asked for as "a tool for we to upload photos and make 3 Instagram posts quickly sorting them and also splitting the first into reposts and with club watermark and editable text".
- Hidden page: not in the menu or the sitemap, `noindex`. At first without a password, because everything stays in the visitor's browser. The same day the user asked for one, to keep past posts there: same password as `/surprise`, checked in `src/worker.js`. The repository is public, so this only hides the page on the site.
- "Splitting the first into reposts" was first read as story-size images made from post 1. That was wrong and lasted a few hours. The user explained: "We post 3 every time, first image of each is usually the same". So one cover opens the three posts; it can also be cut in three parts for the profile grid, or be different in each post.
- While files are being saved the page is locked, and photos chosen meanwhile wait. Without that, half of a post came out with the old settings.
- Files: `public/posts/`, and small copies of the logos in `public/media/posts/`. No libraries: the .zip is written by hand in `posts.js`.
- The saved JPGs are redrawn, so they carry no location.
- On phones "Guardar" opens the share window. If the browser says the tap was too long ago, the button asks for a second tap.
- Black bars on an exported photo can come from the file itself (old film scans such as `mu5-01`): zoom in to hide them.
- 25 Dec 2026, later: matched to screenshots of the club's Instagram ("Note the one logo in 3 image posts"). Measured there, for a 3240 x 1440 cover: strips of about 45 px; symbol about 110 px, bottom right of the third post; posters with the logo with name centred above the title, on the middle post, and the partner's logo bottom right; "film strip" covers with the whole photo in the middle, strips of 118 px and dimmed copies 167 px away. Stories: two photos with a headline and the link sticker between them. The insides of the carousels and the captions were not in the screenshots.
- 25 Dec 2026, "Now I want the history I sent u of the posts": the 53 posts and 3 stories cut from the user's 8 screenshots (356 x 474 px each, with Instagram's small icons on them) are on `/posts/` under "Já publicados". Only covers: no inside slides, captions or dates. Phone bar and follower names were left out. The originals would replace them one by one, same names. Also fixed: a photo chosen before `posts.js` had loaded was lost.
- 25 Dec 2026, "Make less complicated and it's not always a photo dump we need a simple thing for announcements, and find the night launge logo for example and make apreset": three tabs, "Anúncio" first; photo options, captions, story and photo text folded. Night Lounge logo and room lifted from `Imagenes/03 Fototeca/Night Lounge #1 - 2 - 11.12.24.jpg`, where it was projected (letters turned into transparency, wall rebuilt with a smooth fit); Battle Royale from `eventos/originals/8.png` (the smoke behind the letters was filled with another part of the smoke). The partner logo is chosen in "Anúncio".
- 2026-12-25: searched the old backup (`val-nvs/backup-benares`, March 2026) for missing pieces. Every file in it had already been in this repository, and there are no logo files. It gave the fuller film credits (checked against the posters) and the YouTube address. MashUp preset: logo from `MashUp #2 -15`, background from `MashUp #2 -22`.
- 2026-12-25, "I'm saying don't use reconstructions I'll send original": the MashUp preset (cut from a photo) was removed the same day, and redrawn versions of it and of Battle Royale were dropped before publishing.

## Accounts and private films, phase 1 (25 Dec 2026)

- Built closed: `src/club.js`, `public/conta/`, `public/conta/admin/`. Plan: 1 accounts, player, uploads; 2 Stripe rent/buy; 3 directors pay to submit, admin approves; 4 merch in Mercado.
- The bindings in `wrangler.jsonc` are commented out on purpose. Cloudflare's docs list no D1 permission in the default token of Workers Builds, so letting Wrangler create the database could make every deploy fail. Hence: database by hand, id in the file.
- Three reviews before publishing found, and we fixed: login over plain http; strangers cancelling or using up someone's code (codes now belong to the browser that asked); no overall daily limit on emails; an upload stuck for good after a cut retry (R2 drops the old piece when a new one starts); two files of the same size joined into one; old tabs undoing privacy changes or deleting another account; messages off screen on phones.
- Films must be MP4 (H.264/AAC plays everywhere). The server only checks that the file starts like an MP4.
- To test: `npx wrangler dev` and `--var CLUB_OPEN:yes ADMIN_EMAILS:boss@example.com`. Local emails are not sent: Wrangler only writes them down.
- 25 Dec 2026, login redesign: photo beside one step at a time (email, code, name the first time). `public/media/conta/sala.jpg` is Fototeca's `nl1-05` in black and white. The code is one real field with six drawn boxes under it, so paste and the phone's code suggestion work; it sends itself at six digits. The step is kept in `sessionStorage` because phones reload the page when coming back from the mail app.
- 25 Dec 2026: login codes go through Cloudflare Email Sending instead of Resend (the paid Workers plan covers it). Nothing of Resend was ever set up.

## Directors' films and the player (26 Dec 2026)
- Films by directors live in the same `films` table (`owner`, `review`). Columns were added with ALTER TABLE because the live table already existed (`FILM_COLUMNS` in `src/club.js`).
- Path: draft → sent → live, or back with a note. The director can always change prices; anything else means taking the film out and sending it again.
- The split is saved on the film when it is sent, so changing `CUT` never changes an agreement already accepted. It was first a percentage typed on the admin page; on 26 Dec the user chose a fixed half for the director instead.
- `/cinemateca/` asks `/api/club/cinemateca` after drawing the house's films. If that fails, nobody notices.
- The player replaced the browser's own controls. The place where each person stopped stays in their browser and is cleared on log out.

## Team portraits (26 Dec 2026)
- Valdir, Sara, Leonor and João: colour film portraits turned black and white to match Charlie's file, which is black and white itself (so none of the five turns to colour on hover).
- Recipe: mix the channels in linear light (red .46, green .44, blue .10); half of the film grain smoothed with an edge-keeping filter (more looks airbrushed); a tone curve through the person's own hair and skin, set to Charlie's values (hair 11%, shadow side 31%, lit cheek 69%, highlight 87%); light local contrast. Nothing in the face is changed.
- Crop: a square with the head (hair to chin) at 54% of the height, starting 25% from the top. Charlie's is 58%. The 4:5 page crop keeps the full height, as his does.
- Their credits come from the technical sheets in Cinemateca.

## Conta and admin redesign (26 Dec 2026)
- The owner found the account confusing: admin-only parts looked like everyone else's, film details were rows of boxes, and a new film "did not show" because it was waiting for approval.
- Now amber marks what only admins see. Films are grouped by state (waiting, in the Cinemateca, sent back) and each says what it still lacks. The details are a sheet that looks like the film's page (`public/conta/sheet.js`), shared with directors.
- "Quem pode ver" became "Quem vê o filme grátis", because it was read as the price. It only decides who watches without paying. "Aprovar" only makes the film's page public.
- Films written in the Cinemateca page itself are also listed in `PAGE` in `sheet.js`: only their price comes from the admin.
- Cart count: `films.carted`, an anonymous total, at most one per visitor, film and day.
- Same day, later: the cart count moved from each film's row to one table, "O que o público faz", with windows opened and "Ver Agora" presses. Table `seen` in the database; the cart stays in `films.carted`. It counts internet connections, not people: better would need a cookie. Trailers were asked for too, but no film has one.
- 26 Dec 2026: `/posts/` moved from the shared `/surprise` password to admin accounts. The default password is readable in the public code, so it kept nobody out. `/surprise` still uses it. Both are linked from the admin page.
- Same day: `/surprise` became admins only too ("Admin only"), and its password was removed.
- Same day: the account had two headings for films ("Os meus filmes", and "Filmes para ver" for admins). Now one, "Filmes para ver", for everyone; with no films it says so and leads to the Cinemateca.
- 26 Dec 2026, "Add a membership card without number yet but make it fancy, with some metallic, floating, shiny, the logo, on every users profile": brushed steel, original logo files as a mask, light that follows the tilt. Silver, not gold: amber is for admins only. iPhones do not tilt it by moving, because Safari would ask for permission.
- 26 Dec 2026, "admins need a way to view all users": the plain list at the bottom of the admin page became the section "Pessoas", with links at the top. Inside pages, do not use a `nav` element: `styles.css` styles every one as the site menu.
- 26 Dec 2026, numbers, two cards, pass and events: "Each user gets a random number from 1001 to 9998... a simple matte black card and the metallic card is reserved for subscribers that pay... organizers will scan and update live". Choices made: the admin opens an event by hand and it closes after 18 hours; the code changes every minute so a screenshot is no use; the card number typed by hand is the fallback; offers are set per event and per card; while an event is open the limits on login emails are higher (400 a day), because people sign up at the door; deleting the account the same night does not give a second drink. New rows in `i18n-dict.js` for this are at the end, because an earlier row wins when two share a word.
- 26 Dec 2026, "No free things for non paid users, paid user gets drink, around 30 people show up events": the amount for the black card was removed from events, and the login email limit on event days went from 400 to 150.
- 26 Dec 2026, "nice to see what events someone attended per event and per user for both users and admins, for future perks": attendance is read from the entries at the door (`uses`, item `in`), so it starts with the first event that uses passes. Deleting an event deletes it from everyone's history.
- 26 Dec 2026, "The qr code should use skuemorphic ticket style, so the card is always there and the ticket is given for free events for everyone or only to subscribers on paid events": cream paper with perforations, a stamp on entering and a punched hole for each thing used. The third kind of entry ("com bilhete") was removed. In the interface "passe" became "bilhete".
- 26 Dec 2026, "Can we have a password too... if they know password they don't need to wait for email in queue. In sign up password is optional": a second way in, next to the code. Offered with the name at sign-up and in "Os meus dados". There is no "forgot password" page: a code login lets the person choose another for an hour. Then: "Would be nice to see when they put their email if the account has a password linked or not": the page asks for the email first, then for the password if there is one, or sends the code. This tells a stranger that an email has a password (not that an email without one has an account); accepted, with a limit per address.
- 26 Dec 2026, "Make an event call it Feb 31 on March 1st I just want to see if I can buy it... 2 events same day different times one free one paid". Chosen when asked: practice payment, visible to everyone, free 18:00, paid 21:00, 5 €. Events got a time, a price, "show" and "test". A ticket that cost nothing stops being good if the event becomes paid or the subscription ends before it. The real payment goes in `ticket/get` (`getTicket` in `src/pass.js`).
- 26 Dec 2026, subscription price: "paid has to cost more than subscription", "4.5 subscrption and 7.5 without", "no yearly option". One or fewer events a month, so the free drink stays one per event. Shown only on the ticket page of a paid event.
- 26 Dec 2026, profile: "theres nothing about buying tickets or upgrading to subscriber... i want to see what the users see as admin, admin stuff you make it clear". Rebuilt with tickets, next events, the subscription and "Ver a página como". Also "show the ticket skuemorph in the events page too near the buy ticket, without the qr": the paper ticket is in each row of `/eventos/` made in the admin page, with the button under it.
- 26 Dec 2026: "delete the 2 test events in 24h". The server deletes them with their tickets at 19:40 on the 27th.

## 26 Dec 2026: fixes after the site review

- "Ver grátis" and the button on a film card start the film at once; the play button in the window moved above the synopsis, because it fell below the screen. On touch screens a tap on the card still opens the details.
- New page `/privacidade/`.
- The newsletter used to add any address straight away. Now Mailchimp sends a confirmation first.
- Same day, second round: event rows and film cards have a real button in the title instead of being one big button (screen readers skipped the date, price and ticket link). Home photos went from about 1,030 KB of JPG to 370 KB of WebP. Join the Club got "Conta grátis" and "Newsletter". MashUp #2 photo 3 and MashUp #4 photo 5 are left out as near duplicates. Charlie's portfolio was left alone on purpose.
