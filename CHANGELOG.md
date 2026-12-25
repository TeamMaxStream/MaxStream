# Changelog

## 1.9.0+11

> [!NOTE]
> MaxStream 1.9.0 is the release after 1.8.0. It adds the PrimeMirror (Net11) streaming server and new working extraction fallbacks for dead providers, rebuilds the web app as a React PWA with profiles and downloads, improves profile restore and account sync, and finishes a large set of desktop, phone, TV, player, download, web, and release fixes. The web app and MaxStreamWeb website are versioned 1.9.0 with this release. The full commit index for all 139 commits since `v1.8.0` is at the end of this section.

### New server and playback sources

- **PrimeMirror (Net11/NewTV) server** added to the API, Cloudflare worker, web app, and server lists, with NewTV search/post/player parsing, TV episode resolution, rebuilt HLS master/audio/video/subtitle endpoints, CDN host failover, token signing, and WebVTT subtitle conversion (`9d7bfdf`, `7dc7460`, `3ae9668`, `6bb827e`, `66d1a50`).
- **Streaming provider fixes**: validated VidLink links and fall back when stale, restored the media relay, added Nimbus relay/header forwarding, added Moonflix HLS extraction and WebVTT subtitle fallback, added Chillx to mobile/TV, removed dead servers and cleaned server failure messages (`bc0690e`, `5a2daad`, `6d56b50`, `27239cc`, `cb2208c`, `59c39a0`, `a812089`, `ddf6782`, `20085ba`, `9ac415d`, `4c637cb`, `3cb77dd`, `b75412e`, `72d1488`, `b086584`, `61c3787`, `2d252aa`, `5be7a6a`, `6d2fc79`).
- **Provider probing and timeout hardening**: bounded providers in the extractor chain, parallel preflight and fast discovery fallback, NetMirror timeout/candidate tuning, Yandex/Google proxy troubleshooting, and Net11 edge probes (`fabc00e`, `c48a973`, `2d2cecd`, `f3638dc`, `d6d2188`, `636dd9f`, `7d3d289`, `6c42282`, `ef62f6a`, `110afe5`, `1871365`, `214e788`, `be68e29`).
- **Playing source fixes**: forwarded Nimbus referer and browser headers, sent `moviebox01` Referer for Nimbus, added Nimbus subtitles and auto next-server selection on desktop, added desktop NetMirror/MaxStream API extraction, stopped identifying headers to hakunaymatata CDN, and switched mobile failover to already-resolved servers first (`6d56b50`, `27239cc`, `fbbb9eb`, `908ea4d`, `97d0371`, `1734d9a`, `d84bc51`, `46019e7`).

### Profiles, account and sync

- **Profile restore after logout/login fixed**: signed-out profile initialization no longer creates a local "Profile 1"; cloud profiles are pulled after sign-in, stale local-only defaults are removed, and profile selection watches late cloud updates so created profiles and their watchlists return without restarting the app (`8f48367`, `68db284`).
- **Sign-out and account fixes**: fixed sign-out crash from a null scaffold context, and added account sync/navigation fixes to the web app (`0e17bd1`, `00a2a98`).
- **Web app profiles and kids**: added splash screen and profile picker, profile create/rename, kids genre filtering, and account-aware navigation (`92467ce`, `f5de340`, `7372184`).
- **Web auth/linking**: linked web stream resolution to the maxstream-api backend and added the MaxStream API server entry with qualities and subtitles (`993006c`, `c1d0f81`).

### Web app and website

- **React + TypeScript + Vite web app** replaces the old Flutter web folder, with home hero, continue watching, TMDB rows, search, details, series/episode browsing, player failover, quality and subtitle selection, and progress saving (`4a23898`).
- **Web app features**: see-more/pagination pages, streaming-providers row and trimmed home rows, PWA install, settings, history, status, about, player extras, release-notes markdown rendering, in-player server/episode controls, app download promo, genre browse, watch-online links, and improved auth/navigation (`c987eaa`, `7b50eb8`, `71e1118`, `55161cf`, `3044102`, `fcd28ff`, `00a2a98`).
- **Web playback and splash**: 3D splash animation, Vercel/edge media relay and Nimbus endpoint, Cloudflare Pages/Vercel migration, web player routing, and stable PWA metadata/loading (`6209b2d`, `6d2fc79`, `b75412e`, `72d1488`, `c48a973`).
- **MaxStreamWeb website** updated to 1.9.0 and its latest release/health views now point at the 1.9.0 release (`maxstream-web` repository).

### Desktop app

- **Desktop playback fixes**: bundling all JDK modules so installed Windows builds launch, fixing "Failed to run JVM", allowing same-version reinstall with monotonic installer versions, disabling broken ProGuard obfuscation, and fixing packaged Compose icon (`75f420c`, `19be05e`, `a39ebca`, `7b60908`).
- **Desktop features**: seasons/episodes browser, next-episode preview and autoplay, native VidLink resolution before worker fallback, dead-stream recovery, trailer play/pause on Space, search UX and in-app update install, reliable scrollbars/volume/seek keys/per-server subtitles, downloads storage/settings/mini-player fixes, and keep-awake/control auto-hide fixes (`a0009d9`, `5626c2f`, `67b518e`, `db6bb0c`, `11552d8`, `18a79e9`, `b2cc679`, `5a3ffe2`, `3f45b07`, `b8260ae`, `76d959b`).
- **Desktop trailers and theme**: yt-dlp helper and official trailer preference, correct title/direct URL/retry extraction, inline trailer rendering, swipe handoff with sound and TMDB lengths, theme/scale/sidebar matching, and trailer test hardening (`bdc7aca`, `34b01fa`, `69be869`, `7a30cfb`, `b8d4f00`, `6624d15`, `5abc9bb`, `f35bb9d`).
- **Desktop release reliability**: handled rotating libmpv release assets, passed repository to desktop release uploads, and added desktop release asset repair workflow (`4e9bcc9`, `6ffe4b7`, `80849a3`).

### Phone and Android TV

- **Phone fixes**: removed dead servers, added parallel preflight/fast discovery fallback, fixed sign-out crash, cleaned server failure messages, fixed profile restore, and added 3D splash (`4c637cb`, `2d2cecd`, `f3638dc`, `0e17bd1`, `68db284`, `6209b2d`).
- **Phone player/downloads UI**: modern continue-watching cards with info and kebab actions, landscape/tablet rotation handling, tap-to-show controls, in-player option lists, stream downloads, subtitle picker/downloads, series download chooser, downloads page with progress/cancel/retry, and release-notes markdown (`1b5e414`, `d965884`, `29a4075`, `1329015`, `e441fdf`, `eebf373`, `23719de`, `bde95c8`, `7a32be8`, `d415283`, `50b6a9b`, `5ab5ea0`, `c38c822`, `ea1a966`, `5629de9`, `27fcef6`, `55161cf`).
- **Phone trailer WebView hardening**: ignore late WebView calls after player teardown, never call a trailer WebView after teardown, and keep each trailer page on its own player (`31fa3f1`, `ea1696b`, `530634d`).
- **TV and Android build support**: added VidSpark/videasy.xyz WebView extraction on TV, aligned Gradle/AGP/Kotlin with Flutter 3.50, upgraded Gradle wrapper to 9.3.1, ported VidSparkExtractor into streamcore, and cleared analyzer/streamcore test compile errors (`93dab4e`, `2368d4f`, `ea60862`, `fc0d8d1`, `785ef68`).

### Downloads, catalog and player

- **Downloads**: stream folder downloads to disk, save video not just subtitles, hide actions for unreleased episodes, name subtitle downloads with language code, use Chrome download manager for web downloads, default to Downloads, and remove the custom save-folder option (`9a86585`, `0df1b68`, `ea1a966`, `c38c822`, `27fcef6`, `e6baded`, `8a60c75`).
- **Download fixes**: fixed custom save folder, cancel display/progress updates, per-title playback memory, cancel/retry actions, and whole-season/pick-episode download options (`0df1b68`, `d415283`, `7a32be8`, `5629de9`).
- **Coming Soon**: load more upcoming titles with pagination, load multiple pages on home, hide pagination controls, add year filter tabs, sort by release date, and show release dates on cards (`5b41e6d`, `9057bf1`, `90d657a`, `63f8cb2`, `c7bd860`, `e27fdcb`, `e276cbb`).
- **Catalog/player polish**: removed Mark as Watched from details, added web video metadata/meta tags/sync retry/mark-watched work, updated library/account navigation, and refreshed server/quality/subtitle flows (`36778f8`, `50b6a9b`, `7b50eb8`).

### Infrastructure, security and release

- **Security**: passwordless TV pairing and verified update downloads (`a88bb4e`).
- **CI/release**: updated GitHub Actions to Node 24 runtimes, extracted release notes and generated checksums before publish, added changelog release extraction for `X.Y.Z+NN` headings, and tracked/redeployed the maxstream-extractor worker (`a147ce6`, `ca3d216`, `9dce308`, `72ab0d3`).
- **Version alignment**: phone `1.9.0+11`, TV `1.9.0` (versionCode 11), desktop `1.9.0`, webapp `1.9.0`, and MaxStreamWeb `1.9.0` (`pubspec.yaml`, TV/desktop Gradle, desktop `AppConfig`, `webapp/package.json`, `webapp/src/lib/version.ts`, MaxStreamWeb `lib/github.ts`).

<details>
<summary><strong>All commits since v1.8.0 (139 commits)</strong></summary>

- `66d1a50` (2026-12-25) — Debug PrimeMirror TV flow and parse nested audio host
- `6bb827e` (2026-12-25) — Speed up PrimeMirror host lookup and raise Net11 function timeout
- `3ae9668` (2026-12-25) — Switch PrimeMirror extraction to NewTV API with CDN host fallback
- `d6d2188` (2026-12-25) — Try Johannesburg region for Net11 API
- `636dd9f` (2026-12-25) — Probe Yandex master from Vercel Edge
- `8f48367` (2026-12-25) — Fix profile restore after login and clear stale default profile; try masterpage referrer
- `7d3d289` (2026-12-25) — Add temporary page for fetching Net11 master
- `6c42282` (2026-12-25) — Probe Yandex regional proxy hosts from Vercel
- `ef62f6a` (2026-12-25) — Probe Yandex redirect with manual Referer
- `110afe5` (2026-12-25) — Probe Yandex and Google Translate proxy routes for Net11
- `1871365` (2026-12-25) — Try Mumbai region for Net11 API probes
- `214e788` (2026-12-24) — Probe proxy options for Net11 API
- `be68e29` (2026-12-24) — Temporary edge probe for Net11 API
- `7dc7460` (2026-12-24) — Probe NetMirror newtv API endpoints
- `9d7bfdf` (2026-12-24) — Add PrimeMirror (Net11) server with rebuilt HLS streams
- `bc0690e` (2026-12-24) — Validate VidLink URLs and fall back when links are stale
- `5a2daad` (2026-12-24) — Fix Nimbus relay, add working fallbacks for dead servers, restore media relay
- `6d56b50` (2026-12-23) — Forward Nimbus detail Referer through relay
- `27239cc` (2026-12-23) — Forward x-user and send browser headers in relay
- `cb2208c` (2026-12-23) — Use default Node runtime for relay function
- `faf3229` (2026-12-23) — Pin Node relay to US region for VixSrc and Nimbus
- `59c39a0` (2026-12-23) — Add Vercel relay endpoint for providers blocked on Cloudflare
- `a812089` (2026-12-23) — Add fallback WebVTT path for Moonflix subtitle tracks
- `ddf6782` (2026-12-23) — Serve TV Moonflix streams directly and fall back when the proxy blocks
- `20085ba` (2026-12-23) — Resolve NetMirror streams through Moonflix HLS API in worker and apps
- `b75412e` (2026-12-22) — Route web media proxy through Vercel edge; update defaults and nimbus relay
- `72d1488` (2026-12-22) — Migrate web to Cloudflare Pages; use Render media proxy and nimbus endpoint
- `fabc00e` (2026-12-22) — Increase NetMirror timeouts and reduce candidates
- `b086584` (2026-12-22) — Remove unavailable Videasy server from web
- `c48a973` (2026-12-22) — Bound providers with timeout in extractor chain
- `61c3787` (2026-12-22) — Point web app at working extractor worker
- `68db284` (2026-12-22) — Fix profiles not restoring from cloud after sign-in
- `9ac415d` (2026-12-22) — Add Chillx extractor to mobile and TV
- `4c637cb` (2026-12-22) — Remove dead servers from mobile server list
- `3cb77dd` (2026-12-22) — Show cleaner message on server failure
- `0e17bd1` (2026-12-22) — Fix sign-out crash from null ScaffoldMessenger context
- `f3638dc` (2026-12-22) — Format mobile server fallback code
- `2d2cecd` (2026-12-22) — Use parallel preflight and fast discovery for mobile server fallback; ignore generated Flutter files
- `6209b2d` (2026-12-21) — Add 3D animation to splash screen
- `92467ce` (2026-12-21) — Add splash screen and profile picker to webapp
- `f5de340` (2026-12-21) — Add profile create and rename in webapp
- `3044102` (2026-12-21) — Add genre browse page to webapp
- `7372184` (2026-12-21) — Implement kids genre filtering in webapp
- `fcd28ff` (2026-12-21) — Add watch online web link in apps
- `5b41e6d` (2026-12-21) — Load more upcoming items with pagination for Coming Soon
- `9057bf1` (2026-12-21) — Hide pagination controls for Coming Soon list
- `90d657a` (2026-12-21) — Load multiple pages for Coming Soon list
- `63f8cb2` (2026-12-21) — Add year filter tabs to Coming Soon see more page
- `c7bd860` (2026-12-21) — Sort Coming Soon titles by release date
- `e27fdcb` (2026-12-21) — Show release date on upcoming title cards
- `e276cbb` (2026-12-21) — Load more Coming Soon titles on home
- `d415283` (2026-12-21) — Fix downloads page cancel display and keep download progress updating
- `7a32be8` (2026-12-21) — Add per-title playback memory and cancel/retry actions on Downloads page
- `8a60c75` (2026-12-21) — Revert "Remux downloaded MP4s to fast-start and default downloads to H.264 for Windows seeking"
- `0ebf8b5` (2026-12-21) — Remux downloaded MP4s to fast-start and default downloads to H.264 for Windows seeking
- `e6baded` (2026-12-21) — Remove custom save folder option; use default Downloads
- `9a86585` (2026-12-21) — Stream folder downloads to disk instead of buffering whole video
- `0df1b68` (2026-12-21) — Fix video downloads when a custom save folder is chosen
- `bde95c8` (2026-12-21) — Add downloads page with progress tracking
- `f84e9ac` (2026-12-21) — Add optional save folder picker for downloads
- `36778f8` (2026-12-21) — Remove mark as watched button from details screen
- `50b6a9b` (2026-12-21) — Add subtitle picker to player download, season download cancel/progress, code splitting, meta tags, sync retry, mark watched
- `5ab5ea0` (2026-12-21) — Add subtitle picker to download dialog
- `c38c822` (2026-12-21) — Name subtitle downloads with language code for auto-attach in media players
- `ea1a966` (2026-12-21) — Fix downloads to save video not just subtitles, hide actions for unreleased episodes, remove series header download icon
- `5629de9` (2026-12-21) — Add series header download chooser with whole-season and pick-episodes options
- `27fcef6` (2026-12-21) — Use Chrome download manager for video and subtitles, add movie and series download dialog
- `29a4075` (2026-12-20) — Use in-player option lists for playback menus and add stream downloads to device Downloads
- `1329015` (2026-12-20) — Rotate player content inside the stage so fullscreen works on tablets
- `e441fdf` (2026-12-20) — Keep tablets in landscape mode until Portrait is chosen
- `eebf373` (2026-12-20) — Keep landscape layout on tablets when the device turns upright
- `23719de` (2026-12-20) — Start sideways on all touch devices and fix tap-to-show controls
- `55161cf` (2026-12-20) — Render release notes markdown and move player controls, servers and episodes inside the player
- `7b50eb8` (2026-12-20) — Add PWA install, settings, history, status, about pages and player extras
- `71e1118` (2026-12-20) — Add app download promo linking to maxstream.top on watch site
- `c1d0f81` (2026-12-20) — Add MaxStream API to web app server list with qualities and subtitles
- `993006c` (2026-12-19) — Link web app stream resolution to maxstream-api backend
- `c987eaa` (2026-12-19) — Add see-more pagination pages, streaming providers row, and trim home rows
- `00a2a98` (2026-12-19) — Add account sync and navigation fixes to web app
- `6d2fc79` (2026-12-19) — Route web playback media through Vercel relay and add Nimbus endpoint
- `2d252aa` (2026-12-18) — Add Nimbus client token and media proxy logging to worker
- `5be7a6a` (2026-12-18) — Add Vercel edge relay for Nimbus media CDN
- `4a23898` (2026-12-18) — Add TypeScript React web app and remove old Flutter web folder
- `a36fd86` (2026-12-18) — Add NetMirror domain failover and Nimbus provider on mobile web
- `c171bfa` (2026-12-18) — Use moviebox01 Referer for NetMirror CDN playback
- `41b2f26` (2026-12-18) — Ignore generated plugin .gradle directories
- `34b01fa` (2026-12-17) — Fix desktop trailer: correct title, direct URL extraction with client fallback, retry
- `5626c2f` (2026-12-17) — Fix desktop failover, next-episode autoplay and dialog auto-dismiss
- `908ea4d` (2026-12-16) — Add language field to SubtitleOption for Nimbus subtitles on Android
- `6a2230c` (2026-12-16) — Fix desktop next-episode autoplay and play-next dialog
- `97d0371` (2026-12-16) — feat: Nimbus subtitles via download captions; desktop auto-pick next server with spinner
- `fbbb9eb` (2026-12-16) — fix: send moviebox01 Referer for Nimbus streams so the CDN accepts them
- `6a0de4a` (2026-12-16) — feat: add Nimbus stream provider for movies and series
- `bdc7aca` (2026-12-16) — fix(desktop): add yt-dlp helper for trailers and prefer official trailers
- `b8d4f00` (2026-12-16) — feat(desktop): match reference theme, scale, and sidebar layout
- `80d7706` (2026-12-06) — chore: point the website links at www.maxstream.top
- `db6bb0c` (2026-12-05) — fix(desktop): recover from dead streams, play trailers, and pause on Space
- `67b518e` (2026-12-05) — fix(desktop): resolve VidLink natively before falling back to the worker proxy
- `d84bc51` (2026-12-05) — fix(extractor-worker): stop sending identifying headers to the hakunaymatata CDN
- `7b60908` (2026-12-05) — fix(desktop): use packaged Compose icon so the app can start
- `46019e7` (2026-12-05) — fix(mobile): switch to already-resolved servers first during playback failover
- `fc0d8d1` (2026-11-30) — feat(stream-extractor): port VidSparkExtractor from Android for vidspark.to/videasy.xyz support
- `a39ebca` (2026-11-30) — fix(desktop): disable ProGuard obfuscation that broke installed app launch
- `75f420c` (2026-11-30) — fix(desktop): bundle every JDK module so the installed app launches on all Windows machines
- `19be05e` (2026-11-30) — fix(desktop): allow same-version reinstall and fix "Failed to run JVM"
- `b2cc679` (2026-11-29) — Fix desktop app: JVM modules, downloads storage, settings, trailers, mini player
- `d965884` (2026-11-26) — fix(mobile): tidy continue watching card layout
- `1b5e414` (2026-11-25) — feat(mobile): modern continue watching cards with info and kebab actions
- `5a3ffe2` (2026-11-22) — fix(desktop): windows keep-awake, control auto-hide, subtitles, volume
- `3f45b07` (2026-11-22) — fix(desktop): app icon, volume mapping, seasons/episodes scrollbars
- `93dab4e` (2026-11-22) — feat(tv): add VidSpark/videasy.xyz WebView stream extraction
- `b8260ae` (2026-11-22) — fix(desktop): make scrollbar dragging scroll content in grids and columns
- `a0009d9` (2026-11-21) — feat(desktop): add seasons/episodes browser, next-episode preview, and autoplay to player
- `0b39bb3` (2026-11-20) — fix(worker): add NetMirror and signed VidLink extraction
- `31fa3f1` (2026-11-14) — fix(mobile): ignore late WebView calls after player teardown
- `ea1696b` (2026-11-14) — fix(mobile): never call a trailer WebView after teardown
- `ca3d216` (2026-11-14) — fix(ci): publish changelog notes and generate checksums before release
- `530634b` (2026-11-14) — fix(mobile): keep each trailer page on its own player
- `a147ce6` (2026-11-14) — chore(ci): update GitHub Actions to Node 24 runtimes
- `2368d4f` (2026-11-14) — fix(android): align Gradle, AGP, and Kotlin with Flutter 3.50
- `ea60862` (2026-11-14) — fix(android): upgrade Gradle wrapper to 9.3.1
- `11552d8` (2026-11-14) — fix: desktop search UX and in-app update install
- `72ab0d3` (2026-11-11) — Modify custom funding link
- `18a79e9` (2026-11-11) — feat(desktop): working scrollbars, reliable volume, seek keys, per-server subtitles
- `9dce308` (2026-11-09) — chore: track and redeploy the maxstream-extractor worker
- `1734d9a` (2026-11-09) — feat(desktop): add NetMirror and MaxStream API extraction
- `76d959b` (2026-11-09) — fix(desktop): theme-aware scrollbars and keep window placement on navigation
- `7a30cfb` (2026-11-06) — fix: hand trailers off on swipe, start with sound, use TMDb lengths
- `69be869` (2026-11-05) — fix: render trailers inline and make mute and scrubbing reliable
- `5abc9bb` (2026-11-05) — test: make trailers suites hermetic with a TMDB key override
- `f35bb9d` (2026-11-05) — test: clear analyzer lints in trailers feed test
- `6624d15` (2026-11-05) — feat: add TikTok-style trailers feed to recommendations
- `926ce0f` (2026-11-05) — docs: clarify TMDb key handling on buildUri
- `ae77be6` (2026-11-05) — test: stop requiring a TMDb key to build request URIs
- `785ef68` (2026-11-05) — fix: clear analyzer lints and streamcore test compile errors
- `a88bb4e` (2026-11-05) — fix(security): passwordless TV pairing and verified update downloads
- `6ffe4b7` (2026-10-26) — ci: pass repository to desktop release upload
- `80849a3` (2026-10-26) — ci: add desktop release asset repair workflow
- `4e9bcc9` (2026-10-26) — fix(desktop): handle rotating libmpv release assets

</details>

## 1.8.0+10

> [!NOTE]
> This is the largest MaxStream release since 1.7.0. It adds the Windows desktop app, multi-profile and kids support across phone and TV, a new TV Library with Watchlist and Watch History, real bidirectional history sync, accurate download sizes, per-quality size probes, device-to-device sharing, and a rebuilt playback/server stack. Every commit since `v1.7.0` is covered below.

### Desktop app (new)

- **Native Windows desktop client** with its own Compose UI, launch splash, authentication and profile gates, catalog tabs, details and season browsing, cloud sync, settings, and a VLCJ-based player for the first release; the first bundled-VLC, ProGuard, scrolling, pagination, and playback pass followed immediately (`c95994b`, `73d6c93`, `9217728`, `6a4439f`, `0821cb7`, `8c347af`).
- **Desktop UI modernization**: collapsible rail, red theme, app icon, larger episode cards, hover-revealed player chrome, hover-expanding sidebar, skeleton loading, slide navigation, rotating hero, and recommendations (`965bc87`, `099eb3c`, `f7e67f8`, `3635458`).
- **Desktop settings and profiles**: sign-out, forgot-password flow, quality selection, profile management, About screen, kids mode, and local profile caching (`f7e67f8`, `7a6a503`, `3635458`).
- **Desktop playback parity**: fast server picker, multi-language audio tracks, subtitles, fullscreen controls, mini-player, resume state, and background-playback fixes (`a97019d`, `4f539d5`, `3b0d971`).
- **libmpv replaces VLC**: removed VLC entirely and moved desktop playback to bundled libmpv with software-rendered video, native audio/subtitle tracks, resume, downloads, kids mode/theme, and self-update support (`3b0d971`).
- **Smaller desktop installers**: ProGuard/R8 shrinking, trimmed bundled artwork, and a complete MSI/EXE packaging path that keeps the full installer as `MaxStream-Dex.exe` (`5b7e165`, `3b0d971`).
- **Desktop watch history**: unified history payload, legacy desktop-field migration, cloud deletion reconciliation, completed-title handling, and compile fixes (`45aa9a8`, `cef41da`, `cf8f846`, `3310395`).

### Profiles, kids and personalization

- **Multi-profile support** with Material 3 avatars, profile creation/editing, profile pictures, upload support, and full cross-device sync between phone and TV (`7ba6f8a`, `1c8a073`, `5b2d8a9`, `61f7aa0`, `3a5bdb6`).
- **Per-profile data isolation** for watchlist, watch history, downloads, and cloud sync so profiles no longer leak progress or saved titles into each other (`dfe19ce`, `888a387`, `b88d0e3`, `a3aaa3e`).
- **TV profile experience**: automatic phone-to-TV profile sync, sidebar profile switcher, profile grid D-pad navigation, active-profile click, create-profile flow, sign-in/sign-up routing, delete hints, and profile cleanup on sign-out with a default profile for new accounts (`5b2d8a9`, `2a0c945`, `e25255e`, `392e640`, `d1f79ab`, `9e346ef`).
- **Kids profiles**: content filtering across recommendations and rows, kids theme, sidebar profile indicator, biometric fix, and TV profile switching (`70b0c8e`, `69f12ba`).
- **Profile-select hero screens**: Netflix-style backdrop, title/branding treatment, series support, avatar grid, and layout fixes (`ced56d8`, `870a922`, `031f70f`).
- **Personalization**: personalized TV home rows, watch reminders for shows, trailer autoplay, search content filters, and fixes for autoplay/reminder edge cases (`4220866`, `06b0abc`, `6340c67`).
- **Smaller fixes**: removed Trending Series from TV home, restored sidebar imports, added missing Compose/Kotlin imports, fixed `padStart`, fixed profile image tree-shaking, and reverted an unstable server-priority experiment (`585790a`, `fbe61fa`, `ac0c9aa`, `e6c0039`, `7619a1c`, `e80304d`).

### TV experience

- **New TV Library screen** replacing the old Watchlist tab: top-level `Watchlist | History` sections, embedded Watchlist with All/Movies/TV filters, and a mobile-style grouped Watch History with resume, per-title remove, clear-all, progress, and synced status (`45aa9a8`, `cf8f846`).
- **Focus-safe TV navigation**: Left from content opens the sidebar, Up reaches Library sections, sections activate only on Enter/Down, history has row/Remove columns, and retry logic prevents detached focus requests from stranding the remote (`45aa9a8`, `cf8f846`, `3310395`).
- **TV D-pad polish**: overscroll removal, smooth animated row scrolling, no skipped cards on fast input, stable content rows, restored card focus rings, and See All cells that match every row's card height and focus surface (`e7d6928`, `4e21ebd`, `710e68e`, `4cf22cf`, `34c254e`, `34cf4cc`, `82d52d6`, `9e6379c`, `cb94349`, `ed38112`, `01bc69c`).
- **TV See All and full lists**: trailing See All cells open paginated full-list screens, and every row reaches its See All cell correctly (`add19d7`, `cb94349`).
- **TV pairing and updates**: modernized pairing screen with red/white theme, in-app update download/install flow, release-notes renderer, and website button (`41d17fb`, `6340c67`, `fd19efd`, `351b962`).
- **TV player upgrades**: audio-track menu, online subtitles, mini-player zombie fix, next-season advance instead of a false "Series complete", and fixes for pause/resume, autoplay, and background playback (`58dfbef`, `b070670`, `fa3ceed`, `3310395`, `e7d6928`).
- **TV status and size fixes**: notification progress no longer sticks at `00:00`, download storage size display is accurate, and TV content-row layout no longer jumps (`a80f1bf`, `88cdac4`, `34cf4cc`).

### Library, history and cross-device sync

- **Bidirectional watch-history sync** among phone, TV, and desktop using the shared `tmdbId` / `isMovie` / `season` / `episode` / `position` / `duration` / `timestamp` schema, with legacy desktop fields still readable (`45aa9a8`, `cf8f846`, `3310395`).
- **Deletion propagation**: removing one title/series or clearing history deletes the RTDB entry/node, and the other clients reconcile the remote deletion locally instead of resurrecting old rows (`45aa9a8`, `cf8f846`).
- **Cloud write rules** now permit completed entries (`isWatched: true`) so finished titles can sync instead of being silently rejected (`45aa9a8`).
- **Cold-start and empty-fetch protection**: history is no longer wiped when a cloud read returns an empty node or a transient failure, and old unfinished titles remain in history (`b67f95a`, `cf8f846`, `3310395`).
- **Watchlist sync fixes**: desktop now writes the phone/TV watchlist schema (`id`, `thumbnail`, `description`, `backdrop`), mobile reconciles remote deletions, and TV details/watchlist actions keep Firebase and local state aligned (`a3aaa3e`, `45aa9a8`).
- **Mobile watch history** now updates live from local and cloud changes, shows completed entries as `Watched`, preserves genre IDs for kids filtering, and accepts legacy desktop history records (`45aa9a8`, `3310395`).

### Downloads, storage and sharing

- **Real download sizes**: measured on-disk size is shown for downloads and refreshed live instead of using estimated or stream-probe sizes (`8ec6c24`, `55740d5`, `a80f1bf`).
- **Per-quality size probes**: download sheets show the real size for every quality, including Auto, with bounded on-demand probing and correct size formatting (`d26a574`, `02eae6e`, `d485d99`, `35947bd`).
- **Download fixes**: counts are correct, update APKs are cleaned up, sheets and buttons clear the system nav bar, downloads cannot start before a server is selected, Auto quality is honored, relative HLS variant URLs resolve correctly, failed probes are not cached, and VixSrc streams are classified by content instead of being measured in KB (`867c41e`, `b31e2ff`, `1883fd5`, `35947bd`, `f0b6393`, `ac0c332`).
- **Per-profile downloads and limits**: downloads are isolated per profile, with a dedicated settings screen and storage-limit enforcement (`888a387`, `57ad2c3`).
- **Device-to-device sharing**: share downloads over Wi-Fi LAN or Nearby Connections, receive from the Downloads list, show profile chips and share actions with no downloads, and keep sharing alive during navigation (`7d16fd9`, `55cc23c`, `fe7cfbd`, `170eeda`).
- **Sharing reliability**: permission declarations for Nearby/Bluetooth/location on Android 12+, precise and approximate-location handling, auth-token fixes, already-advertising recovery, stage-specific error reporting, and progress notifications (`170eeda`, `4a855ea`, `03bd363`, `1e3bf41`, `42bdd18`, `0ffa2e2`).
- **Background behavior**: downloads no longer keep playing audio in the background, streaming lag is reduced, and extractor WebViews cannot play audio after leaving the player (`adf9284`, `f894dad`).

### Playback, servers and subtitles

- **MaxStream API routing**: phone, TV, and desktop players now route through the standalone MaxStream API, with NetMirror integrated natively on mobile and TV (`7c37414`, `cc8eb9f`).
- **Server and audio improvements**: fast server picker, multi-language audio tracks end-to-end, HLS audio-track enrichment fixes, NetMirror dub switching, and English subtitle auto-selection on server switches (`a97019d`, `dd358b3`, `fd4b12a`, `5384012`).
- **Player stability**: ExoPlayer load-control correction, stop-resume/background playback fixes, audio-service lifecycle protection, biometric activity isolation, recommendations rendering without serial TMDB waits, and player notification thumbnail fixes (`63e8103`, `fa3ceed`, `9258ec6`, `9110706`, `ec1795a`, `4868f01`, `6d44648`).
- **VLC removal**: desktop no longer ships VLC; libmpv is the supported desktop playback path, while mobile and TV use ExoPlayer (`3b0d971`).

### Mobile, search and catalog

- **Mobile reliability**: profile picture restore, avatar icon tree-shaking fix, hero/layout fixes, download-flow guards, and notification poster resolution improvements (`1c8a073`, `e6c0039`, `ced56d8`, `870a922`, `031f70f`, `1883fd5`, `6d44648`).
- **Search and discovery**: recent search filters, trailer autoplay, genre browsing, pull-to-refresh, now-playing notification controls, and faster recommendations (`06b0abc`, `4868f01`).
- **Watchlist/history UI**: completed history is labeled correctly, history refreshes on sync changes, and the mobile watchlist schema now matches TV and desktop (`a3aaa3e`, `45aa9a8`, `3310395`).

### Infrastructure and release

- **Shared-release workflow**: one `v*` tag builds mobile, TV, and desktop assets into a single GitHub release, with version verification across `pubspec.yaml`, TV, desktop, package, and `AppConfig` (`3272299`, `45aa9a8`).
- **Toolchain upgrades**: Flutter 3.47.7, built-in Kotlin, NDK 28, Kotlin 2.3.20, and documented built-in-Kotlin opt-out (`6ce0fd5`, `139e590`).
- **Build coverage**: 32-bit x86 APK variant added across build/updater/update screens, with CI tolerating Flutter emitting no x86 split (`3fbbec2`, `10ac4f3`).
- **CI cleanup**: removed deprecated `android-actions/setup-android`, fixed CI SDK setup, and hardened artifact/release checks (`0ca6b17`, `41d17fb`).
- **Resilient desktop provisioning**: pinned the libmpv LGPL archive with a live GitHub-asset fallback, authenticated API lookup on CI, and download/cache validation so upstream rotating development builds no longer break Windows releases.
- **Repository and dependency maintenance**: updated funding links, Compose BOM/overscroll compatibility, and TV Firebase/material-icons dependencies (`7327735`, `4e21ebd`, `710e68e`, `61f7aa0`, `fbe61fa`).

## 1.7.0+9

> [!NOTE]
> This release adds Viduki as a new streaming server, subtitle customization with cross-device sync, HEVC/H.265 software decode, server auto-switch on failure, and a massive number of stability fixes across mobile and TV. It also introduces the Cloudflare Worker health endpoint and a live server status dashboard on the website.

### What's New

- **Viduki streaming server** — new `VidukiServerProvider` with 4 API servers (`/1/`, `/2/`, `/3/`, `/4/`) for both movies and TV; `VidukiExtractor` uses WebView-based JS injection with fetch/XHR/video interception to resolve streams (`0641735`)
- **Subtitle customization** — cross-device subtitle settings sync via Firebase RTDB; color, size, background opacity, shadow, and font weight now persist and sync between phone and TV (`e5bd18b`, `a81e0ef`, `7579d1f`)
- **HEVC/H.265 software decode** — ExoPlayer decoder fallback enabled on mobile (`beeee27`) and TV (`9e45543`); `video_player_android` fork with `setEnableDecoderFallback(true)` for HEVC playback on devices without hardware support
- **Server auto-switch on Source Error** — TV player automatically tries the next server when a stream fails (`2d3ad97`); mobile skips quality loop and instant-switches to next server (`2888d32`)
- **Mobile quality fallback** — VidLink now falls back from 720p → 480p within the same server before trying the next server (`be0fd7e`, `a7febc3`)
- **Search history** — recent searches saved and displayed on idle search screen (`2366632`)
- **Pull-to-refresh** on home and library screens (`2366632`)
- **Now Playing** indicator in notification with media controls (`2366632`)
- **Genre browsing** screen (`2366632`)
- **Biometric lock** — optional fingerprint/face unlock for the app (`2366632`)
- **Provider health screen** — renamed from Server Health; lists all servers and extractors with live status checks (`1bc5098`, `513e5a4`)
- **VidLink extraction route** — player UI shows whether stream came from Worker, HTTP, or WebView (`3d378fa`)
- **Cloudflare Worker `/health` endpoint** — pings 13 servers + 38 extractors in batches of 15, cached for 5 minutes (`77ce4fc`, `ffa9afb`)
- **Website server status page** — standalone `/status` page with search, filter (All/Online/Offline), auto-refresh, and grouped extractor sections (`maxstream-web`)
- **Website modernized** — animated mesh gradient hero, glassmorphism cards, phone mockup screenshots, scroll-triggered reveals, download dialog with 3 APK variants (`maxstream-web`)
- **VidLink extractor route display** — player shows "Worker" / "HTTP" / "WebView" badge for current stream source (`3d378fa`)
- **VidLove server** registered on TV (`608c55b`)
- **Vidflix extractor** revived via `player.vidflix.club` API (`a4eea58`)
- **Vixcloud extractor** registered (`608c55b`)
- **Continue Watching improvements** — TV watches now appear on mobile recommendations; pull TV history before computing recommendations (`2366632`)

### Bug Fixes

**Video Player & Playback**
- Fix video player crash + continue watching sync (`ad7ac14`)
- Fix `rawUrl` scope error in VidLink HTTP extractor (`a1583f7`)
- Fix HLS streams behind `noon.mooncase.online` proxy (`1490153`)
- Fix VidLink Source error — wrong Referer for hakunaymatata.com streams (`bb9acb9`)
- Fix import logic + Worker hakunaymatata referer (`b2bbc9f`)
- Add `X-Playback-Environment` header to VidLink `/api/b/` requests (`c5684cc`)
- Bypass broken noon proxy for hakunaymatata.com CDN (`c6a966a`)
- Fix mobile next-server `TimeoutException` 15s + dispose race (`9d21c79`)
- Fix mobile server switch stuck + only SW decode Vidlink (`8bd798d`)
- Fix server switch stuck at "Switching to Auto" + fvp Bad state (`5055daf`)
- Fix `VideoFormat.mp4` → other, `String.contains` bool → lowercase (`4a3fb6d`)
- Fix VixSrc/Vixcloud mobile — filter HEVC variants, return best H.264 stream (`a1a635e`, `82492c8`, `1254fe2`)
- Fix TV server discovery timeout too short — Videasy/Vidflix never reached (`1254fe2`)
- Fix TV `onPlayerError` retry with 3x backoff to prevent mid-playback crash (`08c5d4d`)
- Fix TV buffer 300s → 60s (`08c5d4d`)
- Fix VidLink H265 playback on phones: prefer H.264, fix HLS `formatHint` (`6c9ca12`)
- Fix `fvp/nextlib` HEVC SW decode blocking playback start (`cf15075`)
- Fix mobile HLS source errors and expand HEVC URL filtering (`0df160f`)
- Fix `usesCleartextTraffic` + dispose old ExoPlayer before new on server switch (`a7febc3`)
- Fix download: resolve relative HLS variant URIs for Videasy (`057590c`)
- Fix download: whitelist videasy HLS hosts for episode downloads (`0baa57d`)
- Fix VidLink: cap to 720p, fix MIME for proxied mp4 (noon) (`262f8d3`)
- Fix `audio_service` manifest entries and extend `AudioServiceActivity` (`f1d2dc4`)
- Fix `PlaybackState` constructor const removal (`0dcfa6f`)

**TV App**
- Fix TV subtitle settings crash: use `BackHandler` + `Surface` rows pattern (`ea28681`)
- Fix TV subtitle settings D-pad: replace `verticalScroll` Column with `LazyColumn` (`603a6e7`)
- Fix D-pad up/down navigation in TV subtitle settings screen (`50837db`)
- Fix missing imports: `toArgb` and `focusRequester` (`4870b96`)
- Fix 3 TV bugs: back nav, D-pad focus, subtitle color sync (`e5f2fdf`)
- Fix TV subtitle settings sync — UI now reacts to cloud changes (`cbe89e3`)
- Fix TV focus restore + subtitle settings up/down navigation (`08b0b3f`)
- Fix TV subtitle settings — back key nav, cloud sync on startup, player re-reads (`d7c265e`)
- Fix `ServerValue.TIMESTAMP` uppercase, add import + `Map`-based `setValue` (`40e2ae7`, `0590843`)
- Fix `Shadow` `spreadRadius`, `mutableIntStateOf`, TV Firebase deps (`88e678f`)
- Fix Compose `Color.White` for `graphicsLayer` shadow colors (`2725c52`)
- Fix TV exit dialog white focus + mobile notification icons/thumbnails (`1cc199f`)
- Fix TV Details Watchlist → dual push Firebase + Supabase (`ff368ca`)
- Fix TV episode menu: auto-scroll seasons like episodes (`3de7685`)
- Fix TV compile: inline Source Error switch (`c011eae`)
- Fix TV compile: move `switchMedia` before `buildPlayer` (`e4dd4bd`)
- Fix TV compile: `WatchProgress` `appContext`, `runCatching` suspend (`2589cda`)
- Fix TV compile: `WatchProgressRepository.pushWatchProgress` not suspend (`d5779d0`)
- Fix TV StreamExtractor domains to match mobile fixes (`5d8e0b1`)
- Fix TV `About` dialog loads version dynamically via `PackageManager` (`94dd7c6`)
- Fix `_FullListScreen` null check on `setState` after dispose (`1da9fca`)

**Cloud Sync**
- Fix continue watching not updating — timestamp guard on cloud import + refresh after player return (`af4b657`)
- Fix watchlist deletions reconciliation across phone and TV (`9be8eca`)
- Fix Continue Watching sync + Coming Soon duplicates (`d0851d5`)
- Fix Continue Watching racing between Firebase and Supabase (`d6283e8`)
- Fix `CloudSyncRepository.getJson` returns `null` on non-2xx to avoid wiping local data
- Remove Supabase entirely, use RTDB-only sync with auto-delete watched entries (`d497216`)
- Fix `pullFromCloud` `Unit?` return type mismatch (`a521704`)
- Fix unbalanced braces in `CloudSyncRepository` + suspend type inference (`ab025ea`)

**Mobile**
- Fix subtitle sync, mobile auto-install, TV update dialog (`59848ca`)
- Fix mobile subtitle settings to reload when TV pushes changes (`7579d1f`)
- Fix search history, improve notification thumbnails (`03eea58`)
- Fix recommendations after watch + dynamic version in About (`d55a692`)
- Fix `_FullListScreen` null check on `setState` after dispose (`1da9fca`)

**Build & Infrastructure**
- Fix FOSS TV build — conditional Firebase + Kotlin stubs (`ee8325a`)
- Fix remove `google-services.json` decode from FOSS TV build (`51df5ca`)
- Fix `Gradle` property instead of `file-exists` check for Firebase (`8fc0943`)
- Fix enable core library desugaring for `play-services-tasks` (`90e4c29`)
- Fix `org.json` dep conflicts with Firebase under R8 + ProGuard keep rule (`940e9ff`)
- Fix missing import, `audio_service` API, handler type (`bad3cfc`)
- Fix `lastError` `Throwable` to match Throwable catch for WebView OOM (`790731b`)

### Infrastructure

- **Removed VLC entirely** — `flutter_vlc_player` + `libvlc-all` removed; ExoPlayer is now the sole player (`331cfa3`)
- **Removed Supabase** — RTDB-only sync with auto-delete watched entries; simpler, no external dependency (`d497216`)
- **Split-per-abi APK builds** — `maxstream-arm64-v8a.apk`, `maxstream-armeabi-v7a.apk`, `maxstream-x86_64.apk` (`009ba91`)
- **TV build isolated** from mobile + `nextlib` made optional (`f2812c1`)
- **TV `compileSdk` 35 → 36**, `minSdk` 21 → 23 for Media3 1.10.1 (`540d5fc`, `d5c029b`)
- **R8 minify + shrink** enabled for mobile release builds (`fef77e7`)
- **`video_player_android`** fork updated to 2.12.2 (`1872b70`)
- **Cloudflare Worker** health endpoint with batched subrequests (groups of 15) (`77ce4fc`, `ffa9afb`)
- **CI** builds FOSS Universal TV APK (no `google-services.json` needed) (`51df5ca`)
- **ProGuard** keep rule for `R$drawable` resources (`b016773`)
- **Firebase** already-initialized race condition guard (`fc4884d`, `0086432`)
- **Constants** `PREFS`/`KEY_JSON`/`TAG` moved into `SubtitleSettingsRepository` object (`53c909e`)

---

## 1.6.0+8

> [!NOTE]
> This release modernizes mobile Search with Top Searched / Most Watched and voice search, makes Recommendations live after any watch (including TV), adds official Website/GitHub links, and polishes the native TV player (subtitles, focus, watchlist) while hardening stability on both platforms.

### What's New
- **Mobile Search redesign** — idle state shows **Top Searched** (trending) and **Most Watched** (popular) carousels (`Top Searched`/`Most Watched` fetched in parallel with safe fallbacks); unified results screen for **All / Movies / TV Shows / Actors** with `All` aggregating all media types and separate grids for each tab
- **Voice search** — integrated `speech_to_text 6.6.0` with `RECORD_AUDIO` permission, single-pill search bar (no left icon, mic integrated), 30s listen / 5s pause, `ListenMode.search`, filler stripping (`search for`/`find`/`show me`) and 650 ms partial-result debounce that auto-searches while speaking
- **Mobile Recommendations live** — `Because You Watched` now tracks `history.first` (latest movie/episode/season/series) instead of old `isWatched`, clears 30-min cache and refreshes on `CloudSync.historyRevision` + `WatchHistory.localHistoryRevision` + app resume, pulls TV watches before computing so TV binges appear on mobile
- **Actor filmography correctly grouped** — `movie_credits` / `tv_credits` are authoritative; tv credits now open `MaxStreamSeriesScreen` and enforce `media_type`, fixing movies reading as series and vice versa
- **About screen — Website & GitHub** — new `Website` section (`https://maxstreamweb.vercel.app`) with `Icons.language` and `GitHub Repository` section (`https://github.com/TeamMaxStream/MaxStream`) with `Icons.code` in `maxstream_about_screen.dart`
- **TV subtitles upgraded** — manual overlay for VixSrc (header-signed fetch), English auto-select, selection popups with cue count / `failed to load`, and 200 ms lift above playback controls when visible (`PlayerScreen.kt`)
- **TV Home & Details polish** — series/movie release status badges (`Returning/Ended/Cancelled` / `Released/Post Production/To be released`), watchlist counts, and focused Continue Watching caption `S{season} E{episode} · {name}`

### Features
- **Mobile**
  - Modern pill search bar — `1E1E1E`→`232323` gradient, `0.09` border, dual shadows, integrated mic (red when listening, `Listening…` hint) and clear affordance; tabs hidden until searching and replaced by modern pill `ChoiceChips` (`All/Movies/TV Shows/Actors` with animated red pill)
  - `Top Searched` / `Most Watched` use Coming-Soon style cards (`300×220` backdrop + `56×82` poster, gradient, `TV/MOVIE` badge, pill rating, year + 2-line overview) in `152px` horizontal carousels with `12dp` radius/shadow; grid cards enlarged to `0.62` aspect, `10px` spacing, star pill
  - Reusable `AppShimmer` (`lib/widgets/app_shimmer.dart`) — narrow bright glint band (`0.42/0.5/0.58` stops lerped toward white) sweeping at `800 ms` replaces soft `1500 ms` `Shimmer.fromColors` on all 8 loading screens
  - Recommendation rows and series list now show instant cached content while refreshing in background (no full-screen shimmer on every tab return)
  - `WatchHistoryService.localHistoryRevision` (`ValueNotifier`) bumped on every `save` for immediate offline refresh
- **TV (native Kotlin/Compose)**
  - Player OK flow: first OK reveals controls and focuses Play/Pause (no pause), second OK pauses; single activator via `onPreviewKeyEvent` + `focusable()` eliminates pause/resume flicker (`PlayerScreen.kt:1419,1788`)
  - Content rows use `RowDesc` + `RowNavState` with `focusFirstRow`/`onCardKey`, hero debounced at 400 ms, and 18-attempt focus seeding for sidebar→content
  - Continue Watching card emphasizes `S/E · episodeName` in red/bold when focused, and syncs every 30 s + on `historyRevision`
  - Unreleased episodes show `To be released on {date}` badge, are skipped by D-pad, and block `playNext`/`selectMenuOption`
  - `CloudSyncRepository.getJson` returns `null` on non-2xx to avoid wiping local watchlist/history on error; `TvShell` logout now uses `shellNavController`

### Bug Fixes
- **Mobile**
  - Fix `RenderFlex overflowed by 2.0px` fatal on Honor/MagicOS & Android 16 edge-to-edge by clamping `MediaQuery.textScaler` to `0.8–1.3x` in `MaxStreamApp.builder` and demoting `RenderFlex overflowed` to benign in `isBenignError` (`lib/main.dart:140`, `lib/widgets/crash_screen.dart:228`)
  - Fix black homescreen / recommendations / series list caused by sequential `Future.wait` where one TMDB failure blanked all rows — now parallel per-row `runCatching`/`_safe` fallbacks with `WatchProgressRepository`/`RecommendationService` guards (`HomeViewModel.kt:54`, `maxstream_home_screen.dart:52`, `maxstream_recommendations_screen.dart:77`, `maxstream_series_list_screen.dart:34`)
  - Fix `NullSafeMutableLiveData` lint on `HomeViewModel` parallel assignments (`@SuppressLint`)
  - Fix `speech_to_text` `js` version conflict by pinning `6.5.1` (resolves to `6.6.0`) and committing `pubspec.lock`
  - Fix mic dismissing in 2 s — extended to `30s/5s`, `cancelOnError:false`, `ListenMode.search`, filler stripping and partial debounce
  - Fix actor grouping mix-up via enforced `media_type` (`actor_details_screen.dart:337`)
- **TV**
  - Fix subtitle `MM:SS.mmm` 2-part timestamps dropped by old `HH:MM:SS` regex — new `parseSubtitleCues` mirrors Dart `_parseVtt` and decodes entities (`PlayerScreen.kt:148`)
  - Fix VixSrc HLS subtitle fetch requiring stream headers — fallback to stream headers and retry without custom headers, validate `looksLikeSubtitle` (`PlayerScreen.kt:544`)
  - Fix watchlist not syncing old phone items — phone now backfills full local watchlist on `startListening` (`cloud_sync_service.dart:53`)
  - Fix subtitles not appearing at bottom — now auto-select default and surface `failed to load` diagnostics
  - Fix TV app icon/banner, sidebar lag, VidLink header fallback, Firebase idToken expiry, setState-after-dispose, subtitle/menu dedupe, episode focus, shell focus on player return, batch season downloads, HLS audio/subtitles, server picker, `CancellationException`/`HLS OOM` crashes (commits `cb736c1`..`a0e16be`)

## 1.5.0+7

> [!NOTE]
> This release rebuilds the Android TV app as a native Kotlin/Compose experience with a real D-pad remote player, device-code login, cloud sync with your phone, and more stream servers.

### What's New
- Native Kotlin TV app with Jetpack Compose UI, D-pad navigation, and a dedicated ExoPlayer-based player
- Device-code authentication with on-screen keyboard and 3-tab login screen
- Cloud sync: watch history and watchlist sync with your phone in real time over Firestore
- Continue watching with per-episode cover art and automatic next-episode playback
- Season/episode picker with thumbnails, Dart-style episode panel, and autoplay
- Self-update via GitHub releases with in-app download and install

### Features
- Focusable playback controls with auto-scrolling submenus and keyboard shortcuts
- Server and quality switching without restarting playback
- Parallel stream server racing for faster load times
- Pre-flight stream validation with friendly loading messages
- Crash reporting with in-app restart screen
- LMK detection and memory-pressure handling to prevent player crashes
- VidLink and additional stream server support
- Firebase idToken refresh to keep cloud sync alive

### Bug Fixes
- Fix TV app icon and banner not rendering on the Android TV home screen
- Fix continue-watching showing wrong episode and finished items lingering in details
- Fix player focus theft, card bounce, and D-pad navigation across all screens
- Fix device-code login failing with invalid code
- Fix sidebar lag, logo branding, and home focus seeding
- Fix VidLink media header fallback and Mov2Day webview frame promotion
- Fix Firebase idToken expiry silently killing cloud sync
- Fix mobile setState-after-dispose crash in async loads
- Fix player subtitle detection, search keyboard layout, and genre screen loading

## 1.4.0+6

> [!NOTE]
> This release makes downloads significantly more reliable with persistent pause and resume support, expired-link recovery, file integrity checks, cancellation controls, offline subtitles, and clearer player status indicators.

### What's New
- Stream movies and series in the browser with platform-aware web player routing and refreshed MaxStream web branding
- Play web streams without provider ads through a Cloudflare Worker that extracts and proxies signed HLS media
- Use the redesigned TV experience with a modern sidebar, content-focused screens, improved remote focus navigation, and a `media_kit` player
- Download movies, individual episodes, or complete seasons with background processing and MB/GB progress tracking
- Watch downloaded series continuously with offline subtitles and automatic next-episode playback

### Features
- Select VixSrc, VidLink, 2Embed, or Goodstream from the web player's server menu
- Switch web servers without stale iframe or platform-view state carrying over between streams
- Proxy HLS master playlists, variants, segments, encryption keys, and provider headers through signed, CORS-safe Worker URLs
- Fall back to browser-compatible VidLink embeds when direct Worker extraction is unavailable
- Block popup ads at the parent page and suppress embed overlays without sandbox restrictions that break playback
- Select download quality from movie and episode screens
- View download percentage and transferred size in MB or GB
- Pause, resume, persist, and recover partial movie and episode downloads across connection loss and app restarts
- Cancel individual movie or episode downloads and remove their partial files
- Refresh expired signed stream URLs and request headers before resuming paused downloads
- Download subtitles for offline viewing and preserve subtitle metadata in the downloads database
- Adjust subtitle timing offsets when captions are out of sync between providers
- Show download status on movie and episode screens and a green completed checkmark in player controls
- Check GitHub hourly for new releases while preventing duplicate requests, dialogs, and notifications
- Enable Android release minification and resource shrinking with updated ProGuard rules
- Align Flutter and Android release metadata for version-code 5 builds
- Add web deployment configuration and platform-specific native/web video player exports

### Bug Fixes
- Fix TV build errors, default focus, D-pad navigation, and focus traversal across details, genre, search, series, and watchlist screens
- Fix Continue Watching so browser sessions open the web streaming player
- Fix web builds with conditional player imports and browser-safe DOM APIs
- Fix CORS-blocked browser stream checks and add clearer extraction diagnostics
- Fix embedded HLS playback blocked by iframe sandbox and referrer restrictions
- Fix stale web stream URLs, popup handling, reused view types, and unreliable iframe replacement during server changes
- Fix indefinite web loading by using a browser-compatible HTTP client and embed fallback
- Fix the Cloudflare Worker deployment URL and route requests through `maxstream-extractor.maxstream123.workers.dev`
- Fix VixSrc web extraction by resolving API, embed, JavaScript, and playlist stages correctly
- Fix browser playback with signed media URLs and recursive rewriting of HLS playlists and media resources
- Fix web source API build errors after replacing `getEmbedSources()` with the server catalog
- Fix embed-type web results and add CSS ad suppression for fallback embeds
- Fix Goodstream extraction support and correct the Android extractor syntax error
- Fix downloads disappearing after connection errors by retaining them as paused tasks
- Fix downloads disappearing during refresh or completion by retaining active items and rejecting stale asynchronous reloads
- Fix interrupted downloads disappearing after app restarts by persisting pending task metadata
- Fix paused downloads unnecessarily keeping foreground services and wakelocks active
- Fix expired CDN links returning HTTP 403 or 410 by resolving a fresh server URL before resume
- Fix truncated direct files, invalid byte ranges, incomplete HLS playlists, empty or partial segments, and damaged media being marked complete
- Fix corrupted offline playback freezing silently by showing a clear damaged-download error
- Fix fallback server labels so the player shows the actual extractor and originating route
- Fix dead HLS variants reaching the player by validating media segments before playback
- Fix player initialization failures by automatically trying another validated server
- Fix subtitle synchronization controls and keep adjusted captions reactive during playback
- Fix online playback controls so played, buffered, and unbuffered progress are visible while scrubbing remains available
- Fix completed downloads still showing an actionable download button in player controls

## 1.3.0+5

> [!NOTE]
> This release was built faster for a streamlined UX for the user and the download functionality. Download support is now available for movies and series. We are still working to improve streaming functionality.

### What's New
- Download movies directly from the movie details screen
- Download individual episodes from series screen
- Download entire seasons with queued episode processing
- Background download support with foreground service and wakelock
- Download retry logic for failed downloads

### Features
- Movie download button on details screen
- Episode download button on each episode row
- Download Season action for currently selected season
- Foreground service for background downloads
- Wakelock to keep device awake during downloads
- Download retry mechanism for failed downloads

### Bug Fixes
- Fix media download build error by moving local path persistence into download manager

## 1.2.0+4

### What's New
- Server switching capability in the video player
- Grouped series display in Watch History
- Enhanced subtitle support with TTML, ASS/SSA parsers
- Aspect ratio toggle for video playback (fit/stretch/zoom)
- Improved progress bar with better visibility and seek handle
- Community stream extraction support

### Features
- Add server switching in player
- Show media title at top left (movie name for movies, series+episode name for series)
- Implemented grouped series in Watch History
- Harden playback recovery, extend time-based buffering and validate Community streams
- Improve playback resilience with extended Media3 buffering
- Integrate Community stream extraction and stabilize adaptive playback
- Add WebView-based MaxstreamVideo extractor for Cloudflare-protected maxstream.video
- Add changelog display from GitHub release body in update dialog
- Add PrimeSrc WebView link resolution + Voe/Streamtape HTTP extraction
- Add pure HTTP extractors: PrimeSrc → Voe/Streamtape extraction
- Add detailed progress messages to video player for debugging
- Add flutter_inappwebview dependency
- Add GitHub Actions workflow for automated APK builds
- Add Flutter platform files (ios, linux, macos, windows)
- Replicated TV app code to import from 'utils/index.dart' instead of individual utility files
- Removed Netflix-specific features and implemented MaxStream-specific features
- Refactored TV screens to use TvContentCard widget
- Refactor TV widgets for improved responsiveness and animations
- Removed TV-specific code and dependencies
- Removed all files and directories related to a Flutter project on iOS and Windows
- Removed Flutter project files and configurations for a macOS app
- Update minSdk in android/app/build.gradle.kts to use flutter.minSdkVersion
- Refactored TV screens to improve focus and selection functionality
- Added keyboard navigation support to various TV screens
- Added TV D-Pad Navigation mixin and various TV-specific widgets and screens
- Refactor TV app to support multiple device types (phone, TV) and add TV-specific features
- Added TV pairing feature and dependencies
- Updated ad blocking and network security configurations
- Updated code with changes to video player functionality
- Updated code to reflect changes in ad domains, added Peacock and Paramount+ providers, and added haptic feedback to provider selection
- Updated embedded video servers and providers
- Updated code to reflect changes in streaming providers and network security
- Removed unused code and updated imports
- Renamed OnStream to MaxStream in various files
- Updated codebase with various changes, including database schema updates, new features, and refactored code
- Removed FijkPlayer and FilmBoomService, replaced with WebViewFlutter
- Updated video player plugin from video_player to fijkplayer
- Refactor: Get video URL directly from FilmBoom service
- Removed EmbedDiscoveryService and StreamExtractionService, replaced with FilmBoomService for video URL extraction and Chewie for video playback
- Removed Chewie and VideoPlayer dependencies, replaced direct URL extraction with embed URL return
- Added JavaScript extraction for dynamically loaded content and fallback extraction from HTML
- Updated InAppVideoPlayerScreen to use Chewie instead of BetterPlayer
- Refactor InAppVideoPlayerScreen to use BetterPlayer for direct video URLs and maintain existing embed functionality
- Refactor inapp_video_player_screen.dart to update onShouldOverrideUrlLoading and onLoadStop handlers
- Added support for overriding URL loading and creating windows in InAppVideoPlayerScreen
- Added embed future and updated FutureBuilder to use it
- Removed unused code and services: StreamExtractionService, SettingsService, PlayerSettingsUtils, and StreamProvider
- Refactor StreamExtractionService to use direct embed URLs instead of resolving playable URLs
- Removed FIX_SUMMARY.md, STREAM_SERVICE_QUICK_REFERENCE.md, and STREAM_SERVICE_UNIFICATION.md files
- Removed combined stream service and related files, replaced with stream extraction service
- Refactor image cropping and resizing logic
- Refactored code in multiple files, removed unused code, and added new functionality
- Added permissions for USE_CREDENTIALS and GET_ACCOUNTS, updated player settings, and added image picker functionality
- Refactor ad blocking script to only target iframe-based ads and preserve playback scripts
- Delete .github/workflows directory
- Refactor in-app video player to support HLS and embed URLs
- Updated code with various changes across multiple files
- Refactor StreamResolverService to improve extraction strategies and add connection reset functionality
- Update VidSrc.to to VidSrc.me in multiple files
- Update Android app build.gradle.kts and remove google.services.json file
- Add GitHub Actions workflow for Dart CI
- Update keystore properties loading in Android build.gradle.kts
- Added Firebase/Google Services configuration and signing credentials to .gitignore and updated Android build.gradle.kts to load signing credentials from keystore.properties

### Bug Fixes
- Fix VixSrc source errors with HLS segment validation and support VidLink JSON subtitles
- Fix VixSrc ExoPlayer playback by forwarding OkHttp cookies
- Add TTML subtitle parser, fix autoplay overlay race condition, fix VTT parser cue merging
- Fix VixSrc ExoPlayer error with Origin header, add ASS/SSA subtitle parser for VidLink captions
- Fix next episode popup showing immediately when switching episodes, fix VixSrc ExoPlayer source error by using main domain as Referer
- Restore VideoProgressIndicator progress bar from commit 6e2840b
- Fix progress bar: wrap controls in Positioned.fill, improve bar visibility with thicker track, gradient buffer, and seek handle
- Fix subtitle HTTP 404, add aspect ratio toggle (fit/stretch/zoom), improve buffering and loading indicators, remove dead Moviesapi server
- Fix profile delete not-found error, add pre-buffering for smoother HLS playback
- Fix profile upload await, search results scrolling, and back button navigation to home
- Fix missing semicolon in subtitle ValueListenableBuilder return
- Fix subtitle display: ValueNotifier for reactive controls, VTT parser, nested rebuild
- Fix VidsrcRuExtractor: add WebResourceRequest/WebResourceResponse imports, fix return label
- Group subtitles by source server, fix subtitle display, and add source labels to all extractors
- Harden stream extraction: resilient extractServer, multi-route Vidrock/Videasy, VixSrc 410 retry, VidsrcNet subtitles, add Frembed provider
- Fix subtitle 404 by resolving relative URLs to absolute in VidLink and Vidflix extractors
- Stabilize playback, add quality controls and restore watch progress
- Validate extracted streams before initializing playback
- Refactor native stream resolution with provider and extractor registries
- Fix Kotlin: add explicit extension function imports for OkHttp 4.x
- Fix Kotlin build: add okhttp-dnsoverhttps, fix extension function imports
- Complete stream extraction: VixSrc, Vidrock, Vidzee, Videasy, Voe, Streamtape, PrimeSrc + DNS-over-HTTPS
- Fix stream extraction: use direct provider APIs instead of PrimeSrc Cloudflare
- Fix Kotlin build: add OkHttp + org.json deps, fix Pattern.DOTALL
- Replace WebView extractors with native Kotlin OkHttp extractor
- Fix VidLinkExtractor not rendering during loading phase
- Fix provider_preferences table missing for existing users
- Update .gitignore
- Pin flutter_inappwebview to 6.2.0-beta.3 to fix AGP 9 proguard error
- Change Flutter channel from beta to stable
- Switch CI to Flutter beta to fix AGP compatibility with flutter_inappwebview
- Restore working stream extraction: hidden VidLink WebView + native Chewie player
- Fix formatting for flutter_inappwebview dependency
- Replace broken API sources with working VixSrc and Vidrock extractors
- Fix regex syntax errors and unawaited futures in direct_m3u8_service
- Remove WebView fallback, use native player with multiple API sources
- Remove unsupported playedColorAtDragStart from ChewieProgressColors
- Improve video player: fix progress bar visibility, control positioning, and buffering
- Fix provider preference errors: align mismatched provider IDs (Apple TV 192→350, AMC+ 591→526) and add upsert fallback in setProviderPreference
- Stabilize playback and prevent automatic server switching
- Fix playback stability: extract VidLink playlist natively, use desktop UA
- Fix signing: write storePassword/keyAlias/keyPassword to keystore.properties (was key.properties)
- Fix signing: write android/keystore.properties to match build.gradle.kts
- Fix workflow: map secrets to env so conditionals work (google-services + keystore)
- Fix workflow: reference GOOGLE_SERVICES_JSON secret directly so google-services.json is written
- Fix AGP 9 build: upgrade flutter_inappwebview to 6.2.0-beta.3 (proguard-android fix)
- Temporarily disable minification and add proguard rules for flutter_inappwebview compatibility
- Update NDK version to 28.2.13676358 (required by Flutter 3.24)
- Update to JVM 21 and NDK 29.0.13124710
- Update Android configuration: fix Gradle/NDK compatibility and update dependencies
- Fix streaming functionality: update embed sources and improve video extraction

## 1.1.0+3

### Initial Release
- Base functionality with streaming support
