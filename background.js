console.log("Anchor Background Service Worker initialized.");

const GEMINI_API_ENDPOINT = "https://generativelanguage.googleapis.com/v1beta/models/gemini-1.5-flash-latest:generateContent";
const GROQ_API_ENDPOINT = "https://api.groq.com/openai/v1/chat/completions";

/**
 * Utility to log to the active tab's console for debugging.
 */
function logToPage(tabId, message, type = "info") {
    chrome.tabs.sendMessage(tabId, { type: "DEBUG_LOG", message: `[Background] ${message}`, logType: type }).catch(() => { });
}

/**
 * Calls the Google Gemini API.
 */
async function callGemini(prompt, tabId, isJson = true) {
    const storage = await chrome.storage.local.get("geminiKey");
    const apiKey = storage.geminiKey;

    if (!apiKey) {
        console.error("Background: Gemini API key missing!");
        throw new Error("GEMINI_API_KEY_MISSING");
    }

    const payload = {
        contents: [{
            parts: [{ text: prompt }]
        }],
        generationConfig: {
            temperature: 0.7,
            responseMimeType: isJson ? "application/json" : "text/plain"
        }
    };

    const response = await fetch(`${GEMINI_API_ENDPOINT}?key=${apiKey}`, {
        method: "POST",
        headers: {
            "Content-Type": "application/json"
        },
        body: JSON.stringify(payload)
    });

    if (!response.ok) {
        const errorData = await response.json().catch(() => ({}));
        console.error("Gemini API Error Info:", errorData);
        throw new Error(`Gemini API error: ${response.status} - ${errorData.error?.message || 'Unknown'}`);
    }

    const data = await response.json();
    try {
        const content = data.candidates[0].content.parts[0].text;
        return isJson ? JSON.parse(content) : content;
    } catch (e) {
        console.error("Gemini Parse Error:", e, "Raw Content:", data.candidates?.[0]?.content?.parts?.[0]?.text);
        throw new Error("INVALID_AI_RESPONSE");
    }
}

/**
 * Helper to strip markdown block from AI response if it wraps JSON
 */
function cleanJsonResponse(text) {
    const match = text.match(/```(?:json)?\s*([\s\S]*?)\s*```/i);
    if (match) return match[1];
    return text.trim();
}

/**
 * Universal AI Caller - Prefers Gemini for its generous limits.
 */
async function callAI(prompt, tabId, isJson = true) {
    const storage = await chrome.storage.local.get(["geminiKey", "groqKey"]);

    // Default to Gemini if key exists
    if (storage.geminiKey) {
        try {
            return await callGemini(prompt, tabId, isJson);
        } catch (err) {
            console.warn("Gemini failed, trying Groq fallback logic...", err);
            if (!storage.groqKey) throw err;
        }
    }

    // Fallback or Direct Groq usage
    const apiKey = storage.groqKey;
    if (!apiKey) throw new Error("API_KEY_MISSING");

    const response = await fetch(GROQ_API_ENDPOINT, {
        method: "POST",
        headers: {
            "Content-Type": "application/json",
            "Authorization": `Bearer ${apiKey}`
        },
        body: JSON.stringify({
            model: "llama-3.1-8b-instant",
            messages: [{ role: "user", content: prompt }],
            response_format: isJson ? { type: "json_object" } : undefined,
            temperature: 0.7
        })
    });

    if (!response.ok) {
        const errorData = await response.json().catch(() => ({}));
        throw new Error(`Groq API error: ${response.status} - ${errorData.error?.message || 'Unknown'}`);
    }

    const data = await response.json();
    const content = data.choices[0].message.content;
    return isJson ? JSON.parse(cleanJsonResponse(content)) : content;
}

chrome.runtime.onInstalled.addListener(() => {
    chrome.storage.session.clear();
    initializeApiKey();
});

chrome.runtime.onStartup.addListener(initializeApiKey);

function initializeApiKey() {
    // API keys should be set by the user in the extension popup.
    chrome.storage.local.get("groqKey", (data) => {
        if (!data.groqKey) {
            console.log("Background: Groq API key not initialized. Please set it in the popup.");
        }
    });
}

// Fallback: check and set if missing
chrome.storage.local.get("groqKey", (data) => {
    if (!data.groqKey) initializeApiKey();
});

/**
 * Helper: Get existing question texts from a session for uniqueness.
 */
function getExistingQuestionTexts(session) {
    if (!session || !session.questions) return [];
    return session.questions
        .map(q => q.question || (q.questionData && q.questionData.question))
        .filter(Boolean);
}

/**
 * Helper: Save a question to persistent storage (activeSession or generalSession).
 * Always re-reads storage fresh to avoid stale data overwrites.
 */
function saveQuestionToStorage(questionObj) {
    chrome.storage.local.get(["activeSession", "generalSession"], (data) => {
        if (data.activeSession) {
            const session = data.activeSession;
            if (!session.questions) session.questions = [];
            // Don't add duplicate IDs
            if (!session.questions.find(q => q.id === questionObj.id)) {
                session.questions.push(questionObj);
                chrome.storage.local.set({ activeSession: session }, () => {
                    console.log("Background: Question saved to activeSession:", questionObj.id);
                });
            }
        } else {
            const general = data.generalSession || { topic: "General Study", questions: [], startTime: Date.now() };
            if (!general.questions) general.questions = [];
            if (!general.questions.find(q => q.id === questionObj.id)) {
                general.questions.push(questionObj);
                chrome.storage.local.set({ generalSession: general }, () => {
                    console.log("Background: Question saved to generalSession:", questionObj.id);
                });
            }
        }
    });
}

/**
 * Helper: Update a question's answer/evaluation in persistent storage.
 */
function updateQuestionInStorage(questionId, studentAnswer, evaluation) {
    chrome.storage.local.get(["activeSession", "generalSession"], (data) => {
        let updated = false;
        if (data.activeSession) {
            const session = data.activeSession;
            const qIdx = (session.questions || []).findIndex(q => q.id === questionId);
            if (qIdx !== -1) {
                session.questions[qIdx].studentAnswer = studentAnswer;
                session.questions[qIdx].evaluation = evaluation;
                session.questions[qIdx].status = 'answered';
                chrome.storage.local.set({ activeSession: session });
                updated = true;
            }
        }

        if (!updated && data.generalSession) {
            const general = data.generalSession;
            const qIdx = (general.questions || []).findIndex(q => q.id === questionId);
            if (qIdx !== -1) {
                general.questions[qIdx].studentAnswer = studentAnswer;
                general.questions[qIdx].evaluation = evaluation;
                general.questions[qIdx].status = 'answered';
                chrome.storage.local.set({ generalSession: general });
            }
        }
    });
}

chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
    const tabId = sender.tab?.id;

    if (message.type === "START_SESSION") {
        const session = {
            id: `session_${Date.now()}`,
            topic: message.topic,
            startTime: Date.now(),
            questions: [],
            articlesRead: []
        };
        chrome.storage.local.set({ activeSession: session }, () => {
            console.log("Background: Session started:", message.topic);
            sendResponse({ status: "success", session: session });
        });
        return true;
    }

    if (message.type === "END_SESSION") {
        chrome.storage.local.get(["activeSession", "sessionHistory"], async (data) => {
            if (data.activeSession) {
                const session = data.activeSession;
                session.endTime = Date.now();

                // STEP 1: Save session to history IMMEDIATELY (before any API calls)
                // This ensures session data is NEVER lost, even if mindmap generation fails
                const history = data.sessionHistory || [];
                const sessionIndex = history.length; // remember where we put it
                history.push(session);

                try {
                    await chrome.storage.local.set({
                        sessionHistory: history,
                        activeSession: null
                    });
                    console.log("Background: Session saved to history:", session.topic);
                } catch (err) {
                    console.error("Background: CRITICAL - Failed to save session to history:", err);
                    sendResponse({ status: "error", message: "Failed to save session" });
                    return;
                }

                // STEP 2: Send success response immediately so popup doesn't hang
                sendResponse({ status: "success", summary: session });

                // STEP 3: Try to generate mindmap in the background and patch it in
                if ((session.questions && session.questions.length > 0) || (session.articlesRead && session.articlesRead.length > 0)) {
                    try {
                        const questionSummaries = (session.questions || [])
                            .map(q => q.question || (q.questionData && q.questionData.question))
                            .filter(Boolean);
                        const articleTitles = (session.articlesRead || []).map(a => a.title);

                        const mindmapPrompt = `System: You are an expert educator. Create a knowledge graph of this study session. 
                        Session Topic: ${session.topic}
                        Articles Visited: ${JSON.stringify(articleTitles)}
                        Questions Covered: ${JSON.stringify(questionSummaries)}
                        
                        Return ONLY valid JSON in this exact format representing a mindmap:
                        {"nodes": [{"id": "root", "label": "${session.topic}"}, {"id": "url1", "label": "Article Title"}, {"id": "q1", "label": "Key Concept"}], "links": [{"source": "root", "target": "url1"}, {"source": "url1", "target": "q1"}]}

                        Rules:
                        1. Create exactly one root node with id "root" and label as the Session Topic.
                        2. Create a node for EVERY article visited.
                        3. Create a node for EVERY question covered (label should be a 1-3 word short summary of the concept).
                        4. Link articles to the root node.
                        5. Link questions to the articles they were generated from, or to the root node if uncertain.
                        6. Return valid JSON only, no markdown formatting.`;

                        const mindmap = await callAI(mindmapPrompt, null, true);
                        if (mindmap && mindmap.nodes && mindmap.nodes.length > 0) {
                            // Patch mindmap into the already-saved session in history
                            const freshData = await chrome.storage.local.get("sessionHistory");
                            const freshHistory = freshData.sessionHistory || [];
                            if (freshHistory[sessionIndex]) {
                                freshHistory[sessionIndex].mindmap = mindmap;
                                await chrome.storage.local.set({ sessionHistory: freshHistory });
                                console.log("Background: Mindmap patched into session with", mindmap.nodes.length, "nodes");
                            }
                        }
                    } catch (err) {
                        console.error("Background: Mindmap generation failed (session still saved):", err);
                    }
                }
            } else {
                sendResponse({ status: "no_active_session" });
            }
        });
        return true;
    }

    if (message.type === "SET_API_KEY") {
        const update = {};
        if (message.keyType === "gemini") update.geminiKey = message.key;
        else update.groqKey = message.key;

        chrome.storage.local.set(update, () => {
            console.log(`Background: ${message.keyType || 'Groq'} API key stored successfully.`);
            sendResponse({ status: "success" });
        });
        return true;
    }

    if (message.type === "ARTICLE_READY") {
        console.log("Background: [ARTICLE_READY] received. Title:", message.data?.title);

        const title = message.data.title;
        const text = message.data.text;
        const url = message.data.url;

        // OPEN SIDE PANEL IMMEDIATELY
        if (tabId) {
            chrome.sidePanel.setOptions({
                tabId: tabId,
                path: 'question/question.html',
                enabled: true
            });
            chrome.sidePanel.open({ tabId: tabId }).catch(err => console.error(err));
        }

        chrome.storage.session.set({ "generationStatus": "generating" });

        // FRESH read of storage for existing questions (avoid stale data)
        chrome.storage.local.get(["activeSession", "generalSession"], (freshData) => {
            const session = freshData.activeSession || freshData.generalSession;
            const existingQuestions = getExistingQuestionTexts(session);
            const historyContext = existingQuestions.length > 0
                ? `\nYou have ALREADY asked these questions. You MUST generate a COMPLETELY DIFFERENT question:\n- ${existingQuestions.join('\n- ')}`
                : "";

            const prompt = `System: You are a Socratic tutor. Based on the article provided, generate the MOST IMPORTANT Multiple Choice Question (MCQ) that tests deep understanding.${historyContext}
            
            Article: ${title}
            Content: ${text}
            
            Return ONLY JSON:
            {"question": "Your unique question here", "options": ["Option A", "Option B", "Option C", "Option D"], "correctAnswer": 0}
            
            The correctAnswer field must be the index (0-3) of the correct option.`;

            callAI(prompt, tabId)
                .then(result => {
                    const questionObj = {
                        id: `q_${Date.now()}`,
                        question: result.question,
                        options: result.options,
                        correctAnswer: result.correctAnswer,
                        type: 'mcq',
                        sourceUrl: url,
                        sourceTitle: title,
                        timestamp: Date.now(),
                        status: 'pending'
                    };

                    chrome.storage.session.set({
                        "pendingQuestion": questionObj,
                        "generationStatus": "ready",
                        "lastArticleText": text
                    }, () => {
                        chrome.runtime.sendMessage({ type: "QUESTION_READY" }).catch(() => { });
                        // Save to persistent storage with fresh read
                        saveQuestionToStorage(questionObj);
                    });
                })
                .catch(err => {
                    console.error("Background: [ARTICLE_READY] Error:", err);
                    chrome.storage.session.set({ "generationStatus": "error", "lastError": err.message }, () => {
                        chrome.runtime.sendMessage({ type: "QUESTION_READY" }).catch(() => { });
                    });
                });
        });

        sendResponse({ status: "processing" });
        return true;
    }

    if (message.type === "SUBMIT_ANSWER") {
        const { questionData, studentAnswer } = message;

        const evaluationPrompt = `System: You are a Socratic tutor. Compare the student's selected option to the correct answer and provide feedback.
        Question: ${questionData.question}
        Options: ${JSON.stringify(questionData.options)}
        Correct Answer Index: ${questionData.correctAnswer} (Correct Option: ${questionData.options[questionData.correctAnswer]})
        Student Selected Index: ${studentAnswer} (Student Selection: ${questionData.options[studentAnswer]})
        
        Return JSON: {"feedback": "Brief feedback explaining why the answer is correct or why the student's choice was wrong.", "score": "strong | missed"}`;

        callAI(evaluationPrompt, tabId)
            .then(evaluation => {
                // Update persistent storage with fresh read
                updateQuestionInStorage(questionData.id, studentAnswer, evaluation);
                sendResponse(evaluation);
            })
            .catch(err => {
                sendResponse({ error: err.message });
            });
        return true;
    }

    if (message.type === "ARTICLE_READ") {
        chrome.storage.local.get("activeSession", (data) => {
            if (data.activeSession) {
                const session = data.activeSession;
                if (!session.articlesRead) session.articlesRead = [];
                if (!session.articlesRead.find(a => a.url === message.data.url)) {
                    session.articlesRead.push(message.data);
                    chrome.storage.local.set({ activeSession: session }, () => {
                        console.log("Background: Article tracked:", message.data.title);
                    });
                }
            }
        });
        sendResponse({ status: "ok" });
        return false;
    }

    if (message.type === "GENERATE_MORE") {
        chrome.storage.session.get("lastArticleText", (sData) => {
            const { sourceTitle, sourceUrl } = message.articleData;
            const text = sData.lastArticleText;

            chrome.storage.session.set({ "generationStatus": "generating" });
            chrome.runtime.sendMessage({ type: "QUESTION_GENERATING" }).catch(() => { });

            // FRESH read for existing questions
            chrome.storage.local.get(["activeSession", "generalSession"], (lData) => {
                const session = lData.activeSession || lData.generalSession;
                const existingQuestions = getExistingQuestionTexts(session);
                const historyContext = existingQuestions.length > 0
                    ? `\nYou have ALREADY asked these questions. You MUST generate a COMPLETELY DIFFERENT question:\n- ${existingQuestions.join('\n- ')}`
                    : "";

                const prompt = `System: You are a Socratic tutor. 
                Generate a DIFFERENT important Multiple Choice Question (MCQ) from the ones already asked.${historyContext}
                Article: ${sourceTitle}
                Content: ${text || "(Use title and context to generate another relevant deep MCQ)"}
                
                Return ONLY JSON: {"question": "Your unique question here", "options": ["Option A", "Option B", "Option C", "Option D"], "correctAnswer": 0}
                
                The correctAnswer field must be the index (0-3) of the correct option.`;

                callAI(prompt, null).then(result => {
                    const questionObj = {
                        id: `q_${Date.now()}`,
                        question: result.question,
                        options: result.options,
                        correctAnswer: result.correctAnswer,
                        type: 'mcq',
                        sourceUrl: sourceUrl,
                        sourceTitle: sourceTitle,
                        timestamp: Date.now(),
                        status: 'pending'
                    };

                    chrome.storage.session.set({
                        "pendingQuestion": questionObj,
                        "generationStatus": "ready"
                    }, () => {
                        chrome.runtime.sendMessage({ type: "QUESTION_READY" }).catch(() => { });
                        saveQuestionToStorage(questionObj);
                    });
                }).catch(err => {
                    console.error("Background: [GENERATE_MORE] Error:", err);
                    chrome.storage.session.set({ "generationStatus": "error", "lastError": err.message }, () => {
                        chrome.runtime.sendMessage({ type: "QUESTION_READY" }).catch(() => { });
                    });
                });
            });
        });
        return true;
    }

    if (message.type === "GET_TAB_STATS") {
        chrome.tabs.query({ currentWindow: true }, (tabs) => {
            sendResponse({ count: tabs.length });
        });
        return true;
    }

    return true;
});
