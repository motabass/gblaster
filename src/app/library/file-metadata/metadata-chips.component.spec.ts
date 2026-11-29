import { Component, signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { form } from '@angular/forms/signals';
import { By } from '@angular/platform-browser';
import { MatChipRow } from '@angular/material/chips';
import { MetadataChipsComponent } from './metadata-chips.component';

@Component({
  imports: [MetadataChipsComponent],
  template: `
    <metadata-chips
      label="genres"
      kind="text"
      [field]="fields.text"
    />
    <metadata-chips
      label="numbers"
      kind="number"
      [field]="fields.numbers"
    />
  `
})
class TestHost {
  readonly model = signal({ text: ['Rock', 'Rock'] as (string | number)[], numbers: [0, 5] as (string | number)[] });
  readonly fields = form(this.model);
}

describe('MetadataChipsComponent', () => {
  let fixture: ComponentFixture<TestHost>;

  beforeEach(async () => {
    await TestBed.configureTestingModule({ imports: [TestHost] }).compileComponents();
    fixture = TestBed.createComponent(TestHost);
    fixture.detectChanges();
  });

  function add(label: string, value: string): HTMLInputElement {
    const input: HTMLInputElement = fixture.nativeElement.querySelector(`input[aria-label="Add ${CSS.escape(label)}"]`);
    input.value = value;
    input.dispatchEvent(new Event('input'));
    input.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', keyCode: 13, bubbles: true }));
    fixture.detectChanges();
    return input;
  }

  it('adds, edits and removes individual duplicate string chips', () => {
    const formField: HTMLElement = fixture.nativeElement.querySelector(':scope metadata-chips mat-form-field');
    expect(formField.querySelector('mat-label')?.textContent).toBe('genres');
    expect(formField.querySelector('mat-chip-grid')).not.toBeNull();
    expect(formField.querySelector('input[aria-label="Add genres"]')).not.toBeNull();
    add('genres', 'Jazz');
    expect(fixture.componentInstance.model().text).toEqual(['Rock', 'Rock', 'Jazz']);
    const chip = fixture.debugElement.queryAll(By.directive(MatChipRow))[0];
    chip.triggerEventHandler('edited', { value: 'Blues' });
    fixture.detectChanges();
    expect(fixture.componentInstance.model().text).toEqual(['Blues', 'Rock', 'Jazz']);
    chip.triggerEventHandler('removed', {});
    fixture.detectChanges();
    expect(fixture.componentInstance.model().text).toEqual(['Rock', 'Jazz']);
  });

  it('keeps numeric values numeric and reports invalid values without removing existing values', () => {
    const input = add('numbers', '12.5');
    expect(fixture.componentInstance.model().numbers).toEqual([0, 5, 12.5]);
    expect(input.value).toBe('');
    add('numbers', 'invalid');
    expect(fixture.componentInstance.model().numbers).toEqual([0, 5, 12.5]);
    expect(input.value).toBe('invalid');
    expect(fixture.nativeElement.textContent).toContain('Enter a valid number.');
    const chip = fixture.debugElement.queryAll(By.directive(MatChipRow))[2];
    chip.triggerEventHandler('edited', { value: 'invalid' });
    fixture.detectChanges();
    expect(fixture.componentInstance.model().numbers).toEqual([0, 5, 12.5]);
  });
});
