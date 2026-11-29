import { parseBuffer, updateBuffer } from 'music-metadata';
import { commonMetadataFormModel } from '../../library/track-details/common-metadata-fields';
import { commonMetadataReplacementPatch } from '../../library/track-details/common-metadata-tag-patch';

describe('artwork tag round trip', () => {
  it('retains unrelated ID3 fields and other pictures when artwork changes', async () => {
    const audio = new Uint8Array(834);
    audio.set([0xff, 0xfb, 0x90, 0x00], 0);
    audio.set([0xff, 0xfb, 0x90, 0x00], 417);
    const front = { format: 'image/png', data: new Uint8Array([1, 2, 3]), type: 'Cover (front)', description: 'front' };
    const back = { format: 'image/jpeg', data: new Uint8Array([4, 5, 6]), type: 'Cover (back)', description: 'back' };
    const initial = await updateBuffer(audio, {
      title: 'Original',
      picture: [front, back],
      native: { 'TXXX:custom': 'keep me' }
    });
    const originalMetadata = await parseBuffer(initial, { mimeType: 'audio/mpeg' });
    const originalCustomTags = originalMetadata.native['ID3v2.4'].filter((tag) => tag.id.startsWith('TXXX'));
    expect(originalCustomTags).toHaveLength(1);
    const written = await updateBuffer(initial, { picture: [back] });
    const metadata = await parseBuffer(written, { mimeType: 'audio/mpeg' });
    expect(metadata.common.title).toBe('Original');
    expect(metadata.common.picture).toHaveLength(1);
    expect(metadata.common.picture?.[0]).toMatchObject(back);
    expect(metadata.native['ID3v2.4'].filter((tag) => tag.id.startsWith('TXXX'))).toEqual(originalCustomTags);
  });

  it('preserves FLAC comments when pictures are edited', async () => {
    const flac = new Uint8Array(42);
    flac.set([0x66, 0x4c, 0x61, 0x43, 0x80, 0, 0, 34]);
    const back = { format: 'image/jpeg', data: new Uint8Array([4, 5, 6]), type: 'Cover (back)' };
    const initial = await updateBuffer(flac, { title: 'FLAC title', picture: [back], native: { CUSTOM: 'keep' } });
    const updated = await updateBuffer(initial, { picture: [] });
    const metadata = await parseBuffer(updated, { mimeType: 'audio/flac' });
    expect(metadata.common.title).toBe('FLAC title');
    expect(metadata.common.picture ?? []).toHaveLength(0);
    expect(metadata.native['vorbis']).toEqual(expect.arrayContaining([{ id: 'CUSTOM', value: 'keep' }]));
  });

  it('replaces an older ID3 tag with edited and unchanged common values', async () => {
    const audio = new Uint8Array(417);
    audio.set([0xff, 0xfb, 0x90, 0x00]);
    const picture = { format: 'image/png', data: new Uint8Array([1, 2, 3]), type: 'Cover (front)' };
    const initial = await updateBuffer(audio, {
      title: 'Old',
      artist: 'Artist',
      album: 'Album',
      trackNumber: 2,
      trackTotal: 12,
      date: '2020-05-01',
      genres: ['Rock'],
      comments: [{ text: 'Comment', language: 'eng' }],
      picture: [picture]
    });
    const parsed = await parseBuffer(initial, { mimeType: 'audio/mpeg' });
    const original = parsed.common;
    initial[3] = 3;
    const model = commonMetadataFormModel(original);
    const title = model.text.find((field) => field.key === 'title');
    if (!title) throw new Error('Missing title field');
    title.value = 'New';
    const patch = commonMetadataReplacementPatch(model, original);
    const replaced = await updateBuffer(initial, patch, { replaceId3: true });
    const metadata = await parseBuffer(replaced, { mimeType: 'audio/mpeg' });
    expect(metadata.common.title).toBe('New');
    expect(metadata.common.artist).toBe('Artist');
    expect(metadata.common.album).toBe('Album');
    expect(metadata.common.trackNumber).toBe(2);
    expect(metadata.common.trackTotal).toBe(12);
    expect(metadata.common.date).toBe('2020-05-01');
    expect(metadata.common.genres).toEqual(['Rock']);
    expect(metadata.common.comments?.[0]).toMatchObject({ text: 'Comment' });
    expect(metadata.common.picture?.[0]).toMatchObject(picture);
  });
});
