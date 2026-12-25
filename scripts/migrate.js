// Chạy: cd server && npm run db:migrate
// 1. Tạo bảng trong Neon từ db/neon_schema.sql (trong thư mục server)
// 2. Nếu bảng còn trống, chép dữ liệu từ data/ và client/src/i18n/ vào Neon
require("dotenv").config({ path: require("path").join(__dirname, "../.env") })

const fs = require("fs")
const path = require("path")
const pool = require("../db")

const readJson = (name) =>
  JSON.parse(fs.readFileSync(path.join(__dirname, "../data", name), "utf8"))

const readI18n = (name) => {
  const file = path.join(__dirname, "../../client/src/i18n", name)
  return fs.existsSync(file) ? JSON.parse(fs.readFileSync(file, "utf8")) : {}
}

// Các trường có cột riêng; mọi trường còn lại đi vào details
const BASE_FIELDS = ["id", "title", "description", "category", "image", "created_at"]

const countRows = async (table) => {
  const { rows: [{ count }] } = await pool.query(`SELECT COUNT(*)::int AS count FROM ${table}`)
  return count
}

async function main() {
  const schema = fs.readFileSync(path.join(__dirname, "../db/neon_schema.sql"), "utf8")
  await pool.query(schema)
  console.log("Đã tạo bảng (nếu chưa có).")

  // projects
  const projectCount = await countRows("projects")
  if (projectCount === 0) {
    const projects = readJson("projects.json")
    for (const p of projects) {
      const details = {}
      for (const [key, value] of Object.entries(p)) {
        if (!BASE_FIELDS.includes(key)) details[key] = value
      }
      await pool.query(
        "INSERT INTO projects (title, description, category, image, details) VALUES ($1, $2, $3, $4, $5::jsonb)",
        [p.title, p.description || "", p.category || "", p.image || "", JSON.stringify(details)]
      )
    }
    console.log(`Đã chép ${projects.length} project.`)
  } else {
    console.log(`Bảng projects đã có ${projectCount} dòng, bỏ qua.`)
  }

  // timeline_items: đồng bộ lại từ vn.json/en.json mỗi lần chạy
  {
    const vn = readI18n("vn.json").timeline || []
    const en = readI18n("en.json").timeline || []
    await pool.query("DELETE FROM timeline_items")
    for (const [index, item] of vn.entries()) {
      const itemEn = en[index] || item
      await pool.query(
        `INSERT INTO timeline_items (position, year, title, description, title_en, description_en)
         VALUES ($1, $2, $3, $4, $5, $6)`,
        [index + 1, item.year, item.title, item.desc || "", itemEn.title || item.title, itemEn.desc || item.desc || ""]
      )
    }
    console.log(`Đã đồng bộ ${vn.length} mốc hành trình.`)
  }

  // skills
  const skillCount = await countRows("skills")
  if (skillCount === 0) {
    const skillsFile = path.join(__dirname, "../../client/src/data/skills.json")
    const skills = JSON.parse(fs.readFileSync(skillsFile, "utf8"))
    for (const [index, s] of skills.entries()) {
      await pool.query(
        "INSERT INTO skills (position, name, level, category) VALUES ($1, $2, $3, $4)",
        [index + 1, s.name, s.level || "", s.type || ""]
      )
    }
    console.log(`Đã chép ${skills.length} kỹ năng.`)
  } else {
    console.log(`Bảng skills đã có ${skillCount} dòng, bỏ qua.`)
  }

  // contact_messages
  const contactCount = await countRows("contact_messages")
  if (contactCount === 0) {
    const contacts = readJson("contacts.json")
    for (const c of contacts) {
      await pool.query(
        "INSERT INTO contact_messages (name, email, message, created_at) VALUES ($1, $2, $3, COALESCE($4::timestamptz, now()))",
        [c.name, c.email, c.message, c.createdAt || null]
      )
    }
    console.log(`Đã chép ${contacts.length} liên hệ.`)
  } else {
    console.log(`Bảng contact_messages đã có ${contactCount} dòng, bỏ qua.`)
  }
}

main()
  .catch((err) => {
    console.error("Migration lỗi:", err.message)
    process.exitCode = 1
  })
  .finally(() => pool.end())
