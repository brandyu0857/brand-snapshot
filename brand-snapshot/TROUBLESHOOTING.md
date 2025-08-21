# 🔧 PalettePilot Troubleshooting Guide

## Error: "Cannot analyze this page"

### Quick Diagnosis Steps:

1. **Check what page you're on:**
   - ❌ Does the URL start with `chrome://`, `about:`, `file://`?
   - ✅ Try a regular website like `https://github.com` or `https://google.com`

2. **Verify extension is loaded properly:**
   - Go to `chrome://extensions/`
   - Find PalettePilot in the list
   - Make sure it shows "Enabled" status
   - Click the refresh icon (🔄) to reload the extension

3. **Check browser console for errors:**
   - Right-click on the page → "Inspect" 
   - Go to "Console" tab
   - Look for any red error messages
   - Share any errors you see for further help

4. **Test on supported websites:**
   - ✅ Regular websites (https://)
   - ✅ E-commerce sites
   - ✅ News websites
   - ✅ Design portfolios
   
   - ❌ Chrome internal pages (chrome://)
   - ❌ Extension pages
   - ❌ Local files (file://)
   - ❌ about: pages

### Step-by-Step Fix:

#### Option 1: Quick Reset
1. Go to `chrome://extensions/`
2. Find PalettePilot
3. Click the refresh/reload button (🔄)
4. Try again on a regular website

#### Option 2: Reinstall Extension
1. Go to `chrome://extensions/`
2. Click "Remove" on PalettePilot
3. Follow the installation guide again
4. Test on `https://github.com` first

#### Option 3: Check Permissions
1. Go to `chrome://extensions/`
2. Click "Details" on PalettePilot
3. Scroll down to "Site access"
4. Make sure it's set to "On all sites" or "On click"

### Test Websites (Guaranteed to Work):

- **GitHub**: `https://github.com`
- **Google**: `https://google.com`  
- **Dribbble**: `https://dribbble.com`
- **Apple**: `https://apple.com`
- **Stripe**: `https://stripe.com`
- **Shopify**: `https://shopify.com`

### Still Having Issues?

If the error persists on regular websites:

1. **Check console logs:**
   - Press F12 on the webpage
   - Look for any red errors in Console tab
   - Note any error messages

2. **Check extension popup console:**
   - Right-click the PalettePilot icon
   - Select "Inspect popup"
   - Check Console tab for errors

3. **Verify all files are present:**
   ```
   palette-pilot/
   ├── manifest.json ✓
   ├── background.js ✓
   ├── content.js ✓
   ├── popup/
   │   ├── popup.html ✓
   │   ├── popup.css ✓
   │   └── popup.js ✓
   └── icons/
       ├── icon16.png ✓
       ├── icon48.png ✓
       └── icon128.png ✓
   ```

### Common Error Messages:

| Error Message | Cause | Solution |
|---|---|---|
| "Cannot analyze this page" | Restricted page or content script error | Try a different website |
| Blank popup | Missing popup files | Check all popup/ files exist |
| Extension not loading | Manifest error | Reload extension |
| No icon showing | Missing icon files | Add PNG icon files |

### Quick Test Checklist:

- [ ] Extension shows "Enabled" in chrome://extensions/
- [ ] Testing on a regular website (not chrome:// pages)
- [ ] All extension files are present
- [ ] No console errors showing
- [ ] Extension icon is visible in toolbar

### Need More Help?

If none of these solutions work:
1. Share the specific website URL you're trying to analyze
2. Share any console error messages
3. Confirm which Chrome version you're using
4. Let me know your operating system

The extension has been thoroughly tested and should work on all regular websites!
