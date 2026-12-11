# 🛠️ PeriodicaX / Periodica 3D — Project Accounts, Infrastructure & Developer Guide

> **Scope:** Strictly **PeriodicaX / Periodica 3D (`Periodica-Web` & `com.periodica.app`)** accounts, service identifiers, hosting targets, billing SKUs, automation emails, and build/deployment workflows.
> **Security Note:** Never store raw passwords, Gmail App Passwords, OAuth tokens, or API secret values in this document or commit them to Git. Credentials belong strictly in local `.env` (gitignored), local CLI auth stores, or GitHub Actions Secrets.

---

## 🔑 1. Project Accounts, Emails & Service Identifiers

| Service / Platform | Account / Email | Identifier / Resource | Notes & Dashboard |
| :--- | :--- | :--- | :--- |
| **Primary Admin / Owner Email** | `vijayvishwakarma2532002@gmail.com` | Owner of Firebase, GA4, GSC, Git commits | Bind locally via `firebase login:use vijayvishwakarma2532002@gmail.com` *(never switch this folder to `vijay.americavpn@gmail.com`, which belongs to unrelated projects)* |
| **Public Support & Contact Email** | `periodicax.support@gmail.com` | In-app support, privacy policy, citations, feedback | Referenced in `src/js/00_config.js`, `src/index.html`, `src/js/02_main.js`, `privacy.html` |
| **Blogger Bot Sender Gmail** | `thirdparty597@gmail.com` | SMTP SSL (`smtp.gmail.com:465`) | Uses App Password in `GMAIL_APP_PASSWORD` secret / local gitignored `blogger_bot/.env` |
| **Blogger Target Mail-to-Blog** | `thirdparty597.PostBlog@blogger.com` | Secret Word key: `BLOGGER_SECRET_WORD` | Automated daily SEO posts via `.github/workflows/daily_blog_post.yml` |
| **GitHub Actions Bot Identity** | `bot@periodica.app` | Git user: `Periodica-Blogger-Bot` | Auto-commits `blogger_bot/data/blog_history.json` (`[skip ci]`) |
| **GitHub Account & Repository** | `Vijay-1010110` (`vijayvishwakarma2532002@gmail.com`) | `Vijay-1010110/Periodic-Table` | [github.com/Vijay-1010110/Periodic-Table](https://github.com/Vijay-1010110/Periodic-Table) |
| **Firebase Hosting (Primary Web)** | `vijayvishwakarma2532002@gmail.com` | Project: `PeriodicaX` (`periodica-x-app`, `#1022290305270`) | Live URL: [https://periodica-x-app.web.app](https://periodica-x-app.web.app) |
| **GitHub Pages (Secondary / Legal)** | `Vijay-1010110` | Branch: `main` / `gh-pages` (legal & privacy) | Live URL: [https://vijay-1010110.github.io/Periodic-Table/](https://vijay-1010110.github.io/Periodic-Table/) |
| **Google Play Store (Android App)** | Developer: `Vijay-1010110` | Package ID: `com.periodica.app` (`Periodica 3D: Periodic Table`) | [Google Play Listing](https://play.google.com/store/apps/details?id=com.periodica.app) |
| **Privacy Policy & Terms** | `periodicax.support@gmail.com` | `/privacy.html`, `/terms.html` + `https://periodica-3d.web.app/privacy-policy` | COPPA-safe offline-first policy; also copied to `public/` by `build.py` |
| **Google Analytics 4 (GA4 — Web-Only)** | `vijayvishwakarma2532002@gmail.com` | Measurement ID: `G-4EN5NFDF90` | [analytics.google.com](https://analytics.google.com/) — loaded solely in Web via `src/js/27_web_analytics_seo.js` (skipped on Android native) |
| **Google Search Console (GSC)** | `vijayvishwakarma2532002@gmail.com` | Meta: `ZbZNjpiUNBseMfcBvLLECTlBmqwCRTB-NCTmpHa0e70` & File: `google6b7d837ae23a3082.html` | Sitemap: `https://periodica-x-app.web.app/sitemap.xml`; Play App Indexing link to `com.periodica.app` |
| **Google AdMob / AdSense** | *(Disabled / Placeholder)* | `features.enableAds: false`, `admob.isTesting: true`, `ads.txt` (`pub-YOUR_ADSENSE_ID_HERE`) | App & Web currently run 100% ad-free (`src/js/00_config.js`) |
| **Google Play Billing / Entitlements** | `com.periodica.app` | Entitlement: `periodica_pro` (`periodica_is_pro`) | SKUs: `periodica_pro_lifetime`, `periodica_pro_monthly`, `periodica_pro_annual`, `periodica_remove_ads` |
| **Bing / Yandex / Microsoft Clarity** | *(Pending Setup)* | Placeholders in root `index.html` (`YOUR_*_ID_HERE`) | Configure when webmaster properties are verified |

---

## 📱 2. Platform Behavior & Play Store Web Gating Rules

Platform detection is handled in `src/js/13_platform.js`, billing in `src/js/20_pro_billing.js`, and Android Web gating in `src/js/26_android_app_gate.js`:

1. **Desktop Browsers & iOS Safari/Web (`!isAndroidWeb && !isNative`)**:
   - 100% free with all 8 modules unlocked (`isProUser()` returns `true`), no Paywall, no Google Play redirect, and no Google Play rating modal.
2. **Android Mobile Web Browsers (`isAndroidWeb === true`, strictly `!isIOS && !isNative`)**:
   - **Initial Open**: Automatically redirects once per tab session (`sessionStorage` key `periodica_android_play_redirected` + `window.name` fallback) to `https://play.google.com/store/apps/details?id=com.periodica.app` using `history.pushState` + `window.location.href` so browser history preserves the site.
   - **Returning Back from Play Store**: Does not loop-redirect; displays the persistent Google Play top banner and locks the browser strictly to the **Property Interface** tab (`main`) and **Category** view (`category`).
   - **Blocked Tabs / Views**: Attempting to open other tabs (`electrons`, `isotopes`, `compounds`, `reactions`, `crystals`, `compare`, `quiz`, `simulations`), switch heatmaps/views (`setTableProperty`, `.prop-item`, `#table-type-modal`, hash routes), or toggle 32-column layout opens `#android-app-modal` linking to Google Play.
3. **Native Android App (`com.periodica.app` via Capacitor)**:
   - Uses Google Play In-App Billing (`periodica_pro_lifetime` etc.) and native bridges in `android/` (do **not** modify `android/` from web-only tasks).

---

## 🌐 3. External Data Sources, CSP & Automation Workflows

- **Approved External Domains (`src/index.html` CSP)**:
  - Wikipedia API/Embeds: `https://en.wikipedia.org`, `https://*.wikipedia.org`
  - PubChem Chemistry API: `https://pubchem.ncbi.nlm.org`
  - Google Fonts (non-blocking load): `https://fonts.googleapis.com`, `https://fonts.gstatic.com`
  - GitHub Raw Assets: `https://raw.githubusercontent.com`, `https://*.githubusercontent.com`
  - Google Analytics 4 (GA4): `https://www.googletagmanager.com`, `https://www.google-analytics.com`, `https://*.google-analytics.com`, `https://*.analytics.google.com` (Measurement ID `G-4EN5NFDF90`, Web-only via `src/js/27_web_analytics_seo.js`)
  - Remote App Config Placeholder: `https://api.periodica.app`
- **Automated Daily Blogger Workflow (`.github/workflows/daily_blog_post.yml`)**:
  - Schedule: `0 4 * * *` (09:30 AM IST daily) + manual `workflow_dispatch`.
  - GitHub Actions Secrets used: `BLOGGER_SENDER_EMAIL`, `GMAIL_APP_PASSWORD`, `BLOGGER_SECRET_WORD`, `BLOGGER_TARGET_EMAIL`, `PLAY_STORE_URL`.
  - Local script directory: `blogger_bot/` (`periodica_blogger_bot.py`, `periodica-blogger-bot.js`, `data/blog_history.json`).
- **PWA / Service Worker (`sw.js`)**:
  - Network-first for HTML documents/navigation (`CACHE_NAME` bumped on releases, e.g. `periodicaX-v4.5.2`); cache-first with network fallback for static assets.

---

## 🏗️ 4. Codebase Architecture & Build Pipeline

Never edit compiled `public/index.html` directly — edit files inside `src/` and bundle via Python.

```text
Periodica-Web/
├── src/
│   ├── index.html                  # Source HTML template, modals & CSP
│   ├── css/
│   │   ├── 01_base.css             # Core design system & responsive layouts
│   │   └── 02_simulations.css      # Simulation Lab styles
│   └── js/
│       ├── 00_config.js            # AppConfig (bundleId, emails, AdMob/Billing/Update flags)
│       ├── 01_data.js              # 118 Elements dataset
│       ├── 02_main.js              # Grid rendering, property heatmaps, view & hash routing
│       ├── 03_orbitals.js          # Three.js 3D Quantum Orbitals
│       ├── 04_isotopes_data.js     # Nuclear isotopes dataset
│       ├── 05_isotopes.js          # Isotopes view & decay simulator
│       ├── 06_compounds_data.js    # Chemical compounds dataset
│       ├── 07_compounds.js         # 3D Molecular Compounds
│       ├── 08_reactions.js         # Equation balancer & enthalpy
│       ├── 09_crystals_data.js     # Crystal lattice data
│       ├── 10_crystals.js          # 3D Bravais unit cells
│       ├── 11_compare.js           # Dual Element Comparator
│       ├── 12_quiz.js              # Mastery Quiz
│       ├── 13_platform.js          # Platform detection (isNative, isIOS, isAndroidWeb)
│       ├── 14_native_services.js   # Native ads/haptics/billing bridges
│       ├── 15_perf_debugger.js     # Performance diagnostics
│       ├── 16_wasm_engine.js       # Simulation compute helpers
│       ├── 17_canvas_grid.js       # High-DPI Canvas periodic table renderer
│       ├── 18_mcp_bridge.js        # MCP tooling bridge
│       ├── 19_legend_concepts.js   # Legend anatomy & chemical classification guides
│       ├── 20_pro_billing.js       # Platform-aware Pro/Free & Play Billing logic
│       ├── 21_environment_pressure_sim.js
│       ├── 22_chain_reaction_sim.js
│       ├── 23_decay_particle_sim.js
│       ├── 24_molecule_physics_sim.js
│       ├── 25_simulation_controls.js
│       ├── 26_android_app_gate.js  # Android web Play Store redirect & Property/Category gate
│       └── 27_web_analytics_seo.js # Web-only GA4 (G-4EN5NFDF90), Core Web Vitals, Share, PWA Install & Keyboard Shortcuts
├── build.py                        # Bundles src/ -> public/index.html & copies static assets
├── public/                         # Firebase Hosting deploy output
├── .firebaserc / firebase.json     # Firebase config -> periodica-x-app
├── sw.js / manifest.json           # Service worker & PWA manifest
├── robots.txt / sitemap.xml        # Search engine directives (periodica-x-app.web.app)
├── privacy.html / terms.html       # Legal docs
└── DEVELOPER_DOCS.md               # PeriodicaX project accounts & infra doc (this file)
```

---

## 🚀 5. Build & Deploy Commands

### Build Web Bundle
```powershell
python build.py
```

### Deploy to Firebase Hosting (`periodica-x-app`)
Ensure Firebase CLI uses the PeriodicaX account in this directory (so other folders' Firebase accounts stay isolated):
```powershell
firebase login:use vijayvishwakarma2532002@gmail.com
firebase deploy --only hosting
```

### Push to GitHub (`origin/main`)
```powershell
git push origin main
```

---

## 🔗 6. Portable Deep-Linking & Hash Routing Reference

| Relative Deep Link | Destination | Example URL (`periodica-x-app.web.app`) |
| :--- | :--- | :--- |
| `./#main` / `./#properties` | Property Interface (Main Table) | `https://periodica-x-app.web.app/#main` |
| `./#electrons` / `./#orbitals` | 3D Electron Orbitals View | `https://periodica-x-app.web.app/#electrons` |
| `./#isotopes` | Isotopes & Decay Simulator | `https://periodica-x-app.web.app/#isotopes` |
| `./#compounds` | 3D Molecular Compounds | `https://periodica-x-app.web.app/#compounds` |
| `./#reactions` | Chemical Reactions Balancer | `https://periodica-x-app.web.app/#reactions` |
| `./#crystals` | 3D Crystal Lattices | `https://periodica-x-app.web.app/#crystals` |
| `./#compare` | Dual Element Comparator | `https://periodica-x-app.web.app/#compare` |
| `./#quiz` | Interactive Chemistry Quiz | `https://periodica-x-app.web.app/#quiz` |
| `./#simulations` / `./#simlab` | 3D Simulation Lab | `https://periodica-x-app.web.app/#simulations` |
| `./#electrons?z=29` | Deep Link to Tab + Element | `https://periodica-x-app.web.app/#electrons?z=29` |
| `./#78` / `./#Au` / `./#element-carbon` | Element Detail Card | `https://periodica-x-app.web.app/#Au` |
| `./#isotope-carbon` | Isotope Decay Modal | `https://periodica-x-app.web.app/#isotope-carbon` |
| `./#electronegativity` | Property Heatmap View | `https://periodica-x-app.web.app/#electronegativity` |

---

## 📊 7. Web-Only Analytics, SEO & Power Tools (`27_web_analytics_seo.js`)

- **Isolation Guarantee:** Strictly disabled inside Capacitor / native Android (`window.Platform?.isNative` / `Capacitor.isNativePlatform()`), keeping `android/` 100% clean and COPPA/Play Store compliant.
- **Tracked GA4 Events (`G-4EN5NFDF90`):** `page_view`, `tab_view`, `select_element`, `select_property_heatmap`, `search_element`, `android_play_store_click`, `web_share_deeplink`, `pwa_*`, and `web_vitals_summary` (`LCP`, `FCP`, `CLS`).
- **Web User Tools:** Top-nav **Share / Copy Deep Link** (`🔗`), Settings **Install Web App** PWA prompt, and Desktop keyboard shortcuts (`/` search focus, `ArrowLeft`/`ArrowRight` step `Z±1`, `Esc` dismiss).
