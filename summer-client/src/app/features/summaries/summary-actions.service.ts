import { Injectable, inject } from '@angular/core';
import { NzMessageService } from 'ng-zorro-antd/message';
import { NzModalService } from 'ng-zorro-antd/modal';
import { map } from 'rxjs';
import { UserService } from '../../core/auth/user.service';
import { ISummary } from '../../shared/models';
import { DeleteConfirmService } from '../../shared/services/delete-confirm.service';
import { SummaryService } from '../../shared/services/summary.service';
import { TimelineData, TimelineModalComponent } from './timeline/timeline-modal/timeline-modal.component';

/** Card / table / detail actions, so the confirm + toast behaviour is identical everywhere. */
@Injectable({ providedIn: 'root' })
export class SummaryActionsService {
  private readonly summaries = inject(SummaryService);
  private readonly users = inject(UserService);
  private readonly modal = inject(NzModalService);
  private readonly message = inject(NzMessageService);
  private readonly deleteConfirm = inject(DeleteConfirmService);

  setColor(s: ISummary, color: string) {
    this.summaries.setColor(s, color).subscribe();
  }

  toggleFavorite(s: ISummary) {
    // Optimistic: flip now, roll back if the server refuses.
    this.summaries.patched({ ...s, isFavorite: !s.isFavorite });
    this.users.favoriteSummary(s._id).subscribe({ error: () => this.summaries.patched(s) });
  }

  /** Timeline of the summaries the user selected. */
  openTimeline(summaries: ISummary[]) {
    this.modal.create<TimelineModalComponent, TimelineData>({
      nzTitle: 'ציר זמן',
      nzContent: TimelineModalComponent,
      nzData: { summaries },
      nzFooter: null,
      nzWidth: 'min(1100px, 94vw)',
    });
  }

  toDraft(s: ISummary) {
    this.summaries.toDraft(s).subscribe(() => this.message.success('התמצית הועברה לטיוטות'));
  }

  /** Asks first (unless the user said not to, this session); resolves true once deleted, false if cancelled. */
  async confirmDelete(s: ISummary): Promise<boolean> {
    const deleted = await this.deleteConfirm.confirm({
      title: 'למחוק את התמצית?',
      content: `התמצית "${s.title}" תעבור ל"נמחקו" בפרופיל שלך, ואפשר יהיה לשחזר אותה במשך 30 יום.`,
      run: () => this.summaries.delete(s._id).pipe(map(() => true)),
    });
    if (!deleted) return false;
    this.message.success('התמצית נמחקה. אפשר לשחזר אותה מ"נמחקו" בפרופיל במשך 30 יום');
    return true;
  }
}
