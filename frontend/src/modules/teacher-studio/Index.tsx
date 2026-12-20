
import { useState } from 'react'
import ReactMarkdown from 'react-markdown'
import remarkGfm from 'remark-gfm'
import {
  BookOpen,
  CalendarDays,
  ClipboardList,
  FileQuestion,
} from 'lucide-react'

const API_BASE = (import.meta.env.VITE_API_URL || 'http://127.0.0.1:8000').replace(/\/$/, '');

type ToolId = 'lesson-plan' | 'notes' | 'assignment' | 'exam'

const tools = [
  {
    id: 'lesson-plan' as ToolId,
    title: 'Lesson Plans',
    description: 'Create structured lesson plans with objectives and timings.',
    icon: CalendarDays,
  },
  {
    id: 'notes' as ToolId,
    title: 'Study Notes',
    description: 'Prepare topic-wise notes and summaries for students.',
    icon: BookOpen,
  },
  {
    id: 'assignment' as ToolId,
    title: 'Assignments',
    description: 'Create assignments with instructions and marking rubrics.',
    icon: ClipboardList,
  },
  {
    id: 'exam' as ToolId,
    title: 'Exam Generator',
    description: 'Generate exam questions with answer keys and marks.',
    icon: FileQuestion,
  },
]

export default function TeacherStudio() {
  const [activeTool, setActiveTool] = useState<ToolId>('lesson-plan')
  const [subject, setSubject] = useState('')
  const [topic, setTopic] = useState('')
  const [duration, setDuration] = useState(45)

  const [lessonPlan, setLessonPlan] = useState('')
  const [isGenerating, setIsGenerating] = useState(false)

  const [studyNotes, setStudyNotes] = useState('')
  const [isGeneratingNotes, setIsGeneratingNotes] = useState(false)

  const [assignment, setAssignment] = useState('')
  const [isGeneratingAssignment, setIsGeneratingAssignment] = useState(false)

  const [exam, setExam] = useState('')
  const [isGeneratingExam, setIsGeneratingExam] = useState(false)
  const [totalMarks, setTotalMarks] = useState(60)
  const [assignmentTotalMarks, setAssignmentTotalMarks] = useState(20)
  const [difficulty, setDifficulty] = useState('Medium')
  const [assignmentDifficulty, setAssignmentDifficulty] = useState('Medium')

  const handleGenerate = async () => {
    if (!subject.trim() || !topic.trim() || duration <= 0) {
      alert('Please fill in all fields correctly.')
      return
    }

    try {
      setIsGenerating(true)
      setLessonPlan('')

      const response = await fetch(
        `${API_BASE}/api/v1/teacher-studio/lesson-plan`,
        {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'x-institute-id': 'SULAV',
            'x-user-role': 'admin',
          },
          body: JSON.stringify({ subject, topic, duration }),
        }
      )

      const result = await response.json()

      if (!response.ok || result.error) {
        alert(result.error || 'Could not generate lesson plan.')
        return
      }

      setLessonPlan(result.data.lesson_plan)
      alert('Lesson plan generated successfully!')
    } catch (error) {
      console.error(error)
      alert('Could not connect to the backend.')
    } finally {
      setIsGenerating(false)
    }
  }

  const handleGenerateNotes = async () => {
    if (!subject.trim() || !topic.trim()) {
      alert('Please enter subject and topic.')
      return
    }

    try {
      setIsGeneratingNotes(true)
      setStudyNotes('')
      const response = await fetch(
              `${API_BASE}/api/v1/teacher-studio/study-notes`,
        {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'x-institute-id': 'SULAV',
            'x-user-role': 'admin',
          },
          body: JSON.stringify({ subject, topic }),
        }
      )

      const result = await response.json()

      if (!response.ok || result.error) {
        alert(result.error || 'Could not generate study notes.')
        return
      }

      setStudyNotes(result.data.study_notes)
      alert('Study notes generated successfully!')
    } catch (error) {
      console.error(error)
      alert('Could not connect to the backend.')
    } finally {
      setIsGeneratingNotes(false)
    }
  }

  const handleGenerateAssignment = async () => {
    if (!subject.trim() || !topic.trim()) {
  alert('Please enter subject and topic.')
  return
}

if (assignmentTotalMarks < 1 || assignmentTotalMarks > 100) {
  alert('Total marks must be between 1 and 100.')
  return
}

    try {
      setIsGeneratingAssignment(true)
      setAssignment('')

      const response = await fetch(
        'http://127.0.0.1:8000/api/v1/teacher-studio/assignment',
        {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'x-institute-id': 'SULAV',
            'x-user-role': 'admin',
          },
          body: JSON.stringify({
  subject,
  topic,
  difficulty: assignmentDifficulty,
  total_marks: assignmentTotalMarks,
}),
        }
      )

      const result = await response.json()

      if (!response.ok || result.error) {
        alert(result.error || 'Failed to generate assignment.')
        return
      }

      setAssignment(result.data.assignment)
      alert('Assignment generated successfully!')
    } catch (error) {
      console.error(error)
      alert('Could not connect to the backend.')
    } finally {
      setIsGeneratingAssignment(false)
    }
  }
  const handleGenerateExam = async () => {
  if (!subject.trim() || !topic.trim()) {
    alert('Please enter subject and topic')
    return
  }
  if (totalMarks < 1 || totalMarks > 200) {
  alert('Total marks must be between 1 and 200.')
  return
}

  setIsGeneratingExam(true)
  setExam('')

  try {
    const response = await fetch(
      'http://127.0.0.1:8000/api/v1/teacher-studio/exam',
      {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-institute-id': 'SULAV',
          'x-user-role': 'admin',
        },
        body: JSON.stringify({
          subject,
          topic,
          difficulty: difficulty,
          total_marks: totalMarks,
        }),
      }
    )

    const result = await response.json()

    if (!response.ok || result.error || !result.data?.exam) {
      throw new Error(result.error || 'Failed to generate exam')
    }

    setExam(result.data.exam)
  } catch (error) {
    alert(error instanceof Error ? error.message : 'Something went wrong')
  } finally {
    setIsGeneratingExam(false)
  }
}
  const selectedTool = tools.find(
    (tool) => tool.id === activeTool
  )!

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-semibold text-gray-900">
          Teacher Studio
        </h1>
        <p className="mt-1 text-sm text-gray-500">
          Create teaching materials with AI assistance.
        </p>
      </div>

      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        {tools.map((tool) => {
          const Icon = tool.icon
          const isActive = activeTool === tool.id

          return (
            <button
              key={tool.id}
              onClick={() => setActiveTool(tool.id)}
              className={`rounded-xl border p-5 text-left transition ${
                isActive
                  ? 'border-blue-500 bg-blue-50'
                  : 'border-line bg-white hover:border-gray-300'
              }`}
            >
              <Icon size={24} className="text-blue-600" />

              <h2 className="mt-4 font-semibold text-gray-900">
                {tool.title}
              </h2>

              <p className="mt-2 text-sm text-gray-500">
                {tool.description}
              </p>
            </button>
          )
        })}
      </div>

      <div className="rounded-xl border border-line bg-white p-6">
        <h2 className="text-lg font-semibold text-gray-900">
          {selectedTool.title}
        </h2>

        <p className="mt-2 text-sm text-gray-500">
          {selectedTool.description}
        </p>

        <div className="mt-5 space-y-4">
          <div>
            <label className="mb-1 block text-sm font-medium text-gray-700">
              Subject
            </label>
            <input
              type="text"
              placeholder="e.g. Economics"
              value={subject}
              onChange={(e) => setSubject(e.target.value)}
              className="w-full rounded-lg border border-line p-3 text-sm"
            />
          </div>

          <div>
            <label className="mb-1 block text-sm font-medium text-gray-700">
              Topic
            </label>
            <input
              type="text"
              placeholder="e.g. Demand and Supply"
              value={topic}
              onChange={(e) => setTopic(e.target.value)}
              className="w-full rounded-lg border border-line p-3 text-sm"
/>
{activeTool === 'exam' && (
  <>
    <div className="mb-4">
      <label className="block text-sm font-medium mb-2">
        Total Marks
      </label>
      <input
        type="number"
        min="1"
        max="200"
        value={totalMarks}
        onChange={(e) => setTotalMarks(Number(e.target.value))}
        className="w-full border rounded-lg px-3 py-2"
      />
    </div>

    <div className="mb-4">
      <label className="block text-sm font-medium mb-2">
        Difficulty Level
      </label>
      <select
        value={difficulty}
        onChange={(e) => setDifficulty(e.target.value)}
        className="w-full border rounded-lg px-3 py-2"
      >
        <option value="Easy">Easy</option>
        <option value="Medium">Medium</option>
        <option value="Hard">Hard</option>
      </select>
    </div>
  </>
)}

{activeTool === 'assignment' && (
  <>
    <div className="mb-4">
      <label className="block text-sm font-medium mb-2">
        Total Marks
      </label>
      <input
        type="number"
        min="1"
        max="100"
        value={assignmentTotalMarks}
        onChange={(e) => setAssignmentTotalMarks(Number(e.target.value))}
        className="w-full border rounded-lg px-3 py-2"
      />
    </div>

    <div className="mb-4">
      <label className="block text-sm font-medium mb-2">
        Difficulty Level
      </label>
      <select
        value={assignmentDifficulty}
        onChange={(e) => setAssignmentDifficulty(e.target.value)}
        className="w-full border rounded-lg px-3 py-2"
      >
        <option value="Easy">Easy</option>
        <option value="Medium">Medium</option>
        <option value="Hard">Hard</option>
      </select>
    </div>
  </>
)}

          </div>

          {activeTool === 'lesson-plan' && (
            <div>
              <label className="mb-1 block text-sm font-medium text-gray-700">
                Class Duration (minutes)
              </label>
              <input
                type="number"
                placeholder="e.g. 45"
                value={duration}
                onChange={(e) => setDuration(Number(e.target.value))}
                min={1}
                className="w-full rounded-lg border border-line p-3 text-sm"
              />
            </div>
          )}

          {activeTool === 'lesson-plan' && (
            <button
              onClick={handleGenerate}
              disabled={isGenerating}
              className="bg-blue-600 hover:bg-blue-700 text-white font-semibold px-5 py-2 rounded-lg disabled:opacity-50"
            >
              {isGenerating ? 'Generating...' : 'Generate Lesson Plan'}
            </button>
          )}

          {activeTool === 'notes' && (
            <button
              onClick={handleGenerateNotes}
              disabled={isGeneratingNotes}
              className="bg-blue-600 hover:bg-blue-700 text-white font-semibold px-5 py-2 rounded-lg disabled:opacity-50"
            >
              {isGeneratingNotes ? 'Generating...' : 'Generate Study Notes'}
            </button>
          )}

          {activeTool === 'assignment' && (
            <button
              onClick={handleGenerateAssignment}
              disabled={isGeneratingAssignment}
              className="bg-blue-600 hover:bg-blue-700 text-white font-semibold px-5 py-2 rounded-lg disabled:opacity-50"
            >
              {isGeneratingAssignment ? 'Generating...' : 'Generate Assignment'}
            </button>
          )}
          {activeTool === 'exam' && (
  <button
    onClick={handleGenerateExam}
    disabled={isGeneratingExam}
    className="bg-blue-600 hover:bg-blue-700 text-white font-semibold px-5 py-2 rounded-lg disabled:opacity-50"
  >
    {isGeneratingExam ? 'Generating...' : 'Generate Exam'}
  </button>
)}
        </div>
      </div>

      {activeTool === 'lesson-plan' && lessonPlan && (
        <div className="mt-6 rounded-lg border p-5">
          <h2 className="text-xl font-bold mb-4">
            Generated Lesson Plan
          </h2>

          <div className="prose max-w-none">
            <ReactMarkdown remarkPlugins={[remarkGfm]}>
              {lessonPlan}
            </ReactMarkdown>
          </div>
        </div>
      )}

      {activeTool === 'notes' && studyNotes && (
        <div className="mt-6 rounded-lg border p-5">
          <h2 className="text-xl font-bold mb-4">
            Generated Study Notes
          </h2>

          <div className="prose max-w-none">
            <ReactMarkdown remarkPlugins={[remarkGfm]}>
              {studyNotes}
            </ReactMarkdown>
          </div>
        </div>
      )}

      {activeTool === 'assignment' && assignment && (
        <div className="mt-6 rounded-lg border p-5">
          <h2 className="text-xl font-bold mb-4">
            Generated Assignment
          </h2>

          <div className="prose max-w-none">
            <ReactMarkdown remarkPlugins={[remarkGfm]}>
              {assignment}
            </ReactMarkdown>
          </div>
        </div>
      )}
      {activeTool === 'exam' && exam && (
  <div className="mt-6 rounded-lg border p-5">
    <h2 className="text-xl font-bold mb-4">
      Generated Examination Paper
    </h2>

    <div className="prose max-w-none">
      <ReactMarkdown remarkPlugins={[remarkGfm]}>
        {exam}
      </ReactMarkdown>
    </div>
  </div>
)}
    </div>
  )
}
