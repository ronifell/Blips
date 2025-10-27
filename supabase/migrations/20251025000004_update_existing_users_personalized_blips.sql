-- Update all existing users with NULL allow_personalized_blips_from to 'friends_only'
UPDATE public.users
SET allow_personalized_blips_from = 'friends_only'
WHERE allow_personalized_blips_from IS NULL;
