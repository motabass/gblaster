import type { FullFileMetadata, MediaTags, MediaTagsCoverPicture } from './media-tags.service';
import { expose } from 'comlink';
import { parseBlob } from 'music-metadata';

const parseOptions = {
  duration: false,
  includeChapters: false,
  skipPostHeaders: false,
  skipCovers: false
} as const;

async function extractAllMetadata(file: File): Promise<FullFileMetadata> {
  const { common, native, format } = await parseBlob(file, parseOptions);
  return { common: { ...common }, native, format };
}

/**
Extracts common tags and embedded cover art from an audio file.
@param file Audio file to inspect.
@returns Extracted tags, or undefined when the file cannot be parsed.
*/
async function extractTags(file: File): Promise<MediaTags | undefined> {
  try {
    const tags = await parseBlob(file, parseOptions);

    let tagsCover: MediaTagsCoverPicture | undefined;
    if (tags.common.picture?.length) {
      tagsCover = {
        format: tags.common.picture[0].format,
        data: new Uint8Array(tags.common.picture[0].data)
      };
    }

    return {
      picture: tagsCover,
      artist: tags.common.artist,
      title: tags.common.title,
      track: {
        no: tags.common.trackNumber,
        of: tags.common.trackTotal
      },
      album: tags.common.album,
      year: tags.common.year && !Number.isNaN(tags.common.year) ? tags.common.year.toString() : undefined,
      format: tags.format
    };
  } catch (error) {
    console.warn(`Could not read tags from "${file.name}" (${file.type}):`, error);
    return undefined;
  }
}

const mediaTagsWorker = { extractTags, extractAllMetadata };
export type MediaTagsWorker = typeof mediaTagsWorker;
expose(mediaTagsWorker);
