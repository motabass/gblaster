import type { FullFileMetadata, Id3CoverPicture, Id3Tags } from './id3-tags.service';
import { expose } from 'comlink';
import { parseBlob } from 'music-metadata';

async function extractAllMetadata(file: File): Promise<FullFileMetadata> {
  const { common, native, format } = await parseBlob(file, {
    duration: false,
    includeChapters: false,
    skipPostHeaders: false,
    skipCovers: false
  });
  return { common: { ...common }, native, format };
}

const metadataWorker = { extractTags, extractAllMetadata };
export type MetadataWorker = typeof metadataWorker;
expose(metadataWorker);

/**
Extracts common tags and embedded cover art from an audio file.
@param file Audio file to inspect.
@returns Extracted tags, or undefined when the file cannot be parsed.
*/
async function extractTags(file: File): Promise<Id3Tags | undefined> {
  try {
    const tags = await parseBlob(file, {
      duration: false,
      includeChapters: false,
      skipPostHeaders: false,
      skipCovers: false
    });

    let tagsCover: Id3CoverPicture | undefined;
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
