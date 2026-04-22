// ═══════════════════════════════════════════════════
//  PREPMATE — Frontend JS
//  Flask backend se baat karta hai — koi API key nahi!
//  Features: Tech Interview + HR Round + Voice Input
// ═══════════════════════════════════════════════════

// ─────────────────────────────────────────
//  API HELPER
// ─────────────────────────────────────────

async function apiCall(endpoint, method = 'GET', body = null) {
  const options = { method, headers: { 'Content-Type': 'application/json' } };
  if (body) options.body = JSON.stringify(body);
  const res = await fetch(endpoint, options);
  const data = await res.json();
  if (!res.ok) throw new Error(data.error || 'Server error');
  return data;
}

// ─────────────────────────────────────────
//  VOICE INPUT (Web Speech API)
// ─────────────────────────────────────────

let recognition = null;
let isListening = false;
let voiceTarget = null; // which textarea to fill

function initSpeechRecognition(targetId, statusId, btnId, iconId) {
  if (!('webkitSpeechRecognition' in window) && !('SpeechRecognition' in window)) {
    alert('Voice input is not supported in this browser. Use Chrome for voice support.');
    return null;
  }

  const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
  const rec = new SR();
  rec.continuous = true;
  rec.interimResults = true;
  rec.lang = 'en-IN';

  let finalTranscript = '';

  rec.onstart = () => {
    isListening = true;
    document.getElementById(statusId).style.display = 'flex';
    document.getElementById(btnId).classList.add('recording');
    document.getElementById(iconId).textContent = '⏹️';
    finalTranscript = document.getElementById(targetId).value;
  };

  rec.onresult = (event) => {
    let interim = '';
    for (let i = event.resultIndex; i < event.results.length; i++) {
      if (event.results[i].isFinal) {
        finalTranscript += event.results[i][0].transcript + ' ';
      } else {
        interim += event.results[i][0].transcript;
      }
    }
    document.getElementById(targetId).value = finalTranscript + interim;
    // Update char count
    const charEl = targetId === 'answer-box' ? 'char-count' : 'hr-char-count';
    document.getElementById(charEl).textContent =
      document.getElementById(targetId).value.length + ' characters';
  };

  rec.onerror = (e) => {
    console.error('Speech error:', e.error);
    stopListening(statusId, btnId, iconId);
    if (e.error === 'not-allowed') {
      alert('Microphone permission denied. Please allow mic access in browser settings.');
    }
  };

  rec.onend = () => stopListening(statusId, btnId, iconId);

  return rec;
}

function stopListening(statusId, btnId, iconId) {
  isListening = false;
  const statusEl = document.getElementById(statusId);
  const btnEl = document.getElementById(btnId);
  const iconEl = document.getElementById(iconId);
  if (statusEl) statusEl.style.display = 'none';
  if (btnEl) btnEl.classList.remove('recording');
  if (iconEl) iconEl.textContent = '🎤';
}

// Technical interview voice
let techRecognition = null;

function toggleVoice() {
  if (!techRecognition) {
    techRecognition = initSpeechRecognition('answer-box', 'voice-status', 'voice-btn', 'voice-icon');
  }
  if (!techRecognition) return;
  if (isListening) { techRecognition.stop(); }
  else { techRecognition.start(); }
}

function stopVoice() {
  if (techRecognition && isListening) techRecognition.stop();
}

// HR round voice
let hrRecognition = null;

function toggleHRVoice() {
  if (!hrRecognition) {
    hrRecognition = initSpeechRecognition('hr-answer-box', 'hr-voice-status', 'hr-voice-btn', 'hr-voice-icon');
  }
  if (!hrRecognition) return;
  if (isListening) { hrRecognition.stop(); }
  else { hrRecognition.start(); }
}

function stopHRVoice() {
  if (hrRecognition && isListening) hrRecognition.stop();
}

// ─────────────────────────────────────────
//  INDEX PAGE
// ─────────────────────────────────────────

let selectedRound = 'tech';

function selectRound(round) {
  selectedRound = round;
  document.getElementById('card-tech').classList.toggle('active', round === 'tech');
  document.getElementById('card-hr').classList.toggle('active', round === 'hr');
  const aptCard = document.getElementById('card-apt');
  if (aptCard) aptCard.classList.remove('active');

  const hasResume = window._resumeData?.skills?.length > 0;
  if (hasResume) {
    document.getElementById('settings-tech').style.display = round === 'tech' ? 'grid' : 'none';
    document.getElementById('settings-hr').style.display = round === 'hr' ? 'grid' : 'none';
    document.getElementById('start-btn-text').textContent =
      round === 'tech' ? 'Start technical interview →' : 'Start HR round →';
    document.getElementById('start-btn').disabled = false;
  }
}

function goToAptitude() {
  // Aptitude needs no resume — directly redirect
  document.getElementById('card-tech').classList.remove('active');
  document.getElementById('card-hr').classList.remove('active');
  const aptCard = document.getElementById('card-apt');
  if (aptCard) aptCard.classList.add('active');

  // Show aptitude redirect button
  const startBtn = document.getElementById('start-btn');
  const startText = document.getElementById('start-btn-text');
  startBtn.disabled = false;
  startText.textContent = 'Go to Aptitude Test →';
  startBtn.onclick = () => window.location.href = '/aptitude';

  // Hide settings
  const elTech = document.getElementById('settings-tech');
  const elHr = document.getElementById('settings-hr');
  if (elTech) elTech.style.display = 'none';
  if (elHr) elHr.style.display = 'none';
}

function handleFile(event) {
  const file = event.target.files[0];
  if (file) processFile(file);
}

async function processFile(file) {
  if (file.type !== 'application/pdf') { alert('Please upload a PDF file.'); return; }

  setUploadState('processing', file.name);
  showStatus('Reading your PDF...');

  try {
    const formData = new FormData();
    formData.append('resume', file);

    showStatus('AI is reading your resume and detecting skills...');

    const response = await fetch('/api/upload-resume', { method: 'POST', body: formData });
    const result = await response.json();
    if (!response.ok) throw new Error(result.error || 'Upload failed');

    const skills = result.skills || [];
    if (!skills.length) { hideStatus(); alert('No skills found. Make sure your PDF has readable text.'); return; }

    const name = result.name || 'Candidate';

    // Safe helper — only sets if element exists
    const setEl = (id, fn) => { const el = document.getElementById(id); if (el) fn(el); };

    // Candidate preview (index page only)
    setEl('candidate-preview', el => el.style.display = 'flex');
    setEl('candidate-avatar', el => el.textContent = name.charAt(0).toUpperCase());
    setEl('candidate-name', el => el.textContent = name);
    setEl('candidate-role', el => el.textContent = result.role + ' · ' + result.level);

    // Skills chips
    setEl('skills-chips', el => el.innerHTML = skills.map(s => `<div class="skill-chip">${s}</div>`).join(''));
    setEl('skills-preview', el => el.style.display = 'block');

    // Settings rows — show based on page
    setEl('settings-row', el => el.style.display = 'grid');
    setEl('settings-tech', el => el.style.display = 'grid');
    setEl('settings-hr', el => el.style.display = 'grid');

    window._resumeData = { skills, role: result.role, level: result.level, name };

    const startBtn = document.getElementById('start-btn');
    if (startBtn) startBtn.disabled = false;
    setEl('start-btn-text', el => el.textContent = `Start → ${skills.length} skills detected`);

    setUploadState('done', file.name);
    hideStatus();

  } catch (err) {
    hideStatus();
    setUploadState('error');
    alert('Error: ' + err.message);
  }
}

function setUploadState(state, filename) {
  const area = document.getElementById('upload-area');
  const text = document.getElementById('upload-text');
  const sub = document.getElementById('upload-sub');
  const icon = document.querySelector('.upload-icon');
  area.className = 'upload-area';
  if (state === 'processing') {
    text.textContent = `Reading ${filename}...`; sub.textContent = 'Please wait';
  } else if (state === 'done') {
    area.classList.add('has-file');
    if (icon) icon.textContent = '✅';
    text.textContent = filename; sub.textContent = 'Resume loaded successfully';
  } else {
    text.textContent = 'Error — try again'; sub.textContent = 'Click to browse';
  }
}

function showStatus(msg) {
  const box = document.getElementById('status-box');
  const txt = document.getElementById('status-text');
  if (box) box.style.display = 'flex';
  if (txt) txt.textContent = msg;
}

function hideStatus() {
  const box = document.getElementById('status-box');
  if (box) box.style.display = 'none';
}

async function startSession() {
  const data = window._resumeData;
  if (!data?.skills?.length) { alert('Please upload your resume first.'); return; }

  const btn = document.getElementById('start-btn');
  btn.disabled = true;

  if (selectedRound === 'hr') {
    window.location.href = '/hr-round';
    return;
  }

  // Tech round
  const qPerSkill = parseInt(document.getElementById('q-per-skill').value);
  const difficulty = document.getElementById('difficulty').value;
  document.getElementById('start-btn-text').textContent = 'Generating questions...';
  showStatus('Generating personalised questions...');

  try {
    await apiCall('/api/generate-questions', 'POST', { difficulty, q_per_skill: qPerSkill });
    window.location.href = '/interview';
  } catch (err) {
    hideStatus();
    btn.disabled = false;
    document.getElementById('start-btn-text').textContent = 'Start interview →';
    alert('Error: ' + err.message);
  }
}

function initDragDrop() {
  const area = document.getElementById('upload-area');
  if (!area) return;
  area.addEventListener('dragover', e => { e.preventDefault(); area.classList.add('dragover'); });
  area.addEventListener('dragleave', () => area.classList.remove('dragover'));
  area.addEventListener('drop', e => {
    e.preventDefault(); area.classList.remove('dragover');
    const file = e.dataTransfer.files[0];
    if (file) processFile(file);
  });
}

// ─────────────────────────────────────────
//  TECHNICAL INTERVIEW PAGE
// ─────────────────────────────────────────

let currentQ = null;
let hintShown = false;
let sessionAnswers = [];

async function initInterviewPage() {
  try {
    const data = await apiCall('/api/get-question');
    if (data.done) { window.location.href = '/result'; return; }
    renderQuestion(data);
  } catch (err) {
    alert('Error: ' + err.message);
    window.location.href = '/';
  }
}

function renderQuestion(data) {
  const q = data.question;
  currentQ = q;
  hintShown = false;

  document.getElementById('hud-q-num').textContent = `${data.index + 1}/${data.total}`;
  document.getElementById('hud-skill').textContent = q.skill;

  const scored = sessionAnswers.filter(a => !a.skipped);
  const avg = scored.length ? (scored.reduce((s, a) => s + a.score, 0) / scored.length).toFixed(1) : '—';
  document.getElementById('hud-avg').textContent = avg;

  document.getElementById('global-pbar-fill').style.width =
    Math.round((data.index / data.total) * 100) + '%';

  document.getElementById('badge-skill').textContent = q.skill;
  document.getElementById('badge-diff').textContent = q.difficulty;
  document.getElementById('q-counter').textContent = `Question ${data.index + 1} of ${data.total}`;
  document.getElementById('q-text').textContent = q.question;

  document.getElementById('answer-box').value = '';
  document.getElementById('char-count').textContent = '0 characters';
  document.getElementById('q-hint').style.display = 'none';
  document.getElementById('hint-btn').textContent = 'Show hint';
  document.getElementById('eval-card').style.display = 'none';
  document.getElementById('q-card').style.display = 'block';
  document.getElementById('submit-btn').disabled = false;
}

function updateCharCount() {
  document.getElementById('char-count').textContent =
    document.getElementById('answer-box').value.length + ' characters';
}

function toggleHint() {
  if (hintShown) return;
  const el = document.getElementById('q-hint');
  el.textContent = currentQ?.hint || 'No hint available.';
  el.style.display = 'block';
  document.getElementById('hint-btn').textContent = 'Hint shown';
  hintShown = true;
}

async function submitAnswer() {
  const answer = document.getElementById('answer-box').value.trim();
  if (answer.length < 15) { alert('Please write a more complete answer.'); return; }

  document.getElementById('submit-btn').disabled = true;
  document.getElementById('q-card').style.display = 'none';
  document.getElementById('eval-card').style.display = 'block';
  document.getElementById('eval-loading').style.display = 'flex';
  document.getElementById('eval-result').style.display = 'none';

  try {
    const data = await apiCall('/api/submit-answer', 'POST', { answer });
    const ev = data.evaluation;
    sessionAnswers.push({ skill: currentQ.skill, score: ev.score, skipped: false });
    renderEval(ev);
    const isLast = data.next_index >= data.total;
    document.getElementById('next-btn').textContent = isLast ? 'See results →' : 'Next question →';
  } catch (err) {
    alert('Error: ' + err.message);
    document.getElementById('eval-card').style.display = 'none';
    document.getElementById('q-card').style.display = 'block';
    document.getElementById('submit-btn').disabled = false;
  }
}

function renderEval(ev) {
  document.getElementById('eval-loading').style.display = 'none';
  document.getElementById('eval-result').style.display = 'block';

  const score = ev.score;
  const circle = document.getElementById('score-circle');
  circle.textContent = `${score}/10`;
  circle.className = 'score-circle ' + (score >= 7 ? 'hi' : score >= 4 ? 'mid' : 'lo');

  document.getElementById('score-verdict').textContent = ev.verdict || '';
  document.getElementById('score-skill-label').textContent = currentQ.skill;
  document.getElementById('eval-strengths').textContent = ev.strengths || '—';
  document.getElementById('eval-improve').textContent = ev.improvements || '—';
  document.getElementById('eval-followup').textContent = ev.followup || '—';
  document.getElementById('eval-model-answer').textContent = ev.model_answer || '—';
}

async function skipQuestion() {
  try {
    const data = await apiCall('/api/skip-question', 'POST');
    sessionAnswers.push({ skill: currentQ?.skill, score: 0, skipped: true });
    if (data.next_index >= data.total) { window.location.href = '/result'; return; }
    const next = await apiCall('/api/get-question');
    if (next.done) { window.location.href = '/result'; return; }
    renderQuestion(next);
  } catch (err) { alert('Error: ' + err.message); }
}

async function nextQuestion() {
  try {
    const data = await apiCall('/api/get-question');
    if (data.done) { window.location.href = '/result'; return; }
    renderQuestion(data);
    document.getElementById('eval-card').style.display = 'none';
    document.getElementById('q-card').style.display = 'block';
  } catch { window.location.href = '/result'; }
}

// ─────────────────────────────────────────
//  HR ROUND PAGE
// ─────────────────────────────────────────

let hrCurrentQ = null;
let hrHintShown = false;
let hrAnswers = [];
let hrWhatWantsShown = false;

async function startHRRound() {
  const company = document.getElementById('setup-company').value.trim() || 'a tech company';

  document.querySelector('#hr-setup .start-btn').disabled = true;
  document.getElementById('hr-status').style.display = 'flex';
  document.getElementById('hr-status-text').textContent = 'Generating HR questions...';

  try {
    await apiCall('/api/generate-hr-questions', 'POST', { company });
    document.getElementById('hr-setup').style.display = 'none';
    document.getElementById('hr-interview').style.display = 'block';
    const data = await apiCall('/api/get-hr-question');
    if (!data.done) renderHRQuestion(data);
  } catch (err) {
    document.querySelector('#hr-setup .start-btn').disabled = false;
    document.getElementById('hr-status').style.display = 'none';
    alert('Error: ' + err.message);
  }
}

function renderHRQuestion(data) {
  const q = data.question;
  hrCurrentQ = q;
  hrHintShown = false;
  hrWhatWantsShown = false;

  document.getElementById('hud-q-num').textContent = `${data.index + 1}/${data.total}`;
  document.getElementById('hud-category').textContent = q.category || '—';

  const scored = hrAnswers.filter(a => !a.skipped);
  const avg = scored.length ? (scored.reduce((s, a) => s + a.score, 0) / scored.length).toFixed(1) : '—';
  document.getElementById('hud-avg').textContent = avg;

  document.getElementById('global-pbar-fill').style.width =
    Math.round((data.index / data.total) * 100) + '%';

  document.getElementById('hr-badge-category').textContent = q.category || '—';
  document.getElementById('hr-q-counter').textContent = `Question ${data.index + 1} of ${data.total}`;
  document.getElementById('hr-q-text').textContent = q.question;
  document.getElementById('what-wants-text').textContent = q.what_interviewer_wants || '—';

  document.getElementById('hr-answer-box').value = '';
  document.getElementById('hr-char-count').textContent = '0 characters';
  document.getElementById('hr-q-hint').style.display = 'none';
  document.getElementById('what-wants-box').style.display = 'none';
  document.getElementById('hr-hint-btn').textContent = 'Show hint';
  document.getElementById('hr-eval-card').style.display = 'none';
  document.getElementById('hr-q-card').style.display = 'block';
  document.getElementById('hr-submit-btn').disabled = false;
}

function updateHRCharCount() {
  document.getElementById('hr-char-count').textContent =
    document.getElementById('hr-answer-box').value.length + ' characters';
}

function toggleHRHint() {
  if (hrHintShown) return;
  const el = document.getElementById('hr-q-hint');
  el.textContent = hrCurrentQ?.hint || 'No hint available.';
  el.style.display = 'block';
  document.getElementById('hr-hint-btn').textContent = 'Hint shown';
  hrHintShown = true;
}

function toggleWhatWants() {
  const box = document.getElementById('what-wants-box');
  box.style.display = box.style.display === 'none' ? 'block' : 'none';
}

async function submitHRAnswer() {
  const answer = document.getElementById('hr-answer-box').value.trim();
  if (answer.length < 15) { alert('Please write a more complete answer.'); return; }

  document.getElementById('hr-submit-btn').disabled = true;
  document.getElementById('hr-q-card').style.display = 'none';
  document.getElementById('hr-eval-card').style.display = 'block';
  document.getElementById('hr-eval-loading').style.display = 'flex';
  document.getElementById('hr-eval-result').style.display = 'none';

  try {
    const data = await apiCall('/api/submit-hr-answer', 'POST', { answer });
    const ev = data.evaluation;
    hrAnswers.push({ category: hrCurrentQ.category, score: ev.score, skipped: false });
    renderHREval(ev);
    const isLast = data.next_index >= data.total;
    document.getElementById('hr-next-btn').textContent = isLast ? 'See results →' : 'Next question →';
  } catch (err) {
    alert('Error: ' + err.message);
    document.getElementById('hr-eval-card').style.display = 'none';
    document.getElementById('hr-q-card').style.display = 'block';
    document.getElementById('hr-submit-btn').disabled = false;
  }
}

function renderHREval(ev) {
  document.getElementById('hr-eval-loading').style.display = 'none';
  document.getElementById('hr-eval-result').style.display = 'block';

  const score = ev.score;
  const circle = document.getElementById('hr-score-circle');
  circle.textContent = `${score}/10`;
  circle.className = 'score-circle ' + (score >= 7 ? 'hi' : score >= 4 ? 'mid' : 'lo');

  document.getElementById('hr-score-verdict').textContent = ev.verdict || '';
  document.getElementById('hr-score-category').textContent = hrCurrentQ.category || '';
  document.getElementById('hr-eval-strengths').textContent = ev.strengths || '—';
  document.getElementById('hr-eval-improve').textContent = ev.improvements || '—';
  document.getElementById('hr-eval-followup').textContent = ev.followup || '—';
  document.getElementById('hr-eval-tip').textContent = ev.tip || '—';

  const starBadge = document.getElementById('star-badge');
  starBadge.style.display = ev.star_used ? 'flex' : 'none';
}

async function skipHRQuestion() {
  try {
    const data = await apiCall('/api/skip-hr-question', 'POST');
    hrAnswers.push({ category: hrCurrentQ?.category, score: 0, skipped: true });
    if (data.next_index >= data.total) { window.location.href = '/result'; return; }
    const next = await apiCall('/api/get-hr-question');
    if (next.done) { window.location.href = '/result'; return; }
    renderHRQuestion(next);
  } catch (err) { alert('Error: ' + err.message); }
}

async function nextHRQuestion() {
  try {
    const data = await apiCall('/api/get-hr-question');
    if (data.done) { window.location.href = '/result'; return; }
    renderHRQuestion(data);
    document.getElementById('hr-eval-card').style.display = 'none';
    document.getElementById('hr-q-card').style.display = 'block';
  } catch { window.location.href = '/result'; }
}

// ─────────────────────────────────────────
//  RESULT PAGE
// ─────────────────────────────────────────

async function initResultPage() {
  try {
    const data = await apiCall('/api/get-results');
    if (data.empty) {
      document.getElementById('empty-state').style.display = 'block';
      document.getElementById('results-content').style.display = 'none';
      return;
    }

    document.getElementById('results-content').style.display = 'block';
    document.getElementById('empty-state').style.display = 'none';

    document.getElementById('results-title').textContent =
      `${data.name || 'Your'} interview results — ${data.role || 'Developer'}`;
    document.getElementById('results-date').textContent =
      new Date().toLocaleDateString('en-IN', { weekday: 'long', year: 'numeric', month: 'long', day: 'numeric' });

    const answers = data.answers || [];
    const hrAnswers = data.hr_answers || [];

    // Skill scores
    const skillScores = {};
    answers.forEach(a => {
      if (!skillScores[a.skill]) skillScores[a.skill] = { total: 0, count: 0 };
      if (!a.skipped) { skillScores[a.skill].total += a.score; skillScores[a.skill].count++; }
    });
    Object.keys(skillScores).forEach(sk => {
      const d = skillScores[sk];
      d.avg = d.count > 0 ? d.total / d.count : 0;
    });

    // HR scores
    const hrScores = {};
    hrAnswers.forEach(a => {
      if (!hrScores[a.category]) hrScores[a.category] = { total: 0, count: 0 };
      if (!a.skipped) { hrScores[a.category].total += a.score; hrScores[a.category].count++; }
    });
    Object.keys(hrScores).forEach(cat => {
      const d = hrScores[cat];
      d.avg = d.count > 0 ? d.total / d.count : 0;
    });

    // Overall avg
    const allScores = [
      ...answers.filter(a => !a.skipped).map(a => a.score),
      ...hrAnswers.filter(a => !a.skipped).map(a => a.score)
    ];
    const overallAvg = allScores.length
      ? (allScores.reduce((s, v) => s + v, 0) / allScores.length).toFixed(1) : '—';

    document.getElementById('overall-score').textContent = overallAvg;
    document.getElementById('q-answered').textContent = allScores.length;
    document.getElementById('q-total-sub').textContent =
      `of ${data.total_questions + hrAnswers.length} questions`;

    const allSkills = [...Object.entries(skillScores), ...Object.entries(hrScores)]
      .sort((a, b) => b[1].avg - a[1].avg);
    const best = allSkills[0];
    const worst = allSkills[allSkills.length - 1];

    document.getElementById('best-skill').textContent = best?.[0] || '—';
    document.getElementById('best-skill-score').textContent = best ? best[1].avg.toFixed(1) + '/10' : '';
    document.getElementById('weak-skill').textContent = worst?.[0] || '—';
    document.getElementById('weak-skill-score').textContent = worst ? worst[1].avg.toFixed(1) + '/10' : '';

    // Tech skill bars
    const sortedSkills = Object.entries(skillScores).sort((a, b) => b[1].avg - a[1].avg);
    if (sortedSkills.length) {
      document.getElementById('skill-breakdown').innerHTML = sortedSkills.map(([skill, d]) => {
        const pct = Math.round(d.avg * 10);
        const color = d.avg >= 7 ? 'linear-gradient(90deg,#00D4AA,#4DDDBE)'
          : d.avg >= 4 ? 'linear-gradient(90deg,#FFB347,#FFCC80)'
            : 'linear-gradient(90deg,#FF5F5B,#FF9090)';
        return `<div class="sb-row">
          <div class="sb-name">${skill}</div>
          <div class="sb-bar-bg"><div class="sb-bar-fill" style="width:${pct}%;background:${color}"></div></div>
          <div class="sb-score">${d.avg.toFixed(1)}</div>
          <div class="sb-count">${d.count} answered</div>
        </div>`;
      }).join('');
    } else {
      document.getElementById('tech-results-section').style.display = 'none';
    }

    // HR bars
    const sortedHR = Object.entries(hrScores).sort((a, b) => b[1].avg - a[1].avg);
    if (sortedHR.length) {
      document.getElementById('hr-results-section').style.display = 'block';
      document.getElementById('hr-breakdown').innerHTML = sortedHR.map(([cat, d]) => {
        const pct = Math.round(d.avg * 10);
        const color = d.avg >= 7 ? 'linear-gradient(90deg,#7C6FFF,#9D94FF)'
          : d.avg >= 4 ? 'linear-gradient(90deg,#FFB347,#FFCC80)'
            : 'linear-gradient(90deg,#FF5F5B,#FF9090)';
        return `<div class="sb-row">
          <div class="sb-name">${cat}</div>
          <div class="sb-bar-bg"><div class="sb-bar-fill" style="width:${pct}%;background:${color}"></div></div>
          <div class="sb-score">${d.avg.toFixed(1)}</div>
          <div class="sb-count">${d.count} answered</div>
        </div>`;
      }).join('');
    }

    // AI suggestions
    const suggEl = document.getElementById('suggestions-list');
    suggEl.innerHTML = '<div class="status-box"><div class="status-spinner"></div><span>Generating your study plan...</span></div>';
    try {
      const sugg = await apiCall('/api/get-suggestions');
      if (sugg.overall_feedback) {
        document.getElementById('overall-feedback').textContent = sugg.overall_feedback;
        document.getElementById('overall-feedback').style.display = 'block';
      }
      suggEl.innerHTML = sugg.suggestions?.length
        ? sugg.suggestions.map(s => `
            <div class="suggestion-item">
              <div class="suggestion-icon">${s.type === 'hr' ? '👔' : '💻'}</div>
              <div>
                <div class="suggestion-skill">${s.area} — ${s.score}/10</div>
                <div class="suggestion-text">${s.tip}</div>
                ${s.resource ? `<div class="suggestion-text" style="margin-top:6px;font-style:italic">${s.resource}</div>` : ''}
              </div>
            </div>`).join('')
        : '<div style="color:var(--muted);font-size:14px">Great performance! No major improvements needed.</div>';
    } catch {
      suggEl.innerHTML = '<div style="color:var(--muted);font-size:14px">Could not generate suggestions.</div>';
    }

    // Tech Q review
    if (answers.length) {
      document.getElementById('q-review-list').innerHTML = answers.map(a => {
        if (a.skipped) return `
          <div class="qr-item skipped">
            <div class="qr-top"><span class="qr-skill">${a.skill}</span><span style="color:var(--muted)">Skipped</span></div>
            <div class="qr-question">${a.question}</div>
          </div>`;
        const cls = a.score >= 7 ? 'hi' : a.score >= 4 ? 'mid' : 'lo';
        return `
          <div class="qr-item ${cls}">
            <div class="qr-top"><span class="qr-skill">${a.skill}</span><span class="qr-score ${cls}">${a.score}/10</span></div>
            <div class="qr-question">${a.question}</div>
            <div class="qr-verdict">${a.verdict || ''}</div>
          </div>`;
      }).join('');
    } else {
      document.getElementById('tech-review-card').style.display = 'none';
    }

    // HR Q review
    if (hrAnswers.length) {
      document.getElementById('hr-review-card').style.display = 'block';
      document.getElementById('hr-review-list').innerHTML = hrAnswers.map(a => {
        if (a.skipped) return `
          <div class="qr-item skipped">
            <div class="qr-top"><span class="qr-skill">${a.category}</span><span style="color:var(--muted)">Skipped</span></div>
            <div class="qr-question">${a.question}</div>
          </div>`;
        const cls = a.score >= 7 ? 'hi' : a.score >= 4 ? 'mid' : 'lo';
        return `
          <div class="qr-item ${cls}">
            <div class="qr-top">
              <span class="qr-skill">${a.category}</span>
              ${a.star_used ? '<span class="star-tag">⭐ STAR</span>' : ''}
              <span class="qr-score ${cls}">${a.score}/10</span>
            </div>
            <div class="qr-question">${a.question}</div>
            <div class="qr-verdict">${a.verdict || ''}</div>
          </div>`;
      }).join('');
    }

  } catch (err) {
    document.getElementById('empty-state').style.display = 'block';
  }
}

// ─────────────────────────────────────────
//  PAGE ROUTER
// ─────────────────────────────────────────

document.addEventListener('DOMContentLoaded', () => {
  const page = window.location.pathname;
  if (page.includes('interview')) initInterviewPage();
  else if (page.includes('hr-round')) { /* HR setup handles itself */ }
  else if (page.includes('result')) initResultPage();
  else initDragDrop();
});

// ─────────────────────────────────────────
//  HR ROUND PAGE
// ─────────────────────────────────────────

async function startHRInterview() {
  const data = window._resumeData;
  if (!data?.skills?.length) { alert('Please upload your resume first.'); return; }

  const qCount = parseInt(document.getElementById('hr-q-count')?.value || 5);
  const focus = document.getElementById('hr-focus')?.value || 'general';

  const btn = document.getElementById('start-btn');
  btn.disabled = true;
  document.getElementById('start-btn-text').textContent = 'Generating HR questions...';
  showStatus('AI is preparing your HR interview questions...');

  try {
    await apiCall('/api/generate-questions', 'POST', {
      difficulty: 'medium',
      q_per_skill: 1,
      round_type: 'hr',
      hr_count: qCount,
      hr_focus: focus
    });
    window.location.href = '/interview';
  } catch (err) {
    hideStatus();
    btn.disabled = false;
    document.getElementById('start-btn-text').textContent = 'Upload resume to begin HR round';
    alert('Error: ' + err.message);
  }
}


// ═══════════════════════════════════════════════════
//  APTITUDE TEST LOGIC
// ═══════════════════════════════════════════════════

let aptState = {
  questions: [], current: 0, score: 0,
  correct: 0, wrong: 0, skipped: 0,
  answers: [], timerSec: 90,
  timerInterval: null, answered: false
};

async function startAptitude() {
  const qCount = parseInt(document.getElementById('q-count').value);
  const difficulty = document.getElementById('apt-difficulty').value;
  const timePerQ = parseInt(document.getElementById('time-per-q').value);
  const topicMix = document.getElementById('topic-mix').value;

  aptState.timerSec = timePerQ;

  const btn = document.getElementById('apt-start-btn');
  btn.disabled = true;
  document.getElementById('apt-start-text').textContent = 'Generating questions...';
  document.getElementById('apt-status').style.display = 'flex';

  try {
    const response = await fetch('/api/generate-aptitude', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ q_count: qCount, difficulty, topic_mix: topicMix })
    });
    const data = await response.json();
    if (!response.ok) throw new Error(data.error || 'Failed');

    aptState.questions = data.questions;
    aptState.current = 0; aptState.score = 0;
    aptState.correct = 0; aptState.wrong = 0;
    aptState.skipped = 0; aptState.answers = [];

    document.getElementById('screen-setup').style.display = 'none';
    document.getElementById('screen-test').style.display = 'block';
    document.getElementById('screen-results').style.display = 'none';

    renderAptQuestion();
  } catch (err) {
    document.getElementById('apt-status').style.display = 'none';
    btn.disabled = false;
    document.getElementById('apt-start-text').textContent = 'Generate & start test';
    alert('Error: ' + err.message);
  }
}

function renderAptQuestion() {
  const q = aptState.questions[aptState.current];
  const num = aptState.current + 1;
  const total = aptState.questions.length;
  aptState.answered = false;

  document.getElementById('apt-q-num').textContent = `${num}/${total}`;
  document.getElementById('apt-score').textContent = aptState.score;
  document.getElementById('apt-counter').textContent = `Question ${num} of ${total}`;
  document.getElementById('apt-pbar').style.width = Math.round(((num - 1) / total) * 100) + '%';

  const topicEl = document.getElementById('apt-topic-badge');
  const topicPill = document.getElementById('apt-topic-pill');
  const cls = q.topic === 'logical' ? 'logical' : q.topic === 'verbal' ? 'verbal' : '';
  topicEl.textContent = aptTopicLabel(q.topic);
  topicEl.className = 'apt-topic-badge ' + cls;
  topicPill.textContent = aptTopicLabel(q.topic);

  document.getElementById('apt-diff-badge').textContent = q.difficulty || 'medium';
  document.getElementById('apt-question').textContent = q.question;

  document.getElementById('mcq-options').innerHTML = q.options.map((opt, i) => `
    <button class="mcq-option" onclick="selectAptOption(${i})" id="opt-${i}">
      <span class="mcq-letter">${'ABCD'[i]}</span>${opt}
    </button>`).join('');

  document.getElementById('apt-solution').style.display = 'none';
  document.getElementById('apt-next-btn').style.display = 'none';
  document.getElementById('apt-skip-btn').style.display = 'block';

  startAptTimer();
}

function aptTopicLabel(t) {
  return { quant: 'Quantitative', logical: 'Logical Reasoning', verbal: 'Verbal Ability' }[t] || t;
}

function startAptTimer() {
  clearInterval(aptState.timerInterval);
  if (aptState.timerSec === 0) return;

  let rem = aptState.timerSec;
  const timerEl = document.getElementById('apt-timer');
  timerEl.textContent = rem;
  timerEl.className = 'apt-timer';

  aptState.timerInterval = setInterval(() => {
    rem--;
    timerEl.textContent = rem;
    if (rem <= 10) timerEl.className = 'apt-timer danger';
    else if (rem <= 20) timerEl.className = 'apt-timer warning';
    if (rem <= 0) { clearInterval(aptState.timerInterval); if (!aptState.answered) aptTimeUp(); }
  }, 1000);
}

function aptTimeUp() {
  aptState.answered = true;
  aptState.skipped++;
  const q = aptState.questions[aptState.current];
  aptState.answers.push({
    question: q.question, topic: q.topic, options: q.options,
    selected: -1, correct: q.correct_index, is_correct: false, skipped: true, timed_out: true, solution: q.solution
  });
  revealAptAnswer(-1, q.correct_index);
  showAptSolution(false, q, true);
}

function selectAptOption(idx) {
  if (aptState.answered) return;
  aptState.answered = true;
  clearInterval(aptState.timerInterval);

  const q = aptState.questions[aptState.current];
  const ok = idx === q.correct_index;
  if (ok) { aptState.correct++; aptState.score++; }
  else { aptState.wrong++; }

  aptState.answers.push({
    question: q.question, topic: q.topic, options: q.options,
    selected: idx, correct: q.correct_index, is_correct: ok, skipped: false, timed_out: false, solution: q.solution
  });

  document.getElementById('apt-score').textContent = aptState.score;
  revealAptAnswer(idx, q.correct_index);
  showAptSolution(ok, q, false);
}

function revealAptAnswer(sel, correct) {
  for (let i = 0; i < 4; i++) {
    const btn = document.getElementById(`opt-${i}`);
    if (!btn) continue;
    btn.disabled = true;
    if (i === correct && sel !== correct) btn.classList.add('reveal-correct');
  }
  if (sel >= 0) {
    document.getElementById(`opt-${sel}`)?.classList.add(sel === correct ? 'correct' : 'wrong');
  }
}

function showAptSolution(ok, q, timedOut) {
  const solEl = document.getElementById('apt-solution');
  const headEl = document.getElementById('apt-solution-head');
  const textEl = document.getElementById('apt-solution-text');
  solEl.style.display = 'block';

  if (timedOut) {
    headEl.textContent = 'Time up! Correct answer: ' + q.options[q.correct_index];
    headEl.className = 'apt-solution-head wrong-head';
  } else if (ok) {
    headEl.textContent = 'Correct!';
    headEl.className = 'apt-solution-head correct-head';
  } else {
    headEl.textContent = 'Wrong! Correct answer: ' + q.options[q.correct_index];
    headEl.className = 'apt-solution-head wrong-head';
  }
  textEl.textContent = q.solution || '';

  document.getElementById('apt-skip-btn').style.display = 'none';
  document.getElementById('apt-next-btn').style.display = 'block';
  document.getElementById('apt-next-btn').textContent =
    aptState.current >= aptState.questions.length - 1 ? 'See results →' : 'Next question →';
}

function skipAptQuestion() {
  if (aptState.answered) return;
  aptState.answered = true;
  clearInterval(aptState.timerInterval);
  aptState.skipped++;
  const q = aptState.questions[aptState.current];
  aptState.answers.push({
    question: q.question, topic: q.topic, options: q.options,
    selected: -1, correct: q.correct_index, is_correct: false, skipped: true, timed_out: false, solution: q.solution
  });
  revealAptAnswer(-1, q.correct_index);
  showAptSolution(false, q, false);
}

function nextAptQuestion() {
  aptState.current++;
  if (aptState.current >= aptState.questions.length) showAptResults();
  else renderAptQuestion();
}

function showAptResults() {
  clearInterval(aptState.timerInterval);
  document.getElementById('screen-test').style.display = 'none';
  document.getElementById('screen-results').style.display = 'block';

  const total = aptState.questions.length;
  const correct = aptState.correct;
  const pct = Math.round((correct / total) * 100);

  document.getElementById('apt-result-date').textContent =
    new Date().toLocaleDateString('en-IN', { weekday: 'long', year: 'numeric', month: 'long', day: 'numeric' });
  document.getElementById('apt-total-score').textContent = pct + '%';
  document.getElementById('apt-score-sub').textContent = `${correct} of ${total} correct`;
  document.getElementById('apt-correct').textContent = correct;
  document.getElementById('apt-wrong').textContent = aptState.wrong;
  document.getElementById('apt-skipped-count').textContent = aptState.skipped;

  // Topic breakdown
  const topicStats = {};
  aptState.answers.forEach(a => {
    if (!topicStats[a.topic]) topicStats[a.topic] = { correct: 0, wrong: 0, skipped: 0, total: 0 };
    topicStats[a.topic].total++;
    if (a.skipped) topicStats[a.topic].skipped++;
    else if (a.is_correct) topicStats[a.topic].correct++;
    else topicStats[a.topic].wrong++;
  });

  document.getElementById('apt-topic-breakdown').innerHTML =
    Object.entries(topicStats).map(([t, s]) => {
      const tPct = Math.round((s.correct / s.total) * 100);
      const color = tPct >= 70 ? 'linear-gradient(90deg,#00D4AA,#4DDDBE)'
        : tPct >= 40 ? 'linear-gradient(90deg,#FFB347,#FFCC80)'
          : 'linear-gradient(90deg,#FF5F5B,#FF9090)';
      return `<div class="apt-topic-row">
        <div class="apt-topic-row-name">${aptTopicLabel(t)}</div>
        <div class="sb-bar-bg" style="flex:1"><div class="sb-bar-fill" style="width:${tPct}%;background:${color}"></div></div>
        <div class="apt-topic-stat">${s.correct}/${s.total} correct</div>
      </div>`;
    }).join('');

  // Q review
  document.getElementById('apt-q-review').innerHTML =
    aptState.answers.map((a, i) => {
      const cls = a.skipped ? 'skipped' : a.is_correct ? 'correct' : 'wrong';
      const res = a.skipped ? (a.timed_out ? '⏱ Time up' : 'Skipped') : a.is_correct ? '✓ Correct' : '✗ Wrong';
      const resCls = a.is_correct ? 'correct' : a.skipped ? '' : 'wrong';
      return `<div class="apt-review-item ${cls}">
        <div class="apt-review-top">
          <span class="apt-review-topic">${aptTopicLabel(a.topic)}</span>
          <span class="apt-review-result ${resCls}">${res}</span>
        </div>
        <div class="apt-review-q">Q${i + 1}. ${a.question}</div>
        <div class="apt-review-answers">
          ${!a.skipped && !a.is_correct ? `<span class="apt-review-wrong">Your answer: ${a.options[a.selected]}</span><br>` : ''}
          <span class="apt-review-correct">Correct: ${a.options[a.correct]}</span>
        </div>
        ${a.solution ? `<div class="apt-solution-text" style="margin-top:8px">${a.solution}</div>` : ''}
      </div>`;
    }).join('');
}

function resetAptitude() {
  aptState = {
    questions: [], current: 0, score: 0, correct: 0, wrong: 0,
    skipped: 0, answers: [], timerSec: 90, timerInterval: null, answered: false
  };
  document.getElementById('screen-setup').style.display = 'block';
  document.getElementById('screen-test').style.display = 'none';
  document.getElementById('screen-results').style.display = 'none';
  const btn = document.getElementById('apt-start-btn');
  if (btn) { btn.disabled = false; document.getElementById('apt-start-text').textContent = 'Generate & start test'; }
  const status = document.getElementById('apt-status');
  if (status) status.style.display = 'none';
}