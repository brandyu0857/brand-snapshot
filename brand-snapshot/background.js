// Brand Snapshot Background Service Worker v28.0
class BrandSnapshotBackground {
  constructor() {
    this.dataCache = new Map();
    this.setupMessageHandlers();
  }

  setupMessageHandlers() {
    chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
      this.handleMessage(message, sender, sendResponse);
      return true; // Keep the message channel open for async responses
    });
  }

  async handleMessage(message, sender, sendResponse) {
    try {
      switch (message.type) {
        case 'GET_PAGE_DATA':
          await this.getPageData(message.tabId, sendResponse);
          break;
        case 'ANALYSIS_COMPLETE':
          this.cacheAnalysisData(message.tabId, message.payload);
          break;
        case 'EXPORT_DATA':
          await this.exportData(message.data, message.format);
          sendResponse({ success: true });
          break;
        case 'CAPTURE_VISIBLE_AREA':
          await this.captureVisibleArea(sendResponse);
          break;
        case 'CAPTURE_FULL_PAGE':
          await this.captureFullPage(sendResponse);
          break;
        case 'CAPTURE_VISIBLE_TAB':
          await this.captureVisibleTab(message.tabId, sendResponse);
          break;
        case 'DOWNLOAD_SCREENSHOT':
          await this.downloadScreenshot(message.dataUrl, message.filename);
          sendResponse({ success: true });
          break;
        default:
          sendResponse({ error: 'Unknown message type' });
      }
    } catch (error) {
      // Silent handling to prevent console pollution
      sendResponse({ error: error.message });
    }
  }

  // Orchestrate full page capture with graceful fallbacks
  async captureFullPage(sendResponse) {
    try {
      const [activeTab] = await chrome.tabs.query({ active: true, currentWindow: true });
      if (!activeTab) {
        sendResponse({ error: 'No active tab found' });
        return;
      }

      if (this.isRestrictedUrl(activeTab.url)) {
        sendResponse({ 
          error: 'Cannot capture screenshots of browser pages like chrome://, file://, or extension pages.'
        });
        return;
      }

      // Try high-fidelity DevTools method first (if permission available)
      try {
        const result = await this.captureUsingDevTools(activeTab);
        sendResponse(result);
        return;
      } catch (e) {
        // Continue to next strategy
        console.log('DevTools capture failed, falling back:', e?.message || e);
      }

      // Try scroll-and-stitch
      try {
        const result = await this.captureFullPageScrollStitch(activeTab);
        sendResponse(result);
        return;
      } catch (e) {
        console.log('Scroll-and-stitch failed, falling back:', e?.message || e);
      }

      // Final fallback: capture top of page
      try {
        const result = await this.captureSimpleFullPage(activeTab);
        sendResponse(result);
        return;
      } catch (e) {
        console.log('Simple full page fallback failed:', e?.message || e);
      }

      sendResponse({ error: 'All full page capture methods failed' });
    } catch (error) {
      console.error('Full page capture error:', error);
      sendResponse({ error: `Screenshot capture failed: ${error.message}` });
    }
  }

  async getPageData(tabId, sendResponse) {
    try {
      // Get current tab if no tabId provided
      if (!tabId) {
        const [activeTab] = await chrome.tabs.query({ active: true, currentWindow: true });
        if (!activeTab) {
          sendResponse({ error: 'No active tab found' });
          return;
        }
        tabId = activeTab.id;
      }

      // Get tab info
      const tab = await chrome.tabs.get(tabId);
      
      // Check for restricted URLs
      if (this.isRestrictedUrl(tab.url)) {
        sendResponse({ 
          error: 'Cannot analyze this page. Brand Snapshot works on regular websites, but not on browser pages like chrome://, file://, or extension pages.'
        });
        return;
      }

      // Execute content script to actually analyze the page
      try {
        const results = await chrome.scripting.executeScript({
          target: { tabId },
          function: () => {
            // Comprehensive analysis function
            try {
              console.log('Content script starting...'); // Debug log
              const fontColors = new Map();
              const backgroundColors = new Map();
              const fonts = new Map();
              
              // Helper function to parse font-family strings properly
              function parseFontFamily(fontFamily) {
                // Handle complex font names like "Inter var", "SF Pro Display", "Airbnb Cereal VF", etc.
                const fonts = [];
                let current = '';
                let inQuotes = false;
                let quoteChar = '';
                
                for (let i = 0; i < fontFamily.length; i++) {
                  const char = fontFamily[i];
                  
                  if ((char === '"' || char === "'") && !inQuotes) {
                    inQuotes = true;
                    quoteChar = char;
                  } else if (char === quoteChar && inQuotes) {
                    inQuotes = false;
                    quoteChar = '';
                  } else if (char === ',' && !inQuotes) {
                    if (current.trim()) {
                      const cleanFont = current.trim().replace(/^['"]|['"]$/g, '');
                      fonts.push(cleanFont);
                    }
                    current = '';
                    continue;
                  } else {
                    current += char;
                  }
                }
                
                // Add the last font
                if (current.trim()) {
                  const cleanFont = current.trim().replace(/^['"]|['"]$/g, '');
                  fonts.push(cleanFont);
                }
                
                return fonts.length > 0 ? fonts : ['serif']; // Fallback
              }
              
              // Helper function to analyze element importance and type
              function analyzeElement(element, tag, fontSize, textContent) {
                let type = 'other';
                let importance = 0;
                let isHeading = false;
                let isBody = false;
                let visualWeight = 0;
                
                // Base importance on element type
                if (['h1', 'h2', 'h3', 'h4', 'h5', 'h6'].includes(tag)) {
                  type = 'heading';
                  isHeading = true;
                  importance = 100 - (['h1', 'h2', 'h3', 'h4', 'h5', 'h6'].indexOf(tag) * 10); // h1=100, h2=90, etc.
                  visualWeight = importance;
                } else if (fontSize >= 32) {
                  // Very large fonts are likely main headlines
                  type = 'heading';
                  isHeading = true;
                  importance = 95;
                  visualWeight = 95;
                } else if (fontSize >= 24) {
                  // Large fonts are likely secondary headlines
                  type = 'heading';
                  isHeading = true;
                  importance = 80;
                  visualWeight = 80;
                } else if (['p', 'article', 'section', 'main'].includes(tag)) {
                  // Semantic body elements - prioritize these over font size
                  type = 'body';
                  isBody = true;
                  importance = fontSize >= 20 ? 70 : 50; // Higher importance for large body text
                  visualWeight = fontSize >= 20 ? 70 : 50;
                } else if (['div', 'span'].includes(tag) && textContent.length > 50) {
                  // Long text in divs/spans is likely body content
                  type = 'body';
                  isBody = true;
                  importance = fontSize >= 20 ? 60 : 45;
                  visualWeight = fontSize >= 20 ? 60 : 45;
                } else if (['div', 'span'].includes(tag)) {
                  type = 'body';
                  isBody = true;
                  importance = fontSize >= 20 ? 40 : 25;
                  visualWeight = fontSize >= 20 ? 40 : 25;
                } else if (fontSize >= 20) {
                  // Medium-large fonts might be headings (only if not already classified)
                  type = 'heading';
                  isHeading = true;
                  importance = 60;
                  visualWeight = 60;
                } else if (['a', 'button', 'nav', 'menu'].includes(tag)) {
                  type = 'interactive';
                  importance = 20;
                  visualWeight = 20;
                }
                
                // Boost importance based on text content characteristics
                if (textContent) {
                  // Short text in large fonts is likely a headline
                  if (textContent.length < 100 && fontSize >= 18) {
                    importance += 20;
                    if (fontSize >= 24) {
                      type = 'heading';
                      isHeading = true;
                    }
                  }
                  
                  // Text that looks like a title/headline
                  if (textContent.length < 200 && /^[A-Z]/.test(textContent) && !textContent.includes('.')) {
                    importance += 15;
                  }
                  
                  // Long text content is likely body text
                  if (textContent.length > 200) {
                    if (type === 'other' || type === 'body') {
                      type = 'body';
                      isBody = true;
                      importance += 25; // Boost body text importance
                    }
                  }
                  
                  // Paragraph-like content with sentences
                  if (textContent.length > 100 && textContent.includes('.') && textContent.split('.').length > 2) {
                    if (type === 'other' || type === 'body') {
                      type = 'body';
                      isBody = true;
                      importance += 20;
                    }
                  }
                }
                
                // Check if element is in a prominent position
                const rect = element.getBoundingClientRect();
                if (rect.top < 300) { // Top of page
                  importance += 10;
                }
                
                // Check for common headline classes/IDs
                const className = element.className || '';
                const id = element.id || '';
                const classAndId = (className + ' ' + id).toLowerCase();
                
                if (/title|headline|hero|header|primary/.test(classAndId)) {
                  importance += 25;
                  if (fontSize >= 18) {
                    type = 'heading';
                    isHeading = true;
                  }
                }
                
                // Check for common body/content classes
                if (/content|text|body|article|post|description|paragraph/.test(classAndId)) {
                  if (type === 'other' || type === 'body') {
                    type = 'body';
                    isBody = true;
                    importance += 20;
                  }
                }
                
                // Check if this is the main content area
                if (/main|content|article|post/.test(classAndId) || tag === 'main') {
                  importance += 15;
                }
                
                return {
                  type,
                  importance,
                  isHeading,
                  isBody,
                  visualWeight
                };
              }

              // Helper function to convert any color to hex
              function colorToHex(color) {
                if (!color || color === 'transparent' || color === 'rgba(0, 0, 0, 0)') return null;
                
                // Already hex
                if (color.startsWith('#')) {
                  return color.length === 4 ? 
                    '#' + color[1] + color[1] + color[2] + color[2] + color[3] + color[3] : color;
                }
                
                // RGB/RGBA
                const rgbMatch = color.match(/rgba?\((\d+),\s*(\d+),\s*(\d+)/);
                if (rgbMatch) {
                  const r = parseInt(rgbMatch[1]);
                  const g = parseInt(rgbMatch[2]);
                  const b = parseInt(rgbMatch[3]);
                  return '#' + ((1 << 24) + (r << 16) + (g << 8) + b).toString(16).slice(1);
                }
                
                // HSL (basic conversion)
                const hslMatch = color.match(/hsla?\((\d+),\s*(\d+)%,\s*(\d+)%/);
                if (hslMatch) {
                  const h = parseInt(hslMatch[1]) / 360;
                  const s = parseInt(hslMatch[2]) / 100;
                  const l = parseInt(hslMatch[3]) / 100;
                  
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
                  const r = Math.round(hue2rgb(p, q, h + 1/3) * 255);
                  const g = Math.round(hue2rgb(p, q, h) * 255);
                  const b = Math.round(hue2rgb(p, q, h - 1/3) * 255);
                  
                  return '#' + ((1 << 24) + (r << 16) + (g << 8) + b).toString(16).slice(1);
                }
                
                // CSS color names to hex mapping (common colors)
                const colorNames = {
                  'red': '#ff0000', 'orange': '#ffa500', 'yellow': '#ffff00', 'green': '#008000',
                  'blue': '#0000ff', 'purple': '#800080', 'pink': '#ffc0cb', 'brown': '#a52a2a',
                  'gray': '#808080', 'grey': '#808080', 'black': '#000000', 'white': '#ffffff',
                  'maroon': '#800000', 'navy': '#000080', 'olive': '#808000', 'lime': '#00ff00',
                  'aqua': '#00ffff', 'teal': '#008080', 'silver': '#c0c0c0', 'fuchsia': '#ff00ff',
                  'crimson': '#dc143c', 'coral': '#ff7f50', 'salmon': '#fa8072', 'gold': '#ffd700',
                  'khaki': '#f0e68c', 'plum': '#dda0dd', 'orchid': '#da70d6', 'tan': '#d2b48c',
                  'darkorange': '#ff8c00', 'orangered': '#ff4500', 'tomato': '#ff6347', 'hotpink': '#ff69b4'
                };
                
                const colorLower = color.toLowerCase().trim();
                if (colorNames[colorLower]) {
                  return colorNames[colorLower];
                }
                
                return null;
              }
              
              // Get ALL elements (more comprehensive)
              const elements = document.querySelectorAll('*');
              console.log(`Analyzing ${elements.length} elements...`);
              
              // Analyze ALL elements for better coverage
              elements.forEach((element, index) => {
                try {
                  const style = window.getComputedStyle(element);
                  
                  // Skip invisible or irrelevant elements
                  const rect = element.getBoundingClientRect();
                  const shouldAnalyzeColorElement = style.display !== 'none' && 
                                                    style.visibility !== 'hidden' && 
                                                    style.opacity !== '0' &&
                                                    (rect.width > 0 || rect.height > 0);
                  
                  if (!shouldAnalyzeColorElement) return;
                  
                  // Check if this is an interactive element (buttons, links, etc.)
                  const isInteractive = element.tagName.toLowerCase() === 'button' ||
                                       element.tagName.toLowerCase() === 'a' ||
                                       element.role === 'button' ||
                                       element.classList.contains('btn') ||
                                       element.classList.contains('button') ||
                                       element.getAttribute('onclick') ||
                                       style.cursor === 'pointer';
                  
                  // Debug log for interactive elements
                  if (isInteractive) {
                    console.log(`Found interactive element: ${element.tagName}, classes: ${element.className}, bg-color: ${style.backgroundColor}`);
                  }
                  
                  // Define color property categories
                  const fontColorProps = [
                    'color', 'text-decoration-color', 'caret-color', 'fill', 'stroke',
                    'text-emphasis-color', 'text-shadow'
                  ];
                  const backgroundColorProps = [
                    'background-color' // Focus only on actual background colors
                  ];
                  const shadowProps = ['box-shadow']; // Only box-shadow for backgrounds, not text-shadow
                  
                  // Process font colors
                  fontColorProps.forEach(prop => {
                    const value = style.getPropertyValue(prop);
                    
                    if (prop === 'text-shadow' && value && value !== 'none') {
                      // Handle text-shadow colors specifically
                      const shadowColors = value.match(/#[0-9a-fA-F]{3,6}|rgba?\([^)]+\)|hsla?\([^)]+\)/gi);
                      if (shadowColors) {
                        shadowColors.forEach(shadowColor => {
                          const hex = colorToHex(shadowColor);
                          if (hex && hex.length === 7) {
                            const weight = isInteractive ? 3 : 1;
                            fontColors.set(hex.toLowerCase(), (fontColors.get(hex.toLowerCase()) || 0) + weight);
                          }
                        });
                      }
                    } else {
                    const hex = colorToHex(value);
                    if (hex && hex.length === 7) {
                        // Give extra weight to interactive elements (buttons, links)
                        const weight = isInteractive ? 3 : 1;
                        fontColors.set(hex.toLowerCase(), (fontColors.get(hex.toLowerCase()) || 0) + weight);
                        
                        // Debug log for font colors
                        if (fontColors.get(hex.toLowerCase()) <= weight && prop === 'color') { // Only log color property, first occurrence
                          console.log(`Font color detected: ${hex} from ${element.tagName}.${element.className} (${value})`);
                        }
                      }
                    }
                  });
                  
                  // Process background colors
                  backgroundColorProps.forEach(prop => {
                    const value = style.getPropertyValue(prop);
                    
                    // Handle background-color specifically with better parsing
                    if (prop === 'background-color' && value && value !== 'rgba(0, 0, 0, 0)' && value !== 'transparent') {
                    const hex = colorToHex(value);
                    if (hex && hex.length === 7) {
                        // Give extra weight to interactive elements (buttons, links)
                        const weight = isInteractive ? 3 : 1;
                        backgroundColors.set(hex.toLowerCase(), (backgroundColors.get(hex.toLowerCase()) || 0) + weight);
                        
                        // Debug log for background colors
                        if (backgroundColors.get(hex.toLowerCase()) <= weight) { // Only log first occurrence
                          console.log(`Background color detected: ${hex} from ${element.tagName}.${element.className} (${value})`);
                        }
                      }
                    }
                  });
                  
                  // Handle shadow properties (categorize as background colors since they affect visual backgrounds)
                  shadowProps.forEach(prop => {
                    const value = style.getPropertyValue(prop);
                    if (value && value !== 'none') {
                      const shadowColors = value.match(/#[0-9a-fA-F]{3,6}|rgba?\([^)]+\)|hsla?\([^)]+\)/gi);
                      if (shadowColors) {
                        shadowColors.forEach(shadowColor => {
                          const hex = colorToHex(shadowColor);
                          if (hex && hex.length === 7) {
                            backgroundColors.set(hex.toLowerCase(), (backgroundColors.get(hex.toLowerCase()) || 0) + 1);
                          }
                        });
                      }
                    }
                  });
                  
                  // Enhanced background-image analysis (categorize as background colors)
                  const bgImage = style.getPropertyValue('background-image');
                  if (bgImage && (bgImage.includes('gradient') || bgImage.includes('url'))) {
                    const allColorMatches = bgImage.match(/#[0-9a-fA-F]{3,6}|rgba?\([^)]+\)|hsla?\([^)]+\)|[a-z]+/gi);
                    if (allColorMatches) {
                      allColorMatches.forEach(match => {
                        const hex = colorToHex(match);
                        if (hex && hex.length === 7) {
                          backgroundColors.set(hex.toLowerCase(), (backgroundColors.get(hex.toLowerCase()) || 0) + 1);
                        }
                      });
                    }
                  }
                  
                  // Enhanced font detection
                  const fontFamily = style.getPropertyValue('font-family');
                  const fontWeight = style.getPropertyValue('font-weight');
                  const fontSize = style.getPropertyValue('font-size');
                  
                  // Get all text content including from child elements
                  const elementText = element.textContent?.trim() || '';
                  const hasDirectText = element.childNodes && 
                    Array.from(element.childNodes).some(node => 
                      node.nodeType === 3 && node.textContent.trim().length > 0
                    );
                  const hasAnyText = elementText.length > 0;
                  const elementHasDimensions = element.offsetWidth > 0 && element.offsetHeight > 0;
                  
                  if (fontFamily && (hasAnyText || elementHasDimensions)) {
                    // Debug font detection
                    if (element.tagName.toLowerCase() === 'h1' || element.tagName.toLowerCase() === 'p') {
                      console.log(`Font detected on ${element.tagName}: ${fontFamily} (${elementText.substring(0, 50)}...)`);
                    }
                    
                    // Better font family parsing - handle complex font names like "Inter var"
                    const allFonts = parseFontFamily(fontFamily);
                    const fontSizeNum = parseFloat(fontSize) || 16;
                    const tag = element.tagName.toLowerCase();
                    
                    // Enhanced element analysis for better type classification
                    const elementInfo = analyzeElement(element, tag, fontSizeNum, elementText);
                    
                    allFonts.forEach((font, idx) => {
                      const isGeneric = ['serif', 'sans-serif', 'monospace', 'cursive', 'fantasy', 'system-ui', 'ui-serif', 'ui-sans-serif', 'ui-monospace'].includes(font.toLowerCase());
                      const isCommonWebFont = ['Georgia', 'Times New Roman', 'Times', 'Arial', 'Helvetica', 'Verdana', 'Courier', 'Courier New'].includes(font);
                      
                      // Be more lenient - include most fonts but prioritize specific ones
                      const shouldInclude = !isGeneric || isCommonWebFont || 
                                          (isGeneric && allFonts.filter(f => !['serif', 'sans-serif', 'monospace', 'cursive', 'fantasy', 'system-ui', 'ui-serif', 'ui-sans-serif', 'ui-monospace'].includes(f.toLowerCase())).length === 0);
                      
                      if (shouldInclude) {
                        
                        // Create unique key for font + weight combination
                        const key = `${font.toLowerCase()}-${fontWeight}`;
                        
                        // Boost importance based on font usage patterns
                        let adjustedImportance = elementInfo.importance;
                        
                        // Boost custom/brand fonts (like Airbnb Cereal VF)
                        if (!isGeneric && !isCommonWebFont) {
                          adjustedImportance += 25; // Boost for custom fonts
                          if (elementInfo.isBody && elementText.length > 100) {
                            adjustedImportance += 15; // Extra boost for custom fonts in body text
                          }
                        }
                        
                        // Traditional font preferences (lower priority for modern sites)
                        if (['Georgia', 'Times New Roman', 'Times'].includes(font) && elementInfo.isBody) {
                          adjustedImportance += 15; // Reduced boost for serif fonts
                          if (elementText.length > 100) adjustedImportance += 10;
                        }
                        if (['Arial', 'Helvetica', 'Verdana'].includes(font) && elementInfo.isBody) {
                          adjustedImportance += 10; // Reduced boost for common sans-serif fonts
                          if (elementText.length > 100) adjustedImportance += 5;
                        }
                        
                        // General boost for any font with substantial text (likely body content)
                        if (elementText.length > 200 && elementInfo.isBody) {
                          adjustedImportance += 20;
                        }
                        
                        // Penalty for generic fonts to ensure they're used as fallbacks
                        if (isGeneric && !isCommonWebFont) {
                          adjustedImportance = Math.max(1, adjustedImportance - 25);
                        }
                        
                        if (!fonts.has(key)) {
                          fonts.set(key, {
                            family: font,
                            weight: fontWeight,
                            type: elementInfo.type,
                            element: tag,
                            usage: 1,
                            priority: idx,
                            hasText: hasAnyText,
                            textLength: elementText.length,
                            isHeading: elementInfo.isHeading,
                            isBody: elementInfo.isBody,
                            sizeNum: fontSizeNum,
                            importance: adjustedImportance,
                            visualWeight: elementInfo.visualWeight,
                            isSerif: ['Georgia', 'Times New Roman', 'Times', 'serif'].includes(font),
                            isCommonWebFont: isCommonWebFont,
                            isGeneric: isGeneric
                          });
                        } else {
                          const existing = fonts.get(key);
                          existing.usage += 1;
                          existing.textLength += elementText.length;
                          if (!existing.hasText && hasAnyText) {
                            existing.hasText = true;
                          }
                          
                          // Update to more important classification if found
                          if (adjustedImportance > (existing.importance || 0)) {
                            existing.type = elementInfo.type;
                            existing.isHeading = elementInfo.isHeading;
                            existing.isBody = elementInfo.isBody;
                            existing.importance = adjustedImportance;
                            existing.visualWeight = elementInfo.visualWeight;
                          }
                        }
                      }
                    });
                  }
                  
                  // Special handling for SVG elements
                  if (element.tagName === 'svg' || element.closest('svg')) {
                    // SVG fill is often used for icons and graphics (categorize as font color if it's in text context)
                    const fillValue = element.getAttribute('fill') || style.getPropertyValue('fill');
                    if (fillValue && fillValue !== 'none' && fillValue !== 'currentColor') {
                      const hex = colorToHex(fillValue);
                      if (hex && hex.length === 7) {
                        // Determine if this SVG is likely text-related or decorative
                        const isTextIcon = element.closest('a, button, p, span, h1, h2, h3, h4, h5, h6') || 
                                          element.textContent?.trim() ||
                                          element.getAttribute('aria-label');
                        
                        if (isTextIcon) {
                          fontColors.set(hex.toLowerCase(), (fontColors.get(hex.toLowerCase()) || 0) + 1);
                        } else {
                          backgroundColors.set(hex.toLowerCase(), (backgroundColors.get(hex.toLowerCase()) || 0) + 1);
                        }
                      }
                    }
                    
                    // SVG stroke is typically decorative (background color)
                    const strokeValue = element.getAttribute('stroke') || style.getPropertyValue('stroke');
                    if (strokeValue && strokeValue !== 'none' && strokeValue !== 'currentColor') {
                      const hex = colorToHex(strokeValue);
                      if (hex && hex.length === 7) {
                        backgroundColors.set(hex.toLowerCase(), (backgroundColors.get(hex.toLowerCase()) || 0) + 1);
                      }
                    }
                  }
                } catch (e) {
                  // Skip problematic elements
                }
              });
              
              console.log(`Found ${fontColors.size} font colors, ${backgroundColors.size} background colors, ${fonts.size} unique fonts`);
              
              // Debug: Log top fonts for debugging
              console.log('Top 10 detected fonts:', Array.from(fonts.entries())
                .sort(([,a], [,b]) => (b.importance || 0) - (a.importance || 0))
                .slice(0, 10)
                .map(([key, font]) => ({ key, family: font.family, weight: font.weight, type: font.type, importance: font.importance })));
              
              // Debug logs will be moved to after font selection
              
              // Helper function to calculate color brightness
              function getColorBrightness(hex) {
                const r = parseInt(hex.slice(1, 3), 16);
                const g = parseInt(hex.slice(3, 5), 16);
                const b = parseInt(hex.slice(5, 7), 16);
                // Use luminance formula for better brightness calculation
                return (r * 0.299 + g * 0.587 + b * 0.114);
              }
              
              // Helper function to check if color is grayscale
              function isGrayscale(hex) {
                const r = parseInt(hex.slice(1, 3), 16);
                const g = parseInt(hex.slice(3, 5), 16);
                const b = parseInt(hex.slice(5, 7), 16);
                // Consider it grayscale if RGB values are very close
                const diff = Math.max(r, g, b) - Math.min(r, g, b);
                return diff < 20; // Tolerance for slight variations
              }
              
              // Helper function to process and sort colors
              function processColors(colorMap, limit = 8) {
                return Array.from(colorMap.entries())
                  .map(([hex, count]) => ({ 
                    hex: hex.toUpperCase(), 
                    count,
                    brightness: getColorBrightness(hex),
                    isGray: isGrayscale(hex),
                    isBrandColor: isBrandColor(hex, count),
                    score: calculateColorScore(hex, count)
                  }))
                  .sort((a, b) => {
                    // First, prioritize brand/accent colors
                    if (a.isBrandColor && !b.isBrandColor) return -1;
                    if (!a.isBrandColor && b.isBrandColor) return 1;
                    
                    // Then prioritize by score (frequency + brightness factors)
                    if (a.score !== b.score) return b.score - a.score;
                    
                    // Finally, sort by usage frequency
                    return b.count - a.count;
                  })
                  .slice(0, limit); // Slice AFTER sorting to get most important colors
              }
              
              // Helper function to detect brand/accent colors
              function isBrandColor(hex, count) {
                const brightness = getColorBrightness(hex);
                const isGray = isGrayscale(hex);
                
                // Brand colors include:
                // 1. Non-grayscale colors (traditional brand colors)
                // 2. Important grayscale colors (black, white, dark grays) used frequently
                const isImportantGray = isGray && (
                  hex === '#000000' || // Pure black
                  hex === '#FFFFFF' || // Pure white  
                  (brightness < 80 && count >= 2) || // Dark grays used multiple times
                  (brightness > 200 && count >= 2) // Light grays used multiple times
                );
                
                return ((!isGray || isImportantGray) && 
                        count >= 1 && 
                        brightness > 5 && 
                        brightness < 250);
              }
              
              // Helper function to calculate color importance score
              function calculateColorScore(hex, count) {
                const brightness = getColorBrightness(hex);
                const isGray = isGrayscale(hex);
                
                let score = count * 10; // Base score from frequency
                
                // Boost non-grayscale colors (likely brand colors)
                if (!isGray) {
                  score *= 1.5;
                } else {
                  // Give grayscale colors a decent score if they're important
                  if (hex === '#000000' || hex === '#FFFFFF') {
                    score *= 1.2; // Boost black and white
                  } else if (brightness < 80 || brightness > 200) {
                    score *= 1.1; // Slight boost for dark/light grays
                  }
                }
                
                // Boost colors that aren't too dark or too light (more visible)
                if (brightness > 30 && brightness < 220) {
                  score *= 1.2;
                }
                
                // Don't penalize black/white as much - they're often important
                if ((hex === '#FFFFFF' || hex === '#000000') && count < 5) {
                  score *= 0.8; // Reduced penalty
                }
                
                return score;
              }
              
              // Helper function to remove very similar colors
              function deduplicateColors(colors, threshold = 30) {
                const result = [];
                
                for (const color of colors) {
                  // Always keep pure white and pure black
                  if (color.hex === '#FFFFFF' || color.hex === '#000000') {
                    result.push(color);
                    continue;
                  }
                  
                  const isDuplicate = result.some(existing => {
                    const colorBrightness = getColorBrightness(color.hex);
                    const existingBrightness = getColorBrightness(existing.hex);
                    
                    // Check if colors are too similar in brightness and saturation
                    const brightnessDiff = Math.abs(colorBrightness - existingBrightness);
                    
                    // For grayscale colors, use tighter threshold
                    const currentThreshold = (color.isGray && existing.isGray) ? 15 : threshold;
                    
                    return brightnessDiff < currentThreshold;
                  });
                  
                  if (!isDuplicate) {
                    result.push(color);
                  } else {
                    // If duplicate, add count to existing color
                    const similar = result.find(existing => {
                      const colorBrightness = getColorBrightness(color.hex);
                      const existingBrightness = getColorBrightness(existing.hex);
                      const brightnessDiff = Math.abs(colorBrightness - existingBrightness);
                      const currentThreshold = (color.isGray && existing.isGray) ? 15 : threshold;
                      return brightnessDiff < currentThreshold;
                    });
                    if (similar) {
                      similar.count += color.count;
                      similar.score = calculateColorScore(similar.hex, similar.count);
                    }
                  }
                }
                
                // Re-sort after deduplication
                return result.sort((a, b) => {
                  if (a.isBrandColor && !b.isBrandColor) return -1;
                  if (!a.isBrandColor && b.isBrandColor) return 1;
                  if (a.score !== b.score) return b.score - a.score;
                  return b.count - a.count;
                  });
              }
              
              // Process font colors and background colors separately
              console.log('Raw font colors detected:', Array.from(fontColors.entries()));
              console.log('Raw background colors detected:', Array.from(backgroundColors.entries()));
              
              // Debug: Check for white specifically
              const whiteFontColors = Array.from(fontColors.entries()).filter(([hex]) => hex.toLowerCase().includes('fff'));
              const whiteBackgroundColors = Array.from(backgroundColors.entries()).filter(([hex]) => hex.toLowerCase().includes('fff'));
              console.log('White font colors detected:', whiteFontColors);
              console.log('White background colors detected:', whiteBackgroundColors);
              
              let fontColorArray = processColors(fontColors, 12);
              let backgroundColorArray = processColors(backgroundColors, 12);
              
              console.log('Processed font colors:', fontColorArray);
              console.log('Processed background colors:', backgroundColorArray);
              
              // Debug: Log before deduplication
              console.log('Background colors before deduplication:', backgroundColorArray.map(c => ({ hex: c.hex, count: c.count, brightness: c.brightness, isBrandColor: c.isBrandColor, score: c.score })));
              
              // Deduplicate similar colors
              fontColorArray = deduplicateColors(fontColorArray).slice(0, 6);
              backgroundColorArray = deduplicateColors(backgroundColorArray).slice(0, 8);
              
              // Debug: Log after deduplication
              console.log('Background colors after deduplication:', backgroundColorArray.map(c => ({ hex: c.hex, count: c.count, brightness: c.brightness, isBrandColor: c.isBrandColor, score: c.score })));
              
              // Debug: Check if white is in the final array
              const whiteInFinal = backgroundColorArray.find(c => c.hex === '#FFFFFF');
              console.log('White in final background colors:', whiteInFinal ? 'YES' : 'NO', whiteInFinal);
              
              // Debug all fonts before filtering
              console.log('All fonts before filtering:', Array.from(fonts.values()).map(font => ({
                family: font.family,
                weight: font.weight,
                hasText: font.hasText,
                usage: font.usage,
                isBody: font.isBody,
                isHeading: font.isHeading,
                importance: font.importance
              })).slice(0, 10));
              
              // Enhanced font processing using importance scoring
              let allFonts = Array.from(fonts.values())
                .filter(font => font.hasText && font.usage >= 1) // Include more fonts but ensure they have text
                .sort((a, b) => {
                  // Primary sort: importance score
                  const importanceA = a.importance || 0;
                  const importanceB = b.importance || 0;
                  if (importanceA !== importanceB) return importanceB - importanceA;
                  
                  // Secondary sort: text content length (longer text = more important for body fonts)
                  if (a.isBody && b.isBody && a.textLength !== b.textLength) {
                    return b.textLength - a.textLength;
                  }
                  
                  // Tertiary sort: visual weight (font size consideration)
                  const visualWeightA = a.visualWeight || a.sizeNum || 16;
                  const visualWeightB = b.visualWeight || b.sizeNum || 16;
                  if (visualWeightA !== visualWeightB) return visualWeightB - visualWeightA;
                  
                  // Quaternary sort: usage frequency
                  if (a.usage !== b.usage) return b.usage - a.usage;
                  
                  // Final sort: text content length
                  return b.textLength - a.textLength;
                });
              
              // If no fonts found with strict filtering, try less strict filtering
              if (allFonts.length === 0) {
                allFonts = Array.from(fonts.values())
                  .filter(font => font.usage >= 1) // Remove hasText requirement
                  .sort((a, b) => {
                    const importanceA = a.importance || 0;
                    const importanceB = b.importance || 0;
                    if (importanceA !== importanceB) return importanceB - importanceA;
                    return b.usage - a.usage;
                  });
              }
              
              // Find the best heading font with improved logic
              const headingFonts = allFonts.filter(font => font.isHeading);
              const headingFont = headingFonts.length > 0 ? headingFonts[0] : 
                                 allFonts.find(font => font.sizeNum >= 20) ||
                                 allFonts[0]; // Ultimate fallback
              
              // Enhanced body font selection - include all body fonts initially
              let bodyFonts = Array.from(fonts.values()).filter(font => font.isBody);
              
              // Categorize body fonts for better selection
              const serifBodyFonts = bodyFonts.filter(font => font.isSerif);
              const sansSerifBodyFonts = bodyFonts.filter(font => !font.isSerif && !font.isGeneric);
              const commonWebFontBodyFonts = bodyFonts.filter(font => font.isCommonWebFont);
              
              let bodyFont;
              
              // Debug body font candidates before sorting
              console.log('Body font candidates before sorting:', bodyFonts.map(font => ({
                family: font.family,
                weight: font.weight,
                importance: font.importance,
                usage: font.usage,
                textLength: font.textLength,
                isSameAsHeading: font.family.toLowerCase() === headingFont?.family?.toLowerCase()
              })));
              
              // First, try to find the best body font (highest importance/usage)
              const sortedBodyFonts = bodyFonts.sort((a, b) => {
                // First priority: same family as heading but different weight
                const aIsSameFamily = a.family.toLowerCase() === headingFont?.family?.toLowerCase();
                const bIsSameFamily = b.family.toLowerCase() === headingFont?.family?.toLowerCase();
                
                console.log(`Comparing fonts: ${a.family} (same: ${aIsSameFamily}) vs ${b.family} (same: ${bIsSameFamily})`);
                
                if (aIsSameFamily && !bIsSameFamily) return -1;
                if (!aIsSameFamily && bIsSameFamily) return 1;
                
                // Second priority: importance score
                if (a.importance !== b.importance) return b.importance - a.importance;
                
                // Third priority: usage count
                if (a.usage !== b.usage) return b.usage - a.usage;
                
                // Fourth priority: text length (more text = more representative)
                return (b.textLength || 0) - (a.textLength || 0);
              });
              
              console.log('Body fonts after sorting:', sortedBodyFonts.map(font => ({
                family: font.family,
                weight: font.weight,
                importance: font.importance,
                usage: font.usage
              })));
              
              // Force: Pick the most-used font on <p> elements as the body font
              const pFonts = Array.from(fonts.values()).filter(font => font.elements && font.elements.includes('p'));
              if (pFonts.length > 0) {
                // Sort by usage, then importance
                pFonts.sort((a, b) => b.usage - a.usage || (b.importance || 0) - (a.importance || 0));
                bodyFont = pFonts[0];
              } else {
                // Fallback to previous logic
                bodyFont = bodyFonts[0];
              }
              
              // Debug font selection
              console.log('Font selection debug:');
              console.log('- All fonts count:', allFonts.length);
              console.log('- Heading fonts:', headingFonts.length, headingFonts);
              console.log('- Body fonts candidates:', bodyFonts.length, bodyFonts);
              console.log('- Selected heading font:', headingFont);
              console.log('- Selected body font:', bodyFont);
              
              // Create clean font pairing array
              const fontArray = [];
              if (headingFont) {
                fontArray.push({
                  family: headingFont.family,
                  weight: headingFont.weight,
                  type: 'heading',
                  usage: headingFont.usage
                });
              }
              if (bodyFont) {
                fontArray.push({
                  family: bodyFont.family,
                  weight: bodyFont.weight,
                  type: 'body',
                  usage: bodyFont.usage
                });
              }
              
              // Debug log font selection process
              console.log('Font selection process:', {
                totalFonts: allFonts.length,
                headingFont: headingFont ? {
                  family: headingFont.family,
                  weight: headingFont.weight,
                  type: headingFont.type,
                  importance: headingFont.importance
                } : 'none',
                bodyFont: bodyFont ? {
                  family: bodyFont.family,
                  weight: bodyFont.weight,
                  type: bodyFont.type,
                  importance: bodyFont.importance
                } : 'none',
                sameFamilyFound: bodyFont && bodyFont.family.toLowerCase() === headingFont?.family?.toLowerCase() ? bodyFont.family : 'none',
                serifBodyFonts: serifBodyFonts.length,
                sansSerifBodyFonts: sansSerifBodyFonts.length,
                commonWebFontBodyFonts: commonWebFontBodyFonts.length,
                regularBodyFonts: bodyFonts.length
              });
              
              // Fallback: if no fonts detected, provide default system fonts
              if (fontArray.length === 0) {
                console.log('No fonts detected, using system fallbacks');
                fontArray.push(
                  { family: 'system-ui', weight: '600', type: 'heading', usage: 1 },
                  { family: 'system-ui', weight: '400', type: 'body', usage: 1 }
                );
              } else if (fontArray.length === 1) {
                // If only one font, create a pair with different weights
                console.log('Only one font detected, creating pair with different weights');
                const singleFont = fontArray[0];
                if (singleFont.type === 'heading') {
                  fontArray.push({
                    family: singleFont.family,
                    weight: '400',
                    type: 'body',
                    usage: 1
                  });
                } else {
                  fontArray.unshift({
                    family: singleFont.family,
                    weight: '600',
                    type: 'heading',
                    usage: 1
                  });
                }
              }
              
              console.log('Final font pairing:', fontArray);
              

              
              // Page structure analysis is now handled in content script
              
              return {
                pageInfo: {
                  title: document.title,
                  url: window.location.href,
                  favicon: document.querySelector('link[rel*="icon"]')?.href || null
                },
                fontColors: fontColorArray.length > 0 ? fontColorArray : [{ hex: '#333333', count: 1 }],
                backgroundColors: backgroundColorArray.length > 0 ? backgroundColorArray : [{ hex: '#f5f5f5', count: 1 }],
                fonts: fontArray.length > 0 ? fontArray : [{ family: 'system-ui', weight: '400', size: '16px', type: 'body', element: 'body', usage: 1 }],
                pageStructure: {}, // Page structure is now analyzed in content script
                timestamp: Date.now()
              };
              
            } catch (error) {
              console.error('Analysis error:', error);
              return {
                pageInfo: {
                  title: document.title || 'Page',
                  url: window.location.href || 'unknown',
                  favicon: null
                },
                fontColors: [{ hex: '#333333', count: 1 }],
                backgroundColors: [{ hex: '#3498DB', count: 1 }, { hex: '#E74C3C', count: 1 }],
                fonts: [{ family: 'Arial', weight: '400', size: '16px', type: 'body', element: 'body', usage: 1 }],
                timestamp: Date.now()
              };
            }
          }
        });

        if (results && results[0] && results[0].result) {
          const analysisData = results[0].result;
          
          // Ensure analysisData has all required properties
          if (!analysisData.pageStructure) {
            analysisData.pageStructure = { sections: [] };
          }
          if (!analysisData.pageStructure.sections) {
            analysisData.pageStructure.sections = [];
          }
          if (!Array.isArray(analysisData.pageStructure.sections)) {
            analysisData.pageStructure.sections = [];
          }
          
          this.cacheAnalysisData(tabId, analysisData);
          sendResponse({ success: true, data: analysisData });
        } else {
          // Fallback data
          sendResponse({ 
            success: true, 
            data: {
              pageInfo: { title: tab.title, url: tab.url, favicon: null },
              fontColors: [{ hex: '#333333', count: 1 }],
              backgroundColors: [{ hex: '#3498db', count: 1 }, { hex: '#e74c3c', count: 1 }],
              fonts: [{ family: 'Arial', weight: '400', size: '16px', type: 'body', element: 'body', usage: 1 }],
              pageStructure: { sections: [] },
              timestamp: Date.now()
            }
          });
        }
      } catch (scriptError) {
        // Always provide fallback data instead of error
        sendResponse({ 
          success: true,
          data: {
            pageInfo: { title: tab.title, url: tab.url, favicon: null },
            fontColors: [{ hex: '#333333', count: 1 }],
            backgroundColors: [{ hex: '#3498db', count: 1 }, { hex: '#e74c3c', count: 1 }],
            fonts: [{ family: 'Arial', weight: '400', size: '16px', type: 'body', element: 'body', usage: 1 }],
            timestamp: Date.now()
          }
        });
      }
      
    } catch (error) {
      sendResponse({ 
        error: `Analysis failed: ${error.message}`
      });
    }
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





  cacheAnalysisData(tabId, data) {
    this.dataCache.set(tabId, data);
    
    // Clean up cache when tab is closed
    chrome.tabs.onRemoved.addListener((closedTabId) => {
      if (this.dataCache.has(closedTabId)) {
        this.dataCache.delete(closedTabId);
      }
    });
  }

  async exportData(data, format) {
    try {
      let content, filename, mimeType;
      
      if (format === 'css') {
        content = this.generateCSS(data);
        filename = 'palette-pilot-export.css';
        mimeType = 'text/css';
      } else if (format === 'json') {
        content = JSON.stringify(data, null, 2);
        filename = 'palette-pilot-export.json';
        mimeType = 'application/json';
      }
      
      // Create and trigger download
      const blob = new Blob([content], { type: mimeType });
      const url = URL.createObjectURL(blob);
      
      await chrome.downloads.download({
        url: url,
        filename: filename,
        saveAs: true
      });
      
      // Clean up the object URL
      setTimeout(() => URL.revokeObjectURL(url), 1000);
    } catch (error) {
      // Silently handle export errors
    }
  }

  generateCSS(data) {
    let css = `/* Brand Snapshot Export - ${data.pageInfo.title} */\n`;
    css += `/* Generated on ${new Date().toLocaleDateString()} */\n\n`;
    
    // Color variables
    css += `:root {\n`;
    
    // Font colors
    if (data.fontColors) {
      data.fontColors.forEach((color, index) => {
        css += `  --font-color-${index + 1}: ${color.hex};\n`;
      });
    }
    
    // Background colors
    if (data.backgroundColors) {
      data.backgroundColors.forEach((color, index) => {
        css += `  --bg-color-${index + 1}: ${color.hex};\n`;
      });
    }
    
    css += `}\n\n`;
    
    // Font classes
    const uniqueFonts = [...new Set(data.fonts.map(f => f.family))];
    uniqueFonts.forEach((font, index) => {
      css += `.font-${index + 1} {\n`;
      css += `  font-family: "${font}", sans-serif;\n`;
      css += `}\n\n`;
    });
    
    return css;
  }

  async captureVisibleArea(sendResponse) {
    try {
      // Get current active tab
      const [activeTab] = await chrome.tabs.query({ active: true, currentWindow: true });
      if (!activeTab) {
        sendResponse({ error: 'No active tab found' });
        return;
      }

      // Check for restricted URLs
      if (this.isRestrictedUrl(activeTab.url)) {
        sendResponse({ 
          error: 'Cannot capture screenshots of browser pages like chrome://, file://, or extension pages.'
        });
        return;
      }

      console.log('Capturing visible area for:', activeTab.url);

      // Simple and fast: Just capture what's currently visible
      const screenshotUrl = await chrome.tabs.captureVisibleTab(activeTab.windowId, {
        format: 'png',
        quality: 100
      });

            const filename = this.generateScreenshotFilename(activeTab.title, activeTab.url);
      
      console.log('Visible area captured successfully');

            sendResponse({
              success: true,
        screenshotUrl: screenshotUrl,
        filename: filename,
        visibleArea: true
      });

    } catch (error) {
      console.error('Visible area capture failed:', error);
      sendResponse({ error: `Screenshot capture failed: ${error.message}` });
    }
  }

  // DevTools Protocol method for true full page capture
  async captureUsingDevTools(activeTab) {
    console.log('Trying DevTools Protocol method...');
    
    return new Promise((resolve, reject) => {
      // Attach debugger to the tab
      chrome.debugger.attach({ tabId: activeTab.id }, '1.3', async () => {
        if (chrome.runtime.lastError) {
          reject(new Error(`Debugger attach failed: ${chrome.runtime.lastError.message}`));
            return;
          }
        
        try {
          console.log('Debugger attached, capturing full page...');
          
          // Enable Page domain
          await new Promise((resolve, reject) => {
            chrome.debugger.sendCommand({ tabId: activeTab.id }, 'Page.enable', {}, (result) => {
              if (chrome.runtime.lastError) {
                reject(new Error(`Page.enable failed: ${chrome.runtime.lastError.message}`));
              } else {
                resolve(result);
              }
            });
          });
          
          // Get layout metrics
          const layoutMetrics = await new Promise((resolve, reject) => {
            chrome.debugger.sendCommand({ tabId: activeTab.id }, 'Page.getLayoutMetrics', {}, (result) => {
              if (chrome.runtime.lastError) {
                reject(new Error(`getLayoutMetrics failed: ${chrome.runtime.lastError.message}`));
              } else {
                resolve(result);
              }
            });
          });
          
          console.log('Layout metrics:', layoutMetrics);
          
          // Capture screenshot with full page dimensions
          const screenshot = await new Promise((resolve, reject) => {
            chrome.debugger.sendCommand({ tabId: activeTab.id }, 'Page.captureScreenshot', {
          format: 'png',
              quality: 100,
              clip: {
                x: 0,
                y: 0,
                width: layoutMetrics.layoutViewport.clientWidth,
                height: layoutMetrics.contentSize.height,
                scale: 1
              }
            }, (result) => {
              if (chrome.runtime.lastError) {
                reject(new Error(`captureScreenshot failed: ${chrome.runtime.lastError.message}`));
              } else {
                resolve(result);
              }
            });
          });
          
          // Detach debugger
          chrome.debugger.detach({ tabId: activeTab.id });
          
        const filename = this.generateScreenshotFilename(activeTab.title, activeTab.url);
          const dataUrl = 'data:image/png;base64,' + screenshot.data;

          resolve({
          success: true,
            screenshotUrl: dataUrl,
          filename: filename,
            fullPage: true,
            dimensions: {
              width: layoutMetrics.layoutViewport.clientWidth,
              height: layoutMetrics.contentSize.height,
              screenshots: 1
            }
          });

    } catch (error) {
          // Make sure to detach debugger even on error
          chrome.debugger.detach({ tabId: activeTab.id });
          reject(error);
        }
      });
    });
  }

  // Simple full page capture method
  async captureSimpleFullPage(activeTab) {
    console.log('Trying simple full page method...');
    
    // Get page dimensions first
    const dimensionsResult = await chrome.scripting.executeScript({
      target: { tabId: activeTab.id },
      function: () => {
          const body = document.body;
          const html = document.documentElement;
          
          const height = Math.max(
          body.scrollHeight, body.offsetHeight,
          html.clientHeight, html.scrollHeight, html.offsetHeight
          );
          
          const width = Math.max(
          body.scrollWidth, body.offsetWidth,
          html.clientWidth, html.scrollWidth, html.offsetWidth
        );
        
        const viewportHeight = window.innerHeight;
        const currentScroll = window.pageYOffset;
        
        console.log('Page analysis:', {
          fullHeight: height,
          fullWidth: width,
          viewportHeight: viewportHeight,
          currentScroll: currentScroll,
          needsScrolling: height > viewportHeight
        });
        
        return {
          fullHeight: height,
          fullWidth: width,
          viewportHeight: viewportHeight,
          currentScroll: currentScroll,
          needsScrolling: height > viewportHeight
        };
      }
    });
    
    if (!dimensionsResult || !dimensionsResult[0] || !dimensionsResult[0].result) {
      throw new Error('Could not get page dimensions');
    }
    
    const pageInfo = dimensionsResult[0].result;
    console.log('Page info:', pageInfo);
    
    if (!pageInfo.needsScrolling) {
      // Page fits in viewport, just capture normally
      console.log('Page fits in viewport, capturing normally');
      const screenshotUrl = await chrome.tabs.captureVisibleTab(activeTab.windowId, {
        format: 'png',
        quality: 100
      });
      
      const filename = this.generateScreenshotFilename(activeTab.title, activeTab.url);
      return {
              success: true,
        screenshotUrl: screenshotUrl,
        filename: filename,
        fullPage: true,
        dimensions: {
          width: pageInfo.fullWidth,
          height: pageInfo.fullHeight,
          screenshots: 1
        }
      };
    }
    
    // Page needs scrolling - try a different approach
    console.log('Page needs scrolling, attempting modified capture...');
    
    // Try to scroll to top first
    await chrome.scripting.executeScript({
      target: { tabId: activeTab.id },
      function: () => {
        window.scrollTo(0, 0);
        console.log('Scrolled to top');
      }
    });
    
    // Wait for scroll
    await new Promise(resolve => setTimeout(resolve, 1000));
    
    // Capture the top portion
    const screenshotUrl = await chrome.tabs.captureVisibleTab(activeTab.windowId, {
      format: 'png',
      quality: 100
    });
    
    // Restore original scroll position
    await chrome.scripting.executeScript({
      target: { tabId: activeTab.id },
      function: (originalScroll) => {
        window.scrollTo(0, originalScroll);
      },
      args: [pageInfo.currentScroll]
    });
    
    const filename = this.generateScreenshotFilename(activeTab.title, activeTab.url);
    return {
      success: true,
      screenshotUrl: screenshotUrl,
      filename: filename,
      fullPage: false, // Mark as not full page since we only got the top
      fallback: true,
      dimensions: {
        width: pageInfo.fullWidth,
        height: pageInfo.viewportHeight, // Only captured viewport height
        screenshots: 1
      }
    };
  }

  // Scroll-and-stitch method (moved from main function)
  async captureFullPageScrollStitch(activeTab) {
    // Get page dimensions
    const dimensionsResult = await chrome.scripting.executeScript({
      target: { tabId: activeTab.id },
      function: () => {
        const result = {
          scrollHeight: Math.max(
            document.body.scrollHeight,
            document.body.offsetHeight,
            document.documentElement.clientHeight,
            document.documentElement.scrollHeight,
            document.documentElement.offsetHeight
          ),
          scrollWidth: Math.max(
            document.body.scrollWidth,
            document.body.offsetWidth,
            document.documentElement.clientWidth,
            document.documentElement.scrollWidth,
            document.documentElement.offsetWidth
          ),
          viewportHeight: window.innerHeight,
          viewportWidth: window.innerWidth,
          originalScrollTop: window.pageYOffset || document.documentElement.scrollTop,
          originalScrollLeft: window.pageXOffset || document.documentElement.scrollLeft
        };
        return result;
      }
    });

    if (!dimensionsResult || !dimensionsResult[0] || !dimensionsResult[0].result) {
      throw new Error('Failed to get page dimensions');
    }

    const dimensions = dimensionsResult[0].result;
    console.log('Page dimensions:', dimensions);

    // Calculate how many screenshots we need
    const viewportWidth = dimensions.viewportWidth;
    const viewportHeight = dimensions.viewportHeight;
    const fullWidth = dimensions.scrollWidth;
    const fullHeight = dimensions.scrollHeight;

    console.log(`Page size: ${fullWidth}×${fullHeight}, Viewport: ${viewportWidth}×${viewportHeight}`);

    // For full page capture, use scroll-and-stitch method
    const screenshots = [];
    const cols = Math.ceil(fullWidth / viewportWidth);
    const rows = Math.ceil(fullHeight / viewportHeight);

    console.log(`Capturing ${rows}x${cols} screenshots...`);

    // Capture screenshots in a grid pattern
    for (let row = 0; row < rows; row++) {
      for (let col = 0; col < cols; col++) {
        const scrollX = col * viewportWidth;
        const scrollY = row * viewportHeight;

        console.log(`Capturing section ${row},${col} at ${scrollX},${scrollY}`);

        // Scroll to position
        await chrome.scripting.executeScript({
          target: { tabId: activeTab.id },
          function: (x, y) => {
            window.scrollTo(x, y);
            console.log('Scrolled to:', x, y, 'Current position:', window.pageXOffset, window.pageYOffset);
          },
          args: [scrollX, scrollY]
        });

        // Wait for scroll to complete
        await new Promise(resolve => setTimeout(resolve, 600));

        // Read actual scroll position and viewport (pages can clamp or change size)
        const posRes = await chrome.scripting.executeScript({
          target: { tabId: activeTab.id },
          function: () => ({
            x: window.pageXOffset || document.documentElement.scrollLeft,
            y: window.pageYOffset || document.documentElement.scrollTop,
            vw: window.innerWidth,
            vh: window.innerHeight,
            sw: Math.max(
              document.body.scrollWidth,
              document.body.offsetWidth,
              document.documentElement.clientWidth,
              document.documentElement.scrollWidth,
              document.documentElement.offsetWidth
            ),
            sh: Math.max(
              document.body.scrollHeight,
              document.body.offsetHeight,
              document.documentElement.clientHeight,
              document.documentElement.scrollHeight,
              document.documentElement.offsetHeight
            )
          })
        });
        const pos = (posRes && posRes[0] && posRes[0].result) ? posRes[0].result : { x: scrollX, y: scrollY, vw: viewportWidth, vh: viewportHeight, sw: fullWidth, sh: fullHeight };

        // Capture screenshot
        const screenshotUrl = await chrome.tabs.captureVisibleTab(activeTab.windowId, {
          format: 'png',
          quality: 100
        });

        screenshots.push({
          dataUrl: screenshotUrl,
          x: pos.x,
          y: pos.y,
          vw: pos.vw,
          vh: pos.vh,
          row: row,
          col: col
        });

        // Update dimensions if page grew during scroll (lazy-loaders etc.)
        if (pos.sh > fullHeight) fullHeight = pos.sh;
        if (pos.sw > fullWidth) fullWidth = pos.sw;
      }
    }

    console.log(`Captured ${screenshots.length} screenshots, now stitching...`);

    // Restore original scroll position
    await chrome.scripting.executeScript({
      target: { tabId: activeTab.id },
      function: (x, y) => {
        window.scrollTo(x, y);
      },
      args: [dimensions.originalScrollLeft, dimensions.originalScrollTop]
    });

    // Stitch screenshots together using content script
    const stitchResult = await chrome.scripting.executeScript({
      target: { tabId: activeTab.id },
      function: (screenshotsArg, dimensionsArg, viewportW, viewportH) => {
        return new Promise((resolve) => {
          try {
            const maxWidth = 32760; // higher limit to reduce downscaling
            const maxHeight = 32760;
            const firstImg = new Image();
            firstImg.onload = () => {
              // Determine scaling between CSS pixels and captured image pixels
              const baseVW = screenshotsArg[0]?.vw || viewportW;
              const baseVH = screenshotsArg[0]?.vh || viewportH;
              const scaleX = firstImg.naturalWidth / baseVW;
              const scaleY = firstImg.naturalHeight / baseVH;
              const sx = isFinite(scaleX) && scaleX > 0 ? scaleX : (window.devicePixelRatio || 1);
              const sy = isFinite(scaleY) && scaleY > 0 ? scaleY : (window.devicePixelRatio || 1);

              const finalWidth = Math.min(Math.round(dimensionsArg.scrollWidth * sx), maxWidth);
              const finalHeight = Math.min(Math.round(dimensionsArg.scrollHeight * sy), maxHeight);

              const canvas = document.createElement('canvas');
              const ctx = canvas.getContext('2d');
              canvas.width = finalWidth;
              canvas.height = finalHeight;
              ctx.fillStyle = '#ffffff';
              ctx.fillRect(0, 0, canvas.width, canvas.height);

              let loaded = 0;
              const total = screenshotsArg.length;
              if (total === 0) {
                resolve(canvas.toDataURL('image/png'));
                return;
              }

              screenshotsArg.forEach((shot) => {
                const img = new Image();
                img.onload = () => {
                  try {
                    const dx = Math.round((shot.x || 0) * sx);
                    const dy = Math.round((shot.y || 0) * sy);
                    const tileVW = shot.vw || viewportW;
                    const tileVH = shot.vh || viewportH;
                    // Prefer drawing at the image's native pixel size to avoid extra resampling
                    const dw = Math.min(img.naturalWidth, finalWidth - dx);
                    const dh = Math.min(img.naturalHeight, finalHeight - dy);
                    const sw = dw;
                    const sh = dh;
                    if (dx < finalWidth && dy < finalHeight && dw > 0 && dh > 0) {
                      ctx.drawImage(img, 0, 0, sw, sh, dx, dy, dw, dh);
                    }
                  } catch (_) {}
                  loaded++;
                  if (loaded === total) {
                    resolve(canvas.toDataURL('image/png'));
                  }
                };
                img.onerror = () => {
                  loaded++;
                  if (loaded === total) {
                    resolve(canvas.toDataURL('image/png'));
                  }
                };
                img.src = shot.dataUrl;
              });
            };
            firstImg.onerror = () => resolve(screenshotsArg[0]?.dataUrl || '');
            firstImg.src = screenshotsArg[0]?.dataUrl || '';
          } catch (err) {
            resolve(screenshotsArg[0]?.dataUrl || '');
          }
        });
      },
      args: [screenshots, dimensions, viewportWidth, viewportHeight]
    });

    if (!stitchResult || !stitchResult[0] || !stitchResult[0].result) {
      throw new Error('Failed to stitch screenshots');
    }

    const stitchedDataUrl = stitchResult[0].result;
    
    const filename = this.generateScreenshotFilename(activeTab.title, activeTab.url);
    return {
      success: true,
      screenshotUrl: stitchedDataUrl,
      filename: filename,
      fullPage: true,
      dimensions: {
        width: fullWidth,
        height: fullHeight,
        screenshots: screenshots.length
      }
    };
  }

  // Content script function to get full page dimensions
  getPageDimensionsScript() {
    const result = {
      scrollHeight: Math.max(
        document.body.scrollHeight,
        document.body.offsetHeight,
        document.documentElement.clientHeight,
        document.documentElement.scrollHeight,
        document.documentElement.offsetHeight
      ),
      scrollWidth: Math.max(
        document.body.scrollWidth,
        document.body.offsetWidth,
        document.documentElement.clientWidth,
        document.documentElement.scrollWidth,
        document.documentElement.offsetWidth
      ),
      viewportHeight: window.innerHeight,
      viewportWidth: window.innerWidth,
      originalScrollTop: window.pageYOffset || document.documentElement.scrollTop,
      originalScrollLeft: window.pageXOffset || document.documentElement.scrollLeft
    };
    
    console.log('Detected page dimensions:', result);
    return result;
  }

  // Content script function to stitch multiple screenshots into one full page image
  stitchScreenshotsInPage(screenshots, dimensions, viewportWidth, viewportHeight) {
    return new Promise((resolve) => {
      try {
        // Create canvas for the full page
            const canvas = document.createElement('canvas');
            const ctx = canvas.getContext('2d');
            
        // Set canvas size to full page dimensions (limit max size for performance)
        const maxWidth = 16384; // Canvas size limit in most browsers
        const maxHeight = 16384;
        
        const finalWidth = Math.min(dimensions.scrollWidth, maxWidth);
        const finalHeight = Math.min(dimensions.scrollHeight, maxHeight);
        
        canvas.width = finalWidth;
        canvas.height = finalHeight;
        
        // Fill with white background
        ctx.fillStyle = '#ffffff';
            ctx.fillRect(0, 0, canvas.width, canvas.height);
            
        let loadedImages = 0;
        const totalImages = screenshots.length;
        
        if (totalImages === 0) {
          resolve(canvas.toDataURL('image/png', 0.8));
          return;
        }
        
        // Load and draw each screenshot
        screenshots.forEach((screenshot) => {
          const img = new Image();
          img.onload = () => {
            try {
              // Calculate where to draw this screenshot
              const drawX = screenshot.x;
              const drawY = screenshot.y;
              
              // Calculate the actual size to draw (handle edge cases)
              const drawWidth = Math.min(viewportWidth, finalWidth - drawX);
              const drawHeight = Math.min(viewportHeight, finalHeight - drawY);
              
              // Only draw if within canvas bounds
              if (drawX < finalWidth && drawY < finalHeight && drawWidth > 0 && drawHeight > 0) {
                ctx.drawImage(img, 0, 0, drawWidth, drawHeight, drawX, drawY, drawWidth, drawHeight);
              }
              
              loadedImages++;
              
              // If all images are loaded, resolve with the final canvas
              if (loadedImages === totalImages) {
                resolve(canvas.toDataURL('image/png', 0.8));
              }
            } catch (drawError) {
              console.error('Error drawing image:', drawError);
              loadedImages++;
              if (loadedImages === totalImages) {
                resolve(canvas.toDataURL('image/png', 0.8));
              }
            }
          };
          
          img.onerror = () => {
            loadedImages++;
            console.error('Failed to load screenshot image');
            
            // Continue even if some images fail
            if (loadedImages === totalImages) {
              resolve(canvas.toDataURL('image/png', 0.8));
            }
          };
          
          img.src = screenshot.dataUrl;
        });
        
      } catch (error) {
        console.error('Error stitching screenshots:', error);
        // Return the first screenshot as fallback
        resolve(screenshots[0]?.dataUrl || '');
      }
    });
  }

  async downloadScreenshot(dataUrl, filename) {
    try {
      await chrome.downloads.download({
        url: dataUrl,
        filename: filename,
        saveAs: true
      });
      return { success: true };
    } catch (error) {
      return { error: error.message };
    }
  }

  generateScreenshotFilename(title, url) {
    try {
      // Use page title first, fallback to hostname
      let name = title || 'webpage';
      
      // If title is too generic, use hostname
      if (title && (title.toLowerCase().includes('new tab') || title.toLowerCase().includes('blank page'))) {
        const urlObj = new URL(url);
        name = urlObj.hostname;
      }
      
      // Clean the name for filename use
      name = name.replace(/[^\w\s-]/g, '') // Remove special characters
                 .replace(/\s+/g, '-')     // Replace spaces with hyphens
                 .toLowerCase()            // Lowercase
                 .substring(0, 50);       // Limit length
      
      // Add timestamp to ensure uniqueness
      const timestamp = new Date().toISOString().slice(0, 19).replace(/:/g, '-');
      
      return `${name}-screenshot-${timestamp}.png`;
    } catch (error) {
      return `webpage-screenshot-${Date.now()}.png`;
    }
  }

  async captureVisibleTab(tabId, sendResponse) {
    try {
      // Get tab info for filename
      const tab = await chrome.tabs.get(tabId);
      
      // Capture only the visible area (much faster)
      const dataUrl = await chrome.tabs.captureVisibleTab(tab.windowId, {
        format: 'png',
        quality: 85
      });
      
      const filename = this.generateScreenshotFilename(tab.title, tab.url);
      
      sendResponse({
        success: true,
        screenshotUrl: dataUrl,
        filename: filename,
        visible: true // Indicate this is just visible area
      });
    } catch (error) {
      console.error('Visible tab capture error:', error);
      sendResponse({ 
        error: `Screenshot capture failed: ${error.message}`,
        success: false 
      });
    }
  }

  cacheAnalysisData(tabId, data) {
    this.dataCache.set(tabId, {
      data: data,
      timestamp: Date.now()
    });
  }
}

// Initialize the background service
new BrandSnapshotBackground();