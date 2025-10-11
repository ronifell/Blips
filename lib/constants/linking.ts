/**
 * Deep linking configuration for expo-router
 *
 * Enables navigation via URLs:
 * - blipss://profile/[userId]
 * - blipss://blip/viewer?blipId=[id]
 * - blipss://chats/[conversationId]
 * - https://blipss.app/profile/[userId] (universal links)
 */

export const linking = {
  prefixes: ['blipss://', 'https://blipss.app'],
  config: {
    screens: {
      'tabs': {
        screens: {
          index: '',
          notifications: 'notifications',
        },
      },
      profile: {
        path: 'profile/:userId',
        parse: {
          userId: (userId: string) => userId,
        },
      },
      'blip/viewer': {
        path: 'blip/viewer',
        parse: {
          blipId: (blipId: string) => blipId,
        },
      },
      'blip/record': 'blip/record',
      'blip/schedule': 'blip/schedule',
      chats: {
        screens: {
          index: 'chats',
          '[conversationId]': {
            path: 'chats/:conversationId',
            parse: {
              conversationId: (conversationId: string) => conversationId,
            },
          },
        },
      },
      MapScreen: 'map',
      'friend-requests': 'friend-requests',
      'friends-list': 'friends',
      'scheduled-blips': 'scheduled',
      people: 'people',
      welcome: 'welcome',
      auth: {
        screens: {
          login: 'login',
        },
      },
    },
  },
};
