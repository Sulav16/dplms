
from fastapi import APIRouter, Depends
from pydantic import BaseModel, Field

from core.security import Context, get_current_context, require_role
from services.ai_service import ask_ai

router = APIRouter(
    prefix="/teacher-studio",
    tags=["Teacher Studio"]
)


class LessonPlanRequest(BaseModel):
    subject: str = Field(min_length=1, max_length=100)
    topic: str = Field(min_length=1, max_length=200)
    duration: int = Field(gt=0, le=300)
class StudyNotesRequest(BaseModel):
    subject: str = Field(min_length=1, max_length=100)
    topic: str = Field(min_length=1, max_length=200)
class AssignmentRequest(BaseModel):
    subject: str = Field(min_length=1, max_length=100)
    topic: str = Field(min_length=1, max_length=200)
    difficulty: str = Field(default="Medium")
    total_marks: int = Field(default=20, gt=0, le=100)
class ExamRequest(BaseModel):
    subject: str = Field(min_length=1, max_length=100)
    topic: str = Field(min_length=1, max_length=200)
    total_marks: int = Field(default=60, gt=0, le=200)
    difficulty: str = Field(default="Medium")
@router.post("/lesson-plan")
def generate_lesson_plan(
    body: LessonPlanRequest,
    ctx: Context = Depends(get_current_context)
):
    require_role(ctx, "admin", "owner", "teacher")
    prompt = f"""
    You are an experienced college teacher.

    Create a simple and practical lesson plan using these details:

    Subject: {body.subject}
    Topic: {body.topic}
    Duration: {body.duration} minutes

    Include:
    1. Three learning objectives.
    2. A lesson introduction.
    3. Main teaching activities with time allocation.
    4. A short student activity.
    5. A conclusion and recap.

    Make sure all activities fit within the given duration.
    Use simple language and clear headings.

    CONTENT QUALITY RULES:
- Use accurate and widely accepted academic information.
- Do not invent instructor names, college names, or dates.
- Do not present uncertain historical claims as facts.
- Explain technical concepts using simple student-friendly language.
- Ensure activities are practical and achievable within the given duration.
- Ensure all activity timings add up exactly to the requested duration.
- Keep the content relevant to the specified subject and topic.
- Avoid exaggerated claims or misleading descriptions.
- Include a short assessment to check student understanding.
    """

    result = ask_ai(
        prompt,
        user_id=ctx.role,
        institute_id=ctx.institute_id,
        feature="teacher_studio_lesson_plan"
    )

    if not result["ok"] or not result["text"]:
        return {
            "data": None,
            "error": result.get("error") or "AI could not generate the lesson plan. Please try again.",
            "meta": {"institute_id": ctx.institute_id}
        }

    return {
        "data": {"lesson_plan": result["text"]},
        "error": None,
        "meta": {"institute_id": ctx.institute_id}
    }
@router.post("/study-notes")
def generate_study_notes(
    body: StudyNotesRequest,
    ctx: Context = Depends(get_current_context)
):
    require_role(ctx, "admin", "owner", "teacher")
    prompt=f"""
    You are an experienced college teacher.

    Create clear and easy-to-understand study notes.

    Subject: {body.subject}
    Topic: {body.topic}

    Include:
    1. Topic introduction.
    2. Important definitions.
    3. Detailed explanations of key concepts.
    4. Simple real-world examples.
    5. Important points to remember.
    6. A short summary.
    7. Five revision questions.

    Use simple language suitable for college students.
    Use clear headings and bullet points.

IMPORTANT:
- Do not invent course names, instructor names, college names, or dates.
- Only include information provided in the request.
- Do not use placeholders such as "Your Professor".
    """

    result = ask_ai(
        prompt,
        user_id=ctx.role,
        institute_id=ctx.institute_id,
        feature="teacher_studio_study_notes"
    )

    if not result["ok"] or not result["text"]:
        return {
            "data": None,
            "error": result.get("error") or "AI could not generate study notes. Please try again.",
            "meta": {"institute_id": ctx.institute_id}
        }

    return {
        "data": {"study_notes": result["text"]},
        "error": None,
        "meta": {"institute_id": ctx.institute_id}
    }
@router.post("/assignment")
def generate_assignment(
    body: AssignmentRequest,
    ctx: Context = Depends(get_current_context)
):
    require_role(ctx, "admin", "owner", "teacher")
    prompt = f"""
    You are an experienced college teacher.
    Create a complete, professional student assignment.

    Subject: {body.subject}
    Topic: {body.topic}
    Difficulty: {body.difficulty}
    Total Marks: {body.total_marks}

    Include:
    1. Assignment title.
    2. Learning objectives.
    3. Clear instructions for students.
    4. Five to eight relevant questions.
    5. Marks allocated to each question.
    6. Assessment criteria and marking rubric.

    
    IMPORTANT RULES:
    - The marks across all questions must add up to exactly {body.total_marks}.
    - Display the selected difficulty exactly as: {body.difficulty}.
    - Every question must match the selected difficulty.
    - Do not invent course names, instructor names, college names,
      department names, dates, deadlines, or submission details.
    - Do not include a submission section unless submission information
      is explicitly provided.
    - Do not add unrelated topics or unnecessary information.
    - Use all numerical information provided in a question meaningfully.
    - Ensure every question is clear, relevant, and academically accurate.
    - Check that the marks assigned to each question add up correctly.

    MARKING RUBRIC RULES:
    - Include a useful marking rubric.
    - Format the rubric as a plain Markdown table.
    - Do not use HTML tags.
    - Keep each table cell short and readable.
    - Make the rubric relevant to the questions and total marks.
    - Use simple, clear academic language.
    - Use realistic and reasonable numerical values in all questions.
    - Verify that all numerical data and calculations are mathematically consistent.
    - Show rubric weightings as actual marks, not percentages.
    - All rubric marks must add up to exactly {body.total_marks}.

    """

    result = ask_ai(
        prompt,
        user_id=ctx.role,
        institute_id=ctx.institute_id,
        feature="teacher_studio_assignment"
    )

    if not result["ok"] or not result["text"]:
        return {
            "data": None,
            "error": result.get("error") or "AI could not generate the assignment. Please try again.",
            "meta": {"institute_id": ctx.institute_id}
        }

    return {
        "data": {"assignment": result["text"]},
        "error": None,
        "meta": {"institute_id": ctx.institute_id}
    }
@router.post("/exam")
def generate_exam(
    body: ExamRequest,
    ctx: Context = Depends(get_current_context)
):
    require_role(ctx, "admin", "owner", "teacher")
    prompt = f"""
    You are an experienced college examination paper setter.

    Create a complete examination question paper.

    Subject: {body.subject}
    Topic: {body.topic}
    Selected Difficulty: {body.difficulty}
    Total Marks: {body.total_marks}

    STRICT DIFFICULTY RULES:
    - You MUST use exactly the selected difficulty: {body.difficulty}.
    - Do not change it to Easy, Medium, or Hard unless that is the selected value.
    - Write the output header exactly as: **Difficulty:** {body.difficulty}

    Difficulty guidelines:
    - Easy: Basic recall, simple definitions, and direct questions.
    - Medium: Understanding, application, and moderate problem-solving.
    - Hard: Analysis, multi-step reasoning, and complex applications.
    - Every question must match the selected difficulty.

    Include:
    1. Exam title and subject.
    2. Clear instructions for students.
    3. A balanced set of multiple-choice and short/long-answer questions.
    4. Marks allocated to every question.
    5. A separate answer key after the question paper.

    Important rules:
    - Total marks must add up to exactly {body.total_marks}.
    - Verify that the marks of all sections and questions
      add up to exactly {body.total_marks}.
    - Ensure every question has a corresponding answer
      in the answer key.
    - Do not include answers in the question paper section.
    - Keep the answer key separate from the question paper.
    - Do not include HTML tags or HTML entities in the output.
    - Questions must be relevant to the given subject and topic.
    - Make the answer key accurate and match the questions.
    - Do not invent exam dates, college names, or teacher names.
    - If the topic names a country, use information about that country only.
    - If no country is specified, do not assume a country.
    - Use clear, simple academic language.
    - Format the output using Markdown.
    QUESTION QUALITY RULES:
    - Ensure every question is logically correct and unambiguous.
    - Do not ask for a non-price determinant of a change
      in quantity demanded. A change in quantity demanded
      is caused by a change in the good's own price.
    - A change in demand is caused by non-price determinants
      such as income, tastes, or prices of related goods.
    - Ensure question instructions match the economic
      concepts being tested.
    - Avoid contradictory or misleading statements.
    - Ensure all numerical information is realistic
      and calculations are mathematically consistent.
    ACADEMIC ACCURACY RULES:
- Use established and widely accepted academic facts.
- Check that historical facts and technical terminology
  are appropriate for the specified topic.
- Avoid presenting disputed or speculative concepts
  as established facts.
- Ensure every question has one clearly correct answer
  where applicable.
- Verify that the answer key is factually correct.
- Ensure the answer key directly answers the questions.
- Avoid mixing concepts from different computer
  generations unless the question explicitly compares them.
- Do not invent technical facts.
    """

    result = ask_ai(
        prompt,
        user_id=ctx.role,
        institute_id=ctx.institute_id,
        feature="teacher_studio_exam"
    )

    if not result["ok"] or not result["text"]:
        return {
            "data": None,
            "error": result.get("error") or "AI could not generate the exam. Please try again.",
            "meta": {"institute_id": ctx.institute_id}
        }

    return {
        "data": {"exam": result["text"]},
        "error": None,
        "meta": {"institute_id": ctx.institute_id}
    }