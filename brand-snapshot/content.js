// Brand Snapshot Content Script v13.0
// This script runs in the context of web pages to extract color and font data

class BrandSnapshotContent {
  constructor() {
    this.isAnalyzing = false;
    this.setupMessageHandlers();
  }

  setupMessageHandlers() {
    chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
      if (message.type === 'ANALYZE_PAGE') {
        this.analyzePage(sendResponse);
        return true; // Keep the message channel open
      }
    });
  }

  async analyzePage(sendResponse) {
    if (this.isAnalyzing) {
      sendResponse({ error: 'Analysis already in progress' });
      return;
    }

    this.isAnalyzing = true;
    
    try {
      // Wait for DOM to be ready
      if (document.readyState === 'loading') {
        await new Promise(resolve => {
          document.addEventListener('DOMContentLoaded', resolve, { once: true });
        });
      }

      // Add a small delay to ensure all styles are loaded
      await new Promise(resolve => setTimeout(resolve, 500));

      const analyzer = new PageAnalyzer();
      const result = analyzer.analyze();
      
      // Send result to background script
      chrome.runtime.sendMessage({
        type: 'ANALYSIS_COMPLETE',
        tabId: null, // Will be filled by background script
        payload: result
      });
      
      sendResponse({ success: true, data: result });
    } catch (error) {
      // Silently handle content script errors to avoid console pollution
      sendResponse({ error: 'Failed to analyze page' });
    } finally {
      this.isAnalyzing = false;
    }
  }
}

class PageAnalyzer {
  constructor() {
    this.colorRegex = /rgba?\([^)]+\)|#[0-9a-fA-F]{3,6}|hsl\([^)]+\)/g;
    this.processedElements = new Set();
    this.ignoredSelectors = [
      'script', 'style', 'meta', 'link', 'head', 'title',
      '[style*="display: none"]', '[style*="visibility: hidden"]'
    ];

    // Performance controls
    this.maxNodesToScan = 6000; // hard cap to avoid pathological pages
    this.verticalScanLimitPx = (typeof window !== 'undefined' ? window.innerHeight * 4 : 3000);

    // Caches
    this.colorToHexCache = new Map();
    this.debug = false; // set true only when actively debugging
  }

  extractColors() {
    const colorMap = new Map();
    const colorContextMap = new Map(); // Track where colors are used

    // Faster traversal than querySelectorAll('*') and allows early exiting
    const walker = document.createTreeWalker(document.body || document.documentElement, NodeFilter.SHOW_ELEMENT);
    let nodesScanned = 0;
    for (let node = walker.currentNode; node; node = walker.nextNode()) {
      const element = /** @type {Element} */ (node);
      if (this.shouldSkipElement(element)) continue;

      try {
        // Cheap checks first before expensive style computation
        const rect = element.getBoundingClientRect();
        if ((rect.width === 0 && rect.height === 0)) continue;
        if (!this.isWithinScanViewport(rect)) continue;

        const computedStyle = window.getComputedStyle(element);
        this.extractElementColors(element, computedStyle, colorMap, colorContextMap);
      } catch (e) {
        // Skip elements that can't be processed
      }

      nodesScanned += 1;
      if (nodesScanned >= this.maxNodesToScan) break;
    }

    // Also extract colors from images (if possible)
    this.extractImageColors(colorMap);

    // Convert to array and sort by frequency and importance
    const colors = this.prioritizeColors(colorMap, colorContextMap);
    
    return colors.slice(0, 12); // Limit to 12 most relevant colors
  }

  extractElementColors(element, computedStyle, colorMap, colorContextMap) {
    try {
      const colorProperties = [
        { prop: 'color', context: 'text' },
        { prop: 'background-color', context: 'background' },
        { prop: 'border-color', context: 'border' },
        { prop: 'border-top-color', context: 'border' },
        { prop: 'border-right-color', context: 'border' },
        { prop: 'border-bottom-color', context: 'border' },
        { prop: 'border-left-color', context: 'border' },
        { prop: 'outline-color', context: 'accent' },
        { prop: 'text-decoration-color', context: 'accent' }
      ];
      
      colorProperties.forEach(({ prop, context }) => {
        try {
          const value = computedStyle.getPropertyValue(prop);
          if (!this.isValidColor(value)) return;
          if (this.debug && prop === 'background-color' && element.tagName.toLowerCase() === 'body') {
            // Optional debug output
            // eslint-disable-next-line no-console
            console.log('BODY background', value);
          }
          
          const hex = this.toHex(value);
          if (!hex || this.isIgnoredColor(hex)) return;

          const current = colorMap.get(hex) || { count: 0, contexts: new Set() };
          current.count += 1;
          current.contexts.add(context);
          colorMap.set(hex, current);

          // Track element importance
          const importance = this.getElementImportance(element);
          if (!colorContextMap.has(hex)) {
            colorContextMap.set(hex, { importance: 0, elements: [] });
          }
          const contextData = colorContextMap.get(hex);
          contextData.importance += importance;
          contextData.elements.push(element.tagName.toLowerCase());
        } catch (e) {
          // Skip individual property errors
        }
      });
    } catch (e) {
      // Skip element color extraction errors
    }

    // Handle box-shadow colors
    const boxShadow = computedStyle.getPropertyValue('box-shadow');
    if (boxShadow && boxShadow !== 'none') {
      const shadowColors = boxShadow.match(this.colorRegex);
      if (shadowColors) {
        shadowColors.forEach(color => {
          const hex = this.toHex(color);
          if (hex && !this.isIgnoredColor(hex)) {
            const current = colorMap.get(hex) || { count: 0, contexts: new Set() };
            current.count += 1;
            current.contexts.add('shadow');
            colorMap.set(hex, current);
          }
        });
      }
    }
  }

  extractImageColors(colorMap) {
    // This is a simplified version - in a real implementation,
    // you might want to use Canvas API to analyze image colors
    try {
      const images = document.querySelectorAll('img[src]');
      
      images.forEach(img => {
        try {
          // Only process images that are properly loaded and have valid sources
          if (img.complete && img.naturalWidth > 0 && img.src && 
              img.src.startsWith('http') && !img.src.includes('data:')) {
            // For now, we'll skip actual image color extraction
            // In a full implementation, you could use Canvas API or Color Thief library
          }
        } catch (e) {
          // Silently skip problematic images
        }
      });
    } catch (e) {
      // Silently handle any image processing errors
    }
  }

  prioritizeColors(colorMap, colorContextMap) {
    return Array.from(colorMap.entries())
      .map(([hex, data]) => {
        const contextData = colorContextMap.get(hex) || { importance: 1 };
        const score = data.count * contextData.importance * data.contexts.size;
        
        return {
          hex,
          count: data.count,
          contexts: Array.from(data.contexts),
          importance: contextData.importance,
          score
        };
      })
      .sort((a, b) => b.score - a.score);
  }

  isWithinScanViewport(rect) {
    // Skip elements far outside of an extended viewport window to speed up scans
    if (rect.bottom < -200) return false;
    if (rect.top > this.verticalScanLimitPx) return false;
    return true;
  }

  getElementImportance(element) {
    const tagName = element.tagName.toLowerCase();
    const importance = {
      'h1': 10, 'h2': 8, 'h3': 6, 'h4': 4, 'h5': 3, 'h6': 2,
      'header': 7, 'nav': 6, 'main': 5, 'footer': 3,
      'button': 8, 'a': 6,
      'body': 9, 'html': 8
    };
    
    let score = importance[tagName] || 1;
    
    // Boost for elements with important classes or IDs
    const classList = element.classList.toString().toLowerCase();
    const importantKeywords = ['primary', 'brand', 'logo', 'header', 'hero', 'cta', 'button'];
    
    importantKeywords.forEach(keyword => {
      if (classList.includes(keyword) || element.id.toLowerCase().includes(keyword)) {
        score *= 1.5;
      }
    });
    
    return score;
  }

  extractFonts() {
    const fontMap = new Map();
    const elements = document.querySelectorAll('*');
    
    elements.forEach(element => {
      if (this.shouldSkipElement(element)) return;
      
      try {
        const computedStyle = window.getComputedStyle(element);
        const rect = element.getBoundingClientRect();
        
        // Be more lenient - analyze elements even without direct text content
        const hasText = element.textContent?.trim();
        const hasVisibleDimensions = rect.width > 0 && rect.height > 0;
        
        if (!hasText && !hasVisibleDimensions) {
          return;
        }
        
        const fontData = this.extractFontData(element, computedStyle);
        if (fontData) {
          // Debug: Log specific elements using Inter
          if (fontData.family.toLowerCase().includes('inter')) {
            console.log('Inter font detected on element:', {
              tag: element.tagName,
              textContent: element.textContent?.trim().substring(0, 50),
              computedFontFamily: computedStyle.fontFamily,
              detectedFamily: fontData.family,
              className: element.className,
              id: element.id
            });
          }
          
          // Debug: Log specific elements using Outfit
          if (fontData.family.toLowerCase().includes('outfit')) {
            console.log('Outfit font detected on element:', {
              tag: element.tagName,
              textContent: element.textContent?.trim().substring(0, 50),
              computedFontFamily: computedStyle.fontFamily,
              detectedFamily: fontData.family,
              type: fontData.type,
              isBody: fontData.isBody,
              isHeading: fontData.isHeading,
              fontSize: computedStyle.fontSize,
              className: element.className,
              id: element.id
            });
          }
          
          const key = `${fontData.family}-${fontData.weight}-${fontData.type}`;
          
          if (!fontMap.has(key)) {
            fontMap.set(key, { 
              ...fontData, 
              usage: 1, 
              elements: [element.tagName.toLowerCase()],
              textLength: hasText ? hasText.length : 0
            });
          } else {
            const existing = fontMap.get(key);
            existing.usage += 1;
            existing.textLength += hasText ? hasText.length : 0;
            if (!existing.elements.includes(element.tagName.toLowerCase())) {
              existing.elements.push(element.tagName.toLowerCase());
            }
          }
        }
      } catch (e) {
        // Skip elements that can't be processed
      }
    });

    // Convert to array and sort by usage and importance
    let fonts = Array.from(fontMap.values())
      .map(font => ({
        ...font,
        score: font.usage * this.getFontImportanceScore(font) * (font.textLength > 0 ? 2 : 1)
      }))
      .sort((a, b) => b.score - a.score)
      .slice(0, 8); // Limit to 8 most relevant fonts

    // If no fonts found, add fallback
    if (fonts.length === 0) {
      fonts = [
        { family: 'system-ui', weight: '400', type: 'body', usage: 1, elements: ['body'] },
        { family: 'Arial', weight: '400', type: 'body', usage: 1, elements: ['body'] }
      ];
    }

    return fonts;
  }

  extractFontData(element, computedStyle) {
    const fontFamily = computedStyle.getPropertyValue('font-family');
    const fontSize = computedStyle.getPropertyValue('font-size');
    const fontWeight = computedStyle.getPropertyValue('font-weight');
    const lineHeight = computedStyle.getPropertyValue('line-height');
    const letterSpacing = computedStyle.getPropertyValue('letter-spacing');
    
    if (!fontFamily) return null;
    
    const cleanFontFamily = this.cleanFontFamily(fontFamily);
    const elementType = this.getElementType(element);
    
    return {
      family: cleanFontFamily,
      weight: this.normalizeFontWeight(fontWeight),
      size: fontSize,
      lineHeight: lineHeight,
      letterSpacing: letterSpacing,
      type: elementType,
      sample: this.generateFontSample(cleanFontFamily, fontWeight)
    };
  }

  generateFontSample(fontFamily, fontWeight) {
    // Generate appropriate sample text based on font characteristics
    const samples = {
      heading: 'The Quick Brown Fox',
      body: 'Lorem ipsum dolor sit amet',
      interactive: 'Click Here',
      navigation: 'Menu Item',
      other: 'Sample Text'
    };
    
    return 'Aa';
  }

  getFontImportanceScore(font) {
    const typeScores = {
      heading: 10,
      body: 8,
      interactive: 6,
      navigation: 4,
      other: 2
    };
    
    return typeScores[font.type] || 1;
  }

  getElementType(element) {
    const tagName = element.tagName.toLowerCase();
    
    if (['h1', 'h2', 'h3', 'h4', 'h5', 'h6'].includes(tagName)) {
      return 'heading';
    }
    if (['p', 'span', 'div', 'article', 'section', 'li'].includes(tagName)) {
      return 'body';
    }
    if (['button', 'a', 'input', 'label'].includes(tagName)) {
      return 'interactive';
    }
    if (['nav', 'header', 'footer', 'aside'].includes(tagName)) {
      return 'navigation';
    }
    
    return 'other';
  }

  cleanFontFamily(fontFamily) {
    // Get the first font in the family list
    const firstFont = fontFamily
      .split(',')[0]
      .trim()
      .replace(/^['"`]|['"`]$/g, '') // Remove quotes from start/end only
      .replace(/\s+/g, ' '); // Normalize spaces
    
    // If it's a generic font and there are more options, try the next one
    const genericFonts = ['serif', 'sans-serif', 'monospace', 'cursive', 'fantasy', 'system-ui'];
    if (genericFonts.includes(firstFont.toLowerCase()) && fontFamily.includes(',')) {
      const allFonts = fontFamily.split(',').map(f => f.trim().replace(/^['"`]|['"`]$/g, ''));
      const specificFont = allFonts.find(f => !genericFonts.includes(f.toLowerCase()));
      if (specificFont) return specificFont;
    }
    
    return firstFont;
  }

  normalizeFontWeight(weight) {
    const weightMap = {
      'normal': '400',
      'bold': '700',
      'lighter': '300',
      'bolder': '600'
    };
    
    return weightMap[weight] || weight;
  }

  shouldSkipElement(element) {
    const tagName = element.tagName.toLowerCase();
    const skipTags = ['script', 'style', 'meta', 'link', 'head', 'title', 'noscript'];
    
    if (skipTags.includes(tagName)) return true;
    
    const computedStyle = window.getComputedStyle(element);
    if (computedStyle.display === 'none' || computedStyle.visibility === 'hidden') {
      return true;
    }
    
    return false;
  }

  isValidColor(color) {
    return color && 
           color !== 'transparent' && 
           color !== 'rgba(0, 0, 0, 0)' &&
           color !== 'initial' &&
           color !== 'inherit' &&
           color !== 'unset' &&
           color !== 'none';
  }

  isIgnoredColor(hex) {
    // Don't ignore pure black and white as they might be intentional brand colors
    const ignored = [];
    return ignored.includes(hex.toLowerCase());
  }

  toHex(color) {
    if (!color) return null;
    const cached = this.colorToHexCache.get(color);
    if (cached) return cached;
    // Handle hex colors
    if (color.startsWith('#')) {
      const hex = color.length === 4 ?
        '#' + color[1] + color[1] + color[2] + color[2] + color[3] + color[3] :
        color.toUpperCase();
      this.colorToHexCache.set(color, hex);
      return hex;
    }
    
    // Handle rgb/rgba colors
    const rgbMatch = color.match(/rgba?\((\d+),\s*(\d+),\s*(\d+)(?:,\s*[\d.]+)?\)/);
    if (rgbMatch) {
      const r = parseInt(rgbMatch[1]);
      const g = parseInt(rgbMatch[2]);
      const b = parseInt(rgbMatch[3]);
      const hex = '#' + ((1 << 24) + (r << 16) + (g << 8) + b).toString(16).slice(1).toUpperCase();
      this.colorToHexCache.set(color, hex);
      return hex;
    }
    
    // Handle HSL colors (basic conversion)
    const hslMatch = color.match(/hsla?\((\d+),\s*(\d+)%\s*,\s*(\d+)%(?:,\s*[\d.]+)?\)/);
    if (hslMatch) {
      const h = parseInt(hslMatch[1]) / 360;
      const s = parseInt(hslMatch[2]) / 100;
      const l = parseInt(hslMatch[3]) / 100;
      
      const rgb = this.hslToRgb(h, s, l);
      const hex = '#' + ((1 << 24) + (rgb.r << 16) + (rgb.g << 8) + rgb.b).toString(16).slice(1).toUpperCase();
      this.colorToHexCache.set(color, hex);
      return hex;
    }
    
    return null;
  }

  hslToRgb(h, s, l) {
    let r, g, b;
    
    if (s === 0) {
      r = g = b = l; // achromatic
    } else {
      const hue2rgb = (p, q, t) => {
        if (t < 0) t += 1;
        if (t > 1) t -= 1;
        if (t < 1/6) return p + (q - p) * 6 * t;
        if (t < 1/2) return q;
        if (t < 2/3) return p + (q - p) * (2/3 - t) * 6;
        return p;
      };
      
      const q = l < 0.5 ? l * (1 + s) : l + s - l * s;
      const p = 2 * l - q;
      r = hue2rgb(p, q, h + 1/3);
      g = hue2rgb(p, q, h);
      b = hue2rgb(p, q, h - 1/3);
    }
    
    return {
      r: Math.round(r * 255),
      g: Math.round(g * 255),
      b: Math.round(b * 255)
    };
  }

  getPageInfo() {
    return {
      title: document.title || 'Untitled Page',
      url: window.location.href,
      hostname: window.location.hostname,
      favicon: this.getFavicon(),
      logo: this.getLogo(),
      meta: this.getMetaInfo()
    };
  }

  getFavicon() {
    // Try to find favicons
    const favicon = document.querySelector('link[rel*="icon"]') ||
                   document.querySelector('link[rel*="shortcut"]') ||
                   document.querySelector('link[rel="apple-touch-icon"]');
    
    if (favicon) {
      return favicon.href;
    }
    
    // Fallback to default favicon
    return '/favicon.ico';
  }

  getLogo() {
    // Try to find actual logos with more comprehensive selectors
    const logoSelectors = [
      // Common logo classes and IDs
      '.logo img',
      '.brand img',
      '#logo img',
      '#brand img',
      '[class*="logo"] img',
      '[class*="brand"] img',
      '[id*="logo"] img',
      '[id*="brand"] img',
      
      // Header and navigation logos
      'header img',
      'nav img',
      '.header img',
      '.navigation img',
      '.navbar img',
      '.nav img',
      '.main-header img',
      '.site-header img',
      
      // Common logo patterns in src/alt
      'img[src*="logo"]',
      'img[src*="brand"]',
      'img[alt*="logo" i]',
      'img[alt*="brand" i]',
      'img[alt*="company" i]',
      'img[alt*="site" i]',
      
      // SVG logos
      '.logo svg',
      '.brand svg',
      '[class*="logo"] svg',
      '[class*="brand"] svg',
      'svg[class*="logo"]',
      'svg[class*="brand"]',
      
      // First image in header/nav (often the logo)
      'header img:first-child',
      'nav img:first-child',
      '.header img:first-child',
      '.navigation img:first-child',
      
      // More general selectors
      'header a img',
      'nav a img',
      '.header a img',
      '.navigation a img',
      '.navbar a img',
      '.nav a img',
      
      // Common header patterns
      '.site-header a img',
      '.main-header a img',
      '.top-header a img',
      '.header-logo img',
      '.nav-logo img',
      
      // Look for any image in header/nav that might be a logo
      'header a:first-child img',
      'nav a:first-child img',
      '.header a:first-child img',
      '.navigation a:first-child img',
      
      // Additional patterns for modern sites
      '[data-testid*="logo"] img',
      '[data-testid*="brand"] img',
      '[aria-label*="logo" i] img',
      '[aria-label*="brand" i] img',
      '[title*="logo" i] img',
      '[title*="brand" i] img',
      
      // Common modern header selectors
      '.top-bar img',
      '.topbar img',
      '.main-nav img',
      '.primary-nav img',
      '.global-nav img',
      '.global-header img',
      '.app-header img',
      '.app-nav img',
      
      // Look for images in common header containers
      '.header-container img',
      '.nav-container img',
      '.navbar-container img',
      '.main-header-container img',
      
      // Zoom-specific and similar patterns
      '.zm-logo img',
      '.zoom-logo img',
      '[class*="zm"] img',
      '[class*="zoom"] img',
      
      // Additional modern patterns
      '[role="banner"] img',
      '[role="navigation"] img',
      '.banner img',
      '.navigation-banner img',
      '.header-banner img',
      
      // Look for images in any navigation-related element
      'nav * img',
      'header * img',
      '.nav * img',
      '.header * img',
      '.navbar * img',
      '.navigation * img',
      
      // Common logo containers
      '.logo-container img',
      '.brand-container img',
      '.header-logo-container img',
      '.nav-logo-container img'
    ];
    
    console.log('Starting logo detection...');
    
    // First, let's see ALL images on the page for debugging
    const allImagesOnPage = document.querySelectorAll('img');
    console.log(`Total images on page: ${allImagesOnPage.length}`);
    
    // Log first 10 images for debugging
    for (let i = 0; i < Math.min(10, allImagesOnPage.length); i++) {
      const img = allImagesOnPage[i];
      const rect = img.getBoundingClientRect();
      console.log(`Image ${i + 1}:`, {
        src: img.src,
        alt: img.alt,
        className: img.className,
        id: img.id,
        naturalWidth: img.naturalWidth,
        naturalHeight: img.naturalHeight,
        top: rect.top,
        left: rect.left,
        parentTag: img.parentElement ? img.parentElement.tagName : 'none',
        parentClass: img.parentElement ? img.parentElement.className : 'none',
        parentId: img.parentElement ? img.parentElement.id : 'none'
      });
    }
    
    // Look for actual logos
    for (const selector of logoSelectors) {
      const logos = document.querySelectorAll(selector);
      console.log(`Selector "${selector}" found ${logos.length} elements`);
      
      for (const logo of logos) {
        console.log('Logo candidate:', {
          selector: selector,
          tagName: logo.tagName,
          src: logo.src,
          alt: logo.alt,
          className: logo.className,
          id: logo.id,
          naturalWidth: logo.naturalWidth,
          naturalHeight: logo.naturalHeight,
          parentTag: logo.parentElement ? logo.parentElement.tagName : 'none',
          parentClass: logo.parentElement ? logo.parentElement.className : 'none',
          parentId: logo.parentElement ? logo.parentElement.id : 'none'
        });
        
        // For img elements
        if (logo.tagName === 'IMG' && logo.src && logo.naturalWidth > 0) {
          // Skip very small images (likely icons) but be more lenient
          if (logo.naturalWidth >= 20 && logo.naturalHeight >= 20) {
            console.log('Using IMG logo:', logo.src);
            return logo.src;
          }
        }
        // For SVG elements
        if (logo.tagName === 'SVG') {
          console.log('Using SVG logo');
          // Convert SVG to data URL
          const svgString = new XMLSerializer().serializeToString(logo);
          const svgDataUrl = 'data:image/svg+xml;base64,' + btoa(svgString);
          return svgDataUrl;
        }
      }
    }
    
    // More aggressive fallback: try to find any reasonable-sized image in header/nav
    const fallbackSelectors = [
      'header img',
      'nav img',
      '.header img',
      '.navigation img',
      '.navbar img',
      '.nav img',
      '.main-header img',
      '.site-header img',
      '.top-bar img',
      '.topbar img',
      '.global-header img',
      '.app-header img',
      '.banner img',
      '[role="banner"] img',
      '[role="navigation"] img'
    ];
    
    for (const selector of fallbackSelectors) {
      const images = document.querySelectorAll(selector);
      for (const img of images) {
        // More lenient size requirements
        if (img.naturalWidth >= 24 && img.naturalHeight >= 16) {
          console.log('Using fallback logo:', img.src);
          return img.src;
        }
      }
    }
    
    // Last resort: look for any image in the first viewport of the page
    const allImages = document.querySelectorAll('img');
    const viewportHeight = window.innerHeight;
    
    console.log(`Scanning ${allImages.length} total images in page...`);
    
    for (const img of allImages) {
      const rect = img.getBoundingClientRect();
      // Only consider images in the top portion of the page
      if (rect.top < viewportHeight && rect.top >= 0 && img.naturalWidth >= 24 && img.naturalHeight >= 16) {
        console.log('Using last resort logo:', {
          src: img.src,
          alt: img.alt,
          className: img.className,
          naturalWidth: img.naturalWidth,
          naturalHeight: img.naturalHeight,
          top: rect.top
        });
        return img.src;
      }
    }
    
    console.log('No logo found');
    return null;
  }

  getMetaInfo() {
    const description = document.querySelector('meta[name="description"]')?.content;
    const keywords = document.querySelector('meta[name="keywords"]')?.content;
    const author = document.querySelector('meta[name="author"]')?.content;
    
    return { description, keywords, author };
  }

  analyze() {
    try {
      const startTime = performance.now();
      
      // Ensure all analysis methods return valid data
      const pageInfo = this.getPageInfo() || {};
      const colors = this.extractColors() || [];
      const fonts = this.extractFonts() || [];
      // WIREFRAME PAGE STRUCTURE - COMMENTED OUT
      // const pageStructure = this.analyzePageStructure() || {};
      const pageStructure = {}; // Empty object to prevent errors
      
      const result = {
        pageInfo,
        colors,
        fonts,
        pageStructure,
        timestamp: Date.now(),
        analysisTime: 0
      };
      
      result.analysisTime = Math.round(performance.now() - startTime);
      
      console.log('Content script analysis complete:', {
        pageInfo: result.pageInfo,
        colorsCount: result.colors.length,
        fontsCount: result.fonts.length,
        pageStructure: result.pageStructure
      });
      
      return result;
    } catch (error) {
      // Silently handle analysis errors
      return { 
        error: 'Analysis failed',
        pageInfo: this.getPageInfo(),
        timestamp: Date.now()
      };
    }
  }

  // WIREFRAME PAGE STRUCTURE ANALYSIS - COMMENTED OUT
  /*
  analyzePageStructure() {
    console.log('Analyzing page structure...');
    const structure = {
      header: null,
      navigation: null,
      hero: null,
      main: null,
      sidebar: null,
      footer: null,
      sections: [],
      layout: 'standard',
      searchBar: null,
      filters: null,
      contentGrid: null,
      listings: null
    };
    
    // Find header - more comprehensive detection
    const header = document.querySelector('header') || 
                  document.querySelector('.header') || 
                  document.querySelector('[role="banner"]') ||
                  document.querySelector('.main-header') ||
                  document.querySelector('.site-header') ||
                  document.querySelector('.top-header') ||
                  document.querySelector('.global-header') ||
                  document.querySelector('.nav-header') ||
                  document.querySelector('.page-header') ||
                  // Look for elements that contain navigation
                  document.querySelector('nav')?.closest('div') ||
                  document.querySelector('a[href]')?.closest('div');
    
    if (header) {
      structure.header = {
        height: header.offsetHeight,
        hasLogo: !!header.querySelector('img, .logo, [class*="logo"], svg'),
        hasNav: !!header.querySelector('nav, .nav, .navigation, .navbar'),
        elements: Array.from(header.children).map(el => ({
          tag: el.tagName.toLowerCase(),
          class: el.className,
          id: el.id,
          width: el.offsetWidth,
          height: el.offsetHeight
        }))
      };
    }
    
    // Find navigation
    const nav = document.querySelector('nav') || 
               document.querySelector('.nav') || 
               document.querySelector('.navigation') ||
               document.querySelector('.main-nav') ||
               document.querySelector('.navbar') ||
               document.querySelector('.primary-nav');
    
    if (nav) {
      structure.navigation = {
        height: nav.offsetHeight,
        items: nav.querySelectorAll('a, .nav-item, .menu-item, .nav-link').length,
        isHorizontal: nav.offsetWidth > nav.offsetHeight
      };
    }
    
    // Find hero section - more comprehensive detection
    const hero = document.querySelector('.hero') || 
                document.querySelector('.banner') || 
                document.querySelector('.jumbotron') ||
                document.querySelector('[class*="hero"]') ||
                document.querySelector('[class*="banner"]') ||
                document.querySelector('.main-banner') ||
                document.querySelector('.hero-section') ||
                // Look for sections with large headings
                document.querySelector('section h1')?.closest('section') ||
                document.querySelector('div h1')?.closest('div') ||
                // Look for main content areas with large headings
                document.querySelector('main h1')?.closest('main') ||
                document.querySelector('article h1')?.closest('article');
    
    if (hero) {
      structure.hero = {
        height: hero.offsetHeight,
        hasTitle: !!hero.querySelector('h1, h2, .title, .headline'),
        hasSubtitle: !!hero.querySelector('p, .subtitle, .description'),
        hasButton: !!hero.querySelector('button, .btn, .cta, .button'),
        hasImage: !!hero.querySelector('img, .hero-image')
      };
    } else {
      // Fallback: look for greeting sections
      const greetingElements = document.querySelectorAll('h1, h2, p');
      const greetingSection = Array.from(greetingElements).find(el => {
        const text = el.textContent.toLowerCase();
        return text.includes('hi') || text.includes('hello') || text.includes('welcome') || 
               text.includes('i\'m') || text.includes('i am') || text.includes('👋');
      });
      
      if (greetingSection) {
        const heroContainer = greetingSection.closest('section, div, main, article');
        if (heroContainer) {
          structure.hero = {
            height: heroContainer.offsetHeight,
            hasTitle: !!heroContainer.querySelector('h1, h2'),
            hasSubtitle: !!heroContainer.querySelector('p'),
            hasButton: !!heroContainer.querySelector('button, .btn, .cta, .button'),
            hasImage: !!heroContainer.querySelector('img')
          };
        }
      }
    }
    
    // Find main content
    const main = document.querySelector('main') || 
                document.querySelector('.main') || 
                document.querySelector('.content') ||
                document.querySelector('[role="main"]') ||
                document.querySelector('.main-content') ||
                document.querySelector('.content-area');
    
    if (main) {
      structure.main = {
        hasSidebar: !!main.querySelector('.sidebar, .aside, aside'),
        sections: Array.from(main.querySelectorAll('section, .section, .content-section')).length,
        hasCards: !!main.querySelector('.card, .grid, .item, .listing'),
        hasImages: main.querySelectorAll('img').length
      };
    }
    
    // Find sidebar
    const sidebar = document.querySelector('.sidebar') || 
                   document.querySelector('aside') || 
                   document.querySelector('.aside') ||
                   document.querySelector('.left-panel') ||
                   document.querySelector('.right-panel');
    
    if (sidebar) {
      structure.sidebar = {
        width: sidebar.offsetWidth,
        height: sidebar.offsetHeight,
        position: sidebar.offsetLeft < 100 ? 'left' : 'right'
      };
    }
    
    // Find footer
    const footer = document.querySelector('footer') || 
                  document.querySelector('.footer') || 
                  document.querySelector('.site-footer') ||
                  document.querySelector('.main-footer');
    
    if (footer) {
      structure.footer = {
        height: footer.offsetHeight,
        hasLinks: !!footer.querySelector('a'),
        hasSocial: !!footer.querySelector('[class*="social"]'),
        columns: footer.querySelectorAll('.col, .column, .footer-col').length || 1
      };
    }
    
    // Analyze overall layout
    const bodyWidth = document.body.offsetWidth;
    const bodyHeight = document.body.offsetHeight;
    
    structure.layout = bodyWidth > 1200 ? 'wide' : 
                     bodyWidth < 768 ? 'mobile' : 'standard';
    
    // Find search bar
    const searchBar = document.querySelector('input[type="search"], .search, .search-bar, [class*="search"], [id*="search"]') ||
                     document.querySelector('form[role="search"], .search-form, .booking-form') ||
                     document.querySelector('.search-container');
    
    if (searchBar) {
      structure.searchBar = {
        height: searchBar.offsetHeight || 60,
        hasInput: !!searchBar.querySelector('input'),
        hasButton: !!searchBar.querySelector('button'),
        hasFilters: !!searchBar.querySelector('select, .filter')
      };
    }
    
    // Find filters/sidebar
    const filters = document.querySelector('.filters, .sidebar, .filter-panel, [class*="filter"], [class*="sidebar"]') ||
                   document.querySelector('aside, .left-panel, .filter-container') ||
                   document.querySelector('.filter-section');
    
    if (filters) {
      structure.filters = {
        width: filters.offsetWidth,
        height: filters.offsetHeight,
        hasMap: !!filters.querySelector('[class*="map"], .map, iframe[src*="map"]'),
        hasCheckboxes: filters.querySelectorAll('input[type="checkbox"]').length,
        hasSliders: !!filters.querySelector('input[type="range"], .slider'),
        filterCount: filters.querySelectorAll('.filter, .filter-item, [class*="filter"]').length
      };
    }
    
    // Find content grid/listings - more comprehensive detection
    const contentGrid = document.querySelector('.content, .main-content, .results, [class*="content"], [class*="results"]') ||
                       document.querySelector('main, .listings, .grid, .items') ||
                       document.querySelector('.content-grid') ||
                       document.querySelector('.results-grid') ||
                       // Look for portfolio sections
                       document.querySelector('[class*="works"]') ||
                       document.querySelector('[class*="portfolio"]') ||
                       document.querySelector('[class*="projects"]') ||
                       // Look for sections with cards
                       document.querySelector('section .card')?.closest('section') ||
                       document.querySelector('div .card')?.closest('div') ||
                       // Look for grid layouts
                       document.querySelector('[class*="grid"]') ||
                       document.querySelector('[style*="grid"]') ||
                       // Look for table-based content
                       document.querySelector('table')?.closest('div, section, main') ||
                       document.querySelector('tbody')?.closest('div, section, main');
    
    if (contentGrid) {
      const hasTable = !!contentGrid.querySelector('table, tbody, tr');
      const tableRows = contentGrid.querySelectorAll('tr').length;
      
      structure.contentGrid = {
        hasListings: !!contentGrid.querySelector('.item, .card, .listing, .result, [class*="item"], [class*="card"]') || hasTable,
        listingCount: contentGrid.querySelectorAll('.item, .card, .listing, .result, [class*="item"], [class*="card"]').length || Math.max(tableRows - 1, 0), // Subtract header row
        hasImages: contentGrid.querySelectorAll('img').length,
        hasPrices: !!contentGrid.querySelector('[class*="price"], .price, [class*="cost"]'),
        hasRatings: !!contentGrid.querySelector('[class*="rating"], .rating, .stars'),
        hasTable: hasTable,
        tableRows: tableRows
      };
    }
    
    // Find all sections
    const sections = document.querySelectorAll('section, .section, .content-section');
    structure.sections = Array.from(sections).map(section => ({
      height: section.offsetHeight,
      hasTitle: !!section.querySelector('h1, h2, h3, .title'),
      hasContent: !!section.querySelector('p, .content'),
      hasImages: section.querySelectorAll('img').length,
      hasCards: !!section.querySelector('.card, .item, .grid-item')
    }));
    
    // Ensure sections is always an array
    if (!Array.isArray(structure.sections)) {
      structure.sections = [];
    }
    
    // Also look for specific portfolio sections
    const worksSection = document.querySelector('[class*="works"], [class*="portfolio"], [class*="projects"]');
    if (worksSection && Array.isArray(structure.sections) && !structure.sections.some(s => s.element === worksSection)) {
      structure.sections.push({
        height: worksSection.offsetHeight,
        hasTitle: !!worksSection.querySelector('h1, h2, h3, .title'),
        hasContent: !!worksSection.querySelector('p, .content'),
        hasImages: worksSection.querySelectorAll('img').length,
        hasCards: !!worksSection.querySelector('.card, .item, .grid-item'),
        element: worksSection
      });
    }
    
    // Fallback: if no specific sections found, look for any large content areas
    if (structure.sections.length === 0 && !structure.hero && !structure.contentGrid) {
      const largeElements = document.querySelectorAll('div, section, article');
      const contentAreas = Array.from(largeElements).filter(el => {
        const rect = el.getBoundingClientRect();
        return rect.height > 200 && rect.width > 300 && 
               (el.textContent.trim().length > 50 || el.querySelector('img, .card, .item'));
      }).slice(0, 3); // Limit to 3 largest content areas
      
      structure.sections = contentAreas.map(el => ({
        height: el.offsetHeight,
        hasTitle: !!el.querySelector('h1, h2, h3, .title'),
        hasContent: !!el.querySelector('p, .content'),
        hasImages: el.querySelectorAll('img').length,
        hasCards: !!el.querySelector('.card, .item, .grid-item'),
        element: el
      }));
    }
    
    console.log('Page structure analysis result:', structure);
    console.log('Detected elements:', {
      header: !!structure.header,
      hero: !!structure.hero,
      sections: structure.sections.length,
      contentGrid: !!structure.contentGrid,
      footer: !!structure.footer
    });
    return structure;
  }
  */
}

// Initialize the content script
new BrandSnapshotContent();