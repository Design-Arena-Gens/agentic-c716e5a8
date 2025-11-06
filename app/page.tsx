'use client'

import { useState } from 'react'

interface Job {
  title: string
  company: string
  location: string
  description: string
  url: string
  source: string
}

interface SearchResult {
  jobs: Job[]
  thinking: string[]
}

export default function Home() {
  const [jobTitle, setJobTitle] = useState('')
  const [location, setLocation] = useState('')
  const [loading, setLoading] = useState(false)
  const [status, setStatus] = useState('')
  const [results, setResults] = useState<SearchResult | null>(null)
  const [error, setError] = useState('')

  const searchJobs = async () => {
    if (!jobTitle.trim()) {
      setError('Please enter a job title')
      return
    }

    setLoading(true)
    setError('')
    setResults(null)
    setStatus('Initializing AI agent...')

    try {
      const response = await fetch('/api/search', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ jobTitle, location })
      })

      if (!response.ok) {
        throw new Error('Search failed')
      }

      const reader = response.body?.getReader()
      const decoder = new TextDecoder()

      if (!reader) throw new Error('No reader available')

      let buffer = ''

      while (true) {
        const { done, value } = await reader.read()
        if (done) break

        buffer += decoder.decode(value, { stream: true })
        const lines = buffer.split('\n')
        buffer = lines.pop() || ''

        for (const line of lines) {
          if (line.startsWith('data: ')) {
            const data = line.slice(6)
            if (data === '[DONE]') continue

            try {
              const parsed = JSON.parse(data)
              if (parsed.status) {
                setStatus(parsed.status)
              }
              if (parsed.thinking) {
                setResults(prev => ({
                  jobs: prev?.jobs || [],
                  thinking: [...(prev?.thinking || []), parsed.thinking]
                }))
              }
              if (parsed.jobs) {
                setResults(prev => ({
                  jobs: parsed.jobs,
                  thinking: prev?.thinking || []
                }))
              }
            } catch (e) {
              // Skip invalid JSON
            }
          }
        }
      }

      setStatus('Search complete!')
    } catch (err) {
      setError('Failed to search jobs. Please try again.')
      console.error(err)
    } finally {
      setLoading(false)
    }
  }

  return (
    <div className="container">
      <div className="header">
        <h1>🤖 AI Job Search Agent</h1>
        <p>Realtime internet searching powered by AI</p>
      </div>

      <div className="search-card">
        <div className="input-group">
          <input
            type="text"
            className="input-field"
            placeholder="Job title (e.g., Software Engineer)"
            value={jobTitle}
            onChange={(e) => setJobTitle(e.target.value)}
            onKeyPress={(e) => e.key === 'Enter' && !loading && searchJobs()}
          />
          <input
            type="text"
            className="input-field"
            placeholder="Location (optional)"
            value={location}
            onChange={(e) => setLocation(e.target.value)}
            onKeyPress={(e) => e.key === 'Enter' && !loading && searchJobs()}
          />
          <button
            className="search-btn"
            onClick={searchJobs}
            disabled={loading}
          >
            {loading ? 'Searching...' : 'Search'}
          </button>
        </div>

        {loading && (
          <div className="status">
            <div className="spinner"></div>
            <span>{status}</span>
          </div>
        )}

        {error && (
          <div className="error">{error}</div>
        )}
      </div>

      {results && (
        <div className="results-container">
          {results.thinking.length > 0 && (
            <div>
              <h3>🧠 Agent Thinking Process</h3>
              {results.thinking.map((thought, idx) => (
                <div key={idx} className="thinking">
                  {thought}
                </div>
              ))}
            </div>
          )}

          <h2>💼 Found {results.jobs.length} Jobs</h2>

          {results.jobs.length === 0 ? (
            <p>No jobs found. Try different search terms.</p>
          ) : (
            results.jobs.map((job, idx) => (
              <div key={idx} className="job-card">
                <h3 className="job-title">{job.title}</h3>
                <div className="job-company">{job.company}</div>
                {job.location && <div className="job-location">📍 {job.location}</div>}
                <p className="job-description">{job.description}</p>
                <div style={{ display: 'flex', gap: '1rem', alignItems: 'center' }}>
                  <a href={job.url} target="_blank" rel="noopener noreferrer" className="job-link">
                    View Job
                  </a>
                  <span style={{ color: '#999', fontSize: '0.9rem' }}>Source: {job.source}</span>
                </div>
              </div>
            ))
          )}
        </div>
      )}
    </div>
  )
}
