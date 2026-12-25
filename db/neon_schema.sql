-- =====================================================================
-- DevHiep Portfolio - schema PostgreSQL cho Neon
-- Các trường chi tiết dự án (problem, features, gallery, areas, stack, ...)
-- lưu trong cột details (jsonb) để không phải thêm cột cho từng trường.
-- Timeline và kỹ năng cũng nằm trong DB để chatbot đọc được.
-- Admin vẫn dùng server/data/admin.json.
-- Chạy bằng: cd server && npm run db:migrate
-- =====================================================================

CREATE TABLE IF NOT EXISTS projects (
  id          serial      PRIMARY KEY,
  title       text        NOT NULL,
  description text        NOT NULL DEFAULT '',
  category    text        NOT NULL DEFAULT '',
  image       text        NOT NULL DEFAULT '',
  details     jsonb       NOT NULL DEFAULT '{}'::jsonb,
  created_at  timestamptz NOT NULL DEFAULT now()
);

-- Cho trường hợp bảng đã tạo từ trước khi có cột details
ALTER TABLE projects ADD COLUMN IF NOT EXISTS details jsonb NOT NULL DEFAULT '{}'::jsonb;

CREATE TABLE IF NOT EXISTS contact_messages (
  id          serial      PRIMARY KEY,
  name        text        NOT NULL,
  email       text        NOT NULL,
  message     text        NOT NULL,
  created_at  timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS timeline_items (
  id             serial  PRIMARY KEY,
  position       integer NOT NULL,
  year           text    NOT NULL,
  title          text    NOT NULL,
  description    text    NOT NULL DEFAULT '',
  title_en       text    NOT NULL DEFAULT '',
  description_en text    NOT NULL DEFAULT ''
);

CREATE TABLE IF NOT EXISTS skills (
  id       serial  PRIMARY KEY,
  position integer NOT NULL,
  name     text    NOT NULL,
  level    text    NOT NULL DEFAULT '',
  category text    NOT NULL DEFAULT ''
);

CREATE TABLE IF NOT EXISTS cv_files (
  id          serial      PRIMARY KEY,
  filename    text        NOT NULL,
  mime_type   text        NOT NULL,
  data        bytea       NOT NULL,
  uploaded_at timestamptz NOT NULL DEFAULT now()
);
