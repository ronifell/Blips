-- Create missing public.users records for orphaned auth.users
INSERT INTO public.users (id, email, username, created_at, updated_at)
SELECT
  au.id,
  au.email,
  COALESCE(
    SPLIT_PART(au.email, '@', 1),
    'user_' || SUBSTRING(au.id::text, 1, 8)
  ) as username,
  au.created_at,
  au.updated_at
FROM auth.users au
LEFT JOIN public.users pu ON au.id = pu.id
WHERE pu.id IS NULL
  AND au.email IS NOT NULL;
