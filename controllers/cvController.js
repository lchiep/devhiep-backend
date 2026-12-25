const multer = require("multer")
const pool = require("../db")

const MAX_SIZE = 5 * 1024 * 1024
const DOWNLOAD_NAME = "CV-DevHiep.pdf"

// CV được giữ trong bộ nhớ rồi ghi thẳng vào Neon, không lưu file trên ổ đĩa
const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: MAX_SIZE },
  fileFilter: (req, file, cb) => {
    if (file.mimetype === "application/pdf") cb(null, true)
    else cb(new Error("Chỉ chấp nhận file PDF"), false)
  }
})

exports.handleUpload = (req, res, next) =>
  upload.single("cv")(req, res, (err) => {
    if (!err) return next()
    const msg = err.code === "LIMIT_FILE_SIZE" ? "File tối đa 5MB" : err.message
    res.status(400).json({ msg })
  })

// GET /api/cv - tải CV mới nhất
exports.getLatestCv = async (req, res) => {
  try {
    const { rows } = await pool.query(
      "SELECT data FROM cv_files ORDER BY uploaded_at DESC, id DESC LIMIT 1"
    )
    if (!rows[0]) {
      return res.status(404).json({ msg: "Chưa có CV" })
    }
    res.setHeader("Content-Type", "application/pdf")
    res.setHeader("Content-Disposition", `attachment; filename="${DOWNLOAD_NAME}"`)
    res.setHeader("Cache-Control", "no-cache")
    res.send(rows[0].data)
  } catch (err) {
    console.error("getLatestCv error:", err.message)
    res.status(500).json({ msg: "Server error" })
  }
}

// GET /api/cv/info - thông tin CV hiện tại (không tải file)
exports.getCvInfo = async (req, res) => {
  try {
    const { rows } = await pool.query(
      "SELECT filename, uploaded_at FROM cv_files ORDER BY uploaded_at DESC, id DESC LIMIT 1"
    )
    if (!rows[0]) return res.json(null)
    res.json({ filename: rows[0].filename, uploadedAt: rows[0].uploaded_at })
  } catch (err) {
    console.error("getCvInfo error:", err.message)
    res.status(500).json({ msg: "Server error" })
  }
}

// POST /api/cv - admin tải CV mới lên, chỉ giữ bản mới nhất
exports.uploadCv = async (req, res) => {
  if (!req.file) {
    return res.status(400).json({ msg: "Chưa chọn file PDF" })
  }
  // PDF hợp lệ có thể có vài byte thừa trước "%PDF", nên tìm trong 1024 byte đầu
  const head = req.file.buffer.subarray(0, 1024).toString("latin1")
  if (!head.includes("%PDF")) {
    console.error(
      "Upload CV bị từ chối, đầu file:",
      req.file.buffer.subarray(0, 16).toString("hex"),
      "| tên:", req.file.originalname,
      "| size:", req.file.size
    )
    return res.status(400).json({ msg: "File không phải PDF hợp lệ" })
  }

  try {
    const { rows } = await pool.query(
      `INSERT INTO cv_files (filename, mime_type, data)
       VALUES ($1, $2, $3)
       RETURNING id, filename, uploaded_at`,
      [req.file.originalname, req.file.mimetype, req.file.buffer]
    )
    await pool.query("DELETE FROM cv_files WHERE id <> $1", [rows[0].id])

    res.json({ filename: rows[0].filename, uploadedAt: rows[0].uploaded_at })
  } catch (err) {
    console.error("uploadCv error:", err.message)
    res.status(500).json({ msg: "Server error" })
  }
}
