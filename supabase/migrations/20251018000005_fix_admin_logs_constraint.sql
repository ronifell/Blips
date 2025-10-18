-- Fix admin_logs foreign key constraint to allow logging deleted users
-- Issue: When admin dashboard deletes a user, it tries to log the action AFTER deletion
-- This causes foreign key constraint violation because the user no longer exists
-- Solution: Make the constraint DEFERRABLE so it's checked at transaction commit

-- Drop the existing constraint
ALTER TABLE admin_logs
DROP CONSTRAINT IF EXISTS admin_logs_target_user_id_fkey;

-- Recreate it as DEFERRABLE INITIALLY DEFERRED with ON DELETE SET NULL
ALTER TABLE admin_logs
ADD CONSTRAINT admin_logs_target_user_id_fkey
FOREIGN KEY (target_user_id)
REFERENCES users(id)
ON DELETE SET NULL
DEFERRABLE INITIALLY DEFERRED;

-- This allows:
-- 1. Admin deletes user within a transaction
-- 2. Admin dashboard inserts log with deleted user's ID
-- 3. At transaction commit, constraint is checked and user_id is set to NULL automatically
