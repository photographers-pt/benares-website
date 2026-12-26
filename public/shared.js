console.log("Complete shared.js loaded");

// =================================
// HEADER CREATION
// =================================

function createHeader() {
  // set by /conta/: only changes the button's word, the server decides who is logged in
  let logged = false;
  try { logged = localStorage.getItem('club-in') === '1'; } catch (e) { /* private mode */ }
  const account = logged ? 'Conta' : 'Entrar';
  return `
    <style>
      nav a.active {
        background-color: rgba(255, 255, 255, 0.15);
        padding: 8px 16px;
        border-radius: 6px;
        backdrop-filter: blur(10px);
        box-shadow: 0 2px 8px rgba(0, 0, 0, 0.2);
      }

      nav img {
        vertical-align: middle;
      }

      /* "THE BAND" stands out in the menu (the text itself stays "The Band") */
      nav a[href="/team/"] { text-transform: uppercase; }
      @media (min-width: 769px) { nav a[href="/team/"] { letter-spacing: 0.06em; } }

      /* log in: icon and word on the left; on phones only the icon, beside the menu button */
      header a.account-btn { position: absolute; left: 1rem; top: 50%; transform: translateY(-50%); display: flex; align-items: center; gap: .5rem; box-sizing: border-box; height: 36px; padding: 0 .85rem 0 .65rem; font: 500 .8rem var(--font-family); color: var(--text-primary); text-decoration: none; border: 1px solid var(--border-strong); border-radius: 6px; }
      header a.account-btn:hover { background: var(--bg-hover); }
      header a.account-btn:focus-visible { outline: 2px solid var(--text-primary); outline-offset: 2px; }
      @media (max-width: 560px) {
        header a.account-btn { left: auto; right: calc(1rem + 36px + .5rem); width: 36px; padding: 0; justify-content: center; }
        header a.account-btn span { position: absolute; width: 1px; height: 1px; overflow: hidden; clip-path: inset(50%); }
      }
    </style>

   <header>
      <a href="/">
        <img src="/media/logo-title-light.png" alt="Club Benares" style="height: 30px;">
      </a>
      <a class="account-btn" href="/conta/">
        <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" aria-hidden="true"><circle cx="12" cy="8" r="4"/><path d="M4 20.5c1.2-4 4.2-6 8-6s6.8 2 8 6"/></svg>
        <span>${account}</span>
      </a>
      <div id="lang-switch" class="lang-switch lang-switch--header" role="group" aria-label="Idioma" translate="no">
        <button type="button" class="lang-opt" data-set-lang="pt" lang="pt" aria-pressed="false">PT</button>
        <button type="button" class="lang-opt" data-set-lang="en" lang="en" aria-pressed="false">EN</button>
        <button type="button" class="lang-opt" data-set-lang="es" lang="es" aria-pressed="false">ES</button>
      </div>
      <button class="nav-toggle" id="nav-toggle" aria-label="Abrir menu" aria-expanded="false">
        <svg class="nav-icon-burger" width="20" height="14" viewBox="0 0 20 14" fill="none" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">
          <rect width="20" height="2" rx="1" fill="currentColor"/>
          <rect y="6" width="20" height="2" rx="1" fill="currentColor"/>
          <rect y="12" width="20" height="2" rx="1" fill="currentColor"/>
        </svg>
      </button>
    </header>

    <nav aria-label="Menu principal" id="main-nav">
      <ul>
        <li><a href="/eventos/">Eventos</a></li>
        <li><a href="/cinemateca/">Cinemateca</a></li>
        <li><a href="/fototeca/">Fototeca</a></li>
        <li><a href="/team/">The Band</a></li>
        <li><a href="/contactos/">Contactos</a></li>
      </ul>
    </nav>
  `;
}

// =================================
// FOOTER CREATION
// =================================

function createFooter() {
  return `
    <style>
      .shadow-toggle-btn:hover {
        background-color: rgba(255, 255, 255, 0.15) !important;
        box-shadow: 0 0 6px rgba(255, 255, 255, 0.1) !important;
        transform: none !important;
      }
      
      nav a.active {
        background-color: rgba(255, 255, 255, 0.15);
        padding: 8px 16px;
        border-radius: 6px;
        backdrop-filter: blur(10px);
        box-shadow: 0 2px 8px rgba(0, 0, 0, 0.2);
      }
    </style>
    <footer>
      <div class="copyright">
        <span>&copy; ${new Date().getFullYear()} Club Benares.</span> <a class="footer-privacy" href="/privacidade/">Privacidade</a>
      </div>
      
      <div class="social-icons">
        <a href="https://www.instagram.com/thebenaresclub" target="_blank" rel="noopener noreferrer" aria-label="Instagram">
          <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
            <rect x="2" y="2" width="20" height="20" rx="5" ry="5"/>
            <path d="M16 11.37A4 4 0 1 1 12.63 8 4 4 0 0 1 16 11.37z"/>
            <line x1="17.5" y1="6.5" x2="17.51" y2="6.5"/>
          </svg>
        </a>
        <a href="mailto:charlie@thebenaresclub.com" aria-label="Email">
          <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
            <rect x="2" y="4" width="20" height="16" rx="2"/>
            <path d="m22 7-8.97 5.7a1.94 1.94 0 0 1-2.06 0L2 7"/>
          </svg>
        </a>
      </div>
    </footer>
  `;
}

// =================================
// LANGUAGE SWITCHER
// =================================

// The language logic (switcher clicks, translating text, data-lang elements,
// persistence, 'langchange' event) lives in /i18n.js with the texts in /i18n-dict.js.
// These helpers are kept for pages that still call them.

const LANGS = ['pt', 'en', 'es'];

function getCurrentLang() {
  return window.i18n ? window.i18n.lang() : (localStorage.getItem('site-lang') || 'pt');
}

function applyLang(lang) {
  if (window.i18n) window.i18n.setLang(lang);
}

// Pages should include /i18n-dict.js and /i18n.js in <head>. If one forgets, load them here
// so the language switcher in the header still works.
function ensureI18n() {
  if (window.i18n) return;
  function load(src, done) {
    var s = document.createElement('script');
    s.src = src;
    s.onload = done;
    document.head.appendChild(s);
  }
  load('/i18n-dict.js', function () { load('/i18n.js'); });
}

// =================================
// NAV TOGGLE FUNCTIONALITY
// =================================

function initializeNavToggle() {
  const toggleBtn = document.getElementById('nav-toggle');
  const nav = document.getElementById('main-nav');

  if (!toggleBtn || !nav) return;

  function isMobile() { return window.innerWidth <= 768; }

  // The icon always stays a burger; state is shown by the menu itself (and aria-expanded/label).
  function openNav() {
    nav.classList.add('active');
    toggleBtn.setAttribute('aria-expanded', 'true');
    toggleBtn.setAttribute('aria-label', 'Fechar menu');
  }

  function closeNav() {
    nav.classList.remove('active');
    toggleBtn.setAttribute('aria-expanded', 'false');
    toggleBtn.setAttribute('aria-label', 'Abrir menu');
  }

  // Small "pop" on every tap (open and close), see .nav-toggle.is-tapped in styles.css
  function pulse() {
    toggleBtn.classList.remove('is-tapped');
    void toggleBtn.offsetWidth; // restart the animation if tapped again quickly
    toggleBtn.classList.add('is-tapped');
  }
  toggleBtn.addEventListener('animationend', function() {
    toggleBtn.classList.remove('is-tapped');
  });

  // Initial state
  if (isMobile()) {
    closeNav();
  } else {
    openNav();
  }

  toggleBtn.addEventListener('click', function() {
    pulse();
    nav.classList.contains('active') ? closeNav() : openNav();
  });

  // Close when a link is tapped on mobile
  nav.querySelectorAll('a').forEach(function(link) {
    link.addEventListener('click', function() {
      if (isMobile()) closeNav();
    });
  });

  // On a phone, a tap outside the header or Escape closes it too
  document.addEventListener('click', function(e) {
    if (isMobile() && !(e.target.closest && e.target.closest('#header-container'))) closeNav();
  });
  document.addEventListener('keydown', function(e) {
    if (e.key !== 'Escape' || !isMobile() || !nav.classList.contains('active')) return;
    if (nav.contains(document.activeElement)) toggleBtn.focus();
    closeNav();
  });

  // Always open on wide screens; closed again when the screen becomes narrow (phone turned upright)
  let wasMobile = isMobile();
  window.addEventListener('resize', function() {
    const mobile = isMobile();
    if (!mobile) openNav();
    else if (!wasMobile) closeNav();
    wasMobile = mobile;
  });
}

// =================================
// SCROLLING
// =================================

// Only <main> scrolls, so the scrolling keys do nothing until something inside it has the focus.
// When nothing has the focus yet, the first of those keys gives it to <main>; the browser then scrolls.
function initializeKeyboardScroll() {
  const main = document.querySelector('main');
  if (!main) return;
  const keys = [' ', 'PageDown', 'PageUp', 'End', 'Home', 'ArrowDown', 'ArrowUp'];

  window.addEventListener('keydown', function(e) {
    if (e.defaultPrevented || e.ctrlKey || e.metaKey || e.altKey || keys.indexOf(e.key) < 0) return;
    const focused = document.activeElement;
    if (focused && focused !== document.body) return;
    if (getComputedStyle(main).overflowY === 'hidden') return; // a window is open
    if (!main.hasAttribute('tabindex')) main.setAttribute('tabindex', '-1');
    main.focus({ preventScroll: true });
  });
}

// On very low screens (a phone on its side) the footer scrolls with the page instead of staying fixed
function initializeLowScreenFooter(footerContainer) {
  const main = document.querySelector('main');
  if (!main || !window.matchMedia) return;
  const low = window.matchMedia('(max-height: 500px)');
  function place() {
    if (low.matches) main.appendChild(footerContainer);
    else if (main.contains(footerContainer)) main.after(footerContainer);
    main.classList.toggle('has-footer', low.matches);
  }
  place();
  if (low.addEventListener) low.addEventListener('change', place);
}

// =================================
// GITHUB STATUS FUNCTIONALITY
// =================================

async function updateGitHubStatus() {
  const owner = "TheBenaresClub";
  const repo = "TheBenaresClub.github.io";
  const toggleBtn = document.getElementById("shadow-toggle");

  if (!toggleBtn) return;

  try {
    // Check for active workflow runs
    const workflowRes = await fetch(`https://api.github.com/repos/${owner}/${repo}/actions/runs?per_page=1`);
    const workflowData = await workflowRes.json();
    
    if (workflowData.workflow_runs && workflowData.workflow_runs.length > 0) {
      const latestRun = workflowData.workflow_runs[0];
      const status = latestRun.status; // queued, in_progress, completed
      const conclusion = latestRun.conclusion; // success, failure, cancelled, etc.
      
      // If workflow is running
      if (status === "queued" || status === "in_progress") {
        toggleBtn.textContent = "Building";
        toggleBtn.classList.add('github-pending');
        toggleBtn.classList.remove('github-success', 'github-failure', 'github-error');
        return;
      }
      
      // If workflow completed
      if (status === "completed") {
        if (conclusion === "success") {
          toggleBtn.textContent = "Online";
          toggleBtn.classList.add('github-success');
          toggleBtn.classList.remove('github-pending', 'github-failure', 'github-error');
        } else if (conclusion === "failure") {
          toggleBtn.textContent = "Failed";
          toggleBtn.classList.add('github-failure');
          toggleBtn.classList.remove('github-pending', 'github-success', 'github-error');
        } else {
          toggleBtn.textContent = "Unknown";
          toggleBtn.classList.remove('github-pending', 'github-success', 'github-failure', 'github-error');
        }
        return;
      }
    }
    
    // No workflows found - assume online
    toggleBtn.textContent = "Online";
    toggleBtn.classList.add('github-success');
    toggleBtn.classList.remove('github-pending', 'github-failure', 'github-error');
    
  } catch (err) {
    console.error("Error fetching GitHub status:", err);
    toggleBtn.textContent = "Error";
    toggleBtn.classList.add('github-error');
    toggleBtn.classList.remove('github-pending', 'github-success', 'github-failure');
  }
}

// =================================
// SHADOW TOGGLE FUNCTIONALITY
// =================================

let shadowsEnabled = false; // Shadows OFF by default

function toggleBoxShadows() {
  const allElements = document.querySelectorAll('*');
  const toggleBtn = document.getElementById('shadow-toggle');
  const debugItems = document.querySelectorAll('[data-debug="true"]');
  
  if (shadowsEnabled) {
    // Turn OFF shadows and hide debug items
    shadowsEnabled = false;
    
    allElements.forEach(element => {
      element.style.boxShadow = 'none';
    });
    
    debugItems.forEach(item => {
      item.style.display = 'none';
    });
    
    // Update button - keep status text
    toggleBtn.classList.add('shadows-off');
  } else {
    // Turn ON shadows and show debug items
    shadowsEnabled = true;
    
    // Apply shadows
    applyRandomBoxShadows();
    
    debugItems.forEach(item => {
      item.style.display = '';
    });
    
    // Update button - keep status text
    toggleBtn.classList.remove('shadows-off');
  }
}

// =================================
// RANDOM COLORED BOX SHADOWS
// =================================

function generateRandomColor() {
  const hue = Math.floor(Math.random() * 360);
  const saturation = Math.floor(Math.random() * 40) + 60;
  const lightness = Math.floor(Math.random() * 30) + 60;
  const alpha = (Math.random() * 0.4) + 0.3;
  
  return `hsla(${hue}, ${saturation}%, ${lightness}%, ${alpha})`;
}

function applyRandomBoxShadows() {
  if (!shadowsEnabled) return;
  
  const allElements = document.querySelectorAll('*');
  
  allElements.forEach(element => {
    const randomColor = generateRandomColor();
    const shadowBlur = Math.floor(Math.random() * 8) + 2;
    const offsetX = (Math.random() - 0.5) * 4;
    const offsetY = (Math.random() - 0.5) * 4;
    
    element.style.boxShadow = `${offsetX}px ${offsetY}px ${shadowBlur}px ${randomColor}`;
  });
}

// =================================
// PAGE INITIALIZATION
// =================================

document.addEventListener('DOMContentLoaded', function() {

  // Insert header
  const headerContainer = document.getElementById('header-container');
  if (headerContainer) {
    headerContainer.innerHTML = createHeader();
    initializeNavToggle();
    ensureI18n();
  }

  initializeKeyboardScroll();

  // Highlight current page — never highlight anything on home "/"
  const currentPath = window.location.pathname;
  if (currentPath !== '/') {
    document.querySelectorAll('#main-nav a').forEach(link => {
      const href = link.getAttribute('href');
      if (href && href !== '/' && currentPath.startsWith(href)) {
        link.classList.add('active');
      }
    });
  }

  // Insert footer
  const footerContainer = document.getElementById('footer-container');
  if (footerContainer) {
    console.log("Footer container found, inserting footer");
    footerContainer.innerHTML = createFooter();
    initializeLowScreenFooter(footerContainer);
    
    // Add toggle functionality
    const toggleBtn = document.getElementById('shadow-toggle');
    if (toggleBtn) toggleBtn.addEventListener('click', toggleBoxShadows);
    updateGitHubStatus();
    setInterval(updateGitHubStatus, 60000);
  }
});
