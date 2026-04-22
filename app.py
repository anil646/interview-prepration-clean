"""
PrepMate — AI Interview Prep
Flask Backend with Groq API
Features: Resume-based Tech Interview + HR Round + Voice Support + Aptitude Test
"""

from flask import Flask, render_template, request, jsonify, session
from flask_session import Session
from flask_cors import CORS
from groq import Groq
import pdfplumber
import os, json, tempfile, re, random
from dotenv import load_dotenv
load_dotenv()

app = Flask(__name__)
app.secret_key = os.getenv('SECRET_KEY', 'prepmate-secret-key-2026')
app.config['SESSION_TYPE'] = 'filesystem'
app.config['MAX_CONTENT_LENGTH'] = 10 * 1024 * 1024
CORS(app)
Session(app)

client = Groq(api_key=os.getenv('GROQ_API_KEY'))

# ─────────────────────────────────────────
#  HELPERS
# ─────────────────────────────────────────

def extract_pdf_text(pdf_file):
    with tempfile.NamedTemporaryFile(delete=False, suffix='.pdf') as tmp:
        pdf_file.save(tmp.name)
        tmp_path = tmp.name
    text = ''
    try:
        with pdfplumber.open(tmp_path) as pdf:
            for page in pdf.pages:
                t = page.extract_text()
                if t: text += t + '\n'
    finally:
        os.unlink(tmp_path)
    return text.strip()


def call_groq(system_prompt, user_message, max_tokens=2048):
    response = client.chat.completions.create(
        model='llama-3.3-70b-versatile',
        messages=[
            {'role': 'system', 'content': system_prompt},
            {'role': 'user',   'content': user_message}
        ],
        temperature=0.4,
        max_tokens=max_tokens
    )
    return response.choices[0].message.content


def parse_json(raw):
    """Robust JSON parser — handles extra text, markdown, trailing commas"""
    # Step 1: Remove markdown code blocks
    clean = raw.replace('```json', '').replace('```', '').strip()

    # Step 2: Extract JSON object or array using regex
    match = re.search(r'(\{[\s\S]*\}|\[[\s\S]*\])', clean)
    if match:
        clean = match.group(1)

    # Step 3: Fix trailing commas (common Groq issue)
    clean = re.sub(r',\s*}', '}', clean)
    clean = re.sub(r',\s*]', ']', clean)

    # Step 4: Try parsing
    try:
        return json.loads(clean)
    except json.JSONDecodeError:
        # Step 5: More aggressive cleanup
        clean = re.sub(r'[\x00-\x1f\x7f]', ' ', clean)  # Remove control chars
        clean = re.sub(r',\s*}', '}', clean)
        clean = re.sub(r',\s*]', ']', clean)
        return json.loads(clean)


# ─────────────────────────────────────────
#  PAGE ROUTES
# ─────────────────────────────────────────

@app.route('/')
def index():
    return render_template('index.html')

@app.route('/interview')
def interview():
    if not session.get('questions'):
        return render_template('index.html', error='Pehle resume upload karo.')
    return render_template('interview.html')

@app.route('/hr-round')
def hr_round():
    return render_template('hr_round.html')

@app.route('/result')
def result():
    return render_template('result.html')

@app.route('/aptitude')
def aptitude():
    return render_template('aptitude.html')


# ─────────────────────────────────────────
#  TECH INTERVIEW APIs
# ─────────────────────────────────────────

@app.route('/api/upload-resume', methods=['POST'])
def upload_resume():
    try:
        if 'resume' not in request.files:
            return jsonify({'error': 'Koi file nahi mili'}), 400
        file = request.files['resume']
        if not file.filename.lower().endswith('.pdf'):
            return jsonify({'error': 'Sirf PDF supported hai'}), 400

        resume_text = extract_pdf_text(file)
        if not resume_text or len(resume_text) < 50:
            return jsonify({'error': 'PDF se text nahi nikla.'}), 400

        system = "You are a technical recruiter. Extract skills from resumes. Respond ONLY with valid JSON — no markdown."
        user = f"""Extract from this resume:
\"\"\"{resume_text[:6000]}\"\"\"

Respond with ONLY this JSON:
{{
  "skills": ["Python", "React", "SQL"],
  "primary_role": "Backend Developer",
  "experience_level": "junior",
  "name": "Candidate Name",
  "summary": "One line about candidate background"
}}"""

        raw = call_groq(system, user)
        res = parse_json(raw)

        session['skills']      = res.get('skills', [])
        session['role']        = res.get('primary_role', 'Developer')
        session['level']       = res.get('experience_level', 'junior')
        session['name']        = res.get('name', 'Candidate')
        session['summary']     = res.get('summary', '')
        session['resume_text'] = resume_text[:3000]

        return jsonify({'skills': session['skills'], 'role': session['role'],
                        'level': session['level'], 'name': session['name'],
                        'summary': session['summary']})
    except Exception as e:
        return jsonify({'error': str(e)}), 500


@app.route('/api/generate-questions', methods=['POST'])
def generate_questions():
    try:
        data        = request.get_json()
        difficulty  = data.get('difficulty', 'medium')
        q_per_skill = int(data.get('q_per_skill', 2))
        round_type  = data.get('round_type', 'technical')
        hr_count    = int(data.get('hr_count', 5))
        hr_focus    = data.get('hr_focus', 'general')
        skills      = session.get('skills', [])
        role        = session.get('role', 'Developer')
        level       = session.get('level', 'junior')
        name        = session.get('name', 'Candidate')
        exp         = session.get('exp', 'fresher')

        if not skills:
            return jsonify({'error': 'Session expire. Resume dobara upload karo.'}), 400

        all_questions = []

        # Technical questions — skill by skill to avoid JSON overflow
        if round_type in ('technical', 'both'):
            system = "You are a senior technical interviewer. Respond ONLY with valid JSON."
            for skill in skills:
                try:
                    user = f"""Generate exactly {q_per_skill} interview question(s) for skill: {skill}
Role: {role}, Level: {level}, Difficulty: {difficulty}

Respond with ONLY this JSON (no markdown, no extra text):
{{
  "questions": [
    {{
      "skill": "{skill}",
      "question": "Your question here.",
      "hint": "Hint here.",
      "difficulty": "{difficulty}",
      "round": "technical"
    }}
  ]
}}"""
                    raw = call_groq(system, user, max_tokens=800)
                    qs  = parse_json(raw).get('questions', [])
                    all_questions.extend(qs[:q_per_skill])
                except Exception:
                    continue

        # HR questions
        if round_type in ('hr', 'both'):
            focus_map = {
                'general'   : 'general HR behavioral questions',
                'behavioral': 'STAR-method behavioral questions about past experiences',
                'leadership': 'leadership, teamwork and conflict resolution questions',
                'freshers'  : 'entry-level fresher HR questions about goals and learning'
            }
            focus_desc = focus_map.get(hr_focus, 'general HR questions')
            system_hr  = "You are an experienced HR interviewer. Respond ONLY with valid JSON."
            user_hr = f"""Generate exactly {hr_count} {focus_desc} for this candidate:
Name: {name}, Role: {role}, Experience: {exp}, Level: {level}, Skills: {', '.join(skills[:5])}

Respond with ONLY this JSON (no markdown):
{{
  "questions": [
    {{
      "skill": "HR",
      "question": "Tell me about yourself.",
      "hint": "Mention background, skills, and excitement about the role.",
      "difficulty": "medium",
      "round": "hr"
    }}
  ]
}}
Generate exactly {hr_count} questions. Make them realistic and role-specific."""
            raw_hr = call_groq(system_hr, user_hr)
            all_questions.extend(parse_json(raw_hr).get('questions', []))

        session['questions']     = all_questions
        session['current_index'] = 0
        session['answers']       = []
        session['difficulty']    = difficulty
        session['round_type']    = round_type

        return jsonify({'questions': all_questions, 'total': len(all_questions)})
    except Exception as e:
        return jsonify({'error': str(e)}), 500


@app.route('/api/get-question', methods=['GET'])
def get_question():
    questions = session.get('questions', [])
    index     = session.get('current_index', 0)
    if not questions: return jsonify({'error': 'Questions nahi mile'}), 400
    if index >= len(questions): return jsonify({'done': True})
    return jsonify({'question': questions[index], 'index': index, 'total': len(questions), 'done': False})


@app.route('/api/submit-answer', methods=['POST'])
def submit_answer():
    try:
        data       = request.get_json()
        answer     = data.get('answer', '').strip()
        questions  = session.get('questions', [])
        index      = session.get('current_index', 0)
        difficulty = session.get('difficulty', 'medium')

        if not questions or index >= len(questions):
            return jsonify({'error': 'Session expire ho gayi'}), 400

        q        = questions[index]
        expected = q.get('expected_points', [])

        system = "You are a senior software engineer evaluating interview answers. Respond ONLY with valid JSON."
        user = f"""Evaluate this answer.
Skill: {q['skill']}, Difficulty: {difficulty}
Question: "{q['question']}"
Expected points: {expected}
Answer: "{answer}"

Respond with ONLY this JSON:
{{
  "score": 7,
  "verdict": "Good answer with minor gaps",
  "strengths": "Specific strengths.",
  "improvements": "Specific improvements.",
  "followup": "One follow-up question.",
  "model_answer": "Ideal answer in 2-3 sentences."
}}"""

        raw        = call_groq(system, user)
        evaluation = parse_json(raw)

        answers = session.get('answers', [])
        answers.append({
            'question_index': index, 'skill': q['skill'],
            'question': q['question'], 'answer': answer,
            'score': evaluation.get('score', 0),
            'verdict': evaluation.get('verdict', ''),
            'strengths': evaluation.get('strengths', ''),
            'improvements': evaluation.get('improvements', ''),
            'followup': evaluation.get('followup', ''),
            'model_answer': evaluation.get('model_answer', ''),
            'skipped': False
        })
        session['answers']       = answers
        session['current_index'] = index + 1

        return jsonify({'evaluation': evaluation, 'next_index': index + 1, 'total': len(questions)})
    except Exception as e:
        return jsonify({'error': str(e)}), 500


@app.route('/api/skip-question', methods=['POST'])
def skip_question():
    questions = session.get('questions', [])
    index     = session.get('current_index', 0)
    if index >= len(questions): return jsonify({'done': True})
    q       = questions[index]
    answers = session.get('answers', [])
    answers.append({'question_index': index, 'skill': q['skill'],
        'question': q['question'], 'answer': '', 'score': 0,
        'verdict': 'Skipped', 'strengths': '', 'improvements': '',
        'followup': '', 'model_answer': '', 'skipped': True})
    session['answers']       = answers
    session['current_index'] = index + 1
    return jsonify({'next_index': index + 1, 'total': len(questions)})


# ─────────────────────────────────────────
#  HR ROUND APIs
# ─────────────────────────────────────────

@app.route('/api/generate-hr-questions', methods=['POST'])
def generate_hr_questions():
    try:
        data    = request.get_json()
        company = data.get('company', 'a tech company')
        role    = session.get('role', 'Developer')
        name    = session.get('name', 'Candidate')
        summary = session.get('summary', '')
        level   = session.get('level', 'junior')

        system = "You are an experienced HR interviewer. Respond ONLY with valid JSON."
        user = f"""Generate 8 HR/behavioral interview questions.
Candidate: {name}, Role: {role}, Level: {level}
Background: {summary}, Company: {company}

Respond with ONLY this JSON:
{{
  "questions": [
    {{
      "category": "Introduction",
      "question": "Tell me about yourself.",
      "hint": "Cover your background, skills, and why you are interested in this role.",
      "what_interviewer_wants": "Communication skills, self-awareness, career clarity"
    }}
  ]
}}

Cover these categories: Introduction, Strengths and Weaknesses, Situational, Teamwork and Conflict, Career Goals, Why should we hire you"""

        raw       = call_groq(system, user)
        res       = parse_json(raw)
        questions = res.get('questions', [])

        session['hr_questions']     = questions
        session['hr_current_index'] = 0
        session['hr_answers']       = []
        session['hr_company']       = company

        return jsonify({'questions': questions, 'total': len(questions)})
    except Exception as e:
        return jsonify({'error': str(e)}), 500


@app.route('/api/get-hr-question', methods=['GET'])
def get_hr_question():
    questions = session.get('hr_questions', [])
    index     = session.get('hr_current_index', 0)
    if not questions: return jsonify({'error': 'HR questions nahi mile'}), 400
    if index >= len(questions): return jsonify({'done': True})
    return jsonify({'question': questions[index], 'index': index, 'total': len(questions), 'done': False})


@app.route('/api/submit-hr-answer', methods=['POST'])
def submit_hr_answer():
    try:
        data      = request.get_json()
        answer    = data.get('answer', '').strip()
        questions = session.get('hr_questions', [])
        index     = session.get('hr_current_index', 0)
        company   = session.get('hr_company', 'a tech company')
        role      = session.get('role', 'Developer')

        if not questions or index >= len(questions):
            return jsonify({'error': 'Session expire ho gayi'}), 400

        q = questions[index]

        system = "You are an experienced HR interviewer. Respond ONLY with valid JSON."
        user = f"""Evaluate this HR answer.
Company: {company}, Role: {role}
Category: {q.get('category', 'General')}
Question: "{q['question']}"
What interviewer wants: {q.get('what_interviewer_wants', '')}
Answer: "{answer}"

Respond with ONLY this JSON:
{{
  "score": 7,
  "verdict": "Good answer, shows self-awareness",
  "strengths": "Specific strengths.",
  "improvements": "How to improve this answer.",
  "star_used": true,
  "followup": "Natural follow-up question.",
  "tip": "One tip for this type of HR question."
}}

star_used: true if candidate used Situation-Task-Action-Result structure."""

        raw        = call_groq(system, user)
        evaluation = parse_json(raw)

        hr_answers = session.get('hr_answers', [])
        hr_answers.append({
            'question_index': index,
            'category': q.get('category', 'General'),
            'question': q['question'], 'answer': answer,
            'score': evaluation.get('score', 0),
            'verdict': evaluation.get('verdict', ''),
            'strengths': evaluation.get('strengths', ''),
            'improvements': evaluation.get('improvements', ''),
            'star_used': evaluation.get('star_used', False),
            'followup': evaluation.get('followup', ''),
            'tip': evaluation.get('tip', ''),
            'skipped': False
        })
        session['hr_answers']       = hr_answers
        session['hr_current_index'] = index + 1

        return jsonify({'evaluation': evaluation, 'next_index': index + 1, 'total': len(questions)})
    except Exception as e:
        return jsonify({'error': str(e)}), 500


@app.route('/api/skip-hr-question', methods=['POST'])
def skip_hr_question():
    questions  = session.get('hr_questions', [])
    index      = session.get('hr_current_index', 0)
    if index >= len(questions): return jsonify({'done': True})
    q          = questions[index]
    hr_answers = session.get('hr_answers', [])
    hr_answers.append({'question_index': index, 'category': q.get('category', 'General'),
        'question': q['question'], 'answer': '', 'score': 0, 'verdict': 'Skipped',
        'strengths': '', 'improvements': '', 'star_used': False,
        'followup': '', 'tip': '', 'skipped': True})
    session['hr_answers']       = hr_answers
    session['hr_current_index'] = index + 1
    return jsonify({'next_index': index + 1, 'total': len(questions)})


# ─────────────────────────────────────────
#  RESULTS APIs
# ─────────────────────────────────────────

@app.route('/api/get-results', methods=['GET'])
def get_results():
    answers    = session.get('answers', [])
    hr_answers = session.get('hr_answers', [])
    questions  = session.get('questions', [])
    if not answers and not hr_answers:
        return jsonify({'empty': True})
    return jsonify({
        'empty': False, 'answers': answers, 'hr_answers': hr_answers,
        'total_questions': len(questions), 'role': session.get('role', 'Developer'),
        'name': session.get('name', 'Candidate'), 'difficulty': session.get('difficulty', 'medium'),
        'skills': session.get('skills', []), 'company': session.get('hr_company', '')
    })


@app.route('/api/get-suggestions', methods=['GET'])
def get_suggestions():
    try:    
        answers    = session.get('answers', [])
        hr_answers = session.get('hr_answers', [])
        if not answers and not hr_answers:
            return jsonify({'suggestions': []})

        skill_scores = {}
        for a in answers:
            if not a['skipped']:
                sk = a['skill']
                if sk not in skill_scores: skill_scores[sk] = []
                skill_scores[sk].append(a['score'])

        hr_scores = {}
        for a in hr_answers:
            if not a['skipped']:
                cat = a['category']
                if cat not in hr_scores: hr_scores[cat] = []
                hr_scores[cat].append(a['score'])

        tech_text = ', '.join([f"{sk}: {sum(v)/len(v):.1f}/10" for sk, v in skill_scores.items()])
        hr_text   = ', '.join([f"{cat}: {sum(v)/len(v):.1f}/10" for cat, v in hr_scores.items()])

        system = "You are a career coach. Respond ONLY with valid JSON."
        user = f"""Performance:
Technical: {tech_text or 'N/A'}
HR: {hr_text or 'N/A'}

Give improvement tips for areas below 8.

Respond with ONLY this JSON:
{{
  "suggestions": [
    {{
      "area": "Python",
      "type": "technical",
      "score": 5.5,
      "tip": "Specific actionable advice.",
      "resource": "Specific resource."
    }}
  ],
  "overall_feedback": "2-3 sentence overall assessment."
}}

type is technical or hr. Max 6 suggestions."""

        raw    = call_groq(system, user)
        result = parse_json(raw)
        return jsonify(result)
    except Exception as e:
        return jsonify({'suggestions': [], 'error': str(e)})


# ─────────────────────────────────────────
#  APTITUDE TEST APIs
# ─────────────────────────────────────────

@app.route('/api/generate-aptitude', methods=['POST'])
def generate_aptitude():
    try:
        data       = request.get_json()
        q_count    = int(data.get('q_count', 20))
        difficulty = data.get('difficulty', 'medium')
        topic_mix  = data.get('topic_mix', 'all')

        # Topic distribution
        if topic_mix == 'quant':
            distribution = {'quant': q_count, 'logical': 0, 'verbal': 0}
        elif topic_mix == 'logical':
            distribution = {'quant': 0, 'logical': q_count, 'verbal': 0}
        elif topic_mix == 'verbal':
            distribution = {'quant': 0, 'logical': 0, 'verbal': q_count}
        else:
            per = q_count // 3
            extra = q_count % 3
            distribution = {
                'quant'  : per + (1 if extra > 0 else 0),
                'logical': per + (1 if extra > 1 else 0),
                'verbal' : per
            }

        topic_info = {
            'quant'  : {'name': 'Quantitative Aptitude',
                        'topics': 'Speed and Time, Distance, Profit and Loss, Percentages, Ratio and Proportion, Simple and Compound Interest, Work and Time, Ages, Averages, Number Systems'},
            'logical': {'name': 'Logical Reasoning',
                        'topics': 'Number Series, Letter Series, Coding-Decoding, Blood Relations, Directions, Syllogisms, Analogies, Odd One Out, Seating Arrangement, Calendar and Clocks'},
            'verbal' : {'name': 'Verbal Ability',
                        'topics': 'Synonyms, Antonyms, Fill in the Blanks, Sentence Correction, Reading Comprehension, Idioms and Phrases, One Word Substitution, Spelling Errors'}
        }

        diff_desc = {
            'easy'  : 'basic straightforward questions, simple one-step calculations',
            'medium': 'moderate difficulty, two-step calculations, campus placement level',
            'hard'  : 'complex multi-step problems, product company level difficulty'
        }

        all_questions = []

        for topic, count in distribution.items():
            if count == 0:
                continue

            info   = topic_info[topic]
            system = "You are an aptitude test expert. Generate MCQ questions. Respond ONLY with valid JSON."
            user   = f"""Generate exactly {count} {difficulty}-level {info['name']} MCQ questions.
Topics to cover: {info['topics']}
Difficulty description: {diff_desc.get(difficulty, 'moderate')}

Respond with ONLY this JSON (no markdown):
{{
  "questions": [
    {{
      "topic": "{topic}",
      "question": "If a train travels 60 km in 1 hour, how far will it travel in 2.5 hours?",
      "options": ["120 km", "150 km", "180 km", "200 km"],
      "correct_index": 1,
      "solution": "Distance = Speed x Time = 60 x 2.5 = 150 km",
      "difficulty": "{difficulty}"
    }}
  ]
}}

Rules:
- Generate exactly {count} questions
- Each question must have exactly 4 options
- correct_index is 0-based (0=A, 1=B, 2=C, 3=D)
- Solution must clearly explain how to solve step by step
- Questions must be unique and not repetitive"""

            raw    = call_groq(system, user, max_tokens=3000)
            result = parse_json(raw)
            all_questions.extend(result.get('questions', []))

        random.shuffle(all_questions)
        return jsonify({'questions': all_questions, 'total': len(all_questions)})

    except Exception as e:
        return jsonify({'error': str(e)}), 500


# ─────────────────────────────────────────
#  MISC
# ─────────────────────────────────────────

@app.route('/api/clear-session', methods=['POST'])
def clear_session_route():
    session.clear()
    return jsonify({'ok': True})


if __name__ == '__main__':
    app.run(debug=True, port=5000)