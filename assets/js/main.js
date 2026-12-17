/**
 * assets/js/main.js - Academic Website Runtime
 * Light Mode Default, Google Translate (PT <-> EN), Robust Academic Tools
 */

(function () {
  'use strict';

  // Armazenamento local protegido: em alguns navegadores (cookies bloqueados, modo privado)
  // acessar localStorage lança exceção, e sem esta proteção o site inteiro ficaria sem JavaScript.
  const store = {
    get(key) {
      try { return localStorage.getItem(key); } catch (e) { return null; }
    },
    set(key, value) {
      try { localStorage.setItem(key, value); } catch (e) { /* sem persistência */ }
    }
  };

  // ========================================================
  // 1. THEME ENGINE (LIGHT MODE IS DEFAULT)
  // ========================================================
  const themeToggleBtn = document.getElementById('theme-toggle');
  const savedTheme = store.get('site_theme');

  if (savedTheme === 'dark') {
    document.body.classList.add('dark');
  } else {
    document.body.classList.remove('dark');
  }

  if (themeToggleBtn) {
    themeToggleBtn.addEventListener('click', () => {
      document.body.classList.toggle('dark');
      const isDark = document.body.classList.contains('dark');
      store.set('site_theme', isDark ? 'dark' : 'light');
      const giscusFrame = document.querySelector('iframe.giscus-frame');
      if (giscusFrame && giscusFrame.contentWindow) {
        giscusFrame.contentWindow.postMessage(
          { giscus: { setConfig: { theme: isDark ? 'dark_dimmed' : 'light' } } },
          'https://giscus.app'
        );
      }
    });
  }

  // ========================================================
  // 2. GOOGLE TRANSLATE ENGINE (PT <-> EN ONLY)
  // ========================================================
  function getCookie(name) {
    const match = document.cookie.match(new RegExp('(?:^|; )' + name + '=([^;]*)'));
    return match ? decodeURIComponent(match[1]) : '';
  }

  function setGoogTransCookie(value) {
    const host = window.location.hostname;
    if (!value) {
      document.cookie = 'googtrans=; expires=Thu, 01 Jan 1970 00:00:00 UTC; path=/;';
      if (host) {
        document.cookie = `googtrans=; expires=Thu, 01 Jan 1970 00:00:00 UTC; domain=.${host}; path=/;`;
        document.cookie = `googtrans=; expires=Thu, 01 Jan 1970 00:00:00 UTC; domain=${host}; path=/;`;
      }
      return;
    }
    document.cookie = `googtrans=${value}; path=/`;
    if (host && host !== 'localhost' && host !== '127.0.0.1') {
      document.cookie = `googtrans=${value}; domain=.${host}; path=/`;
    }
  }

  function isEnglishActive() {
    return (
      getCookie('googtrans') === '/pt/en' ||
      document.documentElement.classList.contains('translated-ltr') ||
      store.get('site_lang') === 'en'
    );
  }

  function updateLangButtons(lang) {
    document.querySelectorAll('.lang-switch-btn').forEach((btn) => {
      const isActive = btn.getAttribute('data-lang') === lang;
      btn.classList.toggle('active', isActive);
      btn.setAttribute('aria-pressed', isActive ? 'true' : 'false');
    });
  }

  function triggerGoogleTranslate(targetLang) {
    let attempts = 0;
    const maxAttempts = 20;

    function trySelect() {
      const combo = document.querySelector('.goog-te-combo');
      if (combo) {
        combo.value = targetLang;
        combo.dispatchEvent(new Event('change'));
        return true;
      }
      return false;
    }

    if (trySelect()) return;

    const timer = setInterval(() => {
      attempts++;
      if (trySelect()) {
        clearInterval(timer);
      } else if (attempts >= maxAttempts) {
        clearInterval(timer);
        if (targetLang === 'en' && window.location.protocol.startsWith('http') && window.location.hostname !== 'localhost') {
          window.location.href = `https://translate.google.com/translate?sl=pt&tl=en&u=${encodeURIComponent(window.location.href)}`;
        }
      }
    }, 120);
  }

  window.googleTranslateElementInit = function () {
    if (window.google && window.google.translate && window.google.translate.TranslateElement) {
      new window.google.translate.TranslateElement(
        {
          pageLanguage: 'pt',
          includedLanguages: 'en',
          autoDisplay: false
        },
        'google_translate_element'
      );

      if (store.get('site_lang') === 'en' && getCookie('googtrans') !== '/pt/en') {
        setGoogTransCookie('/pt/en');
        triggerGoogleTranslate('en');
      }
    }
  };

  updateLangButtons(isEnglishActive() ? 'en' : 'pt');

  document.querySelectorAll('.lang-switch-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      const lang = btn.getAttribute('data-lang');
      if (lang === 'en') {
        store.set('site_lang', 'en');
        setGoogTransCookie('/pt/en');
        updateLangButtons('en');
        triggerGoogleTranslate('en');
      } else {
        store.set('site_lang', 'pt');
        setGoogTransCookie('');
        updateLangButtons('pt');
        if (document.documentElement.classList.contains('translated-ltr') || getCookie('googtrans')) {
          window.location.reload();
        }
      }
    });
  });

  // ========================================================
  // 3. MOBILE HAMBURGER MENU
  // ========================================================
  const hamburgerBtn = document.getElementById('hamburger-btn');
  const navMenu = document.getElementById('nav-menu');

  if (hamburgerBtn && navMenu) {
    hamburgerBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      const isOpen = navMenu.classList.contains('open');
      navMenu.classList.toggle('open', !isOpen);
      hamburgerBtn.setAttribute('aria-expanded', (!isOpen).toString());
    });

    navMenu.querySelectorAll('.nav-link').forEach((link) => {
      link.addEventListener('click', () => {
        navMenu.classList.remove('open');
        hamburgerBtn.setAttribute('aria-expanded', 'false');
      });
    });

    document.addEventListener('click', (e) => {
      if (navMenu.classList.contains('open') && !navMenu.contains(e.target) && !hamburgerBtn.contains(e.target)) {
        navMenu.classList.remove('open');
        hamburgerBtn.setAttribute('aria-expanded', 'false');
      }
    });
  }

  // ========================================================
  // 3b. FOCO NOS MODAIS (citação e busca)
  // Ao abrir: o fundo da página fica inerte (teclado e leitores de tela não chegam nele) e o foco
  // vai para dentro da janela. Ao fechar: o foco volta ao elemento que a abriu.
  // ========================================================
  const pageWrapper = document.querySelector('.site-wrapper');
  let focusReturnEl = null;

  function openModalA11y() {
    focusReturnEl = document.activeElement;
    if (pageWrapper) pageWrapper.inert = true;
  }

  function closeModalA11y() {
    if (pageWrapper) pageWrapper.inert = false;
    const el = focusReturnEl;
    focusReturnEl = null;
    if (el && el !== document.body && document.contains(el) && typeof el.focus === 'function') {
      el.focus();
    }
  }

  function modalFocusables(modal) {
    return Array.from(modal.querySelectorAll(
      'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])'
    )).filter((el) => el.getClientRects().length > 0);
  }

  // ========================================================
  // 4. CITATION MODAL ENGINE
  // ========================================================
  const citeModal = document.getElementById('cite-modal');
  const citeModalClose = document.getElementById('cite-modal-close');
  const citeTabs = document.querySelectorAll('.cite-tab-btn');
  const citeFormattedText = document.getElementById('cite-formatted-text');
  const citeCopyBtn = document.getElementById('cite-copy-btn');
  const copyBtnLabel = document.getElementById('copy-btn-label');
  const citeDownloadBtn = document.getElementById('cite-download-btn');

  let activeCitationData = null;
  let activeFormat = 'bibtex';

  function openCitationModal(citations) {
    activeCitationData = citations;
    activeFormat = 'bibtex';
    updateCitationDisplay();
    if (citeModal && !citeModal.classList.contains('open')) {
      openModalA11y();
      citeModal.classList.add('open');
      citeModal.setAttribute('aria-hidden', 'false');
      const dialog = citeModal.querySelector('.cite-modal-dialog');
      if (dialog) dialog.focus();
    }
  }

  function closeCitationModal() {
    if (citeModal && citeModal.classList.contains('open')) {
      citeModal.classList.remove('open');
      citeModal.setAttribute('aria-hidden', 'true');
      closeModalA11y();
    }
  }

  function updateCitationDisplay() {
    if (!activeCitationData || !citeFormattedText) return;

    citeTabs.forEach((tab) => {
      const fmt = tab.getAttribute('data-cite-format');
      const isActive = fmt === activeFormat;
      tab.classList.toggle('active', isActive);
      tab.setAttribute('aria-pressed', isActive ? 'true' : 'false');
    });

    const text = activeCitationData[activeFormat] || activeCitationData.bibtex || '';
    citeFormattedText.textContent = text;

    if (copyBtnLabel) {
      copyBtnLabel.textContent = isEnglishActive() ? 'Copy' : 'Copiar';
    }
  }

  citeTabs.forEach((tab) => {
    tab.addEventListener('click', () => {
      activeFormat = tab.getAttribute('data-cite-format');
      updateCitationDisplay();
    });
  });

  if (citeModalClose) {
    citeModalClose.addEventListener('click', closeCitationModal);
  }

  if (citeCopyBtn && copyBtnLabel) {
    citeCopyBtn.addEventListener('click', async () => {
      const text = citeFormattedText ? citeFormattedText.textContent : '';
      if (!text) return;
      try {
        await navigator.clipboard.writeText(text);
        const en = isEnglishActive();
        copyBtnLabel.textContent = en ? 'Copied!' : 'Copiado!';
        setTimeout(() => {
          copyBtnLabel.textContent = en ? 'Copy' : 'Copiar';
        }, 2000);
      } catch (err) {
        console.error('Falha ao copiar:', err);
      }
    });
  }

  if (citeDownloadBtn) {
    citeDownloadBtn.addEventListener('click', () => {
      if (!activeCitationData || !activeCitationData.bibtex) return;
      const blob = new Blob([activeCitationData.bibtex], { type: 'text/plain;charset=utf-8' });
      const filename = `${activeCitationData.citeKey || 'citation'}.bib`;
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = filename;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      URL.revokeObjectURL(url);
    });
  }

  document.querySelectorAll('.cite-trigger-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      const raw = btn.getAttribute('data-cite-info');
      if (!raw) return;
      try {
        const data = JSON.parse(raw);
        openCitationModal(data);
      } catch (e) {
        console.error('Dados de citação inválidos:', e);
      }
    });
  });

  // ========================================================
  // 5. ABSTRACT EXPANDER / COLLAPSER (DEFAULT COLLAPSED)
  // ========================================================
  document.querySelectorAll('.abstract-toggle-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      const parent = btn.closest('.publication-entry');
      if (!parent) return;
      const block = parent.querySelector('.pub-abstract-text-block');
      if (!block) return;

      const isHidden = block.hasAttribute('hidden');
      const en = isEnglishActive();

      if (isHidden) {
        block.removeAttribute('hidden');
        btn.setAttribute('aria-expanded', 'true');
        btn.textContent = en ? '- Abstract' : '- Resumo';
      } else {
        block.setAttribute('hidden', '');
        btn.setAttribute('aria-expanded', 'false');
        btn.textContent = en ? '+ Abstract' : '+ Resumo';
      }
    });
  });

  // ========================================================
  // 6. GLOBAL LIVE SEARCH MODAL (Ctrl+K or trigger)
  // ========================================================
  const searchModal = document.getElementById('search-modal');
  const searchModalClose = document.getElementById('search-modal-close');
  const searchTriggerBtn = document.getElementById('search-trigger');
  const globalSearchInput = document.getElementById('global-search-input');
  const searchResultsContainer = document.getElementById('search-results-container');
  const searchStatus = document.getElementById('search-status');

  let searchIndexCache = null;

  function searchIndexPath() {
    const mainScript = document.querySelector('script[data-search-index]');
    const isPost = window.location.pathname.includes('/posts/');
    return (mainScript && mainScript.getAttribute('data-search-index'))
      || (isPost ? '../search-index.json' : 'search-index.json');
  }

  async function loadSearchIndex() {
    if (searchIndexCache) return searchIndexCache;
    try {
      const res = await fetch(searchIndexPath());
      if (res.ok) {
        searchIndexCache = await res.json();
      }
    } catch (e) {
      console.warn('Erro ao carregar índice de busca:', e);
    }
    return searchIndexCache || [];
  }

  function openSearchModal() {
    if (searchModal && !searchModal.classList.contains('open')) {
      closeCitationModal();
      openModalA11y();
      searchModal.classList.add('open');
      searchModal.setAttribute('aria-hidden', 'false');
      if (globalSearchInput) globalSearchInput.focus();
    }
  }

  function closeSearchModal() {
    if (searchModal) {
      const wasOpen = searchModal.classList.contains('open');
      searchModal.classList.remove('open');
      searchModal.setAttribute('aria-hidden', 'true');
      if (globalSearchInput) globalSearchInput.value = '';
      if (searchResultsContainer) {
        searchResultsContainer.innerHTML = '<p class="search-hint">Pressione ESC para fechar ou digite para pesquisar.</p>';
      }
      if (searchStatus) searchStatus.textContent = '';
      if (wasOpen) closeModalA11y();
    }
  }

  if (searchTriggerBtn) searchTriggerBtn.addEventListener('click', openSearchModal);
  if (searchModalClose) searchModalClose.addEventListener('click', closeSearchModal);

  document.addEventListener('keydown', (e) => {
    if (((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') || (e.key === '/' && document.activeElement.tagName !== 'INPUT' && document.activeElement.tagName !== 'TEXTAREA')) {
      e.preventDefault();
      openSearchModal();
    }
    if (e.key === 'Tab') {
      // mantém o Tab dentro da janela aberta (citação ou busca)
      const openModal = [citeModal, searchModal].find((m) => m && m.classList.contains('open'));
      if (openModal) {
        const items = modalFocusables(openModal);
        if (!items.length) {
          e.preventDefault();
        } else {
          const first = items[0];
          const last = items[items.length - 1];
          const active = document.activeElement;
          const dialog = openModal.firstElementChild;
          if (e.shiftKey && (active === first || active === dialog || !openModal.contains(active))) {
            e.preventDefault();
            last.focus();
          } else if (!e.shiftKey && (active === last || !openModal.contains(active))) {
            e.preventDefault();
            first.focus();
          }
        }
      }
    }
    if (e.key === 'Escape') {
      closeSearchModal();
      closeCitationModal();
      if (navMenu && navMenu.classList.contains('open')) {
        navMenu.classList.remove('open');
        if (hamburgerBtn) hamburgerBtn.setAttribute('aria-expanded', 'false');
      }
    }
  });

  window.addEventListener('click', (e) => {
    if (e.target === citeModal) closeCitationModal();
    if (e.target === searchModal) closeSearchModal();
  });

  if (globalSearchInput) {
    globalSearchInput.addEventListener('input', async () => {
      const query = globalSearchInput.value.trim().toLowerCase();
      const index = await loadSearchIndex();

      if (!query) {
        searchResultsContainer.innerHTML = '<p class="search-hint">Pressione ESC para fechar ou digite para pesquisar.</p>';
        if (searchStatus) searchStatus.textContent = '';
        return;
      }

      // os endereços do índice são relativos à raiz do site, onde o próprio índice fica;
      // resolver contra o endereço do índice funciona em qualquer profundidade de página
      const indexUrl = new URL(searchIndexPath(), window.location.href);

      const matched = index.filter((item) => {
        const titleMatch = (item.title || '').toLowerCase().includes(query);
        const snippetMatch = (item.snippet || '').toLowerCase().includes(query);
        const catMatch = (item.category || '').toLowerCase().includes(query);
        const tagMatch = (item.tags || []).some((t) => t.toLowerCase().includes(query));
        return titleMatch || snippetMatch || catMatch || tagMatch;
      });

      if (matched.length === 0) {
        searchResultsContainer.innerHTML = '<p class="search-hint">Nenhum resultado encontrado.</p>';
        if (searchStatus) searchStatus.textContent = 'Nenhum resultado encontrado.';
        return;
      }

      if (searchStatus) {
        searchStatus.textContent = matched.length === 1
          ? '1 resultado.'
          : `${matched.length} resultados${matched.length > 10 ? ' (mostrando os 10 primeiros)' : ''}.`;
      }

      searchResultsContainer.innerHTML = matched.slice(0, 10).map((item) => {
        const itemUrl = new URL(item.url, indexUrl).href;
        return `
          <a class="search-result-item" href="${itemUrl}">
            <strong class="search-result-title">${item.title}</strong>
            <span class="search-result-snippet">${item.category || item.type} &bull; ${(item.snippet || '').substring(0, 110)}...</span>
          </a>
        `;
      }).join('');
    });
  }

  // ========================================================
  // 7. BLOG FILTERS
  // ========================================================
  const blogSearchInput = document.getElementById('blog-search-field');
  const filterPills = document.querySelectorAll('.filter-tag-pill');
  const postItems = document.querySelectorAll('#blog-stream .post-stream-item');

  let activeCat = 'all';

  function filterPosts() {
    if (!postItems.length) return;
    const query = blogSearchInput ? blogSearchInput.value.trim().toLowerCase() : '';

    postItems.forEach((item) => {
      const itemCat = (item.getAttribute('data-category') || '').toLowerCase();
      const text = item.textContent.toLowerCase();

      const matchesCat = activeCat === 'all' || itemCat === activeCat.toLowerCase();
      const matchesQuery = !query || text.includes(query);

      item.style.display = matchesCat && matchesQuery ? '' : 'none';
    });
  }

  filterPills.forEach((pill) => {
    pill.addEventListener('click', () => {
      filterPills.forEach((p) => p.classList.remove('active'));
      pill.classList.add('active');
      activeCat = pill.getAttribute('data-category') || 'all';
      filterPosts();
    });
  });

  if (blogSearchInput) {
    blogSearchInput.addEventListener('input', filterPosts);
  }

  // ========================================================
  // 8. KATEX MATH FORMULA AUTO-RENDERER
  // ========================================================
  // Regiões que rolam na horizontal (equações, tabelas e blocos de código largos) precisam poder
  // receber foco para que quem usa só o teclado consiga rolá-las. Só as que realmente
  // transbordam entram na ordem de tabulação; a marcação é refeita se a largura da janela mudar.
  const SCROLL_REGION_LABELS = {
    'katex-display': 'Equação: role na horizontal para ver tudo',
    'table-wrap': 'Tabela: role na horizontal para ver tudo',
    'code-block': 'Código: role na horizontal para ver tudo'
  };

  function markScrollRegions() {
    document.querySelectorAll('.katex-display, .table-wrap, pre.code-block').forEach((el) => {
      const overflows = el.scrollWidth > el.clientWidth + 1;
      if (overflows && !el.hasAttribute('tabindex')) {
        const kind = Object.keys(SCROLL_REGION_LABELS).find((k) => el.classList.contains(k));
        el.setAttribute('tabindex', '0');
        el.setAttribute('role', 'group');
        el.setAttribute('aria-label', SCROLL_REGION_LABELS[kind] || 'Conteúdo largo: role na horizontal para ver tudo');
        el.dataset.rolavel = '1';
      } else if (!overflows && el.dataset.rolavel === '1') {
        el.removeAttribute('tabindex');
        el.removeAttribute('role');
        el.removeAttribute('aria-label');
        delete el.dataset.rolavel;
      }
    });
  }

  function renderAllMath() {
    if (typeof renderMathInElement === 'function') {
      renderMathInElement(document.body, {
        delimiters: [
          { left: '$$', right: '$$', display: true },
          { left: '$', right: '$', display: false }
        ],
        throwOnError: false
      });
    }
    markScrollRegions();
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', renderAllMath);
  } else {
    renderAllMath();
  }
  window.addEventListener('load', renderAllMath);
  if (document.fonts && document.fonts.ready) document.fonts.ready.then(markScrollRegions);

  let scrollRegionTimer = null;
  window.addEventListener('resize', () => {
    clearTimeout(scrollRegionTimer);
    scrollRegionTimer = setTimeout(markScrollRegions, 150);
  });

  // ========================================================
  // 9. POST LATERAL TOC SCROLLSPY
  // ========================================================
  const tocAside = document.getElementById('post-toc-aside');
  const postHeadings = Array.from(document.querySelectorAll('.single-post-body h2[id], .single-post-body h3[id]'));
  const mobileToc = document.querySelector('.post-toc-mobile');

  if (mobileToc) {
    mobileToc.querySelectorAll('a').forEach((link) => {
      link.addEventListener('click', () => { mobileToc.open = false; });
    });
  }

  if (tocAside && postHeadings.length) {
    const tocLinks = Array.from(tocAside.querySelectorAll('.post-toc-link'));
    const setActiveToc = (id) => {
      tocLinks.forEach((lnk) => {
        const match = lnk.getAttribute('data-toc-target') === id;
        lnk.classList.toggle('active', match);
        if (match) {
          const nav = tocAside.querySelector('.post-toc-nav');
          if (nav) {
            const top = lnk.offsetTop - nav.clientHeight * 0.4;
            if (top < nav.scrollTop || top > nav.scrollTop + nav.clientHeight * 0.5) {
              nav.scrollTo({ top: Math.max(0, top), behavior: 'smooth' });
            }
          }
        }
      });
    };

    const updateActiveHeading = () => {
      const offset = 112;
      let currentId = postHeadings[0].id;
      for (let i = 0; i < postHeadings.length; i++) {
        if (postHeadings[i].getBoundingClientRect().top <= offset) {
          currentId = postHeadings[i].id;
        } else {
          break;
        }
      }
      if ((window.innerHeight + window.scrollY) >= document.documentElement.scrollHeight - 24) {
        currentId = postHeadings[postHeadings.length - 1].id;
      }
      setActiveToc(currentId);
    };

    let tocRaf = null;
    window.addEventListener('scroll', () => {
      if (tocRaf !== null) return;
      tocRaf = requestAnimationFrame(() => {
        tocRaf = null;
        updateActiveHeading();
      });
    }, { passive: true });
    updateActiveHeading();
  }

})();
