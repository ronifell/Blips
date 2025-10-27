# Posting Flow Visual Diagrams

## Complete System Overview

```
┌─────────────────────────────────────────────────────────────────────┐
│                     POSTING FLOW SYSTEM                              │
│                                                                      │
│  ┌────────────┐                                                     │
│  │   User UI   │                                                     │
│  └─────┬──────┘                                                     │
│        │                                                             │
│        ├─────────────┐                                              │
│        │             │                                              │
│   ┌────▼─────┐  ┌───▼────────┐                                    │
│   │  Public   │  │ Followers  │                                    │
│   │Announcement│  │   Only    │                                    │
│   └────┬─────┘  └───┬────────┘                                    │
│        │             │                                              │
│   ┌────▼─────────────▼─────┐                                       │
│   │  postingFlow.ts         │                                       │
│   │  • createPost()          │                                       │
│   │  • canUserPost()         │                                       │
│   └────┬─────────────┬──────┘                                       │
│        │             │                                              │
│   ┌────▼────┐   ┌───▼────┐                                        │
│   │ create  │   │ create │                                        │
│   │Announce-│   │Followers│                                        │
│   │ment()   │   │OnlyPost()│                                       │
│   └────┬────┘   └───┬────┘                                        │
│        │             │                                              │
│   ┌────▼─────────────▼─────┐                                       │
│   │    announcements.ts      │                                       │
│   │    • createAnnouncement()│                                       │
│   │    • canUserPostAnnouncement()│                                  │
│   │                                │                                 │
│   │    blips.ts                    │                                 │
│   │    • createBlip()              │                                 │
│   └────┬──────────────────────────┘                                 │
│        │                                                             │
│   ┌────▼──────────────┐                                            │
│   │   Supabase DB      │                                            │
│   │   • blips table     │                                            │
│   │   • RLS policies    │                                            │
│   │   • 24h trigger     │                                            │
│   └────────────────────┘                                            │
└─────────────────────────────────────────────────────────────────────┘
```

---

## Public Announcement Flow

```
USER SELECTS "PUBLIC ANNOUNCEMENT"
        |
        ↓
┌───────────────────────────┐
│ Pre-Check (Optional)      │
│                           │
│ canUserPost(userId,       │
│   'public')               │
└─────────┬─────────────────┘
          |
          ↓
    ┌─────────┐
    │ SUCCESS?│
    └────┬────┘
         |
    ┌────┴────┐
    │         │
   YES       NO ──────────┐
    │                     │
    ↓                     ↓
┌─────────┐    ┌──────────────────────┐
│ RECORD  │    │ Show Error:          │
│ VIDEO   │    │ "Wait 5h 23m or      │
└────┬────┘    │  delete current"     │
     |         │                      │
     ↓         │ ┌──────────────────┐ │
┌─────────┐   │ │ Delete & Retry? │ │
│ UPLOAD  │   │ └────────┬─────────┘ │
│ VIDEO   │   │          │           │
└────┬────┘   │     ┌────▼────┐      │
     |         │     │  YES    │      │
     ↓         │     └────┬────┘      │
┌──────────────────┐     │           │
│ createPost({      │     │           │
│   videoUrl,       │     ↓           │
│   visibility:     │ deleteAnnouncement()
│   'public'        │     │           │
│ })                │     │           │
└─────────┬─────────┘     │           │
          |               └───────────┘
          ↓
    ┌─────────┐
    │ SUCCESS?│
    └────┬────┘
         |
    ┌────┴────┐
    │         │
   YES       NO
    │         │
    ↓         ↓
┌─────────┐ ┌─────────┐
│ Navigate│ │Show Error│
│to Explore│ │& Retry │
└─────────┘ └─────────┘

DATABASE FLOW:
createPost('public')
    ↓
createAnnouncement()
    ↓
canUserPostAnnouncement() ───→ Check 24h rule
    |                               ↓
    ↓                          ┌─────────┐
Insert blip:                   │ Active? │
• visibility='public'          └────┬────┘
• is_personalized=false             |
                              ┌─────┴─────┐
                             YES          NO
                              |            |
                        Return Error   Allow Insert
                        with time      ↓
                        remaining      SUCCESS
```

---

## Followers Only Flow

```
USER SELECTS "FOLLOWERS ONLY"
        |
        ↓
┌───────────────────────────┐
│ Pre-Check (Optional)      │
│                           │
│ canUserPost(userId,       │
│   'followers_only')       │
└─────────┬─────────────────┘
          |
          ↓
    ┌─────────┐
    │ ALWAYS  │
    │ SUCCESS │  ← No 24h check!
    └────┬────┘
         |
         ↓
┌─────────┐
│ RECORD  │
│ VIDEO   │
└────┬────┘
     |
     ↓
┌─────────┐
│ UPLOAD  │
│ VIDEO   │
└────┬────┘
     |
     ↓
┌──────────────────┐
│ createPost({      │
│   videoUrl,       │
│   visibility:     │
│   'followers_only'│
│ })                │
└─────────┬─────────┘
          |
          ↓
    ┌─────────┐
    │ SUCCESS?│
    └────┬────┘
         |
    ┌────┴────┐
    │         │
   YES       NO
    │         │
    ↓         ↓
┌─────────┐ ┌─────────┐
│ Navigate│ │Show Error│
│to Home  │ │& Retry  │
└─────────┘ └─────────┘

DATABASE FLOW:
createPost('followers_only')
    ↓
createBlip()
    ↓
Insert blip:
• visibility='friends_only'
• is_personalized=false
    ↓
SUCCESS (no restrictions)
```

---

## Error Handling Flow

```
┌─────────────────────────────────────────────────────────────┐
│                    ERROR HANDLING                            │
└─────────────────────────────────────────────────────────────┘

createPost() returns error
    |
    ↓
┌─────────────────────┐
│ What error type?    │
└──────────┬──────────┘
           |
    ┌──────┴──────┐
    │             │
┌───▼───────────┐ │
│active_announce│ │
│ment_exists    │ │
└───┬───────────┘ │
    |             │
    ↓             │
Display:          │
• Time remaining  │
• Delete option   │
    |             │
    ↓             │
┌──────────────┐  │
│User chooses: │  │
└──────┬───────┘  │
       |          │
  ┌────┴────┐     │
  │         │     │
 Wait    Delete   │
  │         │     │
  ↓         ↓     │
 END   deleteAnnouncement()
          |       │
          ↓       │
      Retry Post  │
                  │
    ┌─────────────┴──────────────────────┐
    │                                    │
┌───▼──────────┐  ┌──────────────┐  ┌──▼─────────┐
│unauthorized  │  │validation_   │  │network_    │
│              │  │error         │  │error       │
└───┬──────────┘  └──────┬───────┘  └──┬─────────┘
    |                    |              |
    ↓                    ↓              ↓
Show Login         Show Validation  Show Retry
Prompt             Error            Button
```

---

## State Transition Diagram

```
┌─────────────────────────────────────────────────────────────┐
│                  POSTING STATE MACHINE                       │
└─────────────────────────────────────────────────────────────┘

       START
         |
         ↓
    ┌────────┐
    │  IDLE  │ ←─────────────────────────┐
    └───┬────┘                            |
        |                                 |
        | canUserPost()                   |
        ↓                                 |
    ┌──────────┐                          |
    │ CHECKING │                          |
    └────┬─────┘                          |
         |                                |
    ┌────┴────┐                           |
    │         │                           |
   Pass      Fail                         |
    │         │                           |
    |         └───────────→ ┌──────┐     |
    |                       │ERROR │──────┤
    ↓                       └──────┘     |
┌───────────┐                            |
│ RECORDING │                            |
└─────┬─────┘                            |
      |                                  |
      | finish recording                 |
      ↓                                  |
┌───────────┐                            |
│ UPLOADING │                            |
└─────┬─────┘                            |
      |                                  |
      | upload complete                  |
      ↓                                  |
┌──────────┐                             |
│ POSTING  │                             |
└────┬─────┘                             |
     |                                   |
  ┌──┴──┐                                |
  │     │                                |
 Pass  Fail                              |
  │     │                                |
  |     └─────────────→ ┌──────┐        |
  |                     │ERROR │─────────┤
  ↓                     └──────┘        |
┌─────────┐                             |
│ SUCCESS │──────────────────────────────┘
└─────────┘
```

---

## Data Flow Diagram

```
┌─────────────────────────────────────────────────────────────┐
│                      DATA FLOW                               │
└─────────────────────────────────────────────────────────────┘

Camera Recording
      |
      ↓
┌──────────────┐
│ Video File   │
│ + Location   │
│ + Thumbnail  │
└──────┬───────┘
       |
       ↓
Upload to Storage
       |
       ↓
┌──────────────┐
│ Video URL    │
│ Thumbnail URL│
└──────┬───────┘
       |
       ↓
createPost({
  videoUrl,
  thumbnailUrl,
  latitude,
  longitude,
  visibility
})
       |
  ┌────┴────┐
  │         │
Public   Followers
  │         │
  ↓         ↓
┌─────────────────────────────┐
│ Database Insert             │
│                             │
│ PUBLIC:                     │
│ • visibility='public'       │
│ • is_personalized=false     │
│ • Trigger checks 24h rule   │
│                             │
│ FOLLOWERS:                  │
│ • visibility='friends_only' │
│ • is_personalized=false     │
│ • No restrictions           │
└─────────────┬───────────────┘
              |
              ↓
        ┌──────────┐
        │ SUCCESS  │
        └──────────┘
              |
              ↓
        Feed Display
```

---

## Visibility Comparison Table

```
┌───────────────────────────────────────────────────────────────────┐
│                  PUBLIC vs FOLLOWERS ONLY                         │
└───────────────────────────────────────────────────────────────────┘

┌──────────────────┬──────────────────┬──────────────────────────┐
│    Attribute     │      PUBLIC      │     FOLLOWERS ONLY      │
├──────────────────┼──────────────────┼──────────────────────────┤
│ Visibility       │ Everyone nearby  │ Followers only           │
├──────────────────┼──────────────────┼──────────────────────────┤
│ 24-Hour Rule     │ YES (1 per 24h)  │ NO (unlimited)           │
├──────────────────┼──────────────────┼──────────────────────────┤
│ Expires          │ After 24 hours   │ Never (normal lifecycle) │
├──────────────────┼──────────────────┼──────────────────────────┤
│ Feed Location    │ Explore/Announce │ Home/Friends             │
├──────────────────┼──────────────────┼──────────────────────────┤
│ Database Value   │ visibility=      │ visibility=              │
│                  │ 'public'         │ 'friends_only'           │
├──────────────────┼──────────────────┼──────────────────────────┤
│ is_personalized  │ false            │ false                    │
├──────────────────┼──────────────────┼──────────────────────────┤
│ Type             │ Announcement     │ Regular Blip             │
├──────────────────┼──────────────────┼──────────────────────────┤
│ Pre-Check Needed │ Recommended      │ Optional (always passes) │
├──────────────────┼──────────────────┼──────────────────────────┤
│ Typical Use Case │ Events, promos   │ Personal updates         │
└──────────────────┴──────────────────┴──────────────────────────┘
```

---

## Timeline Diagram: 24-Hour Rule

```
TIME: 0:00 (Create first public announcement)
│
├──── 0:00-23:59 ────────────────────────────────────┐
│                                                     │
│  ❌ CANNOT post new public announcement            │
│  ✅ CAN post unlimited followers-only posts        │
│                                                     │
│  If user tries to post public:                     │
│    → Show error with time remaining                │
│    → Offer to delete active announcement           │
│                                                     │
└─────────────────────────────────────────────────────┤
                                                      │
TIME: 24:00 (First announcement expires)              │
│                                                     │
├──── After 24:00 ────────────────────────────────────┤
│                                                     │
│  ✅ CAN post new public announcement               │
│  ✅ CAN post unlimited followers-only posts        │
│                                                     │
│  Previous announcement is expired and hidden       │
│                                                     │
└─────────────────────────────────────────────────────┘

ALTERNATIVE: Delete and repost
│
TIME: 12:00 (12 hours into 24h window)
│
├──── Delete Active Announcement ────────────────────┐
│                                                     │
│  User chooses to delete active announcement        │
│    ↓                                                │
│  deleteAnnouncement(activeAnnouncementId)          │
│    ↓                                                │
│  ✅ CAN immediately post new public announcement   │
│    (24h timer resets)                              │
│                                                     │
└─────────────────────────────────────────────────────┘
```

---

## Integration Sequence Diagram

```
┌─────────────────────────────────────────────────────────────┐
│              CAMERA SCREEN INTEGRATION                       │
└─────────────────────────────────────────────────────────────┘

User          UI            Hook           Service        Database
  │            │              │               │              │
  │  Select    │              │               │              │
  │  Visibility│              │               │              │
  ├───────────→│              │               │              │
  │            │ setState     │               │              │
  │            │ (visibility) │               │              │
  │            ├─────────────→│               │              │
  │            │              │               │              │
  │  Start     │              │               │              │
  │  Recording │              │               │              │
  ├───────────→│              │               │              │
  │            │ checkCanPost()│               │              │
  │            ├─────────────→│               │              │
  │            │              │canUserPost()  │              │
  │            │              ├──────────────→│              │
  │            │              │               │Check 24h rule│
  │            │              │               ├─────────────→│
  │            │              │               │← Result      │
  │            │              │← Result       │              │
  │            │← Result      │               │              │
  │            │              │               │              │
  │            │ Start Camera │               │              │
  │            │ (if allowed) │               │              │
  │←───────────┤              │               │              │
  │            │              │               │              │
  │  Record    │              │               │              │
  │  Video     │              │               │              │
  │            │              │               │              │
  │  Finish    │              │               │              │
  │  Recording │              │               │              │
  ├───────────→│              │               │              │
  │            │ Upload video │               │              │
  │            ├──────────────┼──────────────→│              │
  │            │              │               │Upload to     │
  │            │              │               │Storage       │
  │            │              │               ├─────────────→│
  │            │              │               │← Video URL   │
  │            │              │               │              │
  │            │ createPost() │               │              │
  │            ├─────────────→│               │              │
  │            │              │createPost()   │              │
  │            │              ├──────────────→│              │
  │            │              │               │Insert blip   │
  │            │              │               ├─────────────→│
  │            │              │               │← Result      │
  │            │              │← Result       │              │
  │            │← Result      │               │              │
  │            │              │               │              │
  │ Navigate   │              │               │              │
  │ to Feed    │              │               │              │
  │←───────────┤              │               │              │
  │            │              │               │              │
```

---

## Decision Tree

```
                      USER WANTS TO POST
                            │
                            ↓
                  ┌─────────────────┐
                  │ Select Visibility│
                  └────────┬─────────┘
                           │
              ┌────────────┴────────────┐
              │                         │
        ┌─────▼─────┐           ┌──────▼──────┐
        │  PUBLIC   │           │  FOLLOWERS  │
        │ANNOUNCEMENT│           │    ONLY     │
        └─────┬─────┘           └──────┬──────┘
              │                         │
              ↓                         ↓
    ┌─────────────────┐         ┌──────────────┐
    │Has active within│         │  No check    │
    │   24 hours?     │         │  needed      │
    └────┬────────────┘         └──────┬───────┘
         │                             │
    ┌────┴────┐                       │
   YES       NO                        │
    │         │                        │
    ↓         │                        │
┌─────────┐  │                        │
│ BLOCK   │  │                        │
│         │  │                        │
│Show time│  │                        │
│remaining│  │                        │
│         │  │                        │
│Offer to │  │                        │
│delete   │  │                        │
└────┬────┘  │                        │
     │       │                        │
  ┌──┴───┐   │                        │
  │      │   │                        │
 Wait  Delete │                        │
  │      │   │                        │
  ↓      ↓   │                        │
 END  Retry  │                        │
         │   │                        │
         └───┴────────────────────────┤
                                      │
                                      ↓
                              ┌───────────────┐
                              │ RECORD VIDEO  │
                              └───────┬───────┘
                                      │
                                      ↓
                              ┌───────────────┐
                              │  UPLOAD VIDEO │
                              └───────┬───────┘
                                      │
                                      ↓
                              ┌───────────────┐
                              │  CREATE POST  │
                              └───────┬───────┘
                                      │
                                 ┌────┴────┐
                                 │         │
                             SUCCESS     ERROR
                                 │         │
                                 ↓         ↓
                            Navigate   Retry/Cancel
```

---

**Note:** These diagrams are for documentation purposes. Implementation details are in:
- `/Users/kidheat/blipss/blipss/lib/services/postingFlow.ts`
- `/Users/kidheat/blipss/blipss/types/postingFlow.ts`
- `/Users/kidheat/blipss/blipss/POSTING_FLOW_INTEGRATION_GUIDE.md`
