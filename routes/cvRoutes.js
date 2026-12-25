const router = require("express").Router()
const auth = require("../middleware/authMiddleware")

const {
  getLatestCv,
  getCvInfo,
  uploadCv,
  handleUpload
} = require("../controllers/cvController")

// PUBLIC
router.get("/", getLatestCv)
router.get("/info", getCvInfo)

// ADMIN
router.post("/", auth, handleUpload, uploadCv)

module.exports = router
