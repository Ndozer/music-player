# Ndops Music

A Node.js 26 web application with YouTube video playback, public song and artist search, local playlists, likes, custom covers, listening history and removable search history.

## Run locally

1. Run npm.cmd start on Windows, or npm start elsewhere. Open http://localhost:3000.
2. Search your saved songs or open the YouTube search link. Paste a video URL into the search field to open the embedded player, or use Add video link to save a titled entry.
3. For in-app public search and recent-release recommendations, set YOUTUBE_API_KEY in .env to a restricted YouTube Data API v3 key. No Google sign-in or OAuth client ID is required.

The app saves your library and search history in browser local storage. Public search metadata is cached for ten minutes. Playback uses the official YouTube embedded player and depends on video availability and embedding permissions.

## Deployment

Use an HTTPS reverse proxy in front of the loopback server, set APP_ORIGIN to the public HTTPS origin, and keep .env private.

Documentation:
- https://developers.google.com/youtube/data/reference/rest/v3/search/list
- https://developers.google.com/youtube/player_parameters
