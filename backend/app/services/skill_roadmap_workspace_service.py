"""
Interactive Skill-Step Learning Roadmap Workspace Service.

Provides category -> skill -> ordered step journeys with:
- Profile evidence personalization (Resume, GitHub, LeetCode, HackerRank, Certificates, Interviews)
- Persistent step & checklist tracking via TeachingProgress
- Validated official documentation & trusted learning resource URLs
- Focused Start Learning content (objectives, concepts, syntax-highlighted code, exercises, knowledge check)
"""

from __future__ import annotations

import re
from typing import Any, Dict, List, Optional
from sqlalchemy.orm import Session

from app.models.teaching_progress import TeachingProgress
from app.services.skill_intelligence_service import (
    SKILL_CATEGORIES,
    _collect_all_evidence,
    _norm_key,
    canonicalize_skill_name,
)


def _slugify(text: str) -> str:
    s = re.sub(r"[^\w\s-]", "", (text or "").strip().lower())
    return re.sub(r"[-\s]+", "-", s) or "item"


CATEGORY_SKILLS_CATALOG: Dict[str, List[str]] = {
    "Programming Languages": ["Java", "Python", "JavaScript", "TypeScript", "C++"],
    "Frontend Development": ["React", "HTML5 & CSS3", "Next.js", "Tailwind CSS"],
    "Backend Development": ["FastAPI", "REST APIs", "Node.js", "Express.js"],
    "Databases": ["SQL", "PostgreSQL", "MongoDB", "Vector Databases"],
    "Data Structures and Algorithms": ["Data Structures and Algorithms", "Dynamic Programming", "Graphs & Trees"],
    "AI and Machine Learning": ["Machine Learning", "Scikit-Learn", "PyTorch", "Deep Learning"],
    "Generative AI": ["Generative AI", "LangChain", "RAG", "Prompt Engineering"],
    "Cloud and DevOps": ["Docker", "Kubernetes", "AWS", "CI/CD", "Git"],
    "Software Engineering": ["Testing & Pytest", "Clean Code & Design Patterns"],
    "System Design": ["System Design", "Distributed Caching & Queues"],
    "Human Skills": ["Technical Communication", "System & Project Storytelling"],
}


VERIFIED_DOCS: Dict[str, List[Dict[str, str]]] = {
    "java": [
        {"title": "Java SE Documentation", "platform": "Oracle Docs", "url": "https://docs.oracle.com/en/java/", "type": "Official Docs"},
        {"title": "Java Tutorials — Learning the Java Language", "platform": "Oracle Docs", "url": "https://docs.oracle.com/javase/tutorial/", "type": "Official Guide"},
        {"title": "Java Collections Framework Overview", "platform": "Oracle Docs", "url": "https://docs.oracle.com/javase/8/docs/technotes/guides/collections/overview.html", "type": "API Guide"},
    ],
    "python": [
        {"title": "Python 3 Official Documentation", "platform": "Python.org", "url": "https://docs.python.org/3/", "type": "Official Docs"},
        {"title": "The Python Tutorial", "platform": "Python.org", "url": "https://docs.python.org/3/tutorial/index.html", "type": "Official Guide"},
        {"title": "Python Standard Library Reference", "platform": "Python.org", "url": "https://docs.python.org/3/library/index.html", "type": "API Reference"},
    ],
    "javascript": [
        {"title": "MDN JavaScript Guide", "platform": "MDN Web Docs", "url": "https://developer.mozilla.org/en-US/docs/Web/JavaScript/Guide", "type": "Official Docs"},
        {"title": "JavaScript Reference", "platform": "MDN Web Docs", "url": "https://developer.mozilla.org/en-US/docs/Web/JavaScript/Reference", "type": "API Reference"},
    ],
    "typescript": [
        {"title": "TypeScript Handbook", "platform": "TypeScriptLang", "url": "https://www.typescriptlang.org/docs/handbook/intro.html", "type": "Official Docs"},
    ],
    "react": [
        {"title": "React Official Documentation", "platform": "React.dev", "url": "https://react.dev/learn", "type": "Official Docs"},
        {"title": "React Reference APIs & Hooks", "platform": "React.dev", "url": "https://react.dev/reference/react", "type": "API Reference"},
    ],
    "fastapi": [
        {"title": "FastAPI Official Documentation", "platform": "FastAPI", "url": "https://fastapi.tiangolo.com/", "type": "Official Docs"},
        {"title": "FastAPI Tutorial — User Guide", "platform": "FastAPI", "url": "https://fastapi.tiangolo.com/tutorial/", "type": "Official Guide"},
    ],
    "sql": [
        {"title": "PostgreSQL SQL Language Reference", "platform": "PostgreSQL Docs", "url": "https://www.postgresql.org/docs/current/sql.html", "type": "Official Docs"},
    ],
    "postgresql": [
        {"title": "PostgreSQL Official Documentation", "platform": "PostgreSQL Docs", "url": "https://www.postgresql.org/docs/current/", "type": "Official Docs"},
    ],
    "docker": [
        {"title": "Docker Official Documentation", "platform": "Docker Docs", "url": "https://docs.docker.com/", "type": "Official Docs"},
        {"title": "Dockerfile Reference", "platform": "Docker Docs", "url": "https://docs.docker.com/reference/dockerfile/", "type": "Reference"},
    ],
    "kubernetes": [
        {"title": "Kubernetes Official Documentation", "platform": "Kubernetes.io", "url": "https://kubernetes.io/docs/home/", "type": "Official Docs"},
    ],
    "aws": [
        {"title": "AWS Documentation", "platform": "AWS Docs", "url": "https://docs.aws.amazon.com/", "type": "Official Docs"},
    ],
    "machine learning": [
        {"title": "Scikit-Learn User Guide", "platform": "Scikit-Learn", "url": "https://scikit-learn.org/stable/user_guide.html", "type": "Official Docs"},
    ],
    "generative ai": [
        {"title": "LangChain Python Documentation", "platform": "LangChain", "url": "https://python.langchain.com/docs/introduction/", "type": "Official Docs"},
    ],
}

VERIFIED_RESOURCES: Dict[str, List[Dict[str, str]]] = {
    "java": [
        {"platform": "GeeksforGeeks", "title": "Java Programming Tutorial", "type": "Interactive Guide", "url": "https://www.geeksforgeeks.org/java/"},
        {"platform": "W3Schools", "title": "Java Tutorial & Exercises", "type": "Hands-on Tutorial", "url": "https://www.w3schools.com/java/"},
        {"platform": "Oracle Dev.java", "title": "Learn Java — Official Learning Path", "type": "Video & Articles", "url": "https://dev.java/learn/"},
    ],
    "python": [
        {"platform": "Real Python", "title": "Python Tutorials & Deep Dives", "type": "Tutorials", "url": "https://realpython.com/"},
        {"platform": "W3Schools", "title": "Python Tutorial", "type": "Interactive Guide", "url": "https://www.w3schools.com/python/"},
        {"platform": "GeeksforGeeks", "title": "Python Programming Language", "type": "Reference & Practice", "url": "https://www.geeksforgeeks.org/python-programming-language-tutorial/"},
    ],
    "react": [
        {"platform": "React.dev", "title": "Quick Start & Tic-Tac-Toe Tutorial", "type": "Interactive Tutorial", "url": "https://react.dev/learn/tutorial-tic-tac-toe"},
        {"platform": "MDN Web Docs", "title": "Getting Started with React", "type": "Guide", "url": "https://developer.mozilla.org/en-US/docs/Learn_web_development/Core/Frameworks_libraries/React_getting_started"},
    ],
    "docker": [
        {"platform": "Docker Docs", "title": "Docker Get Started Guide", "type": "Hands-on Workshop", "url": "https://docs.docker.com/get-started/"},
    ],
    "sql": [
        {"platform": "PostgreSQL Tutorial", "title": "SQL Queries & Joins", "type": "Interactive Guide", "url": "https://www.postgresqltutorial.com/"},
        {"platform": "W3Schools", "title": "SQL Tutorial", "type": "Hands-on Practice", "url": "https://www.w3schools.com/sql/"},
    ],
}


CURATED_SKILL_STEPS: Dict[str, List[Dict[str, Any]]] = {
    "java": [
        {
            "title": "Java Basics",
            "description": "Master Java syntax, primitive types, control flow, methods, and JVM compilation.",
            "duration": "3–4 hours",
            "difficulty": "Beginner",
            "plan": [
                "Set up JDK and understand JVM, JRE, and bytecode compilation",
                "Practice variables, primitive types, operators, and control flow",
                "Write reusable static methods with clean parameter passing",
                "Solve 5 introductory array & string exercises",
            ],
            "code": 'public class BasicsDemo {\n    public static void main(String[] args) {\n        String role = "Backend Engineer";\n        int years = 2;\n        System.out.printf("Target: %s (%d yrs)%n", role, years);\n    }\n}',
            "language": "java",
        },
        {
            "title": "Object-Oriented Programming",
            "description": "Design modular classes using encapsulation, inheritance, polymorphism, and interfaces.",
            "duration": "5–6 hours",
            "difficulty": "Beginner",
            "plan": [
                "Model domain entities with classes, constructors, and access modifiers",
                "Apply inheritance and method overriding cleanly",
                "Define contracts with Java interfaces and abstract classes",
                "Refactor a procedural script into cohesive OOP classes",
            ],
            "code": 'public interface Payable {\n    double calculatePay();\n}\n\npublic class Contractor implements Payable {\n    private final double hourlyRate;\n    private final int hours;\n    public Contractor(double hourlyRate, int hours) {\n        this.hourlyRate = hourlyRate;\n        this.hours = hours;\n    }\n    @Override\n    public double calculatePay() { return hourlyRate * hours; }\n}',
            "language": "java",
        },
        {
            "title": "Collections Framework",
            "description": "Work efficiently with groups of data using List, Set, Queue, and Map implementations.",
            "duration": "4–5 hours",
            "difficulty": "Intermediate",
            "plan": [
                "Understand the collections hierarchy (List, Set, Queue, and Map)",
                "Learn core implementations (ArrayList, LinkedList, HashSet, and HashMap)",
                "Practice common operations (add, remove, search, and iterate)",
                "Build a mini-project (e.g., Student Record Manager) using collections",
            ],
            "code": 'import java.util.*;\n\npublic class CollectionsDemo {\n    public static void main(String[] args) {\n        Map<String, Integer> scores = new HashMap<>();\n        scores.put("Java", 90);\n        scores.put("SQL", 85);\n        scores.forEach((skill, score) ->\n            System.out.println(skill + " -> " + score + "%"));\n    }\n}',
            "language": "java",
        },
        {
            "title": "Exception Handling",
            "description": "Write resilient Java services using checked/unchecked exceptions and try-with-resources.",
            "duration": "3 hours",
            "difficulty": "Intermediate",
            "plan": [
                "Distinguish checked exceptions, unchecked RuntimeExceptions, and Errors",
                "Use try-catch-finally and try-with-resources for safe cleanup",
                "Create domain-specific custom exception classes",
                "Add input validation and graceful error handling to a service class",
            ],
            "code": 'public class ValidationDemo {\n    public static void validateAge(int age) {\n        if (age < 18) {\n            throw new IllegalArgumentException("Candidate must be 18+");\n        }\n    }\n}',
            "language": "java",
        },
        {
            "title": "File Handling",
            "description": "Read, write, and stream files safely with java.nio.file and buffered I/O.",
            "duration": "3 hours",
            "difficulty": "Intermediate",
            "plan": [
                "Use Path and Files from java.nio.file for modern file operations",
                "Stream large files line-by-line with BufferedReader",
                "Serialize and parse structured CSV/JSON records",
                "Build a log-file summary utility",
            ],
            "code": 'import java.nio.file.*;\nimport java.io.IOException;\n\npublic class FileDemo {\n    public static void main(String[] args) throws IOException {\n        Path path = Path.of("notes.txt");\n        Files.writeString(path, "Java NIO ready");\n        System.out.println(Files.readString(path));\n    }\n}',
            "language": "java",
        },
        {
            "title": "Advanced Java",
            "description": "Master Streams API, Lambdas, Optional, Generics, and concurrent execution.",
            "duration": "6 hours",
            "difficulty": "Advanced",
            "plan": [
                "Write expressive data pipelines with Streams, filter, map, and collect",
                "Eliminate null pointer bugs using Optional",
                "Design type-safe generic classes and bounded wildcards",
                "Run asynchronous tasks using ExecutorService and CompletableFuture",
            ],
            "code": 'import java.util.*;\n\npublic class StreamsDemo {\n    public static void main(String[] args) {\n        List<String> skills = List.of("Java", "Spring", "SQL", "Docker");\n        long count = skills.stream().filter(s -> s.length() >= 4).count();\n        System.out.println("Core skills: " + count);\n    }\n}',
            "language": "java",
        },
        {
            "title": "Practical Project",
            "description": "Combine OOP, Collections, Exception Handling, and File I/O in a complete CLI/API project.",
            "duration": "6–8 hours",
            "difficulty": "Advanced",
            "plan": [
                "Design a modular Task & Candidate Tracker architecture",
                "Persist records to disk using NIO and handle malformed input",
                "Write unit tests covering core business logic",
                "Document architecture and push to GitHub for profile verification",
            ],
            "code": '// Capstone Checklist:\n// 1. Domain models + Repository interface\n// 2. HashMap/List indexing + Stream filtering\n// 3. Custom exceptions + NIO persistence\n// 4. JUnit tests + README',
            "language": "java",
        },
    ],
}


def _build_generic_steps(skill_name: str) -> List[Dict[str, Any]]:
    """Builds a structured 6-step progressive journey for any skill."""
    return [
        {
            "title": f"{skill_name} Foundations",
            "description": f"Understand the core mental model, syntax, and setup for {skill_name}.",
            "duration": "3–4 hours",
            "difficulty": "Beginner",
            "plan": [
                f"Review official {skill_name} setup and core concepts",
                f"Walk through foundational {skill_name} examples",
                f"Complete 3 starter exercises in {skill_name}",
            ],
            "code": f"// {skill_name} Foundations\n// Focus on core syntax, data flow, and clean conventions.",
            "language": "javascript" if skill_name.lower() in ("react", "javascript", "typescript", "next.js") else "python",
        },
        {
            "title": f"Core {skill_name} Patterns",
            "description": f"Apply idiomatic patterns and standard workflows used in production {skill_name}.",
            "duration": "4–5 hours",
            "difficulty": "Beginner",
            "plan": [
                f"Practice the most common {skill_name} patterns and APIs",
                "Understand trade-offs and common pitfalls",
                f"Refactor a small snippet into idiomatic {skill_name}",
            ],
            "code": f"// Core {skill_name} Patterns\n// Structure reusable components/modules with clear boundaries.",
            "language": "python",
        },
        {
            "title": f"Data, State & Integration in {skill_name}",
            "description": f"Connect {skill_name} with real data stores, APIs, and validation layers.",
            "duration": "4–5 hours",
            "difficulty": "Intermediate",
            "plan": [
                f"Integrate {skill_name} with external inputs or persistence",
                "Handle edge cases, validation, and error states cleanly",
                "Trace end-to-end execution and inspect outputs",
            ],
            "code": f"// {skill_name} Integration\n// Validate inputs, handle errors explicitly, and log outcomes.",
            "language": "python",
        },
        {
            "title": f"Performance, Testing & Debugging",
            "description": f"Profile bottlenecks, write automated tests, and debug {skill_name} reliably.",
            "duration": "3–4 hours",
            "difficulty": "Intermediate",
            "plan": [
                f"Write automated tests for core {skill_name} behavior",
                "Identify and fix common performance anti-patterns",
                "Review observability and debugging techniques",
            ],
            "code": f"// Testing & Reliability for {skill_name}\n// Verify happy paths, boundary cases, and failure recovery.",
            "language": "python",
        },
        {
            "title": f"Advanced {skill_name} Architecture",
            "description": f"Scale {skill_name} for maintainability, security, and team collaboration.",
            "duration": "5 hours",
            "difficulty": "Advanced",
            "plan": [
                f"Study production architecture patterns for {skill_name}",
                "Apply modularity, security, and configuration best practices",
                "Prepare architectural talking points for technical interviews",
            ],
            "code": f"// Advanced {skill_name}\n// Design for scalability, testability, and operational clarity.",
            "language": "python",
        },
        {
            "title": "Practical Project",
            "description": f"Build and ship a portfolio-ready {skill_name} project with tests and documentation.",
            "duration": "6–8 hours",
            "difficulty": "Advanced",
            "plan": [
                f"Scope a real-world mini-project using {skill_name}",
                "Implement core features with error handling and tests",
                "Write a clear README and push to GitHub for verification",
            ],
            "code": f"// Practical {skill_name} Project\n// Combine all learned stages into a verifiable deliverable.",
            "language": "python",
        },
    ]


def get_skill_roadmap_catalog(db: Session, user_id: int) -> Dict[str, Any]:
    """Returns categories and skills personalized with candidate profile skills."""
    collected = _collect_all_evidence(db, user_id)
    skill_map = collected.get("skill_map", {})

    catalog: Dict[str, List[str]] = {cat: list(skills) for cat, skills in CATEGORY_SKILLS_CATALOG.items()}
    for entry in skill_map.values():
        cat = entry.get("category")
        name = entry.get("name")
        if cat in catalog and name:
            existing_norms = {_norm_key(s) for s in catalog[cat]}
            if _norm_key(name) not in existing_norms and len(catalog[cat]) < 12:
                catalog[cat].append(name)

    return {
        "categories": SKILL_CATEGORIES,
        "skills_by_category": catalog,
    }


def _get_docs_for_skill(skill_name: str) -> List[Dict[str, str]]:
    k = skill_name.lower().strip()
    if k in VERIFIED_DOCS:
        return VERIFIED_DOCS[k]
    for key, docs in VERIFIED_DOCS.items():
        if key in k or k in key:
            return docs
    return [
        {
            "title": f"{skill_name} Reference Search",
            "platform": "MDN / Official Docs",
            "url": f"https://developer.mozilla.org/en-US/search?q={skill_name.replace(' ', '+')}",
            "type": "Documentation Search",
        }
    ]


def _get_resources_for_skill(skill_name: str) -> List[Dict[str, str]]:
    k = skill_name.lower().strip()
    if k in VERIFIED_RESOURCES:
        return VERIFIED_RESOURCES[k]
    for key, res in VERIFIED_RESOURCES.items():
        if key in k or k in key:
            return res
    return [
        {
            "platform": "GeeksforGeeks",
            "title": f"{skill_name} Concepts & Examples",
            "type": "Tutorial",
            "url": f"https://www.geeksforgeeks.org/search/{skill_name.replace(' ', '%20')}/",
        },
        {
            "platform": "freeCodeCamp",
            "title": f"Learn {skill_name} — Guides & Projects",
            "type": "Interactive Curriculum",
            "url": "https://www.freecodecamp.org/learn/",
        },
    ]


def get_skill_roadmap_workspace(
    db: Session,
    user_id: int,
    category: str = "Programming Languages",
    skill: str = "Java",
    target_role: Optional[str] = None,
) -> Dict[str, Any]:
    """Builds a personalized, persistent skill-step roadmap workspace."""
    clean_skill = canonicalize_skill_name(skill or "Java")
    skill_slug = _slugify(clean_skill)
    section_id = f"roadmap_skill:{skill_slug}"

    collected = _collect_all_evidence(db, user_id)
    skill_map = collected.get("skill_map", {})
    ev_entry = skill_map.get(_norm_key(clean_skill))

    ind_sources = sorted(ev_entry.get("independent_sources", set())) if ev_entry else []
    ind_count = len(ind_sources)
    direct_scores = ev_entry.get("direct_scores", []) if ev_entry else []
    avg_score = (sum(direct_scores) / len(direct_scores)) if direct_scores else None
    is_verified = (avg_score is not None and avg_score >= 75) or ind_count >= 3
    has_unverified_ev = bool(ev_entry and ev_entry.get("evidence")) and not is_verified

    raw_steps = CURATED_SKILL_STEPS.get(clean_skill.lower()) or _build_generic_steps(clean_skill)

    progress_rows = (
        db.query(TeachingProgress)
        .filter(TeachingProgress.candidate_id == user_id, TeachingProgress.section_id == section_id)
        .all()
    )
    row_by_step = {r.lesson_id: r for r in progress_rows}

    docs = _get_docs_for_skill(clean_skill)
    resources = _get_resources_for_skill(clean_skill)
    role_label = target_role or "Software Engineer"

    steps: List[Dict[str, Any]] = []
    total_steps = len(raw_steps)

    # First pass: compute completion from persisted DB progress + verified evidence
    completed_flags: List[bool] = []
    for idx, st in enumerate(raw_steps):
        step_id = f"step-{idx + 1}"
        row = row_by_step.get(step_id)
        db_done = bool(row and row.status in ("completed", "mastered"))
        evidence_done = False
        if idx == 0 and is_verified:
            evidence_done = True
        elif idx == 1 and ((avg_score is not None and avg_score >= 82) or ind_count >= 4):
            evidence_done = True
        completed_flags.append(db_done or evidence_done)

    # First non-completed step becomes "in_progress"
    first_active_idx = next((i for i, done in enumerate(completed_flags) if not done), total_steps)

    for idx, st in enumerate(raw_steps):
        step_id = f"step-{idx + 1}"
        row = row_by_step.get(step_id)
        saved_checks = set((row.mastery_evidence or {}).get("checked_items", [])) if row else set()

        is_done = completed_flags[idx]
        if is_done:
            step_status = "completed"
            lock_reason = None
        elif idx == first_active_idx:
            step_status = "in_progress"
            lock_reason = None
        elif idx <= first_active_idx + 2 and idx < total_steps - 1:
            step_status = "upcoming"
            lock_reason = None
        else:
            step_status = "locked"
            prev_title = raw_steps[idx - 1]["title"] if idx > 0 else "previous step"
            lock_reason = f"Complete '{prev_title}' to unlock this step."

        evidence_note = None
        if is_done and not (row and row.status in ("completed", "mastered")) and ind_sources:
            evidence_note = f"Verified via {', '.join(ind_sources[:3])}"
        elif step_status == "in_progress" and has_unverified_ev:
            evidence_note = f"Profile evidence found ({', '.join(ind_sources[:2])}) — assessment needed to verify mastery"

        plan_items = []
        for p_idx, p_text in enumerate(st["plan"]):
            item_id = f"item-{p_idx + 1}"
            plan_items.append({
                "id": item_id,
                "text": p_text,
                "completed": is_done or (item_id in saved_checks),
            })

        steps.append({
            "step_id": step_id,
            "step_number": idx + 1,
            "total_steps": total_steps,
            "title": st["title"],
            "description": st["description"],
            "duration": st["duration"],
            "difficulty": st["difficulty"],
            "status": step_status,
            "lock_reason": lock_reason,
            "evidence_note": evidence_note,
            "job_relevance": [
                f"Widely used in production {role_label} systems and technical interviews.",
                f"Directly strengthens your {clean_skill} readiness for {role_label} requirements.",
                "Helps you write maintainable, scalable, and testable real-world code.",
            ],
            "official_resources": resources,
            "documentation": docs,
            "learning_plan": plan_items,
            "learning_content": {
                "objectives": [
                    f"Understand core principles of {st['title']} in {clean_skill}.",
                    f"Apply {st['title']} cleanly to real-world {role_label} tasks.",
                    "Validate understanding through hands-on exercises and knowledge check.",
                ],
                "explanation": (
                    f"{st['description']} Mastering {st['title']} builds the foundation required to reason about "
                    f"data structures, edge cases, and production trade-offs in {clean_skill}."
                ),
                "concepts": st["plan"],
                "introduction": {
                    "what_it_is": st["description"],
                    "why_important": f"Mastering {st['title']} gives you the mental model needed to write clean, maintainable {clean_skill} code for {role_label} interviews and production systems.",
                    "real_world_uses": [
                        f"Production {role_label} services and core application modules",
                        f"Code reviews, debugging, and technical interviews involving {clean_skill}",
                    ],
                },
                "core_concepts": [
                    {
                        "title": c_title,
                        "explanation": f"Understand how '{c_title}' works in {clean_skill}, when to apply it, and common edge cases to watch for.",
                        "example": st["code"] if c_idx == 0 else None,
                    }
                    for c_idx, c_title in enumerate(st["plan"])
                ],
                "subtopics": [
                    {
                        "title": f"{i + 1}. {c_title}",
                        "summary": f"Focused breakdown of {c_title.lower()}.",
                        "detail": f"Start with the official {clean_skill} documentation for {c_title}, trace a small example line-by-line, and verify boundary cases.",
                    }
                    for i, c_title in enumerate(st["plan"])
                ],
                "practical_examples": {
                    "title": f"{st['title']} in Practice",
                    "description": f"Run and modify this {clean_skill} snippet to observe how {st['title']} behaves with real inputs.",
                    "code": st["code"],
                    "language": st.get("language", "python"),
                    "sample_input": f"Sample {clean_skill} data / parameters for {st['title']}",
                    "sample_output": f"Expected structured output after applying {st['title']}",
                },
                "mini_project": {
                    "title": f"{st['title']} Mini Application",
                    "objective": f"Apply {st['title']} in a focused, self-contained {clean_skill} exercise.",
                    "requirements": st["plan"][:3],
                    "expected_outcome": f"A working, tested {clean_skill} snippet or module demonstrating {st['title']} that you can explain in an interview.",
                },
                "code_example": st["code"],
                "code_language": st.get("language", "python"),
                "real_world_applications": [
                    f"Building reliable {role_label} modules using {st['title']}.",
                    f"Debugging and optimizing {clean_skill} workflows in team repositories.",
                ],
                "exercise": f"Implement a focused mini-example demonstrating {st['title']} in {clean_skill}, covering at least one edge case.",
                "knowledge_check": [
                    {
                        "id": "kc-1",
                        "question": f"What is the primary goal of {st['title']} when building {clean_skill} applications?",
                        "options": [
                            "Structure logic cleanly, handle data reliably, and improve maintainability",
                            "Avoid writing modular or testable code",
                            "Skip input validation and error handling",
                        ],
                        "correct_index": 0,
                        "explanation": f"{st['title']} helps you write clean, maintainable, and predictable {clean_skill} code.",
                    },
                    {
                        "id": "kc-2",
                        "question": f"Which practice best reinforces {st['title']}?",
                        "options": [
                            "Reading syntax once without running code",
                            "Completing the step-by-step plan and building a small practical exercise",
                            "Skipping documentation and error cases",
                        ],
                        "correct_index": 1,
                        "explanation": "Hands-on practice paired with official documentation builds durable mastery.",
                    },
                ],
            },
        })

    completed_count = sum(1 for s in steps if s["status"] == "completed")
    overall_pct = int(round((completed_count / max(total_steps, 1)) * 100))

    return {
        "category": category,
        "skill": clean_skill,
        "target_role": role_label,
        "skill_verified": is_verified,
        "skill_evidence_sources": ind_sources,
        "overall_progress_pct": overall_pct,
        "completed_steps": completed_count,
        "total_steps": total_steps,
        "active_step_id": steps[min(first_active_idx, total_steps - 1)]["step_id"] if steps else "step-1",
        "steps": steps,
    }


def toggle_skill_roadmap_checklist(
    db: Session,
    user_id: int,
    category: str,
    skill: str,
    step_id: str,
    item_id: str,
    target_role: Optional[str] = None,
) -> Dict[str, Any]:
    clean_skill = canonicalize_skill_name(skill)
    section_id = f"roadmap_skill:{_slugify(clean_skill)}"

    row = (
        db.query(TeachingProgress)
        .filter(
            TeachingProgress.candidate_id == user_id,
            TeachingProgress.section_id == section_id,
            TeachingProgress.lesson_id == step_id,
        )
        .first()
    )
    if not row:
        row = TeachingProgress(
            candidate_id=user_id,
            section_id=section_id,
            lesson_id=step_id,
            status="in_progress",
            mastery_evidence={"checked_items": [item_id]},
        )
        db.add(row)
    else:
        ev = dict(row.mastery_evidence or {})
        checked = set(ev.get("checked_items", []))
        if item_id in checked:
            checked.remove(item_id)
        else:
            checked.add(item_id)
        ev["checked_items"] = sorted(checked)
        row.mastery_evidence = ev
    db.commit()

    return get_skill_roadmap_workspace(db, user_id, category=category, skill=clean_skill, target_role=target_role)


def complete_skill_roadmap_step(
    db: Session,
    user_id: int,
    category: str,
    skill: str,
    step_id: str,
    target_role: Optional[str] = None,
) -> Dict[str, Any]:
    clean_skill = canonicalize_skill_name(skill)
    section_id = f"roadmap_skill:{_slugify(clean_skill)}"

    row = (
        db.query(TeachingProgress)
        .filter(
            TeachingProgress.candidate_id == user_id,
            TeachingProgress.section_id == section_id,
            TeachingProgress.lesson_id == step_id,
        )
        .first()
    )
    if not row:
        row = TeachingProgress(
            candidate_id=user_id,
            section_id=section_id,
            lesson_id=step_id,
            status="completed",
            mastery_evidence={"checked_items": ["item-1", "item-2", "item-3", "item-4"]},
        )
        db.add(row)
    else:
        row.status = "completed"
    db.commit()

    return get_skill_roadmap_workspace(db, user_id, category=category, skill=clean_skill, target_role=target_role)
