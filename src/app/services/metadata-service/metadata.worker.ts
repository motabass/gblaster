import type {
  FullMetadataWorkerRequest,
  FullMetadataWorkerResponse,
  Id3CoverPicture,
  Id3Tags,
  TagsWorkerRequest,
  TagsWorkerResponse
} from './id3-tags.service';
import { parseBlob } from 'music-metadata';

/**
Handles a tag-extraction request sent from the application thread.
@param event Worker message containing the request ID and audio file.
*/
async function handleMessage(event: MessageEvent<TagsWorkerRequest | FullMetadataWorkerRequest>): Promise<void> {
  const { id, file, mode } = event.data;

  if (!id || !file) {
    const invalidResponse: TagsWorkerResponse | FullMetadataWorkerResponse = {
      id: id || 'unknown',
      error: 'Invalid request: missing id or file'
    };
    postMessage(invalidResponse);
    return;
  }

  try {
    if (mode === 'full') {
      const { common, native, format } = await parseBlob(file, {
        duration: false,
        includeChapters: false,
        skipPostHeaders: false,
        skipCovers: false
      });
      const fullResponse: FullMetadataWorkerResponse = {
        id,
        metadata: { common: { ...common }, native, format }
      };
      postMessage(fullResponse);
      return;
    }
    const tags = await extractTags(file);
    const tagsResponse: TagsWorkerResponse = { id, tags };
    postMessage(tagsResponse);
  } catch (error) {
    let errorMessage = 'Unknown error during tag extraction';
    if (error instanceof Error) {
      errorMessage = error.message;
    }
    const errorResponse: TagsWorkerResponse | FullMetadataWorkerResponse = { id, error: errorMessage };
    postMessage(errorResponse);
  }
}

addEventListener('message', (event: MessageEvent<TagsWorkerRequest | FullMetadataWorkerRequest>) => {
  void handleMessage(event).catch((error: unknown) => {
    console.error('Unexpected metadata worker error:', error);
  });
});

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
