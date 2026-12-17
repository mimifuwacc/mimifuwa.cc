import type { Track } from "@/types/site-content";

export interface SpotifyEnv {
  SPOTIFY_CLIENT_ID?: string;
  SPOTIFY_CLIENT_SECRET?: string;
  SPOTIFY_PLAYLIST_ID?: string;
}

interface SpotifyTrack {
  name?: string;
  artists?: { name?: string }[];
  external_urls?: { spotify?: string };
  album?: { images?: { url?: string }[] };
  is_local?: boolean;
}

interface PlaylistPage {
  items?: { item?: SpotifyTrack | null; track?: SpotifyTrack | null }[];
  next?: string | null;
}

const defaultPlaylistId = "07cQ6HJacPocpTInt52Taj";
const spotifyApiOrigin = "https://api.spotify.com";

export async function spotifyTracks(request: Request, env: SpotifyEnv) {
  if (request.method !== "GET") {
    return new Response(null, { status: 405, headers: { allow: "GET" } });
  }
  if (!env.SPOTIFY_CLIENT_ID || !env.SPOTIFY_CLIENT_SECRET) {
    return Response.json({ error: "Spotify integration is not configured" }, { status: 503 });
  }

  const playlistId = env.SPOTIFY_PLAYLIST_ID || defaultPlaylistId;
  if (!/^[A-Za-z0-9]+$/.test(playlistId)) {
    return new Response("Invalid Spotify playlist ID", { status: 500 });
  }

  try {
    const token = await getAccessToken(env);
    const tracks = await getPlaylistTracks(playlistId, token);
    if (!tracks.length) {
      return new Response("Spotify playlist has no readable tracks", { status: 502 });
    }

    const response = Response.json(tracks, {
      headers: {
        "cache-control": "public, max-age=0, s-maxage=21600",
        "x-content-type-options": "nosniff",
      },
    });
    return response;
  } catch {
    return new Response("Could not fetch the Spotify playlist", { status: 502 });
  }
}

async function getAccessToken(env: SpotifyEnv) {
  const response = await fetch("https://accounts.spotify.com/api/token", {
    method: "POST",
    headers: {
      Authorization: `Basic ${btoa(`${env.SPOTIFY_CLIENT_ID}:${env.SPOTIFY_CLIENT_SECRET}`)}`,
      "Content-Type": "application/x-www-form-urlencoded",
    },
    body: "grant_type=client_credentials",
  });
  if (!response.ok) throw new Error("Spotify authentication failed");
  const body = (await response.json()) as { access_token?: string };
  if (!body.access_token) throw new Error("Spotify token response has no access token");
  return body.access_token;
}

async function getPlaylistTracks(playlistId: string, token: string) {
  const tracks: Track[] = [];
  let next: string | null =
    `${spotifyApiOrigin}/v1/playlists/${encodeURIComponent(playlistId)}/items?limit=100`;

  while (next) {
    if (new URL(next).origin !== spotifyApiOrigin) {
      throw new Error("Spotify returned an invalid pagination URL");
    }
    const response: Response = await fetch(next, {
      headers: { Authorization: `Bearer ${token}` },
      redirect: "error",
    });
    if (!response.ok) throw new Error("Spotify playlist request failed");
    const page = (await response.json()) as PlaylistPage;
    for (const entry of page.items ?? []) {
      const track = toTrack(entry.item ?? entry.track);
      if (track) tracks.push(track);
    }
    next = page.next ?? null;
  }

  return tracks;
}

function toTrack(track?: SpotifyTrack | null): Track | undefined {
  if (!track || track.is_local || !track.name || !track.external_urls?.spotify) return undefined;
  const artist = track.artists
    ?.map(({ name }) => name)
    .filter(Boolean)
    .join(", ");
  const artworkUrl = track.album?.images?.find(({ url }) => url)?.url;
  if (!artist || !artworkUrl) return undefined;
  return { title: track.name, artist, url: track.external_urls.spotify, artworkUrl };
}
