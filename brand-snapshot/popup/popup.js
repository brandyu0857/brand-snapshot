// Brand Snapshot Popup JavaScript v16.0
class PaletteSnapshotPopup {
  constructor() {
    this.state = {
      loading: true,
      data: null,
      error: null
    };
    
    this.currentScreenshot = null;
    // Store full page screenshot separately; preview uses viewport only
    this.currentFullScreenshot = null;
    
    this.elements = {
      loadingState: document.getElementById('loading-state'),
      errorState: document.getElementById('error-state'),
      successState: document.getElementById('success-state'),
      pageFavicon: document.getElementById('page-favicon'),
      pageTitle: document.getElementById('page-title'),
      pageUrl: document.getElementById('page-url'),
      
              colorGrid: document.getElementById('color-grid'),
        fontList: document.getElementById('font-list'),
              // WIREFRAME ELEMENTS - COMMENTED OUT
      // wireframePreview: document.getElementById('wireframe-preview'),
      // wireframeImage: document.getElementById('wireframe-image'),
      // copyWireframeBtn: document.getElementById('copy-wireframe'),
      // downloadWireframeBtn: document.getElementById('download-wireframe'),
      colorCount: document.getElementById('color-count'),
      fontCount: document.getElementById('font-count'),
      retryBtn: document.getElementById('retry-btn'),
      errorMessage: document.getElementById('error-message'),
      toast: document.getElementById('toast'),
      toastMessage: document.getElementById('toast-message'),
      screenshotPreview: document.getElementById('screenshot-preview'),
      screenshotImage: document.getElementById('screenshot-image'),
      copyScreenshot: document.getElementById('copy-screenshot'),
      downloadScreenshot: document.getElementById('download-screenshot'),
      // New action buttons
      copyFullBtn: document.getElementById('copy-full'),
      downloadFullBtn: document.getElementById('download-full'),
      generateReportBtn: document.getElementById('generate-report')
    };
    
    this.setupEventListeners();
    this.initialize();
  }

  // --- Color utilities for UI sorting ---
  normalizeHex(hex) {
    if (!hex) return null;
    let h = hex.toString().trim();
    if (h[0] !== '#') h = '#' + h;
    if (h.length === 4) {
      // Expand #RGB → #RRGGBB
      h = '#' + h[1] + h[1] + h[2] + h[2] + h[3] + h[3];
    }
    return h.toUpperCase();
  }

  getColorBrightness(hex) {
    const h = this.normalizeHex(hex);
    if (!h || h.length !== 7) return 0;
    const r = parseInt(h.slice(1, 3), 16);
    const g = parseInt(h.slice(3, 5), 16);
    const b = parseInt(h.slice(5, 7), 16);
    // Relative luminance approximation (perceived brightness)
    return 0.2126 * r + 0.7152 * g + 0.0722 * b;
  }

  setupEventListeners() {
    // Retry button
    this.elements.retryBtn.addEventListener('click', () => {
      this.initialize();
    });

    // Screenshot functionality
    this.elements.copyScreenshot.addEventListener('click', () => {
      this.copyScreenshotToClipboard();
    });

    this.elements.downloadScreenshot.addEventListener('click', () => {
      this.downloadScreenshot();
    });

    // New screenshot action handlers
    this.elements.copyFullBtn?.addEventListener('click', async () => {
      await this.captureFullPage();
      await this.copyFullToClipboard();
    });

    this.elements.downloadFullBtn?.addEventListener('click', async () => {
      await this.captureFullPage();
      await this.downloadFullScreenshot();
    });

    // Optional power-user trigger: double-click the Page Screenshot title to capture full page
    try {
      const headerEl = document.querySelector('.section-header h2');
      headerEl?.addEventListener('dblclick', () => this.captureFullPage());
    } catch (_) {}

    // Generate brand report
    this.elements.generateReportBtn?.addEventListener('click', () => {
      this.generateBrandReport();
    });

    // Wireframe functionality removed
  }

  async initialize() {
    this.setState({ loading: true, error: null });
    
    try {
      // Get current tab
      const [activeTab] = await chrome.tabs.query({ active: true, currentWindow: true });
      
      if (!activeTab) {
        throw new Error('No active tab found');
      }
      
      // Check if the tab URL is accessible
      if (this.isRestrictedUrl(activeTab.url)) {
        throw new Error('Cannot analyze this page. Brand Snapshot works on regular websites, but not on browser pages like chrome://, file://, or extension pages.\n\nTip: Try visiting a regular website like github.com or google.com');
      }
      
      // Request page analysis
      const response = await this.sendMessage({
        type: 'GET_PAGE_DATA',
        tabId: activeTab.id
      });
      
      // Handle no response (extension communication failure)
      if (!response) {
        throw new Error('Extension communication failed. Please reload the extension and try again.');
      }
      
      if (response.error) {
        throw new Error(response.error);
      }
      
      if (response.success && response.data) {
        this.setState({ 
          loading: false, 
          data: response.data, 
          error: null 
        });
        this.renderData(response.data);
        
        // Capture current visible area automatically
        this.captureVisibleAreaAuto();
      } else {
        throw new Error('Page analysis failed. Please refresh the page and try again.');
      }
    } catch (error) {
      let errorMessage = error.message;
      
      // Provide more helpful error messages
      if (errorMessage.includes('Extension communication')) {
        errorMessage += '\n\nTip: Go to chrome://extensions/, find Brand Snapshot, and click the refresh button.';
      } else if (errorMessage.includes('Cannot analyze')) {
        errorMessage += '\n\nTip: Try visiting a regular website like github.com or google.com';
      } else if (errorMessage.includes('No design elements')) {
        errorMessage += '\n\nTip: Try a website with more visual content like dribbble.com or apple.com';
      }
      
      this.setState({ 
        loading: false, 
        error: errorMessage 
      });
    }
  }

  sendMessage(message) {
    return new Promise((resolve, reject) => {
      // Longer timeout for screenshot operations
      const timeoutDuration = message.type === 'CAPTURE_FULL_PAGE' ? 30000 : 10000;
      const timeout = setTimeout(() => {
        reject(new Error('Extension communication timeout. Please reload the extension.'));
      }, timeoutDuration);
      
      try {
        chrome.runtime.sendMessage(message, (response) => {
          clearTimeout(timeout);
          
          // Check for Chrome runtime errors
          if (chrome.runtime.lastError) {
            reject(new Error(`Extension error: ${chrome.runtime.lastError.message}`));
            return;
          }
          
          resolve(response);
        });
      } catch (error) {
        clearTimeout(timeout);
        reject(new Error(`Extension communication failed: ${error.message}`));
      }
    });
  }

  isRestrictedUrl(url) {
    const restrictedPatterns = [
      /^chrome:\/\//,
      /^chrome-extension:\/\//,
      /^chrome-search:\/\//,
      /^file:\/\//,
      /^about:/,
      /^moz-extension:\/\//,
      /^edge:\/\//
    ];
    
    return restrictedPatterns.some(pattern => pattern.test(url));
  }

  setState(newState) {
    this.state = { ...this.state, ...newState };
    this.updateUI();
  }

  updateUI() {
    const { loading, error, data } = this.state;
    
    // Hide all states first
    this.elements.loadingState.classList.add('hidden');
    this.elements.errorState.classList.add('hidden');
    this.elements.successState.classList.add('hidden');
    
    if (loading) {
      this.elements.loadingState.classList.remove('hidden');
    } else if (error) {
      this.elements.errorState.classList.remove('hidden');
      this.elements.errorMessage.textContent = error;
    } else if (data) {
      this.elements.successState.classList.remove('hidden');
    }
  }

      renderData(data) {
      this.renderPageInfo(data.pageInfo);
      this.renderFonts(data.fonts || []);
      this.renderColors(data.fontColors || [], data.backgroundColors || []);
      // Wireframe code removed (feature deprecated)
    }

  renderPageInfo(pageInfo) {
    if (pageInfo.favicon) {
      this.elements.pageFavicon.src = pageInfo.favicon;
      this.elements.pageFavicon.style.display = 'block';
    } else {
      this.elements.pageFavicon.style.display = 'none';
    }
    
    this.elements.pageTitle.textContent = pageInfo.title || 'Untitled Page';
    this.elements.pageUrl.textContent = this.formatUrl(pageInfo.url || pageInfo.hostname || '');
  }

  async fetchImageAsDataUrl(url) {
    try {
      const res = await fetch(url, { mode: 'cors', cache: 'no-cache' });
      if (!res.ok) return null;
      const blob = await res.blob();
      return await new Promise((resolve) => {
        const reader = new FileReader();
        reader.onload = () => resolve(reader.result);
        reader.onerror = () => resolve(null);
        reader.readAsDataURL(blob);
      });
    } catch (_) {
      return null;
    }
  }

  async getFaviconDataUrl(page) {
    try {
      const urls = [];
      if (page?.favicon) urls.push(page.favicon);
      // Try origin favicon
      try {
        const origin = new URL(page?.url || ('https://' + (page?.hostname || ''))).origin;
        urls.push(origin + '/favicon.ico');
      } catch (_) {}
      // Google favicon service as reliable fallback (CORS-enabled)
      try {
        const hostname = (page?.hostname) || (new URL(page?.url)).hostname;
        urls.push(`https://www.google.com/s2/favicons?domain=${hostname}&sz=64`);
      } catch (_) {}

      for (const u of urls) {
        const dataUrl = await this.fetchImageAsDataUrl(u);
        if (dataUrl) return dataUrl;
      }
      return null;
    } catch (_) {
      return null;
    }
  }

  async generateBrandReport() {
    try {
      const data = this.state.data;
      if (!data) return;

      const page = data.pageInfo || {};
      const fonts = data.fonts || [];
      const fontHeading = fonts.find(f => f.type === 'heading') || fonts[0];
      const fontBody = fonts.find(f => f.type === 'body') || fonts[1] || fonts[0];
      // Sort colors by frequency (most used first) for premium report
      const sortByFrequency = (arr) => [...(arr || [])].sort((a, b) => (b.count||0) - (a.count||0));
      const fontColors = sortByFrequency(data.fontColors || []);
      const backgroundColors = sortByFrequency(data.backgroundColors || []);
      const viewportImg = this.currentScreenshot?.dataUrl || '';
      // Canvas + layout constants (premium dark theme)
      const canvasW = 1200; // overall image width
      const contentMaxW = 980; // centered content width (A4-friendly)
      const bg = '#121212';
      const text = '#F5F6F7';
      const muted = '#A0A0A0';
      const divider = 'rgba(255,255,255,0.08)';
      const pad = 24; // gutters (>=24 mobile, >=32 desktop)
      const sectionSpace = 40; // between sections
      const subSpace = 16; // spacing inside sections

      // Dynamic height calculation
      const colorRows = Math.max(fontColors.length, backgroundColors.length);
      const colorRowH = 52; // 40px swatch + 12px below
      const headerH = 92;
      const fontsH = 236; // extra vertical room for two-column previews and added spacing
      const colorsH = 28 + colorRows * colorRowH;
      const screenshotH = 380;
      const footerH = 28;
      const canvasH = pad*2 + headerH + sectionSpace + fontsH + sectionSpace + colorsH + sectionSpace + screenshotH + sectionSpace + footerH;

      const canvas = document.createElement('canvas');
      canvas.width = canvasW;
      canvas.height = canvasH;
      const ctx = canvas.getContext('2d');

      // Background
      ctx.fillStyle = bg;
      ctx.fillRect(0, 0, canvasW, canvasH);

      // Content frame
      const contentX = Math.round((canvasW - contentMaxW) / 2);
      const contentW = contentMaxW;
      const pairingColumnW = Math.floor(contentW * 0.44); // reduce font pairing column width
      let y = pad + 10;

      // Helpers
      const setFont = (weight, sizePx, family = 'Inter, system-ui, -apple-system, Segoe UI, Roboto, sans-serif') => {
        ctx.font = `${weight} ${sizePx}px ${family}`;
      };
      const drawDivider = () => {
        ctx.strokeStyle = divider;
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.moveTo(contentX, y);
        ctx.lineTo(contentX + contentW, y);
        ctx.stroke();
        y += sectionSpace;
      };
      const drawUpperLabel = (label, x, y0) => {
        const s = (label || '').toUpperCase();
        ctx.fillStyle = 'rgba(255,255,255,0.54)';
        ctx.textAlign = 'left';
        ctx.textBaseline = 'alphabetic';
        // Simulate letter-spacing +0.4px
        setFont('700', 11);
        let cursor = x; const spacing = 0.4; // px
        for (let i = 0; i < s.length; i++) {
          const ch = s[i];
          ctx.fillText(ch, cursor, y0);
          cursor += ctx.measureText(ch).width + spacing;
        }
      };

      // Header (Brand Info)
      const siteName = page.title || 'Untitled Page';
      const siteUrl = this.formatUrl(page.url || page.hostname || '');
      const dateStr = new Date().toLocaleString();

      // Favicon circle left (24px diameter). Fetch as data URL to avoid canvas tainting
      const faviconDataUrl = await this.getFaviconDataUrl(page);
      const r = 12; const cx = contentX + r; const cy = y + r + 8;
      ctx.save();
      ctx.beginPath(); ctx.arc(cx, cy, r, 0, Math.PI * 2); ctx.clip();
      if (faviconDataUrl) {
        const fav = new Image();
        await new Promise(res => { fav.onload = res; fav.onerror = res; fav.src = faviconDataUrl; });
        ctx.drawImage(fav, cx - r, cy - r, r*2, r*2);
      } else {
        // Placeholder: gradient circle with initial
        const grd = ctx.createLinearGradient(cx - r, cy - r, cx + r, cy + r);
        grd.addColorStop(0, '#4F46E5');
        grd.addColorStop(1, '#9333EA');
        ctx.fillStyle = grd; ctx.fillRect(cx - r, cy - r, r*2, r*2);
        ctx.restore();
        ctx.fillStyle = '#FFFFFF'; setFont('700', 10);
        const initial = (page?.hostname?.[0] || siteName?.[0] || '•').toUpperCase();
        ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
        ctx.fillText(initial, cx, cy + 1);
        ctx.save();
      }
      ctx.restore();
      // Site title & URL
      setFont('600', 20); ctx.fillStyle = text; ctx.textAlign = 'left'; ctx.textBaseline = 'alphabetic';
      ctx.fillText(siteName, contentX + 40, y + 20);
      setFont('500', 13); ctx.fillStyle = muted;
      ctx.fillText(siteUrl, contentX + 40, y + 20 + subSpace);
      // Date right-aligned
      setFont('500', 13); ctx.fillStyle = muted; ctx.textAlign = 'right';
      // Short date format
      const shortDate = new Date().toLocaleString(undefined, { month: 'short', day: 'numeric', year: 'numeric', hour: 'numeric', minute: '2-digit' });
      ctx.fillText(shortDate, contentX + contentW, y + 20);
      y += headerH - 16;
      drawDivider();

      // Font Pairing
      // Section title
      setFont('600', 18); ctx.fillStyle = text; ctx.textAlign = 'left';
      ctx.fillText('Font Pairing', contentX, y);
      y += subSpace + 2;
      // Labels (11px uppercase with slight letter-spacing)
      drawUpperLabel('HEADING', contentX, y);
      drawUpperLabel('BODY', contentX + pairingColumnW + 40, y);
      y += subSpace;
      // Names
      setFont('700', 16); ctx.fillStyle = text;
      // Only show family (omit weight)
      ctx.fillText(`${fontHeading?.family || 'Unknown'}`.trim(), contentX, y);
      ctx.fillText(`${fontBody?.family || 'Unknown'}`.trim(), contentX + pairingColumnW + 40, y);
      // Add more breathing room before samples
      y += subSpace + 28;
      // Two-column previews
      const headingX = contentX;
      const bodyX = contentX + pairingColumnW + 40;
      const sampleGap = 22;
      // Heading preview (left)
      setFont('700', 28, `${fontHeading?.family || 'Inter'}, sans-serif`); ctx.fillStyle = text;
      ctx.fillText('The quick brown fox', headingX, y);
      setFont('400', 16, `${fontHeading?.family || 'Inter'}, sans-serif`);
      ctx.fillText('0123456789', headingX, y + sampleGap);
      // Body preview (right)
      setFont('600', 18, `${fontBody?.family || 'Inter'}, sans-serif`);
      ctx.fillText('The quick brown fox', bodyX, y);
      setFont('400', 14, `${fontBody?.family || 'Inter'}, sans-serif`);
      ctx.fillText('0123456789', bodyX, y + sampleGap);
      // Move past previews
      y += (fontsH - 64);
      drawDivider();

      // Color Palette
      setFont('600', 18); ctx.fillStyle = text; ctx.textAlign = 'left';
      ctx.fillText('Color Palette', contentX, y);
      y += subSpace + 2;
      drawUpperLabel('TEXT COLORS', contentX, y);
      drawUpperLabel('BACKGROUND COLORS', contentX + contentW/2 + 28, y);
      y += subSpace;

      const columnGap = 28; // between columns
      const rowStart = y; const swatchR = 20; const rowH = colorRowH; // 40px circle + spacing
      const drawColorRow = (x, color, idx) => {
        const hex = (color?.hex || color || '').toUpperCase();
        const cy = rowStart + idx*rowH + swatchR; const cx = x + swatchR;
        // Swatch circle with subtle border
        ctx.fillStyle = hex || '#999999';
        ctx.beginPath(); ctx.arc(cx, cy, swatchR, 0, Math.PI*2); ctx.fill();
        ctx.strokeStyle = 'rgba(255,255,255,0.1)'; ctx.lineWidth = 1; ctx.stroke();
        // Hex right of swatch
        setFont('700', 12, 'SFMono-Regular, Menlo, monospace'); ctx.fillStyle = '#FFFFFFE0'; ctx.textAlign = 'left';
        ctx.fillText(hex, x + swatchR*2 + 12, cy + 4);
      };
      const maxRows = Math.max(fontColors.length, backgroundColors.length);
      for (let i = 0; i < maxRows; i++) {
        if (fontColors[i]) drawColorRow(contentX, fontColors[i], i);
        if (backgroundColors[i]) drawColorRow(contentX + contentW/2 + columnGap, backgroundColors[i], i);
      }
      y = rowStart + maxRows*rowH + sectionSpace;
      drawDivider();

      // Screenshot
      setFont('700', 11); ctx.fillStyle = 'rgba(255,255,255,0.54)'; ctx.textAlign = 'left';
      ctx.fillText('SCREENSHOT', contentX, y);
      y += subSpace;
      if (viewportImg) {
        const img = new Image(); img.crossOrigin = 'anonymous';
        await new Promise(res => { img.onload = res; img.onerror = res; img.src = viewportImg; });
        // Preserve aspect ratio: fit inside contentW x 360 box
        const maxW = contentW; const maxH = 420; // larger viewport render height
        const s = Math.min(1, maxW / img.naturalWidth, maxH / img.naturalHeight);
        const iw = Math.round(img.naturalWidth * s);
        const ih = Math.round(img.naturalHeight * s);
        const ix = contentX + Math.round((contentW - iw) / 2);
        const iy = y;
        const rx = 8;
        ctx.save();
        ctx.shadowColor = 'rgba(0,0,0,0.3)';
        ctx.shadowBlur = 20; ctx.shadowOffsetY = 10;
        ctx.beginPath();
        ctx.moveTo(ix + rx, iy);
        ctx.arcTo(ix + iw, iy, ix + iw, iy + ih, rx);
        ctx.arcTo(ix + iw, iy + ih, ix, iy + ih, rx);
        ctx.arcTo(ix, iy + ih, ix, iy, rx);
        ctx.arcTo(ix, iy, ix + iw, iy, rx);
        ctx.closePath();
        ctx.clip();
        ctx.drawImage(img, ix, iy, iw, ih);
        ctx.restore();
      }

      // Footer
      y += sectionSpace;
      setFont('500', 11); ctx.fillStyle = 'rgba(255,255,255,0.54)'; ctx.textAlign = 'center';
      const footer = 'Generated with Brand Snapshot • v1.6.0';
      ctx.fillText(footer, contentX + contentW / 2, y + 2);

      // Save PNG with custom filename: [Site Name]_Brand_Report_Date
      const dataUrl = canvas.toDataURL('image/png');
      const sanitize = (name) => name
        .replace(/[^\w\s-]/g, '')
        .trim()
        .replace(/\s+/g, '_')
        .slice(0, 80) || 'Site';
      const ts = (() => {
        const d = new Date();
        const pad = (n) => String(n).padStart(2, '0');
        return `${d.getFullYear()}-${pad(d.getMonth()+1)}-${pad(d.getDate())}_${pad(d.getHours())}-${pad(d.getMinutes())}`;
      })();
      const safeSite = sanitize(siteName);
      const filename = `${safeSite}_Brand_Report_${ts}.png`;
      await this.sendMessage({ type: 'DOWNLOAD_SCREENSHOT', dataUrl, filename });
      this.showToast('Brand report downloaded!');
    } catch (err) {
      console.error('Failed to generate report', err);
      this.showToast('Failed to generate report', 'error');
    }
  }
  formatUrl(url) {
    try {
      const urlObj = new URL(url);
      return urlObj.hostname + (urlObj.pathname !== '/' ? urlObj.pathname : '');
    } catch {
      return url;
    }
  }



  renderColors(fontColors, backgroundColors) {
    // Sort by brightness: white → black
    const getHex = (c) => c?.hex || c;
    const byBrightnessAsc = (a, b) => this.getColorBrightness(getHex(a)) - this.getColorBrightness(getHex(b));
    const sortedFontColors = [...fontColors].sort(byBrightnessAsc);
    const sortedBackgroundColors = [...backgroundColors].sort(byBrightnessAsc);

    const totalColors = sortedFontColors.length + sortedBackgroundColors.length;
    this.elements.colorCount.textContent = `${totalColors} color${totalColors !== 1 ? 's' : ''}`;
    
    if (totalColors === 0) {
      this.elements.colorGrid.innerHTML = this.createEmptyState('🎨', 'No colors detected on this page');
      return;
    }
    
    // Create separate sections for font and background colors
    let colorHTML = '';
    
    if (sortedFontColors.length > 0) {
      colorHTML += `
        <div class="color-section">
          <h4 class="color-section-title">Font Colors</h4>
          <div class="color-section-grid">
            ${sortedFontColors.map(color => this.createColorSwatch(color)).join('')}
          </div>
        </div>
      `;
    }
    
    if (sortedBackgroundColors.length > 0) {
      colorHTML += `
        <div class="color-section">
          <h4 class="color-section-title">Background Colors</h4>
          <div class="color-section-grid">
            ${sortedBackgroundColors.map(color => this.createColorSwatch(color)).join('')}
          </div>
        </div>
      `;
    }
    
    this.elements.colorGrid.innerHTML = colorHTML;
    
    // Add click listeners to color swatches
    this.elements.colorGrid.addEventListener('click', (e) => {
      const swatch = e.target.closest('.color-swatch');
      if (swatch) {
        const hex = swatch.dataset.hex;
        this.copyToClipboard(hex, 'Color copied!');
      }
    });
  }

  // Deprecated wireframe methods removed for cleanliness
  /*
  renderWireframe(fonts, fontColors, backgroundColors, pageStructure) {
    // Ensure pageStructure is a valid object
    if (!pageStructure || typeof pageStructure !== 'object') {
      pageStructure = {};
    }
    
    // Ensure sections is always an array
    if (!pageStructure.sections || !Array.isArray(pageStructure.sections)) {
      pageStructure.sections = [];
    }
    
    console.log('Generating wireframe with page structure:', pageStructure);
    
    // Create a temporary canvas for rendering
    const canvas = document.createElement('canvas');
    canvas.width = 800;
    canvas.height = 1200;
    const ctx = canvas.getContext('2d');
    
    // Clear canvas
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    
    // Get colors for wireframe
    const primaryColor = fontColors.length > 0 ? fontColors[0].hex : '#333333';
    const secondaryColor = backgroundColors.length > 0 ? backgroundColors[0].hex : '#f5f5f5';
    const accentColor = fontColors.length > 1 ? fontColors[1].hex : '#666666';
    
    // Get fonts
    const headingFont = fonts.find(f => f.type === 'heading') || { family: 'Arial', weight: 'bold' };
    const bodyFont = fonts.find(f => f.type === 'body') || { family: 'Arial', weight: 'normal' };
    
    console.log('Wireframe colors:', { primaryColor, secondaryColor, accentColor });
    console.log('Wireframe fonts:', { headingFont, bodyFont });
    
    // Draw wireframe based on actual page structure
    this.drawWireframeFromStructure(ctx, canvas.width, canvas.height, {
      primaryColor,
      secondaryColor,
      accentColor,
      headingFont,
      bodyFont,
      pageStructure
    });
    
    // Convert canvas to JPG and show preview
    try {
      const dataUrl = canvas.toDataURL('image/jpeg', 0.9);
      this.elements.wireframeImage.src = dataUrl;
      this.elements.wireframePreview.classList.remove('hidden');
      
      // Store the data URL for download/copy
      this.wireframeDataUrl = dataUrl;
      console.log('Wireframe generated successfully');
    } catch (error) {
      console.error('Error generating wireframe:', error);
    }
  }
  */

  // WIREFRAME DRAWING METHOD - COMMENTED OUT
  /*
  drawWireframeFromStructure(ctx, width, height, styles) {
    const { primaryColor, secondaryColor, accentColor, headingFont, bodyFont, pageStructure } = styles;
    
    // Use grayscale colors for wireframe
    const wireframeColors = {
      background: '#ffffff',
      lightGray: '#f5f5f5',
      mediumGray: '#e0e0e0',
      darkGray: '#cccccc',
      text: '#333333',
      border: '#dddddd'
    };
    
    // Background
    ctx.fillStyle = wireframeColors.background;
    ctx.fillRect(0, 0, width, height);
    
    let currentY = 0;
    const spacing = 8; // Consistent spacing between elements
    
    console.log('Drawing wireframe with structure:', pageStructure);
    
    // Draw header if exists or create default header
    const headerHeight = pageStructure.header ? Math.min(pageStructure.header.height || 60, 80) : 60;
    
    // Header background
    ctx.fillStyle = wireframeColors.lightGray;
    ctx.fillRect(0, currentY, width, headerHeight);
    
    // Header border
    ctx.strokeStyle = wireframeColors.border;
    ctx.lineWidth = 1;
    ctx.strokeRect(0, currentY, width, headerHeight);
    
    // Logo placeholder (left side)
    ctx.fillStyle = wireframeColors.darkGray;
    ctx.fillRect(spacing * 2, currentY + spacing, 120, headerHeight - (spacing * 2));
    
    // Navigation items (right side)
    const navItemWidth = 80;
    const navItemCount = pageStructure.header?.hasNav ? 3 : 3; // Default to 3 nav items
    for (let i = 0; i < navItemCount; i++) {
      const navX = width - spacing * 2 - (navItemWidth + spacing) * (navItemCount - i);
      ctx.fillStyle = wireframeColors.mediumGray;
      ctx.fillRect(navX, currentY + spacing * 2, navItemWidth, headerHeight - (spacing * 4));
    }
    
    currentY += headerHeight + spacing;
    
    // Draw hero/main content area
    const heroHeight = pageStructure.hero ? Math.min(pageStructure.hero.height || 200, 300) : 150;
    
    // Hero background
    ctx.fillStyle = wireframeColors.lightGray;
    ctx.fillRect(spacing, currentY, width - (spacing * 2), heroHeight);
    
    // Hero border
    ctx.strokeStyle = wireframeColors.border;
    ctx.strokeRect(spacing, currentY, width - (spacing * 2), heroHeight);
    
    // Hero title area
    ctx.fillStyle = wireframeColors.mediumGray;
    ctx.fillRect(spacing * 3, currentY + spacing * 2, width - (spacing * 6), 40);
    
    // Hero subtitle/content area
    ctx.fillStyle = wireframeColors.darkGray;
    ctx.fillRect(spacing * 3, currentY + spacing * 3 + 40, width - (spacing * 6), 60);
    
    // Hero button (if exists)
    if (pageStructure.hero?.hasButton) {
      ctx.fillStyle = wireframeColors.text;
      ctx.fillRect(spacing * 3, currentY + heroHeight - spacing * 6 - 30, 120, 30);
    }
    
    // Check if there's a sidebar for layout
    const hasSidebar = pageStructure.sidebar || pageStructure.filters;
    const sidebarWidth = hasSidebar ? width * 0.25 : 0;
    const mainContentWidth = width - sidebarWidth - (spacing * 3);
    const mainContentX = sidebarWidth + spacing;
    
    // Draw sidebar if exists
    if (hasSidebar) {
      const sidebarHeight = 300;
      
      // Sidebar background
      ctx.fillStyle = wireframeColors.lightGray;
      ctx.fillRect(spacing, currentY, sidebarWidth - spacing, sidebarHeight);
      
      // Sidebar border
      ctx.strokeStyle = wireframeColors.border;
      ctx.strokeRect(spacing, currentY, sidebarWidth - spacing, sidebarHeight);
      
      // Sidebar navigation items
      const navItemHeight = 30;
      const navItemCount = 8;
      for (let i = 0; i < navItemCount; i++) {
        const itemY = currentY + spacing * 2 + i * (navItemHeight + spacing);
        ctx.fillStyle = wireframeColors.mediumGray;
        ctx.fillRect(spacing * 2, itemY, sidebarWidth - spacing * 4, navItemHeight - spacing);
      }
    }
    
    // Draw main content area
    const contentAreaHeight = 400;
    const hasContentGrid = pageStructure.contentGrid?.hasListings || pageStructure.sections?.length > 0;
    
    if (hasContentGrid && pageStructure.contentGrid?.hasTable) {
      // Draw table-based content
      const tableRows = Math.min(pageStructure.contentGrid.tableRows || 5, 8);
      const rowHeight = 40;
      const tableWidth = mainContentWidth;
      
      // Table header
      ctx.fillStyle = wireframeColors.mediumGray;
      ctx.fillRect(mainContentX, currentY, tableWidth, rowHeight);
      ctx.strokeStyle = wireframeColors.border;
      ctx.strokeRect(mainContentX, currentY, tableWidth, rowHeight);
      
      // Table rows
      for (let i = 1; i < tableRows; i++) {
        const rowY = currentY + i * rowHeight;
        ctx.fillStyle = i % 2 === 0 ? wireframeColors.lightGray : wireframeColors.background;
        ctx.fillRect(mainContentX, rowY, tableWidth, rowHeight);
        ctx.strokeStyle = wireframeColors.border;
        ctx.strokeRect(mainContentX, rowY, tableWidth, rowHeight);
        
        // Draw column separators
        const columnWidth = tableWidth / 3;
        for (let col = 1; col < 3; col++) {
          const colX = mainContentX + col * columnWidth;
          ctx.strokeStyle = wireframeColors.border;
          ctx.beginPath();
          ctx.moveTo(colX, rowY);
          ctx.lineTo(colX, rowY + rowHeight);
          ctx.stroke();
        }
      }
      
      currentY += tableRows * rowHeight + spacing;
      
    } else if (hasContentGrid) {
      // Draw content grid/cards
      const cardCount = pageStructure.contentGrid?.listingCount || pageStructure.sections?.length || 6;
      const cardsPerRow = hasSidebar ? 2 : 3; // Fewer cards per row if there's a sidebar
      const cardWidth = (mainContentWidth - spacing * (cardsPerRow + 1)) / cardsPerRow;
      const cardHeight = 120;
      const rows = Math.ceil(Math.min(cardCount, 6) / cardsPerRow);
      
      for (let row = 0; row < rows; row++) {
        for (let col = 0; col < cardsPerRow && (row * cardsPerRow + col) < cardCount; col++) {
          const cardX = mainContentX + col * (cardWidth + spacing);
          const cardY = currentY + row * (cardHeight + spacing);
          
          // Card background
          ctx.fillStyle = wireframeColors.lightGray;
          ctx.fillRect(cardX, cardY, cardWidth - spacing, cardHeight);
          
          // Card border
          ctx.strokeStyle = wireframeColors.border;
          ctx.strokeRect(cardX, cardY, cardWidth - spacing, cardHeight);
          
          // Card image placeholder
          ctx.fillStyle = wireframeColors.mediumGray;
          ctx.fillRect(cardX + spacing, cardY + spacing, cardWidth - spacing * 3, 60);
          
          // Card title
          ctx.fillStyle = wireframeColors.darkGray;
          ctx.fillRect(cardX + spacing, cardY + 70 + spacing, cardWidth - spacing * 3, 15);
          
          // Card description
          ctx.fillStyle = wireframeColors.mediumGray;
          ctx.fillRect(cardX + spacing, cardY + 90 + spacing, cardWidth - spacing * 3, 10);
        }
      }
      
      currentY += rows * (cardHeight + spacing) + spacing;
    } else {
      // Draw generic content blocks
      const blockHeight = 80;
      const blockCount = 4;
      
      for (let i = 0; i < blockCount; i++) {
        const blockY = currentY + i * (blockHeight + spacing);
        
        // Content block
        ctx.fillStyle = wireframeColors.lightGray;
        ctx.fillRect(mainContentX, blockY, mainContentWidth, blockHeight);
        
        // Content block border
        ctx.strokeStyle = wireframeColors.border;
        ctx.strokeRect(mainContentX, blockY, mainContentWidth, blockHeight);
        
        // Text lines
        ctx.fillStyle = wireframeColors.mediumGray;
        ctx.fillRect(mainContentX + spacing, blockY + spacing, mainContentWidth - spacing * 2, 15);
        ctx.fillRect(mainContentX + spacing, blockY + spacing * 2 + 15, mainContentWidth - spacing * 4, 12);
        ctx.fillRect(mainContentX + spacing, blockY + spacing * 3 + 27, mainContentWidth - spacing * 6, 12);
      }
      
      currentY += blockCount * (blockHeight + spacing);
    }
    
    // Draw footer
    const footerHeight = pageStructure.footer?.height ? Math.min(pageStructure.footer.height, 60) : 50;
    const footerY = height - footerHeight;
    
    // Footer background
    ctx.fillStyle = wireframeColors.mediumGray;
    ctx.fillRect(0, footerY, width, footerHeight);
    
    // Footer border
    ctx.strokeStyle = wireframeColors.border;
    ctx.strokeRect(0, footerY, width, footerHeight);
    
    // Footer content blocks
    const footerBlockWidth = 100;
    const footerBlockCount = 4;
    for (let i = 0; i < footerBlockCount; i++) {
      const blockX = spacing * 2 + i * (footerBlockWidth + spacing * 2);
      ctx.fillStyle = wireframeColors.darkGray;
      ctx.fillRect(blockX, footerY + spacing, footerBlockWidth, footerHeight - spacing * 2);
    }
  }
  */

  createColorSwatch(color) {
    const hex = color.hex || color;
    const usage = color.count ? ` (used ${color.count}x)` : '';
    
    return `
      <div class="color-swatch" data-hex="${hex}" tabindex="0" 
           role="button" aria-label="Copy color ${hex}">
        <div class="swatch-color" style="background-color: ${hex}"></div>
        <div class="swatch-hex">${hex}</div>
      </div>
    `;
  }

  renderFonts(fonts) {
    // Update count display for font pairing
    if (fonts.length === 0) {
      this.elements.fontCount.textContent = 'No pairing found';
    } else if (fonts.length === 1) {
      this.elements.fontCount.textContent = '1 font detected';
    } else {
      this.elements.fontCount.textContent = `Font pairing (${fonts.length})`;
    }
    
    if (fonts.length === 0) {
      this.elements.fontList.innerHTML = this.createEmptyState('✍️', 'No font pairing detected on this page');
      return;
    }
    
    // Create side-by-side font pairing layout
    const headingFont = fonts.find(f => f.type === 'heading') || fonts[0];
    const bodyFont = fonts.find(f => f.type === 'body') || fonts[1] || fonts[0];
    
    this.elements.fontList.innerHTML = `
              <div class="font-pairing-container">
          <div class="font-pairing-item" data-font-family="${headingFont.family}">
            <div class="font-label">Heading</div>
            <div class="font-name" style="font-family: '${headingFont.family}', sans-serif; font-weight: ${headingFont.weight}">${headingFont.family}</div>
          </div>
          <div class="font-pairing-item" data-font-family="${bodyFont.family}">
            <div class="font-label">Body</div>
            <div class="font-name" style="font-family: '${bodyFont.family}', sans-serif; font-weight: ${bodyFont.weight}">${bodyFont.family}</div>
          </div>
        </div>
    `;
    
    // Add click listeners to font pairing items
    this.elements.fontList.addEventListener('click', (e) => {
      const fontItem = e.target.closest('.font-pairing-item');
      if (fontItem) {
        const fontFamily = fontItem.dataset.fontFamily;
        this.copyToClipboard(fontFamily, 'Font name copied!');
      }
    });
    
    // Add keyboard support for font pairing items
    this.elements.fontList.addEventListener('keydown', (e) => {
      if (e.key === 'Enter' || e.key === ' ') {
        const fontItem = e.target.closest('.font-pairing-item');
        if (fontItem) {
          e.preventDefault();
          const fontFamily = fontItem.dataset.fontFamily;
          this.copyToClipboard(fontFamily, 'Font name copied!');
        }
      }
    });
  }

  createFontCard(font) {
    const fontFamily = font.family || 'Unknown Font';
    const fontWeight = this.formatFontWeight(font.weight || '400');
    const fontType = font.type || 'text';
    const sample = this.getFontSample(fontType);
    const usage = font.usage ? ` (${font.usage} uses)` : '';
    
    return `
      <div class="font-card" data-font-family="${fontFamily}" tabindex="0" 
           role="button" aria-label="Copy font name ${fontFamily}" 
           title="Click to copy font name">
        <div class="font-header">
          <div class="font-type">${this.formatFontType(fontType)}</div>
          <div class="font-right">
            <div class="font-sample" style="font-family: '${fontFamily}', sans-serif; font-weight: ${font.weight || 400}">
              ${sample}
            </div>
            <div class="copy-indicator" title="Click to copy font name">📋</div>
          </div>
        </div>
        <div class="font-details">
          <div class="font-detail">
            <div class="font-detail-label">Family</div>
            <div class="font-detail-value">${fontFamily}</div>
          </div>
          <div class="font-detail">
            <div class="font-detail-label">Weight</div>
            <div class="font-detail-value">${fontWeight}</div>
          </div>
          <div class="font-detail">
            <div class="font-detail-label">Usage</div>
            <div class="font-detail-value">${usage}</div>
          </div>
        </div>
      </div>
    `;
  }

  getFontSample(type) {
    const samples = {
      'heading': 'Heading',
      'body': 'Body Text',
      'interactive': 'Button',
      'other': 'Sample'
    };
    return samples[type] || 'Aa';
  }

  formatFontType(type) {
    const typeMap = {
      'heading': 'Heading',
      'body': 'Body Text',
      'interactive': 'Interactive',
      'navigation': 'Navigation',
      'other': 'Other'
    };
    
    return typeMap[type] || type.charAt(0).toUpperCase() + type.slice(1);
  }

  formatFontWeight(weight) {
    const weightMap = {
      '100': '100 Thin',
      '200': '200 Extra Light',
      '300': '300 Light',
      '400': '400 Regular',
      '500': '500 Medium',
      '600': '600 Semi Bold',
      '700': '700 Bold',
      '800': '800 Extra Bold',
      '900': '900 Black'
    };
    
    return weightMap[weight] || weight;
  }

  createEmptyState(icon, message) {
    return `
      <div class="empty-state">
        <div class="empty-state-icon">${icon}</div>
        <p>${message}</p>
      </div>
    `;
  }



  async copyToClipboard(text, message = 'Copied!') {
    try {
      await navigator.clipboard.writeText(text);
      this.showToast(message);
    } catch (error) {
      // Fallback for older browsers
      const textArea = document.createElement('textarea');
      textArea.value = text;
      document.body.appendChild(textArea);
      textArea.select();
      document.execCommand('copy');
      document.body.removeChild(textArea);
      this.showToast(message);
    }
  }

  showToast(message, type = 'success') {
    this.elements.toastMessage.textContent = message;
    this.elements.toast.className = `toast show ${type}`;
    
    setTimeout(() => {
      this.elements.toast.classList.remove('show');
      this.elements.toast.classList.add('hidden');
    }, 2000);
  }

  async captureVisibleAreaAuto() {
    try {
      console.log('Starting automatic visible area capture...');
      
      const response = await this.sendMessage({
        type: 'CAPTURE_VISIBLE_AREA'
      });
      
      console.log('Screenshot capture response:', response);
      
      if (response && response.success && response.screenshotUrl) {
        // Store the screenshot
        this.currentScreenshot = {
          dataUrl: response.screenshotUrl,
          filename: response.filename || 'screenshot.png',
          isFullPage: false,
          isFallback: false
        };
        
        console.log('Visible area capture successful:', {
          filename: this.currentScreenshot?.filename || 'unknown',
          dataUrlLength: response.screenshotUrl?.length || 0,
          hasScreenshot: !!this.currentScreenshot
        });
        
        // Show preview with loading effect
        if (this.elements.screenshotImage && this.elements.screenshotPreview) {
          this.elements.screenshotImage.onload = () => {
            this.elements.screenshotPreview.classList.remove('hidden');
          };
          this.elements.screenshotImage.src = response.screenshotUrl;
        } else {
          console.error('Screenshot elements not found');
        }
      } else {
        console.error('Screenshot capture failed - invalid response:', response);
      }
    } catch (error) {
      // Silent failure - don't show any toast
      console.log('Visible area capture failed:', error.message);
    }
  }

  async copyScreenshotToClipboard() {
    if (!this.currentScreenshot) {
      this.showToast('No screenshot to copy', 'error');
      return;
    }

    try {
      // Try modern clipboard API first
      if (navigator.clipboard && navigator.clipboard.write && typeof navigator.clipboard.write === 'function') {
        try {
          // Convert data URL to blob
          const response = await fetch(this.currentScreenshot.dataUrl);
          const blob = await response.blob();
          
          // Copy to clipboard
          await navigator.clipboard.write([
            new ClipboardItem({ 'image/png': blob })
          ]);
          
          this.showToast('Screenshot copied to clipboard!');
          return;
        } catch (clipboardError) {
          console.log('Modern clipboard API failed, trying fallback:', clipboardError);
        }
      } else {
        console.log('Clipboard API not available, using fallback');
      }

      // Fallback: Create a temporary link and trigger download
      const link = document.createElement('a');
      link.href = this.currentScreenshot.dataUrl;
      link.download = this.currentScreenshot.filename;
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
      
      this.showToast('Screenshot downloaded instead (clipboard not available)', 'info');
      
    } catch (error) {
      console.error('Error copying screenshot:', error);
      this.showToast('Failed to copy screenshot. Try downloading instead.', 'error');
    }
  }

  async captureFullPage() {
    try {
      this.showToast('Capturing full page...');
      const response = await this.sendMessage({ type: 'CAPTURE_FULL_PAGE' });
      if (response && response.success && response.screenshotUrl) {
        this.currentFullScreenshot = {
          dataUrl: response.screenshotUrl,
          filename: response.filename || 'fullpage-screenshot.png',
          isFullPage: !!response.fullPage,
          isFallback: !!response.fallback
        };
        // Do not update the preview; it is reserved for viewport screenshots
        this.showToast('Full page captured!');
      } else if (response && response.error) {
        this.showToast(response.error, 'error');
      }
    } catch (error) {
      this.showToast('Full page capture failed', 'error');
    }
  }

  async copyFullToClipboard() {
    if (!this.currentFullScreenshot) {
      this.showToast('No full-page screenshot to copy', 'error');
      return;
    }

    try {
      if (navigator.clipboard && navigator.clipboard.write && typeof navigator.clipboard.write === 'function') {
        const response = await fetch(this.currentFullScreenshot.dataUrl);
        const blob = await response.blob();
        await navigator.clipboard.write([ new ClipboardItem({ 'image/png': blob }) ]);
        this.showToast('Full screenshot copied to clipboard!');
        return;
      }
    } catch (clipboardError) {
      console.log('Full image clipboard write failed, using download fallback:', clipboardError);
    }

    // Fallback: download the image
    const link = document.createElement('a');
    link.href = this.currentFullScreenshot.dataUrl;
    link.download = this.currentFullScreenshot.filename;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    this.showToast('Full screenshot downloaded (clipboard not available)', 'info');
  }

  async downloadFullScreenshot() {
    if (!this.currentFullScreenshot) {
      this.showToast('No full-page screenshot to download', 'error');
      return;
    }

    try {
      await this.sendMessage({
        type: 'DOWNLOAD_SCREENSHOT',
        dataUrl: this.currentFullScreenshot.dataUrl,
        filename: this.currentFullScreenshot.filename
      });
      this.showToast('Full page screenshot download started!');
    } catch (error) {
      this.showToast('Download failed: ' + error.message, 'error');
    }
  }

  async downloadScreenshot() {
    if (!this.currentScreenshot) {
      this.showToast('No screenshot to download', 'error');
      return;
    }

    console.log('Downloading screenshot:', {
      filename: this.currentScreenshot.filename,
      isFullPage: this.currentScreenshot.isFullPage,
      isFallback: this.currentScreenshot.isFallback,
      dataUrlLength: this.currentScreenshot.dataUrl.length
    });

    try {
      await this.sendMessage({
        type: 'DOWNLOAD_SCREENSHOT',
        dataUrl: this.currentScreenshot.dataUrl,
        filename: this.currentScreenshot.filename
      });
      
      const downloadMessage = this.currentScreenshot.isFullPage 
        ? 'Full page screenshot download started!' 
        : 'Screenshot download started!';
      this.showToast(downloadMessage);
    } catch (error) {
      this.showToast('Download failed: ' + error.message, 'error');
    }
  }

  // WIREFRAME COPY METHOD - COMMENTED OUT
  /*
  async copyWireframeToClipboard() {
    try {
      if (!this.wireframeDataUrl) {
        this.showToast('No wireframe available', 'error');
        return;
      }

      // Try modern clipboard API first
      if (navigator.clipboard && navigator.clipboard.write && typeof navigator.clipboard.write === 'function') {
        try {
          // Convert data URL to blob
          const response = await fetch(this.wireframeDataUrl);
          const blob = await response.blob();
          
          // Create clipboard item with proper MIME type
          const clipboardItem = new ClipboardItem({
            'image/jpeg': blob
          });
          
          await navigator.clipboard.write([clipboardItem]);
          this.showToast('Wireframe copied to clipboard!');
          return;
        } catch (clipboardError) {
          console.log('Modern clipboard API failed, trying fallback:', clipboardError);
        }
      } else {
        console.log('Clipboard API not available, using fallback');
      }

      // Fallback: Create a temporary link and trigger download
      const link = document.createElement('a');
      link.href = this.wireframeDataUrl;
      link.download = this.generateWireframeFilename();
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
      
      this.showToast('Wireframe downloaded instead (clipboard not available)', 'info');
      
    } catch (error) {
      console.error('Error copying wireframe:', error);
      this.showToast('Failed to copy wireframe. Try downloading instead.', 'error');
    }
  }
  */

  // WIREFRAME DOWNLOAD METHODS - COMMENTED OUT
  /*
  async downloadWireframe() {
    try {
      if (!this.wireframeDataUrl) {
        this.showToast('No wireframe available', 'error');
        return;
      }

      const filename = this.generateWireframeFilename();
      await this.sendMessage({
        type: 'DOWNLOAD_SCREENSHOT', // Reuse screenshot download functionality
        dataUrl: this.wireframeDataUrl,
        filename: filename
      });
      
      this.showToast('Wireframe downloaded!');
    } catch (error) {
      console.error('Error downloading wireframe:', error);
      this.showToast('Failed to download wireframe', 'error');
    }
  }

  generateWireframeFilename() {
    const timestamp = new Date().toISOString().slice(0, 19).replace(/:/g, '-');
    return `wireframe-mockup-${timestamp}.jpg`;
  }
  */
}

// Initialize the popup when DOM is loaded
if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', () => {
    new PaletteSnapshotPopup();
  });
} else {
  new PaletteSnapshotPopup();
}