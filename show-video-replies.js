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

async function showVideoReplies() {
  try {
    console.log('🔌 Connecting to database...');
    await client.connect();
    console.log('✅ Connected to database\n');

    // Get all video replies with details
    console.log('🔍 Fetching all video replies with user and blip details...\n');
    const query = `
      SELECT
        vr.id,
        vr.created_at,
        vr.blip_id,
        vr.replied_by,
        vr.video_url,
        vr.thumbnail_url,
        vr.location_lat,
        vr.location_lon,
        replier.username as replier_username,
        replier.id as replier_id,
        blip_owner.username as blip_owner_username,
        blip_owner.id as blip_owner_id,
        b.user_id as blip_user_id
      FROM video_replies vr
      LEFT JOIN users replier ON vr.replied_by = replier.id
      LEFT JOIN blips b ON vr.blip_id = b.id
      LEFT JOIN users blip_owner ON b.user_id = blip_owner.id
      ORDER BY vr.created_at DESC;
    `;

    const result = await client.query(query);

    console.log(`📊 Found ${result.rows.length} video replies:\n`);
    console.log('━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━');

    for (const row of result.rows) {
      console.log(`\nVideo Reply ID: ${row.id}`);
      console.log(`  Created: ${new Date(row.created_at).toLocaleString()}`);
      console.log(`  Replied by: @${row.replier_username || 'unknown'} (${row.replier_id})`);
      console.log(`  Original blip owner: @${row.blip_owner_username || 'unknown'} (${row.blip_owner_id})`);
      console.log(`  Blip ID: ${row.blip_id}`);
      console.log(`  Location: ${row.location_lat}, ${row.location_lon}`);
      console.log(`  Video URL: ${row.video_url ? 'Yes' : 'No'}`);
      console.log(`  Thumbnail: ${row.thumbnail_url ? 'Yes' : 'No'}`);
      console.log('━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━');
    }

    // Check specifically for kidheat
    console.log('\n\n🔍 Video replies involving @kidheat:');
    const kidheatReplies = result.rows.filter(row =>
      row.replier_username === 'kidheat' || row.blip_owner_username === 'kidheat'
    );

    if (kidheatReplies.length === 0) {
      console.log('No video replies found involving @kidheat');
    } else {
      console.log(`\nFound ${kidheatReplies.length} video replies involving @kidheat:\n`);
      for (const row of kidheatReplies) {
        if (row.replier_username === 'kidheat') {
          console.log(`  - @${row.replier_username} replied to @${row.blip_owner_username}'s blip`);
        } else {
          console.log(`  - @${row.replier_username} replied to @${row.blip_owner_username}'s blip`);
        }
        console.log(`    Created: ${new Date(row.created_at).toLocaleString()}`);
      }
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

showVideoReplies();
