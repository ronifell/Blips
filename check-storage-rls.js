const { Client } = require('pg');

async function checkStorageRLS() {
  const client = new Client({
    connectionString: 'postgresql://postgres:jefror-vujbib-siknI0@db.obtsdsztblemlbvcrcdy.supabase.co:5432/postgres',
    ssl: { rejectUnauthorized: false }
  });

  try {
    console.log('🔌 Connecting to database...');
    await client.connect();
    console.log('✅ Connected to database\n');

    // Check if storage.objects table has RLS enabled
    console.log('=== storage.objects RLS Status ===');
    const rlsStatus = await client.query(`
      SELECT
        schemaname,
        tablename,
        rowsecurity as rls_enabled
      FROM pg_tables
      WHERE schemaname = 'storage' AND tablename = 'objects';
    `);

    if (rlsStatus.rows.length > 0) {
      console.log('RLS Enabled:', rlsStatus.rows[0]?.rls_enabled);
    } else {
      console.log('storage.objects table not found');
    }

    // Check all storage buckets
    console.log('\n=== Storage Buckets ===');
    const buckets = await client.query(`
      SELECT id, name, public, file_size_limit, allowed_mime_types
      FROM storage.buckets
      ORDER BY name;
    `);

    if (buckets.rows.length > 0) {
      console.log(`Found ${buckets.rows.length} storage buckets:\n`);
      buckets.rows.forEach(bucket => {
        console.log(`Bucket: ${bucket.name}`);
        console.log(`  ID: ${bucket.id}`);
        console.log(`  Public: ${bucket.public}`);
        console.log(`  File Size Limit: ${bucket.file_size_limit || 'unlimited'}`);
        console.log(`  Allowed MIME Types: ${bucket.allowed_mime_types || 'all'}`);
        console.log('');
      });
    } else {
      console.log('No storage buckets found');
    }

    // Check storage.objects policies
    console.log('=== storage.objects RLS Policies ===');
    const policies = await client.query(`
      SELECT
        policyname,
        cmd,
        permissive,
        roles,
        qual,
        with_check
      FROM pg_policies
      WHERE schemaname = 'storage' AND tablename = 'objects'
      ORDER BY cmd, policyname;
    `);

    if (policies.rows.length > 0) {
      console.log(`Found ${policies.rows.length} RLS policies:\n`);
      policies.rows.forEach(policy => {
        console.log(`Policy: ${policy.policyname}`);
        console.log(`  Command: ${policy.cmd}`);
        console.log(`  Permissive: ${policy.permissive}`);
        console.log(`  Roles: ${policy.roles}`);
        if (policy.qual) console.log(`  USING: ${policy.qual}`);
        if (policy.with_check) console.log(`  WITH CHECK: ${policy.with_check}`);
        console.log('');
      });
    } else {
      console.log('No RLS policies found on storage.objects');
    }

  } catch (error) {
    console.error('❌ Error:', error.message);
  } finally {
    await client.end();
  }
}

checkStorageRLS();
