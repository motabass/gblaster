import type { ICommonTagsResult, TagPatch } from 'music-metadata';
import type { CommonMetadataFormModel } from './common-metadata-fields';

function addTextChanges(patch: TagPatch, model: CommonMetadataFormModel, original: ICommonTagsResult): void {
  for (const { key, value } of model.text) {
    const previous = original[key];
    if (Object.is(previous, value) || (value === '' && previous === undefined)) continue;
    Object.assign(patch, { [key]: value === '' ? null : value });
  }
}

function addNumberChanges(patch: TagPatch, model: CommonMetadataFormModel, original: ICommonTagsResult): void {
  for (const { key, value } of model.number) {
    const previous = original[key];
    if (Object.is(previous, value) || (value === null && previous === undefined)) continue;
    Object.assign(patch, { [key]: value });
  }
}

function addBooleanChanges(patch: TagPatch, model: CommonMetadataFormModel, original: ICommonTagsResult): void {
  for (const { key, value } of model.boolean) {
    if (Object.is(original[key] === true, value)) continue;
    Object.assign(patch, { [key]: value });
  }
}

function addArrayChanges(patch: TagPatch, model: CommonMetadataFormModel, original: ICommonTagsResult): void {
  for (const { key, value } of model.arrays) {
    const previous = original[key] ?? [];
    if (previous.length === value.length && previous.every((item, index) => Object.is(item, value[index]))) continue;
    Object.assign(patch, { [key]: value.length === 0 ? null : value });
  }
}

/**
Builds a writer patch containing only fields changed in the editable form.
*/
export function commonMetadataTagPatch(model: CommonMetadataFormModel, original: ICommonTagsResult): TagPatch {
  const patch: TagPatch = {};
  addTextChanges(patch, model, original);
  addNumberChanges(patch, model, original);
  addBooleanChanges(patch, model, original);
  addArrayChanges(patch, model, original);
  return patch;
}

/**
Builds a complete common-tag patch for a replacement ID3 tag.
*/
export function commonMetadataReplacementPatch(model: CommonMetadataFormModel, original: ICommonTagsResult): TagPatch {
  const changes = commonMetadataTagPatch(model, original);
  const patch: TagPatch = { ...original, ...changes };
  if (changes.year !== undefined && changes.date === undefined && original.date !== undefined) {
    patch.date = changes.year === null ? null : String(changes.year);
  }
  return patch;
}
