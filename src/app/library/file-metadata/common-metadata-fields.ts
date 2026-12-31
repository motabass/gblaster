import type { ICommonTagsResult } from 'music-metadata';

type ScalarKind<T> =
  NonNullable<T> extends string
    ? 'text'
    : NonNullable<T> extends number
      ? 'number'
      : NonNullable<T> extends boolean
        ? 'boolean'
        : never;

type ScalarFields = {
  [K in keyof ICommonTagsResult as ScalarKind<ICommonTagsResult[K]> extends never ? never : K]-?: ScalarKind<
    ICommonTagsResult[K]
  >;
};

export const COMMON_SCALAR_FIELDS = {
  title: 'text',
  artist: 'text',
  album: 'text',
  albumArtist: 'text',
  trackNumber: 'number',
  trackTotal: 'number',
  discNumber: 'number',
  discTotal: 'number',
  year: 'number',
  date: 'text',
  recordingDate: 'text',
  originalDate: 'text',
  originalYear: 'number',
  releaseDate: 'text',
  albumSort: 'text',
  titleSort: 'text',
  work: 'text',
  artistSort: 'text',
  albumArtistSort: 'text',
  composerSort: 'text',
  grouping: 'text',
  longDescription: 'text',
  movementTotal: 'number',
  compilation: 'boolean',
  bpm: 'number',
  mood: 'text',
  media: 'text',
  tvShow: 'text',
  tvShowSort: 'text',
  tvSeason: 'number',
  tvEpisode: 'number',
  tvEpisodeId: 'text',
  tvNetwork: 'text',
  podcast: 'boolean',
  podcastUrl: 'text',
  releaseStatus: 'text',
  releaseCountry: 'text',
  script: 'text',
  language: 'text',
  copyright: 'text',
  license: 'text',
  encodedBy: 'text',
  encoderSettings: 'text',
  gapless: 'boolean',
  barcode: 'text',
  asin: 'text',
  mbOriginalReleaseId: 'text',
  originalFilename: 'text',
  itunesCddb1: 'text',
  replayGainAlbumRange: 'number',
  replayGainTrackRange: 'number',
  replayGainReferenceLoudness: 'number',
  mbRecordingId: 'text',
  mbReleaseTrackId: 'text',
  mbReleaseId: 'text',
  mbReleaseGroupId: 'text',
  mbWorkId: 'text',
  mbTrmId: 'text',
  mbDiscId: 'text',
  acoustId: 'text',
  acoustIdFingerprint: 'text',
  musicIpPuid: 'text',
  musicIpFingerprint: 'text',
  website: 'text',
  averageLevel: 'number',
  peakLevel: 'number',
  originalAlbum: 'text',
  originalArtist: 'text',
  discogsReleaseId: 'number',
  discogsLabelId: 'number',
  discogsMasterReleaseId: 'number',
  discogsVotes: 'number',
  discogsRating: 'number',
  replayGainTrackGainRatio: 'number',
  replayGainTrackPeakRatio: 'number',
  key: 'text',
  hdVideo: 'number',
  movement: 'text',
  movementNumber: 'number',
  podcastId: 'text',
  showMovement: 'boolean',
  stik: 'number',
  playCounter: 'number'
} satisfies ScalarFields;

export type CommonScalarKey = keyof typeof COMMON_SCALAR_FIELDS;

type ArrayKind<T> = NonNullable<T> extends string[] ? 'text' : NonNullable<T> extends number[] ? 'number' : never;

type ArrayFields = {
  [K in keyof ICommonTagsResult as ArrayKind<ICommonTagsResult[K]> extends never ? never : K]-?: ArrayKind<
    ICommonTagsResult[K]
  >;
};

export const COMMON_ARRAY_FIELDS = {
  artists: 'text',
  albumArtists: 'text',
  genres: 'text',
  composers: 'text',
  lyricists: 'text',
  writers: 'text',
  conductors: 'text',
  remixers: 'text',
  arrangers: 'text',
  engineers: 'text',
  publishers: 'text',
  producers: 'text',
  djMixers: 'text',
  mixers: 'text',
  technicians: 'text',
  labels: 'text',
  subtitles: 'text',
  description: 'text',
  discSubtitle: 'text',
  catalogNumber: 'text',
  releaseType: 'text',
  isrcs: 'text',
  mbComposerId: 'text',
  mbOriginalArtistId: 'text',
  directors: 'text',
  mbArtistId: 'text',
  mbAlbumArtistId: 'text',
  'performer:instrument': 'text',
  notes: 'text',
  discogsArtistId: 'number',
  replayGainTrackMinMax: 'number',
  replayGainAlbumMinMax: 'number',
  categories: 'text',
  keywords: 'text'
} satisfies ArrayFields;

export type CommonArrayKey = keyof typeof COMMON_ARRAY_FIELDS;
export type CommonFieldKey = CommonScalarKey | CommonArrayKey;

const ALWAYS_VISIBLE_FIELDS: readonly CommonScalarKey[] = ['title', 'artist', 'album', 'trackNumber', 'year'];

/**
Keeps the initial field placement stable while the user edits.
*/
export function visibleCommonFields(common: ICommonTagsResult): Set<CommonFieldKey> {
  const visible = new Set<CommonFieldKey>(ALWAYS_VISIBLE_FIELDS);
  for (const key of Object.keys(COMMON_SCALAR_FIELDS) as CommonScalarKey[]) {
    const value = common[key];
    if (value !== undefined && value !== '') {
      visible.add(key);
    }
  }
  for (const key of Object.keys(COMMON_ARRAY_FIELDS) as CommonArrayKey[]) {
    if (common[key]?.length) visible.add(key);
  }
  return visible;
}

export interface CommonMetadataFormModel {
  text: { key: CommonScalarKey; value: string }[];
  number: { key: CommonScalarKey; value: number | null }[];
  boolean: { key: CommonScalarKey; value: boolean }[];
  arrays: { key: CommonArrayKey; kind: 'text' | 'number'; value: (string | number)[] }[];
}

/**
Creates an independent editable model, including fields missing from the file.
*/
export function commonMetadataFormModel(common: ICommonTagsResult): CommonMetadataFormModel {
  const model: CommonMetadataFormModel = { text: [], number: [], boolean: [], arrays: [] };
  for (const key of Object.keys(COMMON_SCALAR_FIELDS) as CommonScalarKey[]) {
    const value = common[key];
    const kind = COMMON_SCALAR_FIELDS[key];
    if (kind === 'text') {
      model.text.push({ key, value: typeof value === 'string' ? value : '' });
    } else if (kind === 'number') {
      model.number.push({ key, value: typeof value === 'number' ? value : null });
    } else {
      model.boolean.push({ key, value: value === true });
    }
  }
  for (const key of Object.keys(COMMON_ARRAY_FIELDS) as CommonArrayKey[]) {
    model.arrays.push({ key, kind: COMMON_ARRAY_FIELDS[key], value: [...(common[key] ?? [])] });
  }
  return model;
}
