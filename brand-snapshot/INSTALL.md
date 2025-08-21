# 🚀 PalettePilot Installation Instructions

## Quick Installation Guide

### Step 1: Prepare the Extension Files

Make sure you have the complete `palette-pilot` folder with these files:
```
palette-pilot/
├── manifest.json
├── background.js
├── content.js
├── popup/
│   ├── popup.html
│   ├── popup.css
│   └── popup.js
├── icons/
│   ├── icon16.png
│   ├── icon48.png
│   └── icon128.png
└── README.md
```

### Step 2: Create Extension Icons

If the PNG icon files are missing, you'll need to create them:

1. **Option A: Use an online SVG to PNG converter**
   - Take the provided `icons/icon.svg` file
   - Convert it to PNG at three sizes: 16x16, 48x48, and 128x128 pixels
   - Save them as `icon16.png`, `icon48.png`, and `icon128.png` in the `icons/` folder

2. **Option B: Use any image editor**
   - Create simple 16x16, 48x48, and 128x128 pixel images
   - Use a palette/brush icon or simple geometric design
   - Save as PNG files with the correct names

### Step 3: Install in Chrome

1. **Open Chrome Extensions Page**
   - Type `chrome://extensions/` in your address bar
   - Or go to Chrome Menu → More Tools → Extensions

2. **Enable Developer Mode**
   - Find the "Developer mode" toggle in the top-right corner
   - Turn it ON

3. **Load the Extension**
   - Click the "Load unpacked" button
   - Navigate to and select the `palette-pilot` folder
   - Click "Select Folder" or "Open"

4. **Verify Installation**
   - PalettePilot should now appear in your extensions list
   - You should see the extension icon in your Chrome toolbar

### Step 4: Pin the Extension (Recommended)

1. Click the puzzle piece icon (🧩) in Chrome's toolbar
2. Find "PalettePilot" in the dropdown
3. Click the pin icon to keep it visible in the toolbar

## ✅ Testing the Installation

1. **Go to any website** (e.g., `https://github.com`, `https://dribbble.com`)
2. **Click the PalettePilot icon** in your toolbar
3. **Wait for analysis** (should take 1-3 seconds)
4. **Verify results** - you should see:
   - Page title and URL
   - Color palette with clickable swatches
   - Font information cards
   - Export button at the bottom

## 🚫 Common Installation Issues

### "This extension may be corrupted" Error
- **Cause**: Missing or incorrect files
- **Solution**: Ensure all required files are present and `manifest.json` is valid

### Extension Icon Not Showing
- **Cause**: Missing icon files
- **Solution**: Create the required PNG icon files (see Step 2 above)

### "Cannot read extensions" Error
- **Cause**: Chrome doesn't have permission to read the folder
- **Solution**: Make sure the folder is accessible and not in a protected location

### Extension Loads but Popup is Blank
- **Cause**: Missing popup files or JavaScript errors
- **Solution**: 
  1. Right-click the extension icon
  2. Select "Inspect popup"
  3. Check the console for errors
  4. Ensure all popup files are present

## 🔄 Updating the Extension

To update PalettePilot after making changes:

1. Go to `chrome://extensions/`
2. Find PalettePilot in the list
3. Click the refresh/reload icon (🔄)
4. The updated version will be immediately available

## 🗺️ Alternative Installation Methods

### For Development
If you're planning to modify the extension:

1. Clone or download the source code
2. Make your modifications
3. Follow the standard installation steps
4. Use the reload button for testing changes

### For Distribution
To share the extension with others:

1. Zip the entire `palette-pilot` folder
2. Share the zip file with installation instructions
3. Recipients can extract and follow these same steps

---

🎉 **You're all set!** PalettePilot should now be ready to help you capture beautiful color palettes and font combinations from any website.

For usage instructions, see the main README.md file.