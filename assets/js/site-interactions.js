(function initHeaderScrollState() {
  // Homepage header stays a flush bar at the top; scrolling only fades in its
  // glass (.is-scrolled), reveals its CTA once the hero CTA has scrolled up
  // behind the bar (.show-cta) and swaps colours over the dark hero (.is-on-dark).
  const header = document.querySelector('.site-header');
  const hero = document.querySelector('.hero, .ka-hero');
  const heroCta = hero?.querySelector('.hero__actions .button--primary');
  if (!header) return;

  const scrolledAfter = 100;
  const THEME_FADE = 500; // ms; matches the 0.45s colour transitions in CSS
  let ticking = false;
  let themingTimer = 0;

  // Briefly enable colour transitions on the CTA/links while the theme flips,
  // so they fade instead of snapping (their hover swap stays instant).
  function setOnDark(onDark) {
    if (header.classList.contains('is-on-dark') === onDark) return;
    header.classList.add('is-theming');
    header.classList.toggle('is-on-dark', onDark);
    window.clearTimeout(themingTimer);
    themingTimer = window.setTimeout(() => header.classList.remove('is-theming'), THEME_FADE);
  }

  function updateHeaderState() {
    ticking = false;
    header.classList.toggle('is-scrolled', window.scrollY > scrolledAfter);
    const headerRect = header.getBoundingClientRect();
    // Header CTA only once the hero's own CTA is fully above the bar's bottom edge.
    header.classList.toggle(
      'show-cta',
      heroCta ? heroCta.getBoundingClientRect().bottom <= headerRect.bottom : window.scrollY > scrolledAfter
    );
    // Dark nav while its vertical midpoint is still over the dark hero.
    if (hero) {
      const headerMid = headerRect.top + headerRect.height / 2;
      setOnDark(hero.getBoundingClientRect().bottom > headerMid);
    }
  }

  function requestHeaderUpdate() {
    if (ticking) return;
    ticking = true;
    window.requestAnimationFrame(updateHeaderState);
  }

  updateHeaderState();
  window.addEventListener('scroll', requestHeaderUpdate, { passive: true });
  window.addEventListener('resize', requestHeaderUpdate);
})();

(function initCalendlyAndLeadModal() {
  const calendlyUrl = 'https://calendly.com/essencesoftwaredevelopment/discovery-call';

  const openCalendlyPopup = () => {
    if (window.Calendly && typeof window.Calendly.initPopupWidget === 'function') {
      window.Calendly.initPopupWidget({ url: calendlyUrl });
    } else {
      window.location.href = calendlyUrl;
    }
  };

  const wireCalendlyPopup = () => {
    // Opt-in hook, not a style class: only links marked data-calendly-popup open the popup.
    const buttons = document.querySelectorAll('[data-calendly-popup]');
    buttons.forEach((button) => {
      button.addEventListener('click', (event) => {
        event.preventDefault();
        openCalendlyPopup();
      });
    });
  };

  if (document.readyState === 'complete') {
    wireCalendlyPopup();
  } else {
    window.addEventListener('load', wireCalendlyPopup);
  }

  const leadModal = document.getElementById('lead-modal');
  const leadModalDialog = document.getElementById('lead-modal-dialog');
  const teaserButton = document.getElementById('lead-modal-teaser');
  const nextButton = document.getElementById('lead-modal-next');
  const backButton = document.getElementById('lead-modal-back');
  const bookButton = document.getElementById('lead-modal-book');
  const restartButton = document.getElementById('lead-modal-restart');
  const leadForm = document.getElementById('lead-modal-form');
  const websiteInput = document.getElementById('lead-modal-website');
  const resultsTitle = document.getElementById('lead-modal-results-title');
  const resultsProgressBar = document.getElementById('lead-modal-progress-bar');
  const resultsStatus = document.getElementById('lead-modal-results-status');
  const resultsContainer = document.getElementById('lead-modal-results');
  const resultsLogos = document.getElementById('lead-modal-results-logos');
  const resultsColors = document.getElementById('lead-modal-results-colors');
  const resultsFonts = document.getElementById('lead-modal-results-fonts');
  const resultsProducts = document.getElementById('lead-modal-results-products');
  if (!leadModal) return;
  const generationCards = Array.from(leadModal.querySelectorAll('.lead-modal__generation-card'));

  const closeTriggers = leadModal.querySelectorAll('[data-lead-modal-close]');
  let resultsTitleTimers = [];
  let resultsExpandTimer = null;
  let assetRevealTimers = [];
  let heroGenerationRunId = 0;
  let generatedHeroReadyCount = 0;
  const enableGenerationBodyBlur = true;

  const isLeadModalBlocked = () => window.matchMedia('(max-width: 640px), (pointer: coarse)').matches;

  const clearResultsTitleTimers = () => {
    resultsTitleTimers.forEach((timerId) => {
      window.clearTimeout(timerId);
    });
    resultsTitleTimers = [];
  };

  const clearResultsExpandTimer = () => {
    if (resultsExpandTimer !== null) {
      window.clearTimeout(resultsExpandTimer);
      resultsExpandTimer = null;
    }
  };

  const clearAssetRevealTimers = () => {
    assetRevealTimers.forEach((timerId) => {
      window.clearTimeout(timerId);
    });
    assetRevealTimers = [];
  };

  const clientValidateLeadWebsite = (value) => {
    if (typeof value !== 'string' || !value.trim()) {
      return 'Enter a website address or domain.';
    }

    const withProtocol = /^https?:\/\//i.test(value.trim()) ? value.trim() : `https://${value.trim()}`;

    let parsed;
    try {
      parsed = new URL(withProtocol);
    } catch {
      return 'Enter a valid website address or domain.';
    }

    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
      return 'Only http and https website addresses are supported.';
    }

    const hostname = parsed.hostname.toLowerCase();
    const labels = hostname.split('.');
    const hostLabelPattern = /^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/i;
    const tldPattern = /^[a-z]{2,24}$/i;

    if (labels.length < 2) {
      return 'Enter a full domain like brand.com.';
    }

    if (labels.some((label) => !hostLabelPattern.test(label))) {
      return 'This domain has invalid characters.';
    }

    if (!tldPattern.test(labels.at(-1) || '')) {
      return 'Enter a domain with a valid top-level domain.';
    }

    if (parsed.username || parsed.password) {
      return 'Website addresses cannot include login credentials.';
    }

    return '';
  };

  const updateLeadWebsiteValidity = () => {
    if (!(websiteInput instanceof HTMLInputElement)) {
      return true;
    }

    const validationMessage = clientValidateLeadWebsite(websiteInput.value);
    websiteInput.setCustomValidity(validationMessage);
    return !validationMessage;
  };

  const preloadImage = (source) => new Promise((resolve) => {
    if (typeof source !== 'string' || !source.trim()) {
      resolve();
      return;
    }

    const image = new Image();
    const finalize = () => resolve();

    image.addEventListener('load', finalize, { once: true });
    image.addEventListener('error', finalize, { once: true });
    image.src = source;

    if (image.complete) {
      resolve();
    }
  });

  const wait = (duration) => new Promise((resolve) => {
    window.setTimeout(resolve, duration);
  });

  const leadsApiBaseMeta = document.querySelector('meta[name="leads-api-base-url"]');
  let resolvedLeadsApiBaseUrl = null;
  let leadsApiBaseUrlPromise = null;

  const readGeneratedRuntimeConfig = () => {
    const runtimeValue = typeof window.__ESSENCE_RUNTIME_CONFIG__?.leadsApiBaseUrl === 'string'
      ? window.__ESSENCE_RUNTIME_CONFIG__.leadsApiBaseUrl.trim()
      : '';

    return runtimeValue;
  };

  const readLeadApiBaseMeta = () => {
    const rawValue = typeof leadsApiBaseMeta?.content === 'string'
      ? leadsApiBaseMeta.content.trim()
      : '';

    if (!rawValue || rawValue === '__LEADS_API_BASE_URL__') {
      return '';
    }

    return rawValue;
  };

  const resolveLeadApiBaseUrl = async () => {
    if (resolvedLeadsApiBaseUrl) {
      return resolvedLeadsApiBaseUrl;
    }

    const generatedValue = readGeneratedRuntimeConfig();
    if (generatedValue) {
      resolvedLeadsApiBaseUrl = generatedValue;
      return resolvedLeadsApiBaseUrl;
    }

    const metaValue = readLeadApiBaseMeta();
    if (metaValue) {
      resolvedLeadsApiBaseUrl = metaValue;
      return resolvedLeadsApiBaseUrl;
    }

    if (!leadsApiBaseUrlPromise) {
      leadsApiBaseUrlPromise = fetch('/api/runtime-config', { method: 'GET' })
        .then((response) => response.ok ? response.json() : null)
        .then((payload) => {
          const runtimeValue = typeof payload?.leadsApiBaseUrl === 'string'
            ? payload.leadsApiBaseUrl.trim()
            : '';

          if (!runtimeValue) {
            throw new Error('Lead API base URL is not configured.');
          }

          resolvedLeadsApiBaseUrl = runtimeValue;
          return resolvedLeadsApiBaseUrl;
        })
        .catch((error) => {
          leadsApiBaseUrlPromise = null;
          throw error instanceof Error
            ? error
            : new Error('Lead API base URL is not configured.');
        });
    }

    return leadsApiBaseUrlPromise;
  };

  const logLeadRequest = async (label, path, options = {}) => {
    const baseUrl = await resolveLeadApiBaseUrl();
    const absoluteUrl = new URL(path, baseUrl).toString();
    console.info(`[LeadModal] ${label}`, {
      method: options.method || 'GET',
      baseUrl,
      url: absoluteUrl,
    });
    return absoluteUrl;
  };

  const preloadLeadModalAssets = async (brandData, productData) => {
    const sources = new Set();
    const logos = Array.isArray(brandData?.logos) ? brandData.logos : [];
    const products = Array.isArray(productData?.products) ? productData.products : [];

    logos.forEach((logo) => {
      if (logo && typeof logo.url === 'string' && logo.url.trim()) {
        sources.add(logo.url);
      }
    });

    products.forEach((product) => {
      if (product && typeof product.imageUrl === 'string' && product.imageUrl.trim()) {
        sources.add(product.imageUrl);
      }
    });

    await Promise.all(Array.from(sources, preloadImage));
  };

  const dedupeByKey = (items, getKey) => {
    const seen = new Set();
    return items.filter((item) => {
      const key = getKey(item);
      if (!key || seen.has(key)) {
        return false;
      }
      seen.add(key);
      return true;
    });
  };

  const toTitleCase = (value) => value
    .replace(/([a-z])([A-Z])/g, '$1 $2')
    .replace(/[_-]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .replace(/\b\w/g, (match) => match.toUpperCase());

  const extractBrandContext = (payload) => {
    const brand = payload?.retrieve?.brand ?? {};
    const styleguide = payload?.styleguide ?? {};
    const brandName = [
      brand?.title,
      brand?.name,
      brand?.domain,
      payload?.domain,
    ].find((value) => typeof value === 'string' && value.trim()) || '';

    const logos = dedupeByKey(
      (Array.isArray(brand?.logos) ? brand.logos : [])
        .filter((logo) => logo && typeof logo.url === 'string' && logo.url.trim())
        .map((logo) => ({
          url: logo.url.trim(),
          alt: typeof brandName === 'string' && brandName ? `${brandName} logo` : 'Brand logo',
        })),
      (logo) => logo.url,
    );

    const semanticColors = Object.entries(styleguide?.colors ?? {})
      .filter(([, hex]) => typeof hex === 'string' && hex.trim())
      .map(([name, hex]) => ({
        hex: hex.trim(),
        name: toTitleCase(name),
      }));

    const brandColors = (Array.isArray(brand?.colors) ? brand.colors : [])
      .filter((color) => color && typeof color.hex === 'string' && color.hex.trim())
      .map((color) => ({
        hex: color.hex.trim(),
        name: typeof color.name === 'string' ? color.name.trim() : '',
      }));

    const colors = dedupeByKey(
      [...brandColors, ...semanticColors],
      (color) => color.hex.toLowerCase(),
    );

    const fontMap = new Map();
    const addFont = (fontFamily, usage) => {
      if (typeof fontFamily !== 'string' || !fontFamily.trim()) {
        return;
      }

      const family = fontFamily.trim();
      const key = family.toLowerCase();
      if (!fontMap.has(key)) {
        fontMap.set(key, {
          family,
          usages: [],
        });
      }

      const font = fontMap.get(key);
      if (!font.usages.includes(usage)) {
        font.usages.push(usage);
      }
    };

    if (styleguide?.typography?.p) {
      addFont(styleguide.typography.p.fontFamily, 'Body');
    }

    const headings = styleguide?.typography?.headings ?? {};
    Object.entries(headings).forEach(([level, definition]) => {
      addFont(definition?.fontFamily, level.toUpperCase());
    });

    const fonts = Array.from(fontMap.values());

    return {
      brandName: typeof brandName === 'string' ? brandName.trim() : '',
      logos,
      colors,
      fonts,
    };
  };

  const seededRatio = (seed, offset) => {
    const value = Math.sin((seed + 1) * (offset + 1) * 12.9898) * 43758.5453;
    return value - Math.floor(value);
  };

  const getStoredLeadModalProductImages = () => {
    try {
      const rawProducts = sessionStorage.getItem('leadModalBrandProducts');
      if (!rawProducts) return [];

      const parsed = JSON.parse(rawProducts);
      const products = Array.isArray(parsed?.products) ? parsed.products : [];

      return products
        .map((product) => (typeof product?.imageUrl === 'string' ? product.imageUrl.trim() : ''))
        .filter(Boolean);
    } catch {
      return [];
    }
  };

  const buildGenerationBody = (seed, productImages = []) => {
    const body = document.createElement('div');
    body.className = 'lead-modal__generation-email-body';

    const imageCount = productImages.length;
    const firstImage = imageCount ? productImages[(seed - 1 + imageCount) % imageCount] : '';
    const secondImage = imageCount ? productImages[seed % imageCount] : '';
    const thirdImage = imageCount ? productImages[(seed + 1) % imageCount] : '';

    body.innerHTML = `
      <div style="width: 100%; height: 100%; padding-left: 10px; padding-right: 10px; padding-top: 9px; padding-bottom: 9px; background: white; overflow: hidden; flex-direction: column; justify-content: flex-start; align-items: center; gap: 19px; display: inline-flex">
        <div style="align-self: stretch; padding: 3px; justify-content: flex-start; align-items: flex-start; gap: 10px; display: inline-flex">
          <div style="flex: 1 1 0; align-self: stretch; padding: 3px; overflow: hidden; flex-direction: column; justify-content: flex-start; align-items: flex-start; gap: 3px; display: inline-flex">
            <div style="color: black; font-size: 7px; font-family: Inter; font-weight: 700; word-wrap: break-word">Lorem Ipsum</div>
            <div style="align-self: stretch; color: black; font-size: 7px; font-family: Inter; font-weight: 400; word-wrap: break-word">Lorem ipsum dolor sit amet, consectetur adipiscing elit sed do.</div>
          </div>
          <div style="flex: 1 1 0; height: 70px; padding: 3px; background: #E9E9E9">${firstImage ? `<img src="${firstImage}" alt="Product image" style="display: block; width: 100%; height: 100%; object-fit: cover;" loading="lazy">` : ''}</div>
        </div>
        <div style="align-self: stretch; padding: 3px; justify-content: flex-start; align-items: flex-start; gap: 10px; display: inline-flex">
          <div style="flex: 1 1 0; height: 70px; padding: 3px; background: #E9E9E9">${secondImage ? `<img src="${secondImage}" alt="Product image" style="display: block; width: 100%; height: 100%; object-fit: cover;" loading="lazy">` : ''}</div>
          <div style="flex: 1 1 0; align-self: stretch; padding: 3px; overflow: hidden; flex-direction: column; justify-content: flex-start; align-items: flex-start; gap: 3px; display: inline-flex">
            <div style="color: black; font-size: 7px; font-family: Inter; font-weight: 700; word-wrap: break-word">Lorem Ipsum</div>
            <div style="align-self: stretch; color: black; font-size: 7px; font-family: Inter; font-weight: 400; word-wrap: break-word">Lorem ipsum dolor sit amet, consectetur adipiscing elit sed do.</div>
          </div>
        </div>
        <div style="align-self: stretch; padding: 3px; justify-content: flex-start; align-items: flex-start; gap: 10px; display: inline-flex">
          <div style="flex: 1 1 0; align-self: stretch; padding: 3px; overflow: hidden; flex-direction: column; justify-content: flex-start; align-items: flex-start; gap: 3px; display: inline-flex">
            <div style="color: black; font-size: 7px; font-family: Inter; font-weight: 700; word-wrap: break-word">Lorem Ipsum</div>
            <div style="align-self: stretch; color: black; font-size: 7px; font-family: Inter; font-weight: 400; word-wrap: break-word">Lorem ipsum dolor sit amet, consectetur adipiscing elit sed do.</div>
          </div>
          <div style="flex: 1 1 0; height: 70px; padding: 3px; background: #E9E9E9">${thirdImage ? `<img src="${thirdImage}" alt="Product image" style="display: block; width: 100%; height: 100%; object-fit: cover;" loading="lazy">` : ''}</div>
        </div>
      </div>
    `;

    if (enableGenerationBodyBlur) {
      const blur = document.createElement('div');
      blur.className = 'lead-modal__generation-body-blur';
      body.appendChild(blur);
    }

    return body;
  };

  const renderGeneratedHeroCard = (card, imageUrl, seed) => {
    if (!(card instanceof HTMLElement)) {
      return;
    }

    card.classList.remove('is-loading', 'is-error');
    card.classList.add('is-ready');
    card.innerHTML = '';

    const frame = document.createElement('article');
    frame.className = 'lead-modal__generation-email';

    const hero = document.createElement('div');
    hero.className = 'lead-modal__generation-hero';

    const heroImage = document.createElement('img');
    heroImage.className = 'lead-modal__generation-hero-image';
    heroImage.src = imageUrl;
    heroImage.alt = 'Generated email hero';
    heroImage.loading = 'lazy';
    hero.appendChild(heroImage);

    frame.appendChild(hero);
    frame.appendChild(buildGenerationBody(seed, getStoredLeadModalProductImages()));
    card.appendChild(frame);
  };

  const markGeneratedHeroReady = (runId) => {
    if (runId !== heroGenerationRunId) {
      return;
    }

    generatedHeroReadyCount += 1;

    if (generatedHeroReadyCount >= generationCards.length && resultsTitle instanceof HTMLElement) {
      clearResultsTitleTimers();
      resultsTitle.textContent = 'Your emails are ready!';
    }
  };

  const resetGenerationCards = () => {
    generationCards.forEach((card) => {
      if (!(card instanceof HTMLElement)) {
        return;
      }

      card.classList.remove('is-ready', 'is-error');
      card.classList.add('is-loading');
      card.innerHTML = '';
    });
  };

  const fetchGeneratedHeroImage = async (website, runId, emailIndex, maxAttempts = 18) => {
    for (let attempt = 0; attempt < maxAttempts; attempt += 1) {
      if (runId !== heroGenerationRunId) {
        return '';
      }

      try {
        const requestUrl = await logLeadRequest('generateHero request', `/api/leads/generateHero?emailIndex=${emailIndex}`, {
          method: 'POST',
        });
        const response = await fetch(requestUrl, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({ url: website }),
        });

        const payload = await response.json().catch(() => null);

        if (response.status === 202 || payload?.pending === true) {
          await wait(2500);
          continue;
        }

        if (response.ok) {
          const imageUrl = payload?.data?.heroSection?.data?.payload?.background?.imageUri;

          if (typeof imageUrl === 'string' && imageUrl.trim()) {
            await preloadImage(imageUrl);
            if (runId !== heroGenerationRunId) {
              return '';
            }

            return imageUrl;
          }
        }
      } catch (error) {
        console.warn('[LeadModal] generateHero attempt failed', error);
      }

      await wait(2500);
    }

    return '';
  };

  const requestGeneratedHeroes = (website, runId) => {
    generationCards.forEach((card, index) => {
      fetchGeneratedHeroImage(website, runId, index)
        .then((imageUrl) => {
          if (runId !== heroGenerationRunId || !imageUrl) {
            return;
          }

          renderGeneratedHeroCard(card, imageUrl, index + 1);
          markGeneratedHeroReady(runId);
        })
        .catch((error) => {
          console.warn('[LeadModal] generateHero request exhausted', error);
        });
    });
  };

  const refreshGeneratedCardsWithProducts = () => {
    generationCards.forEach((card, index) => {
      if (!(card instanceof HTMLElement)) {
        return;
      }

      const heroImage = card.querySelector('.lead-modal__generation-hero-image');
      if (!(heroImage instanceof HTMLImageElement) || !heroImage.src) {
        return;
      }

      renderGeneratedHeroCard(card, heroImage.src, index + 1);
    });
  };

  const setLeadModalStep = (step) => {
    if (!leadModalDialog) return;
    leadModalDialog.dataset.step = String(step);
  };

  const playResultsTitleSequence = (brandName) => {
    if (!(resultsTitle instanceof HTMLElement)) {
      return;
    }

    clearResultsTitleTimers();

    const titles = [
      'Gathering brand dna...',
      'Mapping your visual language...',
      'Assembling email ingredients...',
      brandName ? `Generating concepts for ${brandName}...` : 'Generating your email concepts...',
      'Generating your email layouts...',
      'Adding the final touches...',
      'Almost there...',
    ];

    titles.forEach((title, index) => {
      const timerId = window.setTimeout(() => {
        resultsTitle.textContent = title;
      }, index * 5500);
      resultsTitleTimers.push(timerId);
    });
  };

  const openLeadModal = () => {
    if (isLeadModalBlocked()) {
      return;
    }

    if (leadModal.classList.contains('is-open')) {
      return;
    }

    resetResults();
    setLeadModalStep(1);
    leadModal.classList.add('is-open');
    leadModal.setAttribute('aria-hidden', 'false');
    document.body.classList.add('modal-open');
  };

  const closeLeadModal = () => {
    leadModal.classList.remove('is-open');
    leadModal.setAttribute('aria-hidden', 'true');
    document.body.classList.remove('modal-open');
    clearResultsExpandTimer();
    clearAssetRevealTimers();
    clearResultsTitleTimers();
    resetResults();
    setLeadModalStep(1);
  };

  const makeSkeletonCell = (className) => {
    const cell = document.createElement('div');
    cell.className = className;
    return cell;
  };

  const resetProducts = () => {
    if (!resultsProducts) {
      return;
    }

    resultsProducts.innerHTML = '';

    const label = document.createElement('p');
    label.className = 'lead-modal__results-label lead-modal__results-label--products';
    label.textContent = 'Products';

    const viewport = document.createElement('div');
    viewport.className = 'lead-modal__products-viewport';

    const track = document.createElement('div');
    track.className = 'lead-modal__products-track';

    for (let i = 0; i < 3; i += 1) {
      const card = document.createElement('div');
      card.className = 'lead-modal__product-card lead-modal__product-card--skeleton';

      const media = document.createElement('div');
      media.className = 'lead-modal__product-image';

      card.appendChild(media);
      track.appendChild(card);
    }

    viewport.appendChild(track);
    resultsProducts.appendChild(label);
    resultsProducts.appendChild(viewport);
  };

  const resetResults = () => {
    clearResultsExpandTimer();
    clearAssetRevealTimers();
    clearResultsTitleTimers();
    heroGenerationRunId += 1;
    generatedHeroReadyCount = 0;

    if (resultsProgressBar instanceof HTMLElement) {
      resultsProgressBar.classList.remove('is-running');
    }

    if (leadModalDialog) {
      leadModalDialog.classList.remove('lead-modal__dialog--expanded');
    }

    if (resultsTitle) {
      resultsTitle.textContent = 'Gathering brand dna...';
    }

    if (resultsStatus) {
      resultsStatus.textContent = 'Analyzing your brand assets...';
    }

    if (resultsContainer) {
      resultsContainer.classList.add('is-loading');
      resultsContainer.classList.remove('is-ready');
      resultsContainer.classList.remove('is-expanded');
      resultsContainer.classList.remove('is-assets-ready');
    }

    if (resultsLogos) {
      resultsLogos.innerHTML = '';
      for (let i = 0; i < 3; i += 1) {
        resultsLogos.appendChild(makeSkeletonCell('lead-modal__logo-item'));
      }
    }

    if (resultsColors) {
      resultsColors.innerHTML = '';
      for (let i = 0; i < 4; i += 1) {
        const colorCell = makeSkeletonCell('lead-modal__color-item');
        colorCell.appendChild(makeSkeletonCell('lead-modal__color-swatch'));
        resultsColors.appendChild(colorCell);
      }
    }

    if (resultsFonts) {
      resultsFonts.innerHTML = '';
      const label = document.createElement('p');
      label.className = 'lead-modal__results-label lead-modal__results-label--products';
      label.textContent = 'Fonts';
      resultsFonts.appendChild(label);

      const track = document.createElement('div');
      track.className = 'lead-modal__font-track';

      for (let i = 0; i < 3; i += 1) {
        track.appendChild(makeSkeletonCell('lead-modal__font-card'));
      }

      resultsFonts.appendChild(track);
    }

    resetProducts();
    resetGenerationCards();

  };

  const setResultError = (message) => {
    if (resultsStatus) {
      resultsStatus.textContent = message;
    }
    if (resultsContainer) {
      resultsContainer.classList.remove('is-loading');
      resultsContainer.classList.add('is-ready');
    }
    if (resultsLogos) {
      resultsLogos.innerHTML = '<p class="lead-modal__empty">No logos found.</p>';
    }
    if (resultsColors) {
      resultsColors.innerHTML = '<p class="lead-modal__empty">No colors found.</p>';
    }
    if (resultsFonts) {
      resultsFonts.innerHTML = '<p class="lead-modal__empty">No fonts found.</p>';
    }
    if (resultsProducts) {
      resultsProducts.innerHTML = '<p class="lead-modal__empty">No products found.</p>';
    }
  };

  const renderProducts = (products, queueReveal) => {
    if (!resultsProducts) {
      return;
    }

    resultsProducts.innerHTML = '';

    const label = document.createElement('p');
    label.className = 'lead-modal__results-label lead-modal__results-label--products';
    label.textContent = 'Products';
    resultsProducts.appendChild(label);

    if (!products.length) {
      const empty = document.createElement('p');
      empty.className = 'lead-modal__empty';
      empty.textContent = 'No products found.';
      resultsProducts.appendChild(empty);
      return;
    }

    const viewport = document.createElement('div');
    viewport.className = 'lead-modal__products-viewport';

    const track = document.createElement('div');
    track.className = 'lead-modal__products-track';

    products.forEach((product) => {
      if (!product || typeof product.imageUrl !== 'string' || !product.imageUrl.trim()) return;

      const card = document.createElement('article');
      card.className = 'lead-modal__product-card';

      const image = document.createElement('img');
      image.className = 'lead-modal__product-image';
      image.src = product.imageUrl;
      image.alt = typeof product.name === 'string' && product.name.trim()
        ? product.name
        : 'Product image';
      image.loading = 'lazy';

      card.appendChild(image);
      queueReveal(track, card);
    });

    viewport.appendChild(track);
    resultsProducts.appendChild(viewport);
  };

  const renderExtractionResults = async (brandData, productData) => {
    const revealQueue = [];
    const queueReveal = (parent, element) => {
      if (!(parent instanceof HTMLElement) || !(element instanceof HTMLElement)) return;
      revealQueue.push(() => {
        element.style.animation = 'leadModalAssetIn 0.32s ease both';
        parent.appendChild(element);
      });
    };

    const logos = Array.isArray(brandData?.logos) ? brandData.logos : [];
    const colors = Array.isArray(brandData?.colors) ? brandData.colors : [];
    const fonts = Array.isArray(brandData?.fonts) ? brandData.fonts : [];
    const products = Array.isArray(productData?.products) ? productData.products : [];
    const brandName = typeof brandData?.brandName === 'string'
      ? brandData.brandName.trim()
      : typeof brandData?.brand_name === 'string'
        ? brandData.brand_name.trim()
        : '';

    await preloadLeadModalAssets(brandData, productData);

    playResultsTitleSequence(brandName);

    if (resultsStatus) {
      resultsStatus.textContent = brandName
        ? `Here is what we found for ${brandName}.`
        : 'Here are the assets we found for your brand.';
    }

    if (resultsLogos) {
      resultsLogos.innerHTML = '';
      if (!logos.length) {
        resultsLogos.innerHTML = '<p class="lead-modal__empty">No logos found.</p>';
      } else {
        let insertedLogos = 0;
        logos.slice(0, 6).forEach((logo) => {
          if (!logo || typeof logo.url !== 'string' || !logo.url.trim()) return;
          const wrapper = document.createElement('div');
          wrapper.className = 'lead-modal__logo-item';
          const image = document.createElement('img');
          image.src = logo.url;
          image.alt = typeof logo.alt === 'string' && logo.alt.trim() ? logo.alt : 'Brand logo';
          wrapper.appendChild(image);
          queueReveal(resultsLogos, wrapper);
          insertedLogos += 1;
        });
        if (!insertedLogos) {
          resultsLogos.innerHTML = '<p class="lead-modal__empty">No logos found.</p>';
        }
      }
    }

    if (resultsColors) {
      resultsColors.innerHTML = '';
      if (!colors.length) {
        resultsColors.innerHTML = '<p class="lead-modal__empty">No colors found.</p>';
      } else {
        let insertedColors = 0;
        colors.slice(0, 8).forEach((color) => {
          if (!color || typeof color.hex !== 'string' || !color.hex.trim()) return;
          const item = document.createElement('div');
          item.className = 'lead-modal__color-item';

          const swatch = document.createElement('span');
          swatch.className = 'lead-modal__color-swatch';
          swatch.style.backgroundColor = color.hex;

          item.appendChild(swatch);
          queueReveal(resultsColors, item);
          insertedColors += 1;
        });
        if (!insertedColors) {
          resultsColors.innerHTML = '<p class="lead-modal__empty">No colors found.</p>';
        }
      }
    }

    if (resultsFonts) {
      resultsFonts.innerHTML = '';

      const label = document.createElement('p');
      label.className = 'lead-modal__results-label lead-modal__results-label--products';
      label.textContent = 'Fonts';
      resultsFonts.appendChild(label);

      if (!fonts.length) {
        const empty = document.createElement('p');
        empty.className = 'lead-modal__empty';
        empty.textContent = 'No fonts found.';
        resultsFonts.appendChild(empty);
      } else {
        const track = document.createElement('div');
        track.className = 'lead-modal__font-track';

        fonts.slice(0, 4).forEach((font) => {
          if (!font || typeof font.family !== 'string' || !font.family.trim()) return;

          const card = document.createElement('article');
          card.className = 'lead-modal__font-card';

          const preview = document.createElement('p');
          preview.className = 'lead-modal__font-preview';
          preview.textContent = 'Aa';
          preview.style.fontFamily = font.family;

          const name = document.createElement('p');
          name.className = 'lead-modal__font-name';
          name.textContent = font.family;
          name.style.fontFamily = font.family;

          const meta = document.createElement('p');
          meta.className = 'lead-modal__font-meta';
          meta.textContent = Array.isArray(font.usages) && font.usages.length
            ? font.usages.join(' / ')
            : 'Brand font';

          card.appendChild(preview);
          card.appendChild(name);
          card.appendChild(meta);
          queueReveal(track, card);
        });

        resultsFonts.appendChild(track);
      }
    }

    renderProducts(products, queueReveal);
    refreshGeneratedCardsWithProducts();

    clearAssetRevealTimers();
    revealQueue.forEach((insert, index) => {
      const timerId = window.setTimeout(insert, index * 80);
      assetRevealTimers.push(timerId);
    });

    const revealDuration = revealQueue.length ? revealQueue.length * 80 + 180 : 0;
    const assetsReadyTimer = window.setTimeout(() => {
      resultsContainer?.classList.add('is-assets-ready');
    }, revealDuration);
    assetRevealTimers.push(assetsReadyTimer);

    if (resultsContainer) {
      resultsContainer.classList.remove('is-loading');
      resultsContainer.classList.remove('is-ready');
      window.requestAnimationFrame(() => {
        resultsContainer.classList.add('is-ready');
      });
    }
  };

  closeTriggers.forEach((trigger) => {
    trigger.addEventListener('click', closeLeadModal);
  });

  if (teaserButton) {
    teaserButton.addEventListener('click', openLeadModal);
  }

  if (websiteInput instanceof HTMLInputElement) {
    websiteInput.addEventListener('input', () => {
      websiteInput.setCustomValidity('');
    });

    websiteInput.addEventListener('blur', () => {
      updateLeadWebsiteValidity();
      websiteInput.reportValidity();
    });
  }

  if (nextButton) {
    nextButton.addEventListener('click', () => {
      setLeadModalStep(2);
      window.setTimeout(() => {
        if (websiteInput instanceof HTMLInputElement) {
          websiteInput.focus();
        }
      }, 220);
    });
  }

  if (backButton) {
    backButton.addEventListener('click', () => {
      setLeadModalStep(1);
    });
  }

  if (restartButton) {
    restartButton.addEventListener('click', () => {
      setLeadModalStep(2);
      window.setTimeout(() => {
        if (websiteInput instanceof HTMLInputElement) {
          websiteInput.focus();
        }
      }, 220);
    });
  }

  if (bookButton) {
    bookButton.addEventListener('click', () => {
      closeLeadModal();
      openCalendlyPopup();
    });
  }

  if (leadForm) {
    leadForm.addEventListener('submit', async (event) => {
      event.preventDefault();
      if (!(websiteInput instanceof HTMLInputElement)) return;
      if (!updateLeadWebsiteValidity()) {
        websiteInput.reportValidity();
        return;
      }
      if (!websiteInput.reportValidity()) return;

      const submitButton = leadForm.querySelector('button[type="submit"]');
      const originalSubmitLabel = submitButton ? submitButton.textContent : '';

      const website = websiteInput.value.trim();
      sessionStorage.setItem('leadModalWebsite', website);

      resetResults();
      setLeadModalStep(3);
      if (resultsProgressBar instanceof HTMLElement) {
        resultsProgressBar.classList.remove('is-running');
        void resultsProgressBar.offsetWidth;
        resultsProgressBar.classList.add('is-running');
      }
      clearResultsExpandTimer();
      resultsExpandTimer = window.setTimeout(() => {
        if (leadModalDialog?.dataset.step !== '3') return;
        leadModalDialog.classList.add('lead-modal__dialog--expanded');
        resultsContainer?.classList.add('is-expanded');
      }, 150);

      if (submitButton instanceof HTMLButtonElement) {
        submitButton.disabled = true;
        submitButton.textContent = 'Analyzing...';
      }

      try {
        const brandContextUrl = await logLeadRequest('brandContext request', `/api/leads/brandContext?url=${encodeURIComponent(website)}`);
        const brandProductsUrl = await logLeadRequest('brandProducts request', `/api/leads/brandProducts?url=${encodeURIComponent(website)}`);
        const assetsResponse = await fetch(brandContextUrl, { method: 'GET' });
        const productsResponsePromise = fetch(brandProductsUrl, { method: 'GET' })
          .catch((error) => {
            console.warn('[BrandProducts] request failed:', error);
            return null;
          });

        if (!assetsResponse.ok) {
          throw new Error('Could not fetch brand context right now.');
        }

        const payload = await assetsResponse.json();
        console.log('[BrandContext] extraction response:', payload);
        const isSuccess = payload && typeof payload === 'object' && payload.success === true;
        if (isSuccess) {
          const brandData = extractBrandContext(payload);
          requestGeneratedHeroes(website, heroGenerationRunId);
          sessionStorage.setItem('leadModalBrandContext', JSON.stringify(payload));
          const productsResponse = await productsResponsePromise;
          let productsPayload = null;
          if (productsResponse?.ok) {
            productsPayload = await productsResponse.json();
          }
          if (productsPayload && productsPayload.ok === true) {
            sessionStorage.setItem('leadModalBrandProducts', JSON.stringify(productsPayload.data));
          }
          await renderExtractionResults(brandData, productsPayload?.data);
        } else {
          const errorMessage = payload && typeof payload.message === 'string'
            ? payload.message
            : 'We could not find brand context for that URL.';
          setResultError(errorMessage);
        }
      } catch (error) {
        const message = error instanceof Error ? error.message : 'Could not fetch brand context right now.';
        console.error('[BrandContext] extraction error:', error);
        setResultError(message);
      } finally {
        if (submitButton instanceof HTMLButtonElement) {
          submitButton.disabled = false;
          submitButton.textContent = originalSubmitLabel;
        }
      }
    });
  }

  document.addEventListener('keydown', (event) => {
    if (event.key === 'Escape' && leadModal.classList.contains('is-open')) {
      closeLeadModal();
    }
  });

  if (!isLeadModalBlocked()) {
    window.setTimeout(openLeadModal, 5000);
  }
})();

// ── Stats: scroll-driven, viscous slide-in from the right, then snap ───────
// Each stat's progress target comes from its own scroll position; its visible
// progress eases toward that target every frame (VISCOSITY), so it trails the
// scroll like it's moving through something thick. Stats sharing a row are
// offset so they come in one after another, left to right, with
// well-separated snap points; stacked stats (phones) follow their own position. Once a
// stat's visible progress passes SNAP_AT it glides home and counts up (400ms),
// then stays put. Final values are in the markup, so without JS (or with
// reduced motion) the stats simply show their end state.
(function initStatBlocks() {
  const blocks = Array.from(document.querySelectorAll('[data-stat]'));
  if (!blocks.length) return;
  if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;

  const COUNT_DURATION = 400; // ms, count-up
  const SNAP_AT = 0.6; // fraction of a stat's own progress where it snaps in
  // Count-up starts earlier, while the stat is still sliding in.
  const COUNT_AT = 0.25;
  // Scroll range, as fractions of viewport height for the row's top edge:
  // overall progress 0 when it is at START, 1 when it reaches END.
  const START = 1.0;
  const END = 0.25;
  // Stat i in a row starts OFFSET later and takes LENGTH of the range, so the
  // snap points land at ~24%, ~42% and ~60% of the range.
  const OFFSET = 0.18;
  const LENGTH = 0.4;
  // Share of the remaining distance covered per 60fps frame (lower = thicker).
  const VISCOSITY = 0.1;
  const easeOut = (t) => 1 - Math.pow(1 - t, 3);
  const clamp01 = (v) => Math.min(1, Math.max(0, v));

  const state = blocks.map((block) => ({
    block,
    valueEl: block.querySelector('[data-count-to]'),
    order: 0,
    target: 0,
    current: 0,
    counted: false,
    snapped: false
  }));

  function format(el, value) {
    const decimals = Number(el.dataset.decimals) || 0;
    return (el.dataset.prefix || '') + value.toFixed(decimals) + (el.dataset.suffix || '');
  }

  function countUp(item) {
    if (item.counted) return;
    item.counted = true;
    const { valueEl } = item;
    const from = Number(valueEl?.dataset.countFrom) || 0;
    const to = Number(valueEl?.dataset.countTo) || 0;
    const start = performance.now();

    function frame(now) {
      const t = Math.min(1, (now - start) / COUNT_DURATION);
      const eased = easeOut(t);
      if (valueEl) valueEl.textContent = format(valueEl, from + (to - from) * eased);
      if (t < 1) window.requestAnimationFrame(frame);
    }
    window.requestAnimationFrame(frame);
  }

  // Stats sharing a row (same top) are sequenced left to right; stacked
  // stats (phones) each follow their own position, so their order is 0.
  function measureOrder() {
    const rows = new Map();
    state.forEach((item) => {
      const top = Math.round(item.block.offsetTop);
      if (!rows.has(top)) rows.set(top, []);
      rows.get(top).push(item);
    });
    rows.forEach((items) => {
      items
        .sort((x, y) => x.block.offsetLeft - y.block.offsetLeft)
        .forEach((item, index) => {
          item.order = index;
        });
    });
  }

  function snap(item) {
    item.snapped = true;
    item.block.classList.add('is-snapped');
    item.block.style.setProperty('--stat-x', '0px');
    item.block.style.setProperty('--stat-o', '1');
    countUp(item);
  }

  function render(item) {
    const eased = easeOut(item.current);
    const distance = Math.min(window.innerWidth * 0.4, 520);
    item.block.style.setProperty('--stat-x', `${((1 - eased) * distance).toFixed(1)}px`);
    item.block.style.setProperty('--stat-o', eased.toFixed(3));
  }

  function measureTargets() {
    const vh = window.innerHeight;
    state.forEach((item) => {
      if (item.snapped) return;
      const top = item.block.getBoundingClientRect().top;
      const raw = clamp01((START * vh - top) / ((START - END) * vh));
      item.target = clamp01((raw - item.order * OFFSET) / LENGTH);
    });
  }

  let running = false;
  let lastTime = 0;

  function tick(now) {
    const dt = Math.min(64, now - lastTime || 16.7);
    lastTime = now;
    // Frame-rate independent easing toward the scroll target.
    const k = 1 - Math.pow(1 - VISCOSITY, dt / 16.7);
    let moving = false;

    state.forEach((item) => {
      if (item.snapped) return;
      const diff = item.target - item.current;
      item.current = Math.abs(diff) < 0.0005 ? item.target : item.current + diff * k;
      if (item.current >= COUNT_AT) countUp(item);
      if (item.current >= SNAP_AT) {
        snap(item);
        return;
      }
      render(item);
      if (item.current !== item.target) moving = true;
    });

    if (state.every((item) => item.snapped)) {
      running = false;
      window.removeEventListener('scroll', onScroll);
      window.removeEventListener('resize', onResize);
      return;
    }
    if (moving) {
      window.requestAnimationFrame(tick);
    } else {
      running = false;
    }
  }

  function start() {
    if (running) return;
    running = true;
    lastTime = performance.now();
    window.requestAnimationFrame(tick);
  }

  function onScroll() {
    measureTargets();
    start();
  }

  function onResize() {
    measureOrder();
    onScroll();
  }

  state.forEach((item) => {
    if (item.valueEl) item.valueEl.textContent = format(item.valueEl, Number(item.valueEl.dataset.countFrom) || 0);
    item.block.classList.add('is-tracking');
    render(item);
  });
  measureOrder();
  onScroll();
  window.addEventListener('scroll', onScroll, { passive: true });
  window.addEventListener('resize', onResize);
})();

// ── Case rows: layer the "after" dashboard on as the row scrolls in ─────────
// The front ("after") screenshot rises into place over the "before" one, its
// progress mapped to scroll with the same viscous lag as the stats. Past
// SNAP_AT it glides the rest of the way and stays. Straight translate only:
// the screenshots never rotate or skew. Without JS / with reduced motion the
// screenshot is simply shown in place.
(function initCaseLayers() {
  const shots = Array.from(document.querySelectorAll('.case-row__shot--front'));
  if (!shots.length) return;
  if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;

  // Progress 0 when the visual's top is at START of the viewport height,
  // 1 when it reaches END.
  const START = 0.85;
  const END = 0.35;
  const SNAP_AT = 0.6;
  const VISCOSITY = 0.1;
  const easeOut = (t) => 1 - Math.pow(1 - t, 3);
  const clamp01 = (v) => Math.min(1, Math.max(0, v));

  const items = shots.map((shot) => ({
    shot,
    visual: shot.closest('.case-row__visual') || shot,
    target: 0,
    current: 0,
    snapped: false
  }));

  function render(item) {
    const eased = easeOut(item.current);
    const distance = Math.min(140, window.innerWidth * 0.1);
    item.shot.style.setProperty('--layer-y', `${((1 - eased) * distance).toFixed(1)}px`);
    item.shot.style.setProperty('--layer-o', eased.toFixed(3));
  }

  function snap(item) {
    item.snapped = true;
    item.shot.classList.add('is-layered');
    item.shot.style.setProperty('--layer-y', '0px');
    item.shot.style.setProperty('--layer-o', '1');
  }

  function measure() {
    const vh = window.innerHeight;
    items.forEach((item) => {
      if (item.snapped) return;
      const top = item.visual.getBoundingClientRect().top;
      item.target = clamp01((START * vh - top) / ((START - END) * vh));
    });
  }

  let running = false;
  let lastTime = 0;

  function tick(now) {
    const dt = Math.min(64, now - lastTime || 16.7);
    lastTime = now;
    const k = 1 - Math.pow(1 - VISCOSITY, dt / 16.7);
    let moving = false;

    items.forEach((item) => {
      if (item.snapped) return;
      const diff = item.target - item.current;
      item.current = Math.abs(diff) < 0.0005 ? item.target : item.current + diff * k;
      if (item.current >= SNAP_AT) {
        snap(item);
        return;
      }
      render(item);
      if (item.current !== item.target) moving = true;
    });

    if (items.every((item) => item.snapped)) {
      running = false;
      window.removeEventListener('scroll', onScroll);
      window.removeEventListener('resize', onScroll);
      return;
    }
    if (moving) {
      window.requestAnimationFrame(tick);
    } else {
      running = false;
    }
  }

  function onScroll() {
    measure();
    if (running) return;
    running = true;
    lastTime = performance.now();
    window.requestAnimationFrame(tick);
  }

  items.forEach((item) => {
    item.shot.classList.add('is-layering');
    render(item);
  });
  onScroll();
  window.addEventListener('scroll', onScroll, { passive: true });
  window.addEventListener('resize', onScroll);
})();

// ── "Ask your AI about us" menu: close on outside click, Escape, or a pick ─
(function initAskAiMenu() {
  const menu = document.querySelector('.ask-ai__menu');
  if (!menu) return;
  const close = () => { menu.open = false; };

  document.addEventListener('click', (event) => {
    if (menu.open && !menu.contains(event.target)) close();
  });
  document.addEventListener('keydown', (event) => {
    if (event.key === 'Escape' && menu.open) {
      close();
      menu.querySelector('summary').focus();
    }
  });
  menu.querySelectorAll('.ask-ai__option').forEach((link) => {
    link.addEventListener('click', () => window.setTimeout(close, 0));
  });
})();

// ── Story tiles: thumbnail until clicked, then the player loads in place ───
(function initStoryVideos() {
  document.querySelectorAll('.story[data-yt]').forEach((tile) => {
    tile.addEventListener('click', () => {
      const iframe = document.createElement('iframe');
      iframe.src = `https://www.youtube-nocookie.com/embed/${tile.dataset.yt}?autoplay=1&rel=0`;
      iframe.allow = 'autoplay; encrypted-media; picture-in-picture';
      iframe.allowFullscreen = true;
      iframe.title = tile.getAttribute('aria-label');
      tile.appendChild(iframe);
    }, { once: true });
  });
})();

// ── "We're selective" statement: grey letters fill to black as you scroll ──
// The grey part of the sentence is split into letters (grouped per word so
// lines never break mid-word). A scrubbed GSAP stagger snaps them to the
// foreground colour one after another: a hard cut, no gradient edge. Screen
// readers get the plain sentence; with reduced motion nothing is split.
(function initSelectiveFill() {
  const text = document.querySelector('.selective__text');
  if (!text || !window.gsap || !window.ScrollTrigger) return;
  if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;

  window.gsap.registerPlugin(window.ScrollTrigger);

  const plain = text.textContent.replace(/\s+/g, ' ').trim();
  const visual = document.createElement('span');
  visual.setAttribute('aria-hidden', 'true');
  const chars = [];

  // Split each text node into word groups of letter spans; keep <strong>.
  const splitInto = (source, target) => {
    source.childNodes.forEach((node) => {
      if (node.nodeType === Node.TEXT_NODE) {
        node.textContent.split(/(\s+)/).forEach((part) => {
          if (!part) return;
          if (/^\s+$/.test(part)) {
            target.appendChild(document.createTextNode(' '));
            return;
          }
          const word = document.createElement('span');
          word.className = 'selective__word';
          [...part].forEach((ch) => {
            const c = document.createElement('span');
            c.className = 'selective__char';
            c.dataset.ch = ch;
            c.textContent = ch;
            word.appendChild(c);
            chars.push(c);
          });
          target.appendChild(word);
        });
      } else if (node.nodeType === Node.ELEMENT_NODE) {
        const clone = node.cloneNode(false);
        splitInto(node, clone);
        target.appendChild(clone);
      }
    });
  };
  splitInto(text, visual);

  const sr = document.createElement('span');
  sr.className = 'sr-only';
  sr.textContent = plain;
  text.replaceChildren(sr, visual);

  // Only the grey letters animate; the lead sentence (<strong>) stays dark.
  const grey = chars.filter((c) => !c.closest('strong'));
  if (!grey.length) return;
  const lead = text.querySelector('strong') || document.body;
  const from = getComputedStyle(grey[0]);
  const to = getComputedStyle(lead);

  // Each letter turns black and bold (to the lead sentence's weight) at once.
  window.gsap.fromTo(
    grey,
    { color: from.color, fontWeight: from.fontWeight },
    {
      color: to.color,
      fontWeight: to.fontWeight,
      // Hard cut: each letter snaps from grey/light to black/bold in turn,
      // with no gradient edge. Scrub still smooths the scroll position.
      ease: 'steps(1)',
      duration: 0.08,
      stagger: 0.08,
      scrollTrigger: {
        trigger: text,
        start: 'top 85%',
        end: 'bottom 45%',
        scrub: 0.8
      }
    }
  );
})();

// ── Case row titles: staggered word-by-word fade-up on scroll ──────────────
// Each title is split into word spans; when it scrolls into view the words
// fade up one after another. Without JS / with reduced motion the title is
// left as plain text.
(function initCaseTitleWords() {
  const titles = document.querySelectorAll('.case-row__title');
  if (!titles.length) return;
  if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  if (!('IntersectionObserver' in window)) return;

  const STAGGER = 130; // ms between words

  titles.forEach((title) => {
    const words = title.textContent.trim().split(/\s+/);
    title.setAttribute('aria-label', words.join(' '));
    title.textContent = '';
    words.forEach((word, index) => {
      const span = document.createElement('span');
      span.className = 'case-row__word';
      span.setAttribute('aria-hidden', 'true');
      span.style.setProperty('--word-delay', `${index * STAGGER}ms`);
      span.textContent = word;
      title.appendChild(span);
      if (index < words.length - 1) title.appendChild(document.createTextNode(' '));
    });
    title.classList.add('is-split');
  });

  const observer = new IntersectionObserver(
    (entries) => {
      entries.forEach((entry) => {
        if (!entry.isIntersecting) return;
        entry.target.classList.add('is-words-in');
        observer.unobserve(entry.target);
      });
    },
    // Fires once the title has scrolled about a third of the way up the screen.
    { threshold: 0.6, rootMargin: '0px 0px -30% 0px' }
  );
  titles.forEach((title) => observer.observe(title));
})();

// ── Scroll-reveal: fade-up sections and cards as they enter the viewport ─────
(function initScrollReveal() {
  if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  if (!('IntersectionObserver' in window)) return;

  const targets = document.querySelectorAll(
    [
      '.case-row',
      '.client-logos__subhead',
      '.stories__title',
      '.story',
      '.tiers__title',
      '.plan',
      '.email-marquee__title',
      '.team-title',
      '.person-card',
      '.faq__head',
      '.faq__item'
    ].join(', ')
  );
  if (!targets.length) return;

  const observer = new IntersectionObserver(
    (entries) => {
      entries.forEach((entry) => {
        if (entry.isIntersecting) {
          entry.target.classList.add('is-visible');
          observer.unobserve(entry.target);
        }
      });
    },
    { threshold: 0.1, rootMargin: '0px 0px -36px 0px' }
  );

  const siblingCount = new Map();
  targets.forEach((el) => {
    const parent = el.parentElement;
    const index = siblingCount.get(parent) || 0;
    siblingCount.set(parent, index + 1);
    el.style.setProperty('--reveal-delay', Math.min(index * 70, 280) + 'ms');
    el.classList.add('reveal');
    observer.observe(el);
  });
})();

(function initInitialHashScroll() {
  if (!window.location.hash) return;

  if ('scrollRestoration' in history) {
    history.scrollRestoration = 'manual';
  }

  function scrollToHash() {
    const id = decodeURIComponent(window.location.hash.slice(1));
    if (!id) return;
    const target = document.getElementById(id);
    if (!target) return;

    const headerOffset = 88;
    const top = Math.max(0, window.scrollY + target.getBoundingClientRect().top - headerOffset);
    const html = document.documentElement;
    const previousBehavior = html.style.scrollBehavior;
    html.style.scrollBehavior = 'auto';
    window.scrollTo(0, top);
    html.style.scrollBehavior = previousBehavior;
  }

  document.addEventListener('DOMContentLoaded', scrollToHash);
  window.addEventListener('load', () => {
    requestAnimationFrame(scrollToHash);
    window.setTimeout(scrollToHash, 200);
  });

  if (document.readyState === 'complete') {
    requestAnimationFrame(scrollToHash);
  }
})();
