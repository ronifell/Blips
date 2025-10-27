-- Update the default value for allow_personalized_blips_from to 'friends_only'
ALTER TABLE public.users
ALTER COLUMN allow_personalized_blips_from SET DEFAULT 'friends_only';
