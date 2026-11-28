import Groq from 'groq-sdk'
import { ISection } from '../models'

const client = new Groq({
  apiKey: process.env.GROQ_API_KEY || '',
})

const DEFAULT_MODEL = process.env.GROQ_MODEL || 'openai/gpt-oss-120b'

export type QuestionType = {
  type: string
  count: number
  marks: number
}

export type ParsedPaper = {
  subject: string
  className: string
  timeAllowed: string
  totalMarks: number
  sections: ISection[]
  answerKey: { questionId: string; answer: string }[]
}

function buildPrompt(
  questionTypes: QuestionType[],
  additionalInstructions: string,
  fileName?: string
): string {
  const totalQuestions = questionTypes.reduce((s, q) => s + q.count, 0) //MCQ → 10 Short Answer → 5 Long Answer → 3 total = 18

  const totalMarks = questionTypes.reduce(
    (s, q) => s + q.count * q.marks,    //10*1 = 10 + 5 *2 = 10 + 3*5 = 15 total = 35
    0
  )

  const qtDesc = questionTypes
    .map((q) => `- ${q.count} × ${q.type} (${q.marks} mark each)`)
    .join('\n')

  return `
You are an expert teacher creating an exam question paper.

Generate a structured question paper with the following requirements:

${qtDesc}

Total Questions: ${totalQuestions}
Total Marks: ${totalMarks}

${fileName ? `Reference material: ${fileName}` : ''}

${
  additionalInstructions
    ? `Additional instructions: ${additionalInstructions}`
    : ''
}

IMPORTANT:
Respond ONLY with a valid JSON object.
No markdown.
No backticks.
No explanation.

The JSON must follow this exact structure:

{
  "subject": "string (infer from context or use 'General Science')",
  "className": "string (e.g. '8th')",
  "timeAllowed": "string (e.g. '45 minutes')",
  "totalMarks": number,
  "sections": [
    {
      "title": "Section A",
      "instruction": "Attempt all questions. Each question carries N marks.",
      "questions": [
        {
          "id": "A1",
          "text": "Full question text here",
          "difficulty": "Easy",
          "marks": number
        }
      ]
    }
  ],
  "answerKey": [
    {
      "questionId": "A1",
      "answer": "Concise answer here"
    }
  ]
}

Rules:
- Group questions into sections by type
- Section A = first type
- Section B = second type
- Assign difficulty:
  - 40% Easy
  - 40% Moderate
  - 20% Hard
- Difficulty values must be exactly:
  - "Easy"
  - "Moderate"
  - "Hard"
- Each section instruction must mention marks per question
- Questions must be educationally appropriate
- Answer key must have one entry per question
- Return ONLY the JSON object
`
}

export async function generateQuestionPaper(
  questionTypes: QuestionType[],
  additionalInstructions: string,
  fileName?: string
): Promise<ParsedPaper> {
  try {
    const prompt = buildPrompt(
      questionTypes,
      additionalInstructions,
      fileName
    )

    const completion = await client.chat.completions.create({
      model: DEFAULT_MODEL,
      temperature: 0.7,
      response_format: {
        type: 'json_object',
      },
      messages: [
        {
          role: 'system',
          content:
            'You are a helpful AI that ONLY returns valid JSON.',
        },
        {
          role: 'user',
          content: prompt,
        },
      ],
    })

    const raw =
      completion.choices[0]?.message?.content || '{}'

    // Clean accidental markdown or extract raw JSON substring
    let cleaned = raw.trim()
    const jsonStart = cleaned.indexOf('{')
    const jsonEnd = cleaned.lastIndexOf('}')
    if (jsonStart !== -1 && jsonEnd !== -1 && jsonEnd > jsonStart) {
      cleaned = cleaned.slice(jsonStart, jsonEnd + 1)
    } else {
      cleaned = cleaned
        .replace(/^```json\s*/i, '')
        .replace(/^```\s*/i, '')
        .replace(/```\s*$/i, '')
        .trim()
    }

    const parsed: ParsedPaper = JSON.parse(cleaned)

    // Basic validation
    if (!parsed.sections || !Array.isArray(parsed.sections)) {
      throw new Error('Invalid AI response: missing sections array')
    }

    // Normalize sections and enforce difficulty enum ('Easy' | 'Moderate' | 'Hard')
    parsed.sections = parsed.sections.map((section, si) => ({
      title: section.title || `Section ${String.fromCharCode(65 + si)}`,
      instruction: section.instruction || 'Attempt all questions.',
      questions: Array.isArray(section.questions)
        ? section.questions.map((q, qi) => {
            const rawDiff = String(q.difficulty || '').toLowerCase()
            let difficulty: 'Easy' | 'Moderate' | 'Hard' = 'Moderate'
            if (rawDiff.includes('easy')) difficulty = 'Easy'
            else if (rawDiff.includes('hard') || rawDiff.includes('diff')) difficulty = 'Hard'

            return {
              id: q.id || `${String.fromCharCode(65 + si)}${qi + 1}`,
              text: q.text || `Question ${qi + 1}`,
              difficulty,
              marks: typeof q.marks === 'number' && q.marks > 0 ? q.marks : 1,
            }
          })
        : [],
    }))

    if (!parsed.answerKey || !Array.isArray(parsed.answerKey)) {
      parsed.answerKey = []
    }

    return parsed
  } catch (error: any) {
    console.error('Question paper generation error:', error)
    throw new Error(error?.message ? `Generation failed: ${error.message}` : 'Failed to generate question paper')
  }
}

export async function generateToolkitOutput(
  tool: 'question-generator' | 'rubric-builder' | 'lesson-planner' | 'feedback-ai' | 'essay-evaluator',
  title: string,
  input: string
): Promise<string> {
  const labels: Record<typeof tool, string> = {
    'question-generator': 'Generate classroom-ready questions with answers',
    'rubric-builder': 'Create a marking rubric with criteria and levels',
    'lesson-planner': 'Create a structured lesson plan',
    'feedback-ai': 'Write constructive teacher feedback',
    'essay-evaluator': 'Evaluate an essay response with score and comments',
  }

  try {
    const completion = await client.chat.completions.create({
      model: DEFAULT_MODEL,
      temperature: 0.5,
      messages: [
        {
          role: 'system',
          content: 'You are an expert teaching assistant. Return concise, classroom-ready content in plain text with clear headings.',
        },
        {
          role: 'user',
          content: `${labels[tool]}\nTitle: ${title}\nTeacher input:\n${input}`,
        },
      ],
    })

    return completion.choices[0]?.message?.content?.trim() || 'No output generated.'
  } catch (error: any) {
    console.error('Toolkit generation error:', error)
    throw new Error(error?.message ? `Toolkit generation failed: ${error.message}` : 'Failed to generate toolkit output')
  }
}
