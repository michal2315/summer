import { Injectable, inject } from '@angular/core';
import { NzModalRef, NzModalService } from 'ng-zorro-antd/modal';
import { Observable, lastValueFrom } from 'rxjs';
import { StorageService } from '../../core/storage/storage.service';

/** Session storage only: "don't ask again" lasts until the tab is closed, and is never saved on the server. */
const SKIP_KEY = 'deleteConfirm.skip';

export interface DeleteConfirm<T> {
  title: string;
  content: string;
  /** The delete itself; the dialog stays open (loading) until it finishes, and stays open if it fails. */
  run: () => Observable<T>;
}

/** "Are you sure?" before deleting summaries, with a way to stop asking for the rest of the session. */
@Injectable({ providedIn: 'root' })
export class DeleteConfirmService {
  private readonly modal = inject(NzModalService);
  private readonly storage = inject(StorageService);

  /** Resolves with run()'s result once deleted, or null if cancelled (or, when not asking, if it failed). */
  confirm<T>(o: DeleteConfirm<T>): Promise<T | null> {
    if (this.storage.get<boolean>(SKIP_KEY, 'session')) return lastValueFrom(o.run()).catch(() => null);

    return new Promise<T | null>((done) => {
      let result: T | null = null;
      const go = (skipFromNow: boolean) => async () => {
        try {
          result = await lastValueFrom(o.run());
        } catch {
          return; // the error interceptor already said what went wrong; the dialog stays open to try again
        }
        if (skipFromNow) this.storage.set(SKIP_KEY, true, 'session');
        ref.close();
      };
      const ref: NzModalRef = this.modal.create({
        nzTitle: o.title,
        nzContent: o.content,
        nzWidth: 460,
        nzFooter: [
          { label: 'ביטול', onClick: () => ref.close() },
          { label: 'מחיקה ולא לשאול שוב', danger: true, onClick: go(true) },
          { label: 'מחיקה', type: 'primary', danger: true, onClick: go(false) },
        ],
      });
      ref.afterClose.subscribe(() => done(result));
    });
  }
}
