const { GoogleGenerativeAI } = require('@google/generative-ai');

const TRACK_KEYWORDS = {
  'full-stack': ['react', 'node', 'express', 'mongodb', 'javascript', 'typescript', 'html', 'css', 'sql', 'git'],
  frontend: ['react', 'javascript', 'typescript', 'html', 'css', 'tailwind', 'redux', 'next', 'ui'],
  backend: ['node', 'express', 'python', 'django', 'flask', 'mongodb', 'sql', 'postgres', 'api', 'docker'],
  'ui/ux': ['figma', 'wireframe', 'prototype', 'design', 'ux', 'ui', 'adobe', 'user research'],
  ai: ['python', 'machine learning', 'ml', 'deep learning', 'llm', 'pytorch', 'tensorflow', 'nlp', 'data'],
};

const fallbackScreen = ({ chosenTrack, packageTitle, declaredSkills, resumeName }) => {
  const trackLower = String(chosenTrack || '').toLowerCase();
  const skillsList = String(declaredSkills || '')
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean);

  let matchedKeywords = [];
  for (const [key, keywords] of Object.entries(TRACK_KEYWORDS)) {
    if (trackLower.includes(key)) {
      matchedKeywords = keywords.filter((kw) =>
        skillsList.some((s) => s.toLowerCase().includes(kw))
      );
      break;
    }
  }

  const baseScore = 62 + Math.min(skillsList.length * 4, 20) + Math.min(matchedKeywords.length * 4, 15);
  const score = Math.max(50, Math.min(96, baseScore));

  return {
    aiMatchScore: score,
    aiExtractedSkills: skillsList.slice(0, 8),
    aiSummary: `Candidate applied for ${packageTitle || 'Internship'} (${chosenTrack || 'General'}). Declared skills: ${
      skillsList.join(', ') || 'None specified'
    }. CV uploaded: ${resumeName || 'resume.pdf'}.`,
  };
};

async function screenInternResume({ fileBuffer, mimeType, chosenTrack, packageTitle, declaredSkills, resumeName }) {
  if (!process.env.GEMINI_API_KEY || !fileBuffer) {
    return fallbackScreen({ chosenTrack, packageTitle, declaredSkills, resumeName });
  }

  try {
    const genAI = new GoogleGenerativeAI(process.env.GEMINI_API_KEY);
    const model = genAI.getGenerativeModel({ model: 'gemini-2.0-flash' });

    const prompt = `You are a technical internship recruiter at NexByte. Review the attached PDF resume for:
Track: ${chosenTrack || 'Full-Stack Web Development'}
Package: ${packageTitle || 'Internship'}
Declared Skills: ${declaredSkills || 'N/A'}

Respond ONLY with valid JSON (no markdown fences) matching this schema:
{
  "matchScore": <integer 0-100>,
  "extractedSkills": ["skill1", "skill2", ... up to 8 concise skills],
  "summary": "<2-3 sentence objective screening summary mentioning education, key strengths, and fit>"
}`;

    const result = await model.generateContent([
      {
        inlineData: {
          mimeType: mimeType || 'application/pdf',
          data: fileBuffer.toString('base64'),
        },
      },
      prompt,
    ]);

    const rawText = (result?.response?.text() || '').trim();
    const cleaned = rawText.replace(/^```json\s*/i, '').replace(/^```\s*/i, '').replace(/\s*```$/i, '');
    const parsed = JSON.parse(cleaned);

    const scoreNum = Number(parsed.matchScore);
    return {
      aiMatchScore: Number.isFinite(scoreNum) ? Math.max(0, Math.min(100, Math.round(scoreNum))) : 75,
      aiExtractedSkills: Array.isArray(parsed.extractedSkills)
        ? parsed.extractedSkills.map((s) => String(s).trim()).filter(Boolean).slice(0, 8)
        : [],
      aiSummary: String(parsed.summary || '').trim() || fallbackScreen({ chosenTrack, packageTitle, declaredSkills, resumeName }).aiSummary,
    };
  } catch (err) {
    console.warn('AI CV screening fallback triggered:', err.message);
    return fallbackScreen({ chosenTrack, packageTitle, declaredSkills, resumeName });
  }
}

module.exports = { screenInternResume };
