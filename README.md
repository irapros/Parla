# Parla — Offline Italian Travel Phrase Translator

A Progressive Web App (PWA) with 100 essential Italian travel phrases, live speech translation, and pronunciation training. Works fully offline on your iPhone.

## Quick Start — Host & Install

### Option A: GitHub Pages (Free)

1. Create a new GitHub repository
2. Push all files to the `main` branch
3. Go to **Settings > Pages** and set Source to `main` branch, root folder
4. Your app will be live at `https://yourusername.github.io/parla/`

### Option B: Netlify Drop (Instant)

1. Go to [app.netlify.com/drop](https://app.netlify.com/drop)
2. Drag the entire Parla folder onto the page
3. Your app is instantly live at the generated URL

## Install on iPhone

1. Open the hosted URL in **Safari** (must be Safari, not Chrome)
2. Tap the **Share** button (square with arrow)
3. Scroll down and tap **Add to Home Screen**
4. Tap **Add** — Parla now appears as an app icon on your home screen
5. Open Parla from your home screen for the full-screen app experience

## First-Time Setup

1. Choose your voice preference (Male/Female)
2. Tap **Download Italian Language Pack** and wait for it to complete
3. Tap **Get Started**

## Features

### Phrasebook (Tab 1)
- 100 phrases across 9 categories
- Search by English keyword
- Tap play button to hear Italian audio
- Star phrases to save as favorites
- Long-press any card for full-screen "Show to Speaker" mode

### Live Translate (Tab 2)
- Tap the microphone and speak in English
- App translates to Italian and plays audio
- Works with LibreTranslate API when online
- Falls back to phrasebook matching when offline

### Training (Tab 3)
- Practice Italian pronunciation
- App shows English prompt, you reveal the Italian
- Record yourself speaking and get instant feedback
- Filter by category, enable shuffle mode

### Favorites (Tab 4)
- All your starred phrases in one place
- Swipe left to remove

### Settings (Tab 5)
- Switch voice preference
- Adjust text size (Normal / Large / Extra Large)
- Control audio volume
- Re-run setup or redownload language pack

### Panic Buttons
Always visible at the bottom of every screen:
- **"Non capisco"** — plays "I don't understand" in Italian
- **"Può scrivere?"** — plays "Can you write it down?" in Italian

## Offline Support

After first visit, the app caches all assets via Service Worker. The phrasebook, training, and favorites work fully offline. Live Translate requires an internet connection for free-form translation but will match against the phrasebook offline.

## Technical Details

- Vanilla HTML/CSS/JS — no frameworks
- Web Speech API for TTS and speech recognition
- IndexedDB for favorites and preferences
- Service Worker for offline caching
- Designed for iPhone Safari (iOS 15+)

## Version

1.0.0
