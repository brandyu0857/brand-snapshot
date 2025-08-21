# 📸 Brand Snapshot - Chrome Extension

**Instantly capture brand color palettes and font pairings from any webpage**

Brand Snapshot is a powerful Chrome extension designed for designers and developers who want to quickly extract and analyze the visual design elements of any website. With one click, capture comprehensive color palettes, typography information, and a branded report.

## ✨ Features

### 🎨 **Smart Color Extraction**
- Analyzes all visible elements on the page
- Extracts colors from CSS, backgrounds, borders, and text
- Prioritizes colors based on usage frequency and element importance
- Filters out common default colors for cleaner palettes
- Displays up to 12 most relevant colors with hex codes

### ✍️ **Intelligent Font Detection**
- Identifies font families, weights, and sizes used across the page
- Categories fonts by usage type (Heading, Body Text, Interactive, etc.)
- Shows font samples with actual styling applied
- Provides detailed typography information including line height
- Displays up to 8 most relevant font combinations

### 📥 **Easy Export Options**
- **CSS Export**: Generate ready-to-use CSS custom properties and font classes
- **JSON Export**: Export structured data for use in design tools or applications
- One-click copy functionality for individual colors
- Professional formatting with metadata and timestamps

### 🚀 **Modern User Experience**
- Clean, dark-themed interface optimized for designers
- Lightning-fast analysis using advanced DOM scanning
- Responsive design that works on any screen size
- Accessibility-first design with keyboard navigation support
- Visual feedback with smooth animations and transitions

## 🗺️ **Installation Guide**

### Method 1: Developer Mode Installation (Recommended)

1. **Download the Extension**
   ```bash
   # Clone or download the palette-pilot folder
   # Ensure you have all files including manifest.json
   ```

2. **Open Chrome Extensions Page**
   - Open Google Chrome
   - Navigate to `chrome://extensions/`
   - Or go to `Chrome Menu > More Tools > Extensions`

3. **Enable Developer Mode**
   - Toggle the "Developer mode" switch in the top-right corner

4. **Load the Extension**
   - Click "Load unpacked"
   - Select the `palette-pilot` folder
   - The extension should now appear in your extensions list

5. **Pin the Extension** (Optional)
   - Click the puzzle piece icon in Chrome's toolbar
   - Find "PalettePilot" and click the pin icon to keep it visible

### Method 2: Manual Installation

1. **Prepare the Files**
   - Ensure all files are in the `palette-pilot` directory
   - Verify `manifest.json` is in the root of the directory

2. **Create Extension Icons**
   - Convert the provided `icon.svg` to PNG files:
     - `icons/icon16.png` (16x16 pixels)
     - `icons/icon48.png` (48x48 pixels)
     - `icons/icon128.png` (128x128 pixels)
   
3. **Follow Steps 2-5 from Method 1**

## 🚀 **How to Use**

### Basic Usage

1. **Navigate to Any Website**
   - Go to any webpage you want to analyze
   - Note: The extension works on regular websites but not on Chrome's internal pages (chrome://, file://, etc.)

2. **Click the PalettePilot Icon**
   - Click the 🎨 icon in your Chrome toolbar
   - The extension will automatically analyze the current page

3. **View Results**
   - **Color Palette**: Click any color swatch to copy its hex code
   - **Typography**: Review detected fonts with their properties and usage context
   - The analysis typically takes 1-2 seconds to complete

### Advanced Features

#### Color Analysis
- Colors are ranked by importance and frequency
- Brand colors and accent colors are prioritized
- Hover over colors to see usage context
- Each color shows its hex code for easy copying

#### Font Analysis
- Fonts are categorized by their role (Heading, Body, Interactive, etc.)
- Each font card shows:
  - Font family name
  - Font weight (with descriptive names)
  - Font size
  - Line height
  - Visual sample with actual styling

#### Export Data

**CSS Export Example:**
```css
/* PalettePilot Export - Example Website */
/* Generated on 8/2/2025 */

:root {
  --color-1: #4F46E5;
  --color-2: #10B981;
  --color-3: #EF4444;
  /* ... */
}

.font-1 {
  font-family: "Inter", sans-serif;
}

.font-2 {
  font-family: "Georgia", serif;
}
```

**JSON Export Example:**
```json
{
  "pageInfo": {
    "title": "Example Website",
    "url": "https://example.com",
    "timestamp": 1691020345678
  },
  "colors": [
    {
      "hex": "#4F46E5",
      "count": 15,
      "contexts": ["background", "accent"],
      "importance": 8.5
    }
  ],
  "fonts": [
    {
      "family": "Inter",
      "weight": "600",
      "size": "24px",
      "type": "heading",
      "usage": 12
    }
  ]
}
```

## 🔧 **Technical Details**

### Architecture
- **Manifest V3**: Uses the latest Chrome extension standard
- **Content Script**: Analyzes DOM elements and computed styles
- **Background Service Worker**: Handles data processing and caching
- **Popup Interface**: Modern React-inspired vanilla JavaScript UI

### Browser Compatibility
- Google Chrome 88+
- Microsoft Edge 88+
- Other Chromium-based browsers

### Permissions
- `activeTab`: Access to analyze the current webpage
- `scripting`: Execute analysis scripts on webpages

### Performance
- Lightweight footprint (~50KB total)
- Efficient DOM scanning with optimized algorithms
- Results cached to avoid re-analysis
- No external dependencies or network requests

## 🚫 **Limitations**

### Restricted Pages
PalettePilot cannot analyze:
- Chrome internal pages (`chrome://`)
- Local files (`file://`)
- Extension pages
- Pages with strict Content Security Policies
- Some protected sites (banking, etc.)

### Analysis Limitations
- **Images**: Currently doesn't extract colors from images (CSS colors only)
- **Dynamic Content**: May miss colors/fonts loaded after initial page load
- **Shadow DOM**: Limited access to shadow DOM elements
- **Custom Fonts**: Detection depends on font being loaded and applied

## 🔍 **Troubleshooting**

### Common Issues

**"Cannot analyze this page" Error**
- **Cause**: Trying to analyze a restricted page
- **Solution**: Navigate to a regular website (e.g., news sites, blogs, business websites)

**No Colors Detected**
- **Cause**: Page uses default colors or has minimal styling
- **Solution**: Try a more visually rich website

**Extension Not Working**
- **Cause**: Extension not properly loaded or permissions missing
- **Solution**: 
  1. Refresh the extensions page (`chrome://extensions/`)
  2. Reload the extension by clicking the refresh icon
  3. Ensure Developer Mode is enabled

**Popup Not Opening**
- **Cause**: Extension icon not responding
- **Solution**:
  1. Right-click the extension icon
  2. Select "Inspect popup" to check for errors
  3. Reload the extension if needed

### Performance Issues

**Slow Analysis**
- **Cause**: Very large pages with many elements
- **Solution**: The extension automatically optimizes for performance, but complex pages may take 3-5 seconds

**Memory Usage**
- **Cause**: Analyzing many pages without closing the extension
- **Solution**: Close and reopen the extension popup periodically

## 👥 **Use Cases**

### For Designers
- **Brand Research**: Quickly capture color palettes from competitor websites
- **Design System Creation**: Extract and document color and typography patterns
- **Client Presentations**: Generate professional color and font reports
- **Inspiration Gathering**: Build a library of design patterns from various sites

### For Developers
- **CSS Generation**: Export ready-to-use CSS custom properties
- **Design Handoff**: Quickly get exact color and font specifications
- **Accessibility Audits**: Analyze color usage patterns across sites
- **Theme Development**: Extract existing themes for redesign projects

### For Product Teams
- **Competitive Analysis**: Document visual trends in your industry
- **Brand Consistency**: Audit your own websites for color/font consistency
- **Style Guide Creation**: Generate comprehensive visual documentation
- **Design Reviews**: Quickly analyze and compare different design approaches

## 🛠️ **Development**

### File Structure
```
palette-pilot/
├── manifest.json              # Extension manifest
├── background.js               # Service worker
├── content.js                  # Content script
├── popup/
│   ├── popup.html              # Popup interface
│   ├── popup.css               # Styles
│   └── popup.js                # Popup logic
├── icons/
│   ├── icon16.png              # Extension icons
│   ├── icon48.png
│   ├── icon128.png
│   └── icon.svg                # Source icon
└── README.md                   # This file
```

### Making Modifications

1. **Edit Files**: Make changes to any of the source files
2. **Reload Extension**: Go to `chrome://extensions/` and click the reload icon for PalettePilot
3. **Test Changes**: The changes will be immediately available

### Adding Features

**New Color Sources**: Edit `content.js` to add new CSS properties to analyze
**UI Improvements**: Modify `popup.html`, `popup.css`, and `popup.js`
**Export Formats**: Extend the export functionality in `background.js`

## 📜 **Version History**

### v1.0.0 (Current)
- Initial release
- Smart color extraction from CSS properties
- Font detection and analysis
- CSS and JSON export functionality
- Modern dark-themed UI
- Accessibility features
- Performance optimizations

## 📝 **License**

This project is open source and available under the MIT License.

## 📞 **Support**

For issues, questions, or feature requests:
1. Check the troubleshooting section above
2. Review the limitations section
3. Test on different websites to isolate the issue

---

**Built with ❤️ for designers and developers by MiniMax Agent**

*PalettePilot helps bridge the gap between inspiration and implementation, making it easier than ever to capture and use the visual elements that make great web design.*