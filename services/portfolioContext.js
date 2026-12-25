const pool = require("../db")

// Giới hạn độ dài ngữ cảnh gửi cho Gemini
const MAX_CONTEXT_CHARS = 6000

const list = (value) => {
  if (Array.isArray(value)) return value.filter(Boolean).join("; ")
  return value ? String(value) : ""
}

const projectLine = (p) => {
  const d = p.details || {}
  const areas = Array.isArray(d.areas)
    ? d.areas.map((a) => `${a.title}: ${list(a.features)}`).join(" | ")
    : ""

  return [
    `- #${d.number ?? ""} ${p.title} (${p.category || "không rõ"})`,
    p.description && `  Mô tả: ${p.description}`,
    d.problem && `  Vấn đề: ${d.problem}`,
    list(d.features) && `  Tính năng: ${list(d.features)}`,
    areas && `  Khu vực: ${areas}`,
    list(d.architecture) && `  Kiến trúc: ${list(d.architecture)}`,
    list(d.challenges) && `  Thách thức: ${list(d.challenges)}`,
    list(d.future) && `  Hướng phát triển: ${list(d.future)}`,
    list(d.stack) && `  Công nghệ: ${list(d.stack)}`,
    d.github && `  GitHub: ${d.github}`,
    d.demo && `  Demo: ${d.demo}`
  ].filter(Boolean).join("\n")
}

const timelineLine = (t) => `- ${t.year}: ${t.title} – ${t.description}`

const skillsByCategory = (skills) => {
  const groups = new Map()
  for (const s of skills) {
    const key = s.category || "khác"
    if (!groups.has(key)) groups.set(key, [])
    groups.get(key).push(s.level ? `${s.name} (${s.level})` : s.name)
  }
  return [...groups].map(([category, names]) => `- ${category}: ${names.join(", ")}`).join("\n")
}

const buildPortfolioContext = async () => {
  const [projects, timeline, skills] = await Promise.all([
    pool.query("SELECT title, description, category, details FROM projects ORDER BY id ASC"),
    pool.query("SELECT year, title, description FROM timeline_items ORDER BY position ASC"),
    pool.query("SELECT name, level, category FROM skills ORDER BY position ASC")
  ])

  const sections = [
    "Dữ liệu portfolio (đây là nguồn duy nhất để trả lời về dự án, hành trình và kỹ năng):",
    "## Dự án\n" + projects.rows.map(projectLine).join("\n"),
    "## Hành trình\n" + timeline.rows.map(timelineLine).join("\n"),
    "## Kỹ năng\n" + skillsByCategory(skills.rows)
  ]

  return sections.join("\n\n").slice(0, MAX_CONTEXT_CHARS)
}

module.exports = { buildPortfolioContext }
