-- Check if any admin accounts are banned
SELECT
    id,
    username,
    email,
    is_admin,
    is_banned,
    ban_reason,
    created_at
FROM users
WHERE is_admin = true
ORDER BY created_at DESC;
