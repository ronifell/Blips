-- Add RLS policy to allow authenticated users to upload video replies to video-replies/{their_user_id}/ folder

-- Policy for INSERT (upload) - allows users to upload to video-replies/{their_user_id}/
CREATE POLICY "Users can upload video replies to their own folder"
ON storage.objects
FOR INSERT
TO authenticated
WITH CHECK (
  bucket_id = 'blip-videos'
  AND (storage.foldername(name))[1] = 'video-replies'
  AND (storage.foldername(name))[2] = (auth.jwt() ->> 'sub'::text)
);

-- Policy for DELETE - allows users to delete their own video replies
CREATE POLICY "Users can delete their own video replies"
ON storage.objects
FOR DELETE
TO authenticated
USING (
  bucket_id = 'blip-videos'
  AND (storage.foldername(name))[1] = 'video-replies'
  AND (storage.foldername(name))[2] = (auth.jwt() ->> 'sub'::text)
);

-- Policy for UPDATE - allows users to update their own video replies
CREATE POLICY "Users can update their own video replies"
ON storage.objects
FOR UPDATE
TO authenticated
USING (
  bucket_id = 'blip-videos'
  AND (storage.foldername(name))[1] = 'video-replies'
  AND (storage.foldername(name))[2] = (auth.jwt() ->> 'sub'::text)
);
