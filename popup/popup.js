/**
 * popup.js
 * Role: Browser action popup logic for session management and Groq API key configuration.
 */

document.addEventListener('DOMContentLoaded', () => {
    const apiSetupBlock = document.getElementById('api-setup');
    const sessionStartBlock = document.getElementById('session-start');
    const sessionActiveBlock = document.getElementById('session-active');

    const geminiKeyInput = document.getElementById('geminiKey');
    const saveGeminiButton = document.getElementById('saveGeminiButton');
    const groqKeyInput = document.getElementById('groqKey');
    const saveGroqButton = document.getElementById('saveGroqButton');

    const sessionTopicInput = document.getElementById('sessionTopic');
    const startSessionButton = document.getElementById('startSessionButton');
    const viewHistoryButton = document.getElementById('viewHistoryButton');

    const activeTopicName = document.getElementById('active-topic-name');
    const endSessionButton = document.getElementById('endSessionButton');
    const viewHomeButton = document.getElementById('viewHomeButton');

    const status = document.getElementById('status');

    function updateView() {
        chrome.storage.local.get(['geminiKey', 'groqKey', 'activeSession'], (result) => {
            // Reset visibility
            [apiSetupBlock, sessionStartBlock, sessionActiveBlock].forEach(el => el.classList.add('hidden'));

            if (!result.geminiKey && !result.groqKey) {
                apiSetupBlock.classList.remove('hidden');
            } else if (!result.activeSession) {
                sessionStartBlock.classList.remove('hidden');
            } else {
                sessionActiveBlock.classList.remove('hidden');
                activeTopicName.textContent = result.activeSession.topic;
            }
        });
    }

    // Save Gemini Key
    saveGeminiButton.addEventListener('click', () => {
        const key = geminiKeyInput.value.trim();
        if (key) {
            chrome.runtime.sendMessage({ type: "SET_API_KEY", key: key, keyType: "gemini" }, (response) => {
                if (response.status === 'success') {
                    showStatus('Gemini Key saved!', 'success');
                    updateView();
                }
            });
        } else {
            showStatus('Please enter a Gemini key.', 'error');
        }
    });

    // Save Groq Key
    saveGroqButton.addEventListener('click', () => {
        const key = groqKeyInput.value.trim();
        if (key.startsWith('gsk_')) {
            chrome.runtime.sendMessage({ type: "SET_API_KEY", key: key, keyType: "groq" }, (response) => {
                if (response.status === 'success') {
                    showStatus('Groq Key saved!', 'success');
                    updateView();
                }
            });
        } else {
            showStatus('Invalid Groq key.', 'error');
        }
    });

    // Start Session
    startSessionButton.addEventListener('click', () => {
        const topic = sessionTopicInput.value.trim();
        if (topic) {
            chrome.runtime.sendMessage({ type: "START_SESSION", topic }, (response) => {
                if (response.status === 'success') {
                    updateView();
                }
            });
        } else {
            showStatus('Please enter a topic.', 'error');
        }
    });

    // End Session
    endSessionButton.addEventListener('click', () => {
        chrome.runtime.sendMessage({ type: "END_SESSION" }, (response) => {
            if (response.status === 'success') {
                showStatus('Session ended & stored.', 'success');
                updateView();
            }
        });
    });

    // View Homepage / History
    const goHome = () => { chrome.tabs.create({ url: 'home.html' }); };
    viewHomeButton.addEventListener('click', goHome);
    viewHistoryButton.addEventListener('click', goHome);

    function showStatus(message, type) {
        status.textContent = message;
        status.style.color = type === 'success' ? '#22c55e' : '#ef4444';
        setTimeout(() => { status.textContent = ''; }, 2000);
    }

    updateView();
});
