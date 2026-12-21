import { ChangeDetectionStrategy, Component, effect, inject, input, output, signal, untracked } from '@angular/core';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { format, parseISO } from 'date-fns';
import { NzButtonModule } from 'ng-zorro-antd/button';
import { NzDatePickerModule } from 'ng-zorro-antd/date-picker';
import { NzFormModule } from 'ng-zorro-antd/form';
import { NzInputModule } from 'ng-zorro-antd/input';
import { QuillEditorComponent } from 'ngx-quill';
import type Quill from 'quill';
import { ISumaroon, ISummary } from '../../../shared/models';
import { PlainTextPipe } from '../../../shared/pipes/pipes';
import { SumaroonService } from '../../../shared/services/sumaroon.service';

const DAY = 'yyyy-MM-dd';
const LINK_PATTERN = /^(https?:\/\/\S+)?$/i;
const plainText = new PlainTextPipe();

/** Adds a sumaroon to a running summary, or edits one: a date inside its range, a link and content. */
@Component({
  selector: 'app-sumaroon-editor',
  imports: [ReactiveFormsModule, NzButtonModule, NzDatePickerModule, NzFormModule, NzInputModule, QuillEditorComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './sumaroon-editor.component.html',
  styleUrl: './sumaroon-editor.component.scss',
})
export class SumaroonEditorComponent {
  private readonly service = inject(SumaroonService);
  private readonly fb = inject(FormBuilder).nonNullable;

  readonly running = input.required<ISummary>();
  /** The sumaroon to edit; none adds a new one. */
  readonly sumaroon = input<ISumaroon | null>(null);
  readonly saved = output<ISumaroon>();
  readonly cancelled = output<void>();

  readonly saving = signal(false);
  readonly form = this.fb.group({
    date: [null as Date | null, Validators.required],
    link: ['', Validators.pattern(LINK_PATTERN)],
    content: ['', Validators.required],
  });

  /** Only days inside the running summary's range can be picked. */
  readonly outsideRange = (d: Date): boolean => {
    const r = this.running();
    const day = format(d, DAY);
    return !r.rangeStart || !r.rangeEnd || day < r.rangeStart || day > r.rangeEnd;
  };

  constructor() {
    effect(() => {
      const m = this.sumaroon();
      const r = this.running();
      untracked(() => {
        if (m) this.form.setValue({ date: parseISO(m.date), link: m.link, content: m.content });
        else {
          // New: today when it is inside the range, else the range's last day.
          const today = new Date();
          this.form.reset({ date: this.outsideRange(today) && r.rangeEnd ? parseISO(r.rangeEnd) : today, link: '', content: '' });
        }
      });
    });
  }

  onEditorCreated(editor: Quill) {
    editor.format('direction', 'rtl');
    editor.format('align', 'right');
    editor.focus();
  }

  save() {
    const v = this.form.getRawValue();
    if (this.form.invalid || !plainText.transform(v.content).trim()) {
      this.form.markAllAsTouched();
      for (const c of Object.values(this.form.controls)) c.markAsDirty();
      if (!plainText.transform(v.content).trim()) this.form.controls.content.setErrors({ required: true });
      return;
    }
    const payload = { date: format(v.date!, DAY), link: v.link.trim(), content: v.content };
    const runningId = this.running()._id;
    const m = this.sumaroon();
    this.saving.set(true);
    (m ? this.service.update(runningId, m._id, payload) : this.service.create(runningId, payload)).subscribe({
      next: (saved) => {
        this.saving.set(false);
        this.saved.emit(saved);
      },
      error: () => this.saving.set(false),
    });
  }
}
