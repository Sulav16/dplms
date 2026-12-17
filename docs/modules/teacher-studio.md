# Teacher Studio Module

## 1. API Endpoints

All endpoints use the POST method.

### 1.1 Generate Lesson Plan

**Path:** `/api/v1/teacher-studio/lesson-plan`

**Sample Request:**
```json
{
  "subject": "Economics",
  "topic": "Demand and Supply",
  "duration": 45
}
```

**Sample Response:**
```json
{
  "data": {
    "lesson_plan": "Generated lesson plan content..."
  },
  "error": null,
  "meta": {
    "institute_id": "SULAV"
  }
}
```

### 1.2 Generate Study Notes

**Path:** `/api/v1/teacher-studio/study-notes`

**Sample Request:**
```json
{
  "subject": "Economics",
  "topic": "Demand and Supply"
}
```

**Sample Response:**
```json
{
  "data": {
    "study_notes": "Generated study notes..."
  },
  "error": null,
  "meta": {
    "institute_id": "SULAV"
  }
}
```

### 1.3 Generate Assignment

**Path:** `/api/v1/teacher-studio/assignment`

**Sample Request:**
```json
{
  "subject": "Python",
  "topic": "Functions",
  "difficulty": "Medium",
  "total_marks": 20
}
```

**Sample Response:**
```json
{
  "data": {
    "assignment": "Generated assignment..."
  },
  "error": null,
  "meta": {
    "institute_id": "SULAV"
  }
}
```

### 1.4 Generate Exam

**Path:** `/api/v1/teacher-studio/exam`

**Sample Request:**
```json
{
  "subject": "Economics",
  "topic": "Demand and Supply",
  "total_marks": 60,
  "difficulty": "Medium"
}
```

**Sample Response:**
```json
{
  "data": {
    "exam": "Generated examination paper and answer key..."
  },
  "error": null,
  "meta": {
    "institute_id": "SULAV"
  }
}
```

## 2. Model Used and Estimated Cost

**AI Provider:** Google Gemini

**Model:** `gemini-3.5-flash-lite`

**Configured Token Pricing:**
- Input: $0.30 per 1 million tokens.
- Output: $2.50 per 1 million tokens.

**Cost Calculation:**

Estimated cost is calculated using the input and output tokens reported by the Gemini API.

```python
cost = (
    input_tokens * 0.30 +
    output_tokens * 2.50
) / 1_000_000
```

**AI Usage Logging:**

Each AI request is logged in the Supabase `ai_logs` table with:
- Institute ID
- User role
- Feature name
- Model name
- Input and output tokens
- Estimated cost
- Response time
- Request status and error message

**Error Handling:**
- Retries temporary HTTP 503 errors up to 3 attempts.
- Returns an error message if generation fails.
- Logging failures do not stop the main request.

*Note: Token prices are configured estimates in the code and should be verified against Google's current pricing before being treated as actual billing rates.*



## 3. Known Limitations

- Requires a valid Google Gemini API key.
- Generated content may require teacher review.
- AI responses may sometimes contain inaccurate information.
- Generation depends on the availability of the AI service.
- Generated materials are returned as text; automatic saving is not implemented in these endpoints.

## 4. Status

- API endpoint implementation: Completed.
- Request validation: Implemented using Pydantic.
- Role-based access: Implemented.
- Testing: Pending completion of at least 10 test cases.

## 5. Test Cases

| No. | Test Case | Expected Result | Actual Result | Status |
|---|---|---|---|---|
| 1 | Generate lesson plan | 200 Success | 200 | Passed |
| 2 | Generate study notes | 200 Success | 200 | Passed |
| 3 | Generate assignment | 200 Success | 200 | Passed |
| 4 | Generate exam | 200 Success | 200 | Passed |
| 5 | Missing subject | 422 Validation Error | 422 | Passed |
| 6 | Empty topic | 422 Validation Error | 422 | Passed |
| 7 | Duration set to 0 | 422 Validation Error | 422 | Passed |
| 8 | Assignment marks above 100 | 422 Validation Error | 422 | Passed |
| 9 | Student accessing teacher feature | 403 Forbidden | 403 | Passed |
| 10 | Invalid Gemini model | AI error returned without server crash | 200 with error response | Passed |

**Testing Summary:** All 10 manual API test cases completed successfully.