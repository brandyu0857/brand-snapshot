// PalettePilot Extension Validation Script
// Run this in Node.js to validate the extension package

const fs = require('fs');
const path = require('path');

class ExtensionValidator {
  constructor() {
    this.errors = [];
    this.warnings = [];
    this.success = [];
  }

  validate() {
    console.log('🔍 Validating PalettePilot Extension Package...');
    console.log('=' .repeat(50));
    
    this.checkRequiredFiles();
    this.validateManifest();
    this.checkPopupFiles();
    this.checkScripts();
    this.checkIcons();
    
    this.printResults();
  }

  checkRequiredFiles() {
    const requiredFiles = [
      'manifest.json',
      'background.js',
      'content.js',
      'popup/popup.html',
      'popup/popup.css',
      'popup/popup.js'
    ];

    requiredFiles.forEach(file => {
      if (fs.existsSync(file)) {
        this.success.push(`✓ Found ${file}`);
      } else {
        this.errors.push(`✗ Missing required file: ${file}`);
      }
    });
  }

  validateManifest() {
    try {
      const manifestPath = 'manifest.json';
      if (!fs.existsSync(manifestPath)) {
        this.errors.push('✗ manifest.json not found');
        return;
      }

      const manifest = JSON.parse(fs.readFileSync(manifestPath, 'utf8'));
      
      // Check required fields
      const requiredFields = ['manifest_version', 'name', 'version', 'permissions', 'action', 'background'];
      requiredFields.forEach(field => {
        if (manifest[field]) {
          this.success.push(`✓ manifest.json has ${field}`);
        } else {
          this.errors.push(`✗ manifest.json missing ${field}`);
        }
      });

      // Check manifest version
      if (manifest.manifest_version === 3) {
        this.success.push('✓ Using Manifest V3');
      } else {
        this.warnings.push('⚠ Not using Manifest V3');
      }

      // Check permissions
      if (manifest.permissions && manifest.permissions.includes('activeTab')) {
        this.success.push('✓ Has activeTab permission');
      } else {
        this.warnings.push('⚠ Missing activeTab permission');
      }

      if (manifest.permissions && manifest.permissions.includes('scripting')) {
        this.success.push('✓ Has scripting permission');
      } else {
        this.warnings.push('⚠ Missing scripting permission');
      }

    } catch (error) {
      this.errors.push(`✗ Error reading manifest.json: ${error.message}`);
    }
  }

  checkPopupFiles() {
    const popupDir = 'popup';
    if (!fs.existsSync(popupDir)) {
      this.errors.push('✗ popup directory not found');
      return;
    }

    // Check popup.html structure
    try {
      const htmlContent = fs.readFileSync('popup/popup.html', 'utf8');
      if (htmlContent.includes('popup.css')) {
        this.success.push('✓ popup.html links to popup.css');
      } else {
        this.warnings.push('⚠ popup.html may not link to popup.css');
      }

      if (htmlContent.includes('popup.js')) {
        this.success.push('✓ popup.html links to popup.js');
      } else {
        this.warnings.push('⚠ popup.html may not link to popup.js');
      }
    } catch (error) {
      this.errors.push(`✗ Error reading popup.html: ${error.message}`);
    }
  }

  checkScripts() {
    // Check if scripts have basic required functions
    try {
      const backgroundContent = fs.readFileSync('background.js', 'utf8');
      if (backgroundContent.includes('chrome.runtime.onMessage')) {
        this.success.push('✓ background.js has message listener');
      } else {
        this.warnings.push('⚠ background.js may be missing message listener');
      }

      const contentContent = fs.readFileSync('content.js', 'utf8');
      if (contentContent.includes('extractColors') || contentContent.includes('extractFonts')) {
        this.success.push('✓ content.js has extraction functions');
      } else {
        this.warnings.push('⚠ content.js may be missing extraction functions');
      }

      const popupContent = fs.readFileSync('popup/popup.js', 'utf8');
      if (popupContent.includes('chrome.runtime.sendMessage')) {
        this.success.push('✓ popup.js can communicate with background');
      } else {
        this.warnings.push('⚠ popup.js may not communicate with background');
      }

    } catch (error) {
      this.errors.push(`✗ Error reading script files: ${error.message}`);
    }
  }

  checkIcons() {
    const iconSizes = [16, 48, 128];
    const iconsDir = 'icons';
    
    if (!fs.existsSync(iconsDir)) {
      this.warnings.push('⚠ icons directory not found');
      this.warnings.push('  → Create icons using create-icons.html');
      return;
    }

    iconSizes.forEach(size => {
      const iconPath = `icons/icon${size}.png`;
      if (fs.existsSync(iconPath)) {
        this.success.push(`✓ Found icon${size}.png`);
      } else {
        this.warnings.push(`⚠ Missing icon${size}.png`);
      }
    });

    // Check if SVG source exists
    if (fs.existsSync('icons/icon.svg')) {
      this.success.push('✓ Found icon.svg source file');
    }
  }

  printResults() {
    console.log('\n📄 Validation Results:');
    console.log('=' .repeat(50));
    
    if (this.success.length > 0) {
      console.log('\n😎 Success:');
      this.success.forEach(msg => console.log(`  ${msg}`));
    }

    if (this.warnings.length > 0) {
      console.log('\n😐 Warnings:');
      this.warnings.forEach(msg => console.log(`  ${msg}`));
    }

    if (this.errors.length > 0) {
      console.log('\n😱 Errors:');
      this.errors.forEach(msg => console.log(`  ${msg}`));
    }

    console.log('\n' + '=' .repeat(50));
    
    if (this.errors.length === 0) {
      console.log('🎉 Extension package looks good!');
      console.log('\n🚀 Next steps:');
      console.log('  1. Generate icons using create-icons.html (if needed)');
      console.log('  2. Go to chrome://extensions/');
      console.log('  3. Enable Developer mode');
      console.log('  4. Click "Load unpacked" and select this folder');
      console.log('  5. Test on the test-extension.html page');
    } else {
      console.log('⚠ Please fix the errors above before installing');
    }
  }
}

// Run validation if this script is executed directly
if (require.main === module) {
  const validator = new ExtensionValidator();
  validator.validate();
}

module.exports = ExtensionValidator;