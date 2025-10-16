/**
 * Format a timestamp for display on blips
 * - < 24 hours: "1h ago", "2h ago", etc.
 * - 1-3 days: "1 day ago", "2 days ago", "3 days ago"
 * - > 3 days: "Jan 15, 2025"
 */
export function formatBlipTime(timestamp: string | Date): string {
  const now = new Date();
  const time = typeof timestamp === 'string' ? new Date(timestamp) : timestamp;
  const diffMs = now.getTime() - time.getTime();
  const diffHours = Math.floor(diffMs / (1000 * 60 * 60));
  const diffDays = Math.floor(diffMs / (1000 * 60 * 60 * 24));

  // Less than 24 hours: show hours
  if (diffHours < 24) {
    if (diffHours < 1) {
      const diffMins = Math.floor(diffMs / (1000 * 60));
      return diffMins < 1 ? 'just now' : `${diffMins}m ago`;
    }
    return `${diffHours}h ago`;
  }

  // 1-3 days: show days
  if (diffDays <= 3) {
    return diffDays === 1 ? '1 day ago' : `${diffDays} days ago`;
  }

  // More than 3 days: show numeric date (MM/DD/YY)
  const month = time.getMonth() + 1; // getMonth() returns 0-11
  const day = time.getDate();
  const year = time.getFullYear() % 100; // Get last 2 digits

  return `${month}/${day}/${year.toString().padStart(2, '0')}`;
}
