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

async function checkVideoReplies() {
  try {
    console.log('🔌 Connecting to database...');
    await client.connect();
    console.log('✅ Connected to database\n');

    // Check if video_replies table exists and get all video replies
    console.log('🔍 Checking all video replies in database...');
    const allRepliesQuery = `
      SELECT
        vr.id,
        vr.created_at,
        vr.sender_id,
        vr.recipient_id,
        vr.blip_id,
        vr.video_url,
        vr.thumbnail_url,
        sender.username as sender_username,
        recipient.username as recipient_username,
        blip_owner.username as blip_owner_username
      FROM video_replies vr
      LEFT JOIN users sender ON vr.sender_id = sender.id
      LEFT JOIN users recipient ON vr.recipient_id = recipient.id
      LEFT JOIN blips b ON vr.blip_id = b.id
      LEFT JOIN users blip_owner ON b.user_id = blip_owner.id
      ORDER BY vr.created_at DESC
      LIMIT 20;
    `;

    const result = await client.query(allRepliesQuery);

    if (result.rows.length === 0) {
      console.log('⚠️  NO VIDEO REPLIES FOUND IN DATABASE!');
      console.log('This means video replies are not being saved properly.\n');
    } else {
      console.log(`✅ Found ${result.rows.length} video replies:\n`);

      for (const row of result.rows) {
        console.log(`━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━`);
        console.log(`Video Reply ID: ${row.id}`);
        console.log(`Created: ${new Date(row.created_at).toLocaleString()}`);
        console.log(`Sender: @${row.sender_username || 'unknown'} (${row.sender_id})`);
        console.log(`Recipient: @${row.recipient_username || 'unknown'} (${row.recipient_id})`);
        console.log(`Original Blip Owner: @${row.blip_owner_username || 'unknown'}`);
        console.log(`Video URL: ${row.video_url || 'NULL'}`);
        console.log(`Thumbnail: ${row.thumbnail_url || 'NULL'}`);
        console.log('');
      }
    }

    // Specifically check for kidheat's video replies
    console.log('\n🔍 Checking for @kidheat specific video replies...');
    const kidheatQuery = `
      SELECT
        vr.id,
        vr.created_at,
        vr.sender_id,
        vr.recipient_id,
        sender.username as sender_username,
        recipient.username as recipient_username
      FROM video_replies vr
      LEFT JOIN users sender ON vr.sender_id = sender.id
      LEFT JOIN users recipient ON vr.recipient_id = recipient.id
      WHERE sender.username = 'kidheat' OR recipient.username = 'kidheat'
      ORDER BY vr.created_at DESC;
    `;

    const kidheatResult = await client.query(kidheatQuery);
    console.log(`\n📊 Found ${kidheatResult.rows.length} video replies involving @kidheat`);

    if (kidheatResult.rows.length > 0) {
      console.log('\nReplies involving @kidheat:');
      for (const row of kidheatResult.rows) {
        console.log(`  - ${new Date(row.created_at).toLocaleString()}: @${row.sender_username} → @${row.recipient_username}`);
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

checkVideoReplies();
