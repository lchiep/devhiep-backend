const fs = require("fs")
const path = require("path")
const pool = require("../db")

const isId = (value) => /^\d+$/.test(String(value))

const fail = (res, name, err) => {
  console.error(`${name} error:`, err.message)
  res.status(500).json({ msg: "Server error" })
}

// Các trường chi tiết không có cột riêng, lưu trong cột details (jsonb)
const DETAIL_FIELDS = [
  "number", "problem", "features", "architecture", "challenges", "future",
  "stack", "github", "demo", "gallery", "areas"
]

// Multipart gửi mảng/object dưới dạng chuỗi JSON, nên cần parse lại
const parseValue = (value) => {
  if (typeof value !== "string") return value
  const trimmed = value.trim()
  if (trimmed.startsWith("[") || trimmed.startsWith("{")) {
    try {
      return JSON.parse(trimmed)
    } catch {
      return trimmed
    }
  }
  return trimmed
}

const readDetails = (body) => {
  const details = {}
  for (const key of DETAIL_FIELDS) {
    if (body[key] === undefined || body[key] === null || body[key] === "") continue
    details[key] = parseValue(body[key])
  }
  if (details.number !== undefined) details.number = Number(details.number)
  return details
}

// Gộp cột cố định với details để trả về đúng dạng frontend đang dùng
const toProject = ({ details, ...row }) => ({ ...(details || {}), ...row })

const COLUMNS = "id, title, description, category, image, details"

// GET
exports.getProjects = async (req, res) => {
  try {
    const { rows } = await pool.query(
      `SELECT ${COLUMNS} FROM projects ORDER BY id ASC`
    )
    res.json(rows.map(toProject))
  } catch (err) {
    fail(res, "getProjects", err)
  }
}

exports.getProjectById = async (req, res) => {
  if (!isId(req.params.id)) {
    return res.status(404).json({ msg: "Project not found" })
  }

  try {
    const { rows } = await pool.query(
      `SELECT ${COLUMNS} FROM projects WHERE id = $1`,
      [req.params.id]
    )

    if (!rows[0]) {
      return res.status(404).json({ msg: "Project not found" })
    }

    res.json(toProject(rows[0]))
  } catch (err) {
    fail(res, "getProjectById", err)
  }
}

// CREATE
exports.createProject = async (req, res) => {
  const { title, description, category } = req.body

  if (!title) {
    return res.status(400).json({ msg: "Title is required" })
  }

  const image = req.file ? `/uploads/${req.file.filename}` : ""
  const details = readDetails(req.body)

  try {
    const { rows } = await pool.query(
      `INSERT INTO projects (title, description, category, image, details)
       VALUES ($1, $2, $3, $4, $5::jsonb)
       RETURNING ${COLUMNS}`,
      [title, description || "", category || "", image, JSON.stringify(details)]
    )

    res.json(toProject(rows[0]))
  } catch (err) {
    fail(res, "createProject", err)
  }
}

// UPDATE
// Không gửi trường chi tiết nào thì giữ nguyên details cũ
exports.updateProject = async (req, res) => {
  if (!isId(req.params.id)) {
    return res.status(404).json({ msg: "Project not found" })
  }

  const { title, description, category } = req.body
  const newImage = req.file ? `/uploads/${req.file.filename}` : null
  const details = readDetails(req.body)
  const newDetails = Object.keys(details).length > 0 ? JSON.stringify(details) : null

  try {
    const { rows } = await pool.query(
      `UPDATE projects
       SET title = $1,
           description = $2,
           category = $3,
           image = COALESCE($4, image),
           details = COALESCE($5::jsonb, details)
       WHERE id = $6
       RETURNING ${COLUMNS}`,
      [title, description || "", category || "", newImage, newDetails, req.params.id]
    )

    if (!rows[0]) {
      return res.status(404).json({ msg: "Project not found" })
    }

    res.json(toProject(rows[0]))
  } catch (err) {
    fail(res, "updateProject", err)
  }
}

// DELETE
exports.deleteProject = async (req, res) => {
  if (!isId(req.params.id)) {
    return res.status(404).json({ msg: "Project not found" })
  }

  try {
    const { rows } = await pool.query(
      "DELETE FROM projects WHERE id = $1 RETURNING image",
      [req.params.id]
    )

    if (!rows[0]) {
      return res.status(404).json({ msg: "Project not found" })
    }

    // xóa file ảnh nếu có
    const image = rows[0].image
    if (image) {
      const imagePath = path.join(__dirname, "..", image)
      if (fs.existsSync(imagePath)) {
        fs.unlinkSync(imagePath)
      }
    }

    res.json({ msg: "Deleted successfully" })
  } catch (err) {
    fail(res, "deleteProject", err)
  }
}
