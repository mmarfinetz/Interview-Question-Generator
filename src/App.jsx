import { useReducer } from 'react'
import './App.css'

// API configuration is kept in one place so it is easy to review or change.
const ANTHROPIC_ENDPOINT = 'https://api.anthropic.com/v1/messages'
const ANTHROPIC_MODEL = 'claude-haiku-4-5-20251001'
const SYSTEM_PROMPT =
  'You are an expert hiring manager and interviewer. Generate exactly 3 thoughtful, role-specific interview questions. Return only a JSON object in this shape: {"questions":["...","...","..."]}. Do not wrap the JSON in Markdown.'

// This is the complete shape of the UI state for the generator.
const initialGeneratorState = {
  jobTitle: '',
  questions: [],
  error: '',
  validationError: '',
  isLoading: false,
}

// Custom errors let the UI show specific messages without guessing the cause.
class ResponseFormatError extends Error {
  constructor() {
    super('Unexpected response format. Try again.')
    this.name = 'ResponseFormatError'
  }
}

class ApiHttpError extends Error {
  constructor(status, message) {
    super(`Anthropic API error ${status}: ${message}`)
    this.name = 'ApiHttpError'
  }
}

// The reducer keeps state transitions explicit and easy to explain.
function generatorReducer(state, action) {
  if (action.type === 'jobTitleChanged') {
    return { ...state, jobTitle: action.value, validationError: '' }
  }
  if (action.type === 'validationFailed') {
    return { ...state, validationError: action.message }
  }
  if (action.type === 'requestStarted') {
    return { ...state, questions: [], error: '', isLoading: true }
  }
  if (action.type === 'requestSucceeded') {
    return { ...state, questions: action.questions }
  }
  if (action.type === 'requestFailed') {
    return { ...state, error: action.message }
  }
  if (action.type === 'requestFinished') {
    return { ...state, isLoading: false }
  }
  if (action.type === 'reset') return initialGeneratorState
  return state
}

// Validate before calling the API so empty input never creates a network request.
function validateJobTitle(jobTitle) {
  if (!jobTitle.trim()) return 'Enter a job title.'
  if (jobTitle.trim().length > 80) return 'Use a shorter role title.'
  if (/@|\b\d{3}[-.\s]?\d{3}[-.\s]?\d{4}\b/.test(jobTitle)) {
    return 'Use a role title only, without personal contact details.'
  }
  return ''
}

// Build the exact Anthropic Messages API payload in one focused helper.
function buildRequestBody(jobTitle) {
  return {
    model: ANTHROPIC_MODEL,
    max_tokens: 512,
    system: SYSTEM_PROMPT,
    messages: [
      {
        role: 'user',
        content: `Generate 3 interview questions for a ${jobTitle} role.`,
      },
    ],
  }
}

// Vite exposes browser-safe environment variables through import.meta.env.
function readApiKey() {
  const apiKey = import.meta.env.VITE_ANTHROPIC_API_KEY
  if (!apiKey) {
    throw new Error('Missing VITE_ANTHROPIC_API_KEY. Add it to .env.')
  }
  return apiKey
}

// Anthropic HTTP errors include useful JSON details, so read them if possible.
async function readHttpError(response) {
  try {
    const payload = await response.json()
    return payload?.error?.message || response.statusText || 'Unknown error'
  } catch {
    return response.statusText || 'Unknown error'
  }
}

// The model is asked for JSON, and this function is the only JSON.parse point.
function parseJsonText(text) {
  try {
    return JSON.parse(getJsonCandidate(text))
  } catch {
    throw new ResponseFormatError()
  }
}

// Some model responses wrap valid JSON in a Markdown fence; strip that safely.
function getJsonCandidate(text) {
  const trimmedText = text.trim()
  const fencedJson = trimmedText.match(/^```(?:json)?\s*([\s\S]*?)\s*```$/i)
  if (fencedJson) return fencedJson[1].trim()

  const objectStart = trimmedText.indexOf('{')
  const objectEnd = trimmedText.lastIndexOf('}')
  if (objectStart !== -1 && objectEnd > objectStart) {
    return trimmedText.slice(objectStart, objectEnd + 1)
  }

  return trimmedText
}

// Accept the requested object shape and a defensive top-level array fallback.
function normalizeQuestions(parsedText) {
  const questions = Array.isArray(parsedText) ? parsedText : parsedText?.questions
  if (!Array.isArray(questions) || questions.length !== 3) {
    throw new ResponseFormatError()
  }
  return questions
}

// Convert the Anthropic response into exactly three display-ready strings.
function extractQuestions(responsePayload) {
  const responseText = responsePayload?.content?.[0]?.text
  if (typeof responseText !== 'string') throw new ResponseFormatError()

  const questions = normalizeQuestions(parseJsonText(responseText))
  if (questions.some((question) => typeof question !== 'string')) {
    throw new ResponseFormatError()
  }

  const cleanQuestions = questions.map((question) => question.trim())
  if (cleanQuestions.some((question) => !question)) throw new ResponseFormatError()
  return cleanQuestions
}

// This is the single network function used by the app.
async function fetchInterviewQuestions(jobTitle) {
  const response = await fetch(ANTHROPIC_ENDPOINT, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'x-api-key': readApiKey(),
      'anthropic-version': '2023-06-01',
      'anthropic-dangerous-direct-browser-access': 'true',
    },
    body: JSON.stringify(buildRequestBody(jobTitle)),
  })

  if (!response.ok) {
    throw new ApiHttpError(response.status, await readHttpError(response))
  }
  return extractQuestions(await response.json())
}

// Keep error messages readable for users, not just developers.
function getReadableError(error) {
  if (error instanceof ResponseFormatError) return error.message
  if (error instanceof TypeError) return 'Network error — check your connection'
  return error.message || 'Something went wrong. Try again.'
}

// Submit flow: validate, call the API, update state, always clear loading.
async function handleGenerate(event, jobTitle, dispatch) {
  event.preventDefault()
  const validationMessage = validateJobTitle(jobTitle)
  if (validationMessage) {
    dispatch({ type: 'validationFailed', message: validationMessage })
    return
  }

  dispatch({ type: 'requestStarted' })
  try {
    const questions = await fetchInterviewQuestions(jobTitle.trim())
    dispatch({ type: 'requestSucceeded', questions })
  } catch (requestError) {
    dispatch({ type: 'requestFailed', message: getReadableError(requestError) })
  } finally {
    dispatch({ type: 'requestFinished' })
  }
}

// Small components make the UI easy to present one piece at a time.
function Heading() {
  return (
    <div className="heading-group">
      <p className="eyebrow">Portfolio Demo</p>
      <h1 id="page-title">Interview Question Generator</h1>
    </div>
  )
}

function JobTitleField({ value, error, dispatch }) {
  return (
    <div className="field-group">
      <label htmlFor="job-title">Job Title</label>
      <input
        id="job-title"
        type="text"
        value={value}
        onChange={(event) =>
          dispatch({ type: 'jobTitleChanged', value: event.target.value })
        }
        placeholder="e.g. Customer Success Manager"
        aria-describedby={error ? 'job-title-error' : undefined}
      />
      {error && (
        <p className="field-error" id="job-title-error">
          {error}
        </p>
      )}
    </div>
  )
}

function ActionRow({ isLoading, showReset, dispatch }) {
  return (
    <div className="action-row">
      <button type="submit" disabled={isLoading}>
        {isLoading ? 'Generating...' : 'Generate Questions'}
      </button>
      {showReset && (
        <button
          type="button"
          className="secondary"
          onClick={() => dispatch({ type: 'reset' })}
        >
          Try another title
        </button>
      )}
    </div>
  )
}

function QuestionForm({ state, dispatch }) {
  const showReset = state.questions.length > 0 || Boolean(state.error)

  return (
    <form
      className="question-form"
      onSubmit={(event) => handleGenerate(event, state.jobTitle, dispatch)}
      noValidate
    >
      <JobTitleField
        value={state.jobTitle}
        error={state.validationError}
        dispatch={dispatch}
      />
      <ActionRow
        isLoading={state.isLoading}
        showReset={showReset}
        dispatch={dispatch}
      />
    </form>
  )
}

function ResultsPanel({ state }) {
  const isEmpty = !state.isLoading && !state.error && state.questions.length === 0

  return (
    <section className="results-panel" aria-live="polite">
      {state.isLoading && <p className="loading">Generating...</p>}
      {state.error && <p className="alert">{state.error}</p>}
      {state.questions.length > 0 && (
        <ol className="question-list">
          {state.questions.map((question, index) => (
            <li key={`${index}-${question}`}>{question}</li>
          ))}
        </ol>
      )}
      {isEmpty && <p className="empty-state">Ready.</p>}
    </section>
  )
}

// App wires the reducer state to the visible page.
export default function App() {
  const [state, dispatch] = useReducer(generatorReducer, initialGeneratorState)

  return (
    <main className="app-shell">
      <section className="generator-panel" aria-labelledby="page-title">
        <Heading />
        <QuestionForm state={state} dispatch={dispatch} />
        <ResultsPanel state={state} />
      </section>
    </main>
  )
}
