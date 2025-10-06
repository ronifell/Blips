#!/bin/bash

# Sync Claude Code agents across projects
# Usage: ./sync-agents.sh /path/to/target/project1 /path/to/target/project2 ...

SOURCE_DIR="/Users/kidheat/blips/.claude/agents"

if [ ! -d "$SOURCE_DIR" ]; then
    echo "Error: Source agents directory not found at $SOURCE_DIR"
    exit 1
fi

if [ $# -eq 0 ]; then
    echo "Usage: $0 <target_project_path> [<target_project_path2> ...]"
    echo "Example: $0 ~/projects/my-app ~/projects/another-app"
    exit 1
fi

for TARGET_PROJECT in "$@"; do
    if [ ! -d "$TARGET_PROJECT" ]; then
        echo "Warning: Project directory not found: $TARGET_PROJECT (skipping)"
        continue
    fi

    TARGET_DIR="$TARGET_PROJECT/.claude/agents"

    # Create .claude/agents directory if it doesn't exist
    mkdir -p "$TARGET_DIR"

    # Copy agents
    cp -r "$SOURCE_DIR"/* "$TARGET_DIR/"

    if [ $? -eq 0 ]; then
        echo "✓ Synced agents to: $TARGET_PROJECT"
    else
        echo "✗ Failed to sync agents to: $TARGET_PROJECT"
    fi
done

echo ""
echo "Sync complete!"
