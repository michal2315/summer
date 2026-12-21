import { ChangeDetectionStrategy, Component, inject, signal } from '@angular/core';
import { NzButtonModule } from 'ng-zorro-antd/button';
import { NzIconModule } from 'ng-zorro-antd/icon';
import { NZ_MODAL_DATA, NzModalRef } from 'ng-zorro-antd/modal';
import { NzTagModule } from 'ng-zorro-antd/tag';
import { ContentTypeIconComponent } from '../../../../shared/components/content-type-icon/content-type-icon.component';
import { SkeletonComponent } from '../../../../shared/components/skeleton/skeleton.component';
import { ISummary, ITrashItem, SUMMARY_KIND_LABEL, SummaryKind } from '../../../../shared/models';
import { DateFormatPipe, RelativeTimePipe, RichHtmlPipe } from '../../../../shared/pipes/pipes';
import { SummaryService } from '../../../../shared/services/summary.service';

export interface DeletedPreviewData {
  item: ITrashItem;
  daysLeft: number;
}

/** A deleted summary, read-only, with a restore button. Closes with true once restored. */
@Component({
  selector: 'app-deleted-preview',
  imports: [NzButtonModule, NzIconModule, NzTagModule, ContentTypeIconComponent, SkeletonComponent, DateFormatPipe, RelativeTimePipe, RichHtmlPipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './deleted-preview.component.html',
  styleUrl: './deleted-preview.component.scss',
})
export class DeletedPreviewComponent {
  private readonly summaries = inject(SummaryService);
  private readonly ref = inject<NzModalRef<DeletedPreviewComponent, boolean>>(NzModalRef);
  readonly data = inject<DeletedPreviewData>(NZ_MODAL_DATA);

  readonly K = SummaryKind;
  readonly kindLabel = SUMMARY_KIND_LABEL;
  /** undefined while loading; null if it could not be loaded. */
  readonly summary = signal<ISummary | null | undefined>(undefined);
  readonly restoring = signal(false);

  constructor() {
    this.summaries.trashed(this.data.item._id).subscribe({ next: (s) => this.summary.set(s), error: () => this.summary.set(null) });
  }

  restore() {
    this.restoring.set(true);
    this.summaries.restore(this.data.item._id).subscribe({
      next: () => this.ref.close(true),
      error: () => this.restoring.set(false),
    });
  }

  close() {
    this.ref.close(false);
  }
}
