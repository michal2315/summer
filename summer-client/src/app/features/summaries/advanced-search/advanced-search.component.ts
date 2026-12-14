import { NgTemplateOutlet } from '@angular/common';
import { ChangeDetectionStrategy, Component, DestroyRef, computed, effect, inject, input, output, signal, untracked, viewChildren } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { FormsModule } from '@angular/forms';
import { NzButtonModule } from 'ng-zorro-antd/button';
import { NzCheckboxModule } from 'ng-zorro-antd/checkbox';
import { NzInputModule } from 'ng-zorro-antd/input';
import { NzInputNumberModule } from 'ng-zorro-antd/input-number';
import { NzMessageService } from 'ng-zorro-antd/message';
import { NzPopoverModule } from 'ng-zorro-antd/popover';
import { NzDatePickerModule } from 'ng-zorro-antd/date-picker';
import { NzIconModule } from 'ng-zorro-antd/icon';
import { NzSelectModule } from 'ng-zorro-antd/select';
import { NzToolTipModule } from 'ng-zorro-antd/tooltip';
import { Subject, catchError, debounceTime, distinctUntilChanged, of, switchMap } from 'rxjs';
import { UserService } from '../../../core/auth/user.service';
import { CapsuleWordsInputComponent } from '../../../shared/components/capsules/capsule-words-input/capsule-words-input.component';
import { IField, IQuery, IQueryGroup, ISummarySearch, QueryField, QueryOp, UserRef } from '../../../shared/models';
import { SUMMARY_COLORS } from '../../../shared/models/colors';
import { CapsuleService } from '../../../shared/services/capsule.service';
import { ContentTypeService } from '../../../shared/services/content-type.service';
import { FolderPath, FolderService, folderPaths } from '../../../shared/services/folder.service';
import { QueryService } from '../../../shared/services/query.service';
import { stripPaging } from '../../../shared/services/search-history.service';
import { SummaryService } from '../../../shared/services/summary.service';
import { capsuleTokenId, isCapsuleToken, treeCapsuleIds } from '../../../shared/utils/capsules';
import { regexProblem } from '../../../shared/utils/search-syntax';
import { QUERY_KIND_LABEL, describeSearch } from '../search-query';
import {
  EditCondition,
  EditGroup,
  EditNode,
  FIELDS,
  FIELD_KEYS,
  FieldKind,
  OPS,
  OPS_BY_KIND,
  addChild,
  catalogKind,
  kindOf,
  newCatalogCondition,
  opLabel,
  readsFrom,
  readsTo,
  treeRegexProblem,
  newCondition,
  newGroup,
  opTone,
  querySentence,
  removeNode,
  toEditable,
  toQuery,
  updateNode,
} from './query-tree';

const MAX_DEPTH = 3;
const COLOR_NAMES: Record<string, string> = {
  '#fe9eae': 'ורוד',
  '#ff0000': 'אדום',
  '#ffa500': 'כתום',
  '#008000': 'ירוק',
  '#00b2b2': 'טורקיז',
  '#0000c9': 'כחול',
  '#800080': 'סגול',
  '#808080': 'אפור',
};

/**
 * Query builder: and / or groups of field conditions, read back as a sentence, with a live result count.
 * The tree is ANDed with the text typed in the search box.
 */
@Component({
  selector: 'app-advanced-search',
  imports: [NgTemplateOutlet, FormsModule, NzButtonModule, NzCheckboxModule, NzDatePickerModule, NzIconModule, NzInputModule, NzInputNumberModule, NzPopoverModule, NzSelectModule, NzToolTipModule, CapsuleWordsInputComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './advanced-search.component.html',
  styleUrl: './advanced-search.component.scss',
})
export class AdvancedSearchComponent {
  private readonly summaries = inject(SummaryService);
  private readonly users = inject(UserService);
  private readonly folders = inject(FolderService);
  private readonly contentTypes = inject(ContentTypeService);
  private readonly capsules = inject(CapsuleService);
  private readonly message = inject(NzMessageService);
  readonly queries = inject(QueryService);

  /** The applied search; its `query` seeds the builder. */
  readonly search = input<ISummarySearch>({});
  /** What is typed in the search box right now (counted together with the tree). */
  readonly text = input('');
  /**
   * Inside a form that edits a saved search: no close / search / save buttons, and every change of the tree is
   * reported through `queryChange` instead.
   */
  readonly embedded = input(false);
  readonly run = output<IQueryGroup | undefined>();
  readonly closed = output<void>();
  readonly queryChange = output<IQueryGroup | undefined>();
  /** A saved query was picked to build on: its tree is now in the builder; the parent takes its text and filters. */
  readonly loaded = output<IQuery>();
  private readonly wordInputs = viewChildren(CapsuleWordsInputComponent);

  readonly saveOpen = signal(false);
  readonly saveName = signal('');
  readonly saveAlert = signal(false);
  readonly saveBusy = signal(false);

  /** The "start from a saved search" picker. */
  readonly loadText = signal('');
  readonly loadOptions = computed(() => this.queries.search(this.loadText(), 12));
  readonly kindLabel = QUERY_KIND_LABEL;

  readonly fields = FIELDS;
  readonly fieldKeys = FIELD_KEYS;
  /** Content-type fields, offered after the built-in ones. */
  readonly catalogFields = this.contentTypes.fields;
  readonly ops = OPS;
  readonly opTone = opTone;
  readonly kindOf = kindOf;
  readonly opLabel = opLabel;
  readonly readsFrom = readsFrom;
  readonly readsTo = readsTo;
  readonly colors = SUMMARY_COLORS;
  readonly colorNames = COLOR_NAMES;
  readonly maxDepth = MAX_DEPTH;

  readonly tree = signal<EditGroup>(newGroup());
  readonly query = computed(() => toQuery(this.tree()));
  readonly sentence = computed(() => querySentence(this.tree(), (field, value) => this.valueName(field, value)));
  readonly hits = signal<number | null>(null);

  // Option lists for the value pickers, plus id → name for everything ever shown (the sentence needs names).
  readonly userOptions = signal<UserRef[]>([]);
  /** Every folder the user can see, by path (searched locally). */
  readonly folderOptions = signal<FolderPath[]>([]);
  private readonly names = signal(new Map<string, string>());
  readonly contentTypeOptions = this.contentTypes.list;
  private readonly userQuery$ = new Subject<string>();
  private readonly count$ = new Subject<ISummarySearch>();

  constructor() {
    const destroyRef = inject(DestroyRef);
    this.queries.ensureLoaded();

    effect(() => {
      const q = this.search().query;
      untracked(() => {
        this.tree.set(toEditable(q));
        this.loadNames(q);
      });
    });

    this.userQuery$
      .pipe(
        debounceTime(250),
        distinctUntilChanged(),
        switchMap((t) => (t.trim() ? this.users.byName(t.trim()) : of([]))),
        takeUntilDestroyed(destroyRef),
      )
      .subscribe((list) => {
        this.remember(list.map((u) => [u._id, u.fullName]));
        this.userOptions.set(list.filter((u) => !u.isSystem));
      });

    this.folders
      .tree()
      .pipe(takeUntilDestroyed(destroyRef))
      .subscribe((list) => {
        const paths = folderPaths(list);
        this.remember(paths.map((f) => [f._id, f.name]));
        this.folderOptions.set(paths);
      });

    // Live count of what "חיפוש" would find: the box text, the other applied filters and the tree.
    this.count$
      .pipe(
        debounceTime(350),
        distinctUntilChanged((a, b) => JSON.stringify(a) === JSON.stringify(b)),
        switchMap((s) => this.summaries.count(s).pipe(catchError(() => of(null)))),
        takeUntilDestroyed(destroyRef),
      )
      .subscribe((n) => this.hits.set(n));
    effect(() => {
      const q = this.query();
      if (untracked(this.embedded)) untracked(() => this.queryChange.emit(q));
    });

    effect(() => {
      const s = { ...stripPaging(this.search()), text: this.text().trim() || undefined, query: this.query(), sort: undefined };
      untracked(() => this.count$.next(s));
    });
  }

  // ---- tree edits

  update(node: EditNode, patch: Partial<EditCondition> | Partial<EditGroup>) {
    this.tree.update((t) => updateNode(t, node.id, patch));
  }

  /** The field picker's value: a built-in field, or `field:<id>` for a catalog field. */
  fieldKey(c: EditCondition): string {
    return c.field === 'field' ? `field:${c.fieldId}` : c.field;
  }

  setField(c: EditCondition, key: string) {
    const clear = { words: [], values: [], from: undefined, to: undefined };
    if (key.startsWith('field:')) {
      const field = this.contentTypes.fieldsById().get(key.slice(6));
      if (!field) return;
      const { id: _, ...fresh } = newCatalogCondition(field._id, field.type);
      this.update(c, { ...fresh, ...clear });
      return;
    }
    const field = key as QueryField;
    this.update(c, { field, fieldId: undefined, op: OPS_BY_KIND[FIELDS[field].kind][0], ...clear });
  }

  /** A catalog operator change within the same kind keeps the value; the bounds an operator doesn't read are dropped on send. */
  setOp(c: EditCondition, op: QueryOp) {
    // Words and a regex don't carry over: a word isn't meant as a pattern, nor a pattern (or capsule) as words.
    const regexChanged = (op === 'regex') !== (c.op === 'regex');
    this.update(c, regexChanged ? { op, words: [] } : { op });
  }

  readonly regexProblem = regexProblem;

  setNumber(c: EditCondition, key: 'from' | 'to', n: number | null) {
    this.update(c, { [key]: n === null || n === undefined || Number.isNaN(n) ? undefined : String(n) });
  }

  asNumber(v: string | undefined): number | null {
    return v === undefined || v === '' || !Number.isFinite(Number(v)) ? null : Number(v);
  }

  // ---- saved queries

  /** Builds on a saved search: its tree replaces the builder's, and the parent takes its text and filters. */
  loadQuery(id: string | null) {
    const q = this.queries.byId(id);
    if (!q) return;
    this.tree.set(toEditable(q.search.query));
    this.loadNames(q.search.query);
    this.loadText.set('');
    this.loaded.emit(q);
  }

  flip(g: EditGroup) {
    this.update(g, { op: g.op === 'AND' ? 'OR' : 'AND' });
  }

  remove(node: EditNode) {
    this.tree.update((t) => removeNode(t, node.id));
  }

  addCondition(g: EditGroup) {
    this.tree.update((t) => addChild(t, g.id, newCondition()));
  }

  /** A nested group defaults to the other operator: "a and (b or c)" is the usual reason to nest. */
  addGroup(g: EditGroup) {
    this.tree.update((t) => addChild(t, g.id, newGroup(g.op === 'AND' ? 'OR' : 'AND')));
  }

  reset() {
    this.tree.set(newGroup());
  }

  toggleColor(c: EditCondition, color: string) {
    this.update(c, { values: c.values.includes(color) ? c.values.filter((v) => v !== color) : [...c.values, color] });
  }

  setDate(c: EditCondition, key: 'from' | 'to', d: Date | null) {
    this.update(c, { [key]: d ? d.toISOString() : undefined });
  }

  submit() {
    // Words typed but not yet turned into chips count too.
    for (const w of this.wordInputs()) w.commit();
    const problem = treeRegexProblem(this.query());
    if (problem) {
      this.message.error(problem);
      return;
    }
    this.run.emit(this.query());
  }

  /** What saving from here keeps: the box text, the other applied filters and the tree. */
  private searchToSave(): ISummarySearch {
    return { ...stripPaging(this.search()), text: this.text().trim() || undefined, query: this.query() };
  }

  /** The saved query that already finds what the builder would save, if any. */
  readonly savedMatch = computed(() => this.queries.matching(this.searchToSave()));

  onSavePopover(open: boolean) {
    this.saveOpen.set(open);
    if (open) {
      this.saveName.set(describeSearch(this.searchToSave()));
      this.saveAlert.set(false);
    }
  }

  /** Saves the tree (with the box text) as an advanced query, optionally alerting on it right away. */
  save() {
    const name = this.saveName().trim();
    if (this.saveBusy() || !name || !this.query() || this.savedMatch()) return;
    const problem = treeRegexProblem(this.query());
    if (problem) {
      this.message.error(problem);
      return;
    }
    this.saveBusy.set(true);
    const done = () => this.saveBusy.set(false);
    this.queries.create(name, 'advanced', this.searchToSave(), this.saveAlert() ? { isActive: true } : undefined).subscribe({
      next: () => {
        this.saveOpen.set(false);
        this.message.success(this.saveAlert() ? 'החיפוש נשמר, ותתקבל התראה על תמציות חדשות שמתאימות לו' : 'החיפוש המתקדם נשמר — אפשר למצוא אותו גם בעמוד הפרופיל');
      },
      complete: done,
      error: done,
    });
  }

  // ---- template helpers

  /** A catalog field offers its type's operators (one kind), a built-in field its own. */
  opsFor(c: EditCondition): QueryOp[] {
    return OPS_BY_KIND[this.condKind(c)];
  }

  /** The kind the value input follows; a catalog field's comes from its type when it is known. */
  condKind(c: EditCondition): FieldKind {
    if (c.field !== 'field') return FIELDS[c.field].kind;
    const f = c.fieldId ? this.contentTypes.fieldsById().get(c.fieldId) : undefined;
    return f ? catalogKind(f.type) : kindOf(c);
  }

  catalogField(c: EditCondition): IField | undefined {
    return c.fieldId ? this.contentTypes.fieldsById().get(c.fieldId) : undefined;
  }

  asDate(iso: string | undefined): Date | null {
    return iso ? new Date(iso) : null;
  }

  isGroup(n: EditNode): n is EditGroup {
    return n.type === 'group';
  }

  asCondition(n: EditNode): EditCondition {
    return n as EditCondition;
  }

  asGroup(n: EditNode): EditGroup {
    return n as EditGroup;
  }

  /** Selected ids first so their names show even when the latest search didn't return them. */
  userOptionsFor(c: EditCondition): { id: string; name: string }[] {
    return this.optionsFor(c.values, this.userOptions().map((u) => ({ id: u._id, name: u.fullName })));
  }

  /** Selected folders the user can no longer see still show (as …) so they can be removed. */
  folderOptionsFor(c: EditCondition): { id: string; name: string }[] {
    return this.optionsFor(
      c.values.filter((id) => !this.folderOptions().some((f) => f._id === id)),
      this.folderOptions().map((f) => ({ id: f._id, name: f.path })),
    );
  }

  searchUsers(text: string) {
    this.userQuery$.next(text);
  }

  private optionsFor(selected: string[], found: { id: string; name: string }[]) {
    const names = this.names();
    const picked = selected.map((id) => ({ id, name: names.get(id) ?? '…' }));
    return [...picked, ...found.filter((f) => !selected.includes(f.id))];
  }

  private valueName(field: QueryField, value: string): string {
    if (isCapsuleToken(value)) return this.capsules.byId(capsuleTokenId(value))?.name ?? '…';
    if (field === 'field') return this.contentTypes.fieldsById().get(value)?.name ?? 'שדה';
    if (field === 'contentType') return this.contentTypes.list().find((t) => t.name === value)?.displayName ?? value;
    if (field === 'color') return COLOR_NAMES[value] ?? value;
    return this.names().get(value) ?? '…';
  }

  private remember(entries: [string, string][]) {
    if (!entries.length) return;
    this.names.update((m) => new Map([...m, ...entries]));
  }

  /** Names for the user ids in a query loaded from the URL or a pinned search (folder names come with the tree). */
  private loadNames(q: IQueryGroup | undefined) {
    const authors = new Set<string>();
    const walk = (g: IQueryGroup) => g.children.forEach((c) => (c.type === 'group' ? walk(c) : c.field === 'author' && c.values?.forEach((v) => authors.add(v))));
    if (q) walk(q);
    this.capsules.ensure({ ids: treeCapsuleIds(q) });
    if (authors.size) this.users.byIds([...authors]).subscribe((list) => this.remember(list.map((u) => [u._id, u.fullName])));
  }
}
