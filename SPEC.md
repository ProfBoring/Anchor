# Anchor — Chrome Extension

## Tagline
"Know what you actually know."

## Core Thesis
Passive, scattered reading is the enemy of learning. 
Most students don't realize they're doing it. Anchor shows 
them what they're actually doing and helps them do better.

## Two Pillars
1. Focus — are you actually reading?
2. Retention — are you actually learning?

## Tech Stack
- Chrome Extension Manifest V3
- Vanilla JS only — no React, no TypeScript
- Gemini Flash API (free tier)
- Readability.js for article extraction
- chrome.storage.local for persistence
- chrome.storage.session for active session data
- No backend, no database, no external hosting

## File Structure
anchor-extension/
├── manifest.json
├── background.js
├── content.js
├── readability.js
├── sidebar/
│   ├── sidebar.html
│   ├── sidebar.js
│   └── sidebar.css
├── question/
│   ├── question.html
│   ├── question.js
│   └── question.css
├── summary/
│   ├── summary.html
│   ├── summary.js
│   └── summary.css
└── popup/
    ├── popup.html
    ├── popup.js
    └── popup.css

## Core Features (priority order)
1. Article scraping via Readability.js
2. Question generation via Gemini Flash
3. Question popup with confidence tap
4. AI feedback on student answer
5. Tab switch intervention overlay
6. Rabbit hole detector
7. Live focus score badge
8. Topic-based persistent storage
9. Session summary with timeline
10. Review mode for exam prep
11. Anki deck export

## Trigger Logic — when to fire a question
Fire when ALL of these are true simultaneously:
- Time on page > 60 seconds
- Scroll depth > 70%
- Article word count > 300 words
- Student is leaving (visibilitychange event fires)
Pre-generate the question speculatively once conditions 
1, 2, and 3 are met — so it appears instantly when they leave.

## Tab Switch Intervention Logic
Fire intervention overlay when:
- visibilitychange fires AND
- readingConditionsMet is FALSE
Show: article title, scroll depth %, three buttons:
"Found what I needed" / "Got distracted" / "Article isn't useful"
"Got distracted" logs TAB_SWITCH_DISTRACTION to background

## Rabbit Hole Logic
Track tab switches in a 5 minute sliding window.
If switches > 4 AND completed articles in window < 1:
Fire RABBIT_HOLE_ALERT with list of unfinished articles.

## Focus Score Logic
Starts at 100 on session start.
-3 for every TAB_SWITCH_DISTRACTION
-5 for every RABBIT_HOLE_ALERT triggered
+5 for every article with answered question
Floor: 0. Ceiling: 100.
Badge color: green (#22c55e) 80+, orange (#f97316) 50-79, 
red (#ef4444) below 50.

## Data Structure
{
  "topics": {
    "French Revolution": {
      "created": "timestamp",
      "totalSessions": 3,
      "weakSpots": ["economic causes", "voting inequality"],
      "questions": [
        {
          "id": "q_001",
          "date": "timestamp",
          "sessionId": "session_001",
          "sourceUrl": "https://...",
          "sourceTitle": "...",
          "articleWordCount": 1200,
          "question": "...",
          "idealAnswer": "...",
          "studentAnswer": "...",
          "aiFeedback": "...",
          "confidence": "know_it | unsure | guessing",
          "score": "strong | partial | missed"
        }
      ]
    }
  },
  "sessions": {
    "session_001": {
      "topic": "French Revolution",
      "startTime": "timestamp",
      "endTime": "timestamp",
      "focusScore": 82,
      "retentionScore": 71,
      "events": [
        {
          "type": "article_started | article_completed | 
                   tab_switch | rabbit_hole | idle",
          "timestamp": "timestamp",
          "data": {}
        }
      ],
      "articlesRead": [],
      "articlesAbandoned": []
    }
  }
}

## Gemini Prompts

### Question Generation
System: You are a Socratic tutor helping a student retain 
what they just read. Be precise and direct.

User: 
Study topic: {topic}
Article title: {title}
Article content: {article_text}

Generate ONE open-ended question testing the single most 
important concept in this article relative to the study topic.
Rules:
- Cannot be answered with yes/no
- Requires the student to explain something in their own words
- Specific to this article, not generic
- Appropriate for the study topic context

Also provide an ideal answer in 2-3 sentences.
Return ONLY valid JSON, no markdown:
{"question": "...", "idealAnswer": "..."}

### Answer Evaluation
System: You are a direct, encouraging tutor giving 
precise feedback.

User:
Question asked: {question}
Ideal answer: {idealAnswer}
Student answered: {studentAnswer}

In 2-3 sentences tell the student:
1. Specifically what they got right
2. What key idea they missed (if anything)
3. Why that idea matters

Then score their answer.
Return ONLY valid JSON, no markdown:
{"feedback": "...", "score": "strong | partial | missed"}

### Session Summary
System: You are analyzing a student's study session.

User:
Topic: {topic}
Questions and answers this session:
{allQAPairs}

Return ONLY valid JSON, no markdown:
{
  "strong": ["thing understood 1", "thing understood 2", 
             "thing understood 3"],
  "weak": ["weak spot 1", "weak spot 2"],
  "nextSearch": "one specific search query to close 
                 the biggest gap"
}

## Antigravity Custom Instructions
Always read SPEC.md before starting any task.
Always use Vanilla JS — no React, no TypeScript, no jQuery.
Always use Chrome Manifest V3 patterns.
Never use localStorage — always use chrome.storage.local 
or chrome.storage.session.
Never use innerHTML with unsanitized data.
After completing each task, verify by loading the extension 
unpacked in Chrome and testing the specific feature.
Keep CSS minimal and clean — dark theme, primary color #6366f1 
(indigo), background #0f0f0f, card background #1a1a1a.
```

---

**Set Antigravity custom instructions**

Go to Settings in Antigravity and paste this in the custom instructions field:
```
Always read SPEC.md in the workspace before starting any task.
Use Vanilla JS only. No React. No TypeScript.
Use Chrome Manifest V3.
Never use localStorage — use chrome.storage.local or chrome.storage.session.
After each task load the extension unpacked in Chrome and verify it works.
```

This means every agent you spin up already knows the rules without you repeating them.

---

**Set Agent Manager to Plan Mode**

In Agent Manager settings, set default to Plan Mode. This means every agent shows you its plan before writing a single line of code. You approve, then it builds. Never gets ahead of you.

---

**Now run Mission 1**

Open Agent Manager, create a new task, paste this exactly:
```
Read SPEC.md first.

Mission: Set up the complete Chrome Extension Manifest V3 
scaffold for Anchor.

Create all files and folders exactly as defined in SPEC.md 
file structure. manifest.json needs permissions for: tabs, 
storage, activeTab, scripting, sidePanel. Register background.js 
as a service worker. Register content.js as a content script 
on all URLs. Each file should have a comment at the top 
explaining its role. Files can be empty placeholders.

The extension should load in Chrome without any errors.
Verify this by attempting to load it unpacked.