console.log("Anchor Content Script initialized.");

let articleData = null;
let wordCount = 0;
let timeOnPage = 0;
let scrollDepth = 0;
let lastLoggedScrollIncrement = 0;
let readingConditionsMet = false;
let articleReadySent = false;
let activeSessionTopic = null;

// Check for active session on load
chrome.storage.local.get("activeSession", (data) => {
    if (data.activeSession) {
        activeSessionTopic = data.activeSession.topic;
        showFocusSign(activeSessionTopic);
    }
});

function showFocusSign(topic) {
    const sign = document.createElement('div');
    sign.id = 'anchor-focus-sign';
    sign.textContent = `Study Session: ${topic} - Focus & Read`;
    sign.style = `
        position: fixed;
        top: 20px;
        right: 20px;
        background: rgba(26, 26, 26, 0.7);
        backdrop-filter: blur(8px);
        color: white;
        padding: 10px 20px;
        border-radius: 50px;
        border: 1px solid rgba(99, 102, 241, 0.3);
        z-index: 10000;
        font-family: sans-serif;
        font-size: 13px;
        pointer-events: none;
        transition: all 0.5s ease;
        animation: slideIn 0.5s ease-out;
    `;

    // Keyframe for slideIn
    const styleSheet = document.createElement("style");
    styleSheet.innerText = `
        @keyframes slideIn { from { transform: translateX(100%); opacity: 0; } to { transform: translateX(0); opacity: 1; } }
    `;
    document.head.appendChild(styleSheet);
    document.body.appendChild(sign);
}

// Attempt to extract article data using Readability
function extractArticle() {
    try {
        const documentClone = document.cloneNode(true);
        const reader = new Readability(documentClone);
        const article = reader.parse();

        if (article) {
            wordCount = article.textContent.split(/\s+/).filter(word => word.length > 0).length;

            if (wordCount >= 300) {
                // Aggressive cleaning to fix 413 "Payload Too Large"
                const cleanText = article.textContent.replace(/\s+/g, ' ').trim();
                const truncatedText = cleanText.split(' ').slice(0, 1000).join(" ");

                articleData = {
                    title: article.title,
                    url: window.location.href,
                    text: truncatedText,
                    wordCount: wordCount
                };
                console.log("Article extracted:", article.title, "Total words:", wordCount, "Truncated to 1000 words for API safety.");
            } else {
                console.log("Article too short (", wordCount, "words). Skipping.");
            }
        } else {
            console.log("Readability could not parse the page.");
        }
    } catch (error) {
        console.error("Error extracting article:", error);
    }
}

// Track scroll depth
function updateScrollDepth() {
    const windowHeight = window.innerHeight;
    const documentHeight = document.documentElement.scrollHeight;
    const scrollTop = window.scrollY || document.documentElement.scrollTop;
    const scrollableDistance = documentHeight - windowHeight;

    if (scrollableDistance > 0) {
        const currentDepth = Math.round((scrollTop / scrollableDistance) * 100);
        scrollDepth = Math.max(scrollDepth, currentDepth);

        // Log every 10% increment
        const currentIncrement = Math.floor(scrollDepth / 10) * 10;
        if (currentIncrement > lastLoggedScrollIncrement) {
            console.log(`Scroll depth: ${currentIncrement}%`);
            lastLoggedScrollIncrement = currentIncrement;
        }
    }
    checkConditions();
}

// Track time on page
const timer = setInterval(() => {
    timeOnPage++;
    checkConditions();
}, 1000);

// Check if both conditions are met
function checkConditions() {
    if (!articleData) return;

    const timeOk = timeOnPage > 30;
    const scrollOk = scrollDepth > 70;

    if (timeOnPage % 10 === 0 && !readingConditionsMet) {
        console.log(`Anchor Progress: Time ${timeOnPage}/30s, Scroll ${scrollDepth}/70%, Article: ${articleData ? 'Ready' : 'Not Found'}`);
    }

    if (timeOk && scrollOk) {
        if (!readingConditionsMet) {
            readingConditionsMet = true;
            console.log("Anchor: Reading conditions met!");

            // Notify background that article is fully read for tracking
            chrome.runtime.sendMessage({
                type: "ARTICLE_READ",
                data: {
                    title: articleData.title,
                    url: articleData.url,
                    wordCount: articleData.wordCount,
                    timestamp: Date.now()
                }
            });

            updateFocusSignToReminder();
        }
    }
}

function updateFocusSignToReminder() {
    const sign = document.getElementById('anchor-focus-sign');
    if (sign) {
        sign.textContent = "Take a moment to Anchor your knowledge";
        sign.style.background = "rgba(99, 102, 241, 0.9)";
        sign.style.pointerEvents = "auto";
        sign.style.cursor = "pointer";
        sign.style.border = "1px solid white";
        sign.onclick = () => {
            showQuestionTypeSelector();
            // Don't remove the sign, just update it if we want multiple questions
            // sign.remove(); 
        };
    }
}

function showQuestionTypeSelector() {
    // Prevent multiple overlays
    if (document.getElementById('anchor-choice-overlay')) return;

    const overlay = document.createElement('div');
    overlay.id = 'anchor-choice-overlay';
    overlay.style = `
        position: fixed;
        top: 50%;
        left: 50%;
        transform: translate(-50%, -50%);
        background: rgba(15, 15, 15, 0.95);
        backdrop-filter: blur(10px);
        color: white;
        padding: 30px;
        border-radius: 20px;
        border: 1px solid #6366f1;
        z-index: 10001;
        box-shadow: 0 20px 50px rgba(0,0,0,0.8);
        font-family: sans-serif;
        display: flex;
        flex-direction: column;
        align-items: center;
        gap: 20px;
        animation: fadeIn 0.3s ease-out;
    `;

    overlay.innerHTML = `
        <div style="font-weight: bold; font-size: 20px;">Deep Review Available</div>
        <div style="font-size: 15px; color: #9ca3af; text-align: center;">Ready to answer the most important questions from this article?</div>
        <div style="display: flex; gap: 15px;">
            <button id="cta-start" style="background: #6366f1; border: none; color: white; padding: 12px 24px; border-radius: 30px; cursor: pointer; font-weight: bold;">Let's Answer</button>
            <button id="cta-later" style="background: transparent; border: 1px solid #374151; color: #9ca3af; padding: 12px 24px; border-radius: 30px; cursor: pointer;">Maybe Later</button>
        </div>
    `;

    document.body.appendChild(overlay);

    document.getElementById('cta-start').onclick = () => {
        sendArticleReady('long');
        overlay.remove();
    };

    document.getElementById('cta-later').onclick = () => {
        overlay.remove();
    };
}

// Send ARTICLE_READY to background
function sendArticleReady(type) {
    // Removed strict articleReadySent check to allow multiple questions if requested
    chrome.runtime.sendMessage({
        type: "ARTICLE_READY",
        questionType: type,
        data: articleData
    }, (response) => {
        if (chrome.runtime.lastError) {
            console.error("Error sending ARTICLE_READY:", chrome.runtime.lastError);
        } else {
            console.log("Sent ARTICLE_READY to background.");
            articleReadySent = true;
        }
    });
}

// Listen for visibilitychange
document.addEventListener('visibilitychange', () => {
    if (document.hidden && readingConditionsMet && !articleReadySent) {
        // Just trigger background processing if they leave
        sendArticleReady('long');
    } else if (!document.hidden && articleReadySent) {
        // They came back, reassure them
        showToast("Welcome back! Your Anchor questions are ready in the side panel or your Homepage.");
    }
});

function showToast(msg) {
    const toast = document.createElement('div');
    toast.style = `
        position: fixed;
        bottom: 80px;
        left: 50%;
        transform: translateX(-50%);
        background: #6366f1;
        color: white;
        padding: 12px 25px;
        border-radius: 30px;
        z-index: 10002;
        font-weight: bold;
        box-shadow: 0 10px 20px rgba(0,0,0,0.3);
        animation: fadeIn 0.3s ease-out;
    `;
    toast.textContent = msg;
    document.body.appendChild(toast);
    setTimeout(() => toast.remove(), 4000);
}

// Exit protection
window.addEventListener('beforeunload', (e) => {
    // If we are in a session and on an article, and haven't finished the questions
    if (activeSessionTopic && articleData && !articleReadySent) {
        const msg = "Are you sure you want to leave? You haven't captured the most important questions from this topic yet!";
        e.preventDefault();
        e.returnValue = msg;
        return msg;
    }
});

// Rabbit hole detection
let rabbitHoleWarningShown = false;
setInterval(() => {
    if (rabbitHoleWarningShown || !activeSessionTopic) return;

    // Check background for actual tab count
    chrome.runtime.sendMessage({ type: "GET_TAB_STATS" }, (response) => {
        if (response && response.count > 3 && scrollDepth < 15 && timeOnPage > 120) {
            showRabbitHoleWarning();
            rabbitHoleWarningShown = true;
        }
    });
}, 20000);

function showRabbitHoleWarning() {
    const toast = document.createElement('div');
    toast.style = `
        position: fixed;
        top: 80px;
        left: 50%;
        transform: translateX(-50%);
        background: #f59e0b;
        color: black;
        padding: 15px 25px;
        border-radius: 10px;
        z-index: 10002;
        font-weight: bold;
        box-shadow: 0 10px 20px rgba(0,0,0,0.3);
    `;
    toast.textContent = "Are you sure this page is important? Avoid the rabbit hole!";
    document.body.appendChild(toast);
    setTimeout(() => toast.remove(), 5000);
}
// Listen for messages from background
chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
    if (message.type === "DEBUG_LOG") {
        const styles = {
            info: "color: #6366f1; font-weight: bold;",
            warn: "color: #f97316; font-weight: bold;",
            error: "color: #ef4444; font-weight: bold;"
        };
        console.log(`%c${message.message}`, styles[message.logType] || styles.info);
    }
});

// Initialize
function init() {
    extractArticle();
    window.addEventListener('scroll', updateScrollDepth);
}

if (document.readyState === 'complete' || document.readyState === 'interactive') {
    init();
} else {
    window.addEventListener('load', init);
}
