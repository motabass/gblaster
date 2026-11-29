import { commonMetadataFormModel } from './common-metadata-fields';
import { commonMetadataReplacementPatch, commonMetadataTagPatch } from './common-metadata-tag-patch';

function findField<T extends { key: string }>(fields: T[], key: string): T {
  const field = fields.find((candidate) => candidate.key === key);
  if (!field) throw new Error(`Missing field ${key}`);
  return field;
}

describe('commonMetadataTagPatch', () => {
  it('includes changed scalar and array values while preserving untouched tags', () => {
    const original = {
      title: 'Original',
      artist: 'Artist',
      year: 2020,
      compilation: true,
      genres: ['Rock'],
      artists: ['Artist']
    };
    const model = commonMetadataFormModel(original);
    findField(model.text, 'title').value = 'Updated';
    findField(model.number, 'year').value = 2024;
    findField(model.boolean, 'compilation').value = false;
    findField(model.arrays, 'genres').value.push('Jazz');

    expect(commonMetadataTagPatch(model, original)).toEqual({
      title: 'Updated',
      year: 2024,
      compilation: false,
      genres: ['Rock', 'Jazz']
    });
  });

  it('removes cleared tags but ignores untouched empty values', () => {
    const original = { title: 'Original', year: 2020, genres: ['Rock'] };
    const model = commonMetadataFormModel(original);
    findField(model.text, 'title').value = '';
    findField(model.number, 'year').value = null;
    findField(model.arrays, 'genres').value = [];

    expect(commonMetadataTagPatch(model, original)).toEqual({
      title: null,
      year: null,
      genres: null
    });

    expect(commonMetadataTagPatch(commonMetadataFormModel({}), {})).toEqual({});
  });
});

describe('commonMetadataReplacementPatch', () => {
  it('includes unchanged structured and scalar tags and applies edits and removals', () => {
    const original = {
      title: 'Original',
      artist: 'Artist',
      date: '2020-05-01',
      year: 2020,
      genres: ['Rock'],
      comments: [{ text: 'Comment', language: 'eng' }],
      picture: [{ format: 'image/png', data: new Uint8Array([1]) }]
    };
    const model = commonMetadataFormModel(original);
    findField(model.text, 'title').value = 'New';
    findField(model.number, 'year').value = 2024;
    findField(model.arrays, 'genres').value = [];
    expect(commonMetadataReplacementPatch(model, original)).toEqual({
      ...original,
      title: 'New',
      year: 2024,
      date: '2024',
      genres: null
    });
  });
});
