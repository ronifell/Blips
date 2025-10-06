#!/bin/bash

# Deploy Database Migration Script
# This script helps deploy the optimize_get_user_conversations.sql migration

echo "🚀 Blipss Database Migration Deployment"
echo "========================================"
echo ""

MIGRATION_FILE="supabase/migrations/optimize_get_user_conversations.sql"

if [ ! -f "$MIGRATION_FILE" ]; then
  echo "❌ Error: Migration file not found at $MIGRATION_FILE"
  exit 1
fi

echo "Migration file found: $MIGRATION_FILE"
echo ""
echo "Choose deployment method:"
echo ""
echo "1. Copy SQL to clipboard (paste into Supabase Dashboard)"
echo "2. Show SQL content (manual copy)"
echo "3. Install Supabase CLI and deploy"
echo ""
read -p "Enter choice (1-3): " choice

case $choice in
  1)
    # Try to copy to clipboard
    if command -v pbcopy &> /dev/null; then
      cat "$MIGRATION_FILE" | pbcopy
      echo "✅ SQL copied to clipboard!"
      echo ""
      echo "Next steps:"
      echo "1. Go to: https://app.supabase.com/project/obtsdsztblemlbvcrcdy/sql/new"
      echo "2. Paste the SQL (Cmd+V)"
      echo "3. Click 'Run'"
    elif command -v xclip &> /dev/null; then
      cat "$MIGRATION_FILE" | xclip -selection clipboard
      echo "✅ SQL copied to clipboard!"
      echo ""
      echo "Next steps:"
      echo "1. Go to: https://app.supabase.com/project/obtsdsztblemlbvcrcdy/sql/new"
      echo "2. Paste the SQL (Ctrl+V)"
      echo "3. Click 'Run'"
    else
      echo "⚠️  Clipboard command not found. Use option 2 instead."
      exit 1
    fi
    ;;

  2)
    echo ""
    echo "📄 SQL Content:"
    echo "============================================"
    cat "$MIGRATION_FILE"
    echo ""
    echo "============================================"
    echo ""
    echo "Next steps:"
    echo "1. Copy the SQL above"
    echo "2. Go to: https://app.supabase.com/project/obtsdsztblemlbvcrcdy/sql/new"
    echo "3. Paste and run the SQL"
    ;;

  3)
    echo "Installing Supabase CLI..."
    if [[ "$OSTYPE" == "darwin"* ]]; then
      # macOS
      brew install supabase/tap/supabase
    else
      # Linux
      curl -fsSL https://raw.githubusercontent.com/supabase/supabase/master/scripts/install.sh | sh
    fi

    echo ""
    echo "Linking project..."
    supabase link --project-ref obtsdsztblemlbvcrcdy

    echo ""
    echo "Deploying migration..."
    supabase db push

    echo "✅ Migration deployed!"
    ;;

  *)
    echo "❌ Invalid choice"
    exit 1
    ;;
esac

echo ""
echo "✨ Done!"
