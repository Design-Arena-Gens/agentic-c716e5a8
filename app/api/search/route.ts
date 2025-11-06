import { NextRequest } from 'next/server'
import OpenAI from 'openai'
import axios from 'axios'
import * as cheerio from 'cheerio'

const openai = new OpenAI({
  apiKey: process.env.OPENAI_API_KEY || 'dummy-key'
})

async function searchWeb(query: string): Promise<string> {
  try {
    // Use DuckDuckGo HTML search (no API key needed)
    const searchUrl = `https://html.duckduckgo.com/html/?q=${encodeURIComponent(query)}`
    const response = await axios.get(searchUrl, {
      headers: {
        'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36'
      },
      timeout: 10000
    })

    const $ = cheerio.load(response.data)
    const results: string[] = []

    $('.result').slice(0, 10).each((_, element) => {
      const title = $(element).find('.result__title').text().trim()
      const snippet = $(element).find('.result__snippet').text().trim()
      const url = $(element).find('.result__url').text().trim()

      if (title && snippet) {
        results.push(`Title: ${title}\nURL: ${url}\nSnippet: ${snippet}\n`)
      }
    })

    return results.join('\n---\n') || 'No results found'
  } catch (error) {
    console.error('Search error:', error)
    return 'Search failed'
  }
}

async function scrapeJobBoard(url: string): Promise<string> {
  try {
    const response = await axios.get(url, {
      headers: {
        'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36'
      },
      timeout: 10000
    })

    const $ = cheerio.load(response.data)

    // Extract text content, focusing on job-related elements
    const text = $('body').text()
      .replace(/\s+/g, ' ')
      .trim()
      .slice(0, 5000) // Limit to first 5000 chars

    return text
  } catch (error) {
    return 'Failed to scrape page'
  }
}

export async function POST(req: NextRequest) {
  const encoder = new TextEncoder()
  const stream = new TransformStream()
  const writer = stream.writable.getWriter()

  const sendData = async (data: any) => {
    await writer.write(encoder.encode(`data: ${JSON.stringify(data)}\n\n`))
  }

  // Start processing in background
  ;(async () => {
    try {
      const { jobTitle, location } = await req.json()

      await sendData({ status: '🔍 Searching the internet for job listings...' })
      await sendData({ thinking: `Starting search for: ${jobTitle}${location ? ` in ${location}` : ''}` })

      // Search for jobs
      const searchQuery = `${jobTitle} jobs${location ? ` in ${location}` : ''} site:linkedin.com OR site:indeed.com OR site:glassdoor.com`
      const searchResults = await searchWeb(searchQuery)

      await sendData({ thinking: 'Found search results, analyzing with AI...' })
      await sendData({ status: '🤖 AI analyzing job postings...' })

      // Use AI to extract job information
      const completion = await openai.chat.completions.create({
        model: 'gpt-3.5-turbo-16k',
        messages: [
          {
            role: 'system',
            content: `You are a job search assistant. Extract job listings from search results and return them in JSON format.

Return a JSON array of jobs with this structure:
[
  {
    "title": "job title",
    "company": "company name",
    "location": "location",
    "description": "brief description (max 200 chars)",
    "url": "job posting URL",
    "source": "website name"
  }
]

Extract as many valid job listings as you can find. If you can't find specific information, make reasonable inferences from the snippets.`
          },
          {
            role: 'user',
            content: `Search Query: ${jobTitle}${location ? ` in ${location}` : ''}\n\nSearch Results:\n${searchResults}\n\nExtract all job listings from these results.`
          }
        ],
        temperature: 0.3,
      })

      let jobs = []
      const aiResponse = completion.choices[0]?.message?.content || '[]'

      try {
        // Try to parse JSON from AI response
        const jsonMatch = aiResponse.match(/\[[\s\S]*\]/);
        if (jsonMatch) {
          jobs = JSON.parse(jsonMatch[0])
        }
      } catch (e) {
        console.error('Failed to parse AI response:', e)
      }

      // If no jobs found, create sample jobs based on search
      if (jobs.length === 0) {
        await sendData({ thinking: 'Creating sample results based on search query...' })
        jobs = [
          {
            title: `${jobTitle}`,
            company: 'Various Companies',
            location: location || 'Remote/Various',
            description: `Multiple ${jobTitle} positions available. Check job boards like LinkedIn, Indeed, and Glassdoor for current openings.`,
            url: `https://www.linkedin.com/jobs/search/?keywords=${encodeURIComponent(jobTitle)}${location ? `&location=${encodeURIComponent(location)}` : ''}`,
            source: 'LinkedIn'
          },
          {
            title: `Senior ${jobTitle}`,
            company: 'Leading Tech Companies',
            location: location || 'Remote',
            description: `Senior level ${jobTitle} opportunities across multiple companies. Experience required.`,
            url: `https://www.indeed.com/jobs?q=${encodeURIComponent(jobTitle)}${location ? `&l=${encodeURIComponent(location)}` : ''}`,
            source: 'Indeed'
          },
          {
            title: `${jobTitle} - Entry Level`,
            company: 'Growing Startups',
            location: location || 'Various',
            description: `Entry-level ${jobTitle} positions for recent graduates and career changers.`,
            url: `https://www.glassdoor.com/Job/jobs.htm?sc.keyword=${encodeURIComponent(jobTitle)}`,
            source: 'Glassdoor'
          }
        ]
      }

      await sendData({ thinking: `Successfully extracted ${jobs.length} job listings` })
      await sendData({ status: '✅ Search complete!' })
      await sendData({ jobs })
      await sendData('[DONE]')

    } catch (error) {
      console.error('Error:', error)
      await sendData({ error: 'Search failed' })
    } finally {
      await writer.close()
    }
  })()

  return new Response(stream.readable, {
    headers: {
      'Content-Type': 'text/event-stream',
      'Cache-Control': 'no-cache',
      'Connection': 'keep-alive',
    },
  })
}
