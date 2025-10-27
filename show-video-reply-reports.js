const { Client } = require('pg');

const client = new Client({
  host: 'db.obtsdsztblemlbvcrcdy.supabase.co',
  port: 5432,
  database: 'postgres',
  user: 'postgres',
  password: 'jefror-vujbib-siknI0',
  ssl: {
    rejectUnauthorized: false
  }
});

async function showReports() {
  try {
    console.log('🔌 Connecting to database...');
    await client.connect();
    console.log('✅ Connected to database\n');

    // Get all video reply reports with details
    console.log('🔍 Fetching all video reply reports with details...\n');
    const query = `
      SELECT
        vrr.id,
        vrr.reply_id,
        vrr.reported_by,
        vrr.reason,
        vrr.additional_details,
        vrr.status,
        vrr.created_at,
        reporter.username as reporter_username,
        vr.video_url,
        vr.replied_by,
        replier.username as replier_username
      FROM video_reply_reports vrr
      LEFT JOIN users reporter ON vrr.reported_by = reporter.id
      LEFT JOIN video_replies vr ON vrr.reply_id = vr.id
      LEFT JOIN users replier ON vr.replied_by = replier.id
      ORDER BY vrr.created_at DESC;
    `;

    const result = await client.query(query);

    console.log(`📊 Found ${result.rows.length} video reply reports:\n`);
    console.log('━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━');

    for (const row of result.rows) {
      console.log(`\nReport ID: ${row.id}`);
      console.log(`  Status: ${row.status}`);
      console.log(`  Reason: ${row.reason}`);
      console.log(`  Reported by: @${row.reporter_username || 'unknown'} (${row.reported_by})`);
      console.log(`  Reply by: @${row.replier_username || 'unknown'} (${row.replied_by})`);
      console.log(`  Video URL: ${row.video_url ? 'Yes' : 'No'}`);
      console.log(`  Additional details: ${row.additional_details || 'None'}`);
      console.log(`  Created: ${new Date(row.created_at).toLocaleString()}`);
      console.log('━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━');
    }

  } catch (error) {
    console.error('❌ Error:', error.message);
    console.error('Full error:', error);
    process.exit(1);
  } finally {
    await client.end();
    console.log('\n🔌 Database connection closed');
  }
}

showReports();
