-- Grant admin to the first user (oldest account)
UPDATE users
SET is_admin = true
WHERE id = (
  SELECT id FROM users
  ORDER BY created_at ASC
  LIMIT 1
);
