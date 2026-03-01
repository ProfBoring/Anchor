document.addEventListener('DOMContentLoaded', () => {
    const questionText = document.getElementById('question-text');
    const mcqOptions = document.getElementById('mcq-options');
    const longAnswerSection = document.getElementById('long-answer-section');
    const articleTitle = document.getElementById('article-title');
    const studentAnswer = document.getElementById('student-answer');
    const submitButton = document.getElementById('submit-answer');
    const confButtons = document.querySelectorAll('.conf-btn');
    const container = document.querySelector('.container');
    const feedbackSection = document.getElementById('feedback-section');
    const feedbackScore = document.getElementById('feedback-score');
    const feedbackText = document.getElementById('feedback-text');
    const closePanelBtn = document.getElementById('close-panel');

    let selectedConfidence = null;
    let selectedOptionIndex = null;
    let currentQuestionData = null;
    let currentMcqIndex = 0; // Track which MCQ we are on if 5 are generated
    let studentMcqAnswers = [];

    function updateUI() {
        chrome.storage.session.get(['pendingQuestion', 'generationStatus', 'lastError'], (data) => {
            console.log("QuestionUI: Updating with status:", data.generationStatus);

            if (data.generationStatus === 'generating') {
                questionText.textContent = "Analyzing article content...";
                submitButton.disabled = true;
                submitButton.style.display = 'block';
                submitButton.textContent = 'Check Answer';
                container.classList.add('loading');
                mcqOptions.style.display = 'none';
                longAnswerSection.style.display = 'none';
                feedbackSection.style.display = 'none';
                document.querySelector('.confidence-selector').style.display = 'flex';
                studentAnswer.value = '';

                // Clear any "Generate More" buttons
                const moreBtn = feedbackSection.querySelector('.option-btn.primary');
                if (moreBtn) moreBtn.remove();
            } else if (data.generationStatus === 'error') {
                questionText.textContent = "Inference error: " + (data.lastError || "Unknown error");
                submitButton.disabled = true;
                container.classList.remove('loading');
            } else if (data.pendingQuestion) {
                currentQuestionData = data.pendingQuestion;
                container.classList.remove('loading');
                articleTitle.textContent = currentQuestionData.sourceTitle;

                // Reset UI for new question
                feedbackSection.style.display = 'none';
                submitButton.style.display = 'block';
                submitButton.textContent = 'Check Answer';
                submitButton.disabled = true;
                document.querySelector('.confidence-selector').style.display = 'flex';

                // Only clear main input if it's a fresh load or status changed to ready
                // To avoid clearing while typing if updateUI triggers (unlikely but safe)
                if (studentAnswer.value === '' || data.generationStatus === 'ready') {
                    studentAnswer.value = '';
                    confButtons.forEach(b => b.classList.remove('active'));
                    selectedConfidence = null;
                }

                if (currentQuestionData.type === 'mcq') {
                    renderMcq();
                } else {
                    renderLongAnswer();
                }
            } else {
                questionText.textContent = "No question pending. Try reading an article for 30 seconds!";
                articleTitle.textContent = "";
                container.classList.remove('loading');
            }
        });
    }

    function renderMcq() {
        const q = currentQuestionData;
        questionText.textContent = q.question;
        mcqOptions.innerHTML = '';
        q.options.forEach((opt, index) => {
            const btn = document.createElement('button');
            btn.className = 'option-btn';
            btn.textContent = opt;
            btn.onclick = () => selectOption(index);
            mcqOptions.appendChild(btn);
        });
        mcqOptions.style.display = 'flex';
        longAnswerSection.style.display = 'none';
        validateForm();
    }

    function renderLongAnswer() {
        questionText.textContent = currentQuestionData.question;
        mcqOptions.style.display = 'none';
        longAnswerSection.style.display = 'block';
        validateForm();
    }

    function selectOption(index) {
        selectedOptionIndex = index;
        const btns = mcqOptions.querySelectorAll('.option-btn');
        btns.forEach((btn, i) => {
            btn.classList.toggle('selected', i === index);
        });
        validateForm();
    }

    // Handle confidence selection
    confButtons.forEach(btn => {
        btn.addEventListener('click', () => {
            confButtons.forEach(b => b.classList.remove('active'));
            btn.classList.add('active');
            selectedConfidence = btn.dataset.conf;
            validateForm();
        });
    });

    studentAnswer.addEventListener('input', validateForm);

    function validateForm() {
        let hasAnswer = false;
        if (currentQuestionData?.type === 'mcq') {
            hasAnswer = selectedOptionIndex !== null;
        } else {
            hasAnswer = studentAnswer.value.trim().length > 10;
        }
        const hasConfidence = selectedConfidence !== null;
        submitButton.disabled = !(hasAnswer && hasConfidence);
    }

    submitButton.addEventListener('click', () => {
        if (currentQuestionData.type === 'mcq') {
            submitFinalAnswer(selectedOptionIndex);
        } else {
            submitFinalAnswer(studentAnswer.value);
        }
    });

    function submitFinalAnswer(answer) {
        submitButton.textContent = "Evaluating...";
        submitButton.disabled = true;

        chrome.runtime.sendMessage({
            type: "SUBMIT_ANSWER",
            questionData: currentQuestionData,
            studentAnswer: answer,
            confidence: selectedConfidence
        }, (evaluation) => {
            if (evaluation.error) {
                feedbackText.textContent = "Error during evaluation: " + evaluation.error;
                feedbackSection.style.display = 'block';
            } else {
                feedbackScore.textContent = `Review: ${evaluation.score.toUpperCase()}`;
                feedbackText.textContent = evaluation.feedback;
                feedbackSection.style.display = 'block';
                submitButton.style.display = 'none';
                document.querySelector('.confidence-selector').style.display = 'none';

                // Add "Generate More" Button
                const moreBtn = document.createElement('button');
                moreBtn.textContent = "Generate Another Important Question";
                moreBtn.className = 'option-btn primary';
                moreBtn.style.marginTop = '20px';
                moreBtn.onclick = () => {
                    moreBtn.textContent = "Requesting...";
                    moreBtn.disabled = true;
                    chrome.runtime.sendMessage({ type: "GENERATE_MORE", articleData: currentQuestionData });
                };
                feedbackSection.appendChild(moreBtn);
            }
        });
    }

    closePanelBtn.addEventListener('click', () => {
        // Clear session data and close
        chrome.storage.session.remove(['pendingQuestion', 'generationStatus'], () => {
            window.close();
        });
    });

    // Initial load
    updateUI();

    chrome.runtime.onMessage.addListener((message) => {
        if (message.type === "QUESTION_READY" || message.type === "QUESTION_GENERATING") {
            updateUI();
        }
    });
});
