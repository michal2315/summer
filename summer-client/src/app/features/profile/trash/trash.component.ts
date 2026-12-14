import { ChangeDetectionStrategy, Component, DestroyRef, computed, inject, input, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { NzButtonModule } from 'ng-zorro-antd/button';
import { NzIconModule } from 'ng-zorro-antd/icon';
import { NzMessageService } from 'ng-zorro-antd/message';
import { NzModalService } from 'ng-zorro-antd/modal';
import { NzToolTipModule } from 'ng-zorro-antd/tooltip';
import { debounceTime } from 'rxjs';
import { UserService } from '../../../core/auth/user.service';
import { ContentTypeIconComponent } from '../../../shared/components/content-type-icon/content-type-icon.component';
import { ITrashItem } from '../../../shared/models';
import { RelativeTimePipe } from '../../../shared/pipes/pipes';
import { SummaryService } from '../../../shared/services/summary.service';
import { DeletedPreviewComponent, DeletedPreviewData } from './deleted-preview/deleted-preview.component';

/**
 * The profile shelf's "deleted" tab: summaries the user wrote or could edit, deleted in the last 30 days. Each opens
 * read-only, and can be restored exactly as it was (folders, permissions, sumaroons, files).
 */
@Component({
  selector: 'app-trash',
  imports: [NzButtonModule, NzIconModule, NzToolTipModule, ContentTypeIconComponent, RelativeTimePipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './trash.component.html',
  styleUrl: './trash.component.scss',
})
export class TrashComponent {
  private readonly summaries = inject(SummaryService);
  private readonly message = inject(NzMessageService);
  private readonly modal = inject(NzModalService);
  private readonly userId = inject(UserService).userId;

  readonly filter = input('');
  /** null while loading. */
  readonly items = signal<ITrashItem[] | null>(null);
  readonly count = computed(() => this.items()?.length ?? 0);
  readonly list = computed(() => {
    const q = this.filter().trim().toLowerCase();
    return (this.items() ?? []).filter((t) => !q || t.title.toLowerCase().includes(q));
  });
  readonly restoring = signal<string | null>(null);

  constructor() {
    this.load();
    // Deleted elsewhere on the page: it's in the trash now.
    this.summaries.removed$.pipe(debounceTime(300), takeUntilDestroyed(inject(DestroyRef))).subscribe(() => this.load());
  }

  load() {
    this.summaries.trash().subscribe({ next: (list) => this.items.set(list), error: () => this.items.set([]) });
  }

  daysLeft(t: ITrashItem): number {
    return Math.max(0, Math.ceil((new Date(t.purgeAt).getTime() - Date.now()) / 864e5));
  }

  deletedByOther(t: ITrashItem): boolean {
    return !!t.deletedBy && t.deletedBy._id !== this.userId();
  }

  open(t: ITrashItem) {
    this.modal
      .create<DeletedPreviewComponent, DeletedPreviewData, boolean>({
        nzTitle: undefined,
        nzContent: DeletedPreviewComponent,
        nzData: { item: t, daysLeft: this.daysLeft(t) },
        nzFooter: null,
        nzWidth: 'min(760px, 94vw)',
      })
      .afterClose.subscribe((restored) => restored && this.restored(t));
  }

  restore(t: ITrashItem) {
    this.restoring.set(t._id);
    this.summaries.restore(t._id).subscribe({
      next: () => {
        this.restoring.set(null);
        this.restored(t);
      },
      error: () => this.restoring.set(null),
    });
  }

  private restored(t: ITrashItem) {
    this.items.update((list) => (list ?? []).filter((x) => x._id !== t._id));
    this.message.success(`התמצית "${t.title}" שוחזרה${t.isDraft ? ' לטיוטות' : ''}`);
  }
}
