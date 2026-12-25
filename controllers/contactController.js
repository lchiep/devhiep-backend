const nodemailer = require("nodemailer")
const pool = require("../db")

const transporter = nodemailer.createTransport({
  service: "gmail",
  auth: {
    user: process.env.EMAIL_USER,
    pass: process.env.EMAIL_PASS,
  },
})

const fail = (res, name, err) => {
  console.error(`${name} error:`, err.message)
  res.status(500).json({ msg: "Server error" })
}

exports.getContacts = async (req, res) => {
  try {
    const { rows } = await pool.query(
      `SELECT id, name, email, message, created_at AS "createdAt"
       FROM contact_messages
       ORDER BY created_at ASC, id ASC`
    )
    res.json(rows)
  } catch (err) {
    fail(res, "getContacts", err)
  }
}

exports.createContact = async (req, res) => {
  const { name, email, message } = req.body

  if (!name || !email || !message) {
    return res.status(400).json({ msg: "Name, email and message are required" })
  }

  let newContact
  try {
    const { rows } = await pool.query(
      `INSERT INTO contact_messages (name, email, message)
       VALUES ($1, $2, $3)
       RETURNING id, name, email, message, created_at AS "createdAt"`,
      [name, email, message]
    )
    newContact = rows[0]
  } catch (err) {
    return fail(res, "createContact", err)
  }

  // Trả về success TRƯỚC khi gửi mail
  res.json(newContact)

  // Gửi mail sau - nếu lỗi không ảnh hưởng response
  if (process.env.EMAIL_USER && process.env.EMAIL_PASS) {
    transporter.sendMail({
      from: process.env.EMAIL_USER,
      to: process.env.EMAIL_USER,
      subject: `[Portfolio] New message from ${newContact.name}`,
      html: `
        <h3>New contact from DevHiep Portfolio</h3>
        <p><b>Name:</b> ${newContact.name}</p>
        <p><b>Email:</b> ${newContact.email}</p>
        <p><b>Message:</b></p>
        <p>${newContact.message}</p>
      `,
    }).catch(err => console.error("Mail error (non-critical):", err))
  }
}

exports.deleteContact = async (req, res) => {
  if (!/^\d+$/.test(String(req.params.id))) {
    return res.status(404).json({ msg: "Contact not found" })
  }

  try {
    const result = await pool.query(
      "DELETE FROM contact_messages WHERE id = $1",
      [req.params.id]
    )

    if (result.rowCount === 0) {
      return res.status(404).json({ msg: "Contact not found" })
    }

    res.json({ msg: "Deleted successfully" })
  } catch (err) {
    fail(res, "deleteContact", err)
  }
}
