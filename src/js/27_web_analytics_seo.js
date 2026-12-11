/**
 * Web-Only Analytics (GA4), Core Web Vitals, Deep-Link Share, PWA Install & Keyboard Shortcuts
 * Strictly skips execution inside Capacitor / native Android/iOS app wrappers.
 */
(function () {
    'use strict';

    function isNativeRuntime() {
        try {
            if (window.Platform && window.Platform.isNative) return true;
            if (typeof window.Capacitor !== 'undefined' && typeof window.Capacitor.isNativePlatform === 'function' && window.Capacitor.isNativePlatform()) {
                return true;
            }
            if (window.location && (window.location.protocol === 'capacitor:' || window.location.protocol === 'file:')) {
                return true;
            }
        } catch (e) {}
        return false;
    }

    if (isNativeRuntime()) {
        window.WebAnalytics = { enabled: false, track: function () {} };
        return;
    }

    const GA_MEASUREMENT_ID = 'G-4EN5NFDF90';
    let gaInitialized = false;

    function initGoogleAnalytics() {
        if (gaInitialized) return;
        gaInitialized = true;

        try {
            window.dataLayer = window.dataLayer || [];
            window.gtag = window.gtag || function () { window.dataLayer.push(arguments); };
            window.gtag('js', new Date());

            const isLocalPreview = /^(localhost|127\.0\.0\.1)$/i.test(window.location.hostname || '');
            window.gtag('config', GA_MEASUREMENT_ID, {
                anonymize_ip: true,
                transport_type: 'beacon',
                debug_mode: isLocalPreview,
                send_page_view: true,
                app_name: 'PeriodicaX Web',
                app_version: (window.AppConfig && window.AppConfig.appVersion) ? window.AppConfig.appVersion : '4.5.3'
            });

            if (!document.querySelector('script[src*="googletagmanager.com/gtag/js"]')) {
                const s = document.createElement('script');
                s.async = true;
                s.src = 'https://www.googletagmanager.com/gtag/js?id=' + encodeURIComponent(GA_MEASUREMENT_ID);
                document.head.appendChild(s);
            }
        } catch (e) {
            console.warn('GA4 init skipped:', e);
        }
    }

    function trackEvent(eventName, params) {
        if (isNativeRuntime()) return;
        try {
            if (typeof window.gtag === 'function') {
                window.gtag('event', eventName, Object.assign({ platform: window.isAndroidWeb ? 'android_web' : 'desktop_ios_web' }, params || {}));
            }
        } catch (e) {}
    }

    window.WebAnalytics = {
        enabled: true,
        measurementId: GA_MEASUREMENT_ID,
        track: trackEvent
    };

    // Core Web Vitals lightweight telemetry (sent once on pagehide / hidden)
    function initWebVitalsTelemetry() {
        if (typeof PerformanceObserver === 'undefined') return;
        const vitals = { lcp: null, cls: 0, fcp: null };
        let sent = false;

        try {
            new PerformanceObserver((list) => {
                const entries = list.getEntries();
                if (entries.length > 0) vitals.lcp = Math.round(entries[entries.length - 1].startTime);
            }).observe({ type: 'largest-contentful-paint', buffered: true });
        } catch (e) {}

        try {
            new PerformanceObserver((list) => {
                for (const entry of list.getEntries()) {
                    if (!entry.hadRecentInput) vitals.cls += entry.value;
                }
            }).observe({ type: 'layout-shift', buffered: true });
        } catch (e) {}

        try {
            new PerformanceObserver((list) => {
                for (const entry of list.getEntries()) {
                    if (entry.name === 'first-contentful-paint') vitals.fcp = Math.round(entry.startTime);
                }
            }).observe({ type: 'paint', buffered: true });
        } catch (e) {}

        const flushVitals = () => {
            if (sent) return;
            sent = true;
            if (vitals.lcp !== null || vitals.fcp !== null) {
                trackEvent('web_vitals_summary', {
                    lcp_ms: vitals.lcp,
                    fcp_ms: vitals.fcp,
                    cls_x1000: Math.round(vitals.cls * 1000)
                });
            }
        };

        document.addEventListener('visibilitychange', () => {
            if (document.visibilityState === 'hidden') flushVitals();
        }, { passive: true });
        window.addEventListener('pagehide', flushVitals, { passive: true });
    }

    // Wrap key UI navigation & interaction hooks cleanly after DOMContentLoaded
    function bindAnalyticsHooks() {
        if (typeof window.switchView === 'function' && !window.switchView.__gaWrapped) {
            const origSwitchView = window.switchView;
            const wrappedSwitchView = function (viewId, updateHash, pushHistory) {
                const res = origSwitchView.apply(this, arguments);
                const cleanView = (viewId === 'main') ? 'properties' : viewId;
                trackEvent('tab_view', { tab_name: cleanView });
                try {
                    if (typeof window.gtag === 'function') {
                        window.gtag('event', 'page_view', {
                            page_title: document.title,
                            page_location: window.location.href,
                            page_path: '/#' + cleanView
                        });
                    }
                } catch (e) {}
                return res;
            };
            wrappedSwitchView.__gaWrapped = true;
            window.switchView = wrappedSwitchView;
        }

        if (typeof window.selectElement === 'function' && !window.selectElement.__gaWrapped) {
            const origSelect = window.selectElement;
            const wrappedSelect = function (z, isUserClick) {
                const res = origSelect.apply(this, arguments);
                if (isUserClick && z) {
                    const el = (typeof window.getElementByNumber === 'function') ? window.getElementByNumber(z) : null;
                    trackEvent('select_element', {
                        atomic_number: z,
                        element_symbol: el ? el.symbol : String(z),
                        active_view: typeof window.currentView !== 'undefined' ? window.currentView : 'main'
                    });
                }
                return res;
            };
            wrappedSelect.__gaWrapped = true;
            window.selectElement = wrappedSelect;
        }

        if (typeof window.setTableProperty === 'function' && !window.setTableProperty.__gaWrapped) {
            const origProp = window.setTableProperty;
            const wrappedProp = function (prop) {
                const res = origProp.apply(this, arguments);
                if (prop) trackEvent('select_property_heatmap', { property_key: String(prop) });
                return res;
            };
            wrappedProp.__gaWrapped = true;
            window.setTableProperty = wrappedProp;
        }

        // Track Android Web -> Google Play conversion actions
        document.addEventListener('click', (e) => {
            const playLink = e.target && e.target.closest('a[href*="play.google.com/store/apps/details"]');
            if (playLink) {
                trackEvent('android_play_store_click', { source_id: playLink.id || 'banner_or_modal' });
            }
        }, true);

        // Track debounced element search usage
        let searchTimer = null;
        document.addEventListener('input', (e) => {
            const inp = e.target;
            if (!inp || (!inp.classList.contains('element-search-input') && inp.id !== 'top-search')) return;
            const q = (inp.value || '').trim();
            if (q.length < 2) return;
            clearTimeout(searchTimer);
            searchTimer = setTimeout(() => {
                trackEvent('search_element', { search_term: q.slice(0, 40), input_id: inp.id || 'search' });
            }, 900);
        }, { passive: true });
    }

    // ==================== WEB TOOLS: DEEP-LINK SHARE, PWA INSTALL & KEYBOARD SHORTCUTS ====================

    function buildDeepLinkUrl() {
        const base = window.location.origin + window.location.pathname;
        let viewSlug = 'properties';
        try {
            const activeTab = document.querySelector('.nav-btn.active');
            const dv = activeTab ? activeTab.getAttribute('data-view') : null;
            if (dv && dv !== 'main') viewSlug = dv;
        } catch (e) {}

        let zParam = '';
        try {
            const selCell = document.querySelector('.view-mode.active .element-cell.selected');
            const z = selCell ? selCell.getAttribute('data-z') : null;
            if (z) zParam = '?z=' + encodeURIComponent(z);
        } catch (e) {}

        return `${base}#${viewSlug}${zParam}`;
    }

    async function shareCurrentElementOrView() {
        const url = buildDeepLinkUrl();
        const title = document.title || 'PeriodicaX - 3D Periodic Table';
        const text = 'Explore interactive 3D elements, orbitals, and chemistry on PeriodicaX:';

        trackEvent('web_share_deeplink', { url: url });

        if (navigator.share) {
            try {
                await navigator.share({ title, text, url });
                return;
            } catch (e) {
                if (e && e.name === 'AbortError') return;
            }
        }

        try {
            if (navigator.clipboard && navigator.clipboard.writeText) {
                await navigator.clipboard.writeText(url);
                if (typeof window.showToast === 'function') {
                    window.showToast('🔗 Share link copied to clipboard!');
                }
                return;
            }
        } catch (e) {}

        // Fallback copy prompt
        try {
            const ta = document.createElement('textarea');
            ta.value = url;
            ta.style.position = 'fixed';
            ta.style.opacity = '0';
            document.body.appendChild(ta);
            ta.select();
            document.execCommand('copy');
            document.body.removeChild(ta);
            if (typeof window.showToast === 'function') {
                window.showToast('🔗 Link copied!');
            }
        } catch (e) {}
    }
    window.shareCurrentElementOrView = shareCurrentElementOrView;

    // PWA Install Prompt Management (Desktop / Non-Android Web)
    let deferredInstallPrompt = null;

    function refreshPwaInstallUI() {
        const btn = document.getElementById('web-install-pwa-btn');
        if (!btn) return;
        const isStandalone = window.matchMedia && window.matchMedia('(display-mode: standalone)').matches;
        if (deferredInstallPrompt && !isStandalone && !window.isAndroidWeb) {
            btn.style.display = 'flex';
        } else {
            btn.style.display = 'none';
        }
    }

    window.addEventListener('beforeinstallprompt', (e) => {
        if (isNativeRuntime() || window.isAndroidWeb) return;
        e.preventDefault();
        deferredInstallPrompt = e;
        refreshPwaInstallUI();
        trackEvent('pwa_install_available');
    });

    window.addEventListener('appinstalled', () => {
        deferredInstallPrompt = null;
        refreshPwaInstallUI();
        trackEvent('pwa_installed');
        if (typeof window.showToast === 'function') {
            window.showToast('✅ PeriodicaX Web App installed!');
        }
    });

    async function installPeriodicaPWA() {
        if (!deferredInstallPrompt) {
            if (typeof window.showToast === 'function') {
                window.showToast('💡 Use your browser address bar menu to install PeriodicaX as an app.');
            }
            return;
        }
        try {
            deferredInstallPrompt.prompt();
            const choice = await deferredInstallPrompt.userChoice;
            trackEvent('pwa_install_choice', { outcome: choice ? choice.outcome : 'unknown' });
            deferredInstallPrompt = null;
            refreshPwaInstallUI();
        } catch (e) {}
    }
    window.installPeriodicaPWA = installPeriodicaPWA;

    // Desktop Keyboard Shortcuts (/, Esc, ArrowLeft / ArrowRight)
    function initDesktopKeyboardShortcuts() {
        document.addEventListener('keydown', (e) => {
            if (isNativeRuntime()) return;
            const activeTag = document.activeElement ? document.activeElement.tagName : '';
            const isTyping = activeTag === 'INPUT' || activeTag === 'TEXTAREA' || activeTag === 'SELECT' || (document.activeElement && document.activeElement.isContentEditable);

            if (e.key === '/' && !isTyping && !e.ctrlKey && !e.metaKey && !e.altKey) {
                const activeSearch = document.querySelector('.view-mode.active .element-search-input') || document.getElementById('top-search');
                if (activeSearch && activeSearch.offsetParent !== null) {
                    e.preventDefault();
                    activeSearch.focus();
                    activeSearch.select();
                }
                return;
            }

            if (e.key === 'Escape') {
                if (typeof window.NavigationManager !== 'undefined' && typeof window.NavigationManager.handleBackButton === 'function') {
                    window.NavigationManager.handleBackButton();
                }
                if (typeof window.clearLegendHighlightingForce === 'function') {
                    window.clearLegendHighlightingForce();
                }
                return;
            }

            if ((e.key === 'ArrowRight' || e.key === 'ArrowLeft') && !isTyping && !e.ctrlKey && !e.metaKey && !e.altKey) {
                const activeViewEl = document.querySelector('.view-mode.active');
                if (!activeViewEl) return;
                const vid = activeViewEl.id;
                if (vid !== 'view-main' && vid !== 'view-electrons' && vid !== 'view-isotopes') return;

                const selCell = activeViewEl.querySelector('.element-cell.selected');
                const curZ = selCell ? parseInt(selCell.getAttribute('data-z'), 10) : 0;
                const nextZ = e.key === 'ArrowRight' ? Math.min(118, (curZ || 0) + 1) : Math.max(1, (curZ || 2) - 1);
                if (nextZ >= 1 && nextZ <= 118 && typeof window.selectElement === 'function') {
                    e.preventDefault();
                    window.selectElement(nextZ, true, true);
                }
            }
        });
    }

    // Initialize cleanly
    function boot() {
        initGoogleAnalytics();
        initWebVitalsTelemetry();
        bindAnalyticsHooks();
        refreshPwaInstallUI();
        initDesktopKeyboardShortcuts();
    }

    if (document.readyState === 'loading') {
        document.addEventListener('DOMContentLoaded', boot);
    } else {
        boot();
    }
})();
