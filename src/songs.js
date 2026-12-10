/**
 * Built-in YOASOBI song catalog for the Romaji Karaoke Practice Studio.
 */
export const SONGS = [
  {
    id: 'gunjou',
    title: '群青',
    romajiTitle: 'Gunjou',
    artist: 'YOASOBI',
    year: 2020,
    accent: '#3b82f6',
    accentSoft: 'rgba(59, 130, 246, 0.14)',
    youtubeSources: [
      { id: 'Y4nEEZwckuU', label: 'Official MV' },
    ],
    lrclib: {
      artist: 'YOASOBI',
      track: '群青',
      fallbackQuery: 'YOASOBI 群青',
    },
  },
  {
    id: 'yoru-ni-kakeru',
    title: '夜に駆ける',
    romajiTitle: 'Yoru ni Kakeru',
    artist: 'YOASOBI',
    year: 2019,
    accent: '#f43f5e',
    accentSoft: 'rgba(244, 63, 94, 0.14)',
    youtubeSources: [
      { id: 'vEyPvak2K9o', label: 'Video 1' },
      { id: 'hKSMakt2D6Q', label: 'Video 2' },
      { id: 'x8VYWazR5mE', label: 'Official MV' },
    ],
    lrclib: {
      artist: 'YOASOBI',
      track: '夜に駆ける',
      fallbackQuery: 'YOASOBI 夜に駆ける',
    },
  },
  {
    id: 'heart-beat',
    title: 'HEART BEAT',
    romajiTitle: 'HEART BEAT',
    artist: 'YOASOBI',
    year: 2023,
    accent: '#f59e0b',
    accentSoft: 'rgba(245, 158, 11, 0.14)',
    youtubeSources: [
      { id: 'ZSr3P-Rn6x0', label: 'Video 1' },
      { id: 'v_nK4peM1ak', label: 'Video 2' },
      { id: 'OgLdEKnHD2Y', label: 'Video 3' },
    ],
    lrclib: {
      artist: 'YOASOBI',
      track: 'HEART BEAT',
      fallbackQuery: 'YOASOBI HEART BEAT',
    },
  },
];

export function getSongById(id) {
  return SONGS.find((s) => s.id === id) || SONGS[0];
}
