import json
import re
import uuid
from datetime import datetime
from typing import Any, Dict, List, Optional

from sqlalchemy.orm import Session

from app.ai.providers.factory import get_model_provider
from app.models.communication_practice import (
    CommunicationPracticeAttempt,
    CommunicationPracticeSession,
    CommunicationProgressSnapshot,
)
from app.models.github_repository import GitHubRepository
from app.models.project_builder import (
    ProjectWorkspace,
)
from app.models.user import User
from app.schemas.communication_practice import (
    AICommunicationFeedback,
    AudioUploadResponse,
    CommunicationPracticeQuestion,
    CommunicationPracticeSessionCreateRequest,
    CommunicationPracticeAttemptCreateRequest,
    ProjectPresentationQuestionRequest,
    SpeechAnalysisRequest,
    SpeechAnalysisResponse,
    SpeechMetrics,
    TranscribeAudioRequest,
    TranscribeAudioResponse,
    COMMUNICATION_CATEGORIES,
)


QUESTION_BANK = {
    "self_introduction": [
        {
            "question_id": "si_001",
            "question": "Tell me about yourself and your background in 2 minutes.",
            "difficulty": "easy",
            "expected_duration_seconds": 120,
            "guidance_points": [
                "Start with your current role and key expertise",
                "Highlight 2-3 most relevant achievements",
                "Connect your background to the target role",
                "Keep it concise and structured",
            ],
            "evaluation_criteria": {
                "structure": "Clear beginning, middle, end with logical flow",
                "relevance": "Focuses on experience relevant to target role",
                "conciseness": "Stays within time limit without rushing",
            },
        },
        {
            "question_id": "si_002",
            "question": "Walk me through your resume highlighting your technical journey.",
            "difficulty": "medium",
            "expected_duration_seconds": 180,
            "guidance_points": [
                "Chronological or thematic structure",
                "Emphasize growth and progression",
                "Connect projects to skills acquired",
                "Mention key technologies at each stage",
            ],
            "evaluation_criteria": {
                "structure": "Logical progression through career stages",
                "technical_depth": "Shows increasing complexity of work",
                "relevance": "Highlights skills matching target role",
            },
        },
        {
            "question_id": "si_003",
            "question": "What is your greatest professional achievement and why?",
            "difficulty": "medium",
            "expected_duration_seconds": 90,
            "guidance_points": [
                "Use STAR method (Situation, Task, Action, Result)",
                "Quantify impact with metrics",
                "Explain your specific contribution",
                "Show reflection on what you learned",
            ],
            "evaluation_criteria": {
                "star_structure": "Clear situation, task, action, result",
                "impact_clarity": "Measurable outcomes stated",
                "personal_ownership": "Your role is distinct from team's",
            },
        },
    ],
    "project_explanation": [
        {
            "question_id": "pe_001",
            "question": "Explain your most significant project as if to a non-technical stakeholder.",
            "difficulty": "medium",
            "expected_duration_seconds": 180,
            "guidance_points": [
                "Start with the problem and why it mattered",
                "Avoid jargon; use analogies",
                "Describe the solution at a high level",
                "End with business impact/results",
            ],
            "evaluation_criteria": {
                "accessibility": "Understandable by non-technical audience",
                "problem_clarity": "Business problem clearly stated",
                "impact_focus": "Results and value emphasized",
            },
        },
        {
            "question_id": "pe_002",
            "question": "Describe the architecture and key technical decisions of your project.",
            "difficulty": "hard",
            "expected_duration_seconds": 240,
            "guidance_points": [
                "Draw the system boundaries and components",
                "Explain trade-offs for each major decision",
                "Discuss scalability, reliability, maintainability",
                "Mention technologies and why they were chosen",
            ],
            "evaluation_criteria": {
                "architecture_clarity": "System components and interactions clear",
                "tradeoff_analysis": "Pros/cons of decisions articulated",
                "technical_depth": "Shows understanding of implications",
            },
        },
        {
            "question_id": "pe_003",
            "question": "What was the biggest technical challenge in your project and how did you solve it?",
            "difficulty": "hard",
            "expected_duration_seconds": 180,
            "guidance_points": [
                "Describe the challenge specifically",
                "Walk through your debugging/investigation process",
                "Explain the solution and alternatives considered",
                "Share lessons learned and preventive measures",
            ],
            "evaluation_criteria": {
                "problem_specificity": "Challenge is concrete and well-defined",
                "process_rigor": "Systematic approach to solving",
                "reflection": "Learning and future prevention discussed",
            },
        },
    ],
    "hr_communication": [
        {
            "question_id": "hr_001",
            "question": "Why do you want to work at our company?",
            "difficulty": "easy",
            "expected_duration_seconds": 90,
            "guidance_points": [
                "Research the company's mission, products, culture",
                "Connect to your values and career goals",
                "Be specific, not generic",
                "Show genuine enthusiasm",
            ],
            "evaluation_criteria": {
                "research_evidence": "Specific company knowledge demonstrated",
                "alignment": "Values and goals clearly connected",
                "authenticity": "Genuine interest comes through",
            },
        },
        {
            "question_id": "hr_002",
            "question": "Describe a time you had a conflict with a colleague and how you resolved it.",
            "difficulty": "medium",
            "expected_duration_seconds": 120,
            "guidance_points": [
                "Use STAR method",
                "Focus on your actions, not the other person's faults",
                "Show empathy and active listening",
                "Emphasize the positive outcome",
            ],
            "evaluation_criteria": {
                "star_structure": "Complete STAR framework used",
                "emotional_intelligence": "Empathy and collaboration shown",
                "resolution_focus": "Constructive outcome achieved",
            },
        },
        {
            "question_id": "hr_003",
            "question": "Where do you see yourself in 5 years?",
            "difficulty": "easy",
            "expected_duration_seconds": 90,
            "guidance_points": [
                "Show ambition balanced with realism",
                "Connect to the role and company growth",
                "Mention skill development goals",
                "Avoid saying you want the interviewer's job",
            ],
            "evaluation_criteria": {
                "goal_clarity": "Specific, achievable career vision",
                "role_alignment": "Growth path fits the position",
                "learning_mindset": "Continuous development emphasized",
            },
        },
    ],
    "technical_explanation": [
        {
            "question_id": "te_001",
            "question": "Explain how a hash map works internally and its time complexities.",
            "difficulty": "medium",
            "expected_duration_seconds": 120,
            "guidance_points": [
                "Cover array, hash function, buckets",
                "Explain collision handling (chaining vs open addressing)",
                "State average vs worst case complexities",
                "Mention load factor and resizing",
            ],
            "evaluation_criteria": {
                "technical_accuracy": "Correct internals described",
                "complexity_clarity": "Time/space complexities stated correctly",
                "tradeoff_awareness": "Collision methods compared",
            },
        },
        {
            "question_id": "te_002",
            "question": "How would you design a rate limiter for an API?",
            "difficulty": "hard",
            "expected_duration_seconds": 180,
            "guidance_points": [
                "Define requirements (requests per window, distributed?)",
                "Compare algorithms (token bucket, sliding window, fixed window)",
                "Discuss storage (Redis, in-memory, database)",
                "Address edge cases: burst traffic, clock skew",
            ],
            "evaluation_criteria": {
                "requirements_clarity": "Scope and constraints defined",
                "algorithm_knowledge": "Multiple approaches compared",
                "systems_thinking": "Distributed considerations addressed",
            },
        },
        {
            "question_id": "te_003",
            "question": "Explain the difference between SQL and NoSQL databases and when to use each.",
            "difficulty": "medium",
            "expected_duration_seconds": 120,
            "guidance_points": [
                "Cover ACID vs BASE, schema flexibility",
                "Discuss query patterns and relationships",
                "Give concrete use cases for each",
                "Mention hybrid approaches",
            ],
            "evaluation_criteria": {
                "conceptual_clarity": "Core differences well explained",
                "use_case_specificity": "Concrete scenarios for each",
                "balanced_view": "Neither presented as universally better",
            },
        },
    ],
    "general_speaking": [
        {
            "question_id": "gs_001",
            "question": "Describe your daily routine as a software engineer.",
            "difficulty": "easy",
            "expected_duration_seconds": 90,
            "guidance_points": [
                "Include coding, meetings, reviews, learning",
                "Show time management and prioritization",
                "Mention collaboration and communication",
                "Highlight problem-solving moments",
            ],
            "evaluation_criteria": {
                "completeness": "Covers key aspects of the role",
                "organization": "Logical flow through the day",
                "realism": "Reflects actual engineering work",
            },
        },
        {
            "question_id": "gs_002",
            "question": "Explain a complex technical concept you recently learned to a junior developer.",
            "difficulty": "medium",
            "expected_duration_seconds": 120,
            "guidance_points": [
                "Start with the 'why' before the 'how'",
                "Use analogies and concrete examples",
                "Check for understanding",
                "Provide resources for deeper learning",
            ],
            "evaluation_criteria": {
                "pedagogical_skill": "Teaching approach is effective",
                "concept_mastery": "You truly understand the topic",
                "empathy": "Tailored to junior level",
            },
        },
        {
            "question_id": "gs_003",
            "question": "Tell me about a time you had to learn a new technology quickly.",
            "difficulty": "medium",
            "expected_duration_seconds": 120,
            "guidance_points": [
                "Describe the context and urgency",
                "Explain your learning strategy",
                "Share how you applied it",
                "Reflect on what worked/didn't",
            ],
            "evaluation_criteria": {
                "learning_agility": "Effective self-directed learning shown",
                "practical_application": "Knowledge applied to real work",
                "metacognition": "Reflection on learning process",
            },
        },
    ],
    "presentation_practice": [
        {
            "question_id": "pp_001",
            "question": "Give a 3-minute presentation on a technical topic of your choice.",
            "difficulty": "medium",
            "expected_duration_seconds": 180,
            "guidance_points": [
                "Clear agenda and structure upfront",
                "Engaging opening with a hook",
                "Logical flow with signposting",
                "Memorable conclusion with call to action",
            ],
            "evaluation_criteria": {
                "structure": "Clear introduction, body, conclusion",
                "engagement": "Hooks audience and maintains interest",
                "delivery": "Paced well with vocal variety",
            },
        },
        {
            "question_id": "pp_002",
            "question": "Present your project as if pitching to investors.",
            "difficulty": "hard",
            "expected_duration_seconds": 240,
            "guidance_points": [
                "Problem-solution fit clearly articulated",
                "Market opportunity and differentiation",
                "Technical feasibility and moat",
                "Business model and traction",
            ],
            "evaluation_criteria": {
                "persuasiveness": "Compelling narrative and evidence",
                "business_acumen": "Market and model understanding",
                "technical_credibility": "Feasibility convincingly shown",
            },
        },
        {
            "question_id": "pp_003",
            "question": "Deliver a technical demo walkthrough of your project.",
            "difficulty": "medium",
            "expected_duration_seconds": 180,
            "guidance_points": [
                "Set context: what the user sees and why",
                "Walk through key user flows",
                "Highlight non-obvious technical achievements",
                "Address error handling and edge cases",
            ],
            "evaluation_criteria": {
                "demo_clarity": "Flow is easy to follow",
                "technical_highlights": "Impressive elements surfaced",
                "thoroughness": "Edge cases and errors addressed",
            },
        },
    ],
}


FILLER_WORDS = {
    "en": ["um", "uh", "er", "ah", "like", "you know", "so", "actually", "basically", "literally", "i mean", "sort of", "kind of", "just", "well", "okay", "right"],
    "ta": ["அதாவது", "அப்படி", "சரி", "நிதானம்", "என்னவெனில்"],
    "hi": ["मतलब", "वैसे", "असल में", "कुछ ऐसे", "हम्म"],
    "tanglish": ["um", "uh", "er", "ah", "like", "you know", "so", "actually", "basically", "matlab", "vese", "hmm", "okay", "right", "seri", "appadi"],
}


def analyze_speech_metrics(
    transcription: str,
    audio_duration_seconds: Optional[float],
    language: str = "en",
) -> SpeechMetrics:
    if not transcription:
        return SpeechMetrics()

    words = transcription.split()
    word_count = len(words)
    sentences = re.split(r"[.!?]+", transcription)
    sentence_count = len([s for s in sentences if s.strip()])

    speaking_speed_wpm = None
    if audio_duration_seconds and audio_duration_seconds > 0:
        speaking_speed_wpm = (word_count / audio_duration_seconds) * 60

    lang_fillers = FILLER_WORDS.get(language.lower(), FILLER_WORDS["en"])
    text_lower = transcription.lower()
    filler_words_found = []
    filler_word_count = 0
    for filler in lang_fillers:
        pattern = r"\b" + re.escape(filler) + r"\b"
        matches = re.findall(pattern, text_lower)
        if matches:
            filler_words_found.extend(matches)
            filler_word_count += len(matches)

    pause_count = transcription.count("...") + transcription.count("..") + max(0, sentence_count - 1)
    pause_patterns = []
    if "..." in transcription:
        pause_patterns.append({"type": "long_pause", "count": transcription.count("...")})

    return SpeechMetrics(
        speaking_speed_wpm=round(speaking_speed_wpm, 1) if speaking_speed_wpm else None,
        filler_word_count=filler_word_count,
        filler_words=list(set(filler_words_found)),
        pause_count=pause_count,
        pause_patterns=pause_patterns,
        sentence_count=sentence_count,
        word_count=word_count,
        completeness_score=None,
        relevance_score=None,
        clarity_score=None,
        organization_score=None,
        overall_score=None,
    )


async def generate_ai_feedback(
    transcription: str,
    question: str,
    category: str,
    speech_metrics: SpeechMetrics,
    language: str = "en",
) -> AICommunicationFeedback:
    provider = get_model_provider()

    metrics_summary = f"""
Speaking Speed: {speech_metrics.speaking_speed_wpm} WPM
Filler Words: {speech_metrics.filler_word_count} ({', '.join(speech_metrics.filler_words) if speech_metrics.filler_words else 'none'})
Pause Count: {speech_metrics.pause_count}
Sentences: {speech_metrics.sentence_count}
Words: {speech_metrics.word_count}
"""

    system_prompt = f"""You are an expert Communication Coach for software engineers preparing for interviews.
Analyze the candidate's spoken response to the question below and provide concise, actionable feedback.

Question Category: {category}
Question: {question}
Candidate's Transcription: {transcription}
Speech Metrics: {metrics_summary}

Provide feedback in JSON format with these fields:
- strengths: array of 2-3 specific things done well
- improvement_areas: array of 2-3 specific areas to improve
- specific_examples: array of objects with "transcript_excerpt" and "observation"
- suggested_improved_answer: a model answer demonstrating improvements
- practical_exercises: array of 2-3 concrete practice exercises
- next_practice_recommendation: specific suggestion for next practice session

Be honest but encouraging. Distinguish between objectively measurable speech patterns (speed, fillers, pauses) and qualitative content feedback.
"""

    try:
        response = provider.generate_text(
            system_prompt=system_prompt,
            user_message="Analyze this response and provide structured feedback.",
            max_completion_tokens=1500,
        )
        content = getattr(response, "content", None) or getattr(response, "text", None) or str(response)
        content = content.strip()
        if content.startswith("```"):
            content = content.split("\n", 1)[1] if "\n" in content else content
            if content.endswith("```"):
                content = content[:-3]
        feedback_data = json.loads(content)
        return AICommunicationFeedback(**feedback_data)
    except Exception as e:
        return AICommunicationFeedback(
            strengths=["Completed the practice attempt"],
            improvement_areas=["Continue practicing to build fluency"],
            specific_examples=[],
            suggested_improved_answer=None,
            practical_exercises=[
                "Record yourself answering the same question again",
                "Practice with a timer to improve pacing",
            ],
            next_practice_recommendation="Retry this question focusing on reducing filler words",
        )


def calculate_scores(
    transcription: str,
    question: str,
    category: str,
    speech_metrics: SpeechMetrics,
    ai_feedback: AICommunicationFeedback,
) -> Dict[str, float]:
    scores = {}

    if speech_metrics.speaking_speed_wpm:
        if 130 <= speech_metrics.speaking_speed_wpm <= 160:
            scores["clarity"] = 9.0
        elif 110 <= speech_metrics.speaking_speed_wpm <= 180:
            scores["clarity"] = 7.0
        else:
            scores["clarity"] = 5.0
    else:
        scores["clarity"] = 6.0

    if speech_metrics.filler_word_count is not None:
        filler_rate = speech_metrics.filler_word_count / max(speech_metrics.word_count, 1)
        if filler_rate < 0.02:
            scores["clarity"] = min(scores.get("clarity", 6.0) + 1, 10)
        elif filler_rate > 0.08:
            scores["clarity"] = max(scores.get("clarity", 6.0) - 2, 1)

    scores["organization"] = 7.0 if speech_metrics.sentence_count and speech_metrics.sentence_count >= 3 else 5.0

    q_words = set(re.findall(r"\b[a-zA-Z]{3,}\b", question.lower()))
    a_words = set(re.findall(r"\b[a-zA-Z]{3,}\b", transcription.lower()))
    overlap = len(q_words.intersection(a_words)) / max(len(q_words), 1)
    scores["relevance"] = min(max(overlap * 10, 3), 10)

    completeness_indicators = len(ai_feedback.strengths) + len(ai_feedback.improvement_areas)
    scores["completeness"] = min(max(completeness_indicators * 1.5, 4), 9)

    # Technical accuracy score - only for technical categories
    technical_categories = {"technical_explanation", "project_explanation"}
    if category in technical_categories:
        # Use AI feedback to assess technical accuracy based on content quality
        # This is a proxy - in production, you'd want a more rigorous technical evaluation
        technical_indicators = 0
        feedback_text = " ".join(ai_feedback.strengths + ai_feedback.improvement_areas).lower()
        technical_keywords = ["algorithm", "complexity", "architecture", "database", "api", "design pattern", 
                             "scalability", "concurrency", "consistency", "trade-off", "latency", "throughput"]
        for kw in technical_keywords:
            if kw in feedback_text or kw in transcription.lower():
                technical_indicators += 1
        scores["technical_accuracy"] = min(max(technical_indicators * 1.5, 4), 10)
    else:
        # For non-technical categories, technical accuracy is not applicable
        scores["technical_accuracy"] = None

    score_values = [v for v in scores.values() if v is not None]
    scores["overall"] = round(sum(score_values) / len(score_values), 1) if score_values else 5.0

    return scores


async def analyze_speech(
    request: SpeechAnalysisRequest,
) -> SpeechAnalysisResponse:
    speech_metrics = analyze_speech_metrics(
        request.transcription,
        request.audio_duration_seconds,
        request.language,
    )

    ai_feedback = await generate_ai_feedback(
        request.transcription,
        request.question or "",
        request.category or "general_speaking",
        speech_metrics,
        request.language,
    )

    scores = calculate_scores(
        request.transcription,
        request.question or "",
        request.category or "general_speaking",
        speech_metrics,
        ai_feedback,
    )

    speech_metrics.completeness_score = scores.get("completeness")
    speech_metrics.relevance_score = scores.get("relevance")
    speech_metrics.clarity_score = scores.get("clarity")
    speech_metrics.organization_score = scores.get("organization")
    speech_metrics.technical_accuracy_score = scores.get("technical_accuracy")
    speech_metrics.overall_score = scores.get("overall")

    return SpeechAnalysisResponse(
        speech_metrics=speech_metrics,
        ai_feedback=ai_feedback,
    )


async def transcribe_audio(
    request: TranscribeAudioRequest,
) -> TranscribeAudioResponse:
    """Transcribe audio file to text using speech-to-text provider."""
    provider = get_model_provider()
    
    try:
        transcription = provider.transcribe_audio(
            audio_file_path=request.audio_file_path,
            language=request.language,
            prompt=request.prompt,
        )
        return TranscribeAudioResponse(
            transcription=transcription,
            language=request.language,
        )
    except Exception as e:
        # Return error response with empty transcription
        return TranscribeAudioResponse(
            transcription="",
            language=request.language,
        )


def get_questions_for_category(category: str, language: str = "en") -> List[CommunicationPracticeQuestion]:
    questions_data = QUESTION_BANK.get(category, QUESTION_BANK["general_speaking"])
    return [
        CommunicationPracticeQuestion(
            question_id=q["question_id"],
            question=q["question"],
            category=category,
            language=language,
            difficulty=q["difficulty"],
            expected_duration_seconds=q["expected_duration_seconds"],
            guidance_points=q["guidance_points"],
            evaluation_criteria=q["evaluation_criteria"],
        )
        for q in questions_data
    ]


def get_next_question_id(category: str, attempted_question_ids: List[str]) -> Optional[str]:
    questions_data = QUESTION_BANK.get(category, QUESTION_BANK["general_speaking"])
    for q in questions_data:
        if q["question_id"] not in attempted_question_ids:
            return q["question_id"]
    return questions_data[0]["question_id"] if questions_data else None


async def generate_project_presentation_questions(
    request: ProjectPresentationQuestionRequest,
    db: Session,
    current_user: User,
) -> List[CommunicationPracticeQuestion]:
    questions = []
    project_context = {}

    if request.project_id:
        project = db.query(ProjectWorkspace).filter(ProjectWorkspace.id == request.project_id, ProjectWorkspace.user_id == current_user.id).first()
        if project:
            project_context = {
                "project_id": project.id,
                "title": project.title,
                "description": project.description,
                "tech_stack": project.tech_stack,
                "github_repo_url": project.github_repo_url,
            }
            questions.extend([
                CommunicationPracticeQuestion(
                    question_id=f"proj_{project.id}_001",
                    question=f"Explain the problem that '{project.title}' solves and why it matters.",
                    category="project_explanation",
                    language=request.language,
                    difficulty="medium",
                    expected_duration_seconds=120,
                    guidance_points=[
                        "State the problem clearly in 1-2 sentences",
                        "Explain who has this problem and why it's painful",
                        "Describe your solution at a high level",
                        "Mention the impact or results achieved",
                    ],
                    evaluation_criteria={
                        "problem_clarity": "Problem is specific and well-articulated",
                        "solution_relevance": "Solution directly addresses the problem",
                        "impact_evidence": "Results or potential impact mentioned",
                    },
                ),
                CommunicationPracticeQuestion(
                    question_id=f"proj_{project.id}_002",
                    question=f"Walk me through the architecture of '{project.title}' and your key technical decisions.",
                    category="project_explanation",
                    language=request.language,
                    difficulty="hard",
                    expected_duration_seconds=180,
                    guidance_points=[
                        "Draw system boundaries and major components",
                        "Explain data flow between components",
                        "Justify 2-3 key technology choices",
                        "Discuss trade-offs (consistency vs availability, etc.)",
                    ],
                    evaluation_criteria={
                        "architecture_clarity": "Components and interactions clearly described",
                        "decision_rationale": "Technical choices justified with trade-offs",
                        "scalability_awareness": "Growth and failure scenarios considered",
                    },
                ),
                CommunicationPracticeQuestion(
                    question_id=f"proj_{project.id}_003",
                    question=f"What was the most challenging technical problem in '{project.title}' and how did you solve it?",
                    category="project_explanation",
                    language=request.language,
                    difficulty="hard",
                    expected_duration_seconds=180,
                    guidance_points=[
                        "Describe the specific challenge with context",
                        "Explain your investigation and debugging process",
                        "Detail the solution and alternatives considered",
                        "Share lessons learned and preventive measures",
                    ],
                    evaluation_criteria={
                        "problem_specificity": "Challenge is concrete and well-scoped",
                        "process_rigor": "Systematic problem-solving approach",
                        "reflection_depth": "Learning and future improvements articulated",
                    },
                ),
            ])

    if request.repository_id:
        repo = db.query(GitHubRepository).filter(GitHubRepository.id == request.repository_id, GitHubRepository.user_id == current_user.id).first()
        if repo:
            project_context["repository"] = {
                "id": repo.id,
                "name": repo.name,
                "description": repo.description,
                "language": repo.language,
                "stars": repo.stars,
            }
            if not request.project_id:
                questions.extend([
                    CommunicationPracticeQuestion(
                        question_id=f"repo_{repo.id}_001",
                        question=f"Explain the purpose and architecture of your GitHub repository '{repo.name}'.",
                        category="project_explanation",
                        language=request.language,
                        difficulty="medium",
                        expected_duration_seconds=120,
                        guidance_points=[
                            "What problem does this repository solve?",
                            "High-level architecture and key components",
                            "Main technologies and frameworks used",
                            "Your specific contributions if collaborative",
                        ],
                        evaluation_criteria={
                            "purpose_clarity": "Repository purpose clearly stated",
                            "architecture_understanding": "Components and flow described",
                            "contribution_ownership": "Your role is clear",
                        },
                    ),
                ])

    focus_questions = {
        "problem_explanation": CommunicationPracticeQuestion(
            question_id="focus_problem",
            question="Explain the core problem your project addresses as if to a non-technical stakeholder.",
            category="project_explanation",
            language=request.language,
            difficulty="medium",
            expected_duration_seconds=90,
            guidance_points=["Problem statement in plain language", "Who is affected and how", "Why existing solutions fall short", "Your unique approach"],
            evaluation_criteria={"accessibility": "Non-technical audience can understand", "problem_depth": "Root cause identified"},
        ),
        "architecture_explanation": CommunicationPracticeQuestion(
            question_id="focus_arch",
            question="Describe your system's architecture and the reasoning behind your major design choices.",
            category="project_explanation",
            language=request.language,
            difficulty="hard",
            expected_duration_seconds=180,
            guidance_points=["Component diagram walkthrough", "Data flow and API contracts", "Trade-offs for each major decision", "Scalability and failure handling"],
            evaluation_criteria={"architecture_clarity": "Structure is easy to visualize", "tradeoff_analysis": "Decisions justified with pros/cons"},
        ),
        "technology_choices": CommunicationPracticeQuestion(
            question_id="focus_tech",
            question="Justify your key technology choices and discuss alternatives you considered.",
            category="technical_explanation",
            language=request.language,
            difficulty="medium",
            expected_duration_seconds=120,
            guidance_points=["Primary language/framework and why", "Database choice rationale", "Infrastructure/cloud decisions", "Libraries/tools that saved time"],
            evaluation_criteria={"decision_rationale": "Choices backed by concrete reasons", "alternative_awareness": "Other options evaluated"},
        ),
        "implementation_details": CommunicationPracticeQuestion(
            question_id="focus_impl",
            question="Walk me through the implementation of your project's most complex feature.",
            category="technical_explanation",
            language=request.language,
            difficulty="hard",
            expected_duration_seconds=180,
            guidance_points=["Feature scope and requirements", "Algorithm/approach details", "Edge cases handled", "Testing and validation approach"],
            evaluation_criteria={"technical_depth": "Implementation details are specific", "edge_case_thinking": "Failure modes addressed"},
        ),
        "challenges_solutions": CommunicationPracticeQuestion(
            question_id="focus_challenges",
            question="What were the biggest challenges in your project and how did you overcome them?",
            category="project_explanation",
            language=request.language,
            difficulty="hard",
            expected_duration_seconds=180,
            guidance_points=["Specific technical challenges", "Root cause analysis process", "Solution evolution and iterations", "Metrics showing resolution"],
            evaluation_criteria={"problem_specificity": "Challenges are concrete", "resolution_evidence": "Solution effectiveness demonstrated"},
        ),
        "technical_clarity": CommunicationPracticeQuestion(
            question_id="focus_clarity",
            question="Explain a complex technical concept from your project to a junior engineer.",
            category="technical_explanation",
            language=request.language,
            difficulty="medium",
            expected_duration_seconds=120,
            guidance_points=["Concept broken into digestible parts", "Analogy or visual metaphor used", "Why it matters in context", "Common misconceptions addressed"],
            evaluation_criteria={"pedagogical_skill": "Teaching approach is effective", "concept_mastery": "Deep understanding shown"},
        ),
    }

    for focus in request.focus_areas:
        if focus in focus_questions:
            questions.append(focus_questions[focus])

    return questions


def create_practice_session(
    db: Session,
    user_id: int,
    request: CommunicationPracticeSessionCreateRequest,
) -> CommunicationPracticeSession:
    session = CommunicationPracticeSession(
        user_id=user_id,
        category=request.category,
        language=request.language,
        status="in_progress",
    )
    db.add(session)
    db.commit()
    db.refresh(session)
    return session


def get_practice_session(
    db: Session,
    user_id: int,
    session_id: int,
) -> Optional[CommunicationPracticeSession]:
    return db.query(CommunicationPracticeSession).filter(
        CommunicationPracticeSession.id == session_id,
        CommunicationPracticeSession.user_id == user_id,
    ).first()


def get_user_practice_sessions(
    db: Session,
    user_id: int,
    limit: int = 50,
    offset: int = 0,
) -> List[CommunicationPracticeSession]:
    return db.query(CommunicationPracticeSession).filter(
        CommunicationPracticeSession.user_id == user_id,
    ).order_by(CommunicationPracticeSession.created_at.desc()).limit(limit).offset(offset).all()


def create_practice_attempt(
    db: Session,
    user_id: int,
    request: CommunicationPracticeAttemptCreateRequest,
    transcription: str,
    speech_metrics: SpeechMetrics,
    ai_feedback: AICommunicationFeedback,
    scores: Dict[str, float],
    question_text: str,
) -> CommunicationPracticeAttempt:
    attempt = CommunicationPracticeAttempt(
        session_id=request.session_id,
        user_id=user_id,
        question=question_text,
        question_id=request.question_id,
        transcription=transcription,
        audio_duration_seconds=request.audio_duration_seconds,
        audio_file_path=request.audio_file_path,
        audio_file_size=request.audio_file_size,
        speaking_speed_wpm=speech_metrics.speaking_speed_wpm,
        filler_word_count=speech_metrics.filler_word_count,
        filler_words=speech_metrics.filler_words,
        pause_count=speech_metrics.pause_count,
        pause_patterns=speech_metrics.pause_patterns,
        sentence_count=speech_metrics.sentence_count,
        word_count=speech_metrics.word_count,
        completeness_score=scores.get("completeness"),
        relevance_score=scores.get("relevance"),
        clarity_score=scores.get("clarity"),
        organization_score=scores.get("organization"),
        technical_accuracy_score=scores.get("technical_accuracy"),
        overall_score=scores.get("overall"),
        ai_feedback=ai_feedback.model_dump() if ai_feedback else None,
        strengths=ai_feedback.strengths if ai_feedback else None,
        improvement_areas=ai_feedback.improvement_areas if ai_feedback else None,
        suggested_answer=ai_feedback.suggested_improved_answer if ai_feedback else None,
        practical_exercises=ai_feedback.practical_exercises if ai_feedback else None,
        next_recommendation=ai_feedback.next_practice_recommendation if ai_feedback else None,
    )
    db.add(attempt)
    db.commit()
    db.refresh(attempt)
    return attempt


def get_session_attempts(
    db: Session,
    user_id: int,
    session_id: int,
) -> List[CommunicationPracticeAttempt]:
    return db.query(CommunicationPracticeAttempt).filter(
        CommunicationPracticeAttempt.session_id == session_id,
        CommunicationPracticeAttempt.user_id == user_id,
    ).order_by(CommunicationPracticeAttempt.created_at.asc()).all()


def update_session_status(
    db: Session,
    session_id: int,
    user_id: int,
    status: str,
) -> Optional[CommunicationPracticeSession]:
    session = db.query(CommunicationPracticeSession).filter(
        CommunicationPracticeSession.id == session_id,
        CommunicationPracticeSession.user_id == user_id,
    ).first()
    if session:
        session.status = status
        if status == "completed":
            session.completed_at = datetime.utcnow()
        db.commit()
        db.refresh(session)
    return session


def update_progress_snapshot(
    db: Session,
    user_id: int,
) -> CommunicationProgressSnapshot:
    attempts = db.query(CommunicationPracticeAttempt).filter(
        CommunicationPracticeAttempt.user_id == user_id,
    ).all()

    if not attempts:
        return None

    total_attempts = len(attempts)
    sessions = db.query(CommunicationPracticeSession).filter(
        CommunicationPracticeSession.user_id == user_id,
    ).count()

    speeds = [a.speaking_speed_wpm for a in attempts if a.speaking_speed_wpm]
    filler_rates = []
    for a in attempts:
        if a.filler_word_count is not None and a.word_count and a.word_count > 0:
            filler_rates.append(a.filler_word_count / a.word_count)

    avg_speed = sum(speeds) / len(speeds) if speeds else None
    avg_filler_rate = sum(filler_rates) / len(filler_rates) if filler_rates else None

    completeness_scores = [a.completeness_score for a in attempts if a.completeness_score]
    relevance_scores = [a.relevance_score for a in attempts if a.relevance_score]
    clarity_scores = [a.clarity_score for a in attempts if a.clarity_score]
    organization_scores = [a.organization_score for a in attempts if a.organization_score]
    overall_scores = [a.overall_score for a in attempts if a.overall_score]

    all_strengths = []
    all_improvements = []
    category_breakdown = {}

    for a in attempts:
        if a.strengths:
            all_strengths.extend(a.strengths)
        if a.improvement_areas:
            all_improvements.extend(a.improvement_areas)

        cat = db.query(CommunicationPracticeSession.category).filter(
            CommunicationPracticeSession.id == a.session_id
        ).scalar()
        if cat:
            if cat not in category_breakdown:
                category_breakdown[cat] = {"attempts": 0, "avg_score": 0}
            category_breakdown[cat]["attempts"] += 1
            if a.overall_score:
                category_breakdown[cat]["avg_score"] = (
                    (category_breakdown[cat]["avg_score"] * (category_breakdown[cat]["attempts"] - 1) + a.overall_score)
                    / category_breakdown[cat]["attempts"]
                )

    from collections import Counter
    top_strengths = [s for s, _ in Counter(all_strengths).most_common(5)]
    top_improvements = [s for s, _ in Counter(all_improvements).most_common(5)]

    snapshot = CommunicationProgressSnapshot(
        user_id=user_id,
        date=datetime.utcnow(),
        total_sessions=sessions,
        total_attempts=total_attempts,
        avg_speaking_speed_wpm=round(avg_speed, 1) if avg_speed else None,
        avg_filler_word_rate=round(avg_filler_rate, 3) if avg_filler_rate else None,
        avg_completeness_score=round(sum(completeness_scores) / len(completeness_scores), 1) if completeness_scores else None,
        avg_relevance_score=round(sum(relevance_scores) / len(relevance_scores), 1) if relevance_scores else None,
        avg_clarity_score=round(sum(clarity_scores) / len(clarity_scores), 1) if clarity_scores else None,
        avg_organization_score=round(sum(organization_scores) / len(organization_scores), 1) if organization_scores else None,
        avg_overall_score=round(sum(overall_scores) / len(overall_scores), 1) if overall_scores else None,
        strengths=top_strengths,
        improvement_areas=top_improvements,
        category_breakdown=category_breakdown,
    )
    db.add(snapshot)
    db.commit()
    db.refresh(snapshot)
    return snapshot


def get_progress_history(
    db: Session,
    user_id: int,
    limit: int = 30,
) -> List[CommunicationProgressSnapshot]:
    return db.query(CommunicationProgressSnapshot).filter(
        CommunicationProgressSnapshot.user_id == user_id,
    ).order_by(CommunicationProgressSnapshot.date.desc()).limit(limit).all()
