const { Pool } = require("pg")
require("dotenv").config()

if (!process.env.DATABASE_URL) {
  console.warn("DATABASE_URL chưa được cấu hình trong server/.env")
}

const pool = new Pool({
  connectionString: process.env.DATABASE_URL,
  ssl: { rejectUnauthorized: true },
  max: 5
})

pool.on("error", (err) => {
  console.error("PostgreSQL pool error:", err.message)
})

module.exports = pool
