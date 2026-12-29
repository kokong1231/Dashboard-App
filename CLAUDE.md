# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Commands

```bash
# Start Metro bundler
yarn start

# Run on Android / iOS
yarn android
yarn ios

# Lint / auto-fix / format
yarn lint
yarn lint:fix
yarn format

# Type check (no emit)
yarn type-check

# Test (all)
yarn test

# Run a single test file
yarn jest __tests__/App.test.tsx

# iOS dependencies (macOS only, after native module changes)
bundle install && cd ios && bundle exec pod install
```

**Node version requirement**: >= 22.11.0

## Architecture

React Native 0.84 + TypeScript app targeting Android and iOS.

### Entry points
- `index.js` → registers `App`
- `App.tsx` → wraps `<SafeAreaProvider>` + `<RootNavigator>`

### `src/` layout
| Path | Purpose |
|------|---------|
| `api/client.ts` | Axios factory (`createApiClient`) + pre-built `notionClient` (Notion API v1) |
| `navigation/RootNavigator.tsx` | `RootStackParamList` type + `NavigationContainer` + Stack screens |
| `screens/` | One file per screen; typed via `NativeStackScreenProps<RootStackParamList, 'ScreenName'>` |
| `store/useAuthStore.ts` | Zustand auth store — `token`, `isAuthenticated`, `setToken`, `clearToken` |
| `types/index.ts` | Shared types: `ApiResponse<T>`, Notion page/database shapes |
| `components/`, `hooks/`, `utils/` | Empty, ready to populate |
| `village/` | VILLAGE tab — WebView of `https://socket.jihun.site/village/` (see below) |

### Village tab (`src/village/`)
`VillageTab.tsx` embeds `https://socket.jihun.site/village/` in a WebView (`config.ts`: `VILLAGE_WHO='ohs'`, `VILLAGE_THEME='hacker'`). The page itself lives in the socket-server repo, not here.

| Direction | Bridge messages |
|-----------|-----------------|
| App → page (`window.villageBridge.receive`) | `weather` {temp, code, sunrise, sunset, city, lat, lon}, `visible` {value}, `layout` {value: `compact` \| `full`} |
| Page → app (`postMessage`) | `ready`, `fullscreen` {value}, `decree` {active} |

The village is run by decrees (계시): prompts typed in the page, paid in PP per character, interpreted by the server and carried out over time; the page keeps the full decree history in its `계시` tab. `decree` {active} tells the app whether one is being read or worked on — `useVillageStore.working`, shown as ⚒ beside the tab label.

The last value of each app → page message is re-sent on every `ready`. The page is recreated only when the tab becomes visible again (older than 6 h, no `ready` for 20 s, or an error showing); a renderer crash or RETRY recreates it at once.

**Section blocking**: while the tab is shown, `useVillageStore.setVisible(true)` calls `blockSection(LIVE_LINK_SECTION, true)` (`utils/sectionRects.ts`), so the critter, pranks and glitch effects stay off the map. Register section positions with `setSectionRect`, never `sectionRects.set`, and anything new drawn over the sections must respect `isSectionBlocked` / `blockedRects`.

### Path alias
`@/*` resolves to `src/*` — configured in both `tsconfig.json` (`paths`) and `babel.config.js` (`module-resolver`).

### API clients (`src/api/client.ts`)
- `createApiClient(baseURL, headers?)` — factory for any external API
- `notionClient` — pre-configured for `https://api.notion.com/v1` with `Notion-Version: 2022-06-28`
- Default `apiClient` — for a custom backend (`process.env.API_BASE_URL`)
- Both include request (token injection) and response (401 handling) interceptors

### Animation libraries installed
| Library | Use |
|---------|-----|
| `react-native-reanimated` v4 | Complex/gesture-driven animations (worklet-based) |
| `react-native-gesture-handler` | Touch & gesture primitives (required by navigation too) |
| `react-native-animatable` | Declarative, simple entrance/exit animations |
| `lottie-react-native` | Lottie JSON animations |

> **Note**: `react-native-reanimated` v4 has a peer dep on `react-native-worklets`. Install it if worklet errors appear: `yarn add react-native-worklets`

### Key dependency versions
- React Navigation v7 (`@react-navigation/native`, `@react-navigation/native-stack`)
- Zustand v5
- Axios v1
