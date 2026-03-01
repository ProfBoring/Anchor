# Anchor

Know what you actually know. A Socratic tutor for the web.

## Overview

Anchor is a Chrome extension designed to transform passive reading into active learning. By monitoring your reading progress and asking deep, Socratic questions when you finish an article or switch tabs, it helps you verify your understanding and identifies knowledge gaps.

## Features

- Article Scraping: Automatically extracts clean article text using Readability.js.
- Socratic Questioning: Generates thought-provoking MCQs and open-ended questions using Gemini Flash.
- Knowledge Tracking: Persists your learning progress and provides session summaries.
- Focus Intervention: Intervenes when you switch tabs without finishing an article to keep you focused.
- Knowledge Graph: Visualizes your study sessions as a mindmap.

## Tech Stack

- Chrome Extension Manifest V3
- Vanilla JavaScript
- Google Gemini Flash API
- Readability.js
- chrome.storage API

## Installation

1. Clone this repository.
2. Open Chrome and navigate to `chrome://extensions/`.
3. Enable "Developer mode" in the top right corner.
4. Click "Load unpacked" and select the root directory of this project.
5. Set your Gemini or Groq API key in the extension popup to start using AI features.
