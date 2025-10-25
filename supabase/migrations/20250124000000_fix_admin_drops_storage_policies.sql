-- Fix storage policies for blip-videos bucket to allow admin uploads

-- Allow admins to upload files to admin-drops folder
CREATE POLICY "Admins can upload admin drop media"
ON storage.objects
FOR INSERT
TO authenticated
WITH CHECK (
  bucket_id = 'blip-videos'
  AND (storage.foldername(name))[1] = 'admin-drops'
  AND EXISTS (
    SELECT 1 FROM users
    WHERE users.id = auth.uid()
    AND users.is_admin = true
  )
);

-- Allow admins to update files in admin-drops folder
CREATE POLICY "Admins can update admin drop media"
ON storage.objects
FOR UPDATE
TO authenticated
USING (
  bucket_id = 'blip-videos'
  AND (storage.foldername(name))[1] = 'admin-drops'
  AND EXISTS (
    SELECT 1 FROM users
    WHERE users.id = auth.uid()
    AND users.is_admin = true
  )
);

-- Allow admins to delete files in admin-drops folder
CREATE POLICY "Admins can delete admin drop media"
ON storage.objects
FOR DELETE
TO authenticated
USING (
  bucket_id = 'blip-videos'
  AND (storage.foldername(name))[1] = 'admin-drops'
  AND EXISTS (
    SELECT 1 FROM users
    WHERE users.id = auth.uid()
    AND users.is_admin = true
  )
);

-- Allow public read access to admin drop media so app users can view it
CREATE POLICY "Public can view admin drop media"
ON storage.objects
FOR SELECT
TO public
USING (
  bucket_id = 'blip-videos'
  AND (storage.foldername(name))[1] = 'admin-drops'
);
